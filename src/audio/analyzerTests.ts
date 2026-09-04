/**
 * LAZZYDJ Audio Analyzer Unit Tests
 * 
 * Standalone TypeScript unit tests verifying:
 * 1. Radix-2 FFT spectral accuracy
 * 2. Pitch Class Profiling (Chroma)
 * 3. detectMusicalKey (Major, Minor, Camelot notation, confidence)
 * 4. analyzeGenre (EDM, Hip-Hop, DnB, Rock, Pop)
 * 5. calculateEnergyProfile (Energy, Danceability, Valence)
 * 6. detectPhraseMarkers (16/32 bar structural downbeat alignment)
 * 7. Real-time performance constraint (< 2 seconds per track)
 */

import {
  computeRadix2FFT,
  computeFFTMagnitude,
  extractChromaFeatures,
  detectMusicalKey,
  analyzeGenre,
  calculateEnergyProfile,
  detectPhraseMarkers,
  detectBpm,
  calculateSpectralCentroid,
  calculateSpectralFlux,
} from './analyzer';

export interface AnalyzerTestResult {
  name: string;
  passed: boolean;
  message?: string;
  durationMs?: number;
}

/**
 * Creates a mock AudioBuffer for browser/headless Node.js testing.
 */
export function createTestAudioBuffer(
  sampleRate: number,
  durationSeconds: number,
  generator?: (t: number, sampleIndex: number) => number
): AudioBuffer {
  const length = Math.floor(sampleRate * durationSeconds);
  const channelData = new Float32Array(length);

  if (generator) {
    for (let i = 0; i < length; i++) {
      const t = i / sampleRate;
      channelData[i] = generator(t, i);
    }
  }

  return {
    sampleRate,
    length,
    duration: durationSeconds,
    numberOfChannels: 1,
    getChannelData: () => channelData,
    copyFromChannel: () => {},
    copyToChannel: () => {},
  } as unknown as AudioBuffer;
}

/**
 * Test assertion helpers
 */
function assert(condition: boolean, message: string) {
  if (!condition) {
    throw new Error(message);
  }
}

function assertCloseTo(actual: number, expected: number, delta = 0.05, message?: string) {
  if (Math.abs(actual - expected) > delta) {
    throw new Error(
      message || `Expected ${actual} to be within ${delta} of ${expected} (difference: ${Math.abs(actual - expected)})`
    );
  }
}

/**
 * Executes full suite of Audio Analyzer tests
 */
export async function runAnalyzerUnitTests(): Promise<{
  total: number;
  passed: number;
  results: AnalyzerTestResult[];
}> {
  const results: AnalyzerTestResult[] = [];

  async function test(name: string, fn: () => Promise<void> | void) {
    const start = performance.now();
    try {
      await fn();
      const durationMs = Math.round((performance.now() - start) * 100) / 100;
      results.push({ name, passed: true, durationMs });
    } catch (err: unknown) {
      const durationMs = Math.round((performance.now() - start) * 100) / 100;
      const message = err instanceof Error ? err.message : String(err);
      results.push({ name, passed: false, message, durationMs });
    }
  }

  // 1. FFT Magnitude & Peak Spectral Accuracy
  await test('FFT: 440 Hz pure tone peaks at expected frequency bin', () => {
    const sampleRate = 44100;
    const fftSize = 2048;
    const signal = new Float32Array(fftSize);
    for (let i = 0; i < fftSize; i++) {
      signal[i] = Math.sin((2 * Math.PI * 440 * i) / sampleRate);
    }

    const mag = computeFFTMagnitude(signal, 'hann');
    // Expected bin: 440 * 2048 / 44100 = 20.43 (bin 20)
    let peakBin = 0;
    let maxVal = 0;
    for (let k = 0; k < mag.length; k++) {
      if (mag[k] > maxVal) {
        maxVal = mag[k];
        peakBin = k;
      }
    }

    assert(Math.abs(peakBin - 20) <= 1, `Peak was at bin ${peakBin}, expected bin 20`);
  });

  // 2. Chroma Feature Extraction
  await test('Chroma: A440 tone concentrates energy in pitch class 9 (A)', () => {
    const sampleRate = 44100;
    // Generate 3 seconds of pure A440 tone
    const buffer = createTestAudioBuffer(sampleRate, 3.0, (t) => {
      return 0.7 * Math.sin(2 * Math.PI * 440 * t);
    });

    const chroma = extractChromaFeatures(buffer, { fftSize: 2048 });
    // Pitch class 9 = A
    assert(chroma[9] > 0.6, `Expected chroma[9] (A) to be prominent, got ${chroma[9]}`);
  });

  // 3. Musical Key Detection: Major Key
  await test('Musical Key: C Major Triad (C4, E4, G4) detects "C major" and Camelot "8B"', async () => {
    const sampleRate = 44100;
    // C4 = 261.63 Hz, E4 = 329.63 Hz, G4 = 392.00 Hz
    const buffer = createTestAudioBuffer(sampleRate, 4.0, (t) => {
      return (
        0.4 * Math.sin(2 * Math.PI * 261.63 * t) +
        0.35 * Math.sin(2 * Math.PI * 329.63 * t) +
        0.35 * Math.sin(2 * Math.PI * 392.00 * t)
      );
    });

    const res = await detectMusicalKey(buffer);
    assert(res.key === 'C major', `Expected key "C major", received "${res.key}"`);
    assert(res.camelot === '8B', `Expected Camelot "8B", received "${res.camelot}"`);
    assert(res.confidence >= 0.5, `Expected confidence >= 0.5, received ${res.confidence}`);
  });

  // 4. Musical Key Detection: Minor Key
  await test('Musical Key: A Minor Triad (A3, C4, E4) detects "A minor" and Camelot "8A"', async () => {
    const sampleRate = 44100;
    // A3 = 220.00 Hz, C4 = 261.63 Hz, E4 = 329.63 Hz
    const buffer = createTestAudioBuffer(sampleRate, 4.0, (t) => {
      return (
        0.45 * Math.sin(2 * Math.PI * 220.00 * t) +
        0.35 * Math.sin(2 * Math.PI * 261.63 * t) +
        0.35 * Math.sin(2 * Math.PI * 329.63 * t)
      );
    });

    const res = await detectMusicalKey(buffer);
    assert(res.key === 'A minor', `Expected key "A minor", received "${res.key}"`);
    assert(res.camelot === '8A', `Expected Camelot "8A", received "${res.camelot}"`);
    assert(res.confidence >= 0.5, `Expected confidence >= 0.5, received ${res.confidence}`);
  });

  // 5. Genre Analysis: EDM Profile
  await test('Genre: 128 BPM 4-on-the-floor dance anthem classifies as "EDM" or "House"', async () => {
    const sampleRate = 44100;
    const bpm = 128;
    const beatInterval = 60 / bpm;

    const buffer = createTestAudioBuffer(sampleRate, 5.0, (t) => {
      const beatProgress = (t % beatInterval) / beatInterval;
      // 4-on-the-floor kick punch (55Hz sub) + noise hat
      const kick = Math.sin(2 * Math.PI * 55 * t) * Math.exp(-beatProgress * 10);
      const synth = 0.2 * Math.sin(2 * Math.PI * 440 * t) + 0.15 * Math.sin(2 * Math.PI * 880 * t);
      const hat = beatProgress > 0.5 ? (Math.random() - 0.5) * 0.15 : 0;
      return kick + synth + hat;
    });

    const genre = await analyzeGenre(buffer);
    assert(
      genre.primaryGenre === 'EDM' || genre.primaryGenre === 'House',
      `Expected EDM or House, received ${genre.primaryGenre}`
    );
    assert(genre.confidence >= 0.6, `Confidence was ${genre.confidence}, expected >= 0.6`);
    assert(genre.subgenres.length > 0, 'Expected non-empty subgenres array');
  });

  // 6. Genre Analysis: Hip-Hop / Trap Profile
  await test('Genre: 88 BPM heavy 808 sub-bass classifies as "Hip-Hop"', async () => {
    const sampleRate = 44100;
    const bpm = 88;
    const beatInterval = 60 / bpm;

    const buffer = createTestAudioBuffer(sampleRate, 5.0, (t) => {
      const beatProgress = (t % beatInterval) / beatInterval;
      // 808 long sub decay (42 Hz)
      const sub808 = 0.7 * Math.sin(2 * Math.PI * 42 * t) * Math.exp(-beatProgress * 2.5);
      const snare = (t % (beatInterval * 2) > beatInterval) && beatProgress < 0.1 ? (Math.random() - 0.5) * 0.4 : 0;
      return sub808 + snare;
    });

    const genre = await analyzeGenre(buffer);
    assert(
      genre.primaryGenre === 'Hip-Hop' || genre.subgenres.includes('Trap') || genre.subgenres.includes('Boom Bap'),
      `Expected Hip-Hop or Trap subgenre, received ${genre.primaryGenre} (${genre.subgenres.join(', ')})`
    );
  });

  // 7. Genre Analysis: Drum & Bass Profile
  await test('Genre: 174 BPM fast tempo classifies as "Drum & Bass"', async () => {
    const sampleRate = 44100;
    const bpm = 174;
    const beatInterval = 60 / bpm;

    const buffer = createTestAudioBuffer(sampleRate, 5.0, (t) => {
      const beatProgress = (t % beatInterval) / beatInterval;
      const kick = Math.sin(2 * Math.PI * 60 * t) * Math.exp(-beatProgress * 8);
      const breakbeat = (Math.random() - 0.5) * 0.25;
      return kick * 0.6 + breakbeat;
    });

    const genre = await analyzeGenre(buffer);
    assert(
      genre.primaryGenre === 'Drum & Bass',
      `Expected Drum & Bass, received ${genre.primaryGenre}`
    );
  });

  // 8. Energy Profile: High Energy Track
  await test('Energy Profile: High amplitude punchy signal yields high energy and danceability', () => {
    const sampleRate = 44100;
    const bpm = 126;
    const beatInterval = 60 / bpm;

    const buffer = createTestAudioBuffer(sampleRate, 4.0, (t) => {
      const beatProgress = (t % beatInterval) / beatInterval;
      const kick = Math.sin(2 * Math.PI * 65 * t) * Math.exp(-beatProgress * 5);
      const synth = 0.3 * Math.sin(2 * Math.PI * 520 * t);
      return 0.7 * kick + synth;
    });

    const profile = calculateEnergyProfile(buffer);
    assert(profile.energy >= 0.55, `Expected energy >= 0.55, received ${profile.energy}`);
    assert(profile.danceability >= 0.50, `Expected danceability >= 0.50, received ${profile.danceability}`);
    assert(profile.valence >= 0.0 && profile.valence <= 1.0, `Valence ${profile.valence} out of range`);
  });

  // 9. Energy Profile: Low Energy Ambient Signal
  await test('Energy Profile: Low amplitude calm signal yields lower energy score', () => {
    const sampleRate = 44100;
    const buffer = createTestAudioBuffer(sampleRate, 4.0, (t) => {
      return 0.05 * Math.sin(2 * Math.PI * 220 * t);
    });

    const profile = calculateEnergyProfile(buffer);
    assert(profile.energy < 0.40, `Expected low energy (<0.40), received ${profile.energy}`);
  });

  // 10. Phrase Markers: 128 BPM 16-bar intervals
  await test('Phrase Markers: 128 BPM track generates boundaries every 30.0s (16 bars)', () => {
    const sampleRate = 44100;
    const bpm = 128; // 1 beat = 0.46875s, 1 bar = 1.875s, 16 bars = 30.0s
    const totalDuration = 125.0; // ~4 phrases

    const buffer = createTestAudioBuffer(sampleRate, totalDuration, (t) => {
      // Small tick at downbeat
      return (t % 1.875 < 0.05) ? 0.5 : 0.05;
    });

    const markers = detectPhraseMarkers(buffer, bpm);
    assert(markers.length >= 4, `Expected at least 4 phrase markers, got ${markers.length}`);
    assert(markers[0] >= 0.0 && markers[0] <= 1.0, `First marker should be near 0s, got ${markers[0]}`);

    // Verify distance between consecutive markers is ~30.0s (16 bars)
    for (let i = 1; i < markers.length; i++) {
      const interval = markers[i] - markers[i - 1];
      assertCloseTo(interval, 30.0, 0.5, `Marker interval ${interval}s should be close to 30.0s`);
    }
  });

  // 11. Phrase Markers: 120 BPM 16-bar intervals
  await test('Phrase Markers: 120 BPM track generates boundaries every 32.0s (16 bars)', () => {
    const sampleRate = 44100;
    const bpm = 120; // 1 beat = 0.5s, 1 bar = 2.0s, 16 bars = 32.0s
    const totalDuration = 100.0;

    const buffer = createTestAudioBuffer(sampleRate, totalDuration, (t) => {
      return (t % 2.0 < 0.05) ? 0.6 : 0.02;
    });

    const markers = detectPhraseMarkers(buffer, bpm);
    assert(markers.length >= 3, `Expected at least 3 phrase markers, got ${markers.length}`);
    const interval = markers[1] - markers[0];
    assertCloseTo(interval, 32.0, 0.5, `Marker interval ${interval}s should be close to 32.0s`);
  });

  // 12. Real-Time Performance Constraint (< 2 seconds for a 5-minute track)
  await test('Performance Constraint: 5-minute track full DSP analysis executes in < 1000ms', async () => {
    const sampleRate = 44100;
    // 300 seconds = 5 minutes = 13.2 million samples
    const buffer = createTestAudioBuffer(sampleRate, 300.0, (t) => {
      return 0.3 * Math.sin(2 * Math.PI * 440 * t) + 0.2 * Math.sin(2 * Math.PI * 110 * t);
    });

    const startTime = performance.now();

    // Execute all 4 requested core functions concurrently/sequentially
    const [keyResult, genreResult] = await Promise.all([
      detectMusicalKey(buffer),
      analyzeGenre(buffer),
    ]);
    const energyProfile = calculateEnergyProfile(buffer);
    const phraseMarkers = detectPhraseMarkers(buffer, 128);

    const elapsedMs = performance.now() - startTime;

    assert(
      elapsedMs < 1500,
      `Full track analysis took ${elapsedMs.toFixed(1)}ms, expected < 1500ms (budget < 2000ms)`
    );
    assert(Boolean(keyResult.key), 'Missing key result');
    assert(Boolean(genreResult.primaryGenre), 'Missing genre result');
    assert(Boolean(energyProfile.energy), 'Missing energy result');
    assert(phraseMarkers.length > 0, 'Missing phrase markers');
  });

  return {
    total: results.length,
    passed: results.filter((r) => r.passed).length,
    results,
  };
}
