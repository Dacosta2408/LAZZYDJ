// Master effects that stay on until they are switched off again.

export type FxName =
  | 'echo' | 'reverb' | 'flanger' | 'phaser' | 'gate' | 'filter' | 'crush' | 'build'
  | 'delay' | 'pingpong' | 'tremolo' | 'distort' | 'looper' | 'noise'
  | 'autofilter' | 'bandpass' | 'highpass' | 'lowpass' | 'combo' | 'crushecho'
  | 'noisepulse' | 'repeater' | 'shepard' | 'brake' | 'echobrake';

export const FX_LIST: Array<{ name: FxName; label: string }> = [
  { name: 'echo', label: 'ECHO' },
  { name: 'reverb', label: 'REVERB' },
  { name: 'flanger', label: 'FLANGER' },
  { name: 'phaser', label: 'PHASER' },
  { name: 'gate', label: 'GATE' },
  { name: 'filter', label: 'FILTER' },
  { name: 'crush', label: 'CRUSH' },
  { name: 'build', label: 'BUILD' },
  { name: 'delay', label: 'DELAY' },
  { name: 'pingpong', label: 'PING PONG' },
  { name: 'tremolo', label: 'TREMOLO' },
  { name: 'distort', label: 'DISTORT' },
  { name: 'looper', label: 'LOOPER' },
  { name: 'noise', label: 'NOISE' },
  { name: 'autofilter', label: 'AUTO FILT' },
  { name: 'bandpass', label: 'BAND PASS' },
  { name: 'highpass', label: 'HIGH PASS' },
  { name: 'lowpass', label: 'LOW PASS' },
  { name: 'combo', label: 'COMBO FILT' },
  { name: 'crushecho', label: 'CRUSH ECHO' },
  { name: 'noisepulse', label: 'PULSE' },
  { name: 'repeater', label: 'REPEATER' },
  { name: 'shepard', label: 'SHEPARD' },
  { name: 'brake', label: 'BRAKE' },
  { name: 'echobrake', label: 'ECHO BRAKE' },
];

// These happen once instead of staying on
export const ONE_SHOTS: FxName[] = ['brake', 'echobrake'];

interface Unit {
  stop: () => void;
}

export class FxRack {
  public readonly input: GainNode;
  public readonly output: GainNode;
  private ctx: AudioContext;
  private dry: GainNode;
  private active = new Map<FxName, Unit>();
  private impulse: AudioBuffer | null = null;

  constructor(ctx: AudioContext) {
    this.ctx = ctx;
    this.input = ctx.createGain();
    this.output = ctx.createGain();
    this.dry = ctx.createGain();
    this.input.connect(this.dry);
    this.dry.connect(this.output);
  }

  public isOn(name: FxName) {
    return this.active.has(name);
  }

  public allOff() {
    for (const name of [...this.active.keys()]) this.set(name, false, 120);
  }

  public set(name: FxName, on: boolean, bpm: number) {
    const running = this.active.get(name);
    if (!on) {
      if (!running) return;
      running.stop();
      this.active.delete(name);
    } else if (!running) {
      this.active.set(name, this.build(name, 60 / Math.max(60, bpm || 120)));
    }
    // Effects that change the whole sound turn the clean signal down
    const inserts: FxName[] = ['filter', 'gate', 'crush', 'build', 'tremolo', 'distort', 'looper',
      'autofilter', 'bandpass', 'highpass', 'lowpass', 'combo', 'noisepulse', 'repeater'];
    const clean = inserts.some((fx) => this.active.has(fx)) ? 0 : 1;
    this.dry.gain.setTargetAtTime(clean, this.ctx.currentTime, 0.02);
  }

  private build(name: FxName, beat: number): Unit {
    const ctx = this.ctx;
    const nodes: AudioNode[] = [];
    const sources: AudioScheduledSourceNode[] = [];
    const make = <T extends AudioNode>(node: T) => {
      nodes.push(node);
      return node;
    };
    const gain = (value: number) => {
      const node = make(ctx.createGain());
      node.gain.value = value;
      return node;
    };
    const lfo = (frequency: number, depth: number, target: AudioParam, type: OscillatorType = 'sine') => {
      const osc = make(ctx.createOscillator());
      osc.type = type;
      osc.frequency.value = frequency;
      const amount = gain(depth);
      osc.connect(amount);
      amount.connect(target);
      osc.start();
      sources.push(osc);
    };

    const send = gain(0);
    const ret = gain(0);
    this.input.connect(send);
    ret.connect(this.output);

    if (name === 'echo') {
      const delay = make(ctx.createDelay(4));
      delay.delayTime.value = beat * 0.75;
      const feedback = gain(0.55);
      const tone = make(ctx.createBiquadFilter());
      tone.type = 'highpass';
      tone.frequency.value = 300;
      send.connect(delay);
      delay.connect(tone);
      tone.connect(feedback);
      feedback.connect(delay);
      tone.connect(ret);
    } else if (name === 'reverb') {
      const room = make(ctx.createConvolver());
      room.buffer = this.roomImpulse();
      send.connect(room);
      room.connect(ret);
    } else if (name === 'flanger') {
      const delay = make(ctx.createDelay(0.05));
      delay.delayTime.value = 0.004;
      const feedback = gain(0.6);
      lfo(1 / (beat * 8), 0.003, delay.delayTime);
      send.connect(delay);
      delay.connect(feedback);
      feedback.connect(delay);
      delay.connect(ret);
    } else if (name === 'phaser') {
      let last: AudioNode = send;
      for (let i = 0; i < 4; i++) {
        const stage = make(ctx.createBiquadFilter());
        stage.type = 'allpass';
        stage.frequency.value = 700 + i * 500;
        stage.Q.value = 1;
        lfo(1 / (beat * 4), 500 + i * 250, stage.frequency);
        last.connect(stage);
        last = stage;
      }
      last.connect(ret);
    } else if (name === 'gate') {
      const chop = gain(0.5);
      lfo(2 / beat, 0.5, chop.gain, 'square');
      send.connect(chop);
      chop.connect(ret);
    } else if (name === 'filter') {
      const filter = make(ctx.createBiquadFilter());
      filter.type = 'lowpass';
      filter.frequency.value = 2000;
      filter.Q.value = 6;
      lfo(1 / (beat * 8), 1700, filter.frequency);
      send.connect(filter);
      filter.connect(ret);
    } else if (name === 'crush') {
      const shaper = make(ctx.createWaveShaper());
      const curve = new Float32Array(4096);
      for (let i = 0; i < curve.length; i++) curve[i] = Math.round(((i / (curve.length - 1)) * 2 - 1) * 8) / 8;
      shaper.curve = curve;
      send.connect(shaper);
      shaper.connect(ret);
    } else if (name === 'delay') {
      const delay = make(ctx.createDelay(4));
      delay.delayTime.value = beat / 2;
      const feedback = gain(0.4);
      send.connect(delay);
      delay.connect(feedback);
      feedback.connect(delay);
      delay.connect(ret);
    } else if (name === 'pingpong') {
      // Repeats bounce from left to right
      const left = make(ctx.createDelay(4));
      const right = make(ctx.createDelay(4));
      left.delayTime.value = right.delayTime.value = beat * 0.75;
      const toRight = gain(0.6);
      const toLeft = gain(0.6);
      const sides = make(ctx.createChannelMerger(2));
      send.connect(left);
      left.connect(sides, 0, 0);
      left.connect(toRight);
      toRight.connect(right);
      right.connect(sides, 0, 1);
      right.connect(toLeft);
      toLeft.connect(left);
      sides.connect(ret);
    } else if (name === 'tremolo') {
      const wobble = gain(0.55);
      lfo(2 / beat, 0.45, wobble.gain);
      send.connect(wobble);
      wobble.connect(ret);
    } else if (name === 'distort') {
      const shaper = make(ctx.createWaveShaper());
      const curve = new Float32Array(4096);
      for (let i = 0; i < curve.length; i++) curve[i] = Math.tanh(((i / (curve.length - 1)) * 2 - 1) * 6);
      shaper.curve = curve;
      shaper.oversample = '4x';
      send.connect(shaper);
      shaper.connect(ret);
    } else if (name === 'looper') {
      // Holds the beat that starts now and keeps repeating it
      const delay = make(ctx.createDelay(4));
      delay.delayTime.value = beat;
      const feedback = gain(1);
      send.connect(ret);
      send.connect(delay);
      delay.connect(feedback);
      feedback.connect(delay);
      delay.connect(ret);
    } else if (name === 'autofilter' || name === 'bandpass' || name === 'highpass' || name === 'lowpass' || name === 'noisepulse') {
      const filter = make(ctx.createBiquadFilter());
      filter.type = name === 'bandpass' ? 'bandpass' : name === 'highpass' || name === 'noisepulse' ? 'highpass' : 'lowpass';
      filter.frequency.value = { autofilter: 2400, bandpass: 1200, highpass: 700, lowpass: 900, noisepulse: 1300 }[name];
      filter.Q.value = name === 'autofilter' ? 5 : name === 'bandpass' ? 1.2 : 2;
      // The moving ones follow the beat
      if (name === 'autofilter') lfo(1 / beat, 2100, filter.frequency, 'sawtooth');
      if (name === 'noisepulse') lfo(1 / beat, 1200, filter.frequency);
      send.connect(filter);
      filter.connect(ret);
    } else if (name === 'combo') {
      // Low pass and high pass taking turns over 8 beats
      const high = make(ctx.createBiquadFilter());
      const low = make(ctx.createBiquadFilter());
      high.type = 'highpass';
      low.type = 'lowpass';
      high.frequency.value = 720;
      low.frequency.value = 9500;
      high.Q.value = low.Q.value = 2;
      lfo(1 / (beat * 8), 700, high.frequency);
      lfo(1 / (beat * 8), 9000, low.frequency);
      send.connect(high);
      high.connect(low);
      low.connect(ret);
    } else if (name === 'crushecho') {
      const delay = make(ctx.createDelay(4));
      delay.delayTime.value = beat;
      const feedback = gain(0.5);
      const shaper = make(ctx.createWaveShaper());
      const curve = new Float32Array(4096);
      for (let i = 0; i < curve.length; i++) curve[i] = Math.round(((i / (curve.length - 1)) * 2 - 1) * 6) / 6;
      shaper.curve = curve;
      send.connect(delay);
      delay.connect(feedback);
      feedback.connect(delay);
      delay.connect(shaper);
      shaper.connect(ret);
    } else if (name === 'repeater') {
      // Stutters the half beat that starts now
      const delay = make(ctx.createDelay(4));
      delay.delayTime.value = beat / 2;
      const feedback = gain(1);
      send.connect(ret);
      send.connect(delay);
      delay.connect(feedback);
      feedback.connect(delay);
      delay.connect(ret);
    } else if (name === 'shepard') {
      // Three rising sweeps, spaced so it seems to climb for ever (4 beats each)
      for (let i = 0; i < 3; i++) {
        const band = make(ctx.createBiquadFilter());
        band.type = 'bandpass';
        band.Q.value = 5;
        band.frequency.value = 2200;
        const osc = make(ctx.createOscillator());
        osc.type = 'sawtooth';
        osc.frequency.value = 1 / (beat * 4);
        const depth = gain(1900);
        osc.connect(depth);
        depth.connect(band.frequency);
        osc.start(ctx.currentTime + (i * beat * 4) / 3);
        sources.push(osc);
        send.connect(band);
        band.connect(ret);
      }
    } else if (name === 'noise') {
      // A rising wash of noise over the music, every 8 beats
      const noise = make(ctx.createBufferSource());
      noise.buffer = this.noiseBuffer();
      noise.loop = true;
      const band = make(ctx.createBiquadFilter());
      band.type = 'bandpass';
      band.Q.value = 2;
      band.frequency.value = 4200;
      lfo(1 / (beat * 8), 3900, band.frequency, 'sawtooth');
      noise.connect(band);
      band.connect(ret);
      noise.start();
      sources.push(noise);
    } else {
      // Build: the bass is swept away over 16 beats
      const filter = make(ctx.createBiquadFilter());
      filter.type = 'highpass';
      filter.Q.value = 3;
      filter.frequency.setValueAtTime(30, ctx.currentTime);
      filter.frequency.exponentialRampToValueAtTime(2500, ctx.currentTime + beat * 16);
      send.connect(filter);
      filter.connect(ret);
    }

    const level = {
      echo: 0.7, reverb: 0.6, flanger: 0.8, phaser: 0.9, gate: 1, filter: 0.9, crush: 0.8, build: 1,
      delay: 0.6, pingpong: 0.6, tremolo: 1, distort: 0.3, looper: 1, noise: 0.3,
      autofilter: 0.9, bandpass: 1.2, highpass: 1, lowpass: 1, combo: 0.9, crushecho: 0.6,
      noisepulse: 1, repeater: 1, shepard: 0.8, brake: 0, echobrake: 0,
    }[name];
    if (name === 'looper' || name === 'repeater') {
      // Only the first piece goes in
      send.gain.setValueAtTime(1, ctx.currentTime);
      send.gain.setValueAtTime(0, ctx.currentTime + (name === 'looper' ? beat : beat / 2));
      ret.gain.setValueAtTime(level, ctx.currentTime);
    } else {
      send.gain.setTargetAtTime(1, ctx.currentTime, 0.01);
      ret.gain.setTargetAtTime(level, ctx.currentTime, 0.02);
    }

    return {
      stop: () => {
        const now = ctx.currentTime;
        send.gain.cancelScheduledValues(now);
        send.gain.setTargetAtTime(0, now, 0.02);
        ret.gain.setTargetAtTime(0, now, 0.08);
        window.setTimeout(() => {
          sources.forEach((source) => source.stop());
          this.input.disconnect(send);
          nodes.forEach((node) => node.disconnect());
        }, 600);
      },
    };
  }

  private noise: AudioBuffer | null = null;

  private noiseBuffer() {
    if (this.noise) return this.noise;
    this.noise = this.ctx.createBuffer(1, this.ctx.sampleRate * 2, this.ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return this.noise;
  }

  private roomImpulse() {
    if (this.impulse) return this.impulse;
    const length = Math.floor(this.ctx.sampleRate * 2.5);
    this.impulse = this.ctx.createBuffer(2, length, this.ctx.sampleRate);
    for (let channel = 0; channel < 2; channel++) {
      const data = this.impulse.getChannelData(channel);
      for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 3);
    }
    return this.impulse;
  }
}
