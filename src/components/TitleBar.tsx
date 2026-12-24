/**
 * LAZZYDJ Professional Header TitleBar
 * 
 * Header layout:
 * - Left: LAZZYDJ PRO brand badge + Live digital clock
 * - Center: Workspace Mode Selector: [2 DECK] | [4 DECK (Soon)] | [AUTOMIX]
 * - Right: High-precision Stereo Master VU Meter (L/R) + Master Volume + Settings + Window controls
 * 
 * Strict constraints:
 * - Removed CPU, Audio, Video, Scratch, and HUD buttons.
 * - Replaced "Pro Scratch" with functional type-safe "Automix" mode.
 * - 4-Deck displayed with "Coming soon" tag, preventing broken fake audio routing.
 */

import React, { useState, useEffect } from 'react';
import { 
  Minus, 
  Square, 
  X, 
  Maximize2,
  Settings,
  Layers,
  Disc3,
  Radio
} from 'lucide-react';
import { WorkspaceMode } from '../types';
import { MasterStereoMeter } from './MasterStereoMeter';
import { RecordButton } from './RecordButton';
import { audioEngine } from '../audio/audioEngine';
import { getSettings } from '../utils/settings';

/** Present only in the desktop app (see electron/preload.cjs) */
const desktop = (window as unknown as {
  lazydj?: { minimize: () => void; toggleMaximize: () => void; close: () => void };
}).lazydj;
if (desktop) document.documentElement.classList.add('is-desktop');

export interface TitleBarProps {
  latencyMs?: number;
  sampleRate?: number;
  masterVolume: number;
  onMasterVolumeChange: (val: number) => void;
  workspaceMode: WorkspaceMode;
  onSelectWorkspaceMode: (mode: WorkspaceMode) => void;
  masterVu?: { left: number; right: number; isClipping: boolean };
  isAutomixActive?: boolean;
  onStopAutomix?: () => void;
  onOpenMidiModal?: () => void;
  onOpenSettings: () => void;
  midiDeviceCount?: number;
  isMidiConnected?: boolean;
}

export const TitleBar: React.FC<TitleBarProps> = ({
  masterVolume,
  onMasterVolumeChange,
  workspaceMode,
  onSelectWorkspaceMode,
  masterVu = { left: 0, right: 0, isClipping: false },
  isAutomixActive = false,
  onStopAutomix,
  onOpenMidiModal,
  onOpenSettings,
  midiDeviceCount = 0,
  isMidiConnected = false,
}) => {
  const [currentTimeStr, setCurrentTimeStr] = useState('00:00:00');

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      const h = String(now.getHours()).padStart(2, '0');
      const m = String(now.getMinutes()).padStart(2, '0');
      const s = String(now.getSeconds()).padStart(2, '0');
      setCurrentTimeStr(`${h}:${m}:${s}`);
    };
    updateTime();
    const timer = setInterval(updateTime, 1000);
    return () => clearInterval(timer);
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  };

  const closeApp = () => {
    const playing = (['A', 'B', 'C', 'D'] as const).some((id) => audioEngine.getDeck(id)?.isPlaying);
    if (audioEngine.isRecording()) {
      if (!window.confirm('A recording is running and will be lost. Close LazyDJ?')) return;
    } else if (playing && getSettings().askBeforeClose && !window.confirm('Music is still playing. Close LazyDJ?')) return;
    desktop?.close();
  };

  return (
    <header 
      id="app-title-bar"
      role="banner"
      className="h-11 bg-[#10131a] border-b border-slate-800/90 px-3 flex items-center justify-between text-xs text-slate-300 select-none z-50 shrink-0 font-mono shadow-md"
    >
      {/* ========================================================================= */}
      {/* 1. LEFT: Application Branding & Digital Clock                             */}
      {/* ========================================================================= */}
      <div className="flex items-center gap-3">
        {/* LAZZYDJ Iconic DJ Brand Badge */}
        <div 
          id="lazzy-dj-brand"
          className="px-2.5 py-1 rounded bg-slate-950/90 text-white font-extrabold tracking-wider text-[12px] flex items-center gap-1.5 shadow-[0_0_12px_rgba(6,182,212,0.3)] border border-cyan-500/40"
          title="LAZZYDJ Pro Workstation"
        >
          <Disc3 className="w-4 h-4 text-cyan-400 animate-spin" style={{ animationDuration: '8s' }} aria-hidden="true" />
          <span className="font-sans font-black tracking-tight text-white">LAZZY</span>
          <span className="font-sans font-black tracking-tight text-cyan-400">DJ</span>
          <span className="text-[8px] font-bold px-1 py-0.2 rounded bg-cyan-950 text-cyan-300 border border-cyan-800 ml-0.5">PRO</span>
        </div>

        {/* Digital Clock */}
        <div 
          className="hidden sm:flex items-center text-[11px] font-bold text-slate-300 bg-slate-950/80 px-2 py-1 rounded border border-slate-800/90"
          aria-label={`Current system time ${currentTimeStr}`}
        >
          <span>{currentTimeStr}</span>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 2. CENTER: Workspace Mode Selector (2 Deck, 4 Deck, Automix)             */}
      {/* ========================================================================= */}
      <nav 
        id="header-workspace-mode-selector"
        role="tablist"
        aria-label="Workspace Mode"
        className="flex items-center rounded-lg border border-slate-800 bg-[#141822] p-0.5 shadow-inner"
      >
        {/* 2 Deck Mode */}
        <button
          id="mode-btn-2-deck"
          type="button"
          role="tab"
          aria-selected={workspaceMode === 'two-deck'}
          onClick={() => onSelectWorkspaceMode('two-deck')}
          className={`px-3 py-1 rounded text-[11px] font-bold tracking-tight transition-all flex items-center gap-1.5 cursor-pointer ${
            workspaceMode === 'two-deck'
              ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/60 shadow-[0_0_10px_rgba(6,182,212,0.25)]'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60 border border-transparent'
          }`}
          title="Switch to 2-Deck Manual DJ Layout"
        >
          <Layers className="w-3.5 h-3.5" aria-hidden="true" />
          <span>2 DECK</span>
        </button>

        {/* 4 Deck Mode (Active & Functional) */}
        <button
          id="mode-btn-4-deck"
          type="button"
          role="tab"
          aria-selected={workspaceMode === 'four-deck'}
          onClick={() => onSelectWorkspaceMode('four-deck')}
          className={`px-3 py-1 rounded text-[11px] font-bold tracking-tight transition-all flex items-center gap-1.5 cursor-pointer ${
            workspaceMode === 'four-deck'
              ? 'bg-purple-500/20 text-purple-300 border border-purple-500/60 shadow-[0_0_10px_rgba(168,85,247,0.25)]'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60 border border-transparent'
          }`}
          title="Switch to 4-Deck Quad Mixer Workstation (Decks A, B, C, D)"
        >
          <Layers className="w-3.5 h-3.5" aria-hidden="true" />
          <span>4 DECK</span>
          <span className="text-[8px] font-black uppercase px-1 py-0.2 rounded bg-purple-950/80 text-purple-300 border border-purple-800">
            QUAD
          </span>
        </button>

        {/* Automix Mode */}
        <button
          id="mode-btn-automix"
          type="button"
          role="tab"
          aria-selected={workspaceMode === 'automix'}
          onClick={() => onSelectWorkspaceMode('automix')}
          className={`px-3 py-1 rounded text-[11px] font-bold tracking-tight transition-all flex items-center gap-1.5 cursor-pointer ${
            workspaceMode === 'automix'
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/60 shadow-[0_0_12px_rgba(16,185,129,0.3)]'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60 border border-transparent'
          }`}
          title="Switch to Automix Mode with Smart Random Ordering"
        >
          <Radio className={`w-3.5 h-3.5 ${isAutomixActive ? 'text-emerald-400 animate-pulse' : ''}`} aria-hidden="true" />
          <span>AUTOMIX</span>
          {isAutomixActive && (
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" aria-hidden="true" />
          )}
        </button>

        {/* Clear Stop Automix Button in Header */}
        {isAutomixActive && onStopAutomix && (
          <button
            id="btn-header-stop-automix"
            type="button"
            onClick={onStopAutomix}
            className="px-2 py-0.5 ml-1 rounded text-[10px] font-black bg-rose-950/90 hover:bg-rose-900 text-rose-300 border border-rose-700 flex items-center gap-1 shadow-xs transition-colors cursor-pointer"
            title="Immediately Stop Automix & Return to Manual Deck Control"
          >
            <Square className="w-2.5 h-2.5 fill-current" />
            <span>STOP</span>
          </button>
        )}
      </nav>

      {/* ========================================================================= */}
      {/* 3. RIGHT: Stereo Master Meter + Master Volume + Settings + Window Control  */}
      {/* ========================================================================= */}
      <div className="flex items-center gap-2.5">
        <RecordButton />

        {/* Hardware MIDI Controller Status & Mapping Button */}
        <button
          id="btn-header-midi"
          type="button"
          onClick={onOpenMidiModal}
          className={`px-2 py-1 rounded text-[10px] font-bold tracking-tight flex items-center gap-1.5 transition-all border cursor-pointer ${
            isMidiConnected
              ? 'bg-cyan-950/80 text-cyan-300 border-cyan-600/80 shadow-[0_0_8px_rgba(6,182,212,0.3)]'
              : 'bg-slate-900/90 text-slate-400 hover:text-slate-200 border-slate-800'
          }`}
          title={isMidiConnected ? `${midiDeviceCount} MIDI Controller(s) Active - Click to Configure` : 'Configure MIDI Controllers & Mappings'}
        >
          <Radio className={`w-3 h-3 ${isMidiConnected ? 'text-cyan-400 animate-pulse' : ''}`} />
          <span>MIDI</span>
          {midiDeviceCount > 0 && (
            <span className="px-1 py-0.2 text-[8px] font-black rounded-full bg-cyan-500 text-slate-950">
              {midiDeviceCount}
            </span>
          )}
        </button>

        {/* Professional Dual Stereo LED Ladder Meter */}
        <MasterStereoMeter
          levelLeft={masterVu.left}
          levelRight={masterVu.right}
          isClipping={masterVu.isClipping}
          masterVolume={masterVolume}
          onMasterVolumeChange={onMasterVolumeChange}
        />

        {/* Settings gear & Window buttons */}
        <div className="flex items-center gap-0.5 border-l border-slate-800 pl-2">
          <button
            id="btn-settings"
            type="button"
            onClick={onOpenSettings}
            className="p-1.5 text-slate-400 hover:text-slate-200 hover:bg-slate-800 rounded transition-colors"
            title="Settings"
            aria-label="Settings"
          >
            <Settings className="w-3.5 h-3.5" aria-hidden="true" />
          </button>

          <button
            id="btn-fullscreen"
            type="button"
            onClick={toggleFullscreen}
            className="p-1.5 text-slate-400 hover:text-slate-200 hover:bg-slate-800 rounded transition-colors"
            title="Toggle Fullscreen"
            aria-label="Toggle Fullscreen"
          >
            <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>

          <button 
            id="win-minimize"
            type="button"
            onClick={() => desktop?.minimize()}
            disabled={!desktop}
            className="disabled:opacity-30 w-6 h-6 flex items-center justify-center text-slate-400 hover:bg-slate-800 hover:text-slate-200 rounded"
            title={desktop ? 'Minimize' : 'Minimize works in the desktop app'}
            aria-label="Minimize Window"
          >
            <Minus className="w-3 h-3" aria-hidden="true" />
          </button>
          <button 
            id="win-maximize"
            type="button"
            onClick={desktop ? desktop.toggleMaximize : toggleFullscreen}
            className="w-6 h-6 flex items-center justify-center text-slate-400 hover:bg-slate-800 hover:text-slate-200 rounded"
            title="Maximize"
            aria-label="Maximize Window"
          >
            <Square className="w-2.5 h-2.5" aria-hidden="true" />
          </button>
          <button 
            id="win-close"
            type="button"
            onClick={closeApp}
            disabled={!desktop}
            className="disabled:opacity-30 w-6 h-6 flex items-center justify-center text-slate-400 hover:bg-rose-900/60 hover:text-rose-200 rounded"
            title={desktop ? 'Close' : 'Close works in the desktop app'}
            aria-label="Close Window"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </header>
  );
};
