import React, { useState, useRef } from 'react';
import { DeckState, Track } from '../types';
import { 
  Play, 
  Pause, 
  RotateCcw, 
  Repeat, 
  Volume2, 
  Music, 
  Zap, 
  Sliders, 
  Check, 
  Sparkles,
  Disc3,
  SlidersHorizontal,
  ChevronDown
} from 'lucide-react';

interface DeckProps {
  deck: DeckState;
  otherDeck: DeckState;
  onPlayPause: () => void;
  onCue: () => void;
  onSync: () => void;
  onPitchChange: (pitch: number) => void;
  onPitchNudge: (amount: number) => void;
  onKeyLockToggle: () => void;
  onSetHotCue: (index: number) => void;
  onJumpHotCue: (index: number) => void;
  onToggleLoop: () => void;
  onSetLoopLength: (beats: number) => void;
  onStemChange?: (stem: 'drums' | 'bass' | 'vocals', val: number) => void;
  onStemMuteToggle?: (stem: 'drums' | 'bass' | 'vocals') => void;
  onStemSoloToggle?: (stem: 'drums' | 'bass' | 'vocals') => void;
  onEqChange?: (band: 'high' | 'mid' | 'low', val: number) => void;
  onFilterChange?: (val: number) => void;
  onVolumeChange?: (val: number) => void;
  onGainChange?: (val: number) => void;
  onScrub: (deltaTime: number) => void;
}

export const Deck: React.FC<DeckProps> = ({
  deck,
  otherDeck,
  onPlayPause,
  onCue,
  onSync,
  onPitchChange,
  onPitchNudge,
  onKeyLockToggle,
  onSetHotCue,
  onJumpHotCue,
  onToggleLoop,
  onSetLoopLength,
  onScrub,
}) => {
  const isDeckA = deck.deckId === 'A';
  const themeColor = isDeckA ? '#00d2ff' : '#f97316';
  const themeGlow = isDeckA ? 'shadow-[0_0_12px_rgba(0,210,255,0.4)]' : 'shadow-[0_0_12px_rgba(249,115,22,0.4)]';
  const bgBadge = isDeckA ? 'bg-[#0088ff]' : 'bg-[#ea580c]';
  const borderCol = isDeckA ? 'border-cyan-500/40' : 'border-orange-500/40';

  // Jog wheel rotation state
  const [isScratching, setIsScratching] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; angle: number }>({ x: 0, y: 0, angle: 0 });
  const wheelRef = useRef<HTMLDivElement | null>(null);

  // FX Selection State
  const [selectedFx, setSelectedFx] = useState<'Flanger' | 'Echo' | 'Reverb' | 'BeatGrid' | 'Filter'>('Flanger');
  const [fxActive, setFxActive] = useState(false);
  const [fxAmount, setFxAmount] = useState(50);

  // Calculate rotation degrees from currentTime (360 degrees per 4 beats / 1 bar)
  const beatsPerSecond = (deck.bpm || 120) / 60;
  const currentBeats = deck.currentTime * beatsPerSecond;
  const rotationDeg = (currentBeats * 90) % 360;

  // Format seconds to MM:SS.ms
  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    const ms = Math.floor((seconds % 1) * 10);
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}.${ms}`;
  };

  // Scratch / Platter drag handlers
  const handlePlatterMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsScratching(true);
    const rect = wheelRef.current?.getBoundingClientRect();
    if (!rect) return;
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const angle = Math.atan2(e.clientY - centerY, e.clientX - centerX);
    dragStartRef.current = { x: e.clientX, y: e.clientY, angle };

    const handleMouseMove = (moveEvent: MouseEvent) => {
      const currentAngle = Math.atan2(moveEvent.clientY - centerY, moveEvent.clientX - centerX);
      let deltaAngle = currentAngle - dragStartRef.current.angle;
      if (deltaAngle > Math.PI) deltaAngle -= 2 * Math.PI;
      if (deltaAngle < -Math.PI) deltaAngle += 2 * Math.PI;

      const deltaTime = (deltaAngle / (2 * Math.PI)) * 0.8;
      onScrub(deltaTime);
      dragStartRef.current.angle = currentAngle;
    };

    const handleMouseUp = () => {
      setIsScratching(false);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
  };

  /* Outer Panel: Hot Cue (6 pads), Effect, Loop */
  const renderOuterSidePanel = () => (
    <div className="w-28 flex flex-col gap-1.5 p-1 bg-[#0c0f16] border border-slate-800 rounded font-mono text-xs select-none shrink-0">
      {/* 1. HOT CUE (6 pads in 2 cols x 3 rows) */}
      <div className="flex flex-col gap-1 pb-1 border-b border-slate-800/80">
        <div className="flex items-center justify-between text-[9px] font-bold text-slate-400">
          <span>HOT CUE</span>
          <div className="flex items-center gap-1 text-[8px]">
            <span className="text-slate-500 hover:text-slate-300 cursor-pointer">Snap</span>
            <span className="text-slate-500 hover:text-slate-300 cursor-pointer">Edit</span>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-1">
          {[0, 1, 2, 3, 4, 5].map((idx) => {
            const cue = deck.hotCues[idx];
            return (
              <button
                key={idx}
                id={`deck-${deck.deckId.toLowerCase()}-hotcue-${idx + 1}`}
                onClick={() => {
                  if (cue) onJumpHotCue(idx);
                  else onSetHotCue(idx);
                }}
                className={`h-6 rounded flex items-center justify-center font-bold text-[10px] transition-all border ${
                  cue
                    ? (isDeckA ? 'bg-cyan-500 text-slate-950 border-cyan-300 shadow-[0_0_8px_#00d2ff]' : 'bg-orange-500 text-white border-orange-300 shadow-[0_0_8px_#f97316]')
                    : 'bg-slate-900/90 text-slate-400 border-slate-800 hover:text-white hover:bg-slate-800'
                }`}
                title={cue ? `Jump to Cue ${idx + 1}` : `Set Cue ${idx + 1}`}
              >
                {idx + 1}
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. EFFECT (FX Selector, On/Off, Param) */}
      <div className="flex flex-col gap-1 pb-1 border-b border-slate-800/80">
        <div className="flex items-center justify-between text-[9px] font-bold text-slate-400">
          <span>EFFECT</span>
          <button
            onClick={() => setFxActive(!fxActive)}
            className={`px-1 rounded text-[8px] font-bold border transition-colors ${
              fxActive 
                ? (isDeckA ? 'bg-cyan-500 text-slate-950 border-cyan-300' : 'bg-orange-500 text-white border-orange-300')
                : 'bg-slate-900 text-slate-400 border-slate-800'
            }`}
          >
            {fxActive ? 'ON' : 'OFF'}
          </button>
        </div>

        <select
          value={selectedFx}
          onChange={(e) => setSelectedFx(e.target.value as any)}
          className="bg-[#121620] text-slate-200 border border-slate-700/80 rounded px-1 py-0.5 text-[9px] font-bold cursor-pointer"
        >
          <option value="Flanger">Flanger</option>
          <option value="Echo">Echo</option>
          <option value="Reverb">Reverb</option>
          <option value="BeatGrid">BeatGrid</option>
          <option value="Filter">Filter</option>
        </select>

        {/* FX Amount Knob Slider */}
        <div className="flex items-center gap-1">
          <input
            type="range"
            min="0"
            max="100"
            value={fxAmount}
            onChange={(e) => setFxAmount(parseInt(e.target.value))}
            className={`w-full h-1 bg-slate-800 rounded appearance-none cursor-pointer ${isDeckA ? 'accent-cyan-400' : 'accent-orange-500'}`}
          />
          <span className="text-[8px] text-slate-400 w-5 text-right">{fxAmount}%</span>
        </div>
      </div>

      {/* 3. LOOP (IN, OUT, Lengths) */}
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between text-[9px] font-bold text-slate-400">
          <span>LOOP</span>
          <button
            onClick={onToggleLoop}
            className={`px-1 rounded text-[8px] font-bold border transition-colors ${
              deck.loopActive 
                ? 'bg-amber-400 text-slate-950 border-amber-300 animate-pulse'
                : 'bg-slate-900 text-slate-400 border-slate-800'
            }`}
          >
            {deck.loopActive ? 'ACTIVE' : 'OFF'}
          </button>
        </div>

        {/* IN / OUT / 2x / 1/2 */}
        <div className="grid grid-cols-2 gap-1">
          <button
            onClick={() => onSetLoopLength(4)}
            className="h-5 rounded bg-slate-900 hover:bg-slate-800 text-[8px] font-bold text-slate-300 border border-slate-800"
          >
            IN
          </button>
          <button
            onClick={() => onSetLoopLength(8)}
            className="h-5 rounded bg-slate-900 hover:bg-slate-800 text-[8px] font-bold text-slate-300 border border-slate-800"
          >
            OUT
          </button>
        </div>

        {/* Quick loop length buttons (1/2, 1, 2, 4, 8, 16) */}
        <div className="grid grid-cols-3 gap-0.5 text-[8px]">
          {[0.5, 1, 2, 4, 8, 16].map((beats) => (
            <button
              key={beats}
              onClick={() => onSetLoopLength(beats)}
              className={`py-0.5 rounded font-mono border transition-all ${
                deck.loopActive && deck.loopLength === beats
                  ? (isDeckA ? 'bg-cyan-500 text-slate-950 font-bold border-cyan-300' : 'bg-orange-500 text-white font-bold border-orange-300')
                  : 'bg-slate-900/90 text-slate-400 border-slate-800 hover:text-white'
              }`}
            >
              {beats === 0.5 ? '1/2' : beats}
            </button>
          ))}
        </div>
      </div>
    </div>
  );

  return (
    <div 
      id={`deck-${deck.deckId.toLowerCase()}-container`}
      className={`flex-1 bg-[#0f121a] border ${borderCol} rounded-lg p-2 flex gap-2 shadow-xl select-none font-mono`}
    >
      {/* If Deck A: outer panel is on the LEFT (matching VirtualDJ screenshot) */}
      {isDeckA && renderOuterSidePanel()}

      {/* Main Center Deck Body: Header + Platter + Pitch + Transport */}
      <div className="flex-1 flex flex-col justify-between gap-1.5 min-w-0">
        {/* 1. Track Info Header Banner */}
        <div className="flex items-start justify-between bg-[#0b0e15] px-2 py-1 rounded border border-slate-800/80">
          <div className="flex items-center gap-2 truncate">
            {/* Large Deck Badge A / B */}
            <div className={`w-6 h-6 rounded-xs ${bgBadge} text-slate-950 font-black text-xs flex items-center justify-center shrink-0 shadow-sm`}>
              {deck.deckId}
            </div>
            <div className="flex flex-col truncate">
              <span className="text-xs font-bold text-white tracking-tight truncate max-w-[140px] sm:max-w-[200px]">
                {deck.track ? deck.track.title : `Load Track to Deck ${deck.deckId}`}
              </span>
              <span className="text-[10px] text-slate-400 truncate max-w-[120px]">
                {deck.track ? deck.track.artist : 'Select from Library'}
              </span>
            </div>
          </div>

          {/* BPM & Key Digital Telemetry */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="flex flex-col items-end">
              <div className="flex items-center gap-1">
                <span className="text-[9px] text-slate-500">KEY</span>
                <span className={`text-[10px] font-bold px-1 rounded ${isDeckA ? 'bg-cyan-950 text-cyan-300 border border-cyan-800' : 'bg-orange-950 text-orange-300 border border-orange-800'}`}>
                  {deck.camelotKey}
                </span>
              </div>
              <span className="text-[9px] text-slate-500">GAIN 0.0dB</span>
            </div>

            {/* Big Digital BPM Readout with TAP */}
            <div className="flex flex-col items-end bg-[#131722] px-1.5 py-0.5 rounded border border-slate-700/80">
              <span className="text-xs sm:text-sm font-black text-white leading-none">
                {deck.bpm.toFixed(2)}
              </span>
              <div className="flex items-center gap-1 mt-0.5">
                <span className="text-[8px] text-slate-400 font-bold">BPM</span>
                <span className={`text-[8px] font-bold ${deck.tempoPitch >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {deck.tempoPitch >= 0 ? `+${deck.tempoPitch.toFixed(1)}%` : `${deck.tempoPitch.toFixed(1)}%`}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* 2. Deck Mode Strip (SLIP, VINYL, KEY LOCK, TIMECODE) */}
        <div className="flex items-center justify-between px-1 text-[9px]">
          <div className="flex items-center gap-1">
            <button className="px-1.5 py-0.2 rounded bg-slate-900 border border-slate-800 text-slate-400 hover:text-white">
              SLIP
            </button>
            <button className={`px-1.5 py-0.2 rounded border font-bold ${isDeckA ? 'bg-cyan-950 text-cyan-300 border-cyan-800' : 'bg-orange-950 text-orange-300 border-orange-800'}`}>
              VINYL
            </button>
            <button
              onClick={onKeyLockToggle}
              className={`px-1.5 py-0.2 rounded border font-bold transition-colors ${
                deck.keyLock ? 'bg-amber-400 text-slate-950 border-amber-300' : 'bg-slate-900 text-slate-400 border-slate-800'
              }`}
            >
              KEY LOCK
            </button>
          </div>

          <div className="text-[9px] text-slate-400 font-mono">
            TIME: <span className="text-white font-bold">{formatTime(deck.currentTime)}</span>
          </div>
        </div>

        {/* 3. Platter Jog Wheel + Precision Vertical Pitch Fader */}
        <div className="flex items-center justify-around gap-2 my-0.5">
          {/* Circular Jog Wheel Turntable Platter */}
          <div className="relative flex items-center justify-center">
            <div
              id={`jogwheel-deck-${deck.deckId.toLowerCase()}`}
              ref={wheelRef}
              onMouseDown={handlePlatterMouseDown}
              className={`w-24 h-24 sm:w-28 sm:h-28 rounded-full bg-gradient-to-tr from-[#131620] via-[#090b10] to-[#1e2433] border-3 ${
                deck.isPlaying
                  ? (isDeckA ? 'border-cyan-400 shadow-[0_0_15px_rgba(0,210,255,0.4)]' : 'border-orange-500 shadow-[0_0_15px_rgba(249,115,22,0.4)]')
                  : 'border-slate-800'
              } flex items-center justify-center cursor-grab active:cursor-grabbing select-none relative transition-shadow`}
              title="Drag platter to scratch, nudge, or align beat grid"
            >
              {/* Radial Grooves */}
              <div 
                className="absolute inset-1 rounded-full border border-slate-800/80 pointer-events-none"
                style={{
                  background: `radial-gradient(circle, transparent 40%, rgba(255,255,255,0.03) 41%, transparent 42%, rgba(255,255,255,0.04) 55%, transparent 56%, rgba(255,255,255,0.02) 75%)`,
                  transform: `rotate(${rotationDeg}deg)`
                }}
              />

              {/* Center Platter Hub / Digital Needle Indicator */}
              <div className="w-10 h-10 rounded-full bg-[#10131c] border border-slate-700 flex items-center justify-center relative shadow-inner pointer-events-none">
                <Disc3 
                  className={`w-6 h-6 ${isDeckA ? 'text-cyan-400' : 'text-orange-500'} ${deck.isPlaying ? 'animate-spin' : ''}`} 
                  style={{ animationDuration: '3s' }} 
                />
                {/* Rotating Needle Line */}
                <div 
                  className="absolute top-0.5 bottom-0.5 w-0.5 bg-white pointer-events-none origin-center"
                  style={{ transform: `rotate(${rotationDeg}deg)` }}
                />
              </div>
            </div>
          </div>

          {/* Precision Pitch Fader & Beat Sync */}
          <div className="flex flex-col items-center gap-1 bg-[#0b0e15] p-1.5 rounded border border-slate-800/80">
            <div className="flex items-center justify-between w-full text-[8px] text-slate-400">
              <span>PITCH</span>
              <span className="font-bold">{deck.tempoPitch > 0 ? `+${deck.tempoPitch.toFixed(1)}%` : `${deck.tempoPitch.toFixed(1)}%`}</span>
            </div>

            {/* Vertical Slider with Zero Center Detent */}
            <div className="relative h-18 flex items-center justify-center">
              <input
                id={`deck-${deck.deckId.toLowerCase()}-pitch-fader`}
                type="range"
                min="-16"
                max="16"
                step="0.05"
                value={deck.tempoPitch}
                onChange={(e) => onPitchChange(parseFloat(e.target.value))}
                onDoubleClick={() => onPitchChange(0)}
                className={`pitch-slider w-18 -rotate-90 bg-slate-800 h-1.5 rounded cursor-pointer ${isDeckA ? 'accent-cyan-400' : 'accent-orange-500'}`}
                title="Pitch Fader (+/- 16%)"
              />
              <div className="absolute right-0 top-1/2 -translate-y-1/2 w-1.5 h-0.5 bg-slate-400 pointer-events-none" />
            </div>

            {/* Pitch Bend Nudge Buttons & Beat Sync */}
            <div className="flex items-center gap-1 w-full mt-1">
              <button
                onClick={() => onPitchNudge(-0.2)}
                className="flex-1 py-0.5 bg-slate-900 hover:bg-slate-800 rounded text-[9px] font-bold text-slate-300 border border-slate-800"
                title="Pitch Nudge Down"
              >
                -
              </button>
              <button
                id={`deck-${deck.deckId.toLowerCase()}-sync-btn`}
                onClick={onSync}
                className={`flex-1 py-0.5 rounded text-[8px] font-black border transition-all ${
                  deck.syncActive
                    ? (isDeckA ? 'bg-cyan-500 text-slate-950 border-cyan-300 shadow-[0_0_8px_#00d2ff]' : 'bg-orange-500 text-white border-orange-300 shadow-[0_0_8px_#f97316]')
                    : 'bg-slate-900 text-slate-300 border-slate-700 hover:text-white'
                }`}
                title="Beat Sync to Master Deck"
              >
                SYNC
              </button>
              <button
                onClick={() => onPitchNudge(0.2)}
                className="flex-1 py-0.5 bg-slate-900 hover:bg-slate-800 rounded text-[9px] font-bold text-slate-300 border border-slate-800"
                title="Pitch Nudge Up"
              >
                +
              </button>
            </div>
          </div>
        </div>

        {/* 4. Bottom Main Transport Controls: CUE, PLAY/PAUSE, SYNC */}
        <div className="flex items-center gap-1.5 pt-1 border-t border-slate-800/80">
          {/* CUE Button */}
          <button
            id={`deck-${deck.deckId.toLowerCase()}-cue-btn`}
            onClick={onCue}
            className="flex-1 py-1.5 bg-[#141824] hover:bg-[#1a2030] active:bg-slate-700 text-slate-100 border border-slate-700 rounded font-black tracking-wider text-xs flex items-center justify-center gap-1 shadow-md transition-all cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 text-cyan-400" />
            <span>CUE</span>
          </button>

          {/* PLAY / PAUSE Large Button */}
          <button
            id={`deck-${deck.deckId.toLowerCase()}-play-btn`}
            onClick={onPlayPause}
            className={`flex-1 py-1.5 rounded font-black tracking-wider text-xs flex items-center justify-center gap-1 shadow-lg transition-all cursor-pointer ${
              deck.isPlaying
                ? (isDeckA 
                    ? 'bg-cyan-500 text-slate-950 border border-cyan-300 shadow-[0_0_15px_rgba(0,210,255,0.6)] animate-pulse' 
                    : 'bg-orange-500 text-white border border-orange-300 shadow-[0_0_15px_rgba(249,115,22,0.6)] animate-pulse')
                : 'bg-[#1b2232] text-slate-100 hover:bg-[#232c40] border border-slate-600'
            }`}
          >
            {deck.isPlaying ? <Pause className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
            <span>{deck.isPlaying ? 'PAUSE' : 'PLAY'}</span>
          </button>

          {/* SYNC Button */}
          <button
            onClick={onSync}
            className={`px-3 py-1.5 rounded font-black tracking-wider text-xs border transition-all cursor-pointer ${
              deck.syncActive
                ? (isDeckA ? 'bg-cyan-500 text-slate-950 border-cyan-300' : 'bg-orange-500 text-white border-orange-300')
                : 'bg-slate-900 text-slate-300 border-slate-700 hover:text-white'
            }`}
          >
            SYNC
          </button>
        </div>
      </div>

      {/* If Deck B: outer panel is on the RIGHT (matching VirtualDJ screenshot) */}
      {!isDeckA && renderOuterSidePanel()}
    </div>
  );
};
