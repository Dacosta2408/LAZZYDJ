// Decides where a mix starts and ends so both songs stay in step, bar for bar.
import type { BeatGrid } from './beatGrid';

const barLength = (grid: BeatGrid) => 240 / grid.bpm;

/** The first bar line at or after a time */
export function nextBar(grid: BeatGrid, time: number) {
  const bar = barLength(grid);
  return grid.bar + Math.ceil((time - grid.bar) / bar - 0.01) * bar;
}

/** Where the next song comes in: its first full bar, skipping any silence */
export function entryPoint(grid: BeatGrid) {
  return Math.max(0, nextBar(grid, grid.start - 0.05));
}

/**
 * The stretch of the playing song used for the mix, in its own seconds.
 * It starts on a 4-bar line and is finished by the time the sound ends, give or take a bar.
 */
export function planMix(grid: BeatGrid, now: number, bars: number) {
  const bar = barLength(grid);
  // Never spend more than about a third of a song mixing
  while (bars > 4 && bars * bar > (grid.end - grid.start) * 0.35) bars /= 2;
  const latest = grid.end - bars * bar;
  let start = grid.phrase + Math.floor((latest - grid.phrase) / (4 * bar) + 0.25) * 4 * bar;
  let length = bars * bar;
  if (start < now) {
    // Already past it: begin on the next bar with what is left
    start = nextBar(grid, now);
    const left = Math.floor((grid.end - start) / bar + 0.02);
    if (left < 1) start = now;
    length = left < 1 ? Math.max(0.5, grid.end - now) : Math.min(bars, left) * bar;
  }
  return { start, length };
}
