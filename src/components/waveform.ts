// Shared drawing helpers for the rainbow waveforms.
import { useEffect, useRef } from 'react';

export type DeckId = 'A' | 'B' | 'C' | 'D';

export const DECK_COLOR: Record<DeckId, string> = { A: '#a855f7', B: '#3b82f6', C: '#22c55e', D: '#ef4444' };
export const DECK_NUMBER: Record<DeckId, number> = { A: 1, B: 2, C: 3, D: 4 };

const RAINBOW = ['#f97316', '#f5e642', '#e38f8a', '#d423cf', '#8b2be2', '#2563eb', '#b91c4a'];

export function rainbow(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) {
  const gradient = ctx.createLinearGradient(x0, y0, x1, y1);
  RAINBOW.forEach((color, i) => gradient.addColorStop(i / (RAINBOW.length - 1), color));
  return gradient;
}

export const PEAKS_PER_SECOND = 100;
const cache = new WeakMap<AudioBuffer, Float32Array>();

/** Detailed loudness peaks, read once per song */
export function peaksFor(buffer: AudioBuffer): Float32Array {
  let peaks = cache.get(buffer);
  if (peaks) return peaks;
  const data = buffer.getChannelData(0);
  const size = Math.floor(buffer.sampleRate / PEAKS_PER_SECOND);
  peaks = new Float32Array(Math.ceil(data.length / size));
  let top = 0.01;
  for (let i = 0; i < peaks.length; i++) {
    let sum = 0;
    const end = Math.min(data.length, (i + 1) * size);
    for (let j = i * size; j < end; j++) sum += data[j] * data[j];
    peaks[i] = Math.sqrt(sum / size);
    if (peaks[i] > top) top = peaks[i];
  }
  for (let i = 0; i < peaks.length; i++) peaks[i] /= top;
  cache.set(buffer, peaks);
  return peaks;
}

/** Loudest peak between two times, 0 outside the song */
export function peakBetween(peaks: Float32Array, from: number, to: number) {
  let max = 0;
  const end = Math.min(peaks.length, Math.ceil(to * PEAKS_PER_SECOND));
  for (let i = Math.max(0, Math.floor(from * PEAKS_PER_SECOND)); i < end; i++) {
    if (peaks[i] > max) max = peaks[i];
  }
  return max;
}

/** A canvas that redraws every frame and follows its own size */
export function useAnimatedCanvas(draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawRef = useRef(draw);
  drawRef.current = draw;

  useEffect(() => {
    let frame = 0;
    const loop = () => {
      const canvas = ref.current;
      const ctx = canvas?.getContext('2d');
      if (canvas && ctx) {
        const width = canvas.clientWidth;
        const height = canvas.clientHeight;
        const ratio = window.devicePixelRatio || 1;
        if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
          canvas.width = Math.round(width * ratio);
          canvas.height = Math.round(height * ratio);
        }
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        ctx.clearRect(0, 0, width, height);
        drawRef.current(ctx, width, height);
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, []);

  return ref;
}
