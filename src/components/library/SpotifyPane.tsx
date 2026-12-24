// Browse your Spotify playlists and see which of those songs you have on this computer
import React, { useState } from 'react';
import { ExternalLink, Plus, RefreshCw } from 'lucide-react';
import { Track } from '../../types';
import { canSignIn, disconnect, findLocal, getClientId, isConnected, openLink, playlists, REDIRECT, setClientId, signIn, SpotifyList, SpotifySong, songs } from '../../utils/spotify';

const GUIDE = 'https://developer.spotify.com/documentation/web-api/tutorials/getting-started';

export function SpotifyPane({ tracks, onMakeCrate }: { tracks: Track[]; onMakeCrate: (name: string, songs: Track[]) => void }) {
  const [connected, setConnected] = useState(isConnected);
  const [clientId, setId] = useState(getClientId);
  const [lists, setLists] = useState<SpotifyList[] | null>(null);
  const [open, setOpen] = useState<SpotifyList | null>(null);
  const [rows, setRows] = useState<SpotifySong[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setMessage('');
    try {
      await work();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Spotify could not be reached.');
    } finally {
      setBusy(false);
    }
  };
  const load = () => run(async () => setLists([{ id: 'liked', name: 'Liked Songs' }, ...(await playlists())]));
  const show = (list: SpotifyList) => run(async () => { setOpen(list); setRows([]); setRows(await songs(list.id)); });

  React.useEffect(() => { if (connected) load(); }, [connected]);

  const found = rows.map((song) => ({ song, local: findLocal(song, tracks) }));
  const mine: Track[] = Array.from(new Set<Track>(found.flatMap((f) => (f.local ? [f.local] : []))));

  return (
    <div id="spotify-pane" className="lib-table lib-pane">
      <div className="lib-pane-head">
        <span className="lt-spotify" aria-hidden="true"><i /><i /><i /></span>
        <strong>Spotify</strong>
        <span className="lib-muted">Names and lists from Spotify. Spotify does not allow its music on the decks.</span>
        <span className="lib-spacer" />
        {connected && (
          <>
            <button type="button" className="lib-key" onClick={load} disabled={busy}><RefreshCw />Refresh</button>
            <button type="button" className="lib-key" onClick={() => { disconnect(); setConnected(false); setLists(null); setOpen(null); setRows([]); }}>Disconnect</button>
          </>
        )}
      </div>

      {!connected ? (
        <div className="lib-pane-body">
          <ol className="lib-steps">
            <li>Open <button type="button" className="lib-link" onClick={() => openLink(GUIDE)}>Spotify's getting started guide</button> and create an app. Your account needs Spotify Premium.</li>
            <li>In that app, add this Redirect URI: <code>{REDIRECT}</code></li>
            <li>Tick Web API, save, then copy the app's Client ID into the box below.</li>
          </ol>
          <form className="lib-item" onSubmit={(e) => { e.preventDefault(); setClientId(clientId); run(async () => { await signIn(); setConnected(true); }); }}>
            <input id="spotify-client" className="lib-item-name" placeholder="Client ID" value={clientId} onChange={(e) => setId(e.target.value)} />
            <button type="submit" className="lib-key lib-key--go" disabled={!clientId.trim() || busy || !canSignIn()}>{busy ? 'Waiting for your browser…' : 'Connect'}</button>
          </form>
          {!canSignIn() && <p>Connecting works in the LazyDJ desktop window. Close LazyDJ fully and open it again if you have just updated.</p>}
          {message && <p className="fx-error">{message}</p>}
        </div>
      ) : (
        <div className="lib-split">
          <div className="lib-pane-body lib-lists">
            {lists?.map((list) => (
              <button key={list.id} type="button" className={`lt-row ${open?.id === list.id ? 'is-on' : ''}`} onClick={() => show(list)}>
                <span className="lt-name">{list.name}</span>{list.total !== undefined && <span className="lt-count">{list.total}</span>}
              </button>
            ))}
          </div>
          <div className="lib-pane-body">
            {message && <p className="fx-error">{message}</p>}
            {busy && <p>Reading from Spotify…</p>}
            {!open && !busy && <p>Pick a playlist on the left.</p>}
            {open && rows.length > 0 && (
              <div className="lib-item">
                <span className="lib-item-name">{open.name}: {mine.length} of {rows.length} songs are in your library</span>
                {open.url && <button type="button" className="lib-key" onClick={() => openLink(open.url!)}><ExternalLink />Open in Spotify</button>}
                <button type="button" className="lib-key lib-key--go" disabled={!mine.length} onClick={() => { onMakeCrate(open.name, mine); setMessage(''); }}><Plus />Make crate from my songs</button>
              </div>
            )}
            {found.map(({ song, local }) => (
              <div key={song.id} className="lib-item">
                <span className="lib-item-name">{song.title}<em>{song.artist}</em></span>
                <span className={local ? 'lib-have' : 'lib-muted'}>{local ? 'In your library' : 'Not on this PC'}</span>
                {song.url && <button type="button" className="lib-key" onClick={() => openLink(song.url!)} title="Open in Spotify" aria-label={`Open ${song.title} in Spotify`}><ExternalLink /></button>}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
