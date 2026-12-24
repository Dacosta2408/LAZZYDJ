import React, { useRef, useEffect, useState } from 'react';
import { drawWave, useWaveStyle } from '../waveform';

interface SeratoWaveformPreviewProps {
  waveformData: number[];
  accentColor?: string;
  duration: number;
  previewOffset?: number; // 0 to 1
  isPlayingPreview?: boolean;
  onScrubPreview?: (percent: number) => void;
  className?: string;
}

const STEP = 3;

/** The small waveform in the song list, in the same style as the decks. Click to preview */
export const SeratoWaveformPreview: React.FC<SeratoWaveformPreviewProps> = ({
  waveformData,
  previewOffset = 0,
  isPlayingPreview = false,
  onScrubPreview,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const style = useWaveStyle();
  const [size, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const observer = new ResizeObserver(() => setSize({ width: canvas.clientWidth, height: canvas.clientHeight }));
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    const { width, height } = size;
    if (!canvas || !ctx || !width || !height) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const bars: Array<[number, number]> = [];
    const count = Math.floor(width / STEP);
    const top = Math.max(0.01, ...waveformData);
    for (let i = 0; i < count && waveformData.length > 0; i++) {
      const start = Math.floor((i / count) * waveformData.length);
      const end = Math.max(start + 1, Math.floor(((i + 1) / count) * waveformData.length));
      let max = 0;
      let sum = 0;
      for (let j = start; j < end; j++) {
        max = Math.max(max, waveformData[j]);
        sum += waveformData[j];
      }
      bars.push([i * STEP, Math.pow((0.5 * max + 0.5 * (sum / (end - start))) / top, 1.6)]);
    }
    drawWave(ctx, bars, { center: height / 2, size: height - 2, from: 0, to: width, step: STEP });

    if (isPlayingPreview) {
      const x = previewOffset * width;
      ctx.fillStyle = 'rgba(7,9,14,0.55)';
      ctx.fillRect(0, 0, x, height);
      ctx.fillStyle = '#fff';
      ctx.fillRect(x - 0.75, 0, 1.5, height);
    }
  }, [waveformData, previewOffset, isPlayingPreview, style, size]);

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    onScrubPreview?.(Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)));
  };

  return (
    <div className={`relative h-6 rounded overflow-hidden border border-slate-800/80 bg-[#0b0e15] cursor-pointer ${className}`}>
      <canvas ref={canvasRef} onClick={handleClick} className="w-full h-full block" title="Click to preview from here" />
    </div>
  );
};
