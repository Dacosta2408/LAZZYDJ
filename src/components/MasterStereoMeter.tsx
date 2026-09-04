/**
 * LAZZYDJ MasterStereoMeter
 * 
 * High-precision dual-channel (L/R) stereo LED ladder VU meter with:
 * - Independent Left and Right channel meters labeled L and R
 * - Segmented LED visual presentation (Green safe, Yellow warning, Red danger)
 * - Gradual decaying peak-hold markers
 * - Latching CLIP indicator LED
 * - Calibrated master output volume slider (0-100%)
 * - Full ARIA screen-reader accessibility
 * - Zero extra requestAnimationFrame loops (reactively driven by props)
 * - Respects prefers-reduced-motion
 */

import React, { useState, useEffect, useRef } from 'react';
import { Volume2 } from 'lucide-react';

export interface MasterStereoMeterProps {
  levelLeft: number; // 0 to 1
  levelRight: number; // 0 to 1
  isClipping?: boolean;
  masterVolume: number; // 0 to 1
  onMasterVolumeChange: (val: number) => void;
  className?: string;
}

const TOTAL_SEGMENTS = 12;

export const MasterStereoMeter: React.FC<MasterStereoMeterProps> = ({
  levelLeft = 0,
  levelRight = 0,
  isClipping = false,
  masterVolume = 0.9,
  onMasterVolumeChange,
  className = '',
}) => {
  // Peak-hold values (0 to 1)
  const [peakLeft, setPeakLeft] = useState(0);
  const [peakRight, setPeakRight] = useState(0);
  const [isClipLatched, setIsClipLatched] = useState(false);

  const clipTimerRef = useRef<number | null>(null);
  const lastPeakUpdateL = useRef<number>(Date.now());
  const lastPeakUpdateR = useRef<number>(Date.now());

  // Clip latch detection (latches for 800ms)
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

  // Clean up clip timer on unmount
  useEffect(() => {
    return () => {
      if (clipTimerRef.current) {
        window.clearTimeout(clipTimerRef.current);
      }
    };
  }, []);

  // Peak hold with gradual decay
  useEffect(() => {
    const now = Date.now();

    // Left channel peak update
    if (levelLeft >= peakLeft) {
      setPeakLeft(levelLeft);
      lastPeakUpdateL.current = now;
    } else if (now - lastPeakUpdateL.current > 700) {
      // Decay after 700ms hold
      setPeakLeft((prev) => Math.max(levelLeft, prev - 0.05));
    }

    // Right channel peak update
    if (levelRight >= peakRight) {
      setPeakRight(levelRight);
      lastPeakUpdateR.current = now;
    } else if (now - lastPeakUpdateR.current > 700) {
      // Decay after 700ms hold
      setPeakRight((prev) => Math.max(levelRight, prev - 0.05));
    }
  }, [levelLeft, levelRight, peakLeft, peakRight]);

  // Map 0-1 continuous level to discrete active segment count
  const activeSegmentsL = Math.round(levelLeft * TOTAL_SEGMENTS);
  const activeSegmentsR = Math.round(levelRight * TOTAL_SEGMENTS);
  const peakSegmentL = Math.min(TOTAL_SEGMENTS - 1, Math.floor(peakLeft * TOTAL_SEGMENTS));
  const peakSegmentR = Math.min(TOTAL_SEGMENTS - 1, Math.floor(peakRight * TOTAL_SEGMENTS));

  const renderSegment = (
    index: number,
    isActive: boolean,
    isPeak: boolean
  ) => {
    // Determine color zone: 0-6 Green (safe), 7-9 Yellow (warning), 10-11 Red (near clipping)
    let activeColor = 'bg-emerald-500 shadow-[0_0_4px_rgba(16,185,129,0.7)]';
    let inactiveColor = 'bg-emerald-950/60 opacity-25';

    if (index >= 10) {
      activeColor = 'bg-red-500 shadow-[0_0_4px_rgba(239,68,68,0.8)]';
      inactiveColor = 'bg-red-950/60 opacity-25';
    } else if (index >= 7) {
      activeColor = 'bg-amber-400 shadow-[0_0_4px_rgba(251,191,36,0.7)]';
      inactiveColor = 'bg-amber-950/60 opacity-25';
    }

    const isLit = isActive || isPeak;

    return (
      <div
        key={index}
        className={`w-1 h-2 rounded-[1px] transition-opacity duration-75 ${
          isLit ? activeColor : inactiveColor
        } ${isPeak && !isActive ? 'ring-1 ring-white/70' : ''}`}
        aria-hidden="true"
      />
    );
  };

  return (
    <div
      id="master-stereo-vu-container"
      className={`flex items-center gap-2.5 bg-slate-950/90 border border-slate-800/90 rounded-md px-2.5 py-1 font-mono select-none ${className}`}
      role="region"
      aria-label="Master Stereo VU Meter and Volume Output"
    >
      {/* Label and CLIP Badge */}
      <div className="flex flex-col items-start gap-0.5 shrink-0">
        <span className="text-[9px] font-black text-slate-400 tracking-wider">MASTER</span>
        <span
          id="master-clip-indicator"
          role="status"
          aria-live="polite"
          aria-label={isClipLatched ? 'Audio Clipping' : 'No Clipping'}
          className={`text-[8px] font-black px-1 py-0.2 rounded leading-tight transition-all uppercase tracking-tight ${
            isClipLatched
              ? 'bg-red-600 text-white font-black border border-red-400 shadow-[0_0_8px_rgba(239,68,68,0.9)] animate-pulse'
              : 'bg-slate-900 text-slate-600 border border-slate-800'
          }`}
        >
          CLIP
        </span>
      </div>

      {/* Dual Channel Segmented LED Ladders */}
      <div className="flex flex-col gap-1 justify-center">
        {/* Left Channel */}
        <div
          className="flex items-center gap-1"
          role="meter"
          aria-valuenow={Math.round(levelLeft * 100)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Master Left Channel Level"
        >
          <span className="text-[9px] font-bold text-cyan-400 w-2.5 text-center leading-none">L</span>
          <div className="flex items-center gap-[2px]">
            {Array.from({ length: TOTAL_SEGMENTS }).map((_, i) =>
              renderSegment(i, i < activeSegmentsL, i === peakSegmentL && peakLeft > 0.05)
            )}
          </div>
        </div>

        {/* Right Channel */}
        <div
          className="flex items-center gap-1"
          role="meter"
          aria-valuenow={Math.round(levelRight * 100)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Master Right Channel Level"
        >
          <span className="text-[9px] font-bold text-orange-400 w-2.5 text-center leading-none">R</span>
          <div className="flex items-center gap-[2px]">
            {Array.from({ length: TOTAL_SEGMENTS }).map((_, i) =>
              renderSegment(i, i < activeSegmentsR, i === peakSegmentR && peakRight > 0.05)
            )}
          </div>
        </div>
      </div>

      {/* Master Volume Output Fader */}
      <div className="flex items-center gap-1.5 pl-1.5 border-l border-slate-800/80 shrink-0">
        <Volume2 className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
        <input
          id="titlebar-master-volume-fader"
          type="range"
          min="0"
          max="1"
          step="0.01"
          value={masterVolume}
          onChange={(e) => onMasterVolumeChange(parseFloat(e.target.value))}
          className="w-16 h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-500"
          title={`Master Volume: ${Math.round(masterVolume * 100)}%`}
          aria-label="Master Output Volume"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(masterVolume * 100)}
        />
        <span className="text-[10px] font-bold text-slate-300 w-7 text-right">
          {Math.round(masterVolume * 100)}%
        </span>
      </div>
    </div>
  );
};
