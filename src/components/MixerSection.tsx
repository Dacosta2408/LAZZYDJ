import React, { useState, useEffect, useRef } from 'react';
import { AutoMixConfig, DeckState } from '../types';
import { VerticalDualWaveform } from './VerticalDualWaveform';
import { audioEngine } from '../audio/audioEngine';
import { 
  Headphones, 
  Sparkles, 
  Volume2, 
  Zap,
  RotateCcw
} from 'lucide-react';

export interface MixerSectionProps {
  deckA: DeckState;
  deckB: DeckState;
  deckC?: DeckState;
  deckD?: DeckState;
  isFourDeck?: boolean;
  crossfader: number;
  onCrossfaderChange: (val: number) => void;
  automix: AutoMixConfig;
  onUpdateAutomix?: (partial: Partial<AutoMixConfig>) => void;
  onTriggerAutomixTransition?: () => void;
  onCancelAutomixTransition?: () => void;
  onEqChange: (deckId: 'A' | 'B' | 'C' | 'D', band: 'high' | 'mid' | 'low', val: number) => void;
  onFilterChange: (deckId: 'A' | 'B' | 'C' | 'D', val: number) => void;
  onGainChange: (deckId: 'A' | 'B' | 'C' | 'D', val: number) => void;
  onVolumeChange: (deckId: 'A' | 'B' | 'C' | 'D', val: number) => void;
  onSeekDeckA: (time: number) => void;
  onSeekDeckB: (time: number) => void;
  onSeekDeckC?: (time: number) => void;
  onSeekDeckD?: (time: number) => void;
  onStemMuteToggle?: (deckId: 'A' | 'B' | 'C' | 'D', stem: 'drums' | 'bass' | 'vocals') => void;
  onStemSoloToggle?: (deckId: 'A' | 'B' | 'C' | 'D', stem: 'drums' | 'bass' | 'vocals') => void;
  onCloneDeck?: (from: 'A' | 'B' | 'C' | 'D', to: 'A' | 'B' | 'C' | 'D') => void;
  crossfaderAssign?: {
    A: 'A' | 'B' | 'THRU';
    B: 'A' | 'B' | 'THRU';
    C: 'A' | 'B' | 'THRU';
    D: 'A' | 'B' | 'THRU';
  };
  onCrossfaderAssignChange?: (deckId: 'A' | 'B' | 'C' | 'D', assign: 'A' | 'B' | 'THRU') => void;
  masterVolume?: number;
  onMasterVolumeChange?: (val: number) => void;
  masterVu?: { left: number; right: number; isClipping: boolean };
}

const TOTAL_METER_SEGMENTS = 12;

export const MixerSection: React.FC<MixerSectionProps> = ({
  deckA,
  deckB,
  deckC,
  deckD,
  isFourDeck = false,
  crossfader,
  onCrossfaderChange,
  automix,
  onEqChange,
  onFilterChange,
  onGainChange,
  onVolumeChange,
  onSeekDeckA,
  onSeekDeckB,
  onCloneDeck,
  crossfaderAssign = { A: 'A', B: 'B', C: 'A', D: 'B' },
  onCrossfaderAssignChange,
  masterVolume = 0.85,
  onMasterVolumeChange,
  masterVu = { left: 0, right: 0, isClipping: false },
}) => {
  // PFL / Headphone Cue monitoring states
  const [pflState, setPflState] = useState<{ A: boolean; B: boolean; C: boolean; D: boolean }>({
    A: false,
    B: false,
    C: false,
    D: false,
  });

  // Active FX preset state for visual feedback
  const [activeFx, setActiveFx] = useState<string | null>(null);

  // Master Metering Peak-Hold & Clip Latch State
  const [peakLeft, setPeakLeft] = useState(0);
  const [peakRight, setPeakRight] = useState(0);
  const [isClipLatched, setIsClipLatched] = useState(false);
  const clipTimerRef = useRef<number | null>(null);
  const lastPeakUpdateL = useRef<number>(Date.now());
  const lastPeakUpdateR = useRef<number>(Date.now());

  const levelLeft = masterVu.left ?? 0;
  const levelRight = masterVu.right ?? 0;
  const isClipping = masterVu.isClipping ?? false;

  // Latch CLIP indicator LED for 800ms
  useEffect(() => {
    if (isClipping || levelLeft >= 0.96 || levelRight >= 0.96) {
      setIsClipLatched(true);
      if (clipTimerRef.current) {
        window.clearTimeout(clipTimerRef.current);
      }
      clipTimerRef.current = window.setTimeout(() => {
        setIsClipLatched(false);
      }, 800);
    }
  }, [isClipping, levelLeft, levelRight]);

  useEffect(() => {
    return () => {
      if (clipTimerRef.current) {
        window.clearTimeout(clipTimerRef.current);
      }
    };
  }, []);

  // Peak hold with decay
  useEffect(() => {
    const now = Date.now();
    if (levelLeft >= peakLeft) {
      setPeakLeft(levelLeft);
      lastPeakUpdateL.current = now;
    } else if (now - lastPeakUpdateL.current > 700) {
      setPeakLeft((prev) => Math.max(levelLeft, prev - 0.05));
    }

    if (levelRight >= peakRight) {
      setPeakRight(levelRight);
      lastPeakUpdateR.current = now;
    } else if (now - lastPeakUpdateR.current > 700) {
      setPeakRight((prev) => Math.max(levelRight, prev - 0.05));
    }
  }, [levelLeft, levelRight, peakLeft, peakRight]);

  const togglePfl = (deckId: 'A' | 'B' | 'C' | 'D') => {
    setPflState((prev) => ({ ...prev, [deckId]: !prev[deckId] }));
  };

  const getDeckColor = (deckId: 'A' | 'B' | 'C' | 'D') => {
    switch (deckId) {
      case 'A':
        return { 
          text: 'text-cyan-400', 
          accent: 'accent-cyan-400', 
          hex: '#00d2ff', 
          border: 'border-cyan-500/40', 
          bgSubtle: 'bg-cyan-950/20' 
        };
      case 'B':
        return { 
          text: 'text-orange-400', 
          accent: 'accent-orange-500', 
          hex: '#f97316', 
          border: 'border-orange-500/40', 
          bgSubtle: 'bg-orange-950/20' 
        };
      case 'C':
        return { 
          text: 'text-emerald-400', 
          accent: 'accent-emerald-400', 
          hex: '#10b981', 
          border: 'border-emerald-500/40', 
          bgSubtle: 'bg-emerald-950/20' 
        };
      case 'D':
        return { 
          text: 'text-purple-400', 
          accent: 'accent-purple-400', 
          hex: '#a855f7', 
          border: 'border-purple-500/40', 
          bgSubtle: 'bg-purple-950/20' 
        };
    }
  };

  // Trigger Real Quick Transition FX
  const handleTriggerFx = (preset: 'echoOut' | 'reverbTail' | 'buildUp') => {
    setActiveFx(preset);
    audioEngine.applyTransitionPreset(preset, isFourDeck ? 'master' : 'A', 3.0);
    window.setTimeout(() => {
      setActiveFx((current) => (current === preset ? null : current));
    }, 3000);
  };

  const handleResetFx = () => {
    setActiveFx(null);
    audioEngine.resetEffects();
  };

  // Reusable channel strip renderer
  const renderChannelStrip = (deck: DeckState | undefined, channelNumber: number, deckId: 'A' | 'B' | 'C' | 'D') => {
    if (!deck) return null;
    const colors = getDeckColor(deckId);
    const pfl = pflState[deckId];
    const assign = crossfaderAssign[deckId] || (deckId === 'A' || deckId === 'C' ? 'A' : 'B');

    return (
      <div 
        key={deckId} 
        id={`mixer-channel-${deckId.toLowerCase()}`}
        className={`flex-1 flex flex-col items-center gap-1.5 bg-[#0b0e15] p-2 rounded-lg border ${colors.border} min-w-[70px] shadow-md`}
      >
        {/* Channel & Deck ID Badge + Active Playback Dot */}
        <div className="flex items-center justify-between w-full pb-1 border-b border-slate-800/80">
          <div className="flex items-center gap-1">
            <span className={`text-[10px] font-black ${colors.text} tracking-wider`}>
              CH {channelNumber}
            </span>
            <span className="text-[8px] font-bold px-1 rounded bg-slate-900 text-slate-300 border border-slate-800">
              {deckId}
            </span>
          </div>
          <div 
            className={`w-2 h-2 rounded-full transition-all ${
              deck.isPlaying ? 'animate-pulse' : 'opacity-30'
            }`}
            style={{ backgroundColor: colors.hex }}
            title={deck.isPlaying ? `Deck ${deckId} Active / Playing` : `Deck ${deckId} Stopped`}
            aria-label={`Deck ${deckId} is ${deck.isPlaying ? 'Playing' : 'Stopped'}`}
          />
        </div>

        {/* GAIN Trim */}
        <div className="flex flex-col items-center w-full">
          <div className="w-full flex items-center justify-between text-[8px] text-slate-400">
            <span>GAIN</span>
            <span className="font-mono text-slate-300">{Math.round(deck.gain * 100)}%</span>
          </div>
          <input
            id={`mixer-gain-${deckId.toLowerCase()}`}
            type="range"
            min="0"
            max="2"
            step="0.05"
            value={deck.gain}
            onChange={(e) => onGainChange(deckId, parseFloat(e.target.value))}
            className={`w-full h-1.5 bg-slate-800 rounded appearance-none cursor-pointer ${colors.accent} focus-visible:ring-1 focus-visible:ring-cyan-400`}
            aria-label={`Channel ${channelNumber} Deck ${deckId} Gain`}
            title={`Channel ${channelNumber} Gain: ${Math.round(deck.gain * 100)}%`}
          />
        </div>

        {/* 3-Band Equalizer (HIGH, MID, LOW) with Tactical Kill Buttons */}
        <div className="flex flex-col items-center gap-1 w-full pt-1 border-t border-slate-800/80">
          {/* HIGH BAND */}
          <div className="w-full flex items-center justify-between text-[8px]">
            <div className="flex items-center gap-1">
              <span className="text-slate-400 font-bold">HI</span>
              <button
                onClick={() => onEqChange(deckId, 'high', deck.eqHigh <= -24 ? 0 : -26)}
                className={`px-1 py-0.2 rounded text-[7px] font-black border transition-colors cursor-pointer ${
                  deck.eqHigh <= -24
                    ? 'bg-rose-950 text-rose-300 border-rose-600'
                    : 'bg-slate-900 text-slate-500 border-slate-800 hover:text-slate-300'
                }`}
                title={`High Kill (-26dB) Deck ${deckId}`}
                aria-pressed={deck.eqHigh <= -24}
              >
                KILL
              </button>
            </div>
            <span className={`font-mono ${colors.text}`}>
              {deck.eqHigh > 0 ? `+${deck.eqHigh.toFixed(1)}` : deck.eqHigh.toFixed(1)}
            </span>
          </div>
          <input
            id={`mixer-eq-high-${deckId.toLowerCase()}`}
            type="range"
            min="-26"
            max="6"
            step="0.5"
            value={deck.eqHigh}
            onChange={(e) => onEqChange(deckId, 'high', parseFloat(e.target.value))}
            className={`w-full h-1.5 bg-slate-800 rounded appearance-none cursor-pointer ${colors.accent} focus-visible:ring-1 focus-visible:ring-cyan-400`}
            aria-label={`Channel ${channelNumber} Deck ${deckId} High EQ`}
            title={`High: ${deck.eqHigh > 0 ? `+${deck.eqHigh}` : deck.eqHigh} dB`}
          />

          {/* MID BAND */}
          <div className="w-full flex items-center justify-between text-[8px]">
            <div className="flex items-center gap-1">
              <span className="text-slate-400 font-bold">MID</span>
              <button
                onClick={() => onEqChange(deckId, 'mid', deck.eqMid <= -24 ? 0 : -26)}
                className={`px-1 py-0.2 rounded text-[7px] font-black border transition-colors cursor-pointer ${
                  deck.eqMid <= -24
                    ? 'bg-rose-950 text-rose-300 border-rose-600'
                    : 'bg-slate-900 text-slate-500 border-slate-800 hover:text-slate-300'
                }`}
                title={`Mid Kill (-26dB) Deck ${deckId}`}
                aria-pressed={deck.eqMid <= -24}
              >
                KILL
              </button>
            </div>
            <span className={`font-mono ${colors.text}`}>
              {deck.eqMid > 0 ? `+${deck.eqMid.toFixed(1)}` : deck.eqMid.toFixed(1)}
            </span>
          </div>
          <input
            id={`mixer-eq-mid-${deckId.toLowerCase()}`}
            type="range"
            min="-26"
            max="6"
            step="0.5"
            value={deck.eqMid}
            onChange={(e) => onEqChange(deckId, 'mid', parseFloat(e.target.value))}
            className={`w-full h-1.5 bg-slate-800 rounded appearance-none cursor-pointer ${colors.accent} focus-visible:ring-1 focus-visible:ring-cyan-400`}
            aria-label={`Channel ${channelNumber} Deck ${deckId} Mid EQ`}
            title={`Mid: ${deck.eqMid > 0 ? `+${deck.eqMid}` : deck.eqMid} dB`}
          />

          {/* LOW BAND */}
          <div className="w-full flex items-center justify-between text-[8px]">
            <div className="flex items-center gap-1">
              <span className="text-slate-400 font-bold">LOW</span>
              <button
                onClick={() => onEqChange(deckId, 'low', deck.eqLow <= -24 ? 0 : -26)}
                className={`px-1 py-0.2 rounded text-[7px] font-black border transition-colors cursor-pointer ${
                  deck.eqLow <= -24
                    ? 'bg-rose-950 text-rose-300 border-rose-600'
                    : 'bg-slate-900 text-slate-500 border-slate-800 hover:text-slate-300'
                }`}
                title={`Low Kill (-26dB) Deck ${deckId}`}
                aria-pressed={deck.eqLow <= -24}
              >
                KILL
              </button>
            </div>
            <span className={`font-mono ${colors.text}`}>
              {deck.eqLow > 0 ? `+${deck.eqLow.toFixed(1)}` : deck.eqLow.toFixed(1)}
            </span>
          </div>
          <input
            id={`mixer-eq-low-${deckId.toLowerCase()}`}
            type="range"
            min="-26"
            max="6"
            step="0.5"
            value={deck.eqLow}
            onChange={(e) => onEqChange(deckId, 'low', parseFloat(e.target.value))}
            className={`w-full h-1.5 bg-slate-800 rounded appearance-none cursor-pointer ${colors.accent} focus-visible:ring-1 focus-visible:ring-cyan-400`}
            aria-label={`Channel ${channelNumber} Deck ${deckId} Low EQ`}
            title={`Low: ${deck.eqLow > 0 ? `+${deck.eqLow}` : deck.eqLow} dB`}
          />
        </div>

        {/* DUAL SWEEP FILTER (-100 LowPass to +100 HighPass) */}
        <div className="flex flex-col items-center w-full pt-1 border-t border-slate-800/80">
          <div className="w-full flex items-center justify-between text-[8px]">
            <span className="text-slate-400 font-bold">FILTER</span>
            <span 
              className={`font-mono text-[7px] font-bold ${
                deck.filter < 0 ? 'text-sky-400' : deck.filter > 0 ? 'text-amber-400' : 'text-slate-500'
              }`}
            >
              {deck.filter < 0 ? `LPF ${Math.abs(deck.filter)}` : deck.filter > 0 ? `HPF ${deck.filter}` : 'FLAT'}
            </span>
          </div>
          <input
            id={`mixer-filter-${deckId.toLowerCase()}`}
            type="range"
            min="-100"
            max="100"
            step="1"
            value={deck.filter}
            onChange={(e) => onFilterChange(deckId, parseFloat(e.target.value))}
            onDoubleClick={() => onFilterChange(deckId, 0)}
            className={`w-full h-1.5 bg-slate-800 rounded appearance-none cursor-pointer ${colors.accent} focus-visible:ring-1 focus-visible:ring-cyan-400`}
            aria-label={`Channel ${channelNumber} Deck ${deckId} Filter`}
            title={`Filter: ${deck.filter} (Double-click to reset flat)`}
          />
        </div>

        {/* Headphone Cue (PFL Audition) */}
        <button
          id={`mixer-pfl-${deckId.toLowerCase()}`}
          onClick={() => togglePfl(deckId)}
          aria-pressed={pfl}
          className={`w-full py-1 rounded text-[8px] font-bold border transition-colors flex items-center justify-center gap-1 cursor-pointer ${
            pfl 
              ? 'bg-amber-400 text-slate-950 border-amber-300 font-black shadow-[0_0_8px_rgba(251,191,36,0.5)]' 
              : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
          }`}
          title={`Headphone Cue Channel ${channelNumber} (${deckId})`}
        >
          <Headphones className="w-3 h-3" />
          <span>CUE</span>
        </button>

        {/* Channel Level Fader & Segmented VU Meter */}
        <div className="mixer-channel__level w-full flex flex-col items-center gap-1 pt-1.5 border-t border-slate-800/80">
          <div className="w-full flex items-center justify-between text-[8px] text-slate-400 font-bold px-0.5">
            <label htmlFor={`mixer-volume-${deckId.toLowerCase()}`}>LEVEL</label>
            <output
              htmlFor={`mixer-volume-${deckId.toLowerCase()}`}
              className={`font-mono text-[8px] font-bold ${colors.text}`}
            >
              {Math.round(deck.volume * 100)}%
            </output>
          </div>

          <div className="flex items-center justify-center gap-1.5 w-full my-0.5">
            {/* LED VU Meter */}
            <div 
              className="flex flex-col gap-0.5 h-32 w-1.5 justify-end bg-slate-950 p-0.5 rounded border border-slate-800/60 shrink-0"
              role="meter"
              aria-label={`Channel ${channelNumber} Level`}
              aria-valuenow={Math.round(deck.volume * 100)}
            >
              {[...Array(10)].map((_, i) => (
                <div
                  key={i}
                  className={`w-full h-2 rounded-xs transition-opacity ${
                    i > 7 ? 'bg-red-500' : i > 5 ? 'bg-amber-400' : colors.text.replace('text-', 'bg-')
                  } ${deck.isPlaying && deck.volume > (9 - i) * 0.1 ? 'opacity-100 shadow-[0_0_4px_currentColor]' : 'opacity-20'}`}
                />
              ))}
            </div>

            {/* Fader Scale Ticks */}
            <div className="flex flex-col justify-between h-28 text-[6px] text-slate-500 font-mono select-none pointer-events-none py-0.5 shrink-0" aria-hidden="true">
              <span>10</span>
              <span>7</span>
              <span>5</span>
              <span>3</span>
              <span>0</span>
            </div>

            {/* Vertical Channel Volume Fader Wrapper */}
            <div className="mixer-channel__fader-wrap shrink-0">
              {/* Background Physical Track Slot with Center Groove and Level Fill */}
              <div className="mixer-channel__fader-track" aria-hidden="true">
                <div 
                  className="mixer-channel__fader-fill"
                  style={{ 
                    height: `${Math.round(deck.volume * 100)}%`,
                    backgroundColor: colors.hex,
                    boxShadow: `0 0 6px ${colors.hex}88`
                  }}
                />
              </div>

              {/* Vertical Channel Volume Range Input */}
              <input
                id={`mixer-volume-${deckId.toLowerCase()}`}
                className="mixer-channel__fader"
                type="range"
                min="0"
                max="1"
                step="0.01"
                value={deck.volume}
                onChange={(e) => onVolumeChange(deckId, parseFloat(e.target.value))}
                aria-label={`Channel ${channelNumber} Deck ${deckId} channel volume`}
                title={`Channel ${channelNumber} Volume: ${Math.round(deck.volume * 100)}%`}
                style={{
                  ['--channel-accent' as any]: colors.hex
                }}
              />
            </div>
          </div>
        </div>

        {/* Crossfader Assign Selector (A / THRU / B) */}
        {isFourDeck && onCrossfaderAssignChange && (
          <div className="flex items-center gap-0.5 pt-1 border-t border-slate-800/80 text-[7px] font-bold w-full justify-center">
            {(['A', 'THRU', 'B'] as const).map((opt) => (
              <button
                key={opt}
                onClick={() => onCrossfaderAssignChange(deckId, opt)}
                aria-pressed={assign === opt}
                className={`flex-1 py-0.5 rounded transition-colors cursor-pointer text-center ${
                  assign === opt
                    ? 'bg-cyan-500 text-slate-950 font-black'
                    : 'bg-slate-900 text-slate-400 hover:text-slate-200'
                }`}
                title={`Assign Channel ${channelNumber} to Crossfader ${opt}`}
              >
                {opt}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  };

  // Master Meter Segment Renderer
  const renderMasterSegment = (index: number, activeCount: number, peakIndex: number) => {
    const isLit = index < activeCount;
    const isPeak = index === peakIndex;
    const isRed = index >= 10;
    const isYellow = index >= 7 && index < 10;

    let segmentColor = 'bg-slate-800 opacity-30';
    if (isLit || isPeak) {
      if (isRed) segmentColor = 'bg-rose-500 shadow-[0_0_4px_#f43f5e]';
      else if (isYellow) segmentColor = 'bg-amber-400 shadow-[0_0_4px_#fbbf24]';
      else segmentColor = 'bg-emerald-400 shadow-[0_0_4px_#34d399]';
    }

    return (
      <div
        key={index}
        className={`w-full h-1.5 rounded-xs transition-opacity duration-75 ${segmentColor}`}
      />
    );
  };

  const activeCountL = Math.round(levelLeft * TOTAL_METER_SEGMENTS);
  const activeCountR = Math.round(levelRight * TOTAL_METER_SEGMENTS);
  const peakIndexL = Math.min(TOTAL_METER_SEGMENTS - 1, Math.floor(peakLeft * TOTAL_METER_SEGMENTS));
  const peakIndexR = Math.min(TOTAL_METER_SEGMENTS - 1, Math.floor(peakRight * TOTAL_METER_SEGMENTS));

  return (
    <div 
      id="central-mixer-hub"
      className={`w-full ${isFourDeck ? 'xl:w-auto xl:max-w-3xl' : 'xl:w-80'} bg-[#10131b] border border-slate-800 rounded-lg p-2.5 flex flex-col gap-2 shadow-2xl shrink-0 font-mono select-none`}
    >
      {/* 1. Header: Single Clear Heading "MIXER & MASTER" */}
      <div className="flex items-center justify-between pb-1.5 border-b border-slate-800">
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] font-black tracking-wider text-slate-200">
            MIXER & MASTER
          </span>
          <span className="text-[8px] font-bold px-1.5 py-0.2 rounded bg-slate-900 text-cyan-400 border border-slate-800">
            {isFourDeck ? '4 DECK' : '2 DECK'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 text-[8px] text-slate-500">
          <Volume2 className="w-3 h-3 text-cyan-400" />
          <span>PRO DJ CONSOLE</span>
        </div>
      </div>

      {/* 2. Channel Strips + Center Performance Area */}
      <div className="flex items-stretch justify-between gap-1.5">
        {isFourDeck ? (
          <>
            {/* Channel 3 (Deck C, Emerald) */}
            {renderChannelStrip(deckC, 3, 'C')}

            {/* Channel 1 (Deck A, Cyan) */}
            {renderChannelStrip(deckA, 1, 'A')}

            {/* Center Performance Hub: Clone + Waveforms + Quick FX + Minimal Automix Status */}
            <div className="flex flex-col items-center justify-between gap-1.5 py-0.5 px-1 min-w-[120px]">
              {/* Clone Deck Shortcut */}
              <button
                onClick={() => onCloneDeck?.('A', 'B')}
                className="w-full px-1.5 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[8px] text-slate-400 hover:text-slate-200 font-bold tracking-tight text-center cursor-pointer transition-colors"
                title="Clone Track & Position from Deck A to Deck B"
              >
                ⟵ CLONE ⟶
              </button>

              {/* Vertical Dual Waveforms */}
              <VerticalDualWaveform
                deckA={deckA}
                deckB={deckB}
                onSeekDeckA={onSeekDeckA}
                onSeekDeckB={onSeekDeckB}
                height={170}
              />

              {/* Compact Quick Transition FX Panel (Real Web Audio presets) */}
              <div className="w-full flex flex-col gap-1 p-1 bg-[#090c12] border border-slate-800/80 rounded">
                <div className="flex items-center justify-between text-[7px] font-bold text-slate-400">
                  <span className="flex items-center gap-0.5 text-cyan-400">
                    <Sparkles className="w-2.5 h-2.5" />
                    QUICK FX
                  </span>
                  {activeFx && (
                    <span className="text-amber-400 font-black animate-pulse uppercase">
                      {activeFx}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-4 gap-0.5 text-[7px] font-bold">
                  <button
                    onClick={() => handleTriggerFx('echoOut')}
                    className={`py-0.5 rounded border transition-all cursor-pointer ${
                      activeFx === 'echoOut'
                        ? 'bg-cyan-500 text-slate-950 border-cyan-400 font-black'
                        : 'bg-slate-900 text-slate-300 border-slate-800 hover:text-white'
                    }`}
                    title="Trigger Echo Out Transition Effect (3s)"
                  >
                    ECHO
                  </button>
                  <button
                    onClick={() => handleTriggerFx('reverbTail')}
                    className={`py-0.5 rounded border transition-all cursor-pointer ${
                      activeFx === 'reverbTail'
                        ? 'bg-cyan-500 text-slate-950 border-cyan-400 font-black'
                        : 'bg-slate-900 text-slate-300 border-slate-800 hover:text-white'
                    }`}
                    title="Trigger Reverb Tail Transition Effect (3s)"
                  >
                    VERB
                  </button>
                  <button
                    onClick={() => handleTriggerFx('buildUp')}
                    className={`py-0.5 rounded border transition-all cursor-pointer ${
                      activeFx === 'buildUp'
                        ? 'bg-cyan-500 text-slate-950 border-cyan-400 font-black'
                        : 'bg-slate-900 text-slate-300 border-slate-800 hover:text-white'
                    }`}
                    title="Trigger Build Up Sweep Effect (3s)"
                  >
                    BUILD
                  </button>
                  <button
                    onClick={handleResetFx}
                    className="py-0.5 rounded bg-slate-950 text-slate-500 hover:text-rose-400 border border-slate-900 hover:border-slate-800 cursor-pointer"
                    title="Reset All Audio Effects Immediately"
                  >
                    RESET
                  </button>
                </div>
              </div>

              {/* Minimal Automix Transition Status (Read-Only Feedback) */}
              {automix.activeTransition && (
                <div 
                  id="mixer-automix-status-badge"
                  className="w-full px-1.5 py-1 bg-purple-950/70 border border-purple-500/50 rounded flex flex-col gap-0.5 text-[8px] animate-pulse"
                  aria-live="polite"
                >
                  <div className="flex items-center justify-between text-purple-300 font-bold">
                    <span>AUTOMIX ACTIVE</span>
                    <span className="uppercase text-[7px] px-1 bg-purple-900/60 rounded">
                      {automix.transitionStyle.replace('_', ' ')}
                    </span>
                  </div>
                  <div className="w-full bg-slate-900 h-1.5 rounded-full overflow-hidden border border-purple-900/40">
                    <div 
                      className="bg-gradient-to-r from-purple-500 to-cyan-400 h-full transition-all duration-100"
                      style={{ width: `${Math.round(automix.transitionProgress * 100)}%` }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Channel 2 (Deck B, Orange) */}
            {renderChannelStrip(deckB, 2, 'B')}

            {/* Channel 4 (Deck D, Purple) */}
            {renderChannelStrip(deckD, 4, 'D')}
          </>
        ) : (
          <>
            {/* Standard 2-Channel Layout: CH 1 (Deck A) */}
            {renderChannelStrip(deckA, 1, 'A')}

            {/* Center Performance Hub: Waveforms + Quick FX + Minimal Automix Status */}
            <div className="flex flex-col items-center justify-between gap-1.5 py-0.5 px-1 min-w-[120px]">
              {/* Clone Deck Button */}
              <button
                onClick={() => onCloneDeck?.('A', 'B')}
                className="w-full px-1.5 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[8px] text-slate-400 hover:text-slate-200 font-bold tracking-tight text-center cursor-pointer transition-colors"
                title="Clone Track & Position from Deck A to Deck B"
              >
                ⟵ CLONE ⟶
              </button>

              {/* Vertical Dual Waveforms */}
              <VerticalDualWaveform
                deckA={deckA}
                deckB={deckB}
                onSeekDeckA={onSeekDeckA}
                onSeekDeckB={onSeekDeckB}
                height={170}
              />

              {/* Compact Quick Transition FX Panel (Real Web Audio presets) */}
              <div className="w-full flex flex-col gap-1 p-1 bg-[#090c12] border border-slate-800/80 rounded">
                <div className="flex items-center justify-between text-[7px] font-bold text-slate-400">
                  <span className="flex items-center gap-0.5 text-cyan-400">
                    <Sparkles className="w-2.5 h-2.5" />
                    QUICK FX
                  </span>
                  {activeFx && (
                    <span className="text-amber-400 font-black animate-pulse uppercase">
                      {activeFx}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-4 gap-0.5 text-[7px] font-bold">
                  <button
                    onClick={() => handleTriggerFx('echoOut')}
                    className={`py-0.5 rounded border transition-all cursor-pointer ${
                      activeFx === 'echoOut'
                        ? 'bg-cyan-500 text-slate-950 border-cyan-400 font-black'
                        : 'bg-slate-900 text-slate-300 border-slate-800 hover:text-white'
                    }`}
                    title="Trigger Echo Out Transition Effect (3s)"
                  >
                    ECHO
                  </button>
                  <button
                    onClick={() => handleTriggerFx('reverbTail')}
                    className={`py-0.5 rounded border transition-all cursor-pointer ${
                      activeFx === 'reverbTail'
                        ? 'bg-cyan-500 text-slate-950 border-cyan-400 font-black'
                        : 'bg-slate-900 text-slate-300 border-slate-800 hover:text-white'
                    }`}
                    title="Trigger Reverb Tail Transition Effect (3s)"
                  >
                    VERB
                  </button>
                  <button
                    onClick={() => handleTriggerFx('buildUp')}
                    className={`py-0.5 rounded border transition-all cursor-pointer ${
                      activeFx === 'buildUp'
                        ? 'bg-cyan-500 text-slate-950 border-cyan-400 font-black'
                        : 'bg-slate-900 text-slate-300 border-slate-800 hover:text-white'
                    }`}
                    title="Trigger Build Up Sweep Effect (3s)"
                  >
                    BUILD
                  </button>
                  <button
                    onClick={handleResetFx}
                    className="py-0.5 rounded bg-slate-950 text-slate-500 hover:text-rose-400 border border-slate-900 hover:border-slate-800 cursor-pointer"
                    title="Reset All Audio Effects Immediately"
                  >
                    RESET
                  </button>
                </div>
              </div>

              {/* Minimal Automix Transition Status (Read-Only Feedback) */}
              {automix.activeTransition && (
                <div 
                  id="mixer-automix-status-badge"
                  className="w-full px-1.5 py-1 bg-purple-950/70 border border-purple-500/50 rounded flex flex-col gap-0.5 text-[8px] animate-pulse"
                  aria-live="polite"
                >
                  <div className="flex items-center justify-between text-purple-300 font-bold">
                    <span>AUTOMIX ACTIVE</span>
                    <span className="uppercase text-[7px] px-1 bg-purple-900/60 rounded">
                      {automix.transitionStyle.replace('_', ' ')}
                    </span>
                  </div>
                  <div className="w-full bg-slate-900 h-1.5 rounded-full overflow-hidden border border-purple-900/40">
                    <div 
                      className="bg-gradient-to-r from-purple-500 to-cyan-400 h-full transition-all duration-100"
                      style={{ width: `${Math.round(automix.transitionProgress * 100)}%` }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* CH 2 (Deck B) */}
            {renderChannelStrip(deckB, 2, 'B')}
          </>
        )}
      </div>

      {/* 3. Center Performance Crossfader Section */}
      <div className="flex flex-col gap-1 pt-1.5 border-t border-slate-800">
        <div className="flex items-center justify-between text-[8px] text-slate-400">
          <button 
            onClick={() => onCrossfaderChange(-1)} 
            className="hover:text-cyan-400 font-bold cursor-pointer transition-colors"
            title="Snap Crossfader 100% to Left (Deck A / C)"
          >
            A {isFourDeck ? '/ C' : ''} (100%)
          </button>
          <button 
            onClick={() => onCrossfaderChange(0)} 
            className="hover:text-white font-bold cursor-pointer transition-colors"
            title="Snap Crossfader to Center"
          >
            CENTER
          </button>
          <button 
            onClick={() => onCrossfaderChange(1)} 
            className="hover:text-orange-400 font-bold cursor-pointer transition-colors"
            title="Snap Crossfader 100% to Right (Deck B / D)"
          >
            B {isFourDeck ? '/ D' : ''} (100%)
          </button>
        </div>

        <div className="relative flex items-center">
          <input
            id="master-crossfader"
            type="range"
            min="-1"
            max="1"
            step="0.01"
            value={crossfader}
            onChange={(e) => onCrossfaderChange(parseFloat(e.target.value))}
            className="w-full h-3 bg-slate-950 rounded appearance-none cursor-pointer border border-slate-800 accent-white focus-visible:ring-1 focus-visible:ring-cyan-400"
            aria-label="DJ Master Crossfader"
            title={`Crossfader: ${crossfader < 0 ? `Deck A/C (${Math.round(Math.abs(crossfader) * 100)}%)` : crossfader > 0 ? `Deck B/D (${Math.round(crossfader * 100)}%)` : 'Center'}`}
          />
          {/* Center detent mark */}
          <div className="absolute left-1/2 top-0 bottom-0 w-0.5 bg-slate-500 pointer-events-none -translate-x-1/2" />
        </div>
      </div>

      {/* 4. Master Output Section (Always Visible, Dual L/R Meters, Peak-Hold, Clip, Master Volume) */}
      <div 
        id="mixer-master-output-strip"
        className="pt-2 border-t border-slate-800 flex flex-col gap-1.5 bg-[#090b10] p-2 rounded-md border border-slate-800/90"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1">
            <Volume2 className="w-3 h-3 text-cyan-400" />
            <span className="text-[9px] font-black tracking-wider text-slate-300">
              MASTER OUTPUT
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {/* Latching CLIP Indicator LED */}
            <div 
              className={`px-1.5 py-0.2 rounded text-[8px] font-black transition-all ${
                isClipLatched
                  ? 'bg-rose-500 text-white shadow-[0_0_8px_#f43f5e] animate-pulse'
                  : 'bg-slate-900 text-slate-600 border border-slate-800'
              }`}
              title={isClipLatched ? 'Audio Clipping Detected!' : 'Clean Headroom'}
            >
              CLIP
            </div>

            {/* Master Gain Readout */}
            <span className="text-[9px] font-mono text-cyan-300 font-bold">
              {Math.round(masterVolume * 100)}%
            </span>
          </div>
        </div>

        {/* Stereo L and R Meter Bars + Master Volume Slider */}
        <div className="flex items-center gap-3">
          {/* Independent L / R Dual LED Ladder Meters */}
          <div className="flex-1 flex flex-col gap-1">
            {/* Channel L */}
            <div className="flex items-center gap-1">
              <span className="text-[8px] font-bold text-slate-400 w-2.5">L</span>
              <div 
                className="flex-1 grid grid-cols-12 gap-0.5 bg-slate-950 p-0.5 rounded border border-slate-800"
                role="meter"
                aria-label="Master Left Channel"
                aria-valuenow={Math.round(levelLeft * 100)}
              >
                {[...Array(TOTAL_METER_SEGMENTS)].map((_, i) =>
                  renderMasterSegment(i, activeCountL, peakIndexL)
                )}
              </div>
            </div>

            {/* Channel R */}
            <div className="flex items-center gap-1">
              <span className="text-[8px] font-bold text-slate-400 w-2.5">R</span>
              <div 
                className="flex-1 grid grid-cols-12 gap-0.5 bg-slate-950 p-0.5 rounded border border-slate-800"
                role="meter"
                aria-label="Master Right Channel"
                aria-valuenow={Math.round(levelRight * 100)}
              >
                {[...Array(TOTAL_METER_SEGMENTS)].map((_, i) =>
                  renderMasterSegment(i, activeCountR, peakIndexR)
                )}
              </div>
            </div>
          </div>

          {/* Calibrated Master Volume Fader */}
          <div className="flex flex-col items-center w-24 shrink-0">
            <input
              id="mixer-master-volume-fader"
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={masterVolume}
              onChange={(e) => onMasterVolumeChange?.(parseFloat(e.target.value))}
              className="w-full h-1.5 bg-slate-800 rounded appearance-none cursor-pointer accent-cyan-400 focus-visible:ring-1 focus-visible:ring-cyan-400"
              aria-label="Master Output Volume"
              title={`Master Volume: ${Math.round(masterVolume * 100)}%`}
            />
            <span className="text-[7px] text-slate-500 font-bold mt-0.5">LEVEL</span>
          </div>
        </div>
      </div>
    </div>
  );
};
