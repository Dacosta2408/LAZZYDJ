// Keeps a song's pitch the same when its tempo changes.
// The deck plays faster or slower, and this node shifts the pitch back using Signalsmith Stretch.
import SignalsmithStretch from 'signalsmith-stretch';
// The audio thread needs the library file exactly as published; the build tool's rewritten copy does not run there
import workletSource from '../../node_modules/signalsmith-stretch/SignalsmithStretch.mjs?raw';

(SignalsmithStretch as any).moduleUrl = URL.createObjectURL(new Blob([workletSource], { type: 'text/javascript' }));

const UNITY = 0.001;
const FADE = 0.03;

export class KeyLockNode extends GainNode {
  private out: GainNode;
  private dryDelay: DelayNode;
  private dry: GainNode;
  private wet: GainNode;
  private stretch: any = null;
  private ratio = 1;
  private keyLock = true;
  private shift = 0; // extra semitones, used to match keys
  private engaged = false;
  private timer = 0;
  /** Delay added by the pitch shifter. Unshifted audio is delayed the same, so decks stay in time */
  public latencySeconds = 0;
  public readonly ready: Promise<void>;

  constructor(context: BaseAudioContext) {
    super(context as AudioContext);
    this.out = context.createGain();
    this.dryDelay = context.createDelay(1);
    this.dry = context.createGain();
    this.wet = context.createGain();
    this.wet.gain.value = 0;
    super.connect(this.dryDelay);
    this.dryDelay.connect(this.dry);
    this.dry.connect(this.out);
    this.wet.connect(this.out);
    this.ready = this.load(context as AudioContext);
  }

  private async load(context: AudioContext) {
    try {
      const stretch = await SignalsmithStretch(context, { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] });
      await stretch.configure({ blockMs: 80, intervalMs: 20 });
      this.latencySeconds = await stretch.latency();
      this.dryDelay.delayTime.value = this.latencySeconds;
      stretch.connect(this.wet);
      this.stretch = stretch;
      this.update();
    } catch (err) {
      console.warn('Key lock is not available; tempo changes will change the pitch.', err);
    }
  }

  private update() {
    if (!this.stretch) return;
    const correction = this.keyLock && Math.abs(this.ratio - 1) > UNITY ? -12 * Math.log2(this.ratio) : 0;
    const needed = correction !== 0 || this.shift !== 0;
    const now = this.context.currentTime;

    if (needed) {
      window.clearTimeout(this.timer);
      this.stretch.schedule({ active: true, semitones: correction + this.shift, tonalityHz: 8000 });
      if (this.engaged) return;
      this.engaged = true;
      super.connect(this.stretch);
      // Let the shifter fill up before switching over to it
      const start = now + this.latencySeconds + 0.03;
      this.fade(this.wet, 1, start);
      this.fade(this.dry, 0, start);
    } else if (this.engaged) {
      this.engaged = false;
      this.fade(this.dry, 1, now);
      this.fade(this.wet, 0, now);
      this.timer = window.setTimeout(() => {
        try {
          super.disconnect(this.stretch);
          this.stretch.schedule({ active: false });
        } catch {
          // already disconnected
        }
      }, 200);
    }
  }

  private fade(node: GainNode, value: number, at: number) {
    const now = this.context.currentTime;
    node.gain.cancelScheduledValues(now);
    node.gain.setValueAtTime(node.gain.value, now);
    node.gain.setValueAtTime(node.gain.value, at);
    node.gain.linearRampToValueAtTime(value, at + FADE);
  }

  public setStretchRatio(ratio: number) {
    this.ratio = Math.max(0.2, Math.min(4, ratio));
    this.update();
  }

  public setKeyLock(enabled: boolean) {
    this.keyLock = enabled;
    this.update();
  }

  public setTargetBpm(targetBpm: number, originalBpm?: number) {
    if (originalBpm && originalBpm > 0) this.setStretchRatio(targetBpm / originalBpm);
  }

  public setQuality(_quality: string) {}

  public setPitchShift(semitones: number) {
    this.shift = semitones;
    this.update();
  }

  public override connect(destination: any, output?: number, input?: number): any {
    return (this.out.connect as any)(destination, output, input);
  }

  public override disconnect(): void {
    this.out.disconnect();
  }
}
