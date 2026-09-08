import React from 'react';
import { Track } from '../../types';
import { CamelotKeyBadge } from './CamelotKeyBadge';
import { Layers, Trash2, ArrowRight, Play, X, Music2 } from 'lucide-react';

interface SeratoPreparePaneProps {
  prepareTracks: Track[];
  onRemoveFromPrepare: (trackId: string) => void;
  onClearPrepare: () => void;
  onLoadTrackToDeck: (deckId: 'A' | 'B' | 'C' | 'D', track: Track) => void;
  deckACamelotKey: string;
  deckBCamelotKey: string;
  isFourDeck?: boolean;
}

export const SeratoPreparePane: React.FC<SeratoPreparePaneProps> = ({
  prepareTracks,
  onRemoveFromPrepare,
  onClearPrepare,
  onLoadTrackToDeck,
  deckACamelotKey,
  deckBCamelotKey,
  isFourDeck = false,
}) => {
  const totalSeconds = prepareTracks.reduce((acc, t) => acc + t.duration, 0);
  const totalMinutes = Math.floor(totalSeconds / 60);
  const totalRemainingSecs = Math.floor(totalSeconds % 60);

  return (
    <div className="flex-1 flex flex-col bg-[#0b0e14] rounded-md border border-slate-800/80 overflow-hidden font-mono">
      {/* Prepare Header */}
      <div className="flex items-center justify-between px-3 py-2 bg-slate-900/90 border-b border-slate-800 text-xs text-slate-300">
        <div className="flex items-center gap-2">
          <div className="w-5 h-5 rounded bg-amber-500/20 text-amber-400 flex items-center justify-center border border-amber-500/40">
            <Layers className="w-3.5 h-3.5" />
          </div>
          <div className="flex items-center gap-2">
            <span className="font-extrabold text-amber-300 tracking-wider">SERATO PREPARE PANEL</span>
            <span className="px-1.5 py-0.2 rounded text-[10px] bg-amber-950/60 border border-amber-800/80 text-amber-300 font-bold">
              {prepareTracks.length} QUEUED
            </span>
            <span className="text-[10px] text-slate-400">
              ({totalMinutes}m {totalRemainingSecs}s play time)
            </span>
          </div>
        </div>

        {prepareTracks.length > 0 && (
          <button
            onClick={onClearPrepare}
            className="px-2 py-0.5 rounded text-[10px] text-slate-400 hover:text-rose-300 hover:bg-rose-950/40 border border-slate-800 hover:border-rose-700/50 flex items-center gap-1 transition-colors"
            title="Clear all queued tracks from Prepare"
          >
            <Trash2 className="w-3 h-3" />
            <span>Clear Prepare</span>
          </button>
        )}
      </div>

      {/* Prepare Track List */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-800/50">
        {prepareTracks.length === 0 ? (
          <div className="p-8 text-center text-slate-500 flex flex-col items-center justify-center gap-2">
            <Layers className="w-8 h-8 text-slate-700" />
            <span className="text-xs font-semibold text-slate-400">Prepare Crate is Empty</span>
            <span className="text-[11px] text-slate-600 max-w-sm">
              Stage songs for your upcoming mix! Click the <strong className="text-amber-400">+ PREP</strong> button or drag tracks from the library table into this panel.
            </span>
          </div>
        ) : (
          prepareTracks.map((track, idx) => (
            <div
              key={`${track.id}-${idx}`}
              className="flex items-center justify-between px-3 py-2 hover:bg-slate-900/60 transition-colors group"
            >
              {/* Order & Title */}
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <span className="w-4 text-center text-[10px] text-slate-500 font-bold">
                  {idx + 1}
                </span>
                <div
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: track.accentColor || '#38bdf8' }}
                />
                <div className="flex flex-col min-w-0">
                  <span className="text-xs font-bold text-slate-200 group-hover:text-amber-300 truncate">
                    {track.title}
                  </span>
                  <span className="text-[10px] text-slate-400 truncate">
                    {track.artist} • {track.genre}
                  </span>
                </div>
              </div>

              {/* BPM & Key */}
              <div className="flex items-center gap-4 px-3 shrink-0">
                <span className="text-xs font-bold text-slate-200">
                  {track.bpm.toFixed(1)} <span className="text-[9px] text-slate-500 font-normal">BPM</span>
                </span>
                <CamelotKeyBadge
                  camelotKey={track.camelotKey}
                  musicalKey={track.key}
                  deckAKey={deckACamelotKey}
                  deckBKey={deckBCamelotKey}
                  size="sm"
                />
              </div>

              {/* Load & Dismiss actions */}
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  onClick={() => onLoadTrackToDeck('A', track)}
                  className="px-2 py-0.5 rounded bg-slate-900 hover:bg-cyan-500 hover:text-slate-950 text-cyan-400 border border-cyan-800 text-[10px] font-bold transition-colors"
                  title="Load to Deck 1 (A)"
                >
                  1
                </button>
                <button
                  onClick={() => onLoadTrackToDeck('B', track)}
                  className="px-2 py-0.5 rounded bg-slate-900 hover:bg-orange-500 hover:text-slate-950 text-orange-400 border border-orange-800 text-[10px] font-bold transition-colors"
                  title="Load to Deck 2 (B)"
                >
                  2
                </button>
                {isFourDeck && (
                  <>
                    <button
                      onClick={() => onLoadTrackToDeck('C', track)}
                      className="px-2 py-0.5 rounded bg-slate-900 hover:bg-emerald-500 hover:text-slate-950 text-emerald-400 border border-emerald-800 text-[10px] font-bold transition-colors"
                      title="Load to Deck 3 (C)"
                    >
                      3
                    </button>
                    <button
                      onClick={() => onLoadTrackToDeck('D', track)}
                      className="px-2 py-0.5 rounded bg-slate-900 hover:bg-purple-500 hover:text-slate-950 text-purple-400 border border-purple-800 text-[10px] font-bold transition-colors"
                      title="Load to Deck 4 (D)"
                    >
                      4
                    </button>
                  </>
                )}
                <button
                  onClick={() => onRemoveFromPrepare(track.id)}
                  className="p-1 text-slate-500 hover:text-rose-400 hover:bg-slate-800 rounded transition-colors"
                  title="Remove from Prepare"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
