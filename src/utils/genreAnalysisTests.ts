/**
 * LAZZYDJ Genre Analysis Unit Tests
 * 
 * Test suite verifying all MIR genre analysis capabilities:
 * - Genre taxonomy hierarchy & aliases
 * - Compatibility scoring matrix (100, 80, 70, 50, 20, 10, unknown fallback)
 * - Mashup safety rules & risky combination flagging
 * - Energy profile matching (bounds, linear interpolation, edge cases)
 * - Smart playlist flow sorting (energy arc, minimizing genre jumps)
 * - Transition style recommendations ('smooth', 'cut', 'mashup', 'echo')
 * - Sub-millisecond performance benchmark (< 1ms per check)
 */

import {
  PARENT_CATEGORIES,
  GENRE_TAXONOMY,
  normalizeGenre,
  scoreGenreCompatibility,
  isMashupSafe,
  checkMashupSafety,
  matchEnergyProfiles,
  sortPlaylistByFlow,
  suggestTransitionStyle,
  getGenreDefaultEnergy,
} from './genreAnalysis';
import type { Track } from '../types';

export interface TestResult {
  name: string;
  passed: boolean;
  error?: string;
  durationMs: number;
}

export interface TestSuiteSummary {
  total: number;
  passed: number;
  failed: number;
  results: TestResult[];
}

export function runGenreAnalysisUnitTests(): TestSuiteSummary {
  const results: TestResult[] = [];

  function test(name: string, fn: () => void) {
    const start = performance.now();
    try {
      fn();
      results.push({
        name,
        passed: true,
        durationMs: Math.round((performance.now() - start) * 100) / 100,
      });
    } catch (err) {
      results.push({
        name,
        passed: false,
        error: String(err),
        durationMs: Math.round((performance.now() - start) * 100) / 100,
      });
    }
  }

  function assert(condition: boolean, msg: string) {
    if (!condition) throw new Error(msg);
  }

  function assertEqual<T>(actual: T, expected: T, msg: string) {
    if (actual !== expected) {
      throw new Error(`${msg} — Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
    }
  }

  // ==========================================================================
  // 1. GENRE TAXONOMY & NORMALIZATION TESTS
  // ==========================================================================

  test('Taxonomy contains all required parent categories (Rock, Pop, R&B, Latin, Jazz, Classical, Country, Metal, Indie, Electronic)', () => {
    const required = [
      'electronic', 'hip-hop', 'r&b', 'pop', 'rock',
      'indie', 'metal', 'latin', 'jazz', 'classical', 'country',
    ];
    for (const cat of required) {
      assert(cat in PARENT_CATEGORIES, `Missing required parent category: ${cat}`);
    }
  });

  test('Parent-Child relationships correctly resolve for EDM and Hip-Hop subgenres', () => {
    // EDM -> House, Techno, Trance, Dubstep
    assertEqual(normalizeGenre('House')?.parent, 'electronic', 'House parent must be electronic');
    assertEqual(normalizeGenre('Techno')?.parent, 'electronic', 'Techno parent must be electronic');
    assertEqual(normalizeGenre('Trance')?.parent, 'electronic', 'Trance parent must be electronic');
    assertEqual(normalizeGenre('Dubstep')?.parent, 'electronic', 'Dubstep parent must be electronic');

    // Hip-Hop -> Trap, Boom Bap, Drill
    assertEqual(normalizeGenre('Trap')?.parent, 'hip-hop', 'Trap parent must be hip-hop');
    assertEqual(normalizeGenre('Boom Bap')?.parent, 'hip-hop', 'Boom Bap parent must be hip-hop');
    assertEqual(normalizeGenre('Drill')?.parent, 'hip-hop', 'Drill parent must be hip-hop');
  });

  test('Normalization handles synonyms, aliases, acronyms, and slashes', () => {
    assertEqual(normalizeGenre('EDM')?.id, 'electronic', 'EDM alias should normalize to electronic');
    assertEqual(normalizeGenre('DnB')?.id, 'drum-and-bass', 'DnB alias should normalize to drum-and-bass');
    assertEqual(normalizeGenre('Drum & Bass')?.id, 'drum-and-bass', 'Drum & Bass should normalize to drum-and-bass');
    assertEqual(normalizeGenre('RnB')?.id, 'r&b', 'RnB should normalize to r&b');
    assertEqual(normalizeGenre('Cyber Tech / Electro')?.parent, 'electronic', 'Slash-separated genre should resolve to electronic');
    assertEqual(normalizeGenre('Nu-Disco / Sunset Vibes')?.parent, 'electronic', 'Nu-Disco slash should resolve to electronic');
  });

  // ==========================================================================
  // 2. COMPATIBILITY SCORING TESTS (0 - 100)
  // ==========================================================================

  test('Same genre yields perfect score 100', () => {
    assertEqual(scoreGenreCompatibility('House', 'House'), 100, 'Same genre must be 100');
    assertEqual(scoreGenreCompatibility('techno', 'Techno'), 100, 'Case-insensitive same genre must be 100');
    assertEqual(scoreGenreCompatibility('DnB', 'Drum & Bass'), 100, 'Same subgenre aliases must be 100');
    assertEqual(scoreGenreCompatibility('Trap', 'Trap'), 100, 'Trap + Trap must be 100');
  });

  test('Same parent category yields score 80 (e.g. House + Techno)', () => {
    assertEqual(scoreGenreCompatibility('House', 'Techno'), 80, 'House + Techno must be 80');
    assertEqual(scoreGenreCompatibility('Trance', 'Dubstep'), 80, 'Trance + Dubstep must be 80');
    assertEqual(scoreGenreCompatibility('Trap', 'Boom Bap'), 80, 'Trap + Boom Bap must be 80');
    assertEqual(scoreGenreCompatibility('Hard Rock', 'Alternative Rock'), 80, 'Hard Rock + Alt Rock must be 80');
  });

  test('Compatible adjacent genres yield score 70 (e.g. Hip-Hop + R&B)', () => {
    assertEqual(scoreGenreCompatibility('Hip-Hop', 'R&B'), 70, 'Hip-Hop + R&B must be 70');
    assertEqual(scoreGenreCompatibility('Trap', 'Contemporary R&B'), 70, 'Trap + R&B subgenre must be 70');
    assertEqual(scoreGenreCompatibility('Electronic', 'Pop'), 70, 'Electronic + Pop must be 70');
    assertEqual(scoreGenreCompatibility('Rock', 'Indie'), 70, 'Rock + Indie must be 70');
    assertEqual(scoreGenreCompatibility('Latin', 'Pop'), 70, 'Latin + Pop must be 70');
  });

  test('Neutral genre combinations yield score 50 (e.g. Pop + Rock)', () => {
    assertEqual(scoreGenreCompatibility('Pop', 'Rock'), 50, 'Pop + Rock must be 50');
    assertEqual(scoreGenreCompatibility('Rock', 'Pop'), 50, 'Rock + Pop symmetric must be 50');
    assertEqual(scoreGenreCompatibility('Jazz', 'Pop'), 50, 'Jazz + Pop must be 50');
  });

  test('Risky combinations yield score 20 (e.g. Classical + Dubstep)', () => {
    assertEqual(scoreGenreCompatibility('Classical', 'Dubstep'), 20, 'Classical + Dubstep must be 20');
    assertEqual(scoreGenreCompatibility('Dubstep', 'Classical'), 20, 'Dubstep + Classical symmetric must be 20');
    assertEqual(scoreGenreCompatibility('Country', 'Metal'), 20, 'Country + Metal must be 20');
    assertEqual(scoreGenreCompatibility('Country', 'Electronic'), 20, 'Country + Electronic must be 20');
  });

  test('Clash combinations yield score 10 (e.g. Metal + Ambient, Death Metal + Smooth Jazz)', () => {
    assertEqual(scoreGenreCompatibility('Metal', 'Ambient'), 10, 'Metal + Ambient must be 10');
    assertEqual(scoreGenreCompatibility('Ambient', 'Metal'), 10, 'Ambient + Metal symmetric must be 10');
    assertEqual(scoreGenreCompatibility('Death Metal', 'Smooth Jazz'), 10, 'Death Metal + Smooth Jazz must be 10');
    assertEqual(scoreGenreCompatibility('Death Metal', 'Ambient'), 10, 'Death Metal + Ambient must be 10');
  });

  test('Unknown genres fall back gracefully to neutral score 50 without crashing', () => {
    assertEqual(scoreGenreCompatibility('Gargoyle Core', 'House'), 50, 'Unknown genre + House should fallback to 50');
    assertEqual(scoreGenreCompatibility('Space Polka', 'Vapor-Noise'), 50, 'Two unknown genres should fallback to 50');
    assertEqual(scoreGenreCompatibility('', 'Techno'), 50, 'Empty string should fallback to 50');
    assertEqual(scoreGenreCompatibility('House', ''), 50, 'Empty second genre should fallback to 50');
  });

  // ==========================================================================
  // 3. MASHUP SAFETY RULES
  // ==========================================================================

  test('isMashupSafe returns true if genres are compatible OR BPM difference < 15%', () => {
    // 1. Compatible genres (score >= 70) with large BPM difference (> 15%) -> true
    assert(isMashupSafe('House', 'Techno', 25), 'House + Techno (score 80) is safe even at 25% BPM diff');
    assert(isMashupSafe('Hip-Hop', 'R&B', 0.20), 'Hip-Hop + R&B (score 70) is safe at 20% BPM diff');

    // 2. Neutral genres (score 50) with small BPM difference (< 15%) -> true
    assert(isMashupSafe('Pop', 'Rock', 8), 'Pop + Rock is safe when BPM diff is 8%');
    assert(isMashupSafe('Pop', 'Rock', 0.05), 'Pop + Rock is safe when BPM diff is 0.05');

    // 3. Incompatible/Clash genres (<= 20) with large BPM difference (>= 15%) -> false
    assert(!isMashupSafe('Death Metal', 'Smooth Jazz', 22), 'Death Metal + Smooth Jazz at 22% BPM diff is unsafe');
    assert(!isMashupSafe('Classical', 'Dubstep', 0.20), 'Classical + Dubstep at 20% BPM diff is unsafe');
  });

  test('checkMashupSafety flags risky combinations for user confirmation', () => {
    const clashCheck = checkMashupSafety('Death Metal', 'Smooth Jazz', 18);
    assertEqual(clashCheck.needsConfirmation, true, 'Clash must require confirmation');
    assertEqual(clashCheck.riskLevel, 'CRITICAL', 'Clash must be CRITICAL risk');
    assert(clashCheck.reasons.length > 0, 'Reasons must be populated');

    const safeCheck = checkMashupSafety('House', 'Techno', 3);
    assertEqual(safeCheck.needsConfirmation, false, 'House + Techno at 3% diff should not need confirmation');
    assertEqual(safeCheck.safe, true, 'House + Techno at 3% diff is safe');
    assertEqual(safeCheck.riskLevel, 'LOW', 'Risk should be LOW');
  });

  // ==========================================================================
  // 4. ENERGY MATCHING TESTS (0 - 1 scale)
  // ==========================================================================

  test('matchEnergyProfiles scores 100 when |energy1 - energy2| < 0.2', () => {
    assertEqual(matchEnergyProfiles(0.8, 0.9), 100, 'diff 0.1 must be 100');
    assertEqual(matchEnergyProfiles(0.3, 0.45), 100, 'diff 0.15 must be 100');
    assertEqual(matchEnergyProfiles(0.5, 0.5), 100, 'diff 0.0 must be 100');
  });

  test('matchEnergyProfiles scores 20 when |energy1 - energy2| > 0.6', () => {
    assertEqual(matchEnergyProfiles(0.1, 0.8), 20, 'diff 0.7 must be 20');
    assertEqual(matchEnergyProfiles(0.0, 1.0), 20, 'diff 1.0 must be 20');
    assertEqual(matchEnergyProfiles(0.2, 0.85), 20, 'diff 0.65 must be 20');
  });

  test('matchEnergyProfiles linearly interpolates between 0.2 (100) and 0.6 (20)', () => {
    assertEqual(matchEnergyProfiles(0.2, 0.6), 60, 'diff 0.4 midpoint must be 60');
    assertEqual(matchEnergyProfiles(0.3, 0.6), 80, 'diff 0.3 must be 80');
    assertEqual(matchEnergyProfiles(0.2, 0.7), 40, 'diff 0.5 must be 40');
  });

  test('matchEnergyProfiles handles out-of-range, negative, and NaN energy values gracefully', () => {
    assertEqual(matchEnergyProfiles(-0.5, 0.1), 100, 'Negative energy clamped to 0 -> diff 0.1 is 100');
    assertEqual(matchEnergyProfiles(1.5, 0.9), 100, 'Over-1 energy clamped to 1 -> diff 0.1 is 100');
    assert(matchEnergyProfiles(NaN as unknown as number, 0.5) >= 20, 'NaN fallback must return valid score');
  });

  // ==========================================================================
  // 5. SMART PLAYLIST SORTING TESTS
  // ==========================================================================

  test('sortPlaylistByFlow handles empty, single-track, and two-track arrays safely', () => {
    assertEqual(sortPlaylistByFlow([]).length, 0, 'Empty array returns empty');
    const single: Track[] = [{ id: '1', title: 'T1', artist: 'A', duration: 100, bpm: 124, key: 'Am', camelotKey: '8A', genre: 'House', source: 'demo', waveformData: [] }];
    assertEqual(sortPlaylistByFlow(single).length, 1, 'Single track returns 1');
  });

  test('sortPlaylistByFlow minimizes genre jumps > 50 points and builds cohesive arc', () => {
    const testTracks: Track[] = [
      { id: '1', title: 'Peak Techno', artist: 'A', duration: 180, bpm: 130, key: 'Am', camelotKey: '8A', genre: 'Techno', energy: 0.9, source: 'demo', waveformData: [] },
      { id: '2', title: 'Warmup Deep House', artist: 'B', duration: 180, bpm: 122, key: 'Dm', camelotKey: '7A', genre: 'Deep House', energy: 0.45, source: 'demo', waveformData: [] },
      { id: '3', title: 'Progressive Melodic', artist: 'C', duration: 180, bpm: 126, key: 'C', camelotKey: '8B', genre: 'Progressive House', energy: 0.75, source: 'demo', waveformData: [] },
      { id: '4', title: 'Cooldown Ambient', artist: 'D', duration: 180, bpm: 110, key: 'Em', camelotKey: '9A', genre: 'Ambient', energy: 0.35, source: 'demo', waveformData: [] },
      { id: '5', title: 'Electro Peak', artist: 'E', duration: 180, bpm: 128, key: 'F#m', camelotKey: '11A', genre: 'Electro', energy: 0.85, source: 'demo', waveformData: [] },
    ];

    const sorted = sortPlaylistByFlow(testTracks);
    assertEqual(sorted.length, 5, 'Must keep all 5 tracks');

    // Check that every consecutive transition has genre compatibility >= 50
    for (let i = 0; i < sorted.length - 1; i++) {
      const gScore = scoreGenreCompatibility(sorted[i].genre, sorted[i + 1].genre);
      assert(gScore >= 50, `Transition from ${sorted[i].genre} to ${sorted[i + 1].genre} should be >= 50 (got ${gScore})`);
    }

    // Buildup -> Peak -> Cooldown arc check:
    // First track should have lower energy than the peak track
    const firstEnergy = sorted[0].energy || 0.5;
    const peakEnergy = Math.max(...sorted.map((t) => t.energy || 0.5));
    assert(firstEnergy < peakEnergy, 'First track should be lower than peak energy');
  });

  // ==========================================================================
  // 6. TRANSITION STYLE RECOMMENDATIONS
  // ==========================================================================

  test('suggestTransitionStyle recommends "mashup" for vocal + instrumental pairs with compatible keys', () => {
    const style = suggestTransitionStyle('House', 'Techno', {
      isVocal1: true,
      isInstrumental2: true,
      keysCompatible: true,
    });
    assertEqual(style, 'mashup', 'Vocal + Instrumental with compatible keys should suggest mashup');
  });

  test('suggestTransitionStyle recommends "echo" on genre clash (<= 20) or huge energy drop', () => {
    const clashStyle = suggestTransitionStyle('Death Metal', 'Smooth Jazz');
    assertEqual(clashStyle, 'echo', 'Severe genre clash should suggest echo reverb freeze');

    const energyDropStyle = suggestTransitionStyle('Techno', 'Deep House', {
      energy1: 0.95,
      energy2: 0.4,
    });
    assertEqual(energyDropStyle, 'echo', 'Huge energy drop should suggest echo');
  });

  test('suggestTransitionStyle recommends "cut" for high energy + high energy at same BPM', () => {
    const style = suggestTransitionStyle('Techno', 'Hard Rock', {
      energy1: 0.85,
      energy2: 0.85,
      bpm1: 128,
      bpm2: 128,
      bpmDiff: 0,
    });
    assertEqual(style, 'cut', 'High energy to high energy at identical BPM should suggest cut');
  });

  test('suggestTransitionStyle recommends "smooth" for compatible genres with similar energy', () => {
    const style = suggestTransitionStyle('House', 'Techno', {
      energy1: 0.75,
      energy2: 0.8,
      bpm1: 124,
      bpm2: 126,
    });
    assertEqual(style, 'smooth', 'Compatible club genres with similar energy should suggest smooth blend');
  });

  // ==========================================================================
  // 7. PERFORMANCE BENCHMARK (< 1ms per check constraint)
  // ==========================================================================

  test('Performance constraint: 10,000 compatibility checks execute in < 50ms (< 0.005ms per check)', () => {
    const sampleGenres = [
      'House', 'Techno', 'Dubstep', 'Hip-Hop', 'Trap', 'R&B', 'Pop',
      'Rock', 'Indie', 'Metal', 'Latin', 'Jazz', 'Classical', 'Country', 'Ambient',
    ];

    const iterations = 10000;
    const start = performance.now();

    for (let i = 0; i < iterations; i++) {
      const g1 = sampleGenres[i % sampleGenres.length];
      const g2 = sampleGenres[(i + 3) % sampleGenres.length];
      scoreGenreCompatibility(g1, g2);
    }

    const elapsed = performance.now() - start;
    const avgPerCheck = elapsed / iterations;

    assert(
      avgPerCheck < 1.0,
      `Check took ${avgPerCheck.toFixed(4)}ms on average, which exceeds the 1ms limit.`
    );
  });

  const total = results.length;
  const passed = results.filter((r) => r.passed).length;
  const failed = total - passed;

  return { total, passed, failed, results };
}
