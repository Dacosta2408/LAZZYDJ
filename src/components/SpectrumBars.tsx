// Glowing frequency bars that follow whatever is coming out of the speakers
import React, { useRef } from 'react';
import { audioEngine } from '../audio/audioEngine';
import { useAnimatedCanvas } from './waveform';

const BANDS = 40;
const ROW = 6; // one lit block plus the gap under it
// Pink at the edges, through blue and cyan, to green in the middle
const hue = (i: number) => 310 - (1 - Math.abs((i / (BANDS - 1)) * 2 - 1)) * 170;

export const SpectrumBars: React.FC = () => {
  const analyser = useRef<AnalyserNode | null>(null);
  const data = useRef(new Uint8Array(2048));
  const levels = useRef(new Float32Array(BANDS));
  const peaks = useRef(new Float32Array(BANDS));

  const canvas = useAnimatedCanvas((ctx, width, height) => {
    const fx = audioEngine.fx;
    if (fx && analyser.current?.context !== fx.output.context) {
      const node = (fx.output.context as AudioContext).createAnalyser();
      node.fftSize = 4096;
      node.smoothingTimeConstant = 0.6;
      fx.output.connect(node);
      analyser.current = node;
    }
    const node = analyser.current;
    if (node) node.getByteFrequencyData(data.current);
    const perBin = node ? node.context.sampleRate / node.fftSize : 11.72;

    const floor = Math.round(height * 0.76);
    const rows = Math.max(1, Math.floor((floor - 4) / ROW));
    const slot = width / BANDS;
    const bar = Math.max(2, slot * 0.66);

    for (let i = 0; i < BANDS; i++) {
      // Each bar covers its own slice of the pitch range, low on the left
      const from = Math.floor((40 * Math.pow(400, i / BANDS)) / perBin);
      const to = Math.max(from + 1, Math.floor((40 * Math.pow(400, (i + 1) / BANDS)) / perBin));
      let top = 0;
      for (let k = from; k < to && k < data.current.length; k++) top = Math.max(top, data.current[k]);
      // Highs are naturally quieter, so they get a lift
      const target = node ? Math.min(1, Math.pow(top / 255, 1.8) * (0.85 + (i / BANDS) * 0.6)) : 0;
      levels.current[i] = Math.max(target, levels.current[i] - 0.035);
      peaks.current[i] = Math.max(levels.current[i], peaks.current[i] - 0.008);

      const x = i * slot + (slot - bar) / 2;
      const lit = Math.round(levels.current[i] * rows);
      const color = hue(i);
      for (let r = 0; r < rows; r++) {
        const y = floor - (r + 1) * ROW;
        ctx.fillStyle = r < lit ? `hsl(${color}, 100%, ${56 + (r / rows) * 14}%)` : 'rgba(120, 140, 190, 0.07)';
        ctx.fillRect(x, y, bar, ROW - 2);
        // Reflection on the floor
        if (r < lit && floor + 4 + r * ROW < height) {
          ctx.fillStyle = `hsla(${color}, 100%, 60%, ${Math.max(0, 0.3 - r * 0.045)})`;
          ctx.fillRect(x, floor + 3 + r * ROW, bar, ROW - 2);
        }
      }
      if (peaks.current[i] > 0.02) {
        ctx.fillStyle = `hsl(${color}, 100%, 82%)`;
        ctx.fillRect(x, floor - Math.max(1, Math.round(peaks.current[i] * rows)) * ROW - 3, bar, 2);
      }
    }
  });

  return <canvas id="automix-spectrum" ref={canvas} aria-label="Sound level bars" />;
};
