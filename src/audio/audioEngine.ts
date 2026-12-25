import { Track, TransitionStyle } from '../types';
import { ensureAudio, holdAudio, releaseAudio } from './audioCache';
import { gridFor } from './beatGrid';
import { updateStoredTrack } from '../utils/libraryStore';
import { detectBpm, detectKey, extractWaveformData } from './analyzer';
import {
  TimeStretchNode,
  TimeStretchOptions,
  TimeStretchQuality,
} from './TimeStretchNode';
import { KeyLockNode } from './KeyLockNode';
import { FxRack } from './fxRack';
import { getSettings } from '../utils/settings';
import { loudnessGain } from '../utils/loudness';
import {
  EffectChain,
  EffectsManager,
  effectsManager,
  TransitionPresetName,
  TransitionPresetOptions,
} from './effects';

interface StemNodes {
  drumsFilter: BiquadFilterNode;
  drumsGain: GainNode;
  bassFilter: BiquadFilterNode;
  bassGain: GainNode;
  vocalFilter: BiquadFilterNode;
  vocalGain: GainNode;
}

interface DeckAudioNodes {
  source: AudioBufferSourceNode | null;
  track: Track | null;
  startTime: number;
  pauseOffset: number;
  playbackRate: number;
  isPlaying: boolean;
  ended?: boolean; // true when the track played to its end
  loop?: { start: number; end: number } | null;

  // Time-Stretching & Key Lock
  timeStretchNode: KeyLockNode;
  timeStretchRatio: number;
  targetBpm: number | null;
  timeStretchQuality: TimeStretchQuality;
  keyLock: boolean;
  pitchShiftSemitones: number;

  // Stems
  stems: StemNodes;
  // Separated stems of the song on this deck, as 8 channels (drums, bass, other, vocals)
  stemBuffer?: AudioBuffer | null;
  stemTrackId?: string;
  stemOn?: boolean[];
  stemMix?: number[] | null; // part levels set by Auto Mix during a transition
  stemInput?: ChannelSplitterNode;
  stemGains?: GainNode[];
  stemPairs?: ChannelMergerNode[];

  // Auto volume, ahead of the EQ
  trim: GainNode;

  // 3-Band EQ
  eqHigh: BiquadFilterNode;
  eqMid: BiquadFilterNode;
  eqLow: BiquadFilterNode;

  // Filter (LPF/HPF)
  filterLpf: BiquadFilterNode;
  filterHpf: BiquadFilterNode;

  // Deck Volume & Gain
  deckGain: GainNode;
  faderGain: GainNode;

  // Analyzer for VU & Waveform
  analyser: AnalyserNode;
  analyserData: Uint8Array;

  // Modular Effects Processing Chain
  effectChain: EffectChain;
}

class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private masterAnalyser: AnalyserNode | null = null;
  private masterAnalyserData: Uint8Array | null = null;

  public masterEffectChain: EffectChain | null = null;
  public fx: FxRack | null = null;
  public effectsManager: EffectsManager = effectsManager;

  public deckA!: DeckAudioNodes;
  public deckB!: DeckAudioNodes;
  public deckC!: DeckAudioNodes;
  public deckD!: DeckAudioNodes;
  private crossfaderPosition = 0; // -1 (Deck A) to +1 (Deck B)
  public crossfaderCurve: 'linear' | 'logarithmic' | 'exponential' = 'logarithmic';
  private crossfaderAssignments: Record<'A' | 'B' | 'C' | 'D', 'A' | 'B' | 'THRU'> = {
    A: 'A',
    B: 'B',
    C: 'A',
    D: 'B',
  };

  private previewSource: AudioBufferSourceNode | null = null;
  private previewGain: GainNode | null = null;
  private previewTrackId: string | null = null;
  private previewCtx: AudioContext | null = null;
  private previewSinkId = '';

  private isInitialized = false;

  public init(customCtx?: AudioContext) {
    if (this.isInitialized && this.ctx) return;

    if (customCtx) {
      this.ctx = customCtx;
    } else if (typeof window !== 'undefined') {
      const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioContextClass) {
        this.ctx = new AudioContextClass({
          latencyHint: 'interactive',
          sampleRate: 44100,
        });
      }
    }

    if (!this.ctx) {
      return;
    }

    // Master bus
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.9;

    this.limiter = this.ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -0.5;
    this.limiter.knee.value = 4;
    this.limiter.ratio.value = 18;
    this.limiter.attack.value = 0.001;
    this.limiter.release.value = 0.05;

    this.masterAnalyser = this.ctx.createAnalyser();
    this.masterAnalyser.fftSize = 256;
    this.masterAnalyserData = new Uint8Array(this.masterAnalyser.frequencyBinCount);

    // Initialize Effects Manager with AudioContext
    this.effectsManager.init(this.ctx);
    this.masterEffectChain = this.effectsManager.masterChain!;

    // Master bus routing: masterGain -> masterEffectChain -> limiter -> masterAnalyser -> destination
    this.fx = new FxRack(this.ctx);
    this.masterGain.connect(this.fx.input);
    this.fx.output.connect(this.masterEffectChain.input);
    this.masterEffectChain.output.connect(this.limiter);
    this.limiter.connect(this.masterAnalyser);
    this.masterAnalyser.connect(this.ctx.destination);


    // Initialize Decks A, B, C, and D
    this.deckA = this.createDeckNodes('A');
    this.deckB = this.createDeckNodes('B');
    this.deckC = this.createDeckNodes('C');
    this.deckD = this.createDeckNodes('D');

    this.updateCrossfader(0);
    this.isInitialized = true;
  }

  public getContext(): AudioContext {
    if (!this.ctx) this.init();
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    return this.ctx!;
  }

  public getLatencyInfo() {
    if (!this.ctx) return { latencyMs: 5.8, bufferSize: 128, sampleRate: 44100, state: 'running' as AudioContextState };
    const base = (this.ctx.baseLatency || 0.005) * 1000;
    const output = ((this.ctx as unknown as { outputLatency?: number }).outputLatency || 0.004) * 1000;
    return {
      latencyMs: Math.round((base + output) * 10) / 10 || 7.2,
      bufferSize: 128,
      sampleRate: this.ctx.sampleRate,
      state: this.ctx.state,
    };
  }

  /** Where extra sounds join the mix */
  public getMasterInput(): AudioNode {
    this.getContext();
    return this.masterGain!;
  }

  public getDeck(deckId: 'A' | 'B' | 'C' | 'D'): DeckAudioNodes {
    if (deckId === 'A') return this.deckA;
    if (deckId === 'B') return this.deckB;
    if (deckId === 'C') return this.deckC;
    return this.deckD;
  }

  public setCrossfaderAssignment(deckId: 'A' | 'B' | 'C' | 'D', assign: 'A' | 'B' | 'THRU') {
    this.crossfaderAssignments[deckId] = assign;
    this.updateCrossfader(this.crossfaderPosition);
  }

  public getCrossfaderAssignment(deckId: 'A' | 'B' | 'C' | 'D'): 'A' | 'B' | 'THRU' {
    return this.crossfaderAssignments[deckId] || (deckId === 'B' || deckId === 'D' ? 'B' : 'A');
  }

  private createDeckNodes(deckId: 'A' | 'B' | 'C' | 'D'): DeckAudioNodes {
    const ctx = this.ctx!;

    // Stems separation filters
    // Drums: High transient punch
    const drumsFilter = ctx.createBiquadFilter();
    drumsFilter.type = 'lowshelf';
    drumsFilter.frequency.value = 180;
    drumsFilter.gain.value = 4;

    const drumsGain = ctx.createGain();
    drumsGain.gain.value = 1.0;
    drumsFilter.connect(drumsGain);

    // Bass: Sub-lowpass (<220Hz)
    const bassFilter = ctx.createBiquadFilter();
    bassFilter.type = 'lowpass';
    bassFilter.frequency.value = 240;
    bassFilter.Q.value = 1.3;

    const bassGain = ctx.createGain();
    bassGain.gain.value = 1.0;
    bassFilter.connect(bassGain);

    // Vocals: Mid-bandpass (300Hz - 3800Hz)
    const vocalFilter = ctx.createBiquadFilter();
    vocalFilter.type = 'bandpass';
    vocalFilter.frequency.value = 1600;
    vocalFilter.Q.value = 0.8;

    const vocalGain = ctx.createGain();
    vocalGain.gain.value = 1.0;
    vocalFilter.connect(vocalGain);

    // 3-Band EQ
    const eqHigh = ctx.createBiquadFilter();
    eqHigh.type = 'highshelf';
    eqHigh.frequency.value = 3200;
    eqHigh.gain.value = 0;

    const eqMid = ctx.createBiquadFilter();
    eqMid.type = 'peaking';
    eqMid.frequency.value = 1100;
    eqMid.Q.value = 1.0;
    eqMid.gain.value = 0;

    const eqLow = ctx.createBiquadFilter();
    eqLow.type = 'lowshelf';
    eqLow.frequency.value = 240;
    eqLow.gain.value = 0;

    // Dual Sweep Filters (LPF & HPF)
    const filterLpf = ctx.createBiquadFilter();
    filterLpf.type = 'lowpass';
    filterLpf.frequency.value = 20000;
    filterLpf.Q.value = 1.2;

    const filterHpf = ctx.createBiquadFilter();
    filterHpf.type = 'highpass';
    filterHpf.frequency.value = 20;
    filterHpf.Q.value = 1.2;

    // Channel Volume and Crossfader Gain
    const deckGain = ctx.createGain();
    deckGain.gain.value = 1.0;

    const faderGain = ctx.createGain();
    faderGain.gain.value = 1.0;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    const analyserData = new Uint8Array(analyser.frequencyBinCount);

    // Time-stretching & Key Lock node
    // Audio Graph: Source -> TimeStretchNode -> Stems Filters -> EQ -> Sweep Filters -> Deck Gain -> Fader Gain -> Analyser -> Master Gain
    const timeStretchNode = new KeyLockNode(ctx);

    // Songs play clean. The stem filters stay unconnected until real stem separation exists.
    const trim = ctx.createGain();
    timeStretchNode.connect(trim);
    trim.connect(eqLow);

    // Chain: Stems -> EQ Low -> EQ Mid -> EQ High -> LPF -> HPF -> DeckGain -> FaderGain -> Analyser -> MasterGain
    drumsGain.connect(eqLow);
    bassGain.connect(eqLow);
    vocalGain.connect(eqLow);

    eqLow.connect(eqMid);
    eqMid.connect(eqHigh);
    eqHigh.connect(filterLpf);

    let effectChain: EffectChain;
    if (deckId === 'A') effectChain = this.effectsManager.deckAChain!;
    else if (deckId === 'B') effectChain = this.effectsManager.deckBChain!;
    else if (deckId === 'C') effectChain = this.effectsManager.deckCChain!;
    else effectChain = this.effectsManager.deckDChain!;

    filterLpf.connect(filterHpf);
    filterHpf.connect(deckGain);
    deckGain.connect(faderGain);
    faderGain.connect(effectChain.input);
    effectChain.output.connect(analyser);
    analyser.connect(this.masterGain!);

    return {
      source: null,
      track: null,
      startTime: 0,
      pauseOffset: 0,
      playbackRate: 1.0,
      isPlaying: false,
      timeStretchNode,
      timeStretchRatio: 1.0,
      targetBpm: null,
      timeStretchQuality: 'balanced',
      keyLock: true,
      pitchShiftSemitones: 0,
      stems: {
        drumsFilter,
        drumsGain,
        bassFilter,
        bassGain,
        vocalFilter,
        vocalGain,
      },
      trim,
      eqHigh,
      eqMid,
      eqLow,
      filterLpf,
      filterHpf,
      deckGain,
      faderGain,
      effectChain,
      analyser,
      analyserData,
    };
  }

  /**
   * Loads a track into a deck with optional targetBPM and quality settings.
   * Supports multiple call signatures:
   * - loadTrack('A', track, { targetBpm: 128, quality: 'high' })
   * - loadTrack(file, { targetBpm: 128, quality: 'high' })
   * - loadTrack(track, { targetBpm: 128, quality: 'high' })
   */
  /** Frees decoded audio that no deck or preview is using */
  public releaseUnusedAudio() {
    const keep = new Set<string>();
    for (const id of ['A', 'B', 'C', 'D'] as const) {
      const track = this.getDeck(id).track;
      if (track) keep.add(track.id);
    }
    if (this.previewTrackId) keep.add(this.previewTrackId);
    releaseAudio(keep);
  }

  public async loadTrack(
    deckIdOrTrackOrFile: 'A' | 'B' | 'C' | 'D' | Track | File,
    trackOrOptions?: Track | TimeStretchOptions,
    maybeOptions?: TimeStretchOptions
  ): Promise<Track> {
    this.init();

    let targetDeckId: 'A' | 'B' | 'C' | 'D' = 'A';
    let loadedTrack: Track;
    let options: TimeStretchOptions | undefined;

    if (
      deckIdOrTrackOrFile === 'A' ||
      deckIdOrTrackOrFile === 'B' ||
      deckIdOrTrackOrFile === 'C' ||
      deckIdOrTrackOrFile === 'D'
    ) {
      targetDeckId = deckIdOrTrackOrFile;
      loadedTrack = trackOrOptions as Track;
      options = maybeOptions;
    } else if (typeof (deckIdOrTrackOrFile as File).arrayBuffer === 'function' && (deckIdOrTrackOrFile as File).name) {
      // Direct File upload
      loadedTrack = await this.decodeLocalFile(deckIdOrTrackOrFile as File);
      targetDeckId = !this.deckA.isPlaying ? 'A' : !this.deckB.isPlaying ? 'B' : !this.deckC.isPlaying ? 'C' : 'D';
      options = trackOrOptions as TimeStretchOptions;
    } else {
      // Track object without deck specified
      loadedTrack = deckIdOrTrackOrFile as Track;
      targetDeckId = !this.deckA.isPlaying ? 'A' : !this.deckB.isPlaying ? 'B' : !this.deckC.isPlaying ? 'C' : 'D';
      options = trackOrOptions as TimeStretchOptions;
    }

    const deck = this.getDeck(targetDeckId);
    if (deck.isPlaying) {
      this.stop(targetDeckId);
    }

    deck.track = loadedTrack;
    this.dropStems(targetDeckId);
    deck.pauseOffset = 0;
    deck.playbackRate = 1.0;
    deck.ended = false;
    deck.loop = null;
    deck.pitchShiftSemitones = 0;
    deck.timeStretchNode.setPitchShift(0);

    // Songs added earlier only had a rough BPM
    if (loadedTrack.audioBuffer && loadedTrack.source === 'local') {
      const { bpm } = gridFor(loadedTrack);
      if (Math.abs(bpm - loadedTrack.bpm) > 0.05) {
        loadedTrack.bpm = bpm;
        updateStoredTrack(loadedTrack).catch((err) => console.error('Could not save the BPM:', err));
      }
    }

    if (loadedTrack.audioBuffer) holdAudio(loadedTrack);
    else ensureAudio(loadedTrack, this.getContext()).catch((err) => console.error('Could not open song:', err));
    this.releaseUnusedAudio();

    // Apply TimeStretch options
    if (options) {
      if (options.targetBpm && options.targetBpm > 0) {
        deck.targetBpm = options.targetBpm;
        const origBpm = loadedTrack.bpm > 0 ? loadedTrack.bpm : options.targetBpm;
        deck.timeStretchRatio = options.targetBpm / origBpm;
        deck.timeStretchNode.setTargetBpm(options.targetBpm, origBpm);
      } else if (options.stretchRatio !== undefined) {
        deck.timeStretchRatio = options.stretchRatio;
        deck.timeStretchNode.setStretchRatio(options.stretchRatio);
      } else {
        deck.timeStretchRatio = 1.0;
        deck.targetBpm = null;
        deck.timeStretchNode.setStretchRatio(1.0);
      }

      if (options.quality) {
        deck.timeStretchQuality = options.quality;
        deck.timeStretchNode.setQuality(options.quality);
      }

      if (options.keyLock !== undefined) {
        deck.keyLock = options.keyLock;
        deck.timeStretchNode.setKeyLock(options.keyLock);
      }

      if (options.pitchShiftSemitones !== undefined) {
        deck.pitchShiftSemitones = options.pitchShiftSemitones;
        deck.timeStretchNode.setPitchShift(options.pitchShiftSemitones);
      }
    } else {
      deck.timeStretchRatio = 1.0;
      deck.targetBpm = null;
      deck.timeStretchNode.setStretchRatio(1.0);
    }

    return loadedTrack;
  }

  public play(deckId: 'A' | 'B' | 'C' | 'D', offset?: number) {
    this.init();
    const ctx = this.ctx!;
    if (ctx.state === 'suspended') {
      ctx.resume();
    }

    const deck = this.getDeck(deckId);
    if (!deck.track) return;
    if (!deck.track.audioBuffer) {
      // Still being read from disk: start as soon as it is ready
      const waiting = deck.track;
      ensureAudio(waiting, ctx)
        .then(() => { if (deck.track === waiting && !deck.isPlaying) this.play(deckId, offset); })
        .catch((err) => console.error('Could not open song:', err));
      return;
    }

    if (deck.source) {
      try {
        deck.source.stop();
        deck.source.disconnect();
      } catch {
        // Source might have finished
      }
      deck.source = null;
    }

    const startPos = typeof offset === 'number' ? offset : deck.pauseOffset;
    const boundedPos = Math.max(0, Math.min(startPos, deck.track.duration));

    const effectiveRate = deck.playbackRate * deck.timeStretchRatio;

    const source = ctx.createBufferSource();
    // The stems are only used while a part is switched off, so a full song plays untouched
    const stems = this.usingStems(deck) ? deck.stemBuffer! : null;
    source.buffer = stems ?? deck.track.audioBuffer;
    source.playbackRate.value = effectiveRate;
    source.loop = !!deck.loop;
    if (deck.loop) {
      source.loopStart = deck.loop.start;
      source.loopEnd = deck.loop.end;
    }
    source.onended = () => {
      // Ignore sources that were stopped or replaced on purpose
      if (deck.source !== source) return;
      deck.source = null;
      deck.isPlaying = false;
      deck.pauseOffset = 0;
      deck.ended = true;
    };

    // Connect source into TimeStretchNode:
    // Audio Graph: source -> timeStretch -> stem filters -> 3-Band EQ -> sweep filters -> deckGain -> faderGain -> analyser -> masterGain
    source.connect(stems ? deck.stemInput! : deck.timeStretchNode);

    deck.trim.gain.setValueAtTime(getSettings().autoGain ? loudnessGain(deck.track.audioBuffer) : 1, ctx.currentTime);
    source.start(0, boundedPos);
    deck.source = source;
    deck.startTime = ctx.currentTime - (boundedPos / effectiveRate);
    deck.pauseOffset = boundedPos;
    deck.isPlaying = true;
    deck.ended = false;
  }

  public pause(deckId: 'A' | 'B' | 'C' | 'D') {
    const deck = this.getDeck(deckId);
    if (!deck.isPlaying || !deck.source) return;

    const current = this.getCurrentTime(deckId);
    try {
      deck.source.stop();
      deck.source.disconnect();
    } catch {
      // ignore
    }
    deck.source = null;
    deck.isPlaying = false;
    deck.pauseOffset = current;
  }

  public stop(deckId: 'A' | 'B' | 'C' | 'D') {
    const deck = this.getDeck(deckId);
    if (deck.source) {
      try {
        deck.source.stop();
        deck.source.disconnect();
      } catch {
        // ignore
      }
      deck.source = null;
    }
    deck.isPlaying = false;
    deck.pauseOffset = 0;
  }

  public setLoop(deckId: 'A' | 'B' | 'C' | 'D', loop: { start: number; end: number } | null) {
    const deck = this.getDeck(deckId);
    const current = this.getCurrentTime(deckId);
    deck.loop = loop;
    if (deck.source && this.ctx) {
      if (loop) {
        deck.source.loopStart = loop.start;
        deck.source.loopEnd = loop.end;
      }
      deck.source.loop = !!loop;
      deck.startTime = this.ctx.currentTime - current / (deck.playbackRate * deck.timeStretchRatio);
      // A shorter loop can end behind the playhead
      if (loop && current >= loop.end) this.play(deckId, loop.start + ((current - loop.start) % (loop.end - loop.start)));
    }
  }

  /** Slows every playing deck to a stop, like a turntable switched off. Press play to carry on. */
  public brake(seconds: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    for (const id of ['A', 'B', 'C', 'D'] as const) {
      const deck = this.getDeck(id);
      const source = deck.source;
      if (!deck.isPlaying || !source) continue;
      const rate = deck.playbackRate * deck.timeStretchRatio;
      const from = this.getCurrentTime(id);
      source.playbackRate.cancelScheduledValues(ctx.currentTime);
      source.playbackRate.setValueAtTime(rate, ctx.currentTime);
      source.playbackRate.linearRampToValueAtTime(0.01, ctx.currentTime + seconds);
      window.setTimeout(() => {
        // Leave it alone if the deck was stopped or restarted meanwhile
        if (deck.source !== source) return;
        this.pause(id);
        deck.pauseOffset = Math.min(deck.track?.duration ?? 0, from + (rate * seconds) / 2);
      }, seconds * 1000);
    }
  }

  public unload(deckId: 'A' | 'B' | 'C' | 'D') {
    const deck = this.getDeck(deckId);
    this.stop(deckId);
    deck.track = null;
    deck.loop = null;
    this.releaseUnusedAudio();
  }

  public seek(deckId: 'A' | 'B' | 'C' | 'D', time: number) {
    const deck = this.getDeck(deckId);
    // Jumping outside the loop leaves it
    if (deck.loop && (time < deck.loop.start - 0.01 || time >= deck.loop.end)) this.setLoop(deckId, null);
    const wasPlaying = deck.isPlaying;
    deck.pauseOffset = Math.max(0, time);
    if (wasPlaying) {
      this.play(deckId, deck.pauseOffset);
    }
  }

  public setPlaybackRate(deckId: 'A' | 'B' | 'C' | 'D', rate: number) {
    const deck = this.getDeck(deckId);
    const current = this.getCurrentTime(deckId);
    deck.playbackRate = Math.max(0.2, Math.min(2.0, rate));

    const effectiveRate = deck.playbackRate * deck.timeStretchRatio;

    // Pitch-preserving time stretch / key lock:
    if (deck.keyLock) {
      deck.timeStretchNode.setStretchRatio(effectiveRate);
    } else {
      deck.timeStretchNode.setStretchRatio(1.0);
    }

    if (deck.source && this.ctx) {
      deck.source.playbackRate.setTargetAtTime(effectiveRate, this.ctx.currentTime, 0.015);
      deck.startTime = this.ctx.currentTime - (current / effectiveRate);
    }
  }

  public getCurrentTime(deckId: 'A' | 'B' | 'C' | 'D'): number {
    const deck = this.getDeck(deckId);
    if (!deck.isPlaying || !this.ctx || !deck.track) {
      return deck.pauseOffset;
    }
    const effectiveRate = deck.playbackRate * deck.timeStretchRatio;
    let elapsed = (this.ctx.currentTime - deck.startTime) * effectiveRate;
    if (deck.loop && elapsed >= deck.loop.end) {
      elapsed = deck.loop.start + ((elapsed - deck.loop.start) % (deck.loop.end - deck.loop.start));
    }
    return Math.min(elapsed, deck.track.duration || 0);
  }

  // Real stems
  private usingStems(deck: DeckAudioNodes) {
    return !!deck.stemBuffer && deck.stemTrackId === deck.track?.id && (!!deck.stemMix || !!deck.stemOn?.some((on) => !on));
  }

  private dropStems(deckId: 'A' | 'B' | 'C' | 'D') {
    const deck = this.getDeck(deckId);
    deck.stemBuffer = null;
    deck.stemTrackId = undefined;
    deck.stemOn = [true, true, true, true];
    deck.stemMix = null;
  }

  public hasStems(deckId: 'A' | 'B' | 'C' | 'D', trackId: string) {
    const deck = this.getDeck(deckId);
    return !!deck.stemBuffer && deck.stemTrackId === trackId;
  }

  public getStemsOn(deckId: 'A' | 'B' | 'C' | 'D', trackId: string): boolean[] {
    return this.hasStems(deckId, trackId) ? this.getDeck(deckId).stemOn! : [true, true, true, true];
  }

  public setStemBuffer(deckId: 'A' | 'B' | 'C' | 'D', trackId: string, buffer: AudioBuffer) {
    const deck = this.getDeck(deckId);
    if (deck.track?.id !== trackId) return; // another song was loaded meanwhile
    const ctx = this.ctx!;
    if (!deck.stemInput) {
      const input = ctx.createChannelSplitter(8);
      deck.stemPairs = [];
      deck.stemGains = [0, 1, 2, 3].map((stem) => {
        const pair = ctx.createChannelMerger(2);
        const gain = ctx.createGain();
        input.connect(pair, stem * 2, 0);
        input.connect(pair, stem * 2 + 1, 1);
        pair.connect(gain);
        deck.stemPairs!.push(pair);
        gain.connect(deck.timeStretchNode);
        return gain;
      });
      deck.stemInput = input;
    }
    deck.stemGains!.forEach((g) => { g.gain.value = 1; });
    deck.stemBuffer = buffer;
    deck.stemTrackId = trackId;
    deck.stemOn = [true, true, true, true];
    deck.stemMix = null;
  }

  public setStemOn(deckId: 'A' | 'B' | 'C' | 'D', stem: number, on: boolean) {
    const deck = this.getDeck(deckId);
    this.changeStems(deckId, () => { deck.stemOn = deck.stemOn!.map((value, i) => (i === stem ? on : value)); });
  }

  public setStemsOn(deckId: 'A' | 'B' | 'C' | 'D', on: boolean[]) {
    const deck = this.getDeck(deckId);
    this.changeStems(deckId, () => { deck.stemOn = [...on]; });
  }

  /** Mutes the singing and lets the last beat of it echo away */
  public vocalEcho(deckId: 'A' | 'B' | 'C' | 'D') {
    const deck = this.getDeck(deckId);
    const voice = deck.stemPairs?.[3];
    if (!voice || !deck.stemBuffer || !deck.isPlaying || !deck.stemOn?.[3]) return;
    const ctx = this.ctx!;
    const beat = Math.min(2, 60 / ((deck.track?.bpm || 120) * (deck.playbackRate || 1)));
    const send = ctx.createGain();
    const delay = ctx.createDelay(2);
    const again = ctx.createGain();
    delay.delayTime.value = beat;
    again.gain.value = 0.55;
    send.gain.setValueAtTime(1, ctx.currentTime);
    send.gain.setValueAtTime(0, ctx.currentTime + beat);
    voice.connect(send);
    send.connect(delay);
    delay.connect(deck.timeStretchNode);
    delay.connect(again);
    again.connect(delay);
    this.setStemOn(deckId, 3, false);
    window.setTimeout(() => {
      voice.disconnect(send);
      [send, delay, again].forEach((node) => node.disconnect());
    }, beat * 9000);
  }

  /** Levels for drums, bass, melody and vocals while Auto Mix blends two songs. Null gives the song back */
  public setStemMix(deckId: 'A' | 'B' | 'C' | 'D', levels: number[] | null) {
    const deck = this.getDeck(deckId);
    if (!levels && !deck.stemMix) return;
    this.changeStems(deckId, () => { deck.stemMix = levels; });
  }

  private changeStems(deckId: 'A' | 'B' | 'C' | 'D', change: () => void) {
    const deck = this.getDeck(deckId);
    if (!deck.stemBuffer || !deck.stemGains) return;
    const before = this.usingStems(deck);
    change();
    const after = this.usingStems(deck);
    const now = this.ctx!.currentTime;
    deck.stemGains.forEach((g, i) => {
      const level = deck.stemOn![i] ? deck.stemMix?.[i] ?? 1 : 0;
      g.gain.cancelScheduledValues(now);
      // While switching over, the levels must already be right; otherwise glide to avoid a click
      if (before !== after) g.gain.setValueAtTime(level, now);
      else g.gain.setTargetAtTime(level, now, 0.02);
    });
    // Carry on from the same spot with the other audio
    if (before !== after && deck.isPlaying) this.play(deckId, this.getCurrentTime(deckId));
  }

  /** Whether someone is singing in this stretch of the song on a deck (seconds) */
  public hasVocals(deckId: 'A' | 'B' | 'C' | 'D', from: number, to: number) {
    const buffer = this.getDeck(deckId).stemBuffer;
    if (!buffer) return false;
    const parts = [0, 2, 4, 6].map((c) => buffer.getChannelData(c));
    const start = Math.max(0, Math.floor(from * buffer.sampleRate));
    const end = Math.min(buffer.length, Math.floor(to * buffer.sampleRate));
    let vocals = 0;
    let all = 0;
    let count = 0;
    for (let i = start; i < end; i += 16) {
      for (let c = 0; c < 4; c++) all += parts[c][i] * parts[c][i];
      vocals += parts[3][i] * parts[3][i];
      count++;
    }
    return count > 0 && Math.sqrt(vocals / count) > 0.02 && vocals > all * 0.1;
  }

  // 3-Stem Separation Controls
  public setStemLevels(
    deckId: 'A' | 'B' | 'C' | 'D',
    stems: {
      drums: number;
      bass: number;
      vocals: number;
      drumsMute: boolean;
      bassMute: boolean;
      vocalsMute: boolean;
      drumsSolo: boolean;
      bassSolo: boolean;
      vocalsSolo: boolean;
    }
  ) {
    const deck = this.getDeck(deckId);
    if (!this.ctx) return;

    const hasSolo = stems.drumsSolo || stems.bassSolo || stems.vocalsSolo;

    // Calculate effective gain per stem
    let drumsVol = stems.drumsMute ? 0 : stems.drums;
    let bassVol = stems.bassMute ? 0 : stems.bass;
    let vocalVol = stems.vocalsMute ? 0 : stems.vocals;

    if (hasSolo) {
      drumsVol = stems.drumsSolo ? stems.drums : 0;
      bassVol = stems.bassSolo ? stems.bass : 0;
      vocalVol = stems.vocalsSolo ? stems.vocals : 0;
    }

    const t = this.ctx.currentTime;
    deck.stems.drumsGain.gain.setTargetAtTime(drumsVol, t, 0.01);
    deck.stems.bassGain.gain.setTargetAtTime(bassVol, t, 0.01);
    deck.stems.vocalGain.gain.setTargetAtTime(vocalVol, t, 0.01);
  }

  // 3-Band EQ (-26dB to +6dB)
  public setEq(deckId: 'A' | 'B' | 'C' | 'D', high: number, mid: number, low: number) {
    const deck = this.getDeck(deckId);
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    deck.eqHigh.gain.setTargetAtTime(high, t, 0.015);
    deck.eqMid.gain.setTargetAtTime(mid, t, 0.015);
    deck.eqLow.gain.setTargetAtTime(low, t, 0.015);
  }

  // Filter Knob (-100 LowPass to +100 HighPass, 0 Flat)
  public setFilter(deckId: 'A' | 'B' | 'C' | 'D', val: number) {
    const deck = this.getDeck(deckId);
    if (!this.ctx) return;
    const t = this.ctx.currentTime;

    if (val < 0) {
      // Lowpass active
      const norm = (val + 100) / 100; // 0 to 1
      const freq = Math.max(160, Math.pow(norm, 2.5) * 20000);
      deck.filterLpf.frequency.setTargetAtTime(freq, t, 0.015);
      deck.filterHpf.frequency.setTargetAtTime(20, t, 0.015);
    } else if (val > 0) {
      // Highpass active
      const norm = val / 100; // 0 to 1
      const freq = Math.min(6000, 20 + Math.pow(norm, 2.5) * 5980);
      deck.filterHpf.frequency.setTargetAtTime(freq, t, 0.015);
      deck.filterLpf.frequency.setTargetAtTime(20000, t, 0.015);
    } else {
      // Flat
      deck.filterLpf.frequency.setTargetAtTime(20000, t, 0.015);
      deck.filterHpf.frequency.setTargetAtTime(20, t, 0.015);
    }
  }

  // Volume Fader
  public setVolume(deckId: 'A' | 'B' | 'C' | 'D', vol: number) {
    const deck = this.getDeck(deckId);
    if (!this.ctx) return;
    deck.deckGain.gain.setTargetAtTime(vol, this.ctx.currentTime, 0.01);
  }

  // Crossfader with constant power curve (-1 to 1) and per-deck assignment
  public updateCrossfader(pos: number) {
    this.crossfaderPosition = Math.max(-1, Math.min(1, pos));
    if (!this.ctx) return;

    // Normalized 0 (Deck A side) to 1 (Deck B side)
    const norm = (this.crossfaderPosition + 1) / 2;
    // Constant power formula: cos and sin of (norm * PI / 2)
    let gainA = Math.cos(norm * 0.5 * Math.PI);
    let gainB = Math.sin(norm * 0.5 * Math.PI);
    if (this.crossfaderCurve === 'linear') {
      gainA = 1 - norm;
      gainB = norm;
    } else if (this.crossfaderCurve === 'exponential') {
      gainA = (1 - norm) ** 2;
      gainB = norm ** 2;
    }

    const t = this.ctx.currentTime;
    const deckIds: Array<'A' | 'B' | 'C' | 'D'> = ['A', 'B', 'C', 'D'];
    for (const id of deckIds) {
      const deck = this.getDeck(id);
      if (!deck || !deck.faderGain) continue;
      const assign = this.crossfaderAssignments[id] || (id === 'B' || id === 'D' ? 'B' : 'A');
      const targetGain = assign === 'A' ? gainA : assign === 'B' ? gainB : 1.0;
      try {
        deck.faderGain.gain.setTargetAtTime(targetGain, t, 0.008);
      } catch {
        try {
          deck.faderGain.gain.cancelScheduledValues(0);
          deck.faderGain.gain.setValueAtTime(targetGain, t);
        } catch {
          deck.faderGain.gain.value = targetGain;
        }
      }
    }
  }

  public getCrossfaderPosition(): number {
    return this.crossfaderPosition;
  }

  /** Applies the auto volume setting to songs already on the decks */
  public applyAutoGain() {
    if (!this.ctx) return;
    for (const id of ['A', 'B', 'C', 'D'] as const) {
      const deck = this.getDeck(id);
      const buffer = deck.track?.audioBuffer;
      deck.trim.gain.setTargetAtTime(buffer && getSettings().autoGain ? loudnessGain(buffer) : 1, this.ctx.currentTime, 0.05);
    }
  }

  // Recording the mix: everything that reaches the speakers, without song previews on their own output
  private recorder: MediaRecorder | null = null;
  private recordTap: MediaStreamAudioDestinationNode | null = null;
  private recorded: Blob[] = [];
  public recordingStartedAt = 0;

  public isRecording() {
    return this.recorder?.state === 'recording';
  }

  public startRecording() {
    if (this.isRecording()) return;
    const ctx = this.getContext();
    this.recordTap = ctx.createMediaStreamDestination();
    this.limiter!.connect(this.recordTap);
    const mimeType = ['audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus'].find((type) => MediaRecorder.isTypeSupported(type));
    this.recorder = new MediaRecorder(this.recordTap.stream, { mimeType, audioBitsPerSecond: 256000 });
    this.recorded = [];
    this.recorder.ondataavailable = (e) => { if (e.data.size) this.recorded.push(e.data); };
    this.recorder.start(1000);
    this.recordingStartedAt = Date.now();
  }

  public stopRecording(): Promise<{ blob: Blob; extension: string } | null> {
    const recorder = this.recorder;
    if (!recorder || recorder.state === 'inactive') return Promise.resolve(null);
    return new Promise((resolve) => {
      recorder.onstop = () => {
        this.limiter!.disconnect(this.recordTap!);
        this.recorder = null;
        this.recordTap = null;
        const blob = new Blob(this.recorded, { type: recorder.mimeType });
        this.recorded = [];
        resolve({ blob, extension: recorder.mimeType.includes('mp4') ? 'm4a' : 'webm' });
      };
      recorder.stop();
    });
  }

  // Master Volume
  public setMasterVolume(vol: number) {
    if (!this.masterGain || !this.ctx) return;
    this.masterGain.gain.setTargetAtTime(vol, this.ctx.currentTime, 0.01);
  }

  // Peak VU Meter extraction
  public getDeckVu(deckId: 'A' | 'B' | 'C' | 'D'): { left: number; right: number } {
    const deck = this.getDeck(deckId);
    if (!deck.isPlaying || !this.ctx) return { left: 0, right: 0 };

    deck.analyser.getByteTimeDomainData(deck.analyserData);
    let max = 0;
    for (let i = 0; i < deck.analyserData.length; i++) {
      const val = Math.abs((deck.analyserData[i] - 128) / 128);
      if (val > max) max = val;
    }
    const scaled = Math.min(1, max * 1.6);
    // Slight jitter for realistic analog stereo needle movement
    return {
      left: scaled,
      right: Math.min(1, scaled * (0.94 + Math.random() * 0.1)),
    };
  }

  // Master visualizer spectrum
  public getMasterSpectrum(): Uint8Array {
    if (!this.masterAnalyser || !this.masterAnalyserData) return new Uint8Array(64);
    this.masterAnalyser.getByteFrequencyData(this.masterAnalyserData);
    return this.masterAnalyserData;
  }

  // Stereo Master Output Meter with peak and clipping detection
  public getMasterVu(): { left: number; right: number; isClipping: boolean } {
    if (!this.masterAnalyser || !this.masterAnalyserData || !this.ctx) {
      return { left: 0, right: 0, isClipping: false };
    }
    this.masterAnalyser.getByteTimeDomainData(this.masterAnalyserData);
    let max = 0;
    for (let i = 0; i < this.masterAnalyserData.length; i++) {
      const val = Math.abs((this.masterAnalyserData[i] - 128) / 128);
      if (val > max) max = val;
    }

    const isAnyDeckPlaying =
      (this.deckA && this.deckA.isPlaying) ||
      (this.deckB && this.deckB.isPlaying) ||
      (this.deckC && this.deckC.isPlaying) ||
      (this.deckD && this.deckD.isPlaying);

    if (!isAnyDeckPlaying && max < 0.03) {
      return { left: 0, right: 0, isClipping: false };
    }

    const scaled = Math.min(1, max * 1.5);
    const isClipping = max >= 0.96;
    const left = scaled;
    const right = Math.min(1, scaled * (0.95 + ((this.deckB?.isPlaying || this.deckD?.isPlaying ? 0.05 : 0) - (this.deckA?.isPlaying || this.deckC?.isPlaying ? 0.02 : 0))));

    return { left, right, isClipping };
  }

  // Measure tempo, key and waveform of a saved song again
  public async analyzeTrack(track: Track) {
    const audioBuffer = await ensureAudio(track, this.getContext());
    const { bpm } = gridFor({ audioBuffer, bpm: detectBpm(audioBuffer) } as Track);
    const keyInfo = detectKey(audioBuffer);
    return { bpm, key: keyInfo.key, camelotKey: keyInfo.camelot, waveformData: extractWaveformData(audioBuffer, 220) };
  }

  // User Hard Drive audio file decoder
  public async decodeLocalFile(file: File): Promise<Track> {
    const ctx = this.getContext();
    const arrayBuffer = await file.arrayBuffer();
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer);

    // Algorithmic analysis
    const rough = detectBpm(audioBuffer);
    const { bpm } = gridFor({ audioBuffer, bpm: rough } as Track);
    const keyInfo = detectKey(audioBuffer);
    const waveform = extractWaveformData(audioBuffer, 220);

    // Clean up filename for title/artist
    const nameWithoutExt = file.name.replace(/\.[^/.]+$/, '');
    const parts = nameWithoutExt.split(' - ');
    const artist = parts.length > 1 ? parts[0].trim() : 'Local Audio';
    const title = parts.length > 1 ? parts.slice(1).join(' - ').trim() : nameWithoutExt;

    return {
      id: `local-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      title,
      artist,
      duration: Math.round(audioBuffer.duration),
      bpm,
      key: keyInfo.key,
      camelotKey: keyInfo.camelot,
      genre: 'Local Drive',
      source: 'local',
      filePath: `C:\\Music\\${file.name}`,
      audioBuffer,
      waveformData: waveform,
      accentColor: '#38bdf8',
      dateAdded: new Date().toLocaleDateString(),
    };
  }

  // Quick Audition / Headphone Cue preview for Serato Library
  public playPreviewTrack(track: Track, offset = 0) {
    this.stopPreviewTrack();
    if (!track.audioBuffer) {
      this.previewTrackId = track.id;
      ensureAudio(track, this.getContext())
        .then(() => { if (this.previewTrackId === track.id) this.playPreviewTrack(track, offset); })
        .catch((err) => console.error('Could not preview song:', err));
      this.releaseUnusedAudio();
      return;
    }
    if (!track.audioBuffer || !this.ctx) return;

    try {
      // With its own output chosen, the preview stays out of the speakers and the recording
      let ctx: AudioContext = this.ctx;
      let target: AudioNode = this.masterGain || this.ctx.destination;
      const sink = getSettings().previewOutputId;
      if (sink) {
        this.previewCtx ??= new AudioContext();
        if (this.previewSinkId !== sink) {
          this.previewSinkId = sink;
          (this.previewCtx as AudioContext & { setSinkId?: (id: string) => Promise<void> })
            .setSinkId?.(sink)
            .catch((err) => console.warn('Could not use the preview output:', err));
        }
        void this.previewCtx.resume();
        ctx = this.previewCtx;
        target = ctx.destination;
      }

      this.previewGain = ctx.createGain();
      this.previewGain.gain.value = getSettings().autoGain ? 0.75 * loudnessGain(track.audioBuffer) : 0.75;
      this.previewGain.connect(target);

      this.previewSource = ctx.createBufferSource();
      this.previewSource.buffer = track.audioBuffer;
      this.previewSource.connect(this.previewGain);
      this.previewSource.onended = () => {
        this.previewTrackId = null;
      };

      this.previewSource.start(0, Math.min(offset, track.audioBuffer.duration - 1));
      this.previewTrackId = track.id;
    } catch (e) {
      console.error('Preview error:', e);
    }
  }

  public stopPreviewTrack() {
    if (this.previewSource) {
      try {
        this.previewSource.stop();
        this.previewSource.disconnect();
      } catch {
        // ignore
      }
      this.previewSource = null;
    }
    this.previewTrackId = null;
  }

  public getPreviewTrackId(): string | null {
    return this.previewTrackId;
  }

  // ==========================================================================
  // Time-Stretching & Key Lock Controls
  // ==========================================================================

  /**
   * Sets target BPM for a deck, automatically calculating stretch ratio to match native track BPM
   */
  public setTargetBpm(deckId: 'A' | 'B' | 'C' | 'D', targetBpm: number) {
    const deck = this.getDeck(deckId);
    deck.targetBpm = targetBpm;
    const origBpm = deck.track?.bpm && deck.track.bpm > 0 ? deck.track.bpm : targetBpm;
    const ratio = origBpm > 0 ? targetBpm / origBpm : 1.0;
    this.setTimeStretchRatio(deckId, ratio);
  }

  /**
   * Directly sets the time-stretch ratio (targetBPM / originalBPM)
   */
  public setTimeStretchRatio(deckId: 'A' | 'B' | 'C' | 'D', ratio: number) {
    const deck = this.getDeck(deckId);
    const current = this.getCurrentTime(deckId);
    deck.timeStretchRatio = Math.max(0.25, Math.min(4.0, ratio));

    const effectiveRate = deck.playbackRate * deck.timeStretchRatio;

    if (deck.keyLock) {
      deck.timeStretchNode.setStretchRatio(effectiveRate);
    } else {
      deck.timeStretchNode.setStretchRatio(1.0);
    }

    if (deck.source && this.ctx) {
      deck.source.playbackRate.setTargetAtTime(effectiveRate, this.ctx.currentTime, 0.015);
      deck.startTime = this.ctx.currentTime - (current / effectiveRate);
    }
  }

  /**
   * Sets processing quality for the deck ('fast' | 'balanced' | 'high')
   */
  public setTimeStretchQuality(deckId: 'A' | 'B' | 'C' | 'D', quality: TimeStretchQuality) {
    const deck = this.getDeck(deckId);
    deck.timeStretchQuality = quality;
    deck.timeStretchNode.setQuality(quality);
  }

  /**
   * Toggles or sets musical Key Lock / Master Tempo on the deck
   */
  public setKeyLock(deckId: 'A' | 'B' | 'C' | 'D', enabled: boolean) {
    const deck = this.getDeck(deckId);
    deck.keyLock = enabled;
    deck.timeStretchNode.setKeyLock(enabled);

    // Reapply effective stretch ratio based on keyLock state
    const effectiveRate = deck.playbackRate * deck.timeStretchRatio;
    if (enabled) {
      deck.timeStretchNode.setStretchRatio(effectiveRate);
    } else {
      deck.timeStretchNode.setStretchRatio(1.0);
    }
  }

  /**
   * Shifts musical pitch in semitones (-24 to +24) independently of tempo
   */
  public setPitchShift(deckId: 'A' | 'B' | 'C' | 'D', semitones: number) {
    const deck = this.getDeck(deckId);
    deck.pitchShiftSemitones = semitones;
    deck.timeStretchNode.setPitchShift(semitones);
  }

  /**
   * Returns current time-stretch and key lock state for the deck
   */
  public getTimeStretchInfo(deckId: 'A' | 'B' | 'C' | 'D') {
    const deck = this.getDeck(deckId);
    return {
      targetBpm: deck.targetBpm,
      originalBpm: deck.track?.bpm || null,
      stretchRatio: deck.timeStretchRatio,
      quality: deck.timeStretchQuality,
      keyLock: deck.keyLock,
      pitchShiftSemitones: deck.pitchShiftSemitones,
      effectivePlaybackRate: deck.playbackRate * deck.timeStretchRatio,
      fineTuneRate: deck.playbackRate,
    };
  }

  /**
   * Retrieves the modular effect chain for Deck A, B, C, D, or Master bus
   */
  public getEffectChain(target: 'A' | 'B' | 'C' | 'D' | 'master'): EffectChain {
    this.init();
    if (target === 'A') return this.deckA.effectChain;
    if (target === 'B') return this.deckB.effectChain;
    if (target === 'C') return this.deckC.effectChain;
    if (target === 'D') return this.deckD.effectChain;
    return this.masterEffectChain!;
  }

  /**
   * Applies an automated transition effect preset (e.g. 'smoothFade', 'echoOut', 'reverbTail')
   */
  public applyTransitionPreset(
    preset: TransitionPresetName,
    target: 'A' | 'B' | 'C' | 'D' | 'master',
    duration?: number,
    options?: TransitionPresetOptions
  ): void {
    this.init();
    this.effectsManager.applyPreset(preset, target, duration, options);
  }

  /**
   * Resets effects to clean pass-through
   */
  public resetEffects(target?: 'A' | 'B' | 'C' | 'D' | 'master'): void {
    if (!this.isInitialized) return;
    if (!target) {
      this.effectsManager.resetAll();
    } else if (target === 'A') {
      this.deckA?.effectChain?.resetAll();
    } else if (target === 'B') {
      this.deckB?.effectChain?.resetAll();
    } else if (target === 'C') {
      this.deckC?.effectChain?.resetAll();
    } else if (target === 'D') {
      this.deckD?.effectChain?.resetAll();
    } else {
      this.masterEffectChain?.resetAll();
    }
  }

  /**
   * Returns the global effects manager instance
   */
  public getEffectsManager(): EffectsManager {
    this.init();
    return this.effectsManager;
  }
}

export const audioEngine = new AudioEngine();
