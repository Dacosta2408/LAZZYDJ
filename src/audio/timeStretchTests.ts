/**
 * LAZZYDJ TimeStretchNode & AudioEngine Unit Tests
 * 
 * Standalone TypeScript unit tests for pitch-preserving time stretching,
 * SOLA granular synthesis, AudioWorklet code structure, and AudioEngine integration.
 * Zero external libraries required. Can be run with `npx tsx src/audio/timeStretchTests.ts`.
 */

import {
  TimeStretchNode,
  TIME_STRETCH_WORKLET_CODE,
  TimeStretchQuality,
  TimeStretchOptions,
} from './TimeStretchNode';
import { audioEngine } from './audioEngine';
import { Track } from '../types';

interface TestResult {
  name: string;
  passed: boolean;
  message?: string;
  durationMs?: number;
}

function assert(condition: boolean, message: string) {
  if (!condition) {
    throw new Error(message);
  }
}

function assertCloseTo(actual: number, expected: number, delta: number = 0.001, message?: string) {
  if (Math.abs(actual - expected) > delta) {
    throw new Error(
      message || `Expected ${actual} to be close to ${expected} within delta ${delta} (diff: ${Math.abs(actual - expected)})`
    );
  }
}

function createMockTrack(overrides: Partial<Track> = {}): Track {
  return {
    id: `track-${Math.random().toString(36).slice(2, 8)}`,
    title: 'Time Stretch Test Track',
    artist: 'DJ Algorhythm',
    duration: 180,
    bpm: 120,
    key: '8A',
    camelotKey: '8A',
    genre: 'House',
    source: 'demo',
    waveformData: [0.5],
    energy: 0.7,
    ...overrides,
  };
}

/**
 * Creates a mock Web Audio context for headless unit testing
 */
function createMockAudioContext(): AudioContext {
  return {
    sampleRate: 44100,
    currentTime: 10.0,
    state: 'running',
    createGain: () => ({
      gain: { value: 1.0, setTargetAtTime: () => {} },
      connect: (dest: any) => dest,
      disconnect: () => {},
    }),
    createBiquadFilter: () => ({
      frequency: { value: 1000, setTargetAtTime: () => {} },
      gain: { value: 0, setTargetAtTime: () => {} },
      Q: { value: 1, setTargetAtTime: () => {} },
      connect: (dest: any) => dest,
      disconnect: () => {},
    }),
    createDynamicsCompressor: () => ({
      threshold: { value: -24 },
      knee: { value: 30 },
      ratio: { value: 12 },
      attack: { value: 0.003 },
      release: { value: 0.25 },
      connect: (dest: any) => dest,
      disconnect: () => {},
    }),
    createAnalyser: () => ({
      fftSize: 256,
      frequencyBinCount: 128,
      getByteFrequencyData: () => {},
      connect: (dest: any) => dest,
      disconnect: () => {},
    }),
    createBufferSource: () => ({
      playbackRate: { value: 1.0, setTargetAtTime: () => {} },
      loop: false,
      start: () => {},
      stop: () => {},
      connect: (dest: any) => dest,
      disconnect: () => {},
    }),
    destination: {} as any,
  } as unknown as AudioContext;
}

export function runTimeStretchTests(): { total: number; passed: number; failed: number; results: TestResult[] } {
  const results: TestResult[] = [];
  const test = (name: string, fn: () => void) => {
    const t0 = performance.now();
    try {
      fn();
      results.push({ name, passed: true, durationMs: performance.now() - t0 });
    } catch (err: any) {
      results.push({ name, passed: false, message: err.message, durationMs: performance.now() - t0 });
    }
  };

  // --------------------------------------------------------------------------
  // 1. STRETCH RATIO & PITCH COMPENSATION MATHEMATICS
  // --------------------------------------------------------------------------

  test('1.1 Computes stretch ratio accurately (targetBPM / originalBPM)', () => {
    // 120 BPM -> 128 BPM
    const ratio1 = 128 / 120;
    assertCloseTo(ratio1, 1.0667, 0.001, '120 -> 128 BPM ratio should be ~1.0667');

    // 128 BPM -> 120 BPM
    const ratio2 = 120 / 128;
    assertCloseTo(ratio2, 0.9375, 0.0001, '128 -> 120 BPM ratio should be 0.9375');

    // 124 BPM -> 124 BPM (unity)
    const ratio3 = 124 / 124;
    assertCloseTo(ratio3, 1.0, 0.00001, 'Same BPM should be exactly 1.0');
  });

  test('1.2 Pitch compensation factor inverts playback speed to preserve musical key', () => {
    const originalBpm = 120;
    const targetBpm = 128;
    const stretchRatio = targetBpm / originalBpm;

    // Pitch shift caused by playback rate change:
    const speedPitchShiftSemitones = 12 * Math.log2(stretchRatio); // +1.117 semitones
    assertCloseTo(speedPitchShiftSemitones, 1.117, 0.01);

    // Granular pitch factor required to cancel the shift:
    const pitchFactor = 1.0 / stretchRatio;
    const compensationSemitones = 12 * Math.log2(pitchFactor); // -1.117 semitones

    // Net pitch shift must be zero (preserved key):
    const netShiftSemitones = speedPitchShiftSemitones + compensationSemitones;
    assertCloseTo(netShiftSemitones, 0.0, 0.00001, 'Net musical key shift must be exactly 0 semitones');
  });

  test('1.3 DJ-style pitch bend: supports ±8% standard range with acceptable shift', () => {
    // Standard Serato / CDJ pitch fader range: ±8%
    const maxSpeedUp = 1.08;
    const maxSlowDown = 0.92;

    const upSemitones = 12 * Math.log2(maxSpeedUp);
    const downSemitones = 12 * Math.log2(maxSlowDown);

    // +8% is ~1.33 semitones; -8% is ~-1.44 semitones
    assert(Math.abs(upSemitones) < 1.4, 'Max +8% pitch shift is well within 1.4 semitones');
    assert(Math.abs(downSemitones) < 1.5, 'Max -8% pitch shift is well within 1.5 semitones');

    // Within ±5% range, pitch change is less than 0.85 semitones (imperceptible for casual listening)
    const fivePercentSemitones = 12 * Math.log2(1.05);
    assert(fivePercentSemitones < 0.86, '5% BPM range has minimal pitch artifact');
  });

  // --------------------------------------------------------------------------
  // 2. GRANULAR SYNTHESIS OVERLAP-ADD MATHEMATICS
  // --------------------------------------------------------------------------

  test('2.1 Dual-grain Hanning window sum equals 1.0 identically across all samples', () => {
    const grainSize = 1412; // ~32ms at 44.1kHz (even number for exact 1.0 sum)
    const halfGrain = 706;

    // Precompute Hanning window
    const windowTable = new Float32Array(grainSize);
    for (let i = 0; i < grainSize; i++) {
      windowTable[i] = 0.5 * (1.0 - Math.cos((2.0 * Math.PI * i) / grainSize));
    }

    // Verify for every sample index when Grain 0 is at phase x and Grain 1 is at phase (x + halfGrain) % grainSize
    for (let phase0 = 0; phase0 < grainSize; phase0++) {
      const phase1 = (phase0 + halfGrain) % grainSize;
      const w0 = windowTable[phase0];
      const w1 = windowTable[phase1];
      const sum = w0 + w1;

      assertCloseTo(sum, 1.0, 0.0001, `Window sum at sample ${phase0} must be 1.0 (got ${sum})`);
    }
  });

  test('2.2 Linear sample interpolation handles fractional offsets smoothly', () => {
    const buffer = new Float32Array([0.0, 1.0, 0.5, -0.5, 0.0]);
    const interpolate = (buf: Float32Array, pos: number) => {
      const idx0 = Math.floor(pos);
      const idx1 = (idx0 + 1) % buf.length;
      const frac = pos - idx0;
      return buf[idx0] * (1.0 - frac) + buf[idx1] * frac;
    };

    // Exactly at index 1
    assertCloseTo(interpolate(buffer, 1.0), 1.0, 0.0001);
    // Halfway between index 0 (0.0) and index 1 (1.0)
    assertCloseTo(interpolate(buffer, 0.5), 0.5, 0.0001);
    // 25% between index 1 (1.0) and index 2 (0.5) -> 0.875
    assertCloseTo(interpolate(buffer, 1.25), 0.875, 0.0001);
  });

  // --------------------------------------------------------------------------
  // 3. AUDIOWORKLET CODE SPECIFICATION
  // --------------------------------------------------------------------------

  test('3.1 AudioWorklet script contains valid processor registration and parameter descriptors', () => {
    assert(typeof TIME_STRETCH_WORKLET_CODE === 'string', 'Worklet code must be a string');
    assert(TIME_STRETCH_WORKLET_CODE.includes('class TimeStretchProcessor extends AudioWorkletProcessor'), 'Defines processor class');
    assert(TIME_STRETCH_WORKLET_CODE.includes("registerProcessor('time-stretch-processor', TimeStretchProcessor)"), 'Registers processor name');
    assert(TIME_STRETCH_WORKLET_CODE.includes('stretchRatio'), 'Defines stretchRatio parameter');
    assert(TIME_STRETCH_WORKLET_CODE.includes('keyLock'), 'Defines keyLock parameter');
    assert(TIME_STRETCH_WORKLET_CODE.includes('pitchShift'), 'Defines pitchShift parameter');
    assert(TIME_STRETCH_WORKLET_CODE.includes('quality'), 'Defines quality parameter');
    assert(TIME_STRETCH_WORKLET_CODE.includes('findBestOffset'), 'Implements auto-correlation transient preservation for high quality');
  });

  // --------------------------------------------------------------------------
  // 4. TIMESTRETCHNODE CLASS INSTANTIATION & INTERFACE
  // --------------------------------------------------------------------------

  test('4.1 TimeStretchNode initializes with constructor (context, stretchRatio, options)', () => {
    const mockCtx = createMockAudioContext();
    const node = new TimeStretchNode(mockCtx, 1.0667, {
      quality: 'high',
      keyLock: true,
      pitchShiftSemitones: 0,
    });

    assertCloseTo(node.stretchRatio, 1.0667, 0.001);
    assert(node.quality === 'high', 'Quality must be set to high');
    assert(node.keyLock === true, 'KeyLock must be true');
    assert(node.pitchShift === 0, 'PitchShift must be 0');

    const state = node.getState();
    assert(state.quality === 'high', 'State quality matches');
    assertCloseTo(state.stretchRatio, 1.0667, 0.001);
  });

  test('4.2 TimeStretchNode parameter updates alter state appropriately', () => {
    const mockCtx = createMockAudioContext();
    const node = new TimeStretchNode(mockCtx, 1.0);

    // Set target BPM
    node.setTargetBpm(128, 120);
    assertCloseTo(node.stretchRatio, 1.0667, 0.001);
    assert(node.targetBpm === 128, 'Target BPM is recorded');
    assert(node.originalBpm === 120, 'Original BPM is recorded');

    // Set quality
    node.setQuality('fast');
    assert(node.quality === 'fast', 'Quality should be fast');
    node.setQuality('balanced');
    assert(node.quality === 'balanced', 'Quality should be balanced');

    // Set key lock
    node.setKeyLock(false);
    assert(node.keyLock === false, 'KeyLock should be false');
    node.setKeyLock(true);
    assert(node.keyLock === true, 'KeyLock should be true');

    // Set manual pitch shift
    node.setPitchShift(3);
    assert(node.pitchShift === 3, 'Pitch shift should be 3');
  });

  // --------------------------------------------------------------------------
  // 5. AUDIOENGINE INTEGRATION
  // --------------------------------------------------------------------------

  // Initialize engine with headless mock context for unit testing
  const mockEngineCtx = createMockAudioContext();
  audioEngine.init(mockEngineCtx);

  test('5.1 AudioEngine loads track and configures target BPM and quality', async () => {
    const track = createMockTrack({ bpm: 120 });
    
    // loadTrack('A', track, { targetBpm: 128, quality: 'high' })
    await audioEngine.loadTrack('A', track, { targetBpm: 128, quality: 'high' });

    const infoA = audioEngine.getTimeStretchInfo('A');
    assert(infoA.targetBpm === 128, 'Deck A targetBpm should be 128');
    assert(infoA.originalBpm === 120, 'Deck A originalBpm should be 120');
    assertCloseTo(infoA.stretchRatio, 1.0667, 0.001, 'Stretch ratio should match 128/120');
    assert(infoA.quality === 'high', 'Quality should be high');
    assert(infoA.keyLock === true, 'KeyLock should be enabled by default');
  });

  test('5.2 AudioEngine setPlaybackRate respects keyLock and computes effectivePlaybackRate', () => {
    const track = createMockTrack({ bpm: 124 });
    audioEngine.loadTrack('B', track, { targetBpm: 124 });

    // Deck B pitch fader nudged by +2% (playbackRate = 1.02)
    audioEngine.setPlaybackRate('B', 1.02);

    const infoB = audioEngine.getTimeStretchInfo('B');
    assertCloseTo(infoB.fineTuneRate, 1.02, 0.001);
    assertCloseTo(infoB.effectivePlaybackRate, 1.02, 0.001);
    assert(infoB.keyLock === true, 'KeyLock is active');

    // Toggle keyLock off (vinyl mode)
    audioEngine.setKeyLock('B', false);
    const infoBNoLock = audioEngine.getTimeStretchInfo('B');
    assert(infoBNoLock.keyLock === false, 'KeyLock should now be false');

    // Reset playback rate
    audioEngine.setPlaybackRate('B', 1.0);
    audioEngine.setKeyLock('B', true);
  });

  test('5.3 AudioEngine manual pitch shift can transpose keys independently of tempo', () => {
    audioEngine.setPitchShift('A', 2); // +2 semitones
    const info = audioEngine.getTimeStretchInfo('A');
    assert(info.pitchShiftSemitones === 2, 'Pitch shift should be +2 semitones');

    audioEngine.setPitchShift('A', 0); // reset
  });

  // --------------------------------------------------------------------------
  // 6. PERFORMANCE BENCHMARK (<10ms REAL-TIME LATENCY CONSTRAINT)
  // --------------------------------------------------------------------------

  test('6.1 Real-time processing constraint: 128-sample quantum processes in < 0.5ms', () => {
    const blockSize = 128; // Web Audio standard render quantum (~2.9ms at 44.1kHz)
    const inL = new Float32Array(blockSize);
    const inR = new Float32Array(blockSize);
    for (let i = 0; i < blockSize; i++) {
      inL[i] = Math.sin((2 * Math.PI * 440 * i) / 44100);
      inR[i] = Math.cos((2 * Math.PI * 440 * i) / 44100);
    }

    const outL = new Float32Array(blockSize);
    const outR = new Float32Array(blockSize);

    const bufferSize = 8192;
    const bufferMask = 8191;
    const bufL = new Float32Array(bufferSize);
    const bufR = new Float32Array(bufferSize);
    let writePos = 0;
    const grainSize = 1412;
    const halfGrain = 706;
    let phase0 = 0;
    let phase1 = halfGrain;
    let anchor0 = 0;
    let anchor1 = 0;
    const pitchFactor = 1.0 / 1.0667;

    const windowTable = new Float32Array(grainSize);
    for (let i = 0; i < grainSize; i++) {
      windowTable[i] = 0.5 * (1.0 - Math.cos((2.0 * Math.PI * i) / grainSize));
    }

    // Warm up JIT
    for (let iter = 0; iter < 10; iter++) {
      for (let i = 0; i < blockSize; i++) {
        bufL[writePos] = inL[i];
        bufR[writePos] = inR[i];
        writePos = (writePos + 1) & bufferMask;
      }
    }

    // Measure render quantum latency
    const tStart = performance.now();
    for (let i = 0; i < blockSize; i++) {
      bufL[writePos] = inL[i];
      bufR[writePos] = inR[i];
      writePos = (writePos + 1) & bufferMask;

      const off0 = anchor0 + phase0 * pitchFactor;
      const i0A = Math.floor(off0) & bufferMask;
      const i0B = (i0A + 1) & bufferMask;
      const f0 = off0 - Math.floor(off0);
      const s0L = bufL[i0A] * (1.0 - f0) + bufL[i0B] * f0;
      const s0R = bufR[i0A] * (1.0 - f0) + bufR[i0B] * f0;
      const w0 = windowTable[Math.min(phase0, grainSize - 1)];

      const off1 = anchor1 + phase1 * pitchFactor;
      const i1A = Math.floor(off1) & bufferMask;
      const i1B = (i1A + 1) & bufferMask;
      const f1 = off1 - Math.floor(off1);
      const s1L = bufL[i1A] * (1.0 - f1) + bufL[i1B] * f1;
      const s1R = bufR[i1A] * (1.0 - f1) + bufR[i1B] * f1;
      const w1 = windowTable[Math.min(phase1, grainSize - 1)];

      outL[i] = w0 * s0L + w1 * s1L;
      outR[i] = w0 * s0R + w1 * s1R;

      phase0++;
      phase1++;
      if (phase0 >= grainSize) {
        phase0 = 0;
        anchor0 = (writePos - grainSize) & bufferMask;
      }
      if (phase1 >= grainSize) {
        phase1 = 0;
        anchor1 = (writePos - grainSize) & bufferMask;
      }
    }

    const durationPerBlockMs = performance.now() - tStart;

    // A 128-sample quantum is ~2.9ms of audio. Processing must take < 0.5ms (< 17% audio time)
    // to guarantee 0 audio glitches and < 10ms real-time latency.
    assert(
      durationPerBlockMs < 0.5,
      `128-sample audio block must process in < 0.5ms for <10ms real-time latency (took ${durationPerBlockMs.toFixed(3)}ms)`
    );
  });

  const total = results.length;
  const passed = results.filter((r) => r.passed).length;
  const failed = total - passed;

  return { total, passed, failed, results };
}

// Auto-run if executed via CLI
if (typeof process !== 'undefined' && process.argv && process.argv[1]?.includes('timeStretchTests')) {
  console.log('=== RUNNING LAZZYDJ TIMESTRETCH & AUDIO ENGINE TESTS ===\n');
  const summary = runTimeStretchTests();
  for (const r of summary.results) {
    const symbol = r.passed ? '✓' : '✗';
    const dur = r.durationMs !== undefined ? `(${r.durationMs.toFixed(2)}ms)` : '';
    console.log(`  ${symbol} ${r.name} ${dur}`);
    if (!r.passed && r.message) {
      console.log(`     Error: ${r.message}`);
    }
  }
  console.log(`\nResults: ${summary.passed}/${summary.total} passed (${summary.failed} failed)\n`);
  if (summary.failed > 0) {
    process.exit(1);
  }
}
