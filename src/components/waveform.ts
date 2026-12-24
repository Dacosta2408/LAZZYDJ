// Shared drawing helpers for the rainbow waveforms.
import { useEffect, useRef, useSyncExternalStore } from 'react';

export type DeckId = 'A' | 'B' | 'C' | 'D';

export const DECK_COLOR: Record<DeckId, string> = { A: '#a855f7', B: '#3b82f6', C: '#22c55e', D: '#ef4444' };
export const DECK_NUMBER: Record<DeckId, number> = { A: 1, B: 2, C: 3, D: 4 };

/** The waveform looks to choose from */
export type WaveStyle = 'glow' | 'spikes' | 'bars' | 'neon' | 'needles' | 'capsules' | 'zigzag';
export const WAVE_STYLES: Array<[WaveStyle, string]> = [['glow', 'Glow'], ['spikes', 'Spikes'], ['bars', 'Bars'], ['neon', 'Neon'], ['needles', 'Needles'], ['capsules', 'Capsules'], ['zigzag', 'Zigzag']];

const PALETTES: Record<WaveStyle, string[]> = {
  glow: ['#ffe600', '#ff9a3c', '#ff5fa2', '#ff2bd6', '#b04cff', '#6f8bff', '#22d3ee'],
  spikes: ['#5b12d6', '#3326ee', '#0b6ef3', '#08b4f0', '#19d3e0', '#c9503a', '#f01818'],
  bars: ['#ff6a1a', '#ffb02e', '#f5f53b', '#e8897a', '#e03bd0', '#9a2be0', '#3a55d8', '#1368b8', '#6b3f78', '#d0202a'],
  neon: ['#00d5ff', '#0a8cf0', '#3d63e8', '#6f55e0', '#9340d6', '#c02bd0', '#e23be0'],
  needles: ['#3a12c8', '#2d2bff', '#0d8cff', '#06c2f5', '#14d6d0', '#8a6a50', '#ff1a12'],
  capsules: ['#12a5e0', '#2b4aa8', '#6a2a92', '#e0118a', '#f4223c', '#ff7a29', '#ffc531', '#b5d334', '#12b356'],
  zigzag: ['#12a4f5', '#5b6fe0', '#9a35cc', '#d813b0', '#e90fa0', '#f5304f', '#ff5a1f'],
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
const STEPS: Record<WaveStyle, number> = { glow: 5, spikes: 4, bars: 5, neon: 4, needles: 6, capsules: 9, zigzag: 10 };
export const waveStep = () => STEPS[waveStyle];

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

  // A point so far along the wave and so far from its middle line
  const at = (pos: number, off: number): [number, number] => (vertical ? [center + off, pos] : [pos, center + off]);
  const middleLine = (thick: number) => {
    if (vertical) ctx.fillRect(center - thick / 2, from, thick, to - from);
    else ctx.fillRect(from, center - thick / 2, to - from, thick);
  };
  const loop = (path: Path2D, pos: number, half: number, reach: number) => {
    const [x, y] = at(pos, 0);
    path.moveTo(x + (vertical ? reach : half), y);
    path.ellipse(x, y, vertical ? reach : half, vertical ? half : reach, 0, 0, Math.PI * 2);
  };

  if (waveStyle === 'neon') {
    // Overlapping see-through loops with bright edges
    const loops = new Path2D();
    for (const [pos, amp] of bars) loop(loops, pos + step / 2, step * 0.55, Math.max(1, (amp * size) / 2));
    ctx.globalAlpha = 0.4;
    ctx.fill(loops);
    ctx.globalAlpha = 1;
    ctx.lineWidth = 0.8;
    ctx.stroke(loops);
    middleLine(1.5);
  } else if (waveStyle === 'needles') {
    // Fine separated needles that fade to white in the middle
    const needles = new Path2D();
    for (const [pos, amp] of bars) loop(needles, pos + step / 2, step * 0.28, Math.max(1.5, (amp * size) / 2));
    ctx.fill(needles);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    middleLine(5);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    middleLine(1.5);
  } else if (waveStyle === 'capsules') {
    // Rounded strokes, with a short dash where the music is quiet
    const width = step * 0.5;
    const capsules = new Path2D();
    for (const [pos, amp] of bars) {
      const x = pos + step / 2;
      const length = amp * size - width;
      if (amp < 0.06) {
        capsules.moveTo(...at(x - step / 2, 0));
        capsules.lineTo(...at(x + step / 2, 0));
      } else {
        const reach = Math.max(0.1, length / 2);
        capsules.moveTo(...at(x, -reach));
        capsules.lineTo(...at(x, reach));
      }
    }
    ctx.lineCap = 'round';
    ctx.lineWidth = width;
    ctx.stroke(capsules);
  } else if (waveStyle === 'zigzag') {
    // One line up and down, with a taller faded copy behind it
    const line = new Path2D();
    const shadow = new Path2D();
    bars.forEach(([pos, amp], i) => {
      const reach = Math.max(1, (amp * size) / 2.6);
      const points: Array<[number, number]> = [[pos + step * 0.25, -reach], [pos + step * 0.75, reach]];
      points.forEach(([x, off], j) => {
        if (i === 0 && j === 0) {
          line.moveTo(...at(x, off));
          shadow.moveTo(...at(x, off * 1.28));
        } else {
          line.lineTo(...at(x, off));
          shadow.lineTo(...at(x, off * 1.28));
        }
      });
    });
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = 0.28;
    ctx.lineWidth = Math.min(5, step * 0.6);
    ctx.stroke(shadow);
    ctx.globalAlpha = 1;
    ctx.lineWidth = Math.min(2.2, step * 0.45);
    ctx.stroke(line);
  } else if (waveStyle === 'bars') {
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
