// Finds the exact tempo and the position of the beats, so loops, Sync and auto mix land on the beat.
import { Track } from '../types';

export interface BeatGrid {
  bpm: number;
  offset: number; // seconds from the start of the song to the first beat
  bar: number; // a time where a bar begins (count "one")
  phrase: number; // a time where a new 8-bar section begins
  start: number; // where the sound begins
  end: number; // where the sound ends
}

const FRAMES_PER_SECOND = 200;
const MAX_SECONDS = 240;
const MIN_BPM = 70;
const MAX_BPM = 180;

/** How sharply the sound gets louder, frame by frame. `bass` listens to the kick drum only */
function onsetCurve(samples: Float32Array, sampleRate: number, hop: number, frames: number, bass: boolean) {
  const curve = new Float32Array(frames);
  const punch = new Float32Array(frames); // like curve, but loud hits count for much more than soft ones
  let previousLoudness = 0;
  const k = 1 - Math.exp((-2 * Math.PI * 150) / sampleRate);
  let low1 = 0;
  let low2 = 0;
  let previous = 0;
  // A bass note swings slowly, so follow its outline instead of counting every swing as a new hit
  const release = Math.exp(-1 / (0.05 * sampleRate));
  let outline = 0;
  for (let i = 0; i < frames; i++) {
    let sum = 0;
    for (let j = i * hop; j < (i + 1) * hop; j++) {
      let value = samples[j];
      if (bass) {
        low1 += k * (value - low1);
        low2 += k * (low1 - low2);
        outline = Math.max(Math.abs(low2), outline * release);
        value = outline;
      }
      sum += value * value;
    }
    const loudness = Math.sqrt(sum / hop);
    punch[i] = Math.max(0, loudness - previousLoudness) ** 2;
    previousLoudness = loudness;
    const level = Math.log1p(100 * loudness);
    curve[i] = Math.max(0, level - previous);
    previous = level;
  }
  return { curve, punch };
}

/** Strength and position of a regular pulse at this tempo */
function pulse(curve: Float32Array, rate: number, bpm: number) {
  const step = (2 * Math.PI * bpm) / 60 / rate;
  const stepCos = Math.cos(step);
  const stepSin = Math.sin(step);
  let cos = 1;
  let sin = 0;
  let re = 0;
  let im = 0;
  for (let i = 0; i < curve.length; i++) {
    re += curve[i] * cos;
    im += curve[i] * sin;
    const next = cos * stepCos - sin * stepSin;
    sin = sin * stepCos + cos * stepSin;
    cos = next;
  }
  return { power: Math.hypot(re, im), angle: Math.atan2(im, re) };
}

/** Where the song can actually be heard, leaving out silence and the last of a fade out */
function audibleRange(samples: Float32Array, sampleRate: number) {
  const size = Math.round(sampleRate / 20);
  const levels: number[] = [];
  for (let i = 0; i + size <= samples.length; i += size) {
    let sum = 0;
    for (let j = i; j < i + size; j += 4) sum += samples[j] * samples[j];
    levels.push(Math.sqrt((sum * 4) / size));
  }
  const loud = [...levels].sort((a, b) => a - b)[Math.floor(levels.length * 0.9)] ?? 0;
  const quiet = Math.max(0.003, loud * 0.08);
  const first = levels.findIndex((v) => v > quiet);
  let last = levels.length - 1;
  while (last > 0 && levels[last] <= quiet) last--;
  return first < 0
    ? { start: 0, end: samples.length / sampleRate }
    : { start: (first * size) / sampleRate, end: ((last + 1) * size) / sampleRate };
}

/**
 * Songs change (drop, breakdown, new instrument) on the first beat of a bar, usually every 8 bars.
 * The beats where the sound changes the most therefore show where the bars and sections begin.
 */
function findBars(samples: Float32Array, sampleRate: number, beat: number, offset: number, audibleFrom: number) {
  const count = Math.max(0, Math.floor((samples.length / sampleRate - offset) / beat));
  const features = [new Float32Array(count), new Float32Array(count), new Float32Array(count)];
  const k = 1 - Math.exp((-2 * Math.PI * 150) / sampleRate);
  let low = 0;
  let previous = 0;
  for (let n = 0; n < count; n++) {
    // Start a little early so a hit right on the beat is not split in two
    const from = Math.max(0, Math.round((offset + n * beat - 0.03) * sampleRate));
    const to = Math.min(samples.length, Math.round((offset + (n + 1) * beat - 0.03) * sampleRate));
    let all = 0;
    let bass = 0;
    let high = 0;
    for (let i = from; i < to; i++) {
      const v = samples[i];
      low += k * (v - low);
      all += v * v;
      bass += low * low;
      high += (v - previous) * (v - previous);
      previous = v;
    }
    const size = Math.max(1, to - from);
    features[0][n] = Math.log1p(30 * Math.sqrt(all / size));
    features[1][n] = Math.log1p(30 * Math.sqrt(bass / size));
    features[2][n] = Math.log1p(30 * Math.sqrt(high / size));
  }
  const change = new Float32Array(count);
  for (let n = 4; n + 4 <= count; n++) {
    for (const f of features) change[n] += Math.abs(f[n] + f[n + 1] + f[n + 2] + f[n + 3] - f[n - 1] - f[n - 2] - f[n - 3] - f[n - 4]) / 4;
  }
  const score = new Float64Array(32);
  for (let n = 4; n + 4 <= count; n++) {
    const c = change[n];
    if (c > 0.15 && c >= change[n - 1] && c >= (change[n + 1] ?? 0) && c >= change[n - 2] && c >= (change[n + 2] ?? 0)) score[n % 32] += c * c;
  }
  // With no clear changes, count from where the song starts
  let one = ((Math.round((audibleFrom - offset) / beat) % 4) + 4) % 4;
  let best = 0;
  for (let b = 0; b < 4; b++) {
    let total = 0;
    for (let n = b; n < 32; n += 4) total += score[n];
    if (total > best) {
      best = total;
      one = b;
    }
  }
  let section = one;
  for (let n = one; n < 32; n += 4) if (score[n] > score[section]) section = n;
  return { bar: offset + one * beat, phrase: offset + section * beat };
}

/** `fixed` keeps the tempo given by the person and only finds where its beats and bars fall */
export function findBeatGrid(samples: Float32Array, sampleRate: number, bpmGuess: number, fixed = false): BeatGrid {
  const range = audibleRange(samples, sampleRate);
  const unknown = { bpm: bpmGuess, offset: 0, bar: 0, phrase: 0, ...range };
  const hop = Math.round(sampleRate / FRAMES_PER_SECOND);
  const rate = sampleRate / hop;
  const frames = Math.min(Math.floor(samples.length / hop), Math.floor(rate * MAX_SECONDS));
  if (frames < rate * 4) return unknown;
  const full = onsetCurve(samples, sampleRate, hop, frames, false).curve;
  const { curve: bass, punch } = onsetCurve(samples, sampleRate, hop, frames, true);
  const mixed = full.map((v, i) => v + bass[i] * 1.5);

  let best = { power: 0, bpm: bpmGuess };
  if (!fixed) {
  // 1. Rough tempo: how strongly the song repeats after one, two and four beats
  const maxLag = Math.ceil((rate * 60 * 4) / MIN_BPM) + 2;
  const repeats = new Float32Array(maxLag);
  const span = Math.min(frames - maxLag, Math.floor(rate * 120));
  if (span <= 0) return unknown;
  for (let lag = Math.floor((rate * 60) / MAX_BPM) - 2; lag < maxLag; lag++) {
    let sum = 0;
    for (let i = 0; i < span; i++) sum += mixed[i] * mixed[i + lag];
    repeats[lag] = sum;
  }
  const at = (lag: number) => {
    const i = Math.floor(lag);
    const f = lag - i;
    return Math.max(repeats[i - 1] ?? 0, repeats[i] * (1 - f) + (repeats[i + 1] ?? 0) * f, 0);
  };
  let rough = bpmGuess;
  let score = 0;
  for (let bpm = MIN_BPM; bpm <= MAX_BPM; bpm += 0.5) {
    const lag = (rate * 60) / bpm;
    // Favor everyday dance tempos, so half and double speed lose ties
    const usual = Math.exp(-0.5 * (Math.log2(bpm / 122) / 0.6) ** 2);
    const value = (at(lag) + at(lag * 2) + at(lag * 4)) * usual;
    if (value > score) {
      score = value;
      rough = bpm;
    }
  }

  // Off-beat hats can pull the rough tempo to 2/3 or 4/3 of the real one. The kick drum settles it
  // Broken beats put some kicks halfway between beats, so double the tempo counts too
  const kickStrength = (tempo: number) => {
    let strongest = 0;
    for (let bpm = tempo * 0.99; bpm <= tempo * 1.01; bpm += 0.05) {
      strongest = Math.max(strongest, pulse(bass, rate, bpm).power, pulse(bass, rate, bpm * 2).power);
    }
    return strongest;
  };
  let needed = kickStrength(rough) * 2;
  const first = rough;
  for (const factor of [1.5, 4 / 3, 0.75, 2 / 3]) {
    const tempo = first * factor;
    if (tempo < MIN_BPM || tempo > MAX_BPM) continue;
    const strength = kickStrength(tempo);
    if (strength > needed) {
      needed = strength;
      rough = tempo;
    }
  }

  // 2. Exact tempo: the pulse that stays in step over the whole song
  best = { power: 0, bpm: rough };
  for (let bpm = rough * 0.98; bpm <= rough * 1.02; bpm += 0.01) {
    const { power } = pulse(mixed, rate, bpm);
    if (power > best.power) best = { power, bpm };
  }
  const whole = Math.round(best.bpm);
  best.bpm = Math.abs(best.bpm - whole) < 0.05 ? whole : best.bpm;
  }
  const bpm = Math.round(best.bpm * 100) / 100;

  // 3. Where the beats fall: follow the kick drum when there is one
  // The loudest low hits are the kick drum, so softer off-beat bass notes do not move the beat
  const kick = pulse(punch, rate, best.bpm);
  const total = punch.reduce((sum, v) => sum + v, 0);
  const angle = total > 0 && kick.power > total * 0.2 ? kick.angle : pulse(full, rate, best.bpm).angle;
  const beat = 60 / best.bpm;
  // A frame reports a hit half a frame after it starts, on average
  const offset = ((((angle / (2 * Math.PI)) * beat - 0.0025) % beat) + beat) % beat;
  return { bpm, offset, ...findBars(samples, sampleRate, 60 / bpm, offset, range.start), ...range };
}

const cache = new WeakMap<AudioBuffer, { locked: number; grid: BeatGrid }>();

export function gridFor(track: Track): BeatGrid {
  const buffer = track.audioBuffer;
  if (!buffer) return { bpm: track.bpm, offset: 0, bar: 0, phrase: 0, start: 0, end: track.duration };
  const locked = track.bpmLocked ? track.bpm : 0;
  let saved = cache.get(buffer);
  if (!saved || saved.locked !== locked) {
    saved = { locked, grid: findBeatGrid(buffer.getChannelData(0), buffer.sampleRate, track.bpm, locked > 0) };
    cache.set(buffer, saved);
  }
  return saved.grid;
}

/** How far into the current beat a time is, from 0 to 1 */
export function beatPhase(grid: BeatGrid, time: number) {
  const beats = (time - grid.offset) / (60 / grid.bpm);
  return beats - Math.floor(beats);
}
