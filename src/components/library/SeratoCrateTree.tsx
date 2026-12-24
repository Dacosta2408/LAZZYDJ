import React, { useState } from 'react';
import { Playlist } from '../../types';
import { 
  Folder, 
  FolderOpen, 
  Layers, 
  History, 
  Zap, 
  Plus, 
  Trash2, 
  Music, 
  Check, 
  X,
  HardDrive,
  Monitor,
  Video,
  Radio,
  Cloud,
  Disc3,
  ChevronRight,
  ChevronDown
} from 'lucide-react';

interface SeratoCrateTreeProps {
  playlists: Playlist[];
  activePlaylistId: string;
  onSelectPlaylist: (id: string) => void;
  onCreatePlaylist: (name: string, isSmart?: boolean) => void;
  onDeletePlaylist: (id: string) => void;
  onAddFolder: () => void;
  onDropOnCrate?: (playlistId: string, trackId: string) => void;
  totalTrackCount: number;
  prepareCount: number;
  historyCount: number;
  activeView: 'crates' | 'prepare' | 'history' | 'files';
  onSelectView: (view: 'crates' | 'prepare' | 'history' | 'files') => void;
}

export const SeratoCrateTree: React.FC<SeratoCrateTreeProps> = ({
  playlists,
  activePlaylistId,
  onSelectPlaylist,
  onCreatePlaylist,
  onDeletePlaylist,
  onAddFolder,
  onDropOnCrate,
  totalTrackCount,
  prepareCount,
  historyCount,
  activeView,
  onSelectView,
}) => {
  const [isCreatingCrate, setIsCreatingCrate] = useState(false);
  const [isCreatingSmartCrate, setIsCreatingSmartCrate] = useState(false);
  const [newCrateName, setNewCrateName] = useState('');
  const [isPlaylistsExpanded, setIsPlaylistsExpanded] = useState(true);

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCrateName.trim()) return;
    onCreatePlaylist(newCrateName.trim(), isCreatingSmartCrate);
    setNewCrateName('');
    setIsCreatingCrate(false);
    setIsCreatingSmartCrate(false);
  };

  return (
    <div className="w-full flex-1 min-h-0 bg-[#090b10] rounded-md border border-slate-800/90 flex flex-col font-mono text-xs select-none overflow-y-auto">
      {/* Folder Navigation Title */}
      <div className="px-2.5 py-1.5 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between text-[10px] text-slate-400 font-bold uppercase tracking-wider">
        <span>FOLDERS & CRATES</span>
        <div className="flex items-center gap-1">
          <button
            onClick={() => {
              setIsCreatingCrate(true);
              setIsCreatingSmartCrate(false);
            }}
            className="text-cyan-400 hover:text-cyan-300 p-0.5 hover:bg-slate-800 rounded transition-colors"
            title="Create New Crate"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* System Panes */}
      <div className="p-1 border-b border-slate-800/80 flex flex-col gap-0.5">
        {/* All Audio */}
        <button
          onClick={() => {
            onSelectView('crates');
            onSelectPlaylist('pl-all');
          }}
          className={`w-full px-2 py-1 rounded text-left flex items-center justify-between transition-colors ${
            activeView === 'crates' && activePlaylistId === 'pl-all'
              ? 'bg-cyan-950/70 text-cyan-300 border border-cyan-600/40 font-bold'
              : 'text-slate-300 hover:bg-slate-900 hover:text-white'
          }`}
        >
          <div className="flex items-center gap-2 truncate">
            <Music className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span className="truncate">All Audio</span>
          </div>
          <span className="text-[10px] text-slate-500 font-normal">({totalTrackCount})</span>
        </button>

        {/* My Computer / Hard Drive */}
        <button
          onClick={() => onSelectView('files')}
          className={`w-full px-2 py-1 rounded text-left flex items-center justify-between transition-colors ${
            activeView === 'files'
              ? 'bg-sky-950/70 text-sky-300 border border-sky-600/40 font-bold'
              : 'text-slate-300 hover:bg-slate-900 hover:text-white'
          }`}
        >
          <div className="flex items-center gap-2 truncate">
            <HardDrive className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span className="truncate">Add from Computer</span>
          </div>
          
        </button>

        {/* Prepare */}
        <button
          onClick={() => onSelectView('prepare')}
          className={`w-full px-2 py-1 rounded text-left flex items-center justify-between transition-colors ${
            activeView === 'prepare'
              ? 'bg-amber-950/70 text-amber-300 border border-amber-600/40 font-bold'
              : 'text-slate-300 hover:bg-slate-900 hover:text-white'
          }`}
        >
          <div className="flex items-center gap-2 truncate">
            <Layers className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span className="truncate">Prepare</span>
          </div>
          {prepareCount > 0 ? (
            <span className="px-1.5 py-0.2 rounded-full text-[9px] bg-amber-500 text-slate-950 font-extrabold">
              {prepareCount}
            </span>
          ) : (
            <span className="text-[10px] text-slate-500 font-normal">(0)</span>
          )}
        </button>

        {/* History */}
        <button
          onClick={() => onSelectView('history')}
          className={`w-full px-2 py-1 rounded text-left flex items-center justify-between transition-colors ${
            activeView === 'history'
              ? 'bg-cyan-950/70 text-cyan-300 border border-cyan-600/40 font-bold'
              : 'text-slate-300 hover:bg-slate-900 hover:text-white'
          }`}
        >
          <div className="flex items-center gap-2 truncate">
            <History className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span className="truncate">History</span>
          </div>
          <span className="text-[10px] text-slate-500 font-normal">({historyCount})</span>
        </button>
      </div>

      {/* New Crate Form */}
      {isCreatingCrate && (
        <form onSubmit={handleCreateSubmit} className="p-1.5 bg-slate-900 border-b border-cyan-800 flex items-center gap-1">
          <input
            type="text"
            placeholder={isCreatingSmartCrate ? 'Smart Crate Name...' : 'Crate Name...'}
            value={newCrateName}
            onChange={(e) => setNewCrateName(e.target.value)}
            autoFocus
            className="w-full bg-[#090b10] border border-cyan-500/50 rounded px-1.5 py-0.5 text-xs text-white focus:outline-none"
          />
          <button type="submit" className="p-1 bg-cyan-500 text-slate-950 rounded font-bold hover:bg-cyan-400">
            <Check className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => setIsCreatingCrate(false)}
            className="p-1 text-slate-400 hover:text-white"
          >
            <X className="w-3 h-3" />
          </button>
        </form>
      )}

      {/* Playlists & Subcrates Section */}
      <div className="library-crates-scroll flex-1 min-h-0 overflow-y-auto p-1 flex flex-col gap-0.5">
        <div 
          onClick={() => setIsPlaylistsExpanded(!isPlaylistsExpanded)}
          className="px-2 pt-1 pb-0.5 text-[9px] text-slate-500 font-bold uppercase tracking-wider flex items-center justify-between cursor-pointer hover:text-slate-300"
        >
          <div className="flex items-center gap-1">
            {isPlaylistsExpanded ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
            <span>PLAYLISTS</span>
          </div>
          <span className="text-slate-600 font-normal">{playlists.filter((p) => p.id !== 'pl-all').length} crates</span>
        </div>

        {isPlaylistsExpanded && playlists
          .filter((p) => p.id !== 'pl-all')
          .map((pl) => {
            const isSelected = activeView === 'crates' && activePlaylistId === pl.id;
            const isSmart = pl.id.includes('smart') || pl.iconType === 'smart';

            return (
              <div
                key={pl.id}
                onDragOver={(e) => {
                  if (pl.isCustom && e.dataTransfer.types.includes('application/x-lazydj-track')) e.preventDefault();
                }}
                onDrop={(e) => {
                  const trackId = e.dataTransfer.getData('application/x-lazydj-track');
                  if (!pl.isCustom || !trackId) return;
                  e.preventDefault();
                  e.stopPropagation();
                  onDropOnCrate?.(pl.id, trackId);
                }}
                onClick={() => {
                  onSelectView('crates');
                  onSelectPlaylist(pl.id);
                }}
                className={`group px-2 py-1 rounded flex items-center justify-between cursor-pointer transition-colors ${
                  isSelected
                    ? 'bg-slate-800 text-cyan-300 font-bold border border-cyan-500/40'
                    : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-2 truncate">
                  {isSmart ? (
                    <Zap className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  ) : (
                    <Folder className={`w-3.5 h-3.5 shrink-0 ${isSelected ? 'text-cyan-400' : 'text-slate-400 group-hover:text-cyan-400'}`} />
                  )}
                  <span className="truncate text-xs">{pl.name}</span>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <span className="text-[10px] text-slate-500">({pl.tracks.length})</span>
                  {pl.isCustom && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeletePlaylist(pl.id);
                      }}
                      className="opacity-0 group-hover:opacity-100 p-0.5 text-slate-500 hover:text-rose-400 transition-opacity"
                      title="Delete Crate"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
      </div>

      {/* Action Footer */}
      <div className="sticky bottom-0 mt-auto shrink-0 p-1.5 bg-slate-900 border-t border-slate-800 flex items-center gap-1.5">
        <button
          onClick={onAddFolder}
          className="flex-1 py-1 px-1.5 rounded bg-cyan-950 hover:bg-cyan-900 text-cyan-200 border border-cyan-700 text-[10px] font-bold flex items-center justify-center gap-1"
          title="Add a folder from any drive as a crate"
        >
          <FolderOpen className="w-3 h-3" />
          <span>+ Folder</span>
        </button>
        <button
          onClick={() => {
            setIsCreatingCrate(true);
            setIsCreatingSmartCrate(false);
          }}
          className="flex-1 py-1 px-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[10px] font-bold flex items-center justify-center gap-1 transition-colors"
          title="Add normal DJ Crate"
        >
          <Plus className="w-3 h-3 text-cyan-400" />
          <span>+ Crate</span>
        </button>

        <button
          onClick={() => {
            setIsCreatingCrate(true);
            setIsCreatingSmartCrate(true);
          }}
          className="flex-1 py-1 px-1.5 rounded bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 text-[10px] font-bold flex items-center justify-center gap-1 transition-colors"
          title="Add Smart Crate"
        >
          <Zap className="w-3 h-3 text-amber-400" />
          <span>+ Smart</span>
        </button>
      </div>
    </div>
  );
};
