// Read-only link to the user's own Spotify account (sign-in with PKCE, no secret).
// Spotify does not allow its music to be mixed, so only playlist and song names are used.
export const REDIRECT = 'http://127.0.0.1:43821/callback';
const CLIENT = 'lazzydj.spotify.client';
const TOKEN = 'lazzydj.spotify.token';
const SCOPES = 'playlist-read-private playlist-read-collaborative user-library-read';

export interface SpotifyList { id: string; name: string; total?: number; url?: string }
export interface SpotifySong { id: string; title: string; artist: string; url?: string }

interface Token { access: string; refresh: string; expires: number }

const desktop = () => (window as any).lazydj;
export const canSignIn = () => !!desktop()?.spotifyLogin;
export const openLink = (url: string) => (desktop()?.openExternal ? desktop().openExternal(url) : window.open(url, '_blank', 'noopener'));

export const getClientId = () => localStorage.getItem(CLIENT) || '';
export const setClientId = (id: string) => localStorage.setItem(CLIENT, id.trim());
export const isConnected = () => !!localStorage.getItem(TOKEN);
export const disconnect = () => localStorage.removeItem(TOKEN);

const base64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');

async function requestToken(fields: Record<string, string>, oldRefresh = ''): Promise<Token> {
  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: getClientId(), ...fields }),
  });
  if (!res.ok) throw new Error('Spotify did not accept the sign-in. Check the Client ID and sign in again.');
  const data = await res.json();
  const token = { access: data.access_token, refresh: data.refresh_token || oldRefresh, expires: Date.now() + (data.expires_in - 60) * 1000 };
  localStorage.setItem(TOKEN, JSON.stringify(token));
  return token;
}

export async function signIn() {
  const verifier = base64(crypto.getRandomValues(new Uint8Array(64)));
  const state = base64(crypto.getRandomValues(new Uint8Array(16)));
  const challenge = base64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  const url = `https://accounts.spotify.com/authorize?${new URLSearchParams({
    client_id: getClientId(), response_type: 'code', redirect_uri: REDIRECT, scope: SCOPES,
    state, code_challenge_method: 'S256', code_challenge: challenge,
  })}`;
  const answer = await desktop().spotifyLogin(url);
  if (answer.error || answer.state !== state) throw new Error(answer.error || 'Sign-in could not be checked. Try again.');
  await requestToken({ grant_type: 'authorization_code', code: answer.code, redirect_uri: REDIRECT, code_verifier: verifier });
}

async function api(path: string) {
  let token: Token = JSON.parse(localStorage.getItem(TOKEN) || 'null');
  if (!token) throw new Error('Not signed in to Spotify.');
  if (Date.now() > token.expires) token = await requestToken({ grant_type: 'refresh_token', refresh_token: token.refresh }, token.refresh);
  const res = await fetch(`https://api.spotify.com/v1${path}`, { headers: { Authorization: `Bearer ${token.access}` } });
  if (res.status === 403) throw new Error('Spotify does not allow this. It only shows songs from playlists you own or help edit, and the app owner needs Premium.');
  if (res.status === 429) throw new Error('Spotify asks for a short break. Try again in a minute.');
  if (!res.ok) throw new Error(`Spotify could not answer (${res.status}).`);
  return res.json();
}

export async function playlists(): Promise<SpotifyList[]> {
  const out: SpotifyList[] = [];
  for (let offset = 0; offset < 500; offset += 50) {
    const page = await api(`/me/playlists?limit=50&offset=${offset}`);
    for (const p of page.items ?? []) if (p) out.push({ id: p.id, name: p.name, total: (p.items ?? p.tracks)?.total, url: p.external_urls?.spotify });
    if (!page.next) break;
  }
  return out;
}

/** 'liked' gives the Liked Songs list */
export async function songs(listId: string): Promise<SpotifySong[]> {
  const out: SpotifySong[] = [];
  const path = listId === 'liked' ? '/me/tracks' : `/playlists/${encodeURIComponent(listId)}/items`;
  for (let offset = 0; offset < 1000; offset += 50) {
    const page = await api(`${path}?limit=50&offset=${offset}`);
    for (const row of page.items ?? []) {
      const t = row?.item ?? row?.track;
      if (t?.name) out.push({ id: `${t.id}-${out.length}`, title: t.name, artist: (t.artists ?? []).map((a: any) => a.name).join(', '), url: t.external_urls?.spotify });
    }
    if (!page.next) break;
  }
  return out;
}

const plain = (text: string) => text.toLowerCase().normalize('NFKD').replace(/\(.*?\)|\[.*?\]|\b(feat|ft)\b.*$| - .*(remaster|edit|version|mix).*$/g, '').replace(/[^\p{L}\p{N}]+/gu, '');

/** The song on this computer with the same name and artist, if there is one */
export function findLocal<T extends { title: string; artist: string }>(song: SpotifySong, library: T[]) {
  const title = plain(song.title);
  const artists = song.artist.split(',').map(plain).filter(Boolean);
  if (!title) return undefined;
  return library.find((t) => {
    const mine = plain(t.artist);
    const sameArtist = artists.some((a) => mine.includes(a) || plain(t.title).includes(a));
    return (plain(t.title) === title && (sameArtist || mine === 'unknownartist' || !mine)) || (sameArtist && plain(t.title).endsWith(title));
  });
}
