// Finds the exact tempo and the position of the first beat, so loops and Sync land on the beat.
import { Track } from '../types';

export interface BeatGrid {
  bpm: number;
  offset: number; // seconds from the start of the song to the first beat
}

const FRAMES_PER_SECOND = 200;
const MAX_SECONDS = 240;

export function findBeatGrid(samples: Float32Array, sampleRate: number, bpmGuess: number): BeatGrid {
  const hop = Math.round(sampleRate / FRAMES_PER_SECOND);
  const rate = sampleRate / hop;
  const frames = Math.min(Math.floor(samples.length / hop), Math.floor(rate * MAX_SECONDS));
  const onsets = new Float32Array(frames);
  let previous = 0;
  for (let i = 0; i < frames; i++) {
    let sum = 0;
    for (let j = i * hop; j < (i + 1) * hop; j++) sum += samples[j] * samples[j];
    const level = Math.sqrt(sum / hop);
    onsets[i] = Math.max(0, level - previous);
    previous = level;
  }

  let best = { power: 0, bpm: bpmGuess, angle: 0 };
  for (let bpm = bpmGuess * 0.97; bpm <= bpmGuess * 1.03; bpm += 0.02) {
    const step = (2 * Math.PI * bpm) / 60 / rate;
    const stepCos = Math.cos(step);
    const stepSin = Math.sin(step);
    let cos = 1;
    let sin = 0;
    let re = 0;
    let im = 0;
    for (let i = 0; i < frames; i++) {
      re += onsets[i] * cos;
      im += onsets[i] * sin;
      const next = cos * stepCos - sin * stepSin;
      sin = sin * stepCos + cos * stepSin;
      cos = next;
    }
    const power = re * re + im * im;
    if (power > best.power) best = { power, bpm, angle: Math.atan2(im, re) };
  }

  const whole = Math.round(best.bpm);
  const bpm = Math.abs(best.bpm - whole) < 0.06 ? whole : Math.round(best.bpm * 100) / 100;
  const beat = 60 / best.bpm;
  const offset = (((best.angle / (2 * Math.PI)) * beat) % beat + beat) % beat;
  return { bpm, offset };
}

const cache = new WeakMap<AudioBuffer, BeatGrid>();

export function gridFor(track: Track): BeatGrid {
  const buffer = track.audioBuffer;
  if (!buffer) return { bpm: track.bpm, offset: 0 };
  let grid = cache.get(buffer);
  if (!grid) {
    grid = findBeatGrid(buffer.getChannelData(0), buffer.sampleRate, track.bpm);
    cache.set(buffer, grid);
  }
  return grid;
}
