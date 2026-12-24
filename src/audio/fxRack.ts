// Master effects that stay on until they are switched off again.

export type FxName = 'echo' | 'reverb' | 'flanger' | 'phaser' | 'gate' | 'filter' | 'crush' | 'build';

export const FX_LIST: Array<{ name: FxName; label: string }> = [
  { name: 'echo', label: 'ECHO' },
  { name: 'reverb', label: 'REVERB' },
  { name: 'flanger', label: 'FLANGER' },
  { name: 'phaser', label: 'PHASER' },
  { name: 'gate', label: 'GATE' },
  { name: 'filter', label: 'FILTER' },
  { name: 'crush', label: 'CRUSH' },
  { name: 'build', label: 'BUILD' },
];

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
    const inserts: FxName[] = ['filter', 'gate', 'crush', 'build'];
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

    const level = { echo: 0.7, reverb: 0.6, flanger: 0.8, phaser: 0.9, gate: 1, filter: 0.9, crush: 0.8, build: 1 }[name];
    send.gain.setTargetAtTime(1, ctx.currentTime, 0.01);
    ret.gain.setTargetAtTime(level, ctx.currentTime, 0.02);

    return {
      stop: () => {
        const now = ctx.currentTime;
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
