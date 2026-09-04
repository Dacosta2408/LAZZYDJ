/**
 * LAZZYDJ Harmonic Mixing & Camelot Wheel Unit Test Suite
 * 
 * Validates all required scenarios:
 * 1. Camelot Wheel encoding (24 keys: 12 minor 1A-12A, 12 major 1B-12B)
 * 2. Key conversion functions (keyToCamelot, camelotToKey) with enharmonics & alternate syntax
 * 3. Exact DJ compatibility scoring (100, 80, 70, 60, 20)
 * 4. Harmonic next-key suggestions and descending score ranking
 * 5. Shortest-path modulation route planning (e.g. 5A -> 6A -> 7A -> 8A, circular 12->1 wrapping)
 * 6. Playlist harmonic sorting and transition analysis
 */

import {
  CAMELOT_WHEEL,
  keyToCamelot,
  camelotToKey,
  scoreCompatibility,
  suggestCompatibleKeys,
  planKeyModulation,
  sortPlaylistHarmonically,
  analyzePlaylistHarmonicFlow,
  describeHarmonicTransition,
} from './harmonicMixing';
import type { Track } from '../types';

export interface UnitTestResult {
  name: string;
  passed: boolean;
  message?: string;
  durationMs?: number;
}

export interface UnitTestSuiteSummary {
  total: number;
  passed: number;
  results: UnitTestResult[];
}

export function runHarmonicMixingUnitTests(): UnitTestSuiteSummary {
  const results: UnitTestResult[] = [];

  function assert(name: string, condition: boolean, failMessage = 'Assertion failed'): void {
    const t0 = performance.now();
    results.push({
      name,
      passed: Boolean(condition),
      message: condition ? undefined : failMessage,
      durationMs: Math.round((performance.now() - t0) * 100) / 100,
    });
  }

  // ==========================================================================
  // Test 1: Camelot Wheel Data Structure Completeness
  // ==========================================================================
  const allKeys = Object.keys(CAMELOT_WHEEL);
  assert(
    'Camelot Wheel contains all 24 keys (12 Minor 1A-12A and 12 Major 1B-12B)',
    allKeys.length === 24 &&
      allKeys.filter((k) => k.endsWith('A')).length === 12 &&
      allKeys.filter((k) => k.endsWith('B')).length === 12,
    `Expected 24 keys (12 A and 12 B), got ${allKeys.length}`
  );

  const key8A = CAMELOT_WHEEL['8A'];
  assert(
    'Camelot 8A is encoded as A minor with adjacent keys 7A, 9A, and relative 8B',
    key8A.musicalKey === 'Am' &&
      key8A.hour === 8 &&
      key8A.mode === 'A' &&
      key8A.adjacent.minusOne === '7A' &&
      key8A.adjacent.plusOne === '9A' &&
      key8A.adjacent.relative === '8B',
    `8A metadata mismatch: ${JSON.stringify(key8A)}`
  );

  const key8B = CAMELOT_WHEEL['8B'];
  assert(
    'Camelot 8B is encoded as C major with adjacent keys 7B, 9B, and relative 8A',
    key8B.musicalKey === 'C' &&
      key8B.hour === 8 &&
      key8B.mode === 'B' &&
      key8B.adjacent.minusOne === '7B' &&
      key8B.adjacent.plusOne === '9B' &&
      key8B.adjacent.relative === '8A',
    `8B metadata mismatch: ${JSON.stringify(key8B)}`
  );

  // ==========================================================================
  // Test 2: keyToCamelot Conversions
  // ==========================================================================
  assert(
    'keyToCamelot converts standard minor keys ("Am", "Em", "Dm", "Cm")',
    keyToCamelot('Am') === '8A' &&
      keyToCamelot('Em') === '9A' &&
      keyToCamelot('Dm') === '7A' &&
      keyToCamelot('Cm') === '5A',
    `Standard minor conversions failed: Am=${keyToCamelot('Am')}, Em=${keyToCamelot('Em')}`
  );

  assert(
    'keyToCamelot converts standard major keys ("C", "G", "F", "D", "Eb")',
    keyToCamelot('C') === '8B' &&
      keyToCamelot('G') === '9B' &&
      keyToCamelot('F') === '7B' &&
      keyToCamelot('D') === '10B' &&
      keyToCamelot('Eb') === '5B',
    `Standard major conversions failed: C=${keyToCamelot('C')}, G=${keyToCamelot('G')}`
  );

  assert(
    'keyToCamelot handles full names ("A minor", "C major", "F# minor", "Eb major")',
    keyToCamelot('A minor') === '8A' &&
      keyToCamelot('C major') === '8B' &&
      keyToCamelot('F# minor') === '11A' &&
      keyToCamelot('Eb major') === '5B',
    `Full name conversions failed: "A minor"=${keyToCamelot('A minor')}`
  );

  assert(
    'keyToCamelot handles enharmonics (Abm/G#m, C#/Db, Bb/A#, Ebm/D#m)',
    keyToCamelot('Abm') === '1A' &&
      keyToCamelot('G#m') === '1A' &&
      keyToCamelot('Db') === '3B' &&
      keyToCamelot('C#') === '3B' &&
      keyToCamelot('Bb') === '6B' &&
      keyToCamelot('A#') === '6B' &&
      keyToCamelot('Ebm') === '2A' &&
      keyToCamelot('D#m') === '2A',
    `Enharmonic conversions failed`
  );

  assert(
    'keyToCamelot accepts already valid Camelot codes ("8A", "A8", "12B", "b12")',
    keyToCamelot('8A') === '8A' &&
      keyToCamelot('A8') === '8A' &&
      keyToCamelot('12B') === '12B' &&
      keyToCamelot('b12') === '12B',
    `Camelot self-normalization failed`
  );

  // ==========================================================================
  // Test 3: camelotToKey Conversions
  // ==========================================================================
  assert(
    'camelotToKey converts standard codes ("8A" -> "Am", "8B" -> "C", "1A" -> "G#m", "1B" -> "B")',
    camelotToKey('8A') === 'Am' &&
      camelotToKey('8B') === 'C' &&
      camelotToKey('1A') === 'G#m' &&
      camelotToKey('1B') === 'B',
    `camelotToKey basic failed: 8A=${camelotToKey('8A')}, 8B=${camelotToKey('8B')}`
  );

  assert(
    'camelotToKey accepts alternate formats ("A8" -> "Am", "B12" -> "E")',
    camelotToKey('A8') === 'Am' && camelotToKey('B12') === 'E',
    `camelotToKey alternate syntax failed: A8=${camelotToKey('A8')}, B12=${camelotToKey('B12')}`
  );

  // ==========================================================================
  // Test 4: Compatibility Scoring Scenarios
  // ==========================================================================

  // Scenario 1: Perfect Match (Score: 100)
  assert(
    'Compatibility: Perfect match (same key) yields score 100',
    scoreCompatibility('8A', '8A') === 100 &&
      scoreCompatibility('8B', '8B') === 100 &&
      scoreCompatibility('1A', '1A') === 100 &&
      scoreCompatibility('Am', 'Am') === 100,
    `Perfect match failed: 8A->8A=${scoreCompatibility('8A', '8A')}`
  );

  // Scenario 2: Compatible ±1 hour same row (Score: 80)
  assert(
    'Compatibility: ±1 hour on wheel in same row yields score 80 (8A to 9A, 8A to 7A)',
    scoreCompatibility('8A', '9A') === 80 &&
      scoreCompatibility('8A', '7A') === 80 &&
      scoreCompatibility('8B', '9B') === 80 &&
      scoreCompatibility('8B', '7B') === 80,
    `±1 hour failed: 8A->9A=${scoreCompatibility('8A', '9A')}`
  );

  // Scenario 2b: Circular boundary wrap at 12 to 1 (Score: 80)
  assert(
    'Compatibility: Circular wrap across 12 and 1 yields score 80 (12A <-> 1A, 12B <-> 1B)',
    scoreCompatibility('12A', '1A') === 80 &&
      scoreCompatibility('1A', '12A') === 80 &&
      scoreCompatibility('12B', '1B') === 80 &&
      scoreCompatibility('1B', '12B') === 80,
    `Circular wrap 12 <-> 1 failed: 12A->1A=${scoreCompatibility('12A', '1A')}`
  );

  // Scenario 3: Relative major/minor (Score: 70)
  assert(
    'Compatibility: Relative major/minor (same number, A <-> B) yields score 70',
    scoreCompatibility('8A', '8B') === 70 &&
      scoreCompatibility('8B', '8A') === 70 &&
      scoreCompatibility('1A', '1B') === 70 &&
      scoreCompatibility('12A', '12B') === 70,
    `Relative major/minor failed: 8A->8B=${scoreCompatibility('8A', '8B')}`
  );

  // Scenario 4: Compatible ±2 hours same row (Score: 60)
  assert(
    'Compatibility: ±2 hours on wheel in same row yields score 60 (8A to 10A, 8A to 6A)',
    scoreCompatibility('8A', '10A') === 60 &&
      scoreCompatibility('8A', '6A') === 60 &&
      scoreCompatibility('8B', '10B') === 60 &&
      scoreCompatibility('8B', '6B') === 60 &&
      scoreCompatibility('12A', '2A') === 60 &&
      scoreCompatibility('1A', '11A') === 60,
    `±2 hours failed: 8A->10A=${scoreCompatibility('8A', '10A')}`
  );

  // Scenario 5: Incompatible >2 hours or different rows with distance (Score: 20)
  assert(
    'Compatibility: Incompatible (>2 hours or different rows) yields score 20',
    scoreCompatibility('8A', '4A') === 20 &&
      scoreCompatibility('8A', '3B') === 20 &&
      scoreCompatibility('8A', '11B') === 20 &&
      scoreCompatibility('8A', '5B') === 20 &&
      scoreCompatibility('1A', '7A') === 20,
    `Incompatible failed: 8A->4A=${scoreCompatibility('8A', '4A')}, 8A->3B=${scoreCompatibility('8A', '3B')}`
  );

  // ==========================================================================
  // Test 5: suggestCompatibleKeys
  // ==========================================================================
  const libraryKeys = ['3B', '8A', '10A', '9A', '8B', '4A', '7A', '6A'];
  const suggestions = suggestCompatibleKeys('8A', libraryKeys);

  assert(
    'suggestCompatibleKeys returns keys sorted strictly by compatibility score descending',
    suggestions.length === 8 &&
      suggestions[0].camelot === '8A' &&
      suggestions[0].score === 100 &&
      (suggestions[1].score === 80 && suggestions[2].score === 80) &&
      suggestions.find((s) => s.camelot === '8B')?.score === 70 &&
      suggestions.find((s) => s.camelot === '10A')?.score === 60 &&
      suggestions[suggestions.length - 1].score === 20,
    `Suggestions ordering failed: ${JSON.stringify(suggestions)}`
  );

  // ==========================================================================
  // Test 6: planKeyModulation
  // ==========================================================================
  // Same key
  assert(
    'planKeyModulation returns single element for identical key ("8A" -> "8A")',
    JSON.stringify(planKeyModulation('8A', '8A')) === JSON.stringify(['8A']),
    `Same key modulation failed: ${JSON.stringify(planKeyModulation('8A', '8A'))}`
  );

  // Multi-step modulation (5A to 8A)
  const path5to8 = planKeyModulation('5A', '8A');
  assert(
    'planKeyModulation correctly finds 5A -> 6A -> 7A -> 8A',
    JSON.stringify(path5to8) === JSON.stringify(['5A', '6A', '7A', '8A']),
    `5A -> 8A path mismatch: ${JSON.stringify(path5to8)}`
  );

  // Reverse direction (8A to 5A)
  const path8to5 = planKeyModulation('8A', '5A');
  assert(
    'planKeyModulation correctly finds counter-clockwise path 8A -> 7A -> 6A -> 5A',
    JSON.stringify(path8to5) === JSON.stringify(['8A', '7A', '6A', '5A']),
    `8A -> 5A path mismatch: ${JSON.stringify(path8to5)}`
  );

  // Circular 12-to-1 wrap (11A to 2A)
  const pathWrap = planKeyModulation('11A', '2A');
  assert(
    'planKeyModulation wraps across 12-to-1 boundary (11A -> 12A -> 1A -> 2A)',
    JSON.stringify(pathWrap) === JSON.stringify(['11A', '12A', '1A', '2A']),
    `11A -> 2A path mismatch: ${JSON.stringify(pathWrap)}`
  );

  // Relative major/minor modulation (8A to 8B)
  const pathRel = planKeyModulation('8A', '8B');
  assert(
    'planKeyModulation smoothly switches modes between relative major/minor (8A -> 8B)',
    JSON.stringify(pathRel) === JSON.stringify(['8A', '8B']),
    `8A -> 8B path mismatch: ${JSON.stringify(pathRel)}`
  );

  // Cross-mode multi-step modulation (5A to 8B)
  const pathCross = planKeyModulation('5A', '8B');
  assert(
    'planKeyModulation connects cross-mode keys with minimal harmonic distance (5A to 8B)',
    pathCross.length === 5 &&
      pathCross[0] === '5A' &&
      pathCross[pathCross.length - 1] === '8B',
    `5A -> 8B path mismatch: ${JSON.stringify(pathCross)}`
  );

  // ==========================================================================
  // Test 7: Playlist Sorting & Transition Analysis Integration
  // ==========================================================================
  const dummyTracks: Track[] = [
    { id: 't1', title: 'Deep Beat', artist: 'DJ Alpha', duration: 300, bpm: 124, key: 'Am', camelotKey: '8A', genre: 'House', source: 'demo', waveformData: [] },
    { id: 't2', title: 'Sunlight', artist: 'DJ Beta', duration: 290, bpm: 125, key: 'C', camelotKey: '8B', genre: 'House', source: 'demo', waveformData: [] },
    { id: 't3', title: 'Solar Flare', artist: 'DJ Gamma', duration: 280, bpm: 125, key: 'G', camelotKey: '9B', genre: 'House', source: 'demo', waveformData: [] },
    { id: 't4', title: 'Acid Rain', artist: 'DJ Delta', duration: 310, bpm: 126, key: 'D', camelotKey: '10B', genre: 'Techno', source: 'demo', waveformData: [] },
    { id: 't5', title: 'Morning Light', artist: 'DJ Epsilon', duration: 305, bpm: 126, key: 'A', camelotKey: '11B', genre: 'House', source: 'demo', waveformData: [] },
  ];

  const sortedTracks = sortPlaylistHarmonically(dummyTracks, { startingPoint: 't1' });
  assert(
    'sortPlaylistHarmonically places requested track at head and sorts for harmonic continuity',
    sortedTracks.length === 5 && sortedTracks[0].id === 't1',
    `Harmonic sort failed: ${sortedTracks.map((t) => t.camelotKey).join(' -> ')}`
  );

  const flow = analyzePlaylistHarmonicFlow(sortedTracks);
  assert(
    'analyzePlaylistHarmonicFlow evaluates each consecutive transition with compatibility >= 60',
    flow.length === 4 && flow.every((t) => t.isHarmonicallyCompatible && t.score >= 60),
    `Some sorted transitions were incompatible: ${JSON.stringify(flow.map((f) => ({ from: f.fromCamelot, to: f.toCamelot, score: f.score })))}`
  );

  const passedCount = results.filter((r) => r.passed).length;
  return {
    total: results.length,
    passed: passedCount,
    results,
  };
}
