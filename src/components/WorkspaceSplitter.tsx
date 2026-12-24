import React, { useState, useEffect, useRef, useCallback } from 'react';
import { ChevronDown, ChevronUp, Database } from 'lucide-react';

const STORAGE_KEY = 'lazzydj.workspace.deckHeight.v5';
export const MIN_DECK_HEIGHT = 180;
export const MIN_LIBRARY_HEIGHT = 160;
export const SPLITTER_HEIGHT = 8;
export const DEFAULT_DECK_RATIO = 0.43;

function getStoredDeckHeight(): number | null {
  if (typeof window === 'undefined') return null;
  try {
    const item = localStorage.getItem(STORAGE_KEY);
    if (!item) return null;
    const val = parseFloat(item);
    if (!Number.isFinite(val) || val <= 0) return null;
    return val;
  } catch {
    return null;
  }
}

function setStoredDeckHeight(height: number): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, String(Math.round(height)));
  } catch {
    // Ignore quota or security errors
  }
}

function getContainerHeight(container: HTMLElement | null): number {
  if (container && container.clientHeight > 0) {
    return container.clientHeight;
  }
  if (typeof window !== 'undefined' && window.innerHeight > 0) {
    // Fallback estimate: window height minus header/waveforms (~160px)
    return Math.max(300, window.innerHeight - 160);
  }
  return 600;
}

export interface UseWorkspaceSplitterOptions {
  minDeckHeight?: number;
  minLibraryHeight?: number;
  splitterHeight?: number;
  defaultRatio?: number;
}

export function useWorkspaceSplitter(options: UseWorkspaceSplitterOptions = {}) {
  const minDeck = options.minDeckHeight ?? MIN_DECK_HEIGHT;
  const minLibrary = options.minLibraryHeight ?? MIN_LIBRARY_HEIGHT;
  const splitterH = options.splitterHeight ?? SPLITTER_HEIGHT;
  const defaultRatio = options.defaultRatio ?? DEFAULT_DECK_RATIO;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const [deckHeight, setDeckHeight] = useState<number | null>(() => getStoredDeckHeight());
  const [maxDeckHeight, setMaxDeckHeight] = useState<number>(600);
  const [effectiveMinDeck, setEffectiveMinDeck] = useState<number>(minDeck);
  const [isDragging, setIsDragging] = useState(false);

  // Compute safe bounds and update limits
  const computeLimits = useCallback((h: number) => {
    // Safe dynamic minimums: don't let minDeck or minLibrary exceed 35% of h on very short screens
    const safeMinDeck = Math.min(minDeck, Math.max(140, Math.floor(h * 0.28)));
    const safeMinLibrary = Math.min(minLibrary, Math.max(160, Math.floor(h * 0.46)));
    const maxH = Math.max(safeMinDeck, h - splitterH - safeMinLibrary);
    return { safeMinDeck, safeMinLibrary, maxH };
  }, [minDeck, minLibrary, splitterH]);

  // Recompute bounds on resize or container change
  useEffect(() => {
    const container = containerRef.current;

    const updateLimits = () => {
      // Small windows scroll the whole page, so there is nothing to size
      if (!window.matchMedia('(min-width: 900px) and (min-height: 560px)').matches) return;
      const h = getContainerHeight(container);
      if (h <= 0) return;

      const { safeMinDeck, maxH } = computeLimits(h);
      setMaxDeckHeight(maxH);
      setEffectiveMinDeck(safeMinDeck);

      setDeckHeight((current) => {
        if (current === null) {
          const initial = Math.round(h * defaultRatio);
          return Math.max(safeMinDeck, Math.min(initial, maxH));
        }
        const clamped = Math.max(safeMinDeck, Math.min(current, maxH));
        return clamped;
      });
    };

    updateLimits();

    if (!container) return;
    const ro = new ResizeObserver(() => {
      updateLimits();
    });
    ro.observe(container);

    return () => ro.disconnect();
  }, [computeLimits, defaultRatio]);

  const updateDeckHeight = useCallback(
    (nextVal: number) => {
      const h = getContainerHeight(containerRef.current);
      const { safeMinDeck, maxH } = computeLimits(h);
      const clamped = Math.max(safeMinDeck, Math.min(Math.round(nextVal), maxH));
      setDeckHeight(clamped);
      setStoredDeckHeight(clamped);
    },
    [computeLimits]
  );

  return {
    containerRef,
    deckHeight,
    maxDeckHeight,
    minDeckHeight: effectiveMinDeck,
    isDragging,
    setIsDragging,
    updateDeckHeight,
  };
}

export interface WorkspaceResizeHandleProps {
  deckHeight: number | null;
  minDeckHeight: number;
  maxDeckHeight: number;
  isDragging: boolean;
  isLibraryMaximized?: boolean;
  onStartDrag: (e: React.PointerEvent<HTMLDivElement>) => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLDivElement>) => void;
  onRestore?: () => void;
  onFullLibrary?: () => void;
  trackCount?: number;
  onScrollToLibrary?: () => void;
  onScrollToDecks?: () => void;
}

export const WorkspaceResizeHandle: React.FC<WorkspaceResizeHandleProps> = ({
  deckHeight,
  minDeckHeight,
  maxDeckHeight,
  isDragging,
  isLibraryMaximized = false,
  onStartDrag,
  onKeyDown,
  onRestore,
  onFullLibrary,
  trackCount,
  onScrollToLibrary,
  onScrollToDecks,
}) => {
  return (
    <div
      id="vertical-resize-handle"
      role="separator"
      aria-orientation="horizontal"
      aria-valuemin={minDeckHeight}
      aria-valuemax={Math.round(maxDeckHeight)}
      aria-valuenow={isLibraryMaximized ? 0 : Math.round(deckHeight ?? minDeckHeight)}
      aria-label="Resize workspace deck and library panes"
      tabIndex={0}
      onPointerDown={onStartDrag}
      onKeyDown={onKeyDown}
      className={`vertical-resize-handle group shrink-0 py-1.5 px-3 bg-[#0a0d14] hover:bg-[#101420] border-y border-slate-800/90 transition-colors flex items-center justify-between cursor-ns-resize select-none touch-none focus-visible:ring-1 focus-visible:ring-cyan-400 focus-visible:outline-none z-20 shadow-inner ${
        isDragging ? 'bg-cyan-950/60 border-cyan-500/80 ring-1 ring-cyan-500/50' : ''
      } ${isLibraryMaximized ? 'bg-cyan-950/50 border-cyan-800/60' : ''}`}
      title={
        isLibraryMaximized
          ? 'Library maximized. Click to restore decks'
          : 'Drag up or down to resize the decks and library'
      }
    >
      {/* Left: Section Label & Track Count */}
      <div className="flex items-center gap-2">
        <Database className="w-3.5 h-3.5 text-cyan-400" />
        <span className="text-[11px] font-bold tracking-wider text-slate-300 uppercase font-mono flex items-center gap-2">
          <span>LAZZYDJ LIBRARY</span>
          {typeof trackCount === 'number' && (
            <span className="px-1.5 py-0.2 rounded bg-slate-800 text-cyan-300 text-[10px] font-bold border border-slate-700">
              {trackCount} Tracks
            </span>
          )}
        </span>
      </div>

      {/* Center: Tactile Drag Grip Indicator */}
      <div className="flex items-center gap-1.5 opacity-60 group-hover:opacity-100 transition-opacity">
        <div
          className={`w-10 h-1 rounded-full transition-colors ${
            isDragging ? 'bg-cyan-400' : 'bg-slate-600 group-hover:bg-cyan-400'
          }`}
        />
        <div
          className={`w-2 h-1 rounded-full transition-colors ${
            isDragging ? 'bg-cyan-400' : 'bg-slate-600 group-hover:bg-cyan-400'
          }`}
        />
        <div
          className={`w-2 h-1 rounded-full transition-colors ${
            isDragging ? 'bg-cyan-400' : 'bg-slate-600 group-hover:bg-cyan-400'
          }`}
        />
      </div>

      {/* Right: Quick Smooth Scroll Navigation */}
      <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
        {isLibraryMaximized ? (
          <button
            type="button"
            onClick={onRestore}
            className="px-2 py-0.5 rounded text-[10px] font-bold bg-cyan-950 text-cyan-300 border border-cyan-500/60 hover:bg-cyan-900 transition-colors cursor-pointer"
          >
            RESTORE DECKS
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={onScrollToDecks}
              className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-800 flex items-center gap-1 transition-colors cursor-pointer"
              title="Make the decks and mixer bigger"
            >
              <ChevronUp className="w-3 h-3 text-cyan-400" />
              <span>BIG DECKS</span>
            </button>
            <button
              type="button"
              onClick={onScrollToLibrary}
              className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white border border-slate-800 flex items-center gap-1 transition-colors cursor-pointer"
              title="Make the song library bigger"
            >
              <ChevronDown className="w-3 h-3 text-cyan-400" />
              <span>BIG LIBRARY</span>
            </button>
            <button
              id="btn-full-library"
              type="button"
              onClick={onFullLibrary}
              className="px-2 py-0.5 rounded text-[10px] font-bold bg-cyan-700 hover:bg-cyan-600 text-white border border-cyan-500 cursor-pointer"
              title="Show only the library. The music keeps playing and all 4 decks stay within reach"
            >
              FULL LIBRARY
            </button>
          </>
        )}
      </div>
    </div>
  );
};
