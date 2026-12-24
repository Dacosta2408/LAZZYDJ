// The user's own Spotify account (sign-in with PKCE, no secret).
// Spotify does not allow its music to be mixed, so nothing from Spotify goes on the decks.
export const REDIRECT = 'http://127.0.0.1:43821/callback';
const CLIENT = 'lazzydj.spotify.client';
const TOKEN = 'lazzydj.spotify.token';
const SCOPES = [
  'playlist-read-private', 'playlist-read-collaborative', 'playlist-modify-private', 'playlist-modify-public', 'ugc-image-upload',
  'user-library-read', 'user-library-modify', 'user-follow-read', 'user-follow-modify',
  'user-top-read', 'user-read-recently-played', 'user-read-playback-state', 'user-modify-playback-state',
];

export interface SpotifyList { id: string; name: string; total?: number; url?: string }
export interface SpotifySong { id: string; title: string; artist: string; uri?: string; url?: string }
export interface SpotifyArtist { id: string; name: string; uri: string; url?: string }
export interface SpotifyDevice { id: string; name: string; active: boolean; volume: number | null }
export interface SpotifyNow { playing: boolean; title: string; artist: string; device: SpotifyDevice | null }

interface Token { access: string; refresh: string; expires: number; scope?: string }

const desktop = () => (window as any).lazydj;
export const canSignIn = () => !!desktop()?.spotifyLogin;
export const openLink = (url: string) => (desktop()?.openExternal ? desktop().openExternal(url) : window.open(url, '_blank', 'noopener'));

export const getClientId = () => localStorage.getItem(CLIENT) || '';
export const setClientId = (id: string) => localStorage.setItem(CLIENT, id.trim());
export const isConnected = () => !!localStorage.getItem(TOKEN);
export const disconnect = () => localStorage.removeItem(TOKEN);
const readToken = (): Token | null => JSON.parse(localStorage.getItem(TOKEN) || 'null');

/** True when the saved sign-in was given fewer permissions than the app now uses */
export function needsReconnect() {
  const token = readToken();
  const given = (token?.scope || '').split(' ');
  return !!token && SCOPES.some((s) => !given.includes(s));
}

const base64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');

async function requestToken(fields: Record<string, string>, old?: Token): Promise<Token> {
  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: getClientId(), ...fields }),
  });
  if (!res.ok) throw new Error('Spotify did not accept the sign-in. Check the Client ID and sign in again.');
  const data = await res.json();
  const token = {
    access: data.access_token,
    refresh: data.refresh_token || old?.refresh || '',
    expires: Date.now() + (data.expires_in - 60) * 1000,
    scope: data.scope ?? old?.scope,
  };
  localStorage.setItem(TOKEN, JSON.stringify(token));
  return token;
}

export async function signIn() {
  const verifier = base64(crypto.getRandomValues(new Uint8Array(64)));
  const state = base64(crypto.getRandomValues(new Uint8Array(16)));
  const challenge = base64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  const url = `https://accounts.spotify.com/authorize?${new URLSearchParams({
    client_id: getClientId(), response_type: 'code', redirect_uri: REDIRECT, scope: SCOPES.join(' '),
    state, code_challenge_method: 'S256', code_challenge: challenge,
  })}`;
  const answer = await desktop().spotifyLogin(url);
  if (answer.error || answer.state !== state) throw new Error(answer.error || 'Sign-in could not be checked. Try again.');
  await requestToken({ grant_type: 'authorization_code', code: answer.code, redirect_uri: REDIRECT, code_verifier: verifier });
}

class SpotifyError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

async function api(path: string, method = 'GET', body?: unknown, type = 'application/json', tries = 0): Promise<any> {
  let token = readToken();
  if (!token) throw new Error('Not signed in to Spotify.');
  if (Date.now() > token.expires) token = await requestToken({ grant_type: 'refresh_token', refresh_token: token.refresh }, token);
  const res = await fetch(`https://api.spotify.com/v1${path}`, {
    method,
    headers: { Authorization: `Bearer ${token.access}`, ...(body !== undefined ? { 'Content-Type': type } : {}) },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
  if (res.status === 429 && tries < 3) {
    const wait = Math.min(30, Number(res.headers.get('Retry-After')) || 5);
    await new Promise((resolve) => setTimeout(resolve, wait * 1000));
    return api(path, method, body, type, tries + 1);
  }
  if (res.status === 403) throw new SpotifyError('Spotify does not allow this. Playback needs Premium, and playlist songs only show for playlists you own or help edit.', 403);
  if (res.status === 429) throw new SpotifyError('Spotify asks for a short break. Try again in a minute.', 429);
  if (!res.ok) throw new SpotifyError(`Spotify could not answer (${res.status}).`, res.status);
  const text = await res.text();
  if (!text) return null;
  try { return JSON.parse(text); } catch { return null; } // player commands answer with plain text or nothing
}

const toSong = (t: any, i: number): SpotifySong => ({ id: `${t.id}-${i}`, title: t.name, artist: (t.artists ?? []).map((a: any) => a.name).join(', '), uri: t.uri, url: t.external_urls?.spotify });
const toArtist = (a: any): SpotifyArtist => ({ id: a.id, name: a.name, uri: a.uri, url: a.external_urls?.spotify });

export async function playlists(): Promise<SpotifyList[]> {
  const out: SpotifyList[] = [];
  for (let offset = 0; offset < 500; offset += 50) {
    const page = await api(`/me/playlists?limit=50&offset=${offset}`);
    for (const p of page.items ?? []) if (p) out.push({ id: p.id, name: p.name, total: (p.items ?? p.tracks)?.total, url: p.external_urls?.spotify });
    if (!page.next) break;
  }
  return out;
}

/** A playlist id, or 'liked', 'top' or 'recent' */
export async function songs(listId: string): Promise<SpotifySong[]> {
  const found: any[] = [];
  if (listId === 'top' || listId === 'recent') {
    const page = await api(listId === 'top' ? '/me/top/tracks?limit=50' : '/me/player/recently-played?limit=50');
    for (const row of page.items ?? []) found.push(listId === 'top' ? row : row?.track);
  } else {
    const path = listId === 'liked' ? '/me/tracks' : `/playlists/${encodeURIComponent(listId)}/items`;
    for (let offset = 0; offset < 1000; offset += 50) {
      const page = await api(`${path}?limit=50&offset=${offset}`);
      for (const row of page.items ?? []) found.push(row?.item ?? row?.track);
      if (!page.next) break;
    }
  }
  return found.filter((t) => t?.name).map(toSong);
}

/** Spotify gives at most 10 search results at a time */
export async function search(query: string, offset = 0): Promise<{ songs: SpotifySong[]; more: boolean }> {
  const data = await api(`/search?type=track&limit=10&offset=${offset}&q=${encodeURIComponent(query)}`);
  const found = (data.tracks?.items ?? []).filter((t: any) => t?.name);
  return { songs: found.map((t: any, i: number) => toSong(t, offset + i)), more: !!data.tracks?.next };
}

export async function artists(): Promise<{ followed: SpotifyArtist[]; top: SpotifyArtist[] }> {
  const followed: SpotifyArtist[] = [];
  let after = '';
  for (let page = 0; page < 10; page++) {
    const data = await api(`/me/following?type=artist&limit=50${after}`);
    followed.push(...(data.artists?.items ?? []).map(toArtist));
    const cursor = data.artists?.cursors?.after;
    if (!cursor) break;
    after = `&after=${encodeURIComponent(cursor)}`;
  }
  const top = await api('/me/top/artists?limit=50');
  return { followed, top: (top.items ?? []).map(toArtist) };
}

/** Which of these are liked (songs) or followed (artists) */
export async function saved(uris: string[]): Promise<string[]> {
  const out: string[] = [];
  for (let i = 0; i < uris.length; i += 40) {
    const group = uris.slice(i, i + 40);
    const answers: boolean[] = await api(`/me/library/contains?uris=${encodeURIComponent(group.join(','))}`);
    out.push(...group.filter((_, n) => answers?.[n]));
  }
  return out;
}

export const setSaved = (uri: string, on: boolean) => api(`/me/library?uris=${encodeURIComponent(uri)}`, on ? 'PUT' : 'DELETE');

export async function devices(): Promise<SpotifyDevice[]> {
  const data = await api('/me/player/devices');
  return (data?.devices ?? []).filter((d: any) => d.id && !d.is_restricted).map((d: any) => ({ id: d.id, name: d.name, active: d.is_active, volume: d.supports_volume === false ? null : d.volume_percent }));
}

export async function nowPlaying(): Promise<SpotifyNow | null> {
  const data = await api('/me/player');
  if (!data?.item) return null;
  const d = data.device;
  return {
    playing: data.is_playing,
    title: data.item.name,
    artist: (data.item.artists ?? []).map((a: any) => a.name).join(', '),
    device: d?.id ? { id: d.id, name: d.name, active: true, volume: d.supports_volume === false ? null : d.volume_percent } : null,
  };
}

/** Starts playback in the Spotify app. With no device in use, the first open one is picked */
export async function play(uris?: string[], deviceId?: string) {
  const send = (id?: string) => api(`/me/player/play${id ? `?device_id=${encodeURIComponent(id)}` : ''}`, 'PUT', uris ? { uris } : undefined);
  try {
    await send(deviceId);
  } catch (err) {
    if (!(err instanceof SpotifyError) || err.status !== 404) throw err;
    const [first] = await devices();
    if (!first) throw new Error('Open the Spotify app on this PC or your phone first, then try again.');
    await send(first.id);
  }
}

export const pause = () => api('/me/player/pause', 'PUT');
export const next = () => api('/me/player/next', 'POST');
export const previous = () => api('/me/player/previous', 'POST');
export const setVolume = (percent: number) => api(`/me/player/volume?volume_percent=${Math.round(percent)}`, 'PUT');
export const transfer = (deviceId: string) => api('/me/player', 'PUT', { device_ids: [deviceId] });

const plain = (text: string) => text.toLowerCase().normalize('NFKD').replace(/\(.*?\)|\[.*?\]|\b(feat|ft)\b.*$| - .*(remaster|edit|version|mix).*$/g, '').replace(/[^\p{L}\p{N}]+/gu, '');

function sameSong(song: { title: string; artist: string }, mine: { title: string; artist: string }) {
  const title = plain(song.title);
  if (!title) return false;
  const artist = plain(mine.artist);
  const sameArtist = song.artist.split(',').map(plain).filter(Boolean).some((a) => artist.includes(a) || plain(mine.title).includes(a));
  return (plain(mine.title) === title && (sameArtist || artist === 'unknownartist' || !artist)) || (sameArtist && plain(mine.title).endsWith(title));
}

/** The song on this computer with the same name and artist, if there is one */
export function findLocal<T extends { title: string; artist: string }>(song: SpotifySong, library: T[]) {
  return library.find((t) => sameSong(song, t));
}

/** The copies on this computer that are not queued yet, ready for Auto Mix */
export function matchForQueue<T extends { id: string; title: string; artist: string }>(songs: SpotifySong[], library: T[], queued: { id: string }[]) {
  const matches = songs.map((song) => findLocal(song, library));
  const mine = [...new Set(matches.filter((t): t is T => !!t))];
  const waiting = new Set(queued.map((t) => t.id));
  const add = mine.filter((t) => !waiting.has(t.id));
  return { add, total: songs.length, missing: matches.filter((t) => !t).length, already: mine.length - add.length };
}

export function queueMessage(name: string, r: { add: unknown[]; total: number; missing: number; already: number }) {
  if (!r.total) return `"${name}" has no songs.`;
  return [
    `Added ${r.add.length} of ${r.total} songs from "${name}" to Auto Mix.`,
    r.already ? `${r.already} already queued or on a deck.` : '',
    r.missing ? `${r.missing} not on this PC.` : '',
  ].filter(Boolean).join(' ');
}

/** How many songs on this computer are by this artist */
export function countByArtist(name: string, library: { artist: string }[]) {
  const wanted = plain(name);
  return wanted ? library.filter((t) => plain(t.artist).includes(wanted)).length : 0;
}

/** Makes a private Spotify playlist from songs on this computer, matched by name and artist */
export async function makePlaylist(name: string, mine: { title: string; artist: string }[], onProgress: (done: number) => void) {
  const uris: string[] = [];
  for (let i = 0; i < mine.length; i++) {
    const unknown = !mine[i].artist || plain(mine[i].artist) === 'unknownartist';
    const query = `${mine[i].title.replace(/\(.*?\)|\[.*?\]/g, '')} ${unknown ? '' : mine[i].artist}`.trim();
    const data = await api(`/search?type=track&limit=5&q=${encodeURIComponent(query)}`);
    const match = (data.tracks?.items ?? []).map(toSong).find((s: SpotifySong) => sameSong(s, mine[i]));
    if (match?.uri && !uris.includes(match.uri)) uris.push(match.uri);
    onProgress(i + 1);
  }
  if (!uris.length) throw new Error('None of these songs were found on Spotify, so no playlist was made.');
  const list = await api('/me/playlists', 'POST', { name, public: false, description: 'Made with LazzyDJ' });
  for (let i = 0; i < uris.length; i += 100) await api(`/playlists/${list.id}/items`, 'POST', { uris: uris.slice(i, i + 100) });
  return uris.length;
}

/** Spotify takes a square JPEG of at most 256 KB */
export async function setCover(listId: string, file: File) {
  const image = await createImageBitmap(file);
  const side = Math.min(image.width, image.height);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = Math.min(640, side);
  canvas.getContext('2d')!.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, canvas.width, canvas.height);
  let data = '';
  for (let quality = 0.9; quality > 0.2; quality -= 0.15) {
    data = canvas.toDataURL('image/jpeg', quality).split(',')[1];
    if (data.length < 256_000) break;
  }
  await api(`/playlists/${encodeURIComponent(listId)}/images`, 'PUT', data, 'image/jpeg');
}
