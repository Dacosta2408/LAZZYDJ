// Your Spotify account inside the library: lists, likes, artists and remote control of the Spotify app
import React, { useEffect, useRef, useState } from 'react';
import { ExternalLink, Heart, Image as ImageIcon, Pause, Play, Plus, Radio, RefreshCw, Search, SkipBack, SkipForward, Upload } from 'lucide-react';
import { Playlist, Track } from '../../types';
import * as sp from '../../utils/spotify';

const GUIDE = 'https://developer.spotify.com/documentation/web-api/tutorials/getting-started';
const TABS = [['playlists', 'Playlists'], ['liked', 'Liked'], ['top', 'Your top songs'], ['recent', 'Recently played'], ['artists', 'Artists'], ['search', 'Search'], ['crates', 'Crates']] as const;
type Tab = (typeof TABS)[number][0];

export function SpotifyPane({ tracks, crates, queue, onAddToAutomix, onMakeCrate, onCreateCrate }: { tracks: Track[]; crates: Playlist[]; queue: Track[]; onAddToAutomix?: (songs: Track[]) => void; onMakeCrate: (name: string, songs: Track[]) => void; onCreateCrate: (name: string, songs: Track[]) => void }) {
  const [connected, setConnected] = useState(sp.isConnected);
  const [clientId, setId] = useState(sp.getClientId);
  const [tab, setTab] = useState<Tab>('playlists');
  const [lists, setLists] = useState<sp.SpotifyList[]>([]);
  const [open, setOpen] = useState<sp.SpotifyList | null>(null);
  const [rows, setRows] = useState<sp.SpotifySong[]>([]);
  const [people, setPeople] = useState<{ followed: sp.SpotifyArtist[]; top: sp.SpotifyArtist[] } | null>(null);
  const [mineSaved, setSavedUris] = useState<Set<string>>(new Set());
  const [now, setNow] = useState<sp.SpotifyNow | null>(null);
  const [devices, setDevices] = useState<sp.SpotifyDevice[]>([]);
  const [query, setQuery] = useState('');
  const [searched, setSearched] = useState('');
  const [more, setMore] = useState(false);
  const [crateName, setCrateName] = useState('');
  const [filter, setFilter] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const request = useRef(0); // only the latest list asked for is shown

  const old = connected && sp.needsReconnect();
  const ready = connected && !old;

  const run = async (label: string, work: () => Promise<void>) => {
    setBusy(label);
    setMessage('');
    try {
      await work();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Spotify could not be reached.');
    } finally {
      setBusy('');
    }
  };

  const markSaved = async (uris: string[]) => {
    const found = await sp.saved(uris);
    setSavedUris((current) => new Set([...current, ...found]));
  };

  const load = (which: Tab, list: sp.SpotifyList | null = null) => {
    const mine = ++request.current;
    setTab(which);
    setOpen(list);
    setRows([]);
    setMore(false);
    if (which === 'crates') { setMessage(''); return; }
    if (which === 'search') {
      if (searched) find(searched); else setMessage('');
      return;
    }
    run('Reading from Spotify…', async () => {
      if (which === 'artists') {
        const found = await sp.artists();
        if (mine !== request.current) return;
        setPeople(found);
        await markSaved([...found.followed, ...found.top].map((a) => a.uri));
      } else if (which === 'playlists' && !list) {
        const found = await sp.playlists();
        if (mine === request.current) setLists(found);
      } else {
        const found = await sp.songs(list ? list.id : which);
        if (mine !== request.current) return;
        setRows(found);
        await markSaved(found.flatMap((s) => (s.uri ? [s.uri] : [])));
      }
    });
  };

  /** A new search, or the next page of the same one when offset is above 0 */
  const find = (text: string, offset = 0) => {
    const mine = ++request.current;
    setSearched(text);
    run('Searching Spotify…', async () => {
      const result = await sp.search(text, offset);
      if (mine !== request.current) return;
      setRows((current) => (offset ? [...current, ...result.songs] : result.songs));
      setMore(result.more);
      if (!offset && !result.songs.length) setMessage(`Nothing found for "${text}".`);
      await markSaved(result.songs.flatMap((s) => (s.uri ? [s.uri] : [])));
    });
  };

  const refreshPlayer = async () => {
    const [current, list] = await Promise.all([sp.nowPlaying(), sp.devices()]);
    setNow(current);
    setDevices(list);
  };

  useEffect(() => { if (ready) load('playlists'); }, [ready]);
  useEffect(() => {
    if (!ready) return;
    const tick = () => { if (!document.hidden) refreshPlayer().catch(() => {}); };
    tick();
    const timer = setInterval(tick, 8000);
    return () => clearInterval(timer);
  }, [ready]);

  // Playback commands take a moment to show up on Spotify's side
  const control = (work: () => Promise<unknown>) => run('', async () => {
    await work();
    await new Promise((resolve) => setTimeout(resolve, 700));
    await refreshPlayer();
  });

  const toggleSaved = (uri: string) => run('', async () => {
    const on = !mineSaved.has(uri);
    await sp.setSaved(uri, on);
    setSavedUris((current) => {
      const next = new Set(current);
      if (on) next.add(uri); else next.delete(uri);
      return next;
    });
  });

  const addToAutomix = () => {
    const result = sp.matchForQueue(rows, tracks, queue);
    if (result.add.length) onAddToAutomix?.(result.add);
    setMessage(sp.queueMessage(listName, result));
  };

  const queueCrate = (crate: Playlist) => {
    const waiting = new Set(queue.map((t) => t.id));
    const add = crate.tracks.filter((t) => !waiting.has(t.id));
    if (add.length) onAddToAutomix?.(add);
    setMessage(`Added ${add.length} of ${crate.tracks.length} songs from "${crate.name}" to Auto Mix.${add.length < crate.tracks.length ? ' The rest are already queued or on a deck.' : ''}`);
  };

  const createCrate = (e: React.FormEvent) => {
    e.preventDefault();
    const name = crateName.trim();
    if (!name) return;
    const songs = tracks.filter((t) => picked.has(t.id));
    onCreateCrate(name, songs);
    setCrateName('');
    setPicked(new Set());
    setMessage(`Crate "${name}" created with ${songs.length} songs.`);
  };

  const toggleSong = (id: string) => setPicked((current) => {
    const next = new Set(current);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  const wanted = filter.trim().toLowerCase();
  const choices = wanted ? tracks.filter((t) => `${t.title} ${t.artist}`.toLowerCase().includes(wanted)) : tracks;

  const saveCrate = (crate: Playlist) => {
    const songs = crate.tracks.slice(0, 200);
    run('Looking up your songs…', async () => {
      const added = await sp.makePlaylist(crate.name, songs, (done) => setBusy(`Looking up your songs… ${done} of ${songs.length}`));
      setLists(await sp.playlists());
      setMessage(`Private playlist "${crate.name}" made with ${added} of ${songs.length} songs.${crate.tracks.length > 200 ? ' Only the first 200 songs are used.' : ''}`);
    });
  };

  const found = rows.map((song) => ({ song, local: sp.findLocal(song, tracks) }));
  const mine: Track[] = Array.from(new Set<Track>(found.flatMap((f) => (f.local ? [f.local] : []))));
  const listName = open?.name ?? (tab === 'search' ? searched : TABS.find((t) => t[0] === tab)![1]);
  const device = now?.device ?? devices.find((d) => d.active) ?? devices[0] ?? null;

  const artistRow = (a: sp.SpotifyArtist) => {
    const count = sp.countByArtist(a.name, tracks);
    return (
      <div key={a.id} className="lib-item">
        <span className="lib-item-name">{a.name}</span>
        <span className={count ? 'lib-have' : 'lib-muted'}>{count ? `${count} in your library` : 'None on this PC'}</span>
        <button type="button" className="lib-key" aria-pressed={mineSaved.has(a.uri)} onClick={() => toggleSaved(a.uri)}>{mineSaved.has(a.uri) ? 'Following' : 'Follow'}</button>
        {a.url && <button type="button" className="lib-key" onClick={() => sp.openLink(a.url!)} title="Open in Spotify" aria-label={`Open ${a.name} in Spotify`}><ExternalLink /></button>}
      </div>
    );
  };

  return (
    <div id="spotify-pane" className="lib-table lib-pane">
      <div className="lib-pane-head">
        <span className="lt-spotify" aria-hidden="true"><i /><i /><i /></span>
        <strong>Spotify</strong>
        {ready ? (
          <div className="lib-tabs" role="tablist">
            {TABS.map(([id, label]) => (
              <button key={id} type="button" role="tab" data-sptab={id} aria-selected={tab === id} className={`lib-key ${tab === id ? 'lib-key--go' : ''}`} onClick={() => load(id)}>{label}</button>
            ))}
          </div>
        ) : <span className="lib-muted">Spotify does not allow its music on the decks.</span>}
        <span className="lib-spacer" />
        {connected && (
          <>
            {ready && <button type="button" className="lib-key" onClick={() => load(tab, open)} disabled={!!busy}><RefreshCw />Refresh</button>}
            <button type="button" className="lib-key" onClick={() => { sp.disconnect(); setConnected(false); setLists([]); setOpen(null); setRows([]); setPeople(null); setNow(null); setDevices([]); setSavedUris(new Set()); setMessage(''); }}>Disconnect</button>
          </>
        )}
      </div>

      {ready && (
        <div id="spotify-player" className="lib-player">
          <span className="lib-item-name" title="Plays in the Spotify app, not on the decks">
            {now ? <>{now.title}<em>{now.artist}</em></> : <em>{devices.length ? 'Nothing playing in Spotify' : 'Open the Spotify app to control it from here'}</em>}
          </span>
          <button type="button" className="lib-key" aria-label="Previous song" disabled={!now} onClick={() => control(sp.previous)}><SkipBack /></button>
          <button type="button" className="lib-key" aria-label={now?.playing ? 'Pause Spotify' : 'Play Spotify'} disabled={!now && !devices.length} onClick={() => control(() => (now?.playing ? sp.pause() : sp.play(undefined, device?.id)))}>{now?.playing ? <Pause /> : <Play />}</button>
          <button type="button" className="lib-key" aria-label="Next song" disabled={!now} onClick={() => control(sp.next)}><SkipForward /></button>
          {device?.volume != null && (
            <input type="range" min={0} max={100} key={`${device.id}-${device.volume}`} defaultValue={device.volume} aria-label="Spotify volume" onPointerUp={(e) => { const v = Number(e.currentTarget.value); control(() => sp.setVolume(v)); }} onKeyUp={(e) => { const v = Number(e.currentTarget.value); control(() => sp.setVolume(v)); }} />
          )}
          {devices.length > 0 && (
            <select value={device?.id ?? ''} aria-label="Spotify device" onChange={(e) => { const id = e.target.value; control(() => sp.transfer(id)); }}>
              {devices.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          )}
        </div>
      )}

      {ready && (message || busy) && <p className={`lib-note ${busy ? '' : 'is-msg'}`} role="status">{busy || message}</p>}

      {!ready ? (
        <div className="lib-pane-body">
          {old ? (
            <p>This update adds likes, artists, top songs, playlist saving and remote control. Spotify needs you to approve the new permissions once.</p>
          ) : (
            <ol className="lib-steps">
              <li>Open <button type="button" className="lib-link" onClick={() => sp.openLink(GUIDE)}>Spotify's getting started guide</button> and create an app. Your account needs Spotify Premium.</li>
              <li>In that app, add this Redirect URI: <code>{sp.REDIRECT}</code></li>
              <li>Tick Web API, save, then copy the app's Client ID into the box below.</li>
            </ol>
          )}
          <form className="lib-item" onSubmit={(e) => { e.preventDefault(); sp.setClientId(clientId); run('Waiting for your browser…', async () => { await sp.signIn(); setConnected(true); }); }}>
            <input id="spotify-client" className="lib-item-name" placeholder="Client ID" value={clientId} onChange={(e) => setId(e.target.value)} />
            <button type="submit" className="lib-key lib-key--go" disabled={!clientId.trim() || !!busy || !sp.canSignIn()}>{busy || (old ? 'Reconnect' : 'Connect')}</button>
          </form>
          {!sp.canSignIn() && <p>Connecting works in the LazzyDJ desktop window. Close LazzyDJ fully and open it again if you have just updated.</p>}
          {message && <p className="fx-error">{message}</p>}
        </div>
      ) : (
        <div className="lib-split">
          {tab === 'playlists' && (
            <div className="lib-pane-body lib-lists">
              {lists.map((list) => (
                <button key={list.id} type="button" className={`lt-row ${open?.id === list.id ? 'is-on' : ''}`} onClick={() => load('playlists', list)}>
                  <span className="lt-name">{list.name}</span>{list.total !== undefined && <span className="lt-count">{list.total}</span>}
                </button>
              ))}
            </div>
          )}
          <div className="lib-pane-body">
            {tab === 'playlists' && !open && <p>Pick a playlist on the left.</p>}
            {tab === 'search' && (
              <form className="lib-item" onSubmit={(e) => { e.preventDefault(); if (query.trim()) { setRows([]); setMore(false); find(query.trim()); } }}>
                <input id="spotify-search" className="lib-item-name" placeholder="Song or artist on Spotify" aria-label="Search Spotify" value={query} onChange={(e) => setQuery(e.target.value)} />
                <button type="submit" className="lib-key lib-key--go" disabled={!query.trim()}><Search />Search</button>
              </form>
            )}
            {tab === 'crates' && (
              <div className="lib-crates">
                <section>
                  <h4>New crate</h4>
                  <form className="lib-item" onSubmit={createCrate}>
                    <input id="spotify-crate-name" className="lib-item-name" placeholder="Crate name" aria-label="Crate name" value={crateName} onChange={(e) => setCrateName(e.target.value)} />
                    <button type="submit" className="lib-key lib-key--go" disabled={!crateName.trim()}><Plus />Create{picked.size ? ` with ${picked.size}` : ''}</button>
                  </form>
                  <div className="lib-item">
                    <input className="lib-item-name" placeholder="Filter your songs" aria-label="Filter your songs" value={filter} onChange={(e) => setFilter(e.target.value)} />
                  </div>
                  <div className="lib-choices">
                    {choices.slice(0, 200).map((t) => (
                      <label key={t.id} className="lib-item">
                        <input type="checkbox" checked={picked.has(t.id)} onChange={() => toggleSong(t.id)} />
                        <span className="lib-item-name">{t.title}<em>{t.artist}</em></span>
                      </label>
                    ))}
                    {choices.length > 200 && <p className="lib-muted">Type in the filter to find more songs.</p>}
                    {!choices.length && <p className="lib-muted">No songs match.</p>}
                  </div>
                </section>
                <section>
                  <h4>Your crates ({crates.length})</h4>
                  {crates.map((c) => (
                    <div key={c.id} className="lib-item">
                      <span className="lib-item-name">{c.name}<em>{c.tracks.length} songs</em></span>
                      {onAddToAutomix && <button type="button" className="lib-key" disabled={!c.tracks.length} onClick={() => queueCrate(c)} title="Add to Auto Mix" aria-label={`Add ${c.name} to Auto Mix`}><Radio />Auto Mix</button>}
                      <button type="button" className="lib-key" disabled={!c.tracks.length || !!busy} onClick={() => saveCrate(c)} title="Save as a private Spotify playlist" aria-label={`Save ${c.name} to Spotify`}><Upload />Save to Spotify</button>
                    </div>
                  ))}
                  {!crates.length && <p className="lib-muted">No crates yet. Make one on the left.</p>}
                </section>
              </div>
            )}
            {tab === 'artists' && people && (
              <>
                <h4>Artists you follow ({people.followed.length})</h4>
                {people.followed.map(artistRow)}
                <h4>Your top artists</h4>
                {people.top.map(artistRow)}
              </>
            )}
            {tab !== 'artists' && rows.length > 0 && (
              <div className="lib-item">
                <span className="lib-item-name">{listName}: {mine.length} of {rows.length} songs are in your library</span>
                {open && (
                  <label className="lib-key" title="Choose a picture for this playlist">
                    <ImageIcon />Set cover
                    <input type="file" accept="image/*" hidden onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file && window.confirm(`Replace the cover of "${open.name}" on Spotify?`)) run('Uploading the cover…', async () => { await sp.setCover(open.id, file); setMessage('Cover updated.'); }); }} />
                  </label>
                )}
                {open?.url && <button type="button" className="lib-key" onClick={() => sp.openLink(open.url!)}><ExternalLink />Open in Spotify</button>}
                <button type="button" className="lib-key lib-key--go" disabled={!mine.length} onClick={() => onMakeCrate(listName, mine)}><Plus />Make crate from my songs</button>
                {onAddToAutomix && <button type="button" id="btn-spotify-automix" className="lib-key lib-key--go" disabled={!mine.length} onClick={addToAutomix}><Radio />Add to Auto Mix</button>}
              </div>
            )}
            {tab !== 'artists' && found.map(({ song, local }) => (
              <div key={song.id} className="lib-item">
                {song.uri && <button type="button" className="lib-key" onClick={() => control(() => sp.play([song.uri!], device?.id))} title="Play in the Spotify app" aria-label={`Play ${song.title} in Spotify`}><Play /></button>}
                <span className="lib-item-name">{song.title}<em>{song.artist}</em></span>
                <span className={local ? 'lib-have' : 'lib-muted'}>{local ? 'In your library' : 'Not on this PC'}</span>
                {song.uri && <button type="button" className={`lib-key ${mineSaved.has(song.uri) ? 'is-liked' : ''}`} aria-pressed={mineSaved.has(song.uri)} onClick={() => toggleSaved(song.uri!)} title={mineSaved.has(song.uri) ? 'Remove from Liked Songs' : 'Add to Liked Songs'} aria-label={`Like ${song.title}`}><Heart /></button>}
                {song.url && <button type="button" className="lib-key" onClick={() => sp.openLink(song.url!)} title="Open in Spotify" aria-label={`Open ${song.title} in Spotify`}><ExternalLink /></button>}
              </div>
            ))}
            {tab === 'search' && more && <button type="button" className="lib-key" disabled={!!busy} onClick={() => find(searched, rows.length)}>Show more</button>}
          </div>
        </div>
      )}
    </div>
  );
}
