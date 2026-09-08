/**
 * LAZZYDJ Professional Web Audio API Effects Automation System
 * 
 * Provides modular, CPU-efficient, click-free audio effects and timeline-accurate
 * automation for DJ transitions.
 * 
 * Architecture:
 * - Pure Web Audio API (zero external runtime dependencies).
 * - Real-time safe: pre-allocated nodes and cached impulse responses (no GC in audio loop).
 * - Multi-effect serial chaining & parallel send/return routing.
 * - Sub-millisecond sample-accurate scheduling via AudioParam automation curves.
 * - Production transition presets (smoothFade, echoOut, reverbTail, buildUp, dropIn).
 */

// ============================================================================
// TYPES & INTERFACES
// ============================================================================

export type AutomationCurve = 'linear' | 'exponential' | 'step' | 'target';

export interface AutomationParamTarget {
  startValue?: number;
  endValue: number;
  curve?: AutomationCurve;
  timeConstant?: number;
}

export interface AutomationParams {
  [paramName: string]: AutomationParamTarget | number;
}

export interface IBaseEffect {
  readonly name: string;
  readonly input: AudioNode;
  readonly output: AudioNode;
  isBypassed: boolean;

  setBypass(bypass: boolean, fadeDuration?: number): void;
  getParam(name: string): number;
  setParam(name: string, value: number, time?: number, curve?: AutomationCurve): void;
  reset(): void;
  dispose(): void;
}

export type TransitionPresetName =
  | 'smoothFade'
  | 'echoOut'
  | 'reverbTail'
  | 'buildUp'
  | 'dropIn';

export interface TransitionPresetOptions {
  bpm?: number;
  phraseBars?: number;
  wetAmount?: number;
  onComplete?: () => void;
}

// ============================================================================
// AUDIO PARAM HELPER (CLICK-FREE, EXPONENTIAL-SAFE RAMPING)
// ============================================================================

/**
 * Safely applies an automation ramp to an AudioParam on the Web Audio timeline.
 * Handles edge cases like exponential ramps with zero or negative targets,
 * avoids audio clicks by anchoring to current audioContext time, and enforces parameter limits.
 */
export function automateAudioParam(
  param: AudioParam,
  targetValue: number,
  startTime: number,
  duration: number,
  curve: AutomationCurve = 'linear',
  minValue: number = 0.0001,
  maxValue: number = 22050,
  timeConstant: number = 0.05
): void {
  // Clamp value to safe limits
  let safeTarget = Math.max(minValue, Math.min(maxValue, targetValue));

  // If duration is 0 or negative, execute step immediately
  if (duration <= 0.001 || curve === 'step') {
    param.setValueAtTime(safeTarget, startTime);
    return;
  }

  const endTime = startTime + duration;

  // Anchor current value at startTime to avoid abrupt discontinuous pops
  try {
    const currentValue = Math.max(minValue, Math.min(maxValue, param.value));
    param.setValueAtTime(currentValue, startTime);

    if (curve === 'exponential') {
      // Exponential ramps require strictly positive non-zero values
      const expStart = Math.max(minValue, currentValue);
      param.setValueAtTime(expStart, startTime);
      param.exponentialRampToValueAtTime(safeTarget, endTime);
    } else if (curve === 'target') {
      param.setTargetAtTime(safeTarget, startTime, timeConstant);
    } else {
      // Default linear ramp
      param.linearRampToValueAtTime(safeTarget, endTime);
    }
  } catch {
    // Graceful fallback in environments with strict AudioParam scheduling state
    param.setValueAtTime(safeTarget, endTime);
  }
}

// ============================================================================
// BASE EFFECT ABSTRACT CLASS
// ============================================================================

export abstract class BaseEffect implements IBaseEffect {
  public abstract readonly name: string;
  public readonly input: GainNode;
  public readonly output: GainNode;
  protected dryGain: GainNode;
  protected wetGain: GainNode;
  public isBypassed: boolean = false;
  protected ctx: AudioContext;

  constructor(ctx: AudioContext) {
    this.ctx = ctx;
    this.input = ctx.createGain();
    this.output = ctx.createGain();
    this.dryGain = ctx.createGain();
    this.wetGain = ctx.createGain();

    // Default: dry enabled, wet enabled
    this.dryGain.gain.value = 1.0;
    this.wetGain.gain.value = 1.0;

    this.input.connect(this.dryGain);
    this.dryGain.connect(this.output);
    this.wetGain.connect(this.output);
  }

  /**
   * Smoothly bypasses or activates the effect without audio clicks.
   */
  public setBypass(bypass: boolean, fadeDuration: number = 0.015): void {
    this.isBypassed = bypass;
    const now = this.ctx.currentTime;
    const dryTarget = bypass ? 1.0 : 0.0;
    const wetTarget = bypass ? 0.0 : 1.0;

    this.dryGain.gain.cancelScheduledValues(now);
    this.wetGain.gain.cancelScheduledValues(now);

    this.dryGain.gain.setValueAtTime(this.dryGain.gain.value, now);
    this.wetGain.gain.setValueAtTime(this.wetGain.gain.value, now);

    this.dryGain.gain.linearRampToValueAtTime(dryTarget, now + fadeDuration);
    this.wetGain.gain.linearRampToValueAtTime(wetTarget, now + fadeDuration);
  }

  public abstract getParam(name: string): number;
  public abstract setParam(name: string, value: number, time?: number, curve?: AutomationCurve): void;
  public abstract reset(): void;

  public dispose(): void {
    try {
      this.input.disconnect();
      this.dryGain.disconnect();
      this.wetGain.disconnect();
      this.output.disconnect();
    } catch {
      // Ignore already disconnected nodes
    }
  }
}

// ============================================================================
// 1. LOW-PASS FILTER (20Hz - 20kHz)
// ============================================================================

export class LowPassFilter extends BaseEffect {
  public readonly name = 'LowPassFilter';
  private filter: BiquadFilterNode;

  constructor(ctx: AudioContext, initialFreq: number = 20000, initialQ: number = 0.707) {
    super(ctx);
    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = Math.max(20, Math.min(20000, initialFreq));
    this.filter.Q.value = Math.max(0.1, Math.min(18, initialQ));

    // Connect: input -> filter -> wetGain -> output
    this.input.connect(this.filter);
    this.filter.connect(this.wetGain);

    // Initial state: 100% wet through filter (dryGain = 0)
    this.dryGain.gain.value = 0.0;
    this.wetGain.gain.value = 1.0;
  }

  public get frequency(): number {
    return this.filter.frequency.value;
  }

  public get q(): number {
    return this.filter.Q.value;
  }

  public setFrequency(freq: number, time: number = this.ctx.currentTime, curve: AutomationCurve = 'linear'): void {
    const safeFreq = Math.max(20, Math.min(20000, freq));
    automateAudioParam(this.filter.frequency, safeFreq, time, 0.02, curve, 20, 20000);
  }

  public setQ(q: number, time: number = this.ctx.currentTime): void {
    const safeQ = Math.max(0.1, Math.min(18, q));
    automateAudioParam(this.filter.Q, safeQ, time, 0.02, 'linear', 0.1, 18);
  }

  public setWet(wet: number, time: number = this.ctx.currentTime): void {
    const safeWet = Math.max(0, Math.min(1, wet));
    automateAudioParam(this.wetGain.gain, safeWet, time, 0.02, 'linear', 0, 1);
    automateAudioParam(this.dryGain.gain, 1 - safeWet, time, 0.02, 'linear', 0, 1);
  }

  public getParam(name: string): number {
    switch (name.toLowerCase()) {
      case 'frequency':
      case 'freq':
        return this.filter.frequency.value;
      case 'q':
      case 'resonance':
        return this.filter.Q.value;
      case 'wet':
        return this.wetGain.gain.value;
      default:
        return 0;
    }
  }

  public setParam(name: string, value: number, time: number = this.ctx.currentTime, curve: AutomationCurve = 'linear'): void {
    switch (name.toLowerCase()) {
      case 'frequency':
      case 'freq':
        this.setFrequency(value, time, curve);
        break;
      case 'q':
      case 'resonance':
        this.setQ(value, time);
        break;
      case 'wet':
        this.setWet(value, time);
        break;
    }
  }

  public reset(): void {
    const now = this.ctx.currentTime;
    this.filter.frequency.cancelScheduledValues(now);
    this.filter.frequency.setValueAtTime(20000, now);
    this.filter.Q.setValueAtTime(0.707, now);
    this.dryGain.gain.setValueAtTime(0.0, now);
    this.wetGain.gain.setValueAtTime(1.0, now);
    this.isBypassed = false;
  }

  public override dispose(): void {
    super.dispose();
    this.filter.disconnect();
  }
}

// ============================================================================
// 2. HIGH-PASS FILTER (20Hz - 20kHz)
// ============================================================================

export class HighPassFilter extends BaseEffect {
  public readonly name = 'HighPassFilter';
  private filter: BiquadFilterNode;

  constructor(ctx: AudioContext, initialFreq: number = 20, initialQ: number = 0.707) {
    super(ctx);
    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'highpass';
    this.filter.frequency.value = Math.max(20, Math.min(20000, initialFreq));
    this.filter.Q.value = Math.max(0.1, Math.min(18, initialQ));

    this.input.connect(this.filter);
    this.filter.connect(this.wetGain);

    this.dryGain.gain.value = 0.0;
    this.wetGain.gain.value = 1.0;
  }

  public get frequency(): number {
    return this.filter.frequency.value;
  }

  public get q(): number {
    return this.filter.Q.value;
  }

  public setFrequency(freq: number, time: number = this.ctx.currentTime, curve: AutomationCurve = 'linear'): void {
    const safeFreq = Math.max(20, Math.min(20000, freq));
    automateAudioParam(this.filter.frequency, safeFreq, time, 0.02, curve, 20, 20000);
  }

  public setQ(q: number, time: number = this.ctx.currentTime): void {
    const safeQ = Math.max(0.1, Math.min(18, q));
    automateAudioParam(this.filter.Q, safeQ, time, 0.02, 'linear', 0.1, 18);
  }

  public setWet(wet: number, time: number = this.ctx.currentTime): void {
    const safeWet = Math.max(0, Math.min(1, wet));
    automateAudioParam(this.wetGain.gain, safeWet, time, 0.02, 'linear', 0, 1);
    automateAudioParam(this.dryGain.gain, 1 - safeWet, time, 0.02, 'linear', 0, 1);
  }

  public getParam(name: string): number {
    switch (name.toLowerCase()) {
      case 'frequency':
      case 'freq':
        return this.filter.frequency.value;
      case 'q':
      case 'resonance':
        return this.filter.Q.value;
      case 'wet':
        return this.wetGain.gain.value;
      default:
        return 0;
    }
  }

  public setParam(name: string, value: number, time: number = this.ctx.currentTime, curve: AutomationCurve = 'linear'): void {
    switch (name.toLowerCase()) {
      case 'frequency':
      case 'freq':
        this.setFrequency(value, time, curve);
        break;
      case 'q':
      case 'resonance':
        this.setQ(value, time);
        break;
      case 'wet':
        this.setWet(value, time);
        break;
    }
  }

  public reset(): void {
    const now = this.ctx.currentTime;
    this.filter.frequency.cancelScheduledValues(now);
    this.filter.frequency.setValueAtTime(20, now);
    this.filter.Q.setValueAtTime(0.707, now);
    this.dryGain.gain.setValueAtTime(0.0, now);
    this.wetGain.gain.setValueAtTime(1.0, now);
    this.isBypassed = false;
  }

  public override dispose(): void {
    super.dispose();
    this.filter.disconnect();
  }
}

// ============================================================================
// 3. ECHO / DELAY (Time: 0-2s, Feedback: 0-0.9, Wet/Dry Mix)
// ============================================================================

export class EchoDelay extends BaseEffect {
  public readonly name = 'EchoDelay';
  private delayNode: DelayNode;
  private feedbackGain: GainNode;
  private dampingFilter: BiquadFilterNode;

  constructor(
    ctx: AudioContext,
    time: number = 0.375,
    feedback: number = 0.4,
    wet: number = 0.35,
    dampingFreq: number = 4200
  ) {
    super(ctx);

    // Max delay buffer pre-allocated to 2.5 seconds to prevent re-allocations
    this.delayNode = ctx.createDelay(2.5);
    this.delayNode.delayTime.value = Math.max(0.001, Math.min(2.0, time));

    this.feedbackGain = ctx.createGain();
    // Safety clamp feedback <= 0.92 to avoid runaway self-oscillation
    this.feedbackGain.gain.value = Math.max(0, Math.min(0.92, feedback));

    // Damping filter softens repeats like classic analog/dub tape delay
    this.dampingFilter = ctx.createBiquadFilter();
    this.dampingFilter.type = 'lowpass';
    this.dampingFilter.frequency.value = dampingFreq;
    this.dampingFilter.Q.value = 0.707;

    // Signal Routing:
    // input -> delayNode -> dampingFilter -> feedbackGain -> delayNode (feedback loop)
    // delayNode -> wetGain -> output
    this.input.connect(this.delayNode);
    this.delayNode.connect(this.dampingFilter);
    this.dampingFilter.connect(this.feedbackGain);
    this.feedbackGain.connect(this.delayNode);
    this.dampingFilter.connect(this.wetGain);

    this.dryGain.gain.value = 1.0;
    this.wetGain.gain.value = Math.max(0, Math.min(1, wet));
  }

  public get delayTime(): number {
    return this.delayNode.delayTime.value;
  }

  public get feedback(): number {
    return this.feedbackGain.gain.value;
  }

  public setDelayTime(time: number, now: number = this.ctx.currentTime): void {
    const safeTime = Math.max(0.001, Math.min(2.0, time));
    automateAudioParam(this.delayNode.delayTime, safeTime, now, 0.05, 'linear', 0.001, 2.0);
  }

  public setFeedback(fb: number, now: number = this.ctx.currentTime): void {
    const safeFb = Math.max(0, Math.min(0.92, fb));
    automateAudioParam(this.feedbackGain.gain, safeFb, now, 0.03, 'linear', 0, 0.95);
  }

  public setWet(wet: number, now: number = this.ctx.currentTime): void {
    const safeWet = Math.max(0, Math.min(1, wet));
    automateAudioParam(this.wetGain.gain, safeWet, now, 0.02, 'linear', 0, 1);
  }

  public setDry(dry: number, now: number = this.ctx.currentTime): void {
    const safeDry = Math.max(0, Math.min(1, dry));
    automateAudioParam(this.dryGain.gain, safeDry, now, 0.02, 'linear', 0, 1);
  }

  public getParam(name: string): number {
    switch (name.toLowerCase()) {
      case 'time':
      case 'delaytime':
        return this.delayNode.delayTime.value;
      case 'feedback':
      case 'fb':
        return this.feedbackGain.gain.value;
      case 'wet':
        return this.wetGain.gain.value;
      case 'dry':
        return this.dryGain.gain.value;
      default:
        return 0;
    }
  }

  public setParam(name: string, value: number, time: number = this.ctx.currentTime, curve: AutomationCurve = 'linear'): void {
    switch (name.toLowerCase()) {
      case 'time':
      case 'delaytime':
        automateAudioParam(this.delayNode.delayTime, value, time, 0.05, curve, 0.001, 2.0);
        break;
      case 'feedback':
      case 'fb':
        automateAudioParam(this.feedbackGain.gain, value, time, 0.03, curve, 0, 0.95);
        break;
      case 'wet':
        automateAudioParam(this.wetGain.gain, value, time, 0.02, curve, 0, 1);
        break;
      case 'dry':
        automateAudioParam(this.dryGain.gain, value, time, 0.02, curve, 0, 1);
        break;
    }
  }

  public reset(): void {
    const now = this.ctx.currentTime;
    this.delayNode.delayTime.cancelScheduledValues(now);
    this.feedbackGain.gain.cancelScheduledValues(now);
    this.wetGain.gain.cancelScheduledValues(now);
    this.dryGain.gain.cancelScheduledValues(now);

    this.delayNode.delayTime.setValueAtTime(0.375, now);
    this.feedbackGain.gain.setValueAtTime(0.0, now);
    this.wetGain.gain.setValueAtTime(0.0, now);
    this.dryGain.gain.setValueAtTime(1.0, now);
  }

  public override dispose(): void {
    super.dispose();
    this.delayNode.disconnect();
    this.dampingFilter.disconnect();
    this.feedbackGain.disconnect();
  }
}

// ============================================================================
// 4. REVERB (Impulse Response, Wet/Dry Mix, Decay Time, Zero-GC Cache)
// ============================================================================

// Memory-efficient global cache of procedural Impulse Responses
// Eliminates memory allocation and garbage collection pauses during live mixing
const REVERB_IR_CACHE = new Map<string, AudioBuffer>();

export function generateImpulseResponse(ctx: AudioContext, decaySeconds: number): AudioBuffer {
  const roundedDecay = Math.round(Math.max(0.2, Math.min(8.0, decaySeconds)) * 10) / 10;
  const cacheKey = `${ctx.sampleRate}_${roundedDecay}`;

  const cached = REVERB_IR_CACHE.get(cacheKey);
  if (cached) return cached;

  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * roundedDecay);
  const buffer = ctx.createBuffer(2, length, sampleRate);
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);

  // Procedural stereo decorrelated exponential decay with simulated room diffusion
  const decayRate = 3.5 / roundedDecay;
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const envelope = Math.exp(-t * decayRate);

    // Decorrelated white noise burst with subtle stereo panning
    const noiseL = (Math.random() * 2 - 1) * envelope;
    const noiseR = (Math.random() * 2 - 1) * envelope;

    left[i] = noiseL;
    right[i] = noiseR;
  }

  REVERB_IR_CACHE.set(cacheKey, buffer);
  return buffer;
}

export class ReverbEffect extends BaseEffect {
  public readonly name = 'Reverb';
  private convolver: ConvolverNode;
  private highCutFilter: BiquadFilterNode;
  private currentDecay: number;

  constructor(ctx: AudioContext, decaySeconds: number = 2.5, wet: number = 0.3) {
    super(ctx);
    this.currentDecay = decaySeconds;
    this.convolver = ctx.createConvolver();
    this.convolver.buffer = generateImpulseResponse(ctx, decaySeconds);

    // High cut filter on reverb return to simulate air absorption
    this.highCutFilter = ctx.createBiquadFilter();
    this.highCutFilter.type = 'lowpass';
    this.highCutFilter.frequency.value = 5500;

    // Routing: input -> convolver -> highCutFilter -> wetGain -> output
    this.input.connect(this.convolver);
    this.convolver.connect(this.highCutFilter);
    this.highCutFilter.connect(this.wetGain);

    this.dryGain.gain.value = 1.0;
    this.wetGain.gain.value = Math.max(0, Math.min(1, wet));
  }

  public get decay(): number {
    return this.currentDecay;
  }

  public setDecay(decaySeconds: number): void {
    this.currentDecay = Math.max(0.2, Math.min(8.0, decaySeconds));
    this.convolver.buffer = generateImpulseResponse(this.ctx, this.currentDecay);
  }

  public setWet(wet: number, time: number = this.ctx.currentTime): void {
    const safeWet = Math.max(0, Math.min(1, wet));
    automateAudioParam(this.wetGain.gain, safeWet, time, 0.03, 'linear', 0, 1);
  }

  public setDry(dry: number, time: number = this.ctx.currentTime): void {
    const safeDry = Math.max(0, Math.min(1, dry));
    automateAudioParam(this.dryGain.gain, safeDry, time, 0.03, 'linear', 0, 1);
  }

  public getParam(name: string): number {
    switch (name.toLowerCase()) {
      case 'decay':
        return this.currentDecay;
      case 'wet':
        return this.wetGain.gain.value;
      case 'dry':
        return this.dryGain.gain.value;
      default:
        return 0;
    }
  }

  public setParam(name: string, value: number, time: number = this.ctx.currentTime, curve: AutomationCurve = 'linear'): void {
    switch (name.toLowerCase()) {
      case 'decay':
        this.setDecay(value);
        break;
      case 'wet':
        automateAudioParam(this.wetGain.gain, value, time, 0.03, curve, 0, 1);
        break;
      case 'dry':
        automateAudioParam(this.dryGain.gain, value, time, 0.03, curve, 0, 1);
        break;
    }
  }

  public reset(): void {
    const now = this.ctx.currentTime;
    this.wetGain.gain.cancelScheduledValues(now);
    this.dryGain.gain.cancelScheduledValues(now);
    this.wetGain.gain.setValueAtTime(0.0, now);
    this.dryGain.gain.setValueAtTime(1.0, now);
  }

  public override dispose(): void {
    super.dispose();
    this.convolver.disconnect();
    this.highCutFilter.disconnect();
  }
}

// ============================================================================
// 5. PHASER (Rate: 0.1-5Hz, Depth: 0-1, Feedback: 0-0.9, 4-Stage All-Pass)
// ============================================================================

export class PhaserEffect extends BaseEffect {
  public readonly name = 'Phaser';
  private allpassFilters: BiquadFilterNode[] = [];
  private lfo: OscillatorNode;
  private lfoGain: GainNode;
  private feedbackGain: GainNode;
  private currentRate: number = 0.5;
  private currentDepth: number = 0.8;
  private baseFrequency: number = 1000;

  constructor(
    ctx: AudioContext,
    rate: number = 0.5,
    depth: number = 0.8,
    feedback: number = 0.5,
    wet: number = 0.5
  ) {
    super(ctx);
    this.currentRate = Math.max(0.1, Math.min(5.0, rate));
    this.currentDepth = Math.max(0, Math.min(1.0, depth));

    // Cascade of 4 allpass filter stages
    const numStages = 4;
    for (let i = 0; i < numStages; i++) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'allpass';
      filter.frequency.value = this.baseFrequency;
      filter.Q.value = 1.0;
      this.allpassFilters.push(filter);
    }

    // Connect all-pass stages in series
    for (let i = 0; i < numStages - 1; i++) {
      this.allpassFilters[i].connect(this.allpassFilters[i + 1]);
    }

    // Feedback loop from last stage back to first stage
    this.feedbackGain = ctx.createGain();
    this.feedbackGain.gain.value = Math.max(0, Math.min(0.9, feedback));
    this.allpassFilters[numStages - 1].connect(this.feedbackGain);
    this.feedbackGain.connect(this.allpassFilters[0]);

    // LFO Modulation of allpass center frequencies
    this.lfo = ctx.createOscillator();
    this.lfo.type = 'sine';
    this.lfo.frequency.value = this.currentRate;

    this.lfoGain = ctx.createGain();
    // Depth controls modulation amplitude in Hz (e.g. +/- 800Hz sweep)
    this.lfoGain.gain.value = this.currentDepth * 800;

    this.lfo.connect(this.lfoGain);

    // Connect LFO output directly into frequency AudioParam of all stages
    for (const filter of this.allpassFilters) {
      this.lfoGain.connect(filter.frequency);
    }

    // Input to first filter, last filter to wet
    this.input.connect(this.allpassFilters[0]);
    this.allpassFilters[numStages - 1].connect(this.wetGain);

    this.dryGain.gain.value = 1.0;
    this.wetGain.gain.value = Math.max(0, Math.min(1, wet));

    try {
      this.lfo.start();
    } catch {
      // Ignore if already running
    }
  }

  public get rate(): number {
    return this.lfo.frequency.value;
  }

  public get depth(): number {
    return this.currentDepth;
  }

  public get feedback(): number {
    return this.feedbackGain.gain.value;
  }

  public setRate(rate: number, time: number = this.ctx.currentTime): void {
    const safeRate = Math.max(0.1, Math.min(5.0, rate));
    this.currentRate = safeRate;
    automateAudioParam(this.lfo.frequency, safeRate, time, 0.05, 'linear', 0.1, 5.0);
  }

  public setDepth(depth: number, time: number = this.ctx.currentTime): void {
    const safeDepth = Math.max(0, Math.min(1.0, depth));
    this.currentDepth = safeDepth;
    const modHz = safeDepth * 800;
    automateAudioParam(this.lfoGain.gain, modHz, time, 0.05, 'linear', 0, 1800);
  }

  public setFeedback(fb: number, time: number = this.ctx.currentTime): void {
    const safeFb = Math.max(0, Math.min(0.9, fb));
    automateAudioParam(this.feedbackGain.gain, safeFb, time, 0.03, 'linear', 0, 0.9);
  }

  public setWet(wet: number, time: number = this.ctx.currentTime): void {
    const safeWet = Math.max(0, Math.min(1, wet));
    automateAudioParam(this.wetGain.gain, safeWet, time, 0.02, 'linear', 0, 1);
  }

  public getParam(name: string): number {
    switch (name.toLowerCase()) {
      case 'rate':
        return this.lfo.frequency.value;
      case 'depth':
        return this.currentDepth;
      case 'feedback':
      case 'fb':
        return this.feedbackGain.gain.value;
      case 'wet':
        return this.wetGain.gain.value;
      default:
        return 0;
    }
  }

  public setParam(name: string, value: number, time: number = this.ctx.currentTime, curve: AutomationCurve = 'linear'): void {
    switch (name.toLowerCase()) {
      case 'rate':
        automateAudioParam(this.lfo.frequency, value, time, 0.05, curve, 0.1, 5.0);
        break;
      case 'depth':
        this.setDepth(value, time);
        break;
      case 'feedback':
      case 'fb':
        automateAudioParam(this.feedbackGain.gain, value, time, 0.03, curve, 0, 0.9);
        break;
      case 'wet':
        automateAudioParam(this.wetGain.gain, value, time, 0.02, curve, 0, 1);
        break;
    }
  }

  public reset(): void {
    const now = this.ctx.currentTime;
    this.setRate(0.5, now);
    this.setDepth(0.0, now);
    this.setFeedback(0.0, now);
    this.wetGain.gain.setValueAtTime(0.0, now);
    this.dryGain.gain.setValueAtTime(1.0, now);
  }

  public override dispose(): void {
    super.dispose();
    try {
      this.lfo.stop();
      this.lfo.disconnect();
      this.lfoGain.disconnect();
      this.feedbackGain.disconnect();
      for (const filter of this.allpassFilters) {
        filter.disconnect();
      }
    } catch {
      // Handle node cleanup safely
    }
  }
}

// ============================================================================
// 6. FLANGER (Modulated Delay Line 1-10ms, LFO, Feedback, Comb Filtering)
// ============================================================================

export class FlangerEffect extends BaseEffect {
  public readonly name = 'Flanger';
  private delayNode: DelayNode;
  private lfo: OscillatorNode;
  private lfoGain: GainNode;
  private feedbackGain: GainNode;
  private currentRate: number = 0.25;
  private currentDepth: number = 0.7;
  private baseDelay: number = 0.0035; // 3.5ms nominal center

  constructor(
    ctx: AudioContext,
    rate: number = 0.25,
    depth: number = 0.7,
    feedback: number = 0.6,
    wet: number = 0.5
  ) {
    super(ctx);
    this.currentRate = Math.max(0.1, Math.min(5.0, rate));
    this.currentDepth = Math.max(0, Math.min(1.0, depth));

    // Short delay buffer (max 20ms)
    this.delayNode = ctx.createDelay(0.025);
    this.delayNode.delayTime.value = this.baseDelay;

    // Feedback loop creates resonant flanger metallic peaks
    this.feedbackGain = ctx.createGain();
    this.feedbackGain.gain.value = Math.max(0, Math.min(0.9, feedback));

    // LFO modulates delayTime
    this.lfo = ctx.createOscillator();
    this.lfo.type = 'triangle'; // triangle produces even frequency sweep
    this.lfo.frequency.value = this.currentRate;

    this.lfoGain = ctx.createGain();
    // Depth modulates delayTime by up to +/- 2.5ms
    this.lfoGain.gain.value = this.currentDepth * 0.0025;

    this.lfo.connect(this.lfoGain);
    this.lfoGain.connect(this.delayNode.delayTime);

    // Feedback routing
    this.input.connect(this.delayNode);
    this.delayNode.connect(this.feedbackGain);
    this.feedbackGain.connect(this.delayNode);
    this.delayNode.connect(this.wetGain);

    this.dryGain.gain.value = 1.0;
    this.wetGain.gain.value = Math.max(0, Math.min(1, wet));

    try {
      this.lfo.start();
    } catch {
      // Ignore if already active
    }
  }

  public get rate(): number {
    return this.lfo.frequency.value;
  }

  public get depth(): number {
    return this.currentDepth;
  }

  public get feedback(): number {
    return this.feedbackGain.gain.value;
  }

  public setRate(rate: number, time: number = this.ctx.currentTime): void {
    const safeRate = Math.max(0.1, Math.min(5.0, rate));
    this.currentRate = safeRate;
    automateAudioParam(this.lfo.frequency, safeRate, time, 0.05, 'linear', 0.1, 5.0);
  }

  public setDepth(depth: number, time: number = this.ctx.currentTime): void {
    const safeDepth = Math.max(0, Math.min(1.0, depth));
    this.currentDepth = safeDepth;
    const modSeconds = safeDepth * 0.0025;
    automateAudioParam(this.lfoGain.gain, modSeconds, time, 0.05, 'linear', 0, 0.01);
  }

  public setFeedback(fb: number, time: number = this.ctx.currentTime): void {
    const safeFb = Math.max(0, Math.min(0.9, fb));
    automateAudioParam(this.feedbackGain.gain, safeFb, time, 0.03, 'linear', 0, 0.9);
  }

  public setWet(wet: number, time: number = this.ctx.currentTime): void {
    const safeWet = Math.max(0, Math.min(1, wet));
    automateAudioParam(this.wetGain.gain, safeWet, time, 0.02, 'linear', 0, 1);
  }

  public getParam(name: string): number {
    switch (name.toLowerCase()) {
      case 'rate':
        return this.lfo.frequency.value;
      case 'depth':
        return this.currentDepth;
      case 'feedback':
      case 'fb':
        return this.feedbackGain.gain.value;
      case 'wet':
        return this.wetGain.gain.value;
      default:
        return 0;
    }
  }

  public setParam(name: string, value: number, time: number = this.ctx.currentTime, curve: AutomationCurve = 'linear'): void {
    switch (name.toLowerCase()) {
      case 'rate':
        automateAudioParam(this.lfo.frequency, value, time, 0.05, curve, 0.1, 5.0);
        break;
      case 'depth':
        this.setDepth(value, time);
        break;
      case 'feedback':
      case 'fb':
        automateAudioParam(this.feedbackGain.gain, value, time, 0.03, curve, 0, 0.9);
        break;
      case 'wet':
        automateAudioParam(this.wetGain.gain, value, time, 0.02, curve, 0, 1);
        break;
    }
  }

  public reset(): void {
    const now = this.ctx.currentTime;
    this.setRate(0.25, now);
    this.setDepth(0.0, now);
    this.setFeedback(0.0, now);
    this.wetGain.gain.setValueAtTime(0.0, now);
    this.dryGain.gain.setValueAtTime(1.0, now);
  }

  public override dispose(): void {
    super.dispose();
    try {
      this.lfo.stop();
      this.lfo.disconnect();
      this.lfoGain.disconnect();
      this.delayNode.disconnect();
      this.feedbackGain.disconnect();
    } catch {
      // Clean up smoothly
    }
  }
}

// ============================================================================
// AUTOMATION SCHEDULER
// ============================================================================

export class AutomationScheduler {
  private ctx: AudioContext;
  private activeTimers: Set<ReturnType<typeof setTimeout>> = new Set();

  constructor(ctx: AudioContext) {
    this.ctx = ctx;
  }

  /**
   * Schedules precise Web Audio timeline automations on an effect.
   * 
   * Example:
   * scheduleEffect(lowPass, startTime, duration, {
   *   frequency: { startValue: 20000, endValue: 500, curve: 'exponential' }
   * });
   */
  public scheduleEffect(
    effect: IBaseEffect,
    startTime: number,
    duration: number,
    params: AutomationParams
  ): void {
    const safeStart = Math.max(this.ctx.currentTime, startTime);

    for (const [paramName, config] of Object.entries(params)) {
      if (typeof config === 'number') {
        effect.setParam(paramName, config, safeStart, 'linear');
      } else {
        const { startValue, endValue, curve = 'linear' } = config;

        // Apply start value if specified
        if (typeof startValue === 'number') {
          effect.setParam(paramName, startValue, safeStart, 'step');
        }

        // Schedule ramp to endValue over duration
        // Note: For frequency parameters, use exponential ramps
        const isFreq = paramName.toLowerCase().includes('freq');
        const effectiveCurve = curve || (isFreq ? 'exponential' : 'linear');

        // Allow micro delay to ensure start anchor registers
        const rampStart = safeStart + 0.002;
        const rampDuration = Math.max(0.01, duration - 0.002);

        // Schedule the target at end of duration
        const timerId = setTimeout(() => {
          this.activeTimers.delete(timerId);
        }, (safeStart - this.ctx.currentTime + duration) * 1000 + 100);

        this.activeTimers.add(timerId);

        // Use effect's param setter with curve
        if (effect instanceof LowPassFilter && paramName.toLowerCase().includes('freq')) {
          automateAudioParam(
            (effect as unknown as { filter: BiquadFilterNode }).filter.frequency,
            endValue,
            rampStart,
            rampDuration,
            effectiveCurve,
            20,
            20000
          );
        } else if (effect instanceof HighPassFilter && paramName.toLowerCase().includes('freq')) {
          automateAudioParam(
            (effect as unknown as { filter: BiquadFilterNode }).filter.frequency,
            endValue,
            rampStart,
            rampDuration,
            effectiveCurve,
            20,
            20000
          );
        } else if (effect instanceof EchoDelay && paramName.toLowerCase().includes('fb')) {
          automateAudioParam(
            (effect as unknown as { feedbackGain: GainNode }).feedbackGain.gain,
            endValue,
            rampStart,
            rampDuration,
            effectiveCurve,
            0,
            0.95
          );
        } else {
          effect.setParam(paramName, endValue, rampStart, effectiveCurve);
        }
      }
    }
  }

  public cancelAll(): void {
    for (const timer of this.activeTimers) {
      clearTimeout(timer);
    }
    this.activeTimers.clear();
  }
}

// ============================================================================
// EFFECT CHAIN CLASS
// ============================================================================

export interface ParallelSend {
  name: string;
  effect: IBaseEffect;
  sendGain: GainNode;
  returnGain: GainNode;
}

export class EffectChain {
  public readonly input: GainNode;
  public readonly output: GainNode;
  private effects: IBaseEffect[] = [];
  private sends: Map<string, ParallelSend> = new Map();
  private ctx: AudioContext;
  private scheduler: AutomationScheduler;
  public isBypassed: boolean = false;

  constructor(ctx: AudioContext) {
    this.ctx = ctx;
    this.input = ctx.createGain();
    this.output = ctx.createGain();
    this.scheduler = new AutomationScheduler(ctx);

    // Initial pass-through
    this.rebuildChain();
  }

  /**
   * Appends an effect to the serial processing chain.
   * Fluent API: chain.add(lpf).add(echo).add(reverb)
   */
  public add(effect: IBaseEffect): this {
    if (!this.effects.includes(effect)) {
      this.effects.push(effect);
      this.rebuildChain();
    }
    return this;
  }

  /**
   * Removes an effect by instance or name.
   */
  public remove(effectOrName: IBaseEffect | string): this {
    const index = this.effects.findIndex((e) =>
      typeof effectOrName === 'string' ? e.name === effectOrName : e === effectOrName
    );

    if (index !== -1) {
      const removed = this.effects.splice(index, 1)[0];
      removed.dispose();
      this.rebuildChain();
    }
    return this;
  }

  /**
   * Retrieves an effect in the chain by name.
   */
  public get<T extends IBaseEffect = IBaseEffect>(name: string): T | undefined {
    return this.effects.find((e) => e.name.toLowerCase() === name.toLowerCase()) as T | undefined;
  }

  /**
   * Creates a parallel auxiliary send bus (e.g. Master Reverb/Echo send).
   */
  public createSend(name: string, effect: IBaseEffect, returnGainLevel: number = 0.5): this {
    const sendGain = this.ctx.createGain();
    const returnGain = this.ctx.createGain();

    sendGain.gain.value = 0.0;
    returnGain.gain.value = Math.max(0, Math.min(1, returnGainLevel));

    this.input.connect(sendGain);
    sendGain.connect(effect.input);
    effect.output.connect(returnGain);
    returnGain.connect(this.output);

    this.sends.set(name, {
      name,
      effect,
      sendGain,
      returnGain,
    });

    return this;
  }

  /**
   * Sets send level for a parallel effect bus.
   */
  public setSendLevel(name: string, level: number, rampTime: number = 0.02): void {
    const send = this.sends.get(name);
    if (send) {
      const now = this.ctx.currentTime;
      automateAudioParam(send.sendGain.gain, level, now, rampTime, 'linear', 0, 1);
    }
  }

  /**
   * Reconnects all serial effects in sequence:
   * input -> effect[0] -> effect[1] -> ... -> output
   */
  private rebuildChain(): void {
    try {
      this.input.disconnect();
      for (const effect of this.effects) {
        effect.output.disconnect();
      }
    } catch {
      // Ignore disconnect errors
    }

    // Reconnect parallel sends
    for (const send of this.sends.values()) {
      try {
        this.input.connect(send.sendGain);
      } catch {
        // Send already connected
      }
    }

    if (this.effects.length === 0 || this.isBypassed) {
      this.input.connect(this.output);
      return;
    }

    // Connect input to first effect
    this.input.connect(this.effects[0].input);

    // Connect intermediate effects
    for (let i = 0; i < this.effects.length - 1; i++) {
      this.effects[i].output.connect(this.effects[i + 1].input);
    }

    // Connect last effect to output
    this.effects[this.effects.length - 1].output.connect(this.output);
  }

  public setBypass(bypass: boolean): this {
    this.isBypassed = bypass;
    this.rebuildChain();
    return this;
  }

  public resetAll(): void {
    this.scheduler.cancelAll();
    for (const effect of this.effects) {
      effect.reset();
    }
    for (const send of this.sends.values()) {
      send.effect.reset();
      send.sendGain.gain.setValueAtTime(0, this.ctx.currentTime);
    }
  }

  public connect(destination: AudioNode): this {
    this.output.connect(destination);
    return this;
  }

  public disconnect(): this {
    this.output.disconnect();
    return this;
  }

  public dispose(): void {
    this.resetAll();
    for (const effect of this.effects) {
      effect.dispose();
    }
    this.effects = [];
    for (const send of this.sends.values()) {
      send.effect.dispose();
      send.sendGain.disconnect();
      send.returnGain.disconnect();
    }
    this.sends.clear();
    this.input.disconnect();
    this.output.disconnect();
  }
}

// ============================================================================
// TRANSITION PRESETS ENGINE
// ============================================================================

/**
 * Applies transition-specific sound design automation over duration.
 * 
 * Supported Presets:
 * 1. smoothFade: LowPass sweep from 20kHz -> 500Hz over 16 bars
 * 2. echoOut: Echo with increasing feedback (0.3 -> 0.7) then cut
 * 3. reverbTail: Reverb with 3s decay, triggered at transition end
 * 4. buildUp: HighPass sweep + phaser increasing rate
 * 5. dropIn: LowPass snap from 200Hz -> 20kHz on beat
 */
export class TransitionPresets {
  private ctx: AudioContext;

  constructor(ctx: AudioContext) {
    this.ctx = ctx;
  }

  /**
   * Applies the requested preset to an EffectChain or Deck.
   */
  public applyPreset(
    preset: TransitionPresetName,
    chain: EffectChain,
    duration: number = 8.0,
    options: TransitionPresetOptions = {}
  ): void {
    const startTime = this.ctx.currentTime;
    const safeDuration = Math.max(0.1, duration);

    switch (preset) {
      case 'smoothFade':
        this.applySmoothFade(chain, startTime, safeDuration, options);
        break;
      case 'echoOut':
        this.applyEchoOut(chain, startTime, safeDuration, options);
        break;
      case 'reverbTail':
        this.applyReverbTail(chain, startTime, safeDuration, options);
        break;
      case 'buildUp':
        this.applyBuildUp(chain, startTime, safeDuration, options);
        break;
      case 'dropIn':
        this.applyDropIn(chain, startTime, safeDuration, options);
        break;
    }

    if (options.onComplete) {
      setTimeout(options.onComplete, safeDuration * 1000);
    }
  }

  /**
   * 1. smoothFade: LowPass sweep from 20kHz -> 500Hz over transition duration (e.g. 16 bars)
   */
  private applySmoothFade(
    chain: EffectChain,
    startTime: number,
    duration: number,
    options: TransitionPresetOptions
  ): void {
    let lpf = chain.get<LowPassFilter>('LowPassFilter');
    if (!lpf) {
      lpf = new LowPassFilter(this.ctx, 20000, 0.9);
      chain.add(lpf);
    }

    lpf.reset();
    lpf.setWet(options.wetAmount ?? 1.0, startTime);

    // Initial frequency 20kHz
    automateAudioParam(
      (lpf as unknown as { filter: BiquadFilterNode }).filter.frequency,
      500,
      startTime,
      duration,
      'exponential',
      20,
      20000
    );
  }

  /**
   * 2. echoOut: Echo with increasing feedback (0.3 -> 0.7) then cut
   */
  private applyEchoOut(
    chain: EffectChain,
    startTime: number,
    duration: number,
    options: TransitionPresetOptions
  ): void {
    let echo = chain.get<EchoDelay>('EchoDelay');
    if (!echo) {
      // 3/16 dotted-eighth echo delay default or calculated from BPM
      const bpm = options.bpm || 124;
      const beatSec = 60 / bpm;
      const echoTime = beatSec * 0.75; // dotted 8th note
      echo = new EchoDelay(this.ctx, echoTime, 0.3, 0.4);
      chain.add(echo);
    }

    echo.reset();
    // Wet blend increases as feedback rises
    echo.setWet(0.3, startTime);
    echo.setFeedback(0.3, startTime);

    const buildDuration = duration * 0.75;
    const cutTime = startTime + buildDuration;

    // Ramp feedback from 0.3 -> 0.7
    automateAudioParam(
      (echo as unknown as { feedbackGain: GainNode }).feedbackGain.gain,
      0.72,
      startTime,
      buildDuration,
      'linear',
      0,
      0.95
    );

    // Increase wet mix
    automateAudioParam(
      (echo as unknown as { wetGain: GainNode }).wetGain.gain,
      0.85,
      startTime,
      buildDuration,
      'linear',
      0,
      1
    );

    // Cut dry signal at 75% point, leaving only the hypnotic echo tail
    automateAudioParam(
      (echo as unknown as { dryGain: GainNode }).dryGain.gain,
      0.0,
      cutTime,
      0.05,
      'linear',
      0,
      1
    );
  }

  /**
   * 3. reverbTail: Reverb with 3s decay, triggered at transition end
   */
  private applyReverbTail(
    chain: EffectChain,
    startTime: number,
    duration: number,
    _options: TransitionPresetOptions
  ): void {
    let reverb = chain.get<ReverbEffect>('Reverb');
    if (!reverb) {
      reverb = new ReverbEffect(this.ctx, 3.0, 0.0);
      chain.add(reverb);
    } else {
      reverb.setDecay(3.0);
    }

    // Trigger near transition end (e.g. last 20% or instant drop)
    const triggerTime = startTime + Math.max(0, duration - 1.5);
    reverb.reset();

    // Sudden swell of reverb wet to 0.75 while dry drops
    automateAudioParam(
      (reverb as unknown as { wetGain: GainNode }).wetGain.gain,
      0.8,
      triggerTime,
      0.4,
      'linear',
      0,
      1
    );

    // Dry cuts out smoothly leaving lush 3s tail
    automateAudioParam(
      (reverb as unknown as { dryGain: GainNode }).dryGain.gain,
      0.0,
      triggerTime + 0.2,
      0.3,
      'linear',
      0,
      1
    );
  }

  /**
   * 4. buildUp: HighPass sweep (20Hz -> 1800Hz) + phaser increasing rate (0.2Hz -> 3.5Hz)
   */
  private applyBuildUp(
    chain: EffectChain,
    startTime: number,
    duration: number,
    _options: TransitionPresetOptions
  ): void {
    let hpf = chain.get<HighPassFilter>('HighPassFilter');
    if (!hpf) {
      hpf = new HighPassFilter(this.ctx, 20, 1.2);
      chain.add(hpf);
    }

    let phaser = chain.get<PhaserEffect>('Phaser');
    if (!phaser) {
      phaser = new PhaserEffect(this.ctx, 0.2, 0.8, 0.6, 0.5);
      chain.add(phaser);
    }

    hpf.reset();
    phaser.reset();

    hpf.setWet(1.0, startTime);
    phaser.setWet(0.6, startTime);
    phaser.setDepth(0.85, startTime);

    // HPF sweeps from 20Hz -> 1800Hz removing sub & bass energy
    automateAudioParam(
      (hpf as unknown as { filter: BiquadFilterNode }).filter.frequency,
      1800,
      startTime,
      duration,
      'exponential',
      20,
      20000
    );

    // Phaser accelerates from slow swirl (0.2Hz) to fast jet swoosh (3.5Hz)
    automateAudioParam(
      (phaser as unknown as { lfo: OscillatorNode }).lfo.frequency,
      3.5,
      startTime,
      duration,
      'linear',
      0.1,
      5.0
    );
  }

  /**
   * 5. dropIn: LowPass snap from 200Hz -> 20kHz on the beat
   */
  private applyDropIn(
    chain: EffectChain,
    startTime: number,
    duration: number,
    _options: TransitionPresetOptions
  ): void {
    let lpf = chain.get<LowPassFilter>('LowPassFilter');
    if (!lpf) {
      lpf = new LowPassFilter(this.ctx, 200, 1.4);
      chain.add(lpf);
    }

    lpf.reset();
    lpf.setWet(1.0, startTime);

    // Hold at muffled 200Hz until drop time, then snap open to 20kHz in 20ms
    const snapTime = startTime + Math.max(0, duration - 0.05);

    automateAudioParam(
      (lpf as unknown as { filter: BiquadFilterNode }).filter.frequency,
      200,
      startTime,
      duration - 0.05,
      'step',
      20,
      20000
    );

    automateAudioParam(
      (lpf as unknown as { filter: BiquadFilterNode }).filter.frequency,
      20000,
      snapTime,
      0.03,
      'exponential',
      20,
      20000
    );
  }
}

// ============================================================================
// EFFECTS MANAGER (INTEGRATION HUB FOR AUDIO ENGINE)
// ============================================================================

export class EffectsManager {
  private ctx: AudioContext | null = null;
  public deckAChain: EffectChain | null = null;
  public deckBChain: EffectChain | null = null;
  public deckCChain: EffectChain | null = null;
  public deckDChain: EffectChain | null = null;
  public masterChain: EffectChain | null = null;
  public presets: TransitionPresets | null = null;

  public init(ctx: AudioContext): void {
    if (this.ctx === ctx && this.deckAChain) return;
    this.ctx = ctx;

    // Pre-warm impulse responses in background
    generateImpulseResponse(ctx, 1.5);
    generateImpulseResponse(ctx, 3.0);

    // Initialize individual chains
    this.deckAChain = new EffectChain(ctx);
    this.deckBChain = new EffectChain(ctx);
    this.deckCChain = new EffectChain(ctx);
    this.deckDChain = new EffectChain(ctx);
    this.masterChain = new EffectChain(ctx);
    this.presets = new TransitionPresets(ctx);
  }

  /**
   * High-level helper: applyPreset('smoothFade', 'A', duration)
   */
  public applyPreset(
    preset: TransitionPresetName,
    target: 'A' | 'B' | 'C' | 'D' | 'master' | EffectChain,
    duration: number = 8.0,
    options: TransitionPresetOptions = {}
  ): void {
    if (!this.presets) return;

    let chain: EffectChain | null = null;
    if (target instanceof EffectChain) {
      chain = target;
    } else if (target === 'A') {
      chain = this.deckAChain;
    } else if (target === 'B') {
      chain = this.deckBChain;
    } else if (target === 'C') {
      chain = this.deckCChain;
    } else if (target === 'D') {
      chain = this.deckDChain;
    } else if (target === 'master') {
      chain = this.masterChain;
    }

    if (chain) {
      this.presets.applyPreset(preset, chain, duration, options);
    }
  }

  public resetDeck(deckId: 'A' | 'B' | 'C' | 'D'): void {
    let chain: EffectChain | null = null;
    if (deckId === 'A') chain = this.deckAChain;
    else if (deckId === 'B') chain = this.deckBChain;
    else if (deckId === 'C') chain = this.deckCChain;
    else if (deckId === 'D') chain = this.deckDChain;
    if (chain) chain.resetAll();
  }

  public resetAll(): void {
    this.deckAChain?.resetAll();
    this.deckBChain?.resetAll();
    this.deckCChain?.resetAll();
    this.deckDChain?.resetAll();
    this.masterChain?.resetAll();
  }

  public dispose(): void {
    this.deckAChain?.dispose();
    this.deckBChain?.dispose();
    this.deckCChain?.dispose();
    this.deckDChain?.dispose();
    this.masterChain?.dispose();
    this.deckAChain = null;
    this.deckBChain = null;
    this.deckCChain = null;
    this.deckDChain = null;
    this.masterChain = null;
    this.presets = null;
  }
}

// Global singleton instance for easy import across audio components
export const effectsManager = new EffectsManager();
