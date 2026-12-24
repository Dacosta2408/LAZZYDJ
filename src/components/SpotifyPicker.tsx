// Pick one of your Spotify playlists and queue its songs (the copies on this PC) into Auto Mix
import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { Track } from '../types';
import * as sp from '../utils/spotify';

export function SpotifyPicker({ tracks, queue, onAdd, onClose, onSetup }: { tracks: Track[]; queue: Track[]; onAdd: (songs: Track[]) => void; onClose: () => void; onSetup: () => void }) {
  const ready = sp.isConnected() && !sp.needsReconnect();
  const [lists, setLists] = useState<sp.SpotifyList[]>([]);
  const [busy, setBusy] = useState(ready);
  const [message, setMessage] = useState('');
  const fail = (err: unknown) => setMessage(err instanceof Error ? err.message : 'Spotify could not be reached.');

  useEffect(() => {
    if (!ready) return;
    sp.playlists().then(setLists).catch(fail).finally(() => setBusy(false));
  }, [ready]);

  const pick = async (id: string, name: string) => {
    setBusy(true);
    setMessage('');
    try {
      const result = sp.matchForQueue(await sp.songs(id), tracks, queue);
      if (result.add.length) onAdd(result.add);
      setMessage(sp.queueMessage(name, result));
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div id="am-spotify" className="am-spotify" role="dialog" aria-label="Add a Spotify playlist to Auto Mix">
      <div className="am-spotify-head">
        <strong>SPOTIFY PLAYLISTS</strong>
        <button type="button" className="dk-btn am-close" onClick={onClose} aria-label="Close"><X /></button>
      </div>
      {!ready ? (
        <>
          <p>{sp.isConnected() ? 'Spotify needs you to approve the new permissions once.' : 'Connect your Spotify account first.'} Open the full library, then choose Spotify on the left.</p>
          <button type="button" className="dk-btn am-spotify-row" onClick={onSetup}>OPEN FULL LIBRARY</button>
        </>
      ) : (
        <>
          <p role="status">{busy ? 'Reading from Spotify…' : message || 'Choose a list. Songs you have on this PC go into the queue.'}</p>
          <div className="am-spotify-list">
            {[{ id: 'liked', name: 'Liked songs' }, { id: 'top', name: 'Your top songs' }, ...lists].map((list: sp.SpotifyList) => (
              <button key={list.id} type="button" className="dk-btn am-spotify-row" disabled={busy} onClick={() => pick(list.id, list.name)}>
                <span>{list.name}</span>{list.total !== undefined && <em>{list.total}</em>}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
