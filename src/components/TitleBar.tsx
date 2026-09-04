import React, { useState, useEffect } from 'react';
import { 
  Minus, 
  Square, 
  X, 
  Volume2, 
  Cpu, 
  Maximize2,
  Settings,
  ChevronDown,
  Activity,
  Layers,
  Disc3,
  ArrowRightLeft,
  Radio
} from 'lucide-react';

interface TitleBarProps {
  latencyMs: number;
  sampleRate: number;
  masterVolume: number;
  onMasterVolumeChange: (val: number) => void;
  deckAPlaying?: boolean;
  deckBPlaying?: boolean;
  deckABpm?: number;
  deckBBpm?: number;
  showMiniController?: boolean;
  onToggleMiniController?: () => void;
  isAutomixActive?: boolean;
  onToggleAutomix?: () => void;
  showAutomixPanel?: boolean;
  onToggleAutomixPanel?: () => void;
}

export const TitleBar: React.FC<TitleBarProps> = ({
  latencyMs,
  sampleRate,
  masterVolume,
  onMasterVolumeChange,
  deckAPlaying = false,
  deckBPlaying = false,
  deckABpm = 126,
  deckBBpm = 126,
  showMiniController = true,
  onToggleMiniController,
  isAutomixActive = false,
  onToggleAutomix,
  showAutomixPanel = false,
  onToggleAutomixPanel,
}) => {
  const [driver, setDriver] = useState<'WASAPI' | 'ASIO' | 'CoreAudio'>('WASAPI');
  const [currentTimeStr, setCurrentTimeStr] = useState('00:11:40');
  const [layoutMode, setLayoutMode] = useState('2 DECK MIXER');
  const [activeMode, setActiveMode] = useState<'AUDIO' | 'VIDEO' | 'SCRATCH'>('AUDIO');

  useEffect(() => {
    const timer = setInterval(() => {
      const now = new Date();
      const h = String(now.getHours()).padStart(2, '0');
      const m = String(now.getMinutes()).padStart(2, '0');
      const s = String(now.getSeconds()).padStart(2, '0');
      setCurrentTimeStr(`${h}:${m}:${s}`);
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  };

  return (
    <div 
      id="app-title-bar"
      className="h-10 bg-[#12151b] border-b border-slate-800 px-2.5 flex items-center justify-between text-xs text-slate-300 select-none z-50 shrink-0 font-mono shadow-md"
    >
      {/* 1. Left: LAZZYDJ Brand Badge & System Clock & CPU */}
      <div className="flex items-center gap-2.5">
        {/* LAZZYDJ Iconic DJ Brand Badge */}
        <div 
          id="lazzy-dj-brand"
          className="px-2.5 py-0.5 rounded bg-slate-900/90 text-white font-extrabold tracking-wider text-[12px] flex items-center gap-1.5 shadow-[0_0_12px_rgba(6,182,212,0.35)] border border-cyan-500/50"
          title="LAZZYDJ Pro Workstation"
        >
          <Disc3 className="w-4 h-4 text-cyan-400 animate-spin" style={{ animationDuration: '8s' }} />
          <span className="font-sans font-black tracking-tight text-white">LAZZY</span>
          <span className="font-sans font-black tracking-tight text-cyan-400">DJ</span>
          <span className="text-[8px] font-bold px-1 py-0.2 rounded bg-cyan-950 text-cyan-300 border border-cyan-800 ml-0.5">PRO</span>
        </div>

        {/* Digital Clock */}
        <div className="hidden sm:flex items-center text-[11px] font-bold text-slate-300 bg-slate-900/90 px-1.5 py-0.5 rounded border border-slate-800">
          <span>{currentTimeStr}</span>
        </div>

        {/* CPU Meter with LED Segments */}
        <div className="flex items-center gap-1 bg-slate-900/90 px-1.5 py-0.5 rounded border border-slate-800" title={`CPU Load: Normal | Latency: ${latencyMs}ms`}>
          <span className="text-[9px] text-slate-400 font-bold">CPU</span>
          <div className="flex items-center gap-0.5">
            <div className="w-1 h-3 rounded-xs bg-emerald-500" />
            <div className="w-1 h-3 rounded-xs bg-emerald-500" />
            <div className="w-1 h-3 rounded-xs bg-emerald-400" />
            <div className="w-1 h-3 rounded-xs bg-amber-400/80 animate-pulse" />
          </div>
        </div>

        {/* Layout Selector Dropdown */}
        <div className="hidden md:flex items-center">
          <select
            value={layoutMode}
            onChange={(e) => setLayoutMode(e.target.value)}
            className="bg-[#1b202a] text-slate-200 border border-slate-700/80 rounded px-2 py-0.5 text-[10px] font-bold cursor-pointer focus:outline-none"
          >
            <option value="2 DECK MIXER">2 DECK MIXER</option>
            <option value="4 DECK MIXER">4 DECK MIXER</option>
            <option value="PRO SCRATCH">PRO SCRATCH</option>
          </select>
        </div>

        {/* Mode Toggles: AUDIO / VIDEO / SCRATCH */}
        <div className="hidden lg:flex items-center rounded border border-slate-800 bg-[#161a23] p-0.5 text-[10px]">
          {(['AUDIO', 'VIDEO', 'SCRATCH'] as const).map((mode) => (
            <button
              key={mode}
              onClick={() => setActiveMode(mode)}
              className={`px-1.5 py-0.5 rounded-xs transition-colors ${
                activeMode === mode 
                  ? 'bg-slate-700 text-white font-bold' 
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {mode}
            </button>
          ))}
        </div>
      </div>

      {/* 2. Center: Beat Alignment Radar & Sync Indicators */}
      <div className="flex items-center gap-3">
        {/* Deck A Beat Indicator (Cyan) */}
        <div className="flex items-center gap-1">
          <div className={`w-3 h-3 rounded-full border border-cyan-400 flex items-center justify-center ${deckAPlaying ? 'bg-cyan-500/20' : ''}`}>
            <div className={`w-1.5 h-1.5 rounded-full ${deckAPlaying ? 'bg-cyan-400 animate-ping' : 'bg-cyan-600'}`} />
          </div>
          <span className="text-[10px] text-cyan-400 font-bold hidden sm:inline">A</span>
        </div>

        {/* Beat Phase Collision Bars (Cyan on Left, Orange on Right) */}
        <div className="flex items-center h-4 w-28 bg-slate-950 rounded border border-slate-800 overflow-hidden relative">
          {/* Deck A phase */}
          <div 
            className="h-full bg-cyan-500 transition-all duration-75"
            style={{ width: `${deckAPlaying ? 50 + Math.sin(Date.now() / 150) * 15 : 50}%` }}
          />
          {/* Center alignment line */}
          <div className="absolute left-1/2 top-0 bottom-0 w-0.5 bg-white z-10 -translate-x-1/2" />
          {/* Deck B phase (Orange) */}
          <div 
            className="h-full bg-orange-500 transition-all duration-75"
            style={{ width: `${deckBPlaying ? 50 - Math.sin(Date.now() / 150) * 15 : 50}%` }}
          />
        </div>

        {/* Deck B Beat Indicator (Orange) */}
        <div className="flex items-center gap-1">
          <span className="text-[10px] text-orange-400 font-bold hidden sm:inline">B</span>
          <div className={`w-3 h-3 rounded-full border border-orange-500 flex items-center justify-center ${deckBPlaying ? 'bg-orange-500/20' : ''}`}>
            <div className={`w-1.5 h-1.5 rounded-full ${deckBPlaying ? 'bg-orange-500 animate-ping' : 'bg-orange-600'}`} />
          </div>
        </div>
      </div>

      {/* 3. Right: Dual Master Stereo LED VU Meters + Limiter + Window Controls */}
      <div className="flex items-center gap-3">
        {/* Master LED VU Ladder Meters */}
        <div className="hidden sm:flex items-center gap-1.5 bg-slate-950/80 px-2 py-0.5 rounded border border-slate-800">
          <span className="text-[9px] text-slate-400 font-bold">MASTER</span>
          <div className="flex flex-col gap-0.5">
            {/* L channel */}
            <div className="flex items-center gap-0.5">
              {[...Array(10)].map((_, i) => (
                <div 
                  key={i} 
                  className={`w-1 h-1.5 rounded-xs ${
                    i < 6 ? 'bg-emerald-500' : i < 8 ? 'bg-amber-400' : 'bg-red-500'
                  } ${masterVolume > 0.1 * i ? 'opacity-100' : 'opacity-20'}`} 
                />
              ))}
            </div>
            {/* R channel */}
            <div className="flex items-center gap-0.5">
              {[...Array(10)].map((_, i) => (
                <div 
                  key={i} 
                  className={`w-1 h-1.5 rounded-xs ${
                    i < 6 ? 'bg-emerald-500' : i < 8 ? 'bg-amber-400' : 'bg-red-500'
                  } ${masterVolume > 0.1 * i ? 'opacity-100' : 'opacity-20'}`} 
                />
              ))}
            </div>
          </div>
          {/* Limiter indicator */}
          <span className="text-[8px] px-1 py-0.2 rounded bg-amber-950 text-amber-300 font-bold border border-amber-600/40">
            LIMITER
          </span>
        </div>

        {/* Master Output Level */}
        <div className="hidden lg:flex items-center gap-1.5">
          <input
            id="titlebar-master-volume"
            type="range"
            min="0"
            max="1"
            step="0.01"
            value={masterVolume}
            onChange={(e) => onMasterVolumeChange(parseFloat(e.target.value))}
            className="w-14 h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-400"
            title={`Master Volume: ${Math.round(masterVolume * 100)}%`}
          />
        </div>

        {/* Automix Master Mode Toggle */}
        {onToggleAutomix && (
          <button
            id="btn-toggle-automix-master"
            type="button"
            onClick={onToggleAutomix}
            className={`px-2 py-0.5 rounded text-[10px] font-black flex items-center gap-1.5 transition-all cursor-pointer ${
              isAutomixActive
                ? 'bg-emerald-950/90 text-emerald-300 border border-emerald-500 shadow-[0_0_10px_rgba(16,185,129,0.4)]'
                : 'bg-slate-900 text-slate-400 hover:text-slate-200 border border-slate-800'
            }`}
            title="Toggle Automix Mode On/Off (Keyboard shortcut: Space)"
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isAutomixActive ? 'bg-emerald-400 animate-ping' : 'bg-slate-600'
              }`}
            />
            <span>AUTOMIX: {isAutomixActive ? 'ON' : 'OFF'}</span>
          </button>
        )}

        {/* Automix Queue Panel Toggle */}
        {onToggleAutomixPanel && (
          <button
            id="btn-toggle-automix-panel"
            type="button"
            onClick={onToggleAutomixPanel}
            className={`px-2 py-0.5 rounded text-[10px] font-bold flex items-center gap-1 transition-all cursor-pointer ${
              showAutomixPanel
                ? 'bg-cyan-950/90 text-cyan-300 border border-cyan-500 shadow-[0_0_8px_rgba(6,182,212,0.35)]'
                : 'bg-slate-900 text-slate-400 hover:text-slate-200 border border-slate-800'
            }`}
            title="Toggle Automix Playlist Queue & Controls Panel"
          >
            <ArrowRightLeft className="w-3 h-3 text-cyan-400" />
            <span className="hidden sm:inline">QUEUE</span>
          </button>
        )}

        {/* Automix Mini HUD Toggle */}
        {onToggleMiniController && (
          <button
            id="btn-toggle-mini-hud"
            type="button"
            onClick={onToggleMiniController}
            className={`px-2 py-0.5 rounded text-[10px] font-bold flex items-center gap-1 transition-all ${
              showMiniController
                ? 'bg-rose-950/80 text-rose-300 border border-rose-600/60 shadow-[0_0_8px_rgba(244,63,94,0.3)]'
                : 'bg-slate-900 text-slate-400 hover:text-slate-200 border border-slate-800'
            }`}
            title="Toggle Floating Automix Mini Controller HUD"
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                showMiniController ? 'bg-rose-400 animate-ping' : 'bg-slate-500'
              }`}
            />
            <span>HUD</span>
          </button>
        )}

        {/* Settings gear & Window buttons */}
        <div className="flex items-center gap-1 border-l border-slate-800 pl-2">
          <button
            id="btn-settings"
            className="p-1 text-slate-400 hover:text-slate-200 hover:bg-slate-800 rounded transition-colors"
            title="Audio & MIDI Settings"
          >
            <Settings className="w-3.5 h-3.5" />
          </button>

          <button
            id="btn-fullscreen"
            onClick={toggleFullscreen}
            className="p-1 text-slate-400 hover:text-slate-200 hover:bg-slate-800 rounded transition-colors"
            title="Toggle Fullscreen"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>

          <button 
            id="win-minimize"
            className="w-6 h-6 flex items-center justify-center text-slate-400 hover:bg-slate-800 hover:text-slate-200 rounded"
            title="Minimize"
          >
            <Minus className="w-3 h-3" />
          </button>
          <button 
            id="win-maximize"
            onClick={toggleFullscreen}
            className="w-6 h-6 flex items-center justify-center text-slate-400 hover:bg-slate-800 hover:text-slate-200 rounded"
            title="Maximize"
          >
            <Square className="w-2.5 h-2.5" />
          </button>
          <button 
            id="win-close"
            className="w-6 h-6 flex items-center justify-center text-slate-400 hover:bg-rose-900/60 hover:text-rose-200 rounded"
            title="Close"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};

