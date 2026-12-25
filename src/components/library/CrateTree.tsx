// Folders and crates on the left of the library. Folders hold crates; crates hold songs.
import React, { useEffect, useState } from 'react';
import { STEMS_CRATE } from '../../utils/stems';
import { createPortal } from 'react-dom';
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Folder, FolderInput, FolderPlus, HardDrive, History, Layers, ListMusic, MoreHorizontal, Music, Pencil, Plus, Trash2, Upload, Waves, Zap } from 'lucide-react';
import { Playlist } from '../../types';
import { SPOTIFY_ENABLED } from '../../features';
import { FX_DECKS, FxDeck, useDjFx } from '../../utils/djfx';
import { DECK_COLOR, DECK_NUMBER } from '../waveform';

export type LibraryView = 'crates' | 'prepare' | 'history' | 'files' | 'djfx' | 'spotify';
const CRATE_TYPE = 'application/x-lazydj-crate';
const SONG_TYPE = 'application/x-lazydj-track';

export const isFolder = (p: Playlist) => p.iconType === 'folder';

/** True when `id` is `ancestor` or sits somewhere inside it */
export function isInside(list: Playlist[], id: string | undefined, ancestor: string): boolean {
  for (let step = 0; id && step < 50; step++) {
    if (id === ancestor) return true;
    id = list.find((p) => p.id === id)?.parentId;
  }
  return false;
}

interface Props {
  playlists: Playlist[];
  activePlaylistId: string;
  onSelectPlaylist: (id: string) => void;
  onCreate: (name: string, options: { folder?: boolean; parentId?: string }) => string;
  onCreateSmart: () => void;
  onRename: (id: string, name: string) => void;
  onDelete: (id: string) => void;
  onMove: (id: string, parentId?: string) => void;
  onShift: (id: string, delta: 1 | -1) => void;
  onAddSongs: (id: string) => void;
  onImportFolder: () => void;
  onDropSong?: (playlistId: string, trackId: string) => void;
  totalTrackCount: number;
  prepareCount: number;
  historyCount: number;
  activeView: LibraryView;
  onSelectView: (view: LibraryView) => void;
  djDeck: FxDeck;
  onDjDeck: (deck: FxDeck) => void;
}

export const CrateTree: React.FC<Props> = (props) => {
  const { playlists, activePlaylistId, activeView } = props;
  const [creating, setCreating] = useState<{ folder: boolean; parentId?: string } | null>(null);
  const [name, setName] = useState('');
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const [menu, setMenu] = useState<{ id: string; x: number; y: number; move?: boolean } | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const { pads } = useDjFx();

  const items = playlists.filter((p) => p.id !== 'pl-all');
  const known = new Set(items.map((p) => p.id));
  const childrenOf = (parent?: string) => items.filter((p) => (parent ? p.parentId === parent : !p.parentId || !known.has(p.parentId)));
  const active = items.find((p) => p.id === activePlaylistId);
  const activeFolder = activeView === 'crates' && active ? (isFolder(active) ? active.id : active.parentId) : undefined;

  useEffect(() => {
    if (!menu) return;
    const close = (e: Event) => { if (!(e.target as HTMLElement).closest?.('.lt-menu, .lt-more')) setMenu(null); };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(null);
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', key);
    return () => { window.removeEventListener('pointerdown', close); window.removeEventListener('keydown', key); };
  }, [menu]);

  const open = (id: string) => { props.onSelectView('crates'); props.onSelectPlaylist(id); };
  const start = (folder: boolean, parentId = activeFolder) => { setCreating({ folder, parentId }); setName(''); setMenu(null); };
  const create = (addSongs: boolean) => {
    if (!creating) return;
    const title = name.trim() || (creating.folder ? 'New folder' : 'New crate');
    const id = props.onCreate(title, creating);
    if (creating.parentId) setClosed((c) => { const next = new Set(c); next.delete(creating.parentId!); return next; });
    props.onSelectView('crates');
    setCreating(null);
    if (addSongs) props.onAddSongs(id);
  };

  const dragOver = (e: React.DragEvent, target: string, accepts: boolean, songs: boolean) => {
    const types = e.dataTransfer.types;
    if (!(accepts && types.includes(CRATE_TYPE)) && !(songs && types.includes(SONG_TYPE))) return;
    e.preventDefault();
    e.stopPropagation();
    setOver(target);
  };
  const drop = (e: React.DragEvent, target?: Playlist) => {
    setOver(null);
    const crate = e.dataTransfer.getData(CRATE_TYPE);
    const song = e.dataTransfer.getData(SONG_TYPE);
    if (!crate && !song) return;
    e.preventDefault();
    e.stopPropagation();
    if (crate && (!target || isFolder(target))) props.onMove(crate, target?.id);
    else if (song && target && !isFolder(target) && !target.smartCriteria) props.onDropSong?.(target.id, song);
  };

  const row = (p: Playlist, depth: number): React.ReactNode => {
    const folder = isFolder(p);
    const shut = closed.has(p.id);
    const selected = activeView === 'crates' && activePlaylistId === p.id;
    return (
      <React.Fragment key={p.id}>
        <div
          className={`lt-row ${selected ? 'is-on' : ''} ${over === p.id ? 'is-over' : ''}`}
          style={{ paddingLeft: 6 + depth * 14 }}
          data-crate={p.name}
          draggable={renaming?.id !== p.id && p.id !== STEMS_CRATE}
          onDragStart={(e) => { e.dataTransfer.setData(CRATE_TYPE, p.id); e.dataTransfer.effectAllowed = 'move'; }}
          onDragOver={(e) => dragOver(e, p.id, folder, !folder && !p.smartCriteria)}
          onDragLeave={() => setOver(null)}
          onDrop={(e) => drop(e, p)}
          onClick={() => open(p.id)}
          onContextMenu={(e) => { e.preventDefault(); if (p.id !== STEMS_CRATE) setMenu({ id: p.id, x: e.clientX, y: e.clientY }); }}
        >
          {folder ? (
            <button type="button" className="lt-twist" aria-label={shut ? 'Open folder' : 'Close folder'} onClick={(e) => { e.stopPropagation(); setClosed((c) => { const next = new Set(c); if (!next.delete(p.id)) next.add(p.id); return next; }); }}>
              {shut ? <ChevronRight /> : <ChevronDown />}
            </button>
          ) : <span className="lt-twist" />}
          {folder ? <Folder className="lt-ico lt-ico--folder" /> : p.iconType === 'smart' || p.smartCriteria ? <Zap className="lt-ico lt-ico--smart" /> : <ListMusic className="lt-ico" />}
          {renaming?.id === p.id ? (
            <input
              className="lt-input"
              autoFocus
              value={renaming.name}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => setRenaming({ id: p.id, name: e.target.value })}
              onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setRenaming(null); }}
              onBlur={() => { if (renaming.name.trim()) props.onRename(p.id, renaming.name.trim()); setRenaming(null); }}
            />
          ) : (
            <button type="button" className="lt-name">{p.name}</button>
          )}
          <span className="lt-count">{p.tracks.length}</span>
          {p.id !== STEMS_CRATE && <button type="button" className="lt-more" aria-label={`Manage ${p.name}`} title="Manage" onClick={(e) => { e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); setMenu(menu?.id === p.id ? null : { id: p.id, x: r.right, y: r.bottom }); }}><MoreHorizontal /></button>}
        </div>
        {folder && !shut && childrenOf(p.id).map((child) => row(child, depth + 1))}
      </React.Fragment>
    );
  };

  const target = menu && items.find((p) => p.id === menu.id);
  const siblings = target ? childrenOf(target.parentId && known.has(target.parentId) ? target.parentId : undefined) : [];
  const system = (view: LibraryView, label: string, icon: React.ReactNode, count?: number, onClick = () => props.onSelectView(view), on = activeView === view) => (
    <button type="button" className={`lt-row lt-sys ${on ? 'is-on' : ''}`} onClick={onClick}>
      {icon}<span className="lt-name">{label}</span>{count !== undefined && <span className="lt-count">{count}</span>}
    </button>
  );

  return (
    <div id="crate-tree" className="lt">
      <div className="lt-scroll">
        <div className="lt-card">
          {system('crates', 'All Audio', <Music className="lt-ico" />, props.totalTrackCount, () => open('pl-all'), activeView === 'crates' && activePlaylistId === 'pl-all')}
          {system('files', 'Add from Computer', <HardDrive className="lt-ico" />)}
          {system('prepare', 'Prepare', <Layers className="lt-ico" />, props.prepareCount)}
          {system('history', 'History', <History className="lt-ico" />, props.historyCount)}
        </div>

        <div className="lt-card">
          <div
            className={`lt-title ${over === 'top' ? 'is-over' : ''}`}
            title="Drag a crate or folder here to take it out of a folder"
            onDragOver={(e) => dragOver(e, 'top', true, false)}
            onDragLeave={() => setOver(null)}
            onDrop={(e) => drop(e)}
          >
            FOLDERS &amp; CRATES
          </div>
          <div className="lt-new">
            <button id="btn-new-crate" type="button" className="lib-key" onClick={() => start(false)} title="A list of songs"><Plus />Crate</button>
            <button id="btn-new-folder" type="button" className="lib-key" onClick={() => start(true)} title="Holds crates"><FolderPlus />Folder</button>
            <button type="button" className="lib-key" onClick={props.onCreateSmart} title="A crate that fills itself from rules"><Zap />Smart</button>
          </div>
          {creating && (
            <form className="lt-create" onSubmit={(e) => { e.preventDefault(); create(false); }}>
              <input id="crate-name" className="lt-input" autoFocus placeholder={creating.folder ? 'Folder name' : 'Crate name'} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setCreating(null)} />
              {creating.parentId && <span className="lib-muted">Inside {items.find((p) => p.id === creating.parentId)?.name}</span>}
              {!creating.folder && <button id="btn-create-add" type="button" className="lib-key lib-key--go" onClick={() => create(true)}><Upload />Create and add songs</button>}
              <div className="lt-new">
                <button type="submit" className="lib-key">Create{creating.folder ? '' : ' empty'}</button>
                <button type="button" className="lib-key" onClick={() => setCreating(null)}>Cancel</button>
              </div>
            </form>
          )}
          {childrenOf().map((p) => row(p, 0))}
          {items.length === 0 && <p className="lib-muted lt-hint">No crates yet.</p>}
        </div>

        <div className="lt-card">
          <div className="lt-title">DJ FX</div>
          {FX_DECKS.map((d) => (
            <button key={d} type="button" id={`tree-djfx-${d.toLowerCase()}`} className={`lt-row lt-sys ${activeView === 'djfx' && props.djDeck === d ? 'is-on' : ''}`} onClick={() => { props.onDjDeck(d); props.onSelectView('djfx'); }}>
              <Waves className="lt-ico" style={{ color: DECK_COLOR[d] }} /><span className="lt-name">Deck {DECK_NUMBER[d]}</span><span className="lt-count">{pads[d].length}</span>
            </button>
          ))}
        </div>

        {SPOTIFY_ENABLED && (
          <div className="lt-card">
            <button type="button" id="tree-spotify" className={`lt-row lt-sys ${activeView === 'spotify' ? 'is-on' : ''}`} onClick={() => props.onSelectView('spotify')}>
              <span className="lt-spotify" aria-hidden="true"><i /><i /><i /></span><span className="lt-name">Spotify</span>
            </button>
          </div>
        )}
      </div>

      {menu && target && createPortal(
        <div className="lt-menu" role="menu" style={{ left: Math.min(menu.x, window.innerWidth - 220), top: Math.min(menu.y + 4, window.innerHeight - 300) }}>
          <strong>{target.name}</strong>
          {menu.move ? (
            <>
              <button type="button" onClick={() => { props.onMove(target.id); setMenu(null); }}>Top level</button>
              {items.filter((p) => isFolder(p) && !isInside(items, p.id, target.id)).map((p) => (
                <button type="button" key={p.id} onClick={() => { props.onMove(target.id, p.id); setMenu(null); }}><Folder />{p.name}</button>
              ))}
            </>
          ) : (
            <>
              {isFolder(target) ? (
                <>
                  <button type="button" onClick={() => start(false, target.id)}><Plus />New crate inside</button>
                  <button type="button" onClick={() => start(true, target.id)}><FolderPlus />New folder inside</button>
                </>
              ) : !target.smartCriteria && (
                <button type="button" onClick={() => { setMenu(null); props.onAddSongs(target.id); }}><Upload />Add songs from PC</button>
              )}
              <button type="button" onClick={() => { setRenaming({ id: target.id, name: target.name }); setMenu(null); }}><Pencil />Rename</button>
              <button type="button" onClick={() => setMenu({ ...menu, move: true })}><FolderInput />Move to folder…</button>
              <button type="button" disabled={siblings.indexOf(target) === 0} onClick={() => props.onShift(target.id, -1)}><ArrowUp />Move up</button>
              <button type="button" disabled={siblings.indexOf(target) === siblings.length - 1} onClick={() => props.onShift(target.id, 1)}><ArrowDown />Move down</button>
              <button type="button" className="is-danger" onClick={() => {
                setMenu(null);
                const what = isFolder(target) ? 'folder? What is inside moves up a level.' : 'crate? The songs stay in your library.';
                if (window.confirm(`Delete the "${target.name}" ${what}`)) props.onDelete(target.id);
              }}><Trash2 />Delete</button>
            </>
          )}
        </div>,
        document.body,
      )}
    </div>
  );
};
