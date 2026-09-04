/**
 * LAZZYDJ - Intelligent Smart Random Automix Queue Generator
 * 
 * Generates an intelligently randomized playlist queue that avoids naive random playback.
 * 
 * Rules:
 * 1. Never repeats the current playing track as the immediate next track.
 * 2. Starts from a shuffled candidate pool.
 * 3. Evaluates compatibility using:
 *    - BPM difference & half/double tempo ratio
 *    - Camelot harmonic key compatibility (Mixed In Key wheel)
 *    - Genre compatibility & taxonomy distance
 *    - Energy profile matching (calm -> intense)
 * 4. Selects candidates using weighted randomness (roulette wheel), ensuring variety
 *    while remaining musically harmonic and natural.
 * 5. Safe fallback: if no ideal candidate exists, selects the safest fallback
 *    without crashing or breaking audio flow.
 * 6. Non-mutating: does not modify the source library or original playlist array.
 */

import { Track } from '../types';
import { scoreGenreCompatibility, matchEnergyProfiles } from './genreAnalysis';
import { scoreCompatibility } from '../audio/harmonicMixing';

/**
 * Calculates a composite musical compatibility score between 0 and 100
 * for two tracks.
 */
export function scoreTrackCompatibility(outgoing: Track, incoming: Track): {
  compositeScore: number;
  genreScore: number;
  keyScore: number;
  bpmScore: number;
  energyScore: number;
} {
  // 1. Genre Compatibility (0 - 100)
  let genreScore = 50;
  if (outgoing.genre && incoming.genre) {
    genreScore = scoreGenreCompatibility(outgoing.genre, incoming.genre);
  }

  // 2. Camelot / Harmonic Key Compatibility (20 - 100)
  let keyScore = 20;
  const outKey = outgoing.camelotKey || outgoing.key;
  const inKey = incoming.camelotKey || incoming.key;
  if (outKey && inKey) {
    keyScore = scoreCompatibility(outKey, inKey);
  }

  // 3. Energy Profile Match (0 - 100)
  const energyScore = matchEnergyProfiles(
    outgoing.energy ?? 0.7,
    incoming.energy ?? 0.7
  );

  // 4. BPM Proximity with half/double tempo allowance (10 - 100)
  let bpmScore = 30;
  if (outgoing.bpm > 0 && incoming.bpm > 0) {
    const directDiff = Math.abs(outgoing.bpm - incoming.bpm) / outgoing.bpm;
    if (directDiff <= 0.04) {
      bpmScore = 100; // within 4% pitch shift
    } else if (directDiff <= 0.08) {
      bpmScore = 85;
    } else if (directDiff <= 0.15) {
      bpmScore = 70;
    } else if (directDiff <= 0.20) {
      bpmScore = 50;
    } else {
      // Check half-time / double-time (e.g. 70 bpm vs 140 bpm)
      const halfDiff = Math.abs(outgoing.bpm * 0.5 - incoming.bpm) / (outgoing.bpm * 0.5);
      const doubleDiff = Math.abs(outgoing.bpm * 2 - incoming.bpm) / (outgoing.bpm * 2);
      if (halfDiff <= 0.06 || doubleDiff <= 0.06) {
        bpmScore = 75;
      } else {
        bpmScore = Math.max(10, Math.round(100 - directDiff * 250));
      }
    }
  }

  // Multi-criteria weighting: Genre 35%, Harmonic Key 30%, BPM 20%, Energy 15%
  const compositeScore = Math.round(
    genreScore * 0.35 +
    keyScore * 0.30 +
    bpmScore * 0.20 +
    energyScore * 0.15
  );

  return {
    compositeScore,
    genreScore,
    keyScore,
    bpmScore,
    energyScore,
  };
}

/**
 * Generates an intelligent, weighted-random playlist queue for Automix.
 * 
 * @param availableTracks Usable tracks from active crate/library
 * @param currentPlayingTrack The currently active track (prevented from immediately repeating)
 * @returns Reordered array of tracks for automixing
 */
export function generateSmartRandomQueue(
  availableTracks: Track[],
  currentPlayingTrack?: Track | null
): Track[] {
  if (!availableTracks || availableTracks.length === 0) return [];
  if (availableTracks.length === 1) return [...availableTracks];

  // Filter to valid analyzed tracks (valid duration and bpm)
  const pool = availableTracks.filter((t) => t && t.bpm > 0 && t.duration > 0);
  if (pool.length === 0) return [];
  if (pool.length === 1) return [...pool];

  // Work on a mutable copy
  const remaining = [...pool];
  const queue: Track[] = [];

  // Anchor selection:
  // If a track is currently playing, set it as anchor and exclude it from remaining pool
  // so it does NOT repeat as the immediate next track.
  let prevTrack: Track;
  if (currentPlayingTrack) {
    const idx = remaining.findIndex((t) => t.id === currentPlayingTrack.id);
    if (idx !== -1) {
      remaining.splice(idx, 1);
    }
    prevTrack = currentPlayingTrack;
  } else {
    // Pick an initial track at random from the pool
    const initialIdx = Math.floor(Math.random() * remaining.length);
    prevTrack = remaining.splice(initialIdx, 1)[0];
    queue.push(prevTrack);
  }

  // Sequentially build the queue selecting musically compatible candidates via weighted randomness
  while (remaining.length > 0) {
    // Score all remaining candidates against the current track
    const scoredCandidates = remaining.map((candidate, origIdx) => {
      const { compositeScore } = scoreTrackCompatibility(prevTrack, candidate);
      return {
        origIdx,
        candidate,
        score: compositeScore,
      };
    });

    // Sort descending by score
    scoredCandidates.sort((a, b) => b.score - a.score);

    // Take top candidate window (up to 3, or all if <= 3) for weighted random selection
    const topCount = Math.min(3, scoredCandidates.length);
    const topCandidates = scoredCandidates.slice(0, topCount);

    // Apply quadratic weighting (score^2) to strongly prefer higher scores while preserving unpredictability
    const weights = topCandidates.map((c) => Math.max(10, Math.pow(c.score, 2)));
    const totalWeight = weights.reduce((acc, w) => acc + w, 0);
    let rand = Math.random() * totalWeight;

    let chosen = topCandidates[0];
    for (let i = 0; i < topCandidates.length; i++) {
      if (rand <= weights[i]) {
        chosen = topCandidates[i];
        break;
      }
      rand -= weights[i];
    }

    // Add chosen track to queue
    queue.push(chosen.candidate);
    prevTrack = chosen.candidate;

    // Remove chosen track from remaining pool
    remaining.splice(chosen.origIdx, 1);
  }

  return queue;
}
