import React, { useState, useEffect, useRef, useCallback } from 'react';

const STORAGE_KEY = 'lazzydj.workspace.deckHeight';
export const MIN_DECK_HEIGHT = 300;
export const MIN_LIBRARY_HEIGHT = 320;
export const SPLITTER_HEIGHT = 10;
export const DEFAULT_DECK_RATIO = 0.56;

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
  const [isDragging, setIsDragging] = useState(false);

  // Recompute bounds on resize or container change
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const updateLimits = () => {
      const h = container.clientHeight;
      if (h <= 0) return;
      const maxH = Math.max(minDeck, h - splitterH - minLibrary);
      setMaxDeckHeight(maxH);

      setDeckHeight((current) => {
        if (current === null) {
          const initial = Math.round(h * defaultRatio);
          const clamped = Math.max(minDeck, Math.min(initial, maxH));
          setStoredDeckHeight(clamped);
          return clamped;
        }
        const clamped = Math.max(minDeck, Math.min(current, maxH));
        if (clamped !== current) {
          setStoredDeckHeight(clamped);
        }
        return clamped;
      });
    };

    updateLimits();

    const ro = new ResizeObserver(() => {
      updateLimits();
    });
    ro.observe(container);

    return () => ro.disconnect();
  }, [minDeck, minLibrary, splitterH, defaultRatio]);

  const updateDeckHeight = useCallback(
    (nextVal: number) => {
      setDeckHeight((prev) => {
        const container = containerRef.current;
        const h = container ? container.clientHeight : 900;
        const maxH = Math.max(minDeck, h - splitterH - minLibrary);
        const clamped = Math.max(minDeck, Math.min(Math.round(nextVal), maxH));
        setStoredDeckHeight(clamped);
        return clamped;
      });
    },
    [minDeck, minLibrary, splitterH]
  );

  return {
    containerRef,
    deckHeight,
    maxDeckHeight,
    minDeckHeight: minDeck,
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
  onStartDrag: (e: React.PointerEvent<HTMLDivElement>) => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLDivElement>) => void;
}

export const WorkspaceResizeHandle: React.FC<WorkspaceResizeHandleProps> = ({
  deckHeight,
  minDeckHeight,
  maxDeckHeight,
  isDragging,
  onStartDrag,
  onKeyDown,
}) => {
  return (
    <div
      id="vertical-resize-handle"
      role="separator"
      aria-orientation="horizontal"
      aria-valuemin={minDeckHeight}
      aria-valuemax={Math.round(maxDeckHeight)}
      aria-valuenow={Math.round(deckHeight ?? minDeckHeight)}
      aria-label="Resize workspace deck and library panes"
      tabIndex={0}
      onPointerDown={onStartDrag}
      onKeyDown={onKeyDown}
      className={`vertical-resize-handle group shrink-0 h-2.5 bg-[#090c12] hover:bg-[#121622] border-y border-slate-800/90 transition-colors flex items-center justify-center cursor-ns-resize select-none touch-none focus-visible:ring-1 focus-visible:ring-cyan-400 focus-visible:outline-none z-30 ${
        isDragging ? 'bg-cyan-950/60 border-cyan-500/80 ring-1 ring-cyan-500/50' : ''
      }`}
      title="Drag up/down to resize Decks and Library (Arrow keys / Home / End)"
    >
      {/* Tactile DJ-Console Grip Indicator */}
      <div className="flex items-center gap-1.5 opacity-60 group-hover:opacity-100 transition-opacity pointer-events-none">
        <div
          className={`w-8 h-1 rounded-full transition-colors ${
            isDragging ? 'bg-cyan-400' : 'bg-slate-600 group-hover:bg-cyan-400'
          }`}
        />
        <div
          className={`w-1.5 h-1 rounded-full transition-colors ${
            isDragging ? 'bg-cyan-400' : 'bg-slate-600 group-hover:bg-cyan-400'
          }`}
        />
        <div
          className={`w-1.5 h-1 rounded-full transition-colors ${
            isDragging ? 'bg-cyan-400' : 'bg-slate-600 group-hover:bg-cyan-400'
          }`}
        />
      </div>
    </div>
  );
};
