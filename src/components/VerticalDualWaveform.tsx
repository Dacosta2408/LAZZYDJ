import React, { useRef, useEffect } from 'react';
import { DeckState } from '../types';

interface VerticalDualWaveformProps {
  deckA: DeckState;
  deckB: DeckState;
  onSeekDeckA?: (time: number) => void;
  onSeekDeckB?: (time: number) => void;
  height?: number;
}

export const VerticalDualWaveform: React.FC<VerticalDualWaveformProps> = ({
  deckA,
  deckB,
  onSeekDeckA,
  onSeekDeckB,
  height = 200,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let animId: number;

    const render = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const width = canvas.width;
      const h = canvas.height;
      const halfWidth = width / 2;
      const centerPlayheadY = h / 2;

      // Dark console background
      ctx.fillStyle = '#090b12';
      ctx.fillRect(0, 0, width, h);

      // Vertical center separator line
      ctx.strokeStyle = '#1e2433';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(halfWidth, 0);
      ctx.lineTo(halfWidth, h);
      ctx.stroke();

      // Subtle horizontal beat grid lines
      ctx.strokeStyle = '#141a26';
      ctx.lineWidth = 1;
      for (let y = 0; y < h; y += 20) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }

      // Time window visible in seconds vertically (e.g. 4 seconds)
      const windowSeconds = 4.0;
      const secPerPixel = windowSeconds / h;

      // Helper to draw vertical running waveform for a deck
      const drawVerticalDeckWave = (
        deck: DeckState,
        startX: number,
        laneWidth: number,
        color: string,
        isDeckA: boolean
      ) => {
        if (!deck.track || !deck.track.waveformData || deck.track.waveformData.length === 0) {
          ctx.fillStyle = '#1e2433';
          ctx.font = '9px monospace';
          ctx.textAlign = 'center';
          ctx.fillText(isDeckA ? 'DECK 1' : 'DECK 2', startX + laneWidth / 2, centerPlayheadY);
          return;
        }

        const duration = deck.track.duration || 60;
        const currentPos = deck.currentTime;
        const bpm = deck.bpm || 120;
        const beatDur = 60 / bpm;
        const waveform = deck.track.waveformData;
        const totalPoints = waveform.length;

        ctx.fillStyle = color;

        // Render slices from top (y=0, ahead in time or behind) to bottom
        // VirtualDJ convention: track scrolls downward towards the bottom
        for (let y = 0; y < h; y += 2) {
          const deltaSec = (centerPlayheadY - y) * secPerPixel;
          const timeAtY = currentPos + deltaSec;

          if (timeAtY >= 0 && timeAtY <= duration) {
            const pointIdx = Math.floor((timeAtY / duration) * totalPoints);
            const rawAmp = waveform[pointIdx] || 0;
            const barLength = Math.max(2, rawAmp * (laneWidth - 8));

            // Beat pulse spike on beat
            const beatPhase = (timeAtY % beatDur) / beatDur;
            const isNearBeat = beatPhase < 0.08 || beatPhase > 0.92;

            if (isDeckA) {
              // Align from center rightwards towards left or left to center
              const x = startX + laneWidth - barLength;
              ctx.fillRect(x, y, barLength, 1.6);

              if (isNearBeat) {
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(startX + laneWidth - 3, y, 3, 1.6);
                ctx.fillStyle = color;
              }
            } else {
              // Deck B: align from center leftwards towards right
              const x = startX;
              ctx.fillRect(x, y, barLength, 1.6);

              if (isNearBeat) {
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(startX, y, 3, 1.6);
                ctx.fillStyle = color;
              }
            }
          }
        }
      };

      // Draw Deck A (Cyan) on Left Lane
      drawVerticalDeckWave(deckA, 0, halfWidth, '#00d2ff', true);

      // Draw Deck B (Orange) on Right Lane
      drawVerticalDeckWave(deckB, halfWidth, halfWidth, '#f97316', false);

      // Glowing Horizontal Center Playhead Needle ("BEATLOCK" line)
      ctx.shadowColor = '#ffffff';
      ctx.shadowBlur = 6;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, centerPlayheadY);
      ctx.lineTo(width, centerPlayheadY);
      ctx.stroke();

      // Reset shadow
      ctx.shadowBlur = 0;

      // Small triangle needles on left and right borders pointing inward
      ctx.fillStyle = '#00d2ff';
      ctx.beginPath();
      ctx.moveTo(0, centerPlayheadY - 4);
      ctx.lineTo(5, centerPlayheadY);
      ctx.lineTo(0, centerPlayheadY + 4);
      ctx.fill();

      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.moveTo(width, centerPlayheadY - 4);
      ctx.lineTo(width - 5, centerPlayheadY);
      ctx.lineTo(width, centerPlayheadY + 4);
      ctx.fill();

      animId = requestAnimationFrame(render);
    };

    render();
    return () => cancelAnimationFrame(animId);
  }, [deckA, deckB, height]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const isDeckA = x < rect.width / 2;
    const targetDeck = isDeckA ? deckA : deckB;
    const onSeek = isDeckA ? onSeekDeckA : onSeekDeckB;

    if (!targetDeck.track || !onSeek) return;

    const windowSeconds = 4.0;
    const secPerPixel = windowSeconds / rect.height;
    const deltaSec = (rect.height / 2 - y) * secPerPixel;
    const newTime = Math.max(0, Math.min(targetDeck.duration, targetDeck.currentTime + deltaSec));
    onSeek(newTime);
  };

  return (
    <div 
      id="vertical-dual-waveform-container"
      className="relative w-16 sm:w-20 bg-[#07090e] border-x border-slate-800 rounded-xs flex flex-col items-center select-none overflow-hidden"
      style={{ height: `${height}px` }}
      title="Vertical Beat Collision Waveforms (Deck A on left, Deck B on right)"
    >
      <canvas
        ref={canvasRef}
        width={80}
        height={height}
        onClick={handleCanvasClick}
        className="w-full h-full block cursor-pointer"
      />
      {/* Top and Bottom Markers */}
      <div className="absolute top-0.5 left-0 right-0 flex justify-between px-1 pointer-events-none text-[8px] font-mono font-bold opacity-60">
        <span className="text-cyan-400">1</span>
        <span className="text-orange-400">2</span>
      </div>
      <div className="absolute bottom-0.5 left-0 right-0 text-center pointer-events-none text-[7px] font-mono font-bold text-slate-500 uppercase">
        BEATLOCK
      </div>
    </div>
  );
};
