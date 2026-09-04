/**
 * LAZZYDJ MiniController
 * 
 * Refactored embedded DJ Automix controller designed for live monitoring
 * and transport control. Fully integrated into the workstation UI without
 * floating or viewport-docking overlays.
 */

import React, { useMemo } from 'react';
import {
  Play,
  Pause,
  SkipForward,
  ChevronDown,
  Sparkles,
  Zap,
  Sliders,
  CheckCircle2,
  Radio,
  Music,
  ArrowRight
} from 'lucide-react';
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts';
import { scoreGenreCompatibility } from '../utils/genreAnalysis';
import { scoreCompatibility } from '../audio/harmonicMixing';
import { Track } from '../types';

// ============================================================================
// Types
// ============================================================================

export type MiniTransitionMode = 'Smooth' | 'Cut' | 'Mashup' | 'Echo';

export interface MiniTrackSummary {
  id?: string;
  title: string;
  artist?: string;
  genre?: string;
  key?: string;
  camelotKey?: string;
  bpm?: number;
}

export interface MiniAutomixState {
  isActive: boolean;
  isPaused?: boolean;
  currentTrack: MiniTrackSummary | Track | null;
  nextTrack: MiniTrackSummary | Track | null;
  bpm?: { outgoing: number; incoming: number } | number;
  transitionMode: MiniTransitionMode | string;
  transitionProgress?: number; // 0 to 1
  genreMatch?: number; // 0 to 100
  keyCompat?: number; // 0 to 100
}

export type DockCorner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

export interface MiniControllerProps {
  automixState: MiniAutomixState;
  onPause: () => void;
  onResume: () => void;
  onSkip: () => void;
  onTransitionModeChange: (mode: MiniTransitionMode) => void;
  initialCorner?: DockCorner;
  enableKeyboardShortcuts?: boolean;
  className?: string;
  isEmbedded?: boolean;
}

const TRANSITION_MODES: Array<{
  id: MiniTransitionMode;
  label: string;
  description: string;
  shortcut: string;
}> = [
  { id: 'Smooth', label: 'Smooth', description: 'Phrase-aligned constant power blend', shortcut: '1' },
  { id: 'Cut', label: 'Cut', description: 'Instant downbeat drop cut', shortcut: '2' },
  { id: 'Mashup', label: 'Mashup', description: 'Dual-deck layered stems blend', shortcut: '3' },
  { id: 'Echo', label: 'Echo', description: 'High-pass echo-out tail drop', shortcut: '4' },
];

export const MiniController: React.FC<MiniControllerProps> = ({
  automixState,
  onPause,
  onResume,
  onSkip,
  onTransitionModeChange,
  enableKeyboardShortcuts = true,
  className = '',
}) => {
  const {
    isActive,
    isPaused = false,
    currentTrack,
    nextTrack,
    bpm,
    transitionMode,
    transitionProgress = 0,
  } = automixState;

  // --------------------------------------------------------------------------
  // Normalize BPM & Track Data
  // --------------------------------------------------------------------------

  const outgoingBpm = useMemo(() => {
    if (typeof bpm === 'object' && bpm !== null && 'outgoing' in bpm) {
      return Math.round(bpm.outgoing);
    }
    if (typeof bpm === 'number') {
      return Math.round(bpm);
    }
    return 124;
  }, [bpm]);

  const incomingBpm = useMemo(() => {
    if (typeof bpm === 'object' && bpm !== null && 'incoming' in bpm) {
      return Math.round(bpm.incoming);
    }
    if (typeof bpm === 'number') {
      return Math.round(bpm);
    }
    return 126;
  }, [bpm]);

  // --------------------------------------------------------------------------
  // Compatibility Scores
  // --------------------------------------------------------------------------

  const genreMatchPercent = useMemo(() => {
    if (automixState.genreMatch !== undefined) return automixState.genreMatch;
    if (currentTrack?.genre && nextTrack?.genre) {
      const score = scoreGenreCompatibility(currentTrack.genre, nextTrack.genre);
      return Math.round(score * 100);
    }
    return 85;
  }, [automixState.genreMatch, currentTrack?.genre, nextTrack?.genre]);

  const keyCompatPercent = useMemo(() => {
    if (automixState.keyCompat !== undefined) return automixState.keyCompat;
    const c1 = currentTrack?.camelotKey || currentTrack?.key;
    const c2 = nextTrack?.camelotKey || nextTrack?.key;
    if (c1 && c2) {
      return scoreCompatibility(c1, c2);
    }
    return 90;
  }, [automixState.keyCompat, currentTrack, nextTrack]);

  // --------------------------------------------------------------------------
  // Keyboard Shortcuts
  // --------------------------------------------------------------------------

  useKeyboardShortcuts(
    {
      onTogglePlayPause: () => {
        if (isActive && !isPaused) onPause();
        else onResume();
      },
      onSkipNext: onSkip,
      onSelectMode: (index) => {
        if (index >= 0 && index < TRANSITION_MODES.length) {
          onTransitionModeChange(TRANSITION_MODES[index].id);
        }
      },
    },
    { enabled: enableKeyboardShortcuts }
  );

  const progressPercent = Math.min(100, Math.max(0, Math.round(transitionProgress * 100)));

  return (
    <div
      id="embedded-mini-controller"
      className={`w-full bg-[#0d121c] border border-slate-800 rounded-lg p-2.5 flex flex-col gap-2 font-mono select-none ${className}`}
      role="region"
      aria-label="Automix Controller"
    >
      {/* Header Bar */}
      <div className="flex items-center justify-between pb-2 border-b border-slate-800/80">
        <div className="flex items-center gap-2">
          <span
            className={`w-2.5 h-2.5 rounded-full ${
              isActive && !isPaused
                ? 'bg-emerald-400 animate-ping shadow-[0_0_8px_#34d399]'
                : isActive && isPaused
                ? 'bg-amber-400'
                : 'bg-slate-600'
            }`}
          />
          <span className="font-black text-xs tracking-wider text-slate-200">
            {isActive ? (isPaused ? 'AUTOMIX PAUSED' : 'LIVE AUTOMIX') : 'AUTOMIX READY'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 text-[11px] bg-slate-900 px-2 py-0.5 rounded border border-slate-800">
            <span className="text-white font-bold">{outgoingBpm}</span>
            <ArrowRight className="w-2.5 h-2.5 text-cyan-400" />
            <span className="text-slate-300 font-bold">{incomingBpm}</span>
            <span className="text-slate-500 text-[10px]">BPM</span>
          </div>

          <button
            type="button"
            onClick={isActive && !isPaused ? onPause : onResume}
            className={`px-2.5 py-1 rounded text-xs font-black flex items-center gap-1.5 transition-all cursor-pointer ${
              isActive && !isPaused
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/50 hover:bg-amber-500/30'
                : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/50 hover:bg-emerald-500/30'
            }`}
          >
            {isActive && !isPaused ? <Pause className="w-3 h-3 fill-current" /> : <Play className="w-3 h-3 fill-current" />}
            <span>{isActive && !isPaused ? 'PAUSE' : 'RESUME'}</span>
          </button>

          <button
            type="button"
            onClick={onSkip}
            className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-700 rounded text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer"
            title="Skip to next track"
          >
            <SkipForward className="w-3 h-3" />
            <span>SKIP</span>
          </button>
        </div>
      </div>

      {/* Track Info & Compatibility Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
        {/* Track Sequence */}
        <div className="flex flex-col gap-1 p-2 rounded bg-slate-950 border border-slate-800/80">
          <div className="flex items-center justify-between text-[10px] text-slate-500 font-bold">
            <span>SEQUENCE</span>
            <span>{progressPercent}% TRANSITION</span>
          </div>
          <div className="truncate">
            <span className="text-slate-400">Current: </span>
            <span className="text-white font-bold">{currentTrack?.title || 'No track playing'}</span>
          </div>
          <div className="truncate">
            <span className="text-slate-400">Next: </span>
            <span className="text-cyan-300 font-bold">{nextTrack?.title || 'No track queued'}</span>
          </div>
          {/* Progress bar */}
          <div className="w-full h-1.5 bg-slate-900 rounded-full overflow-hidden border border-slate-800 mt-0.5">
            <div
              className="h-full bg-gradient-to-r from-cyan-400 via-sky-400 to-emerald-400 transition-all duration-300"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>

        {/* Compatibility & Mode */}
        <div className="flex flex-col gap-1.5 p-2 rounded bg-slate-950 border border-slate-800/80">
          <div className="flex items-center justify-between text-[10px] text-slate-500 font-bold">
            <span>COMPATIBILITY & MODE</span>
            <span className="text-cyan-400 font-bold">{transitionMode.toUpperCase()}</span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <div className="bg-slate-900 px-2 py-1 rounded border border-slate-800 flex items-center justify-between">
              <span className="text-[10px] text-slate-400">Key:</span>
              <span className="text-emerald-400 font-bold text-xs">{keyCompatPercent}%</span>
            </div>
            <div className="bg-slate-900 px-2 py-1 rounded border border-slate-800 flex items-center justify-between">
              <span className="text-[10px] text-slate-400">Genre:</span>
              <span className="text-cyan-400 font-bold text-xs">{genreMatchPercent}%</span>
            </div>
          </div>
          {/* Quick mode selector */}
          <div className="grid grid-cols-4 gap-1">
            {TRANSITION_MODES.map((m) => {
              const active = transitionMode.toLowerCase() === m.id.toLowerCase();
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onTransitionModeChange(m.id)}
                  className={`py-0.5 rounded text-[10px] font-bold border transition-colors ${
                    active
                      ? 'bg-cyan-950 text-cyan-300 border-cyan-500'
                      : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                  }`}
                  title={m.description}
                >
                  {m.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
