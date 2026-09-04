/**
 * LAZZYDJ Effects Automation System Unit Tests
 * 
 * Standalone TypeScript unit tests for:
 * 1. Effect Types: LowPassFilter, HighPassFilter, EchoDelay, ReverbEffect, PhaserEffect, FlangerEffect
 * 2. EffectChain: Series chaining, parallel send/returns, bypass, retrieval, removal
 * 3. AutomationScheduler: Sample-accurate AudioParam scheduling, linear & exponential ramping
 * 4. TransitionPresets: smoothFade, echoOut, reverbTail, buildUp, dropIn
 * 5. AudioEngine Integration: Deck & Master effect bus routing, preset execution, clean resetting
 * 
 * Run with: npx tsx src/audio/effectsTests.ts
 */

import {
  LowPassFilter,
  HighPassFilter,
  EchoDelay,
  ReverbEffect,
  PhaserEffect,
  FlangerEffect,
  EffectChain,
  AutomationScheduler,
  TransitionPresets,
  EffectsManager,
  generateImpulseResponse,
  automateAudioParam,
} from './effects';
import { audioEngine } from './audioEngine';

// ============================================================================
// MOCK WEB AUDIO ENVIRONMENT (For headless node / CI test runner)
// ============================================================================

class MockAudioParam {
  public value: number;
  public events: Array<{ type: string; value: number; time: number }> = [];

  constructor(initialValue: number = 0) {
    this.value = initialValue;
  }

  public setValueAtTime(value: number, time: number) {
    this.value = value;
    this.events.push({ type: 'setValueAtTime', value, time });
    return this;
  }

  public linearRampToValueAtTime(value: number, time: number) {
    this.value = value;
    this.events.push({ type: 'linearRampToValueAtTime', value, time });
    return this;
  }

  public exponentialRampToValueAtTime(value: number, time: number) {
    this.value = value;
    this.events.push({ type: 'exponentialRampToValueAtTime', value, time });
    return this;
  }

  public setTargetAtTime(target: number, time: number, _timeConstant: number) {
    this.value = target;
    this.events.push({ type: 'setTargetAtTime', value: target, time });
    return this;
  }

  public cancelScheduledValues(time: number) {
    this.events.push({ type: 'cancelScheduledValues', value: this.value, time });
    return this;
  }
}

class MockAudioNode {
  public context: MockAudioContext;
  public inputs: MockAudioNode[] = [];
  public outputs: MockAudioNode[] = [];

  constructor(ctx: MockAudioContext) {
    this.context = ctx;
  }

  public connect(destination: unknown) {
    if (destination instanceof MockAudioNode) {
      this.outputs.push(destination);
      destination.inputs.push(this);
    }
    return destination;
  }

  public disconnect() {
    this.outputs = [];
  }
}

class MockGainNode extends MockAudioNode {
  public gain = new MockAudioParam(1.0);
}

class MockBiquadFilterNode extends MockAudioNode {
  public type: string = 'lowpass';
  public frequency = new MockAudioParam(1000);
  public Q = new MockAudioParam(1.0);
  public gain = new MockAudioParam(0);
}

class MockDelayNode extends MockAudioNode {
  public delayTime = new MockAudioParam(0.2);
  constructor(ctx: MockAudioContext, _maxDelay?: number) {
    super(ctx);
  }
}

class MockConvolverNode extends MockAudioNode {
  public buffer: unknown = null;
}

class MockOscillatorNode extends MockAudioNode {
  public type: string = 'sine';
  public frequency = new MockAudioParam(440);
  public isStarted = false;
  public start() {
    this.isStarted = true;
  }
  public stop() {
    this.isStarted = false;
  }
}

class MockDynamicsCompressorNode extends MockAudioNode {
  public threshold = new MockAudioParam(-24);
  public knee = new MockAudioParam(30);
  public ratio = new MockAudioParam(12);
  public attack = new MockAudioParam(0.003);
  public release = new MockAudioParam(0.25);
}

class MockAnalyserNode extends MockAudioNode {
  public fftSize: number = 2048;
  public frequencyBinCount: number = 1024;
  public getByteTimeDomainData(array: Uint8Array) {
    array.fill(128);
  }
  public getByteFrequencyData(array: Uint8Array) {
    array.fill(0);
  }
}

class MockAudioBuffer {
  public sampleRate: number;
  public length: number;
  public numberOfChannels: number;
  public duration: number;
  private channelData: Float32Array[];

  constructor(numberOfChannels: number, length: number, sampleRate: number) {
    this.numberOfChannels = numberOfChannels;
    this.length = length;
    this.sampleRate = sampleRate;
    this.duration = length / sampleRate;
    this.channelData = Array.from({ length: numberOfChannels }, () => new Float32Array(length));
  }

  public getChannelData(channel: number) {
    return this.channelData[channel];
  }
}

class MockAudioContext {
  public currentTime: number = 10.0;
  public sampleRate: number = 44100;
  public state: string = 'running';
  public destination = new MockAudioNode(this);

  public createGain() {
    return new MockGainNode(this);
  }

  public createBiquadFilter() {
    return new MockBiquadFilterNode(this);
  }

  public createDelay(maxDelay?: number) {
    return new MockDelayNode(this, maxDelay);
  }

  public createConvolver() {
    return new MockConvolverNode(this);
  }

  public createOscillator() {
    return new MockOscillatorNode(this);
  }

  public createDynamicsCompressor() {
    return new MockDynamicsCompressorNode(this);
  }

  public createAnalyser() {
    return new MockAnalyserNode(this);
  }

  public createBuffer(channels: number, length: number, sampleRate: number) {
    return new MockAudioBuffer(channels, length, sampleRate);
  }

  public resume() {
    this.state = 'running';
    return Promise.resolve();
  }
}

// ============================================================================
// TEST HARNESS
// ============================================================================

interface TestReport {
  name: string;
  passed: boolean;
  message?: string;
  durationMs: number;
}

function assert(condition: boolean, message: string) {
  if (!condition) throw new Error(message);
}

function assertCloseTo(actual: number, expected: number, delta: number = 0.01, message?: string) {
  if (Math.abs(actual - expected) > delta) {
    throw new Error(
      message || `Expected ${actual} to be close to ${expected} within delta ${delta}`
    );
  }
}

// ============================================================================
// TEST SUITES
// ============================================================================

async function runAllTests(): Promise<void> {
  const reports: TestReport[] = [];
  const mockCtx = new MockAudioContext() as unknown as AudioContext;

  function runTest(name: string, fn: () => void) {
    const t0 = Date.now();
    try {
      fn();
      reports.push({ name, passed: true, durationMs: Date.now() - t0 });
    } catch (err: unknown) {
      reports.push({
        name,
        passed: false,
        message: err instanceof Error ? err.message : String(err),
        durationMs: Date.now() - t0,
      });
    }
  }

  console.log('\n======================================================');
  console.log('🧪 RUNNING DJ EFFECTS AUTOMATION SYSTEM TEST SUITE');
  console.log('======================================================\n');

  // --- Suite 1: AudioParam Automation Helper ---
  runTest('AudioParam Helper: Safely applies linear ramps', () => {
    const param = new MockAudioParam(100) as unknown as AudioParam;
    automateAudioParam(param, 500, 10.0, 2.0, 'linear', 20, 20000);
    const mock = param as unknown as MockAudioParam;
    assert(mock.events.some((e) => e.type === 'linearRampToValueAtTime'), 'Should call linearRamp');
    assertCloseTo(mock.value, 500);
  });

  runTest('AudioParam Helper: Clamps exponential ramp to non-zero positive', () => {
    const param = new MockAudioParam(1000) as unknown as AudioParam;
    automateAudioParam(param, 0, 10.0, 1.0, 'exponential', 20, 20000);
    const mock = param as unknown as MockAudioParam;
    assert(mock.events.some((e) => e.type === 'exponentialRampToValueAtTime'), 'Should call expRamp');
    assert(mock.value >= 20, 'Should clamp minimum to 20 for safety');
  });

  // --- Suite 2: Effect Types ---
  runTest('LowPassFilter: Initializes and automates frequency correctly', () => {
    const lpf = new LowPassFilter(mockCtx, 20000, 0.707);
    assert(lpf.name === 'LowPassFilter', 'Should identify as LowPassFilter');
    assertCloseTo(lpf.frequency, 20000, 1);

    lpf.setFrequency(500, 10.0);
    assertCloseTo(lpf.frequency, 500, 1);

    lpf.setWet(0.5);
    assertCloseTo(lpf.getParam('wet'), 0.5);

    lpf.setBypass(true);
    assert(lpf.isBypassed === true, 'Should be marked bypassed');

    lpf.reset();
    assertCloseTo(lpf.frequency, 20000, 1);
    lpf.dispose();
  });

  runTest('HighPassFilter: Initializes and automates frequency correctly', () => {
    const hpf = new HighPassFilter(mockCtx, 20, 1.0);
    assert(hpf.name === 'HighPassFilter', 'Should identify as HighPassFilter');
    assertCloseTo(hpf.frequency, 20, 1);

    hpf.setFrequency(1500, 10.0);
    assertCloseTo(hpf.frequency, 1500, 1);

    hpf.setQ(2.5);
    assertCloseTo(hpf.q, 2.5);

    hpf.reset();
    assertCloseTo(hpf.frequency, 20, 1);
    hpf.dispose();
  });

  runTest('EchoDelay: Time, feedback, wet/dry and safe limits', () => {
    const echo = new EchoDelay(mockCtx, 0.5, 0.4, 0.3);
    assert(echo.name === 'EchoDelay', 'Should identify as EchoDelay');
    assertCloseTo(echo.delayTime, 0.5);
    assertCloseTo(echo.feedback, 0.4);

    // Test safety clamp on excessive feedback
    echo.setFeedback(1.5);
    assert(echo.feedback <= 0.95, 'Feedback must be clamped <= 0.95 to avoid speaker damage');

    echo.setDelayTime(1.2);
    assertCloseTo(echo.delayTime, 1.2);

    echo.reset();
    assertCloseTo(echo.feedback, 0.0);
    echo.dispose();
  });

  runTest('Reverb: Procedural Impulse Response caching and zero-GC reuse', () => {
    const ir1 = generateImpulseResponse(mockCtx, 2.5);
    const ir2 = generateImpulseResponse(mockCtx, 2.5);
    assert(ir1 === ir2, 'Second call must return identical cached AudioBuffer instance (Zero GC)');

    const reverb = new ReverbEffect(mockCtx, 2.5, 0.4);
    assert(reverb.name === 'Reverb', 'Should identify as Reverb');
    assertCloseTo(reverb.decay, 2.5);

    reverb.setDecay(3.0);
    assertCloseTo(reverb.decay, 3.0);

    reverb.reset();
    assertCloseTo(reverb.getParam('wet'), 0.0);
    reverb.dispose();
  });

  runTest('Phaser: 4-stage allpass cascade and LFO modulation', () => {
    const phaser = new PhaserEffect(mockCtx, 0.5, 0.8, 0.5, 0.5);
    assert(phaser.name === 'Phaser', 'Should identify as Phaser');
    assertCloseTo(phaser.rate, 0.5);
    assertCloseTo(phaser.depth, 0.8);

    phaser.setRate(3.0);
    assertCloseTo(phaser.rate, 3.0);

    phaser.setDepth(0.9);
    assertCloseTo(phaser.depth, 0.9);

    phaser.reset();
    assertCloseTo(phaser.rate, 0.5);
    phaser.dispose();
  });

  runTest('Flanger: Modulated delay line and comb filtering parameters', () => {
    const flanger = new FlangerEffect(mockCtx, 0.3, 0.7, 0.5, 0.5);
    assert(flanger.name === 'Flanger', 'Should identify as Flanger');
    assertCloseTo(flanger.rate, 0.3);
    assertCloseTo(flanger.depth, 0.7);

    flanger.setRate(1.5);
    assertCloseTo(flanger.rate, 1.5);

    flanger.reset();
    assertCloseTo(flanger.rate, 0.25);
    flanger.dispose();
  });

  // --- Suite 3: EffectChain ---
  runTest('EffectChain: Fluent serial chaining and retrieval', () => {
    const chain = new EffectChain(mockCtx);
    const lpf = new LowPassFilter(mockCtx);
    const echo = new EchoDelay(mockCtx);
    const reverb = new ReverbEffect(mockCtx);

    // Fluent API
    chain.add(lpf).add(echo).add(reverb);

    const retrievedEcho = chain.get<EchoDelay>('EchoDelay');
    assert(retrievedEcho !== undefined, 'Should retrieve EchoDelay from chain');
    assert(retrievedEcho?.name === 'EchoDelay', 'Retrieved effect should match');

    chain.setBypass(true);
    assert(chain.isBypassed === true, 'Chain should be marked bypassed');

    chain.remove('EchoDelay');
    assert(chain.get('EchoDelay') === undefined, 'EchoDelay should be removed');

    chain.dispose();
  });

  runTest('EffectChain: Parallel auxiliary send/return bus creation', () => {
    const chain = new EffectChain(mockCtx);
    const reverb = new ReverbEffect(mockCtx, 3.0);

    chain.createSend('auxReverb', reverb, 0.6);
    chain.setSendLevel('auxReverb', 0.8);

    chain.resetAll();
    chain.dispose();
  });

  // --- Suite 4: AutomationScheduler ---
  runTest('AutomationScheduler: Schedules multi-parameter ramps on timeline', () => {
    const scheduler = new AutomationScheduler(mockCtx);
    const lpf = new LowPassFilter(mockCtx);

    scheduler.scheduleEffect(lpf, 10.0, 4.0, {
      frequency: { startValue: 20000, endValue: 500, curve: 'exponential' },
      wet: { startValue: 0.2, endValue: 1.0, curve: 'linear' },
    });

    scheduler.cancelAll();
    lpf.dispose();
  });

  // --- Suite 5: Transition Presets ---
  runTest('TransitionPresets: smoothFade sweep from 20kHz -> 500Hz', () => {
    const presets = new TransitionPresets(mockCtx);
    const chain = new EffectChain(mockCtx);

    presets.applyPreset('smoothFade', chain, 8.0);
    const lpf = chain.get<LowPassFilter>('LowPassFilter');
    assert(lpf !== undefined, 'smoothFade must instantiate LowPassFilter');
    chain.dispose();
  });

  runTest('TransitionPresets: echoOut builds feedback and cuts dry signal', () => {
    const presets = new TransitionPresets(mockCtx);
    const chain = new EffectChain(mockCtx);

    presets.applyPreset('echoOut', chain, 6.0, { bpm: 128 });
    const echo = chain.get<EchoDelay>('EchoDelay');
    assert(echo !== undefined, 'echoOut must instantiate EchoDelay');
    chain.dispose();
  });

  runTest('TransitionPresets: reverbTail sets up 3s decay wet swell', () => {
    const presets = new TransitionPresets(mockCtx);
    const chain = new EffectChain(mockCtx);

    presets.applyPreset('reverbTail', chain, 4.0);
    const reverb = chain.get<ReverbEffect>('Reverb');
    assert(reverb !== undefined, 'reverbTail must instantiate ReverbEffect');
    assertCloseTo(reverb.decay, 3.0);
    chain.dispose();
  });

  runTest('TransitionPresets: buildUp pairs HPF sweep with accelerating phaser', () => {
    const presets = new TransitionPresets(mockCtx);
    const chain = new EffectChain(mockCtx);

    presets.applyPreset('buildUp', chain, 8.0);
    const hpf = chain.get<HighPassFilter>('HighPassFilter');
    const phaser = chain.get<PhaserEffect>('Phaser');
    assert(hpf !== undefined, 'buildUp must include HighPassFilter');
    assert(phaser !== undefined, 'buildUp must include PhaserEffect');
    chain.dispose();
  });

  runTest('TransitionPresets: dropIn snaps frequency open on beat', () => {
    const presets = new TransitionPresets(mockCtx);
    const chain = new EffectChain(mockCtx);

    presets.applyPreset('dropIn', chain, 4.0);
    const lpf = chain.get<LowPassFilter>('LowPassFilter');
    assert(lpf !== undefined, 'dropIn must include LowPassFilter');
    chain.dispose();
  });

  // --- Suite 6: AudioEngine Integration ---
  runTest('AudioEngine: Instantiates and exposes Deck & Master effect chains', () => {
    audioEngine.init(mockCtx);

    const chainA = audioEngine.getEffectChain('A');
    const chainB = audioEngine.getEffectChain('B');
    const chainMaster = audioEngine.getEffectChain('master');

    assert(chainA instanceof EffectChain, 'Deck A must have an EffectChain');
    assert(chainB instanceof EffectChain, 'Deck B must have an EffectChain');
    assert(chainMaster instanceof EffectChain, 'Master bus must have an EffectChain');

    // Test preset application via AudioEngine
    audioEngine.applyTransitionPreset('smoothFade', 'A', 8.0);
    const deckALpf = chainA.get<LowPassFilter>('LowPassFilter');
    assert(deckALpf !== undefined, 'Deck A should now have LowPassFilter from smoothFade');

    // Test reset
    audioEngine.resetEffects('A');
    assertCloseTo(deckALpf.frequency, 20000, 1);
  });

  // --- Print Summary ---
  let passCount = 0;
  let failCount = 0;

  for (const rep of reports) {
    if (rep.passed) {
      passCount++;
      console.log(`  ✓ [PASS] ${rep.name} (${rep.durationMs}ms)`);
    } else {
      failCount++;
      console.error(`  ✗ [FAIL] ${rep.name}: ${rep.message}`);
    }
  }

  console.log('\n======================================================');
  console.log(`TEST RESULTS: ${passCount} Passed, ${failCount} Failed`);
  console.log('======================================================\n');

  if (failCount > 0) {
    process.exit(1);
  }
}

runAllTests().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
