// Shared drawing helpers for the rainbow waveforms.
import { useEffect, useRef, useSyncExternalStore } from 'react';

export type DeckId = 'A' | 'B' | 'C' | 'D';

export const DECK_COLOR: Record<DeckId, string> = { A: '#a855f7', B: '#3b82f6', C: '#22c55e', D: '#ef4444' };
export const DECK_NUMBER: Record<DeckId, number> = { A: 1, B: 2, C: 3, D: 4 };

/** The two waveform looks: glowing bars, or thin mirrored spikes */
export type WaveStyle = 'glow' | 'spikes' | 'bars';
export const WAVE_STYLES: Array<[WaveStyle, string]> = [['glow', 'Glow'], ['spikes', 'Spikes'], ['bars', 'Bars']];

const PALETTES: Record<WaveStyle, string[]> = {
  glow: ['#ffe600', '#ff9a3c', '#ff5fa2', '#ff2bd6', '#b04cff', '#6f8bff', '#22d3ee'],
  spikes: ['#5b12d6', '#3326ee', '#0b6ef3', '#08b4f0', '#19d3e0', '#c9503a', '#f01818'],
  bars: ['#ff6a1a', '#ffb02e', '#f5f53b', '#e8897a', '#e03bd0', '#9a2be0', '#3a55d8', '#1368b8', '#6b3f78', '#d0202a'],
};

const STYLE_KEY = 'lazzydj.waveStyle';
let waveStyle: WaveStyle = WAVE_STYLES.find(([style]) => style === localStorage.getItem(STYLE_KEY))?.[0] ?? 'glow';

export const getWaveStyle = () => waveStyle;
const styleListeners = new Set<() => void>();
export function setWaveStyle(style: WaveStyle) {
  waveStyle = style;
  localStorage.setItem(STYLE_KEY, style);
  styleListeners.forEach((listener) => listener());
}
const onStyleChange = (listener: () => void) => {
  styleListeners.add(listener);
  return () => { styleListeners.delete(listener); };
};
export const useWaveStyle = () => useSyncExternalStore(onStyleChange, getWaveStyle);

/** Distance between bars, in pixels */
export const waveStep = () => (waveStyle === 'spikes' ? 4 : 5);

interface WaveLayout {
  center: number; // middle line of the wave
  size: number; // longest a bar can be
  from: number; // where the wave starts and ends along the song
  to: number;
  vertical?: boolean;
  step?: number; // closer bars for small waveforms
}

/** Draws [position, loudness] bars in the chosen style. Canvases redraw every frame, so a style change shows at once */
export function drawWave(ctx: CanvasRenderingContext2D, bars: Array<[number, number]>, layout: WaveLayout) {
  const { center, size, from, to, vertical } = layout;
  const step = layout.step ?? waveStep();
  const gradient = vertical ? ctx.createLinearGradient(0, from, 0, to) : ctx.createLinearGradient(from, 0, to, 0);
  const palette = PALETTES[waveStyle];
  palette.forEach((color, i) => gradient.addColorStop(i / (palette.length - 1), color));
  ctx.save();
  ctx.fillStyle = gradient;
  ctx.strokeStyle = gradient;

  const bar = (path: Path2D, pos: number, thick: number, length: number) => {
    if (vertical) path.rect(center - length / 2, pos, length, thick);
    else path.rect(pos, center - length / 2, thick, length);
  };

  if (waveStyle === 'bars') {
    const solid = new Path2D();
    for (const [pos, amp] of bars) bar(solid, pos, step * 0.75, Math.max(2, amp * size));
    ctx.fill(solid);
  } else if (waveStyle === 'glow') {
    const tall = new Path2D();
    const core = new Path2D();
    for (const [pos, amp] of bars) {
      const length = Math.max(2, amp * size);
      bar(tall, pos, step * 0.45, length);
      bar(core, pos, step * 0.45, Math.max(2, length * 0.68));
    }
    ctx.globalAlpha = 0.4;
    ctx.fill(tall);
    ctx.globalAlpha = 0.22;
    ctx.lineWidth = 3;
    ctx.stroke(core);
    ctx.globalAlpha = 1;
    ctx.fill(core);
    const line = new Path2D();
    if (vertical) line.rect(center - 0.75, from, 1.5, to - from);
    else line.rect(from, center - 0.75, to - from, 1.5);
    ctx.fill(line);
  } else {
    const spikes = new Path2D();
    const half = step * 0.42;
    for (const [pos, amp] of bars) {
      const reach = Math.max(1, (amp * size) / 2);
      const middle = pos + step / 2;
      const x = vertical ? center : middle;
      const y = vertical ? middle : center;
      spikes.moveTo(x + (vertical ? reach : half), y);
      spikes.ellipse(x, y, vertical ? reach : half, vertical ? half : reach, 0, 0, Math.PI * 2);
    }
    ctx.fill(spikes);
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    if (vertical) ctx.fillRect(center - 0.5, from, 1, to - from);
    else ctx.fillRect(from, center - 0.5, to - from, 1);
  }
  ctx.restore();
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

/** Bar height for a stretch of song: part loudest, part average, so quiet parts stand out from loud ones */
export function levelBetween(peaks: Float32Array, from: number, to: number) {
  const start = Math.max(0, Math.floor(from * PEAKS_PER_SECOND));
  const end = Math.min(peaks.length, Math.ceil(to * PEAKS_PER_SECOND));
  if (end <= start) return 0;
  let max = 0;
  let sum = 0;
  for (let i = start; i < end; i++) {
    sum += peaks[i];
    if (peaks[i] > max) max = peaks[i];
  }
  return Math.pow(0.5 * max + 0.5 * (sum / (end - start)), 1.6);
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
