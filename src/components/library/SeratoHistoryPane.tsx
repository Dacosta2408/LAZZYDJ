import React from 'react';
import { Track } from '../../types';
import { History, Download, Disc3, Clock, ArrowRight } from 'lucide-react';
import { CamelotKeyBadge } from './CamelotKeyBadge';

export interface HistoryItem {
  track: Track;
  deck: 'A' | 'B' | 'C' | 'D';
  timestamp: string;
}

interface SeratoHistoryPaneProps {
  historyItems: HistoryItem[];
  onLoadTrackToDeck: (deckId: 'A' | 'B' | 'C' | 'D', track: Track) => void;
  onClearHistory: () => void;
  isFourDeck?: boolean;
}

export const SeratoHistoryPane: React.FC<SeratoHistoryPaneProps> = ({
  historyItems,
  onLoadTrackToDeck,
  onClearHistory,
  isFourDeck = false,
}) => {
  const handleExportSetlist = () => {
    if (historyItems.length === 0) return;
    const textLines = [
      `# Serato DJ Live Set History - LazzyDJ Pro`,
      `# Date: ${new Date().toLocaleDateString()}`,
      `# Total Tracks Played: ${historyItems.length}`,
      '',
      ...historyItems.map(
        (h, i) =>
          `${i + 1}. [${h.timestamp}] Deck ${h.deck}: ${h.track.artist} - ${h.track.title} (${h.track.bpm} BPM, ${h.track.camelotKey}/${h.track.key})`
      ),
    ];
    const blob = new Blob([textLines.join('\n')], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Serato_Session_History_${new Date().toISOString().slice(0, 10)}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex-1 flex flex-col bg-[#0b0e14] rounded-md border border-slate-800/80 overflow-hidden font-mono">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 bg-slate-900/90 border-b border-slate-800 text-xs text-slate-300">
        <div className="flex items-center gap-2">
          <div className="w-5 h-5 rounded bg-cyan-500/20 text-cyan-400 flex items-center justify-center border border-cyan-500/40">
            <History className="w-3.5 h-3.5" />
          </div>
          <span className="font-extrabold text-cyan-300 tracking-wider">LIVE SESSION HISTORY</span>
          <span className="px-1.5 py-0.2 rounded text-[10px] bg-cyan-950/60 border border-cyan-800/80 text-cyan-300 font-bold">
            {historyItems.length} PLAYED
          </span>
        </div>

        <div className="flex items-center gap-2">
          {historyItems.length > 0 && (
            <>
              <button
                onClick={handleExportSetlist}
                className="px-2 py-0.5 rounded text-[10px] text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 border border-slate-700 flex items-center gap-1 transition-colors"
                title="Export setlist tracklist as text file"
              >
                <Download className="w-3 h-3 text-cyan-400" />
                <span>Export Setlist</span>
              </button>
              <button
                onClick={onClearHistory}
                className="px-2 py-0.5 rounded text-[10px] text-slate-500 hover:text-rose-400 transition-colors"
                title="Clear history session"
              >
                Clear
              </button>
            </>
          )}
        </div>
      </div>

      {/* History List */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-800/50">
        {historyItems.length === 0 ? (
          <div className="p-8 text-center text-slate-500 flex flex-col items-center justify-center gap-2">
            <Clock className="w-8 h-8 text-slate-700" />
            <span className="text-xs font-semibold text-slate-400">No session history yet</span>
            <span className="text-[11px] text-slate-600">
              Tracks loaded to Deck 1 or Deck 2 will be chronologically logged here.
            </span>
          </div>
        ) : (
          historyItems.map((item, idx) => (
            <div
              key={`${item.track.id}-${idx}`}
              className="flex items-center justify-between px-3 py-2 hover:bg-slate-900/60 transition-colors group"
            >
              {/* Index & Timestamp & Deck */}
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <span className="text-[10px] text-slate-500 w-5 font-bold">{idx + 1}</span>
                <span className="text-[10px] text-slate-400 bg-slate-900 px-1.5 py-0.5 rounded border border-slate-800">
                  {item.timestamp}
                </span>
                <span
                  className={`text-[9px] font-bold px-1.5 py-0.2 rounded border ${
                    item.deck === 'A'
                      ? 'bg-cyan-950/60 text-cyan-300 border-cyan-800'
                      : 'bg-orange-950/60 text-orange-300 border-orange-800'
                  }`}
                >
                  DECK {item.deck}
                </span>

                <div className="flex flex-col min-w-0 ml-1 truncate">
                  <span className="text-xs font-bold text-slate-200 group-hover:text-cyan-300 truncate">
                    {item.track.title}
                  </span>
                  <span className="text-[10px] text-slate-400 truncate">
                    {item.track.artist} • {item.track.genre}
                  </span>
                </div>
              </div>

              {/* BPM & Key */}
              <div className="flex items-center gap-3 px-3 shrink-0">
                <span className="text-xs font-bold text-slate-200">
                  {item.track.bpm.toFixed(1)} <span className="text-[9px] text-slate-500">BPM</span>
                </span>
                <CamelotKeyBadge
                  camelotKey={item.track.camelotKey}
                  musicalKey={item.track.key}
                  showHarmonicIndicator={false}
                  size="sm"
                />
              </div>

              {/* Reload options */}
              <div className="flex items-center gap-1 shrink-0">
                <button
                  onClick={() => onLoadTrackToDeck('A', item.track)}
                  className="px-2 py-0.5 rounded bg-slate-900 hover:bg-cyan-500 hover:text-slate-950 text-cyan-400 border border-cyan-800 text-[10px] font-bold transition-colors"
                  title="Load to Deck 1 (A)"
                >
                  1
                </button>
                <button
                  onClick={() => onLoadTrackToDeck('B', item.track)}
                  className="px-2 py-0.5 rounded bg-slate-900 hover:bg-orange-500 hover:text-slate-950 text-orange-400 border border-orange-800 text-[10px] font-bold transition-colors"
                  title="Load to Deck 2 (B)"
                >
                  2
                </button>
                {isFourDeck && (
                  <>
                    <button
                      onClick={() => onLoadTrackToDeck('C', item.track)}
                      className="px-2 py-0.5 rounded bg-slate-900 hover:bg-emerald-500 hover:text-slate-950 text-emerald-400 border border-emerald-800 text-[10px] font-bold transition-colors"
                      title="Load to Deck 3 (C)"
                    >
                      3
                    </button>
                    <button
                      onClick={() => onLoadTrackToDeck('D', item.track)}
                      className="px-2 py-0.5 rounded bg-slate-900 hover:bg-purple-500 hover:text-slate-950 text-purple-400 border border-purple-800 text-[10px] font-bold transition-colors"
                      title="Load to Deck 4 (D)"
                    >
                      4
                    </button>
                  </>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
