import React, { useState, useMemo } from 'react';
import {
  Play,
  Pause,
  SkipForward,
  Radio,
  Sparkles,
  Zap,
  Sliders,
  ChevronDown,
  ChevronUp,
  ArrowRight,
  Music,
  CheckCircle2,
  SlidersHorizontal,
  X,
  Square
} from 'lucide-react';
import { scoreGenreCompatibility } from '../utils/genreAnalysis';
import { scoreCompatibility } from '../audio/harmonicMixing';
import { Track } from '../types';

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

export interface AutomixToolbarControlProps {
  automixState: MiniAutomixState;
  onPause: () => void;
  onResume: () => void;
  onSkip: () => void;
  onStop?: () => void;
  onTransitionModeChange: (mode: MiniTransitionMode) => void;
  className?: string;
  isExpanded?: boolean;
  onToggleExpand?: () => void;
}

const TRANSITION_MODES: Array<{
  id: MiniTransitionMode;
  label: string;
  description: string;
}> = [
  { id: 'Smooth', label: 'Smooth', description: 'Phrase-aligned constant power blend' },
  { id: 'Cut', label: 'Cut', description: 'Instant downbeat drop cut' },
  { id: 'Mashup', label: 'Mashup', description: 'Dual-deck layered stems blend' },
  { id: 'Echo', label: 'Echo', description: 'High-pass echo-out tail drop' },
];

export const AutomixToolbarControl: React.FC<AutomixToolbarControlProps> = ({
  automixState,
  onPause,
  onResume,
  onSkip,
  onStop,
  onTransitionModeChange,
  className = '',
  isExpanded: controlledExpanded,
  onToggleExpand,
}) => {
  const [internalExpanded, setInternalExpanded] = useState(false);
  const isExpanded = controlledExpanded !== undefined ? controlledExpanded : internalExpanded;
  const toggleExpanded = onToggleExpand || (() => setInternalExpanded((prev) => !prev));

  const {
    isActive,
    isPaused = false,
    currentTrack,
    nextTrack,
    bpm,
    transitionMode,
    transitionProgress = 0,
  } = automixState;

  // Normalized BPMs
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

  // Compatibility Calculations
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

  const statusLabel = isActive ? (isPaused ? 'PAUSED' : 'LIVE AUTOMIX') : 'AUTOMIX READY';
  const progressPercent = Math.min(100, Math.max(0, Math.round(transitionProgress * 100)));

  return (
    <div
      id="embedded-automix-toolbar-control"
      className={`flex flex-col bg-[#0b0e15] border border-slate-800 rounded text-xs select-none transition-all ${className}`}
    >
      {/* 1. Primary Compact Inline Bar (Consistent with +Files, +Folder, Sync, Coverflow, Sampler) */}
      <div className="flex items-center justify-between gap-2 px-2 py-1">
        {/* Left: Status Beacon & Mode Indicator */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleExpanded}
            className="flex items-center gap-1.5 hover:opacity-90 cursor-pointer text-left"
            title="Toggle expanded Automix parameters"
          >
            <span
              className={`w-2 h-2 rounded-full transition-all ${
                isActive && !isPaused
                  ? 'bg-emerald-400 animate-ping shadow-[0_0_8px_#34d399]'
                  : isActive && isPaused
                  ? 'bg-amber-400'
                  : 'bg-slate-500'
              }`}
            />
            <span
              className={`font-black text-[10px] tracking-wider uppercase ${
                isActive && !isPaused
                  ? 'text-emerald-400'
                  : isActive && isPaused
                  ? 'text-amber-400'
                  : 'text-slate-400'
              }`}
            >
              {statusLabel}
            </span>
            {isExpanded ? (
              <ChevronUp className="w-3 h-3 text-slate-400" />
            ) : (
              <ChevronDown className="w-3 h-3 text-slate-400" />
            )}
          </button>

          {/* Quick BPM Outgoing -> Incoming readout */}
          <div className="hidden sm:flex items-center gap-1 text-[10px] font-mono text-slate-400 bg-slate-900/80 px-1.5 py-0.5 rounded border border-slate-800">
            <span className="text-white font-bold">{outgoingBpm}</span>
            <ArrowRight className="w-2.5 h-2.5 text-cyan-400" />
            <span className="text-slate-300 font-bold">{incomingBpm}</span>
            <span className="text-slate-500 text-[9px]">BPM</span>
          </div>
        </div>

        {/* Center: Track Now -> Next Preview */}
        <div className="flex-1 flex items-center justify-center gap-2 min-w-0 px-1 truncate">
          <div className="truncate flex items-center gap-1 text-[11px]">
            <span className="text-slate-400 font-medium">Now:</span>
            <span className="text-slate-200 font-bold truncate">
              {currentTrack?.title || 'No active track'}
            </span>
          </div>
          {nextTrack && (
            <div className="hidden md:flex items-center gap-1 text-[11px] text-slate-400 truncate border-l border-slate-800 pl-2">
              <span className="text-slate-500">Next:</span>
              <span className="text-cyan-300 font-medium truncate">
                {nextTrack.title}
              </span>
            </div>
          )}
        </div>

        {/* Right: Mode Badge, Progress & Quick Transport Buttons */}
        <div className="flex items-center gap-1.5 shrink-0">
          {/* Transition Mode Chip */}
          <div className="hidden lg:flex items-center gap-1 bg-slate-900 px-1.5 py-0.5 rounded border border-slate-800 text-[10px]">
            <span className="text-slate-500 font-semibold">MODE:</span>
            <span className="text-cyan-400 font-bold uppercase">{transitionMode}</span>
          </div>

          {/* Progress Indicator (if active) */}
          {isActive && progressPercent > 0 && (
            <div className="w-16 h-2 bg-slate-900 rounded-full overflow-hidden border border-slate-800 hidden sm:block">
              <div
                className="h-full bg-gradient-to-r from-cyan-500 to-emerald-400 transition-all duration-200"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          )}

          {/* Transport: Pause / Resume Button */}
          <button
            id="btn-automix-toolbar-pause-resume"
            type="button"
            onClick={isActive && !isPaused ? onPause : onResume}
            className={`px-2 py-0.5 rounded text-[10px] font-black flex items-center gap-1 transition-all cursor-pointer ${
              isActive && !isPaused
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 hover:bg-amber-500/30'
                : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 hover:bg-emerald-500/30'
            }`}
            title={isActive && !isPaused ? 'Pause Automix' : 'Resume / Trigger Automix'}
          >
            {isActive && !isPaused ? (
              <>
                <Pause className="w-2.5 h-2.5 fill-current" />
                <span className="hidden sm:inline">PAUSE</span>
              </>
            ) : (
              <>
                <Play className="w-2.5 h-2.5 fill-current" />
                <span className="hidden sm:inline">RESUME</span>
              </>
            )}
          </button>

          {/* Skip Next Button */}
          <button
            id="btn-automix-toolbar-skip"
            type="button"
            onClick={onSkip}
            className="px-2 py-0.5 bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-700 rounded text-[10px] font-bold flex items-center gap-1 transition-colors cursor-pointer"
            title="Skip to next track immediately"
          >
            <SkipForward className="w-2.5 h-2.5" />
            <span className="hidden sm:inline">SKIP</span>
          </button>

          {/* Explicit Stop Automix Button */}
          {onStop && (
            <button
              id="btn-automix-toolbar-stop"
              type="button"
              onClick={onStop}
              className="px-2 py-0.5 bg-rose-950/80 hover:bg-rose-900 text-rose-300 hover:text-white border border-rose-700/80 rounded text-[10px] font-bold flex items-center gap-1 transition-colors cursor-pointer"
              title="Stop Automix & return to manual deck control"
            >
              <Square className="w-2.5 h-2.5 fill-current" />
              <span className="hidden sm:inline">STOP</span>
            </button>
          )}
        </div>
      </div>

      {/* 2. Expandable Inline Control & Metadata Drawer */}
      {isExpanded && (
        <div className="p-2.5 bg-[#090b10] border-t border-slate-800/80 grid grid-cols-1 md:grid-cols-3 gap-2">
          {/* Card 1: Track Details & Transition Progress */}
          <div className="flex flex-col gap-1 p-2 bg-slate-900/60 rounded border border-slate-800">
            <div className="flex items-center justify-between text-[10px] font-bold text-slate-400">
              <span className="flex items-center gap-1">
                <Music className="w-3 h-3 text-cyan-400" />
                TRACK SEQUENCE
              </span>
              <span className="text-slate-500 font-mono">{progressPercent}% DONE</span>
            </div>

            <div className="flex flex-col gap-1 mt-0.5 text-[11px]">
              <div className="truncate">
                <span className="text-slate-400 text-[10px]">Now: </span>
                <span className="text-white font-bold">{currentTrack?.title || 'None loaded'}</span>
                {currentTrack?.artist && (
                  <span className="text-slate-500 text-[10px] ml-1">({currentTrack.artist})</span>
                )}
              </div>
              <div className="truncate">
                <span className="text-slate-400 text-[10px]">Next: </span>
                <span className="text-cyan-300 font-bold">{nextTrack?.title || 'End of crate'}</span>
                {nextTrack?.artist && (
                  <span className="text-slate-500 text-[10px] ml-1">({nextTrack.artist})</span>
                )}
              </div>
            </div>

            {/* Visual Progress Bar */}
            <div className="w-full h-1.5 bg-slate-950 rounded-full overflow-hidden border border-slate-800 mt-1">
              <div
                className="h-full bg-gradient-to-r from-cyan-400 via-sky-400 to-emerald-400 transition-all duration-300"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>

          {/* Card 2: Harmonic & Genre Compatibility Meters */}
          <div className="flex flex-col gap-1 p-2 bg-slate-900/60 rounded border border-slate-800">
            <div className="text-[10px] font-bold text-slate-400 flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-amber-400" />
              INTELLIGENT COMPATIBILITY
            </div>

            <div className="grid grid-cols-2 gap-2 mt-1">
              {/* Harmonic Key Compatibility */}
              <div className="flex flex-col p-1.5 rounded bg-slate-950/80 border border-slate-800/80">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="text-slate-400">Key Match</span>
                  <span
                    className={`font-black font-mono ${
                      keyCompatPercent >= 80
                        ? 'text-emerald-400'
                        : keyCompatPercent >= 60
                        ? 'text-amber-400'
                        : 'text-rose-400'
                    }`}
                  >
                    {keyCompatPercent}%
                  </span>
                </div>
                <div className="text-[9px] text-slate-500 mt-0.5 truncate">
                  {currentTrack?.camelotKey || '–'} → {nextTrack?.camelotKey || '–'}
                </div>
              </div>

              {/* Genre Compatibility */}
              <div className="flex flex-col p-1.5 rounded bg-slate-950/80 border border-slate-800/80">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="text-slate-400">Genre Flow</span>
                  <span
                    className={`font-black font-mono ${
                      genreMatchPercent >= 75
                        ? 'text-cyan-400'
                        : genreMatchPercent >= 50
                        ? 'text-amber-400'
                        : 'text-slate-400'
                    }`}
                  >
                    {genreMatchPercent}%
                  </span>
                </div>
                <div className="text-[9px] text-slate-500 mt-0.5 truncate">
                  {currentTrack?.genre || 'Auto'} → {nextTrack?.genre || 'Auto'}
                </div>
              </div>
            </div>
          </div>

          {/* Card 3: Transition Mode Quick Switcher */}
          <div className="flex flex-col gap-1 p-2 bg-slate-900/60 rounded border border-slate-800">
            <div className="text-[10px] font-bold text-slate-400 flex items-center gap-1">
              <Sliders className="w-3 h-3 text-cyan-400" />
              TRANSITION STYLE
            </div>

            <div className="grid grid-cols-2 gap-1 mt-1">
              {TRANSITION_MODES.map((m) => {
                const isSelected = transitionMode.toLowerCase() === m.id.toLowerCase();
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onTransitionModeChange(m.id)}
                    className={`px-1.5 py-1 rounded text-[10px] font-bold text-left transition-all border ${
                      isSelected
                        ? 'bg-cyan-950 text-cyan-300 border-cyan-500 shadow-[0_0_8px_rgba(6,182,212,0.35)]'
                        : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-slate-200'
                    }`}
                    title={m.description}
                  >
                    <div className="flex items-center justify-between">
                      <span>{m.label}</span>
                      {isSelected && <CheckCircle2 className="w-2.5 h-2.5 text-cyan-400" />}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
