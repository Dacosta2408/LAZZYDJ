import React, { useRef, useEffect } from 'react';
import { DeckState, AutoMixConfig } from '../types';
import { evaluateHarmonicMix } from '../audio/analyzer';
import { Zap, Link2, Sparkles, AlertCircle, Eye, EyeOff } from 'lucide-react';

interface WaveformDisplayProps {
  deckA: DeckState;
  deckB: DeckState;
  automix: AutoMixConfig;
  onSeekDeckA: (time: number) => void;
  onSeekDeckB: (time: number) => void;
  isVisible?: boolean;
  onToggleVisible?: () => void;
}

export const WaveformDisplay: React.FC<WaveformDisplayProps> = ({
  deckA,
  deckB,
  automix,
  onSeekDeckA,
  onSeekDeckB,
  isVisible = true,
  onToggleVisible,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const formatRemainTime = (duration = 60, current = 0) => {
    const remain = Math.max(0, duration - current);
    const m = Math.floor(remain / 60);
    const s = Math.floor(remain % 60);
    const tenths = Math.floor((remain % 1) * 10);
    return `${m}:${s < 10 ? '0' : ''}${s}.${tenths}`;
  };

  // Compute harmonic compatibility for visual badge
  const harmonicEvaluation = evaluateHarmonicMix(deckA.camelotKey, deckB.camelotKey);

  // Phase offset calculation between Deck A and Deck B
  const getPhaseOffset = () => {
    if (!deckA.isPlaying || !deckB.isPlaying) return 0;
    const beatDurA = 60 / (deckA.bpm || 120);
    const beatDurB = 60 / (deckB.bpm || 120);
    const phaseA = (deckA.currentTime % beatDurA) / beatDurA;
    const phaseB = (deckB.currentTime % beatDurB) / beatDurB;
    let diff = phaseA - phaseB;
    if (diff > 0.5) diff -= 1.0;
    if (diff < -0.5) diff += 1.0;
    return diff; // -0.5 to 0.5
  };

  const phaseOffset = getPhaseOffset();
  const isPhaseLocked = Math.abs(phaseOffset) < 0.05 && deckA.isPlaying && deckB.isPlaying;

  // Real-time canvas drawing loop
  useEffect(() => {
    if (!isVisible) return;
    let animId: number;

    const render = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const width = canvas.width;
      const height = canvas.height;
      const halfHeight = height / 2;

      // Clear dark background
      ctx.fillStyle = '#06080d';
      ctx.fillRect(0, 0, width, height);

      // Subtle horizontal split divider
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, halfHeight);
      ctx.lineTo(width, halfHeight);
      ctx.stroke();

      const centerPlayheadX = width * 0.5;

      // Helper function to render running waveform for a deck
      const drawDeckWaveform = (
        deck: DeckState,
        topY: number,
        h: number,
        primaryColor: string,
        glowColor: string,
        isDeckA: boolean
      ) => {
        if (!deck.track || !deck.track.waveformData || deck.track.waveformData.length === 0) {
          // Empty deck placeholder
          ctx.fillStyle = '#1e293b';
          ctx.font = '11px JetBrains Mono';
          ctx.textAlign = 'center';
          ctx.fillText(`DECK ${isDeckA ? 'A' : 'B'} [NO AUDIO LOADED]`, width / 2, topY + h / 2 + 4);
          return;
        }

        const duration = deck.track.duration || 60;
        const currentPos = deck.currentTime;
        const bpm = deck.bpm || 120;
        const beatDuration = 60 / bpm;
        const waveform = deck.track.waveformData;
        const totalPoints = waveform.length;

        // Scale: how many seconds are visible across the screen width (e.g. 10 seconds total window)
        const visibleWindowSeconds = 12;
        const pixelsPerSecond = width / visibleWindowSeconds;
        const midY = topY + h / 2;

        // 1. Draw Loop Region if active
        if (deck.loopActive && deck.loopLength > 0) {
          const loopDur = deck.loopLength * beatDuration;
          const loopStartX = centerPlayheadX + (deck.loopStart - currentPos) * pixelsPerSecond;
          const loopWidth = loopDur * pixelsPerSecond;

          ctx.fillStyle = isDeckA ? 'rgba(6, 182, 212, 0.15)' : 'rgba(249, 115, 22, 0.15)';
          ctx.fillRect(loopStartX, topY, loopWidth, h);
          ctx.strokeStyle = isDeckA ? '#06b6d4' : '#f97316';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(loopStartX, topY, loopWidth, h);
        }

        // 2. Draw Automix Transition Zone if running
        if (automix.activeTransition) {
          const transBeats = automix.transitionBeats;
          const transDur = transBeats * beatDuration;
          ctx.fillStyle = 'rgba(168, 85, 247, 0.12)';
          ctx.fillRect(centerPlayheadX, topY, transDur * pixelsPerSecond, h);
        }

        // 3. Draw Beat Grid & Downbeat Markers
        const startBeatTime = Math.floor((currentPos - visibleWindowSeconds / 2) / beatDuration) * beatDuration;
        const endBeatTime = (currentPos + visibleWindowSeconds / 2);

        for (let t = startBeatTime; t < endBeatTime; t += beatDuration) {
          const x = centerPlayheadX + (t - currentPos) * pixelsPerSecond;
          if (x >= 0 && x <= width) {
            const beatIndex = Math.round(t / beatDuration);
            const isDownbeat = (beatIndex % 4) === 0;

            ctx.beginPath();
            ctx.strokeStyle = isDownbeat 
              ? (isDeckA ? '#38bdf8' : '#fb923c') 
              : 'rgba(148, 163, 184, 0.25)';
            ctx.lineWidth = isDownbeat ? 1.5 : 1;
            ctx.moveTo(x, topY + (isDownbeat ? 2 : 12));
            ctx.lineTo(x, topY + h - (isDownbeat ? 2 : 12));
            ctx.stroke();

            // Downbeat number marker
            if (isDownbeat && h > 40) {
              ctx.fillStyle = isDeckA ? '#38bdf8' : '#fb923c';
              ctx.font = '8px JetBrains Mono';
              ctx.textAlign = 'center';
              ctx.fillText(`${(beatIndex % 16) + 1}`, x, topY + 10);
            }
          }
        }

        // 4. Draw Waveform Peaks
        ctx.fillStyle = primaryColor;
        const stepPx = 3;
        const numBars = Math.ceil(width / stepPx);

        for (let i = 0; i < numBars; i++) {
          const x = i * stepPx;
          // Calculate time corresponding to this pixel x
          const timeAtX = currentPos + (x - centerPlayheadX) / pixelsPerSecond;
          if (timeAtX < 0 || timeAtX > duration) continue;

          const progress = timeAtX / duration;
          const pointIdx = Math.floor(progress * totalPoints);
          const rawAmp = waveform[pointIdx] || 0.1;
          const amp = Math.min(1, rawAmp * 1.3);

          const barHeight = Math.max(3, amp * (h * 0.44));

          // Color shading based on frequency bands (bass = warmer, mid = cyan/orange)
          ctx.fillStyle = i % 2 === 0 ? primaryColor : glowColor;
          ctx.fillRect(x, midY - barHeight, 2, barHeight * 2);
        }

        // 5. Draw Hot Cues on Waveform
        deck.hotCues.forEach((cue) => {
          if (!cue) return;
          const cueX = centerPlayheadX + (cue.time - currentPos) * pixelsPerSecond;
          if (cueX >= 0 && cueX <= width) {
            ctx.fillStyle = cue.color;
            ctx.beginPath();
            ctx.moveTo(cueX - 4, topY);
            ctx.lineTo(cueX + 4, topY);
            ctx.lineTo(cueX, topY + 8);
            ctx.closePath();
            ctx.fill();

            ctx.font = '8px JetBrains Mono';
            ctx.textAlign = 'center';
            ctx.fillText(cue.label, cueX, topY + 16);
          }
        });

        // 6. Deck Title watermark overlay
        ctx.fillStyle = isDeckA ? 'rgba(6, 182, 212, 0.4)' : 'rgba(249, 115, 22, 0.4)';
        ctx.font = 'bold 10px JetBrains Mono';
        ctx.textAlign = 'left';
        ctx.fillText(
          `DECK ${isDeckA ? 'A' : 'B'} • ${deck.track.title.toUpperCase()} • ${deck.bpm.toFixed(1)} BPM • ${deck.camelotKey}`,
          10,
          topY + 14
        );
      };

      // Draw Deck A (top half)
      drawDeckWaveform(deckA, 0, halfHeight, '#06b6d4', '#38bdf8', true);

      // Draw Deck B (bottom half)
      drawDeckWaveform(deckB, halfHeight, halfHeight, '#f97316', '#fb923c', false);

      // Center Playhead Laser Line
      ctx.shadowColor = '#ffffff';
      ctx.shadowBlur = 8;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(centerPlayheadX, 0);
      ctx.lineTo(centerPlayheadX, height);
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Playhead top/bottom triangle pointers
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(centerPlayheadX - 5, 0);
      ctx.lineTo(centerPlayheadX + 5, 0);
      ctx.lineTo(centerPlayheadX, 7);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(centerPlayheadX - 5, height);
      ctx.lineTo(centerPlayheadX + 5, height);
      ctx.lineTo(centerPlayheadX, height - 7);
      ctx.closePath();
      ctx.fill();

      animId = requestAnimationFrame(render);
    };

    render();
    return () => cancelAnimationFrame(animId);
  }, [deckA, deckB, automix]);

  // Mini overview scrubbers
  const handleScrubA = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!deckA.track) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onSeekDeckA(ratio * deckA.track.duration);
  };

  const handleScrubB = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!deckB.track) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onSeekDeckB(ratio * deckB.track.duration);
  };

  if (!isVisible) {
    return (
      <div id="master-waveform-container" className="h-7 px-3 bg-[#0a0d14] flex items-center justify-between text-xs border-y border-slate-800/80 font-mono select-none">
        {/* Left: Show Waveform Button */}
        <div className="flex items-center gap-2">
          {onToggleVisible && (
            <button
              id="btn-toggle-waveforms-show"
              onClick={onToggleVisible}
              className="flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 text-cyan-400 border border-slate-700 hover:border-cyan-500/60 text-[10px] font-bold transition-all shadow-sm"
              title="Show Running Dual Waveforms Canvas"
            >
              <Eye className="w-3 h-3" />
              <span>SHOW WAVEFORMS</span>
            </button>
          )}

          <div className="flex items-center gap-1.5 text-slate-400 text-[11px]">
            <span className="w-2 h-2 rounded-full bg-cyan-400" />
            <span className="text-cyan-400 font-bold">1:</span>
            <span className="truncate max-w-[120px] text-slate-300 font-medium">{deckA.track ? deckA.track.title : 'Empty'}</span>
            <span className="text-[10px] text-cyan-400">({deckA.bpm.toFixed(1)})</span>
          </div>
        </div>

        {/* Center: Phase sync & Harmonic Match Telemetry */}
        <div className="flex items-center gap-3">
          <div 
            id="harmonic-match-badge"
            className={`flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] ${harmonicEvaluation.badgeColor}`}
            title={harmonicEvaluation.description}
          >
            <Sparkles className="w-3 h-3" />
            <span>{deckA.camelotKey} ⟷ {deckB.camelotKey}</span>
          </div>

          <div 
            id="phase-match-meter"
            className="hidden sm:flex items-center gap-1.5 px-2 py-0.5 rounded bg-slate-900 border border-slate-700/60"
          >
            <Zap className={`w-3 h-3 ${isPhaseLocked ? 'text-emerald-400 animate-pulse' : 'text-slate-500'}`} />
            <span className={`text-[10px] font-bold ${isPhaseLocked ? 'text-emerald-400' : 'text-slate-400'}`}>
              {isPhaseLocked ? 'LOCKED' : 'SYNC'}
            </span>
          </div>
        </div>

        {/* Right: Deck B Status */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 text-slate-400 text-[11px]">
            <span className="text-[10px] text-orange-400">({deckB.bpm.toFixed(1)})</span>
            <span className="truncate max-w-[120px] text-slate-300 font-medium text-right">{deckB.track ? deckB.track.title : 'Empty'}</span>
            <span className="text-orange-400 font-bold">:2</span>
            <span className="w-2 h-2 rounded-full bg-orange-400" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div id="master-waveform-container" className="flex flex-col bg-[#07090e] border-y border-slate-800/80">
      {/* Top Telemetry & Phase Lock Alignment Meter - Matching Virtual DJ Header with Large A/B Badges */}
      <div className="h-8 px-2 bg-[#0c0f16] flex items-center justify-between text-xs border-b border-slate-800 font-mono">
        {/* Left: Deck A Status with Large Badge & Time Display */}
        <div className="flex items-center gap-2">
          {/* Deck A Blue Badge */}
          <div className="w-5 h-5 rounded-xs bg-[#0088ff] text-slate-950 font-black text-xs flex items-center justify-center shadow-[0_0_6px_rgba(0,136,255,0.6)]">
            A
          </div>
          {/* Digital Time Remaining in Cyan */}
          <div className="flex flex-col">
            <span className="text-[8px] text-cyan-500 font-bold uppercase leading-none">REMAIN</span>
            <span className="text-xs font-black text-cyan-400 tracking-wider leading-tight">
              {formatRemainTime(deckA.duration, deckA.currentTime)}
            </span>
          </div>
          {/* Mini artwork */}
          <div className="w-5 h-5 rounded-xs overflow-hidden border border-cyan-500/40 relative hidden sm:block">
            <img
              src="https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=100&h=100&fit=crop&q=80"
              alt=""
              className="w-full h-full object-cover"
              referrerPolicy="no-referrer"
            />
          </div>
          <span className="text-slate-200 text-[11px] font-bold truncate max-w-[100px] sm:max-w-[140px]">
            {deckA.track ? deckA.track.title : 'Empty'}
          </span>
          <span className="px-1 py-0.2 rounded bg-cyan-950 text-cyan-300 text-[10px] border border-cyan-800 font-bold">
            {deckA.bpm.toFixed(1)} BPM
          </span>
        </div>

        {/* Center: Phase Alignment, Harmonic Match & HIDE/VIEW TOGGLE */}
        <div className="flex items-center gap-2">
          {/* Harmonic compatibility badge */}
          <div 
            id="harmonic-match-badge"
            className={`flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] ${harmonicEvaluation.badgeColor}`}
            title={harmonicEvaluation.description}
          >
            <Sparkles className="w-3 h-3 text-amber-400" />
            <span className="hidden md:inline font-bold">{deckA.camelotKey} ⟷ {deckB.camelotKey}</span>
          </div>

          {/* Phase-matching indicator */}
          <div 
            id="phase-match-meter"
            className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700/60"
            title="Real-time phase match alignment between Deck A and Deck B beats"
          >
            <Zap className={`w-3 h-3 ${isPhaseLocked ? 'text-emerald-400 animate-pulse' : 'text-slate-500'}`} />
            {/* Vernier scale */}
            <div className="w-10 h-1.5 bg-slate-800 rounded relative overflow-hidden flex items-center justify-center">
              <div className="w-0.5 h-full bg-slate-600 z-10" />
              <div 
                className={`h-full w-2 rounded-sm transition-all duration-75 ${
                  isPhaseLocked ? 'bg-emerald-400 shadow-[0_0_6px_#10b981]' : 'bg-cyan-400'
                }`}
                style={{
                  transform: `translateX(${Math.max(-16, Math.min(16, phaseOffset * 32))}px)`
                }}
              />
            </div>
          </div>

          {/* Hide Waveform Toggle Button */}
          {onToggleVisible && (
            <button
              id="btn-toggle-waveforms-hide"
              onClick={onToggleVisible}
              className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-cyan-300 border border-slate-700/80 text-[10px] font-bold transition-all"
              title="Hide waveforms to expand Library view"
            >
              <EyeOff className="w-3 h-3 text-cyan-400" />
              <span className="hidden sm:inline">HIDE</span>
            </button>
          )}
        </div>

        {/* Right: Deck B Status with Orange Badge & Time Display */}
        <div className="flex items-center gap-2">
          <span className="px-1 py-0.2 rounded bg-orange-950 text-orange-300 text-[10px] border border-orange-800 font-bold">
            {deckB.bpm.toFixed(1)} BPM
          </span>
          <span className="text-slate-200 text-[11px] font-bold truncate max-w-[100px] sm:max-w-[140px] text-right">
            {deckB.track ? deckB.track.title : 'Empty'}
          </span>
          {/* Mini artwork */}
          <div className="w-5 h-5 rounded-xs overflow-hidden border border-orange-500/40 relative hidden sm:block">
            <img
              src="https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=100&h=100&fit=crop&q=80"
              alt=""
              className="w-full h-full object-cover"
              referrerPolicy="no-referrer"
            />
          </div>
          {/* Digital Time Remaining in Orange */}
          <div className="flex flex-col text-right">
            <span className="text-[8px] text-orange-500 font-bold uppercase leading-none">REMAIN</span>
            <span className="text-xs font-black text-orange-400 tracking-wider leading-tight">
              {formatRemainTime(deckB.duration, deckB.currentTime)}
            </span>
          </div>
          {/* Deck B Orange Badge */}
          <div className="w-5 h-5 rounded-xs bg-[#ea580c] text-white font-black text-xs flex items-center justify-center shadow-[0_0_6px_rgba(234,88,12,0.6)]">
            B
          </div>
        </div>
      </div>

      {/* Main Real-Time Dual Running Waveform Canvas (Optimized Compact Height) */}
      <div className="relative h-16 sm:h-20 w-full bg-[#06080d]">
        <canvas
          id="running-dual-waveforms"
          ref={canvasRef}
          width={1200}
          height={80}
          className="w-full h-full block cursor-ew-resize"
        />

        {/* Active Automix Alert Banner */}
        {automix.activeTransition && (
          <div className="absolute top-1.5 left-1/2 -translate-x-1/2 px-3 py-0.5 rounded-full bg-purple-950/90 border border-purple-500/50 text-purple-200 text-xs font-mono flex items-center gap-2 shadow-[0_0_15px_rgba(168,85,247,0.4)] animate-pulse">
            <Link2 className="w-3 h-3 text-purple-400" />
            <span>AUTOMIX:</span>
            <span className="font-bold text-white uppercase">{automix.transitionStyle.replace('_', ' ')}</span>
            <span className="text-purple-300">({Math.round((1 - automix.transitionProgress) * automix.transitionBeats)} beats left)</span>
          </div>
        )}
      </div>

      {/* Stacked Mini Track Overview Strips with Scrubber (Slimmed down to h-2.5) */}
      <div className="grid grid-cols-2 gap-1 px-2 py-0.5 bg-[#090b10] border-t border-slate-800/60">
        {/* Deck A Overview Strip */}
        <div 
          id="overview-deck-a"
          onClick={handleScrubA}
          className="relative h-2.5 bg-slate-900 rounded cursor-pointer overflow-hidden border border-cyan-950 hover:border-cyan-500/50 transition-colors"
          title="Click to jump / scrub Deck A"
        >
          {deckA.track?.waveformData && (
            <div className="absolute inset-0 flex items-center gap-[1px] px-1 opacity-50">
              {deckA.track.waveformData.slice(0, 100).map((val, idx) => (
                <div 
                  key={idx}
                  className="flex-1 bg-cyan-400 rounded-sm"
                  style={{ height: `${Math.max(15, val * 100)}%` }}
                />
              ))}
            </div>
          )}
          {/* Progress Needle */}
          <div 
            className="absolute top-0 bottom-0 w-1 bg-cyan-300 shadow-[0_0_6px_#06b6d4] z-10"
            style={{ 
              left: `${deckA.track ? (deckA.currentTime / (deckA.track.duration || 1)) * 100 : 0}%` 
            }}
          />
        </div>

        {/* Deck B Overview Strip */}
        <div 
          id="overview-deck-b"
          onClick={handleScrubB}
          className="relative h-2.5 bg-slate-900 rounded cursor-pointer overflow-hidden border border-orange-950 hover:border-orange-500/50 transition-colors"
          title="Click to jump / scrub Deck B"
        >
          {deckB.track?.waveformData && (
            <div className="absolute inset-0 flex items-center gap-[1px] px-1 opacity-50">
              {deckB.track.waveformData.slice(0, 100).map((val, idx) => (
                <div 
                  key={idx}
                  className="flex-1 bg-orange-400 rounded-sm"
                  style={{ height: `${Math.max(15, val * 100)}%` }}
                />
              ))}
            </div>
          )}
          {/* Progress Needle */}
          <div 
            className="absolute top-0 bottom-0 w-1 bg-orange-300 shadow-[0_0_6px_#f97316] z-10"
            style={{ 
              left: `${deckB.track ? (deckB.currentTime / (deckB.track.duration || 1)) * 100 : 0}%` 
            }}
          />
        </div>
      </div>
    </div>
  );
};
