/**
 * LAZZYDJ AutomixEngine Unit Tests
 * 
 * Standalone TypeScript unit tests for Web Audio API DJ Automix system.
 * Zero external libraries required. Can be run in node/tsx or in browser devtools.
 */

import { AutomixEngine, DEFAULT_AUTOMIX_CONFIG } from './automixEngine';
import { Track } from '../types';

interface TestResult {
  name: string;
  passed: boolean;
  message?: string;
}

/**
 * Lightweight test assertion helper
 */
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

/**
 * Creates mock track object for testing
 */
function createMockTrack(overrides: Partial<Track> = {}): Track {
  return {
    id: `track-${Math.random().toString(36).slice(2, 8)}`,
    title: 'Test Anthem',
    artist: 'DJ Unit',
    duration: 300, // 5 minutes
    bpm: 128,
    key: '8A',
    camelotKey: '8A',
    genre: 'House',
    source: 'demo',
    waveformData: [0.2, 0.5, 0.8, 0.4],
    ...overrides,
  };
}

/**
 * Test Suite Runner
 */
export function runAutomixUnitTests(): { total: number; passed: number; results: TestResult[] } {
  const results: TestResult[] = [];
  const engine = new AutomixEngine();

  function test(name: string, fn: () => void) {
    try {
      fn();
      results.push({ name, passed: true });
    } catch (err) {
      results.push({ name, passed: false, message: (err as Error).message });
    }
  }

  // ==========================================================================
  // 1. PHRASE & MIX DURATION TIMING CALCULATIONS
  // ==========================================================================

  test('Phrase Duration: 32 bars at 120 BPM in 4/4 time = 64.0s', () => {
    // 32 bars * 4 beats/bar = 128 beats. 128 * (60 / 120) = 64.0 seconds
    const duration = engine.calculatePhraseDuration(120, 32, 4);
    assertCloseTo(duration, 64.0, 0.001, '32 bars @ 120 BPM must equal 64.0 seconds');
  });

  test('Phrase Duration: 32 bars at 128 BPM in 4/4 time = 60.0s', () => {
    // 32 bars * 4 beats/bar = 128 beats. 128 * (60 / 128) = 60.0 seconds
    const duration = engine.calculatePhraseDuration(128, 32, 4);
    assertCloseTo(duration, 60.0, 0.001, '32 bars @ 128 BPM must equal 60.0 seconds');
  });

  test('Phrase Duration: 16 bars at 128 BPM in 4/4 time = 30.0s', () => {
    // 16 bars * 4 beats/bar = 64 beats. 64 * (60 / 128) = 30.0 seconds
    const duration = engine.calculatePhraseDuration(128, 16, 4);
    assertCloseTo(duration, 30.0, 0.001, '16 bars @ 128 BPM must equal 30.0 seconds');
  });

  test('Phrase Duration: 16 bars at 174 BPM (Drum & Bass) = 22.069s', () => {
    // 16 bars * 4 beats/bar = 64 beats. 64 * (60 / 174) ≈ 22.0689 seconds
    const duration = engine.calculatePhraseDuration(174, 16, 4);
    assertCloseTo(duration, 22.0689, 0.01, '16 bars @ 174 BPM must equal 22.069 seconds');
  });

  // ==========================================================================
  // 2. DOWNBEAT QUANTIZATION & OPTIMAL TRANSITION POINT DETECTION
  // ==========================================================================

  test('Transition Point: Outgoing 300s track at 128 BPM quantizes start to bar boundary', () => {
    const trackDuration = 300;
    const bpm = 128;
    const phraseBars = 32;
    const beatsPerBar = 4;
    const barDuration = (60 / bpm) * beatsPerBar; // 1.875 seconds

    const point = engine.calculateTransitionPoint(100, trackDuration, bpm, phraseBars, beatsPerBar);

    // Verify downbeat quantization: startPosition % barDuration must be zero
    const remainder = point.startPositionSeconds % barDuration;
    assertCloseTo(remainder, 0, 0.001, 'Quantized transition start must fall on a downbeat bar boundary');
    assert(point.startPositionSeconds > 230, 'Should target the outro zone near end of track');
    assertCloseTo(point.durationSeconds, 60.0, 0.001, 'Duration should equal phrase length (60s)');
  });

  test('Transition Point Edge Case: Short track respects minOutroDurationSeconds', () => {
    const customEngine = new AutomixEngine({ minOutroDurationSeconds: 10 });
    const trackDuration = 45; // very short track
    const bpm = 120;

    const point = customEngine.calculateTransitionPoint(10, trackDuration, bpm, 32, 4);
    assert(point.startPositionSeconds < trackDuration, 'Start position must precede track end');
    assert(point.durationSeconds >= 4, 'Must have at least minimum fallback transition duration');
  });

  // ==========================================================================
  // 3. BPM SYNC & >20% MISMATCH EDGE CASE
  // ==========================================================================

  test('BPM Sync: Compatible tempos within 20% mismatch (128 BPM to 125 BPM)', () => {
    const sync = engine.calculateBpmSync(128, 125);
    assert(sync.isCompatible, '128 vs 125 BPM is within 2.4% and should be compatible');
    assertCloseTo(sync.syncRate, 128 / 125, 0.001);
    assertCloseTo(sync.effectiveBpm, 128, 0.001);
  });

  test('BPM Sync: Exceeding 20% mismatch (128 BPM to 175 BPM) flags incompatible', () => {
    const sync = engine.calculateBpmSync(128, 175);
    // 128 / 175 = 0.7314 (26.9% mismatch)
    assert(!sync.isCompatible, '128 vs 175 BPM exceeds 20% mismatch and must be flagged incompatible');
    assert(sync.mismatchPercentage > 20, 'Mismatch percentage should be > 20%');
  });

  test('BPM Sync: Half-Time Harmonic Match (140 BPM outgoing vs 70 BPM incoming)', () => {
    const sync = engine.calculateBpmSync(140, 70);
    assert(sync.isCompatible, '140 BPM to 70 BPM should be compatible via half-time matching');
    assert(sync.isHalfTime || sync.isDoubleTime, 'Should identify half/double tempo relation');
    assertCloseTo(sync.effectiveBpm, 70 * sync.syncRate, 0.001);
  });

  // ==========================================================================
  // 4. CROSSFADE ATTENUATION CURVES
  // ==========================================================================

  test('Crossfade Curve: Linear equal slope at 0%, 50%, 100%', () => {
    const c0 = engine.evaluateCrossfadeCurve(0, 'linear');
    assertCloseTo(c0.gainA, 1.0);
    assertCloseTo(c0.gainB, 0.0);

    const c50 = engine.evaluateCrossfadeCurve(0.5, 'linear');
    assertCloseTo(c50.gainA, 0.5);
    assertCloseTo(c50.gainB, 0.5);

    const c100 = engine.evaluateCrossfadeCurve(1.0, 'linear');
    assertCloseTo(c100.gainA, 0.0);
    assertCloseTo(c100.gainB, 1.0);
  });

  test('Crossfade Curve: Constant-Power Logarithmic retains 0dB energy at midpoint', () => {
    const c50 = engine.evaluateCrossfadeCurve(0.5, 'logarithmic');
    // For constant-power, at midpoint cos(PI/4) = sin(PI/4) ≈ 0.707106
    // Sum of squares: (0.707106)^2 + (0.707106)^2 = 0.5 + 0.5 = 1.0 (equal power!)
    assertCloseTo(c50.gainA, Math.SQRT1_2, 0.001);
    assertCloseTo(c50.gainB, Math.SQRT1_2, 0.001);
    const powerSum = Math.pow(c50.gainA, 2) + Math.pow(c50.gainB, 2);
    assertCloseTo(powerSum, 1.0, 0.001, 'Constant power sum must equal 1.0');
  });

  test('Crossfade Curve: Exponential aggressive dip at 50%', () => {
    const c50 = engine.evaluateCrossfadeCurve(0.5, 'exponential');
    // Exponential curve: (0.5)^2 = 0.25
    assertCloseTo(c50.gainA, 0.25);
    assertCloseTo(c50.gainB, 0.25);
  });

  // ==========================================================================
  // 5. QUEUE MANAGEMENT & MEMORY EFFICIENCY
  // ==========================================================================

  test('Queue Management: Enqueue, peek, remove, and clear', () => {
    const testQueueEngine = new AutomixEngine();
    const track1 = createMockTrack({ id: 't1', title: 'Track 1' });
    const track2 = createMockTrack({ id: 't2', title: 'Track 2' });
    const track3 = createMockTrack({ id: 't3', title: 'Track 3' });

    testQueueEngine.setQueue([track1, track2]);
    assert(testQueueEngine.getQueue().length === 2, 'Queue should hold 2 tracks');

    testQueueEngine.enqueue(track3);
    assert(testQueueEngine.getQueue().length === 3, 'Queue should hold 3 tracks after enqueue');

    testQueueEngine.removeFromQueue('t2');
    const queue = testQueueEngine.getQueue();
    assert(queue.length === 2, 'Queue should hold 2 tracks after removal');
    assert(queue[0].id === 't1' && queue[1].id === 't3', 'Remaining tracks should be t1 and t3');

    testQueueEngine.clearQueue();
    assert(testQueueEngine.getQueue().length === 0, 'Queue should be empty after clearQueue');
  });

  test('State Machine: Initial state is IDLE, configuration overrides are respected', () => {
    const customEngine = new AutomixEngine({ phraseLengthBars: 16, crossfadeCurve: 'exponential' });
    assert(customEngine.getState() === 'IDLE', 'Initial state must be IDLE');
    assert(customEngine.getConfig().phraseLengthBars === 16, 'Config override for phraseLengthBars should be 16');
    assert(customEngine.getConfig().crossfadeCurve === 'exponential', 'Config override for curve should be exponential');
  });

  // ==========================================================================
  // 6. GENRE ANALYSIS & MASHUP INTEGRATION
  // ==========================================================================

  test('Genre Integration: Recommended transition style accurately identifies echo for clash', () => {
    const outgoing = createMockTrack({ genre: 'Death Metal', energy: 0.95 });
    const incoming = createMockTrack({ genre: 'Smooth Jazz', energy: 0.25 });
    const style = engine.getRecommendedTransitionStyle(outgoing, incoming);
    assert(style === 'echo', `Expected 'echo' for clash, got '${style}'`);
  });

  test('Genre Integration: Recommended transition style identifies cut for high energy bangers at same BPM', () => {
    const outgoing = createMockTrack({ genre: 'Techno', energy: 0.9, bpm: 130 });
    const incoming = createMockTrack({ genre: 'Hardstyle', energy: 0.9, bpm: 130 });
    const style = engine.getRecommendedTransitionStyle(outgoing, incoming);
    assert(style === 'cut', `Expected 'cut' for peak tracks at 130 BPM, got '${style}'`);
  });

  test('Genre Integration: sortQueueByFlow organizes queue into cohesive energy and genre progression', () => {
    const queueEngine = new AutomixEngine();
    const t1 = createMockTrack({ id: 'm1', title: 'Peak Techno', genre: 'Techno', energy: 0.9 });
    const t2 = createMockTrack({ id: 'm2', title: 'Warmup Deep House', genre: 'Deep House', energy: 0.4 });
    const t3 = createMockTrack({ id: 'm3', title: 'Melodic House', genre: 'House', energy: 0.7 });
    queueEngine.setQueue([t1, t2, t3]);

    const sorted = queueEngine.sortQueueByFlow();
    assert(sorted.length === 3, 'Queue should retain all tracks');
    assert(sorted[0].energy! < sorted[1].energy!, 'Warmup track should precede peak track in arc');
  });

  const passedCount = results.filter((r) => r.passed).length;
  return {
    total: results.length,
    passed: passedCount,
    results,
  };
}
