// Save the running order of Auto Mix, and play it again later
import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Play, Trash2 } from 'lucide-react';
import { prepareStems } from '../utils/stems';
import { addSetList, loadSetLists, SetList, storeSetLists } from '../utils/setLists';
import { Track } from '../types';

interface SetListsProps {
  /** The songs that would be saved now, in playing order */
  current: Track[];
  library: Track[];
  onPlay: (songs: Track[]) => void;
  onClose: () => void;
}

export const SetLists: React.FC<SetListsProps> = ({ current, library, onPlay, onClose }) => {
  const [lists, setLists] = useState<SetList[]>(loadSetLists);
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const byId = new Map(library.map((t) => [t.id, t]));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const change = (next: SetList[]) => { setLists(next); storeSetLists(next); };

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !current.length) return;
    change(addSetList(lists, name, current.map((t) => t.id)));
    setNote(`Saved "${name.trim()}" with ${current.length} songs.`);
    setName('');
  };

  return createPortal(
    <div className="lz-modal" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="lz-box lz-wide" role="dialog" aria-modal="true" aria-label="Set lists">
        <h3>Set lists</h3>
        <form className="lz-row" onSubmit={save}>
          <input id="sl-name" value={name} maxLength={60} placeholder="Name this set" autoFocus onChange={(e) => setName(e.target.value)} />
          <button type="submit" className="dk-btn dk-on" disabled={!name.trim() || !current.length}>Save current set</button>
        </form>
        <p className="lz-hint">{note || (current.length ? `The current set has ${current.length} songs: the one playing, then the queue.` : 'Start Auto Mix or queue some songs, then save them here.')}</p>

        <div className="lz-list">
          {lists.length === 0 && <p className="lz-hint">No saved set lists yet.</p>}
          {lists.map((list) => {
            const songs = list.trackIds.map((id) => byId.get(id)).filter((t): t is Track => !!t);
            const missing = list.trackIds.length - songs.length;
            return (
              <div key={list.id} className="lz-item">
                <div>
                  <strong>{list.name}</strong>
                  <span title={songs.map((t) => t.title).join('\n')}>{songs.length} songs{missing ? `, ${missing} no longer in the library` : ''}</span>
                </div>
                <button type="button" className="dk-btn" disabled={!songs.length} onClick={() => { onPlay(songs); onClose(); }}><Play />Play</button>
                <button type="button" className="dk-btn" disabled={!songs.length} title="Split these songs ahead of time" onClick={() => { prepareStems(songs); setNote(`Preparing stems for "${list.name}".`); }}>Prepare stems</button>
                <button type="button" className="dk-btn" title={`Delete ${list.name}`} aria-label={`Delete ${list.name}`} onClick={() => { if (window.confirm(`Delete the set list "${list.name}"? Your songs stay in the library.`)) change(lists.filter((s) => s.id !== list.id)); }}><Trash2 /></button>
              </div>
            );
          })}
        </div>
        <div className="lz-row lz-end"><button type="button" className="dk-btn" onClick={onClose}>Close</button></div>
      </div>
    </div>,
    document.body
  );
};
