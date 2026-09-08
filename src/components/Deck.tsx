import React, { useState, useRef, useMemo } from 'react';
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
  Lock,
  Radio,
  Clock,
  Layers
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
  onSeek?: (time: number) => void;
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
  onStemChange,
  onStemMuteToggle,
  onStemSoloToggle,
  onEqChange,
  onFilterChange,
  onVolumeChange,
  onGainChange,
  onScrub,
  onSeek,
}) => {
  const isActive = deck.isPlaying;
  const isSubdued = !deck.isPlaying && otherDeck.isPlaying;

  // Deck color identity class and variables
  const deckColorClass =
    deck.deckId === 'A' ? 'deck--a' : deck.deckId === 'B' ? 'deck--b' : deck.deckId === 'C' ? 'deck--c' : 'deck--d';
  const activeClass = isActive ? 'deck--active' : isSubdued ? 'deck--subdued' : '';

  const deckHex =
    deck.deckId === 'A' ? '#00d2ff' : deck.deckId === 'B' ? '#f97316' : deck.deckId === 'C' ? '#10b981' : '#a855f7';
  const deckHexDark =
    deck.deckId === 'A' ? '#0e3a47' : deck.deckId === 'B' ? '#422006' : deck.deckId === 'C' ? '#064e3b' : '#3b0764';
  const deckPillBg =
    deck.deckId === 'A'
      ? 'bg-cyan-500 text-slate-950 shadow-[0_0_10px_rgba(0,210,255,0.5)]'
      : deck.deckId === 'B'
      ? 'bg-orange-500 text-white shadow-[0_0_10px_rgba(249,115,22,0.5)]'
      : deck.deckId === 'C'
      ? 'bg-emerald-500 text-slate-950 shadow-[0_0_10px_rgba(16,185,129,0.5)]'
      : 'bg-purple-500 text-white shadow-[0_0_10px_rgba(168,85,247,0.5)]';
  const deckKeyBadge =
    deck.deckId === 'A'
      ? 'bg-cyan-950/80 text-cyan-300 border-cyan-700/60'
      : deck.deckId === 'B'
      ? 'bg-orange-950/80 text-orange-300 border-orange-700/60'
      : deck.deckId === 'C'
      ? 'bg-emerald-950/80 text-emerald-300 border-emerald-700/60'
      : 'bg-purple-950/80 text-purple-300 border-purple-700/60';
  const deckPlayActive =
    deck.deckId === 'A'
      ? 'bg-cyan-500 text-slate-950 border-2 border-cyan-300 shadow-[0_0_18px_rgba(0,210,255,0.7)] animate-pulse'
      : deck.deckId === 'B'
      ? 'bg-orange-500 text-white border-2 border-orange-300 shadow-[0_0_18px_rgba(249,115,22,0.7)] animate-pulse'
      : deck.deckId === 'C'
      ? 'bg-emerald-500 text-slate-950 border-2 border-emerald-300 shadow-[0_0_18px_rgba(16,185,129,0.7)] animate-pulse'
      : 'bg-purple-500 text-white border-2 border-purple-300 shadow-[0_0_18px_rgba(168,85,247,0.7)] animate-pulse';
  const deckSyncActive =
    deck.deckId === 'A'
      ? 'bg-cyan-500 text-slate-950 border-cyan-300 shadow-[0_0_10px_#00d2ff]'
      : deck.deckId === 'B'
      ? 'bg-orange-500 text-white border-orange-300 shadow-[0_0_10px_#f97316]'
      : deck.deckId === 'C'
      ? 'bg-emerald-500 text-slate-950 border-emerald-300 shadow-[0_0_10px_#10b981]'
      : 'bg-purple-500 text-white border-purple-300 shadow-[0_0_10px_#a855f7]';
  const deckCueActive =
    deck.deckId === 'A'
      ? 'bg-cyan-500 text-slate-950 border-cyan-300 shadow-[0_0_8px_#00d2ff]'
      : deck.deckId === 'B'
      ? 'bg-orange-500 text-white border-orange-300 shadow-[0_0_8px_#f97316]'
      : deck.deckId === 'C'
      ? 'bg-emerald-500 text-slate-950 border-emerald-300 shadow-[0_0_8px_#10b981]'
      : 'bg-purple-500 text-white border-purple-300 shadow-[0_0_8px_#a855f7]';

  // Jog wheel platter interaction state
  const [isScratching, setIsScratching] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; angle: number }>({ x: 0, y: 0, angle: 0 });
  const wheelRef = useRef<HTMLDivElement | null>(null);

  // Quick FX selection state
  const [selectedFx, setSelectedFx] = useState<'Flanger' | 'Echo' | 'Reverb' | 'BeatGrid' | 'Filter'>('Flanger');
  const [fxActive, setFxActive] = useState(false);
  const [fxAmount, setFxAmount] = useState(50);

  // Time calculations
  const duration = Math.max(deck.duration || (deck.track?.duration || 180), 1);
  const currentTime = Math.max(0, Math.min(deck.currentTime || 0, duration));
  const remainingTime = Math.max(0, duration - currentTime);
  const playProgress = duration > 0 ? currentTime / duration : 0;

  // Format seconds to MM:SS.ms
  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    const ms = Math.floor((seconds % 1) * 10);
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}.${ms}`;
  };

  // Format countdown time -MM:SS.ms
  const formatRemain = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    const ms = Math.floor((seconds % 1) * 10);
    return `-${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}.${ms}`;
  };

  // Rotation degrees for Jog Platter (360 degrees every 4 beats)
  const beatsPerSecond = (deck.bpm || 120) / 60;
  const currentBeats = currentTime * beatsPerSecond;
  const rotationDeg = (currentBeats * 90) % 360;

  // Scratch / Platter mouse drag handler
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

  // Waveform click seeking handler
  const handleWaveformClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width) return;
    const clickRatio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const targetTime = clickRatio * duration;
    if (onSeek) {
      onSeek(targetTime);
    } else {
      onScrub(targetTime - currentTime);
    }
  };

  // Normalized waveform peak bars (default synthesized array if none provided)
  const waveformPeaks = useMemo(() => {
    if (deck.track?.waveformData && deck.track.waveformData.length > 0) {
      return deck.track.waveformData;
    }
    // Generate attractive rhythmic default waveform bars
    const bars: number[] = [];
    for (let i = 0; i < 90; i++) {
      const beatIntensity = i % 4 === 0 ? 0.95 : i % 2 === 0 ? 0.75 : 0.45;
      const variation = Math.sin(i * 0.15) * 0.2 + 0.25;
      bars.push(Math.max(0.15, Math.min(1, beatIntensity * variation + 0.1)));
    }
    return bars;
  }, [deck.track?.waveformData]);

  return (
    <div
      id={`deck-${deck.deckId.toLowerCase()}-container`}
      className={`flex-1 bg-[#090b10] border border-slate-800 rounded-xl p-3 flex flex-col justify-between gap-2.5 shadow-2xl select-none font-mono text-xs transition-all ${deckColorClass} ${activeClass}`}
      style={{
        boxShadow: isActive ? '0 0 20px var(--deck-accent-glow), 0 10px 30px rgba(0,0,0,0.8)' : undefined,
      }}
    >
      {/* ========================================================================= */}
      {/* 1. TRACK HEADER & STATUS BANNER                                           */}
      {/* ========================================================================= */}
      <div className="flex items-center justify-between bg-[#0e121a] px-2.5 py-1.5 rounded-lg border border-slate-800/90 shadow-inner">
        {/* Left: Deck Badge, Title & Artist */}
        <div className="flex items-center gap-2.5 min-w-0 truncate">
          <div
            className={`w-7 h-7 rounded-md font-black text-sm flex items-center justify-center shrink-0 shadow-md ${deckPillBg}`}
          >
            {deck.deckId}
          </div>

          <div className="flex flex-col truncate">
            <div className="flex items-center gap-1.5 truncate">
              <span className="text-xs sm:text-sm font-black text-white tracking-tight truncate">
                {deck.track ? deck.track.title : `Deck ${deck.deckId} Ready`}
              </span>
              {deck.track?.genre && (
                <span className="hidden sm:inline-block px-1.5 py-0.2 rounded text-[9px] font-bold bg-slate-900 text-slate-400 border border-slate-800 uppercase">
                  {deck.track.genre}
                </span>
              )}
            </div>
            <span className="text-[10px] text-slate-400 truncate">
              {deck.track ? deck.track.artist : 'Select track from crate to load'}
            </span>
          </div>
        </div>

        {/* Right: Key, Pitch Delta & Digital BPM Readout */}
        <div className="flex items-center gap-2 shrink-0">
          {/* Key & Camelot Badge */}
          <div className="flex flex-col items-end">
            <span className="text-[9px] text-slate-500 font-semibold">KEY</span>
            <div className="flex items-center gap-1">
              <span
                className={`text-[10px] font-black px-1.5 py-0.5 rounded border ${deckKeyBadge}`}
              >
                {deck.camelotKey || '–'}
              </span>
              {deck.key && (
                <span className="text-[9px] text-slate-400 hidden sm:inline">{deck.key}</span>
              )}
            </div>
          </div>

          {/* Big Digital BPM Display */}
          <div className="flex flex-col items-end bg-[#141924] px-2 py-0.5 rounded-md border border-slate-700/80 shadow-inner">
            <div className="flex items-baseline gap-1">
              <span className="text-sm sm:text-base font-black text-white leading-none tracking-tight">
                {deck.bpm.toFixed(2)}
              </span>
              <span className="text-[9px] text-slate-400 font-bold">BPM</span>
            </div>
            <div className="flex items-center gap-1 mt-0.5">
              <span
                className={`text-[8px] font-mono font-bold ${
                  deck.tempoPitch >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {deck.tempoPitch >= 0
                  ? `+${deck.tempoPitch.toFixed(1)}%`
                  : `${deck.tempoPitch.toFixed(1)}%`}
              </span>
              <span className="text-[8px] text-slate-500 font-bold">PITCH</span>
            </div>
          </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 2. DECK-SPECIFIC ANIMATED WAVEFORM STRIP                                 */}
      {/* ========================================================================= */}
      <div className="flex flex-col gap-1 bg-[#0b0e15] p-2 rounded-lg border border-slate-800/80">
        {/* Timing Header Above Waveform */}
        <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono">
          <div className="flex items-center gap-1">
            <span className="text-slate-500">POS:</span>
            <span className="text-white font-bold">{formatTime(currentTime)}</span>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1">
              <span className="text-slate-500">REM:</span>
              <span
                className={`font-bold ${
                  remainingTime < 30 && isActive ? 'text-rose-400 animate-pulse' : 'text-slate-300'
                }`}
              >
                {formatRemain(remainingTime)}
              </span>
            </div>
            <span className="text-slate-600 hidden sm:inline">|</span>
            <div className="hidden sm:flex items-center gap-1 text-slate-500">
              <span>LEN:</span>
              <span>{formatTime(duration)}</span>
            </div>
          </div>
        </div>

        {/* Interactive Waveform Canvas Container */}
        <div
          id={`deck-${deck.deckId.toLowerCase()}-waveform`}
          onClick={handleWaveformClick}
          className="relative h-14 sm:h-16 w-full bg-[#07090f] rounded-md overflow-hidden border border-slate-800/90 cursor-pointer group select-none shadow-inner"
          title="Click waveform to jump playhead position"
        >
          {/* Waveform Bars */}
          <div className="absolute inset-0 flex items-center justify-between px-1 gap-0.5">
            {waveformPeaks.map((peak, idx) => {
              const barProgress = idx / waveformPeaks.length;
              const isPlayed = barProgress <= playProgress;
              const heightPercent = Math.max(8, Math.round(peak * 95));

              return (
                <div
                  key={idx}
                  className="flex-1 flex items-center justify-center h-full pointer-events-none"
                >
                  <div
                    className="w-full rounded-full transition-all duration-75"
                    style={{
                      height: `${heightPercent}%`,
                      backgroundColor: isPlayed ? deckHex : deckHexDark,
                      opacity: isPlayed ? 1 : 0.5,
                      boxShadow: isPlayed && isActive ? '0 0 4px var(--deck-accent-glow)' : 'none',
                    }}
                  />
                </div>
              );
            })}
          </div>

          {/* Current Playhead Vertical Scanning Bar */}
          <div
            className="absolute top-0 bottom-0 w-0.5 bg-white z-20 pointer-events-none transition-all duration-75"
            style={{
              left: `${playProgress * 100}%`,
              boxShadow: `0 0 8px #ffffff, 0 0 16px ${deckHex}`,
            }}
          >
            {/* Playhead Top Pin */}
            <div
              className="absolute -top-1 -left-1 w-2.5 h-2.5 rounded-full border border-white"
              style={{ backgroundColor: deckHex }}
            />
          </div>

          {/* Cue Point Marker Flag */}
          {deck.cuePoint > 0 && (
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-amber-400 z-10 pointer-events-none"
              style={{ left: `${(deck.cuePoint / duration) * 100}%` }}
              title={`Cue Point: ${formatTime(deck.cuePoint)}`}
            >
              <div className="absolute top-0 -left-1.5 w-3 h-3 bg-amber-400 text-slate-950 text-[8px] font-black flex items-center justify-center rounded-xs shadow">
                C
              </div>
            </div>
          )}

          {/* Hot Cue Markers */}
          {deck.hotCues.map((cue, idx) => {
            if (!cue || cue.time <= 0) return null;
            const posPercent = (cue.time / duration) * 100;
            return (
              <div
                key={idx}
                className="absolute top-0 bottom-0 w-0.5 bg-cyan-400 z-10 pointer-events-none opacity-80"
                style={{ left: `${posPercent}%` }}
              >
                <div
                  className="absolute bottom-0 -left-1.5 w-3 h-3 text-[7px] font-black flex items-center justify-center rounded-xs shadow text-slate-950"
                  style={{ backgroundColor: cue.color || deckHex }}
                >
                  {idx + 1}
                </div>
              </div>
            );
          })}

          {/* Empty Deck Overlay Banner */}
          {!deck.track && (
            <div className="absolute inset-0 flex items-center justify-center bg-slate-950/80 text-slate-500 font-bold text-xs tracking-wider">
              NO AUDIO LOADED – DROP TRACK HERE
            </div>
          )}
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 3. CENTER CONSOLE: CIRCULAR JOG DIAL + PITCH FADER + PERFORMANCE PADS    */}
      {/* ========================================================================= */}
      <div className="flex flex-col md:flex-row items-center justify-between gap-3 bg-[#0c0f16] p-2.5 rounded-lg border border-slate-800/80">
        {/* 3A: Left Performance Panel: Hot Cues & Loops */}
        <div className="w-full md:w-44 flex flex-col gap-2 shrink-0">
          {/* Hot Cues 6-Pad Grid */}
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between text-[9px] font-bold text-slate-400">
              <span className="flex items-center gap-1">
                <Sparkles className="w-2.5 h-2.5 text-amber-400" />
                HOT CUES
              </span>
              <span className="text-[8px] text-slate-500">1-6 PADS</span>
            </div>

            <div className="grid grid-cols-3 gap-1">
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
                    className={`h-6 rounded flex items-center justify-center font-black text-[10px] transition-all border cursor-pointer ${
                      cue
                        ? deckCueActive
                        : 'bg-slate-900/90 text-slate-400 border-slate-800 hover:text-white hover:bg-slate-800'
                    }`}
                    title={cue ? `Jump to Cue ${idx + 1} (${formatTime(cue.time)})` : `Set Cue ${idx + 1}`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Loop Section */}
          <div className="flex flex-col gap-1 pt-1.5 border-t border-slate-800/80">
            <div className="flex items-center justify-between text-[9px] font-bold text-slate-400">
              <span className="flex items-center gap-1">
                <Repeat className="w-2.5 h-2.5 text-cyan-400" />
                BEAT LOOP
              </span>
              <button
                onClick={onToggleLoop}
                className={`px-1.5 py-0.2 rounded text-[8px] font-black border transition-colors cursor-pointer ${
                  deck.loopActive
                    ? 'bg-amber-400 text-slate-950 border-amber-300 animate-pulse'
                    : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                }`}
              >
                {deck.loopActive ? 'ACTIVE' : 'AUTO'}
              </button>
            </div>

            {/* Quick Beat Length Selector */}
            <div className="grid grid-cols-4 gap-0.5 text-[8px]">
              {[1, 2, 4, 8].map((beats) => (
                <button
                  key={beats}
                  onClick={() => onSetLoopLength(beats)}
                  className={`py-0.5 rounded font-mono border transition-all cursor-pointer ${
                    deck.loopActive && deck.loopLength === beats
                      ? deckCueActive
                      : 'bg-slate-900/90 text-slate-400 border-slate-800 hover:text-white'
                  }`}
                >
                  {beats}B
                </button>
              ))}
            </div>
          </div>

          {/* Stems Section (Deck-Isolated: VOCALS, DRUMS, BASS, MUSIC) */}
          <div className="flex flex-col gap-1 pt-1.5 border-t border-slate-800/80">
            <div className="flex items-center justify-between text-[9px] font-bold text-slate-400">
              <span className="flex items-center gap-1">
                <Layers className="w-2.5 h-2.5 text-cyan-400" />
                STEMS
              </span>
              <span className="text-[7px] text-slate-500 font-mono tracking-tight">AI DSP</span>
            </div>

            <div className="grid grid-cols-4 gap-1 text-[8px]">
              {/* VOCALS */}
              <div className="flex flex-col gap-0.5">
                <button
                  id={`deck-${deck.deckId.toLowerCase()}-stem-vocals`}
                  onClick={() => onStemMuteToggle?.('vocals')}
                  aria-pressed={!deck.stems.vocalsMute}
                  className={`w-full py-1 px-0.5 rounded flex flex-col items-center justify-center transition-all border cursor-pointer ${
                    deck.stems.vocalsMute
                      ? 'bg-rose-950/80 text-rose-300 border-rose-800/80 line-through'
                      : 'bg-slate-900 text-slate-200 border-slate-700/80 hover:border-slate-500'
                  }`}
                  style={{
                    boxShadow: !deck.stems.vocalsMute ? `0 0 6px ${deckHex}22` : undefined,
                  }}
                  title={deck.stems.vocalsMute ? `Unmute Vocals (Deck ${deck.deckId})` : `Mute Vocals (Deck ${deck.deckId})`}
                >
                  <span className="font-black text-[8px]">VOCAL</span>
                  <span className="text-[6px] tracking-tight text-slate-400">{deck.stems.vocalsMute ? 'MUTED' : 'ON'}</span>
                </button>
                <button
                  onClick={() => onStemSoloToggle?.('vocals')}
                  aria-pressed={deck.stems.vocalsSolo}
                  className={`w-full py-0.2 rounded text-[6px] font-black border transition-colors cursor-pointer ${
                    deck.stems.vocalsSolo
                      ? 'bg-amber-400 text-slate-950 border-amber-300'
                      : 'bg-slate-950 text-slate-500 border-slate-800 hover:text-slate-300'
                  }`}
                  title={`Solo Vocals (Deck ${deck.deckId})`}
                >
                  SOLO
                </button>
              </div>

              {/* DRUMS */}
              <div className="flex flex-col gap-0.5">
                <button
                  id={`deck-${deck.deckId.toLowerCase()}-stem-drums`}
                  onClick={() => onStemMuteToggle?.('drums')}
                  aria-pressed={!deck.stems.drumsMute}
                  className={`w-full py-1 px-0.5 rounded flex flex-col items-center justify-center transition-all border cursor-pointer ${
                    deck.stems.drumsMute
                      ? 'bg-rose-950/80 text-rose-300 border-rose-800/80 line-through'
                      : 'bg-slate-900 text-slate-200 border-slate-700/80 hover:border-slate-500'
                  }`}
                  style={{
                    boxShadow: !deck.stems.drumsMute ? `0 0 6px ${deckHex}22` : undefined,
                  }}
                  title={deck.stems.drumsMute ? `Unmute Drums (Deck ${deck.deckId})` : `Mute Drums (Deck ${deck.deckId})`}
                >
                  <span className="font-black text-[8px]">DRUMS</span>
                  <span className="text-[6px] tracking-tight text-slate-400">{deck.stems.drumsMute ? 'MUTED' : 'ON'}</span>
                </button>
                <button
                  onClick={() => onStemSoloToggle?.('drums')}
                  aria-pressed={deck.stems.drumsSolo}
                  className={`w-full py-0.2 rounded text-[6px] font-black border transition-colors cursor-pointer ${
                    deck.stems.drumsSolo
                      ? 'bg-amber-400 text-slate-950 border-amber-300'
                      : 'bg-slate-950 text-slate-500 border-slate-800 hover:text-slate-300'
                  }`}
                  title={`Solo Drums (Deck ${deck.deckId})`}
                >
                  SOLO
                </button>
              </div>

              {/* BASS */}
              <div className="flex flex-col gap-0.5">
                <button
                  id={`deck-${deck.deckId.toLowerCase()}-stem-bass`}
                  onClick={() => onStemMuteToggle?.('bass')}
                  aria-pressed={!deck.stems.bassMute}
                  className={`w-full py-1 px-0.5 rounded flex flex-col items-center justify-center transition-all border cursor-pointer ${
                    deck.stems.bassMute
                      ? 'bg-rose-950/80 text-rose-300 border-rose-800/80 line-through'
                      : 'bg-slate-900 text-slate-200 border-slate-700/80 hover:border-slate-500'
                  }`}
                  style={{
                    boxShadow: !deck.stems.bassMute ? `0 0 6px ${deckHex}22` : undefined,
                  }}
                  title={deck.stems.bassMute ? `Unmute Bass (Deck ${deck.deckId})` : `Mute Bass (Deck ${deck.deckId})`}
                >
                  <span className="font-black text-[8px]">BASS</span>
                  <span className="text-[6px] tracking-tight text-slate-400">{deck.stems.bassMute ? 'MUTED' : 'ON'}</span>
                </button>
                <button
                  onClick={() => onStemSoloToggle?.('bass')}
                  aria-pressed={deck.stems.bassSolo}
                  className={`w-full py-0.2 rounded text-[6px] font-black border transition-colors cursor-pointer ${
                    deck.stems.bassSolo
                      ? 'bg-amber-400 text-slate-950 border-amber-300'
                      : 'bg-slate-950 text-slate-500 border-slate-800 hover:text-slate-300'
                  }`}
                  title={`Solo Bass (Deck ${deck.deckId})`}
                >
                  SOLO
                </button>
              </div>

              {/* MUSIC (Track processing required) */}
              <div className="flex flex-col gap-0.5">
                <button
                  id={`deck-${deck.deckId.toLowerCase()}-stem-music`}
                  disabled
                  aria-disabled="true"
                  className="w-full py-1 px-0.5 rounded flex flex-col items-center justify-center border border-slate-800/60 bg-slate-950/40 text-slate-600 opacity-60 cursor-not-allowed"
                  title="Stem separation will be available after track processing."
                >
                  <span className="font-black text-[8px]">MUSIC</span>
                  <span className="text-[6px] tracking-tight text-slate-600">REQ PROC</span>
                </button>
                <div 
                  className="w-full py-0.2 rounded text-[6px] font-bold text-center text-slate-600 bg-slate-950/50 border border-slate-900"
                  title="Stem separation will be available after track processing."
                >
                  AI DSP
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 3B: Center Large Animated Circular BPM / Jog Wheel Display */}
        <div className="relative flex flex-col items-center justify-center select-none my-1">
          {/* Jog Wheel Outer Dial Container */}
          <div
            id={`jogwheel-deck-${deck.deckId.toLowerCase()}`}
            ref={wheelRef}
            onMouseDown={handlePlatterMouseDown}
            className={`w-32 h-32 sm:w-36 sm:h-36 rounded-full bg-gradient-to-tr from-[#11141d] via-[#080a10] to-[#1a2130] border-4 flex items-center justify-center cursor-grab active:cursor-grabbing relative shadow-2xl transition-all ${
              isActive
                ? 'shadow-[0_0_20px_var(--deck-accent-glow)]'
                : 'border-slate-800'
            }`}
            style={{
              borderColor: isActive ? deckHex : undefined,
            }}
            title="Drag platter to scratch, nudge, or align beat grid"
          >
            {/* Outer Radial Tick Ticks Ring (Rotates with Playback) */}
            <svg
              className="absolute inset-1 w-full h-full pointer-events-none"
              viewBox="0 0 140 140"
              style={{
                transform: `rotate(${rotationDeg}deg)`,
                transition: isScratching ? 'none' : 'transform 0.05s linear',
              }}
            >
              {/* Outer circular track */}
              <circle
                cx="70"
                cy="70"
                r="64"
                fill="none"
                stroke="rgba(255, 255, 255, 0.15)"
                strokeWidth="2"
                strokeDasharray="4 6"
              />

              {/* Glowing needle indicator beacon on outer ring */}
              <circle
                cx="70"
                cy="6"
                r="4"
                fill={deckHex}
                stroke="#ffffff"
                strokeWidth="1.5"
                filter="drop-shadow(0 0 4px #ffffff)"
              />
            </svg>

            {/* Inner Circular Hub: Digital Telemetry Center */}
            <div className="w-20 h-20 sm:w-22 sm:h-22 rounded-full bg-[#0a0d14] border border-slate-700/80 flex flex-col items-center justify-center relative shadow-inner pointer-events-none p-1 text-center">
              {/* Status Beacon */}
              <div className="flex items-center gap-1 mb-0.5">
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    isActive ? 'animate-ping' : 'bg-slate-600'
                  }`}
                  style={{ backgroundColor: isActive ? deckHex : undefined }}
                />
                <span
                  className="text-[8px] font-black uppercase tracking-wider"
                  style={{ color: isActive ? deckHex : '#64748b' }}
                >
                  {isActive ? 'PLAYING' : 'PAUSED'}
                </span>
              </div>

              {/* Big Digital BPM in Hub */}
              <span className="text-xs sm:text-sm font-black text-white leading-none tracking-tight">
                {deck.bpm.toFixed(1)}
              </span>

              {/* Current Elapsed Time in Hub */}
              <span className="text-[9px] font-mono text-slate-300 font-bold mt-1">
                {formatTime(currentTime)}
              </span>

              {/* Remaining Time in Hub */}
              <span className="text-[8px] font-mono text-slate-500">
                {formatRemain(remainingTime)}
              </span>
            </div>
          </div>
        </div>

        {/* 3C: Right Pitch & Tempo Console */}
        <div className="deck-tempo w-full md:w-48 lg:w-52 flex flex-col gap-1.5 bg-[#0b0e15] p-2.5 rounded-lg border border-slate-800/80 shrink-0">
          <div className="deck-tempo__header flex items-center justify-between w-full text-[9px] text-slate-400 font-bold uppercase tracking-wider">
            <span>TEMPO</span>
            <output
              aria-live="polite"
              className={`font-mono font-bold text-xs ${
                deck.tempoPitch > 0 ? 'text-emerald-400' : deck.tempoPitch < 0 ? 'text-rose-400' : 'text-slate-300'
              }`}
            >
              {deck.tempoPitch >= 0 ? `+${deck.tempoPitch.toFixed(1)}%` : `${deck.tempoPitch.toFixed(1)}%`}
            </output>
          </div>

          {/* Visible horizontal slider track and thumb with center 0% detent */}
          <div className="relative w-full flex items-center">
            <div
              className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-0.5 h-3 bg-slate-500/70 pointer-events-none z-0"
              title="Center 0% Detent"
            />
            <input
              id={`deck-${deck.deckId.toLowerCase()}-tempo-slider`}
              className="deck-tempo__slider relative z-10"
              type="range"
              min="-16"
              max="16"
              step="0.05"
              value={deck.tempoPitch}
              onChange={(e) => onPitchChange(parseFloat(e.target.value))}
              onDoubleClick={() => onPitchChange(0)}
              aria-label={`Deck ${deck.deckId} tempo`}
              title={`Tempo: ${deck.tempoPitch >= 0 ? `+${deck.tempoPitch.toFixed(2)}%` : `${deck.tempoPitch.toFixed(2)}%`} (Double-click to reset)`}
              style={{ accentColor: deckHex }}
            />
          </div>

          <div className="deck-tempo__scale flex items-center justify-between text-[7px] text-slate-500 font-mono px-0.5" aria-hidden="true">
            <span>-16%</span>
            <span className="text-slate-400 font-bold">0%</span>
            <span>+16%</span>
          </div>

          <div className="deck-tempo__actions flex items-center gap-1 w-full mt-0.5">
            <button
              type="button"
              id={`deck-${deck.deckId.toLowerCase()}-tempo-decrease`}
              onClick={() => onPitchNudge(-0.2)}
              className="flex-1 py-1 bg-slate-900 hover:bg-slate-800 active:bg-slate-700 rounded text-[10px] font-black text-slate-300 border border-slate-800 cursor-pointer transition-colors"
              title="Nudge Tempo Down (-0.2%)"
              aria-label={`Deck ${deck.deckId} decrease tempo`}
            >
              −
            </button>
            <button
              type="button"
              id={`deck-${deck.deckId.toLowerCase()}-keylock-btn`}
              onClick={onKeyLockToggle}
              aria-pressed={deck.keyLock}
              className={`px-2 py-1 rounded text-[8px] font-black border transition-colors cursor-pointer flex items-center justify-center gap-0.5 ${
                deck.keyLock
                  ? 'bg-amber-400 text-slate-950 border-amber-300 shadow-[0_0_8px_rgba(251,191,36,0.5)]'
                  : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white hover:border-slate-700'
              }`}
              title="Toggle Key Lock (Master Tempo Pitch Lock)"
            >
              <Lock className="w-2.5 h-2.5 inline mr-0.5" />
              <span>KEY LOCK</span>
            </button>
            <button
              type="button"
              id={`deck-${deck.deckId.toLowerCase()}-tempo-increase`}
              onClick={() => onPitchNudge(0.2)}
              className="flex-1 py-1 bg-slate-900 hover:bg-slate-800 active:bg-slate-700 rounded text-[10px] font-black text-slate-300 border border-slate-800 cursor-pointer transition-colors"
              title="Nudge Tempo Up (+0.2%)"
              aria-label={`Deck ${deck.deckId} increase tempo`}
            >
              +
            </button>
          </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 4. MASTER BOTTOM TRANSPORT CONTROLS: CUE, PLAY/PAUSE, SYNC               */}
      {/* ========================================================================= */}
      <div className="flex items-center gap-2 pt-1 border-t border-slate-800/90">
        {/* CUE Button */}
        <button
          id={`deck-${deck.deckId.toLowerCase()}-cue-btn`}
          onClick={onCue}
          className="flex-1 py-2 bg-[#121622] hover:bg-[#181d2e] active:bg-slate-700 text-slate-100 border border-slate-700 rounded-lg font-black tracking-wider text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-md transition-all cursor-pointer"
          title="Return to Cue Point or Set Temporary Cue"
        >
          <RotateCcw className="w-4 h-4 text-cyan-400" />
          <span>CUE</span>
        </button>

        {/* Big Illuminated PLAY / PAUSE Button */}
        <button
          id={`deck-${deck.deckId.toLowerCase()}-play-btn`}
          onClick={onPlayPause}
          className={`flex-[1.5] py-2 rounded-lg font-black tracking-wider text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-xl transition-all cursor-pointer ${
            isActive
              ? deckPlayActive
              : 'bg-[#182030] text-slate-100 hover:bg-[#202b40] border border-slate-600'
          }`}
          title={isActive ? 'Pause Deck Playback' : 'Start Deck Playback'}
        >
          {isActive ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current" />}
          <span>{isActive ? 'PAUSE' : 'PLAY'}</span>
        </button>

        {/* SYNC Button */}
        <button
          id={`deck-${deck.deckId.toLowerCase()}-sync-btn`}
          onClick={onSync}
          className={`flex-1 py-2 rounded-lg font-black tracking-wider text-xs sm:text-sm border transition-all cursor-pointer flex items-center justify-center gap-1 ${
            deck.syncActive
              ? deckSyncActive
              : 'bg-slate-900 text-slate-300 border-slate-700 hover:text-white'
          }`}
          title="Beat Sync to Master Deck"
        >
          <Zap className={`w-3.5 h-3.5 ${deck.syncActive ? 'fill-current' : ''}`} />
          <span>SYNC</span>
        </button>
      </div>
    </div>
  );
};
