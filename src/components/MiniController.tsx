/**
 * LAZZYDJ MiniController
 * 
 * Compact, floating, draggable DJ Automix controller designed for live monitoring
 * and fast transport control while automix runs in the background.
 * 
 * Features:
 * - Status Display: LIVE red beacon, outgoing -> incoming BPM, Now & Next track metadata
 * - Transport Controls: Pause (at next transition drop), Resume, Skip Next, Transition Mode selector
 * - Compatibility Meters: Real-time Genre match % & Camelot Key compatibility % with color coding
 * - Drag & Dock: Draggable across viewport with corner magnetic snapping (top-left/right, bottom-left/right)
 * - Collapsible: Double-click header or tap minimize button to switch between full 310x210px HUD and compact pill
 * - Keyboard Shortcuts: Space (Pause/Resume), Right Arrow (Skip), 1-4 (Mode selector)
 * - Accessibility: Full ARIA labels, semantic roles, and keyboard navigation
 */

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  Play,
  Pause,
  SkipForward,
  ChevronDown,
  Check,
  CheckCircle2,
  AlertCircle,
  GripHorizontal,
  Minimize2,
  Maximize2,
  Radio,
  Sliders,
  Sparkles,
  Zap,
  Volume2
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

const CORNER_MARGIN = 20;

export const MiniController: React.FC<MiniControllerProps> = ({
  automixState,
  onPause,
  onResume,
  onSkip,
  onTransitionModeChange,
  initialCorner = 'bottom-right',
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

  // Window state
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isModeMenuOpen, setIsModeMenuOpen] = useState(false);
  const [position, setPosition] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [hasInitializedPos, setHasInitializedPos] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const dragStartPos = useRef<{ mouseX: number; mouseY: number; startX: number; startY: number }>({
    mouseX: 0,
    mouseY: 0,
    startX: 0,
    startY: 0,
  });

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
    return currentTrack?.bpm ? Math.round(currentTrack.bpm) : 124;
  }, [bpm, currentTrack?.bpm]);

  const incomingBpm = useMemo(() => {
    if (typeof bpm === 'object' && bpm !== null && 'incoming' in bpm) {
      return Math.round(bpm.incoming);
    }
    if (nextTrack?.bpm) {
      return Math.round(nextTrack.bpm);
    }
    return outgoingBpm;
  }, [bpm, nextTrack?.bpm, outgoingBpm]);

  // Compute genre match percentage (0-100)
  const computedGenreMatch = useMemo(() => {
    if (typeof automixState.genreMatch === 'number') {
      return Math.min(100, Math.max(0, Math.round(automixState.genreMatch)));
    }
    if (currentTrack?.genre && nextTrack?.genre) {
      try {
        return Math.round(scoreGenreCompatibility(currentTrack.genre, nextTrack.genre));
      } catch {
        return 85;
      }
    }
    return 85; // Default fallback
  }, [automixState.genreMatch, currentTrack?.genre, nextTrack?.genre]);

  // Compute key compatibility percentage (0-100)
  const computedKeyCompat = useMemo(() => {
    if (typeof automixState.keyCompat === 'number') {
      return Math.min(100, Math.max(0, Math.round(automixState.keyCompat)));
    }
    const currentKey = currentTrack?.camelotKey || currentTrack?.key || '8A';
    const nextKey = nextTrack?.camelotKey || nextTrack?.key || '8A';
    try {
      return Math.round(scoreCompatibility(currentKey, nextKey));
    } catch {
      return 100;
    }
  }, [automixState.keyCompat, currentTrack?.camelotKey, currentTrack?.key, nextTrack?.camelotKey, nextTrack?.key]);

  // Normalized transition mode name
  const currentModeId: MiniTransitionMode = useMemo(() => {
    const raw = String(transitionMode || 'Smooth').toLowerCase();
    if (raw.includes('cut')) return 'Cut';
    if (raw.includes('mash')) return 'Mashup';
    if (raw.includes('echo')) return 'Echo';
    return 'Smooth';
  }, [transitionMode]);

  // --------------------------------------------------------------------------
  // Corner Snapping Calculation
  // --------------------------------------------------------------------------

  const getCornerPosition = useCallback(
    (corner: DockCorner, width = 310, height = 210) => {
      const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
      const vh = typeof window !== 'undefined' ? window.innerHeight : 800;

      switch (corner) {
        case 'top-left':
          return { x: CORNER_MARGIN, y: CORNER_MARGIN + 35 }; // account for title bar
        case 'top-right':
          return { x: Math.max(CORNER_MARGIN, vw - width - CORNER_MARGIN), y: CORNER_MARGIN + 35 };
        case 'bottom-left':
          return { x: CORNER_MARGIN, y: Math.max(CORNER_MARGIN, vh - height - CORNER_MARGIN) };
        case 'bottom-right':
        default:
          return {
            x: Math.max(CORNER_MARGIN, vw - width - CORNER_MARGIN),
            y: Math.max(CORNER_MARGIN, vh - height - CORNER_MARGIN),
          };
      }
    },
    []
  );

  const snapToClosestCorner = useCallback(
    (currentX: number, currentY: number) => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const rect = containerRef.current?.getBoundingClientRect();
      const width = rect?.width || 310;
      const height = rect?.height || 210;

      const centerX = currentX + width / 2;
      const centerY = currentY + height / 2;

      const isLeft = centerX < vw / 2;
      const isTop = centerY < vh / 2;

      let targetCorner: DockCorner = 'bottom-right';
      if (isLeft && isTop) targetCorner = 'top-left';
      else if (!isLeft && isTop) targetCorner = 'top-right';
      else if (isLeft && !isTop) targetCorner = 'bottom-left';
      else targetCorner = 'bottom-right';

      return getCornerPosition(targetCorner, width, height);
    },
    [getCornerPosition]
  );

  // Initialize position on mount or window resize
  useEffect(() => {
    if (!hasInitializedPos && typeof window !== 'undefined') {
      const initPos = getCornerPosition(initialCorner);
      setPosition(initPos);
      setHasInitializedPos(true);
    }

    const handleResize = () => {
      setPosition((prev) => snapToClosestCorner(prev.x, prev.y));
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [hasInitializedPos, initialCorner, getCornerPosition, snapToClosestCorner]);

  // --------------------------------------------------------------------------
  // Drag & Move Event Handlers (Mouse & Touch)
  // --------------------------------------------------------------------------

  const handleDragStart = (e: React.MouseEvent | React.TouchEvent) => {
    // Only drag when clicking header or drag handle, not interactive controls
    const target = e.target as HTMLElement;
    if (target.closest('button') || target.closest('select') || target.closest('[role="menu"]')) {
      return;
    }

    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;

    setIsDragging(true);
    dragStartPos.current = {
      mouseX: clientX,
      mouseY: clientY,
      startX: position.x,
      startY: position.y,
    };
  };

  useEffect(() => {
    if (!isDragging) return;

    const handleMove = (e: MouseEvent | TouchEvent) => {
      const clientX = 'touches' in e ? e.touches[0].clientX : (e as MouseEvent).clientX;
      const clientY = 'touches' in e ? e.touches[0].clientY : (e as MouseEvent).clientY;

      const deltaX = clientX - dragStartPos.current.mouseX;
      const deltaY = clientY - dragStartPos.current.mouseY;

      const rect = containerRef.current?.getBoundingClientRect();
      const width = rect?.width || 310;
      const height = rect?.height || 210;

      const rawX = dragStartPos.current.startX + deltaX;
      const rawY = dragStartPos.current.startY + deltaY;

      // Keep inside viewport boundaries with margin
      const maxX = window.innerWidth - width - 8;
      const maxY = window.innerHeight - height - 8;

      setPosition({
        x: Math.min(maxX, Math.max(8, rawX)),
        y: Math.min(maxY, Math.max(35, rawY)),
      });
    };

    const handleEnd = () => {
      setIsDragging(false);
      // Snap to nearest corner with smooth animation
      setPosition((prev) => snapToClosestCorner(prev.x, prev.y));
    };

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleEnd);
    window.addEventListener('touchmove', handleMove, { passive: false });
    window.addEventListener('touchend', handleEnd);
    window.addEventListener('touchcancel', handleEnd);

    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleEnd);
      window.removeEventListener('touchmove', handleMove);
      window.removeEventListener('touchend', handleEnd);
      window.removeEventListener('touchcancel', handleEnd);
    };
  }, [isDragging, snapToClosestCorner]);

  // --------------------------------------------------------------------------
  // Keyboard Shortcuts Hook Integration
  // --------------------------------------------------------------------------

  const handleTogglePlayPause = useCallback(() => {
    if (isPaused) {
      onResume();
    } else {
      onPause();
    }
  }, [isPaused, onResume, onPause]);

  const handleSelectModeByIndex = useCallback(
    (index: number) => {
      if (index >= 0 && index < TRANSITION_MODES.length) {
        onTransitionModeChange(TRANSITION_MODES[index].id);
        setIsModeMenuOpen(false);
      }
    },
    [onTransitionModeChange]
  );

  useKeyboardShortcuts(
    {
      onTogglePlayPause: handleTogglePlayPause,
      onSkipNext: onSkip,
      onSelectMode: handleSelectModeByIndex,
      onToggleCollapse: () => setIsCollapsed((prev) => !prev),
    },
    { enabled: enableKeyboardShortcuts }
  );

  // Close mode menu when clicking outside or pressing Escape
  useEffect(() => {
    if (!isModeMenuOpen) return;

    const handleOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsModeMenuOpen(false);
      }
    };

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsModeMenuOpen(false);
      }
    };

    window.addEventListener('mousedown', handleOutsideClick);
    window.addEventListener('keydown', handleEscape);
    return () => {
      window.removeEventListener('mousedown', handleOutsideClick);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [isModeMenuOpen]);

  // --------------------------------------------------------------------------
  // Color Helpers for Compatibility Meters
  // --------------------------------------------------------------------------

  const getMeterColorClasses = (percent: number) => {
    if (percent >= 70) {
      return {
        bar: 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.6)]',
        text: 'text-emerald-400',
        bg: 'bg-emerald-950/40',
      };
    }
    if (percent >= 40) {
      return {
        bar: 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.6)]',
        text: 'text-amber-400',
        bg: 'bg-amber-950/40',
      };
    }
    return {
      bar: 'bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.6)]',
      text: 'text-rose-400',
      bg: 'bg-rose-950/40',
    };
  };

  const genreColors = getMeterColorClasses(computedGenreMatch);
  const keyColors = getMeterColorClasses(computedKeyCompat);

  // Format track strings
  const nowTrackLabel = currentTrack
    ? `${currentTrack.title} (${currentTrack.genre || 'House'}, ${currentTrack.camelotKey || currentTrack.key || '5A'})`
    : 'No Track Playing';

  const nextTrackLabel = nextTrack
    ? `${nextTrack.title} (${nextTrack.genre || 'Techno'}, ${nextTrack.camelotKey || nextTrack.key || '6A'})`
    : 'Queue End / Auto-Select';

  // Transition progress dots representation: ●○○○
  const phaseDots = useMemo(() => {
    const dotsCount = 4;
    const activeDots = Math.min(dotsCount, Math.max(1, Math.ceil(transitionProgress * dotsCount)));
    return Array.from({ length: dotsCount }, (_, i) => i < activeDots);
  }, [transitionProgress]);

  // ==========================================================================
  // Render: Collapsed Capsule Mode
  // ==========================================================================

  if (isCollapsed) {
    return (
      <div
        id="mini-controller-root"
        ref={containerRef}
        role="region"
        aria-label="Automix Mini Controller (Collapsed)"
        onMouseDown={handleDragStart}
        onTouchStart={handleDragStart}
        onDoubleClick={() => setIsCollapsed(false)}
        style={{
          transform: `translate3d(${position.x}px, ${position.y}px, 0)`,
          transition: isDragging ? 'none' : 'transform 0.22s cubic-bezier(0.16, 1, 0.3, 1)',
        }}
        className={`fixed top-0 left-0 z-50 select-none cursor-grab active:cursor-grabbing ${className}`}
      >
        <div className="flex items-center gap-2 px-3 py-2 bg-slate-950/90 backdrop-blur-md border border-slate-700/80 rounded-full shadow-2xl shadow-black/80 hover:border-cyan-500/60 transition-colors">
          {/* Live Indicator */}
          <div className="flex items-center gap-1.5 shrink-0">
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                isActive && !isPaused
                  ? 'bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.9)] animate-pulse'
                  : isPaused
                  ? 'bg-amber-400'
                  : 'bg-slate-500'
              }`}
            />
            <span className="text-[11px] font-black tracking-wider text-rose-400 font-mono">LIVE</span>
          </div>

          <div className="h-3 w-px bg-slate-700 mx-0.5" />

          {/* Current BPM */}
          <span className="text-[11px] font-mono font-bold text-cyan-300 whitespace-nowrap">
            {outgoingBpm} → {incomingBpm}
          </span>

          {/* Track Summary Preview */}
          <span className="text-[11px] font-medium text-slate-300 max-w-[110px] truncate hidden sm:inline-block">
            {currentTrack?.title || 'Automix'}
          </span>

          {/* Play/Pause & Expand Controls */}
          <div className="flex items-center gap-1 shrink-0">
            <button
              id="mini-controller-collapsed-play-btn"
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleTogglePlayPause();
              }}
              aria-label={isPaused ? 'Resume automix' : 'Pause automix'}
              className="p-1.5 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors"
            >
              {isPaused ? <Play className="w-3.5 h-3.5 fill-current" /> : <Pause className="w-3.5 h-3.5 fill-current" />}
            </button>

            <button
              id="mini-controller-collapsed-expand-btn"
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsCollapsed(false);
              }}
              aria-label="Expand Mini Controller HUD"
              className="p-1.5 rounded-full hover:bg-slate-800 text-slate-400 hover:text-cyan-400 transition-colors"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ==========================================================================
  // Render: Expanded Full Controller (~300px x 200px)
  // ==========================================================================

  return (
    <div
      id="mini-controller-root"
      ref={containerRef}
      role="region"
      aria-label="Automix Mini Controller"
      onMouseDown={handleDragStart}
      onTouchStart={handleDragStart}
      style={{
        transform: `translate3d(${position.x}px, ${position.y}px, 0)`,
        transition: isDragging ? 'none' : 'transform 0.22s cubic-bezier(0.16, 1, 0.3, 1)',
      }}
      className={`fixed top-0 left-0 z-50 select-none w-[310px] bg-slate-950/92 backdrop-blur-md border border-slate-700/80 rounded-xl shadow-2xl shadow-black/90 text-slate-100 overflow-visible transition-shadow hover:shadow-cyan-950/30 ${
        isDragging ? 'cursor-grabbing border-cyan-500/70' : 'cursor-default'
      } ${className}`}
    >
      {/* Top Header / Drag Bar */}
      <div
        id="mini-controller-header"
        onDoubleClick={() => setIsCollapsed(true)}
        className="flex items-center justify-between px-3 pt-2.5 pb-2 border-b border-slate-800/80 cursor-grab active:cursor-grabbing bg-slate-900/60 rounded-t-xl"
      >
        {/* Live Status Indicator */}
        <div className="flex items-center gap-2">
          <div className="relative flex items-center justify-center">
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                isActive && !isPaused
                  ? 'bg-rose-500 shadow-[0_0_10px_rgba(244,63,94,1)] animate-pulse'
                  : isPaused
                  ? 'bg-amber-400'
                  : 'bg-slate-500'
              }`}
            />
            {isActive && !isPaused && (
              <span className="absolute w-4 h-4 rounded-full bg-rose-500/40 animate-ping" />
            )}
          </div>
          <span className="text-[12px] font-black tracking-widest text-rose-400 font-mono">
            {isActive ? (isPaused ? 'PAUSED' : 'LIVE') : 'STANDBY'}
          </span>
        </div>

        {/* Live BPM outgoing -> incoming */}
        <div className="flex items-center gap-1 font-mono text-[11px] font-bold">
          <span className="text-slate-400 text-[10px]">BPM:</span>
          <span className="text-cyan-300">{outgoingBpm}</span>
          <span className="text-slate-500">→</span>
          <span className="text-fuchsia-400">{incomingBpm}</span>
        </div>

        {/* Drag handle & Minimize action */}
        <div className="flex items-center gap-1">
          <button
            id="mini-controller-minimize-btn"
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setIsCollapsed(true);
            }}
            title="Minimize to floating pill (or double-click header)"
            aria-label="Minimize controller"
            className="p-1 rounded text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-colors"
          >
            <Minimize2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Main Status Information Display */}
      <div className="px-3 py-2 space-y-1 text-[11px] font-mono border-b border-slate-800/60 bg-slate-950/40">
        {/* Now Playing */}
        <div className="flex items-baseline gap-1.5">
          <span className="text-cyan-400 font-bold shrink-0">Now:</span>
          <span
            className="text-slate-200 truncate font-medium"
            title={nowTrackLabel}
          >
            {currentTrack ? (
              <>
                <span className="text-slate-100 font-semibold">{currentTrack.title}</span>{' '}
                <span className="text-slate-400 text-[10px]">
                  ({currentTrack.genre || 'House'}, {currentTrack.camelotKey || currentTrack.key || '5A'})
                </span>
              </>
            ) : (
              <span className="text-slate-500 italic">No track loaded</span>
            )}
          </span>
        </div>

        {/* Next Track Preview + Compatibility Icon */}
        <div className="flex items-baseline gap-1.5">
          <span className="text-fuchsia-400 font-bold shrink-0">Next:</span>
          <span
            className="text-slate-200 truncate font-medium flex-1"
            title={nextTrackLabel}
          >
            {nextTrack ? (
              <>
                <span className="text-slate-100 font-semibold">{nextTrack.title}</span>{' '}
                <span className="text-slate-400 text-[10px]">
                  ({nextTrack.genre || 'Techno'}, {nextTrack.camelotKey || nextTrack.key || '6A'})
                </span>
              </>
            ) : (
              <span className="text-slate-500 italic">Queue complete</span>
            )}
          </span>

          {/* Compatibility Checkmark Icon */}
          <span
            title={`Harmonic Key & Genre Compatible (${computedKeyCompat}% Key, ${computedGenreMatch}% Genre)`}
            className="shrink-0 inline-flex items-center text-emerald-400 pl-1"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
          </span>
        </div>
      </div>

      {/* Transport Controls Row */}
      <div className="px-3 py-2 flex items-center justify-between gap-1.5 bg-slate-900/40">
        {/* [⏸ Pause] or [▶ Resume] */}
        <button
          id="mini-controller-pause-btn"
          type="button"
          onClick={handleTogglePlayPause}
          aria-label={isPaused ? 'Resume automix (Space)' : 'Pause automix at next drop (Space)'}
          title={isPaused ? 'Resume automix [Space]' : 'Pause automix at next transition point [Space]'}
          className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-[11px] font-bold transition-all ${
            isPaused
              ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-[0_0_10px_rgba(16,185,129,0.4)]'
              : 'bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white border border-slate-700/60'
          }`}
        >
          {isPaused ? (
            <>
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Resume</span>
            </>
          ) : (
            <>
              <Pause className="w-3.5 h-3.5 fill-current" />
              <span>Pause</span>
            </>
          )}
        </button>

        {/* [⏭ Skip] */}
        <button
          id="mini-controller-skip-btn"
          type="button"
          onClick={onSkip}
          aria-label="Skip to next track immediately (Right Arrow)"
          title="Skip to next track immediately [→]"
          className="flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-cyan-300 border border-slate-700/60 text-[11px] font-bold transition-all active:scale-95"
        >
          <SkipForward className="w-3.5 h-3.5" />
          <span>Skip</span>
        </button>

        {/* [🔀 Mode ▼] Dropdown Toggle */}
        <div className="relative flex-1">
          <button
            id="mini-controller-mode-btn"
            type="button"
            onClick={() => setIsModeMenuOpen((prev) => !prev)}
            aria-haspopup="true"
            aria-expanded={isModeMenuOpen}
            aria-label={`Transition mode: ${currentModeId} (press 1-4 to change)`}
            title="Select transition mode [Keys 1-4]"
            className="w-full flex items-center justify-between gap-1 py-1.5 px-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-fuchsia-300 border border-slate-700/60 text-[11px] font-bold transition-all"
          >
            <div className="flex items-center gap-1 truncate">
              <Zap className="w-3 h-3 text-fuchsia-400 shrink-0" />
              <span className="truncate">{currentModeId}</span>
            </div>
            <ChevronDown
              className={`w-3 h-3 text-slate-400 shrink-0 transition-transform duration-200 ${
                isModeMenuOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {/* Mode Dropdown Menu */}
          {isModeMenuOpen && (
            <div
              id="mini-controller-mode-menu"
              role="menu"
              aria-label="Transition Mode Selector"
              className="absolute right-0 bottom-full mb-1 w-48 bg-slate-900 border border-slate-700 rounded-lg shadow-2xl py-1 z-50 divide-y divide-slate-800"
            >
              <div className="px-2 py-1 text-[10px] font-mono text-slate-400 uppercase tracking-wider">
                Select Mode (1-4)
              </div>
              <div className="py-0.5">
                {TRANSITION_MODES.map((m) => {
                  const isSelected = currentModeId.toLowerCase() === m.id.toLowerCase();
                  return (
                    <button
                      key={m.id}
                      role="menuitem"
                      type="button"
                      onClick={() => {
                        onTransitionModeChange(m.id);
                        setIsModeMenuOpen(false);
                      }}
                      className={`w-full flex items-center justify-between px-2.5 py-1.5 text-left text-[11px] font-medium transition-colors ${
                        isSelected
                          ? 'bg-cyan-950/60 text-cyan-300 font-semibold'
                          : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                      }`}
                    >
                      <div className="flex flex-col">
                        <span className="flex items-center gap-1.5">
                          {m.label}
                          {isSelected && <Check className="w-3 h-3 text-cyan-400" />}
                        </span>
                        <span className="text-[9px] text-slate-400 font-normal leading-tight">
                          {m.description}
                        </span>
                      </div>
                      <kbd className="px-1.5 py-0.5 text-[9px] font-mono bg-slate-800 border border-slate-700 rounded text-slate-400">
                        {m.shortcut}
                      </kbd>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Transition Progress & Compatibility Meters */}
      <div className="px-3 pt-2 pb-2.5 space-y-1.5 text-[10px] font-mono bg-slate-950/70 rounded-b-xl">
        {/* Transition Mode & Phase Dots (Transition: Smooth ●○○○) */}
        <div className="flex items-center justify-between text-slate-300">
          <span className="text-slate-400">
            Transition:{' '}
            <span className="text-slate-200 font-bold">{currentModeId}</span>
          </span>
          <div
            className="flex items-center gap-1 text-[10px] text-cyan-400"
            title={`Phase progress: ${Math.round(transitionProgress * 100)}%`}
          >
            {phaseDots.map((isActiveDot, idx) => (
              <span
                key={idx}
                className={isActiveDot ? 'text-cyan-400' : 'text-slate-600'}
              >
                {isActiveDot ? '●' : '○'}
              </span>
            ))}
          </div>
        </div>

        {/* Genre Match Meter (████████░░ 85%) */}
        <div className="space-y-0.5">
          <div className="flex items-center justify-between">
            <span className="text-slate-400">Genre Match:</span>
            <span className={`font-bold ${genreColors.text}`}>{computedGenreMatch}%</span>
          </div>
          <div
            role="progressbar"
            aria-valuenow={computedGenreMatch}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Genre Match Compatibility"
            className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden"
          >
            <div
              style={{ width: `${computedGenreMatch}%` }}
              className={`h-full rounded-full transition-all duration-300 ${genreColors.bar}`}
            />
          </div>
        </div>

        {/* Key Compatibility Meter (██████████ 100%) */}
        <div className="space-y-0.5">
          <div className="flex items-center justify-between">
            <span className="text-slate-400">Key Compat:</span>
            <span className={`font-bold ${keyColors.text}`}>{computedKeyCompat}%</span>
          </div>
          <div
            role="progressbar"
            aria-valuenow={computedKeyCompat}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Harmonic Key Compatibility"
            className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden"
          >
            <div
              style={{ width: `${computedKeyCompat}%` }}
              className={`h-full rounded-full transition-all duration-300 ${keyColors.bar}`}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
