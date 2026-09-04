import { Track, TransitionStyle } from '../types';
import { detectBpm, detectKey, extractWaveformData } from './analyzer';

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

  // Stems
  stems: StemNodes;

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
}

class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private masterAnalyser: AnalyserNode | null = null;
  private masterAnalyserData: Uint8Array | null = null;

  public deckA!: DeckAudioNodes;
  public deckB!: DeckAudioNodes;
  private crossfaderPosition = 0; // -1 (Deck A) to +1 (Deck B)

  private previewSource: AudioBufferSourceNode | null = null;
  private previewGain: GainNode | null = null;
  private previewTrackId: string | null = null;

  private isInitialized = false;

  public init() {
    if (this.isInitialized && this.ctx) return;

    const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    // Low-latency interactive mode
    this.ctx = new AudioContextClass({
      latencyHint: 'interactive',
      sampleRate: 44100,
    });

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

    this.masterGain.connect(this.limiter);
    this.limiter.connect(this.masterAnalyser);
    this.masterAnalyser.connect(this.ctx.destination);

    // Initialize Decks
    this.deckA = this.createDeckNodes('A');
    this.deckB = this.createDeckNodes('B');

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

  private createDeckNodes(deckId: 'A' | 'B'): DeckAudioNodes {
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

    // Chain: Stems -> EQ Low -> EQ Mid -> EQ High -> LPF -> HPF -> DeckGain -> FaderGain -> Analyser -> MasterGain
    drumsGain.connect(eqLow);
    bassGain.connect(eqLow);
    vocalGain.connect(eqLow);

    eqLow.connect(eqMid);
    eqMid.connect(eqHigh);
    eqHigh.connect(filterLpf);
    filterLpf.connect(filterHpf);
    filterHpf.connect(deckGain);
    deckGain.connect(faderGain);
    faderGain.connect(analyser);
    analyser.connect(this.masterGain!);

    return {
      source: null,
      track: null,
      startTime: 0,
      pauseOffset: 0,
      playbackRate: 1.0,
      isPlaying: false,
      stems: {
        drumsFilter,
        drumsGain,
        bassFilter,
        bassGain,
        vocalFilter,
        vocalGain,
      },
      eqHigh,
      eqMid,
      eqLow,
      filterLpf,
      filterHpf,
      deckGain,
      faderGain,
      analyser,
      analyserData,
    };
  }

  public loadTrack(deckId: 'A' | 'B', track: Track) {
    this.init();
    const deck = deckId === 'A' ? this.deckA : this.deckB;
    if (deck.isPlaying) {
      this.stop(deckId);
    }
    deck.track = track;
    deck.pauseOffset = 0;
  }

  public play(deckId: 'A' | 'B', offset?: number) {
    this.init();
    const ctx = this.ctx!;
    if (ctx.state === 'suspended') {
      ctx.resume();
    }

    const deck = deckId === 'A' ? this.deckA : this.deckB;
    if (!deck.track || !deck.track.audioBuffer) return;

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

    const source = ctx.createBufferSource();
    source.buffer = deck.track.audioBuffer;
    source.playbackRate.value = deck.playbackRate;
    source.loop = true; // seamlessly loop tracks

    // Connect source to each stem filter branch
    source.connect(deck.stems.drumsFilter);
    source.connect(deck.stems.bassFilter);
    source.connect(deck.stems.vocalFilter);

    source.start(0, boundedPos);
    deck.source = source;
    deck.startTime = ctx.currentTime - (boundedPos / deck.playbackRate);
    deck.pauseOffset = boundedPos;
    deck.isPlaying = true;
  }

  public pause(deckId: 'A' | 'B') {
    const deck = deckId === 'A' ? this.deckA : this.deckB;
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

  public stop(deckId: 'A' | 'B') {
    const deck = deckId === 'A' ? this.deckA : this.deckB;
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

  public seek(deckId: 'A' | 'B', time: number) {
    const deck = deckId === 'A' ? this.deckA : this.deckB;
    const wasPlaying = deck.isPlaying;
    deck.pauseOffset = Math.max(0, time);
    if (wasPlaying) {
      this.play(deckId, deck.pauseOffset);
    }
  }

  public setPlaybackRate(deckId: 'A' | 'B', rate: number) {
    const deck = deckId === 'A' ? this.deckA : this.deckB;
    const current = this.getCurrentTime(deckId);
    deck.playbackRate = Math.max(0.2, Math.min(2.0, rate));

    if (deck.source && this.ctx) {
      deck.source.playbackRate.setTargetAtTime(deck.playbackRate, this.ctx.currentTime, 0.015);
      deck.startTime = this.ctx.currentTime - (current / deck.playbackRate);
    }
  }

  public getCurrentTime(deckId: 'A' | 'B'): number {
    const deck = deckId === 'A' ? this.deckA : this.deckB;
    if (!deck.isPlaying || !this.ctx || !deck.track) {
      return deck.pauseOffset;
    }
    const elapsed = (this.ctx.currentTime - deck.startTime) * deck.playbackRate;
    return elapsed % (deck.track.duration || 1);
  }

  // 3-Stem Separation Controls
  public setStemLevels(
    deckId: 'A' | 'B',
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
    const deck = deckId === 'A' ? this.deckA : this.deckB;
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
  public setEq(deckId: 'A' | 'B', high: number, mid: number, low: number) {
    const deck = deckId === 'A' ? this.deckA : this.deckB;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    deck.eqHigh.gain.setTargetAtTime(high, t, 0.015);
    deck.eqMid.gain.setTargetAtTime(mid, t, 0.015);
    deck.eqLow.gain.setTargetAtTime(low, t, 0.015);
  }

  // Filter Knob (-100 LowPass to +100 HighPass, 0 Flat)
  public setFilter(deckId: 'A' | 'B', val: number) {
    const deck = deckId === 'A' ? this.deckA : this.deckB;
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
  public setVolume(deckId: 'A' | 'B', vol: number) {
    const deck = deckId === 'A' ? this.deckA : this.deckB;
    if (!this.ctx) return;
    deck.deckGain.gain.setTargetAtTime(vol, this.ctx.currentTime, 0.01);
  }

  // Crossfader with constant power curve (-1 to 1)
  public updateCrossfader(pos: number) {
    this.crossfaderPosition = Math.max(-1, Math.min(1, pos));
    if (!this.ctx) return;

    // Normalized 0 (Deck A only) to 1 (Deck B only)
    const norm = (this.crossfaderPosition + 1) / 2;
    // Constant power formula: cos and sin of (norm * PI / 2)
    const gainA = Math.cos(norm * 0.5 * Math.PI);
    const gainB = Math.sin(norm * 0.5 * Math.PI);

    const t = this.ctx.currentTime;
    this.deckA.faderGain.gain.setTargetAtTime(gainA, t, 0.008);
    this.deckB.faderGain.gain.setTargetAtTime(gainB, t, 0.008);
  }

  public getCrossfaderPosition(): number {
    return this.crossfaderPosition;
  }

  // Master Volume
  public setMasterVolume(vol: number) {
    if (!this.masterGain || !this.ctx) return;
    this.masterGain.gain.setTargetAtTime(vol, this.ctx.currentTime, 0.01);
  }

  // Peak VU Meter extraction
  public getDeckVu(deckId: 'A' | 'B'): { left: number; right: number } {
    const deck = deckId === 'A' ? this.deckA : this.deckB;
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

  // User Hard Drive audio file decoder
  public async decodeLocalFile(file: File): Promise<Track> {
    const ctx = this.getContext();
    const arrayBuffer = await file.arrayBuffer();
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer);

    // Algorithmic analysis
    const bpm = detectBpm(audioBuffer);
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
    if (!track.audioBuffer || !this.ctx) return;

    try {
      this.previewGain = this.ctx.createGain();
      this.previewGain.gain.value = 0.75;
      this.previewGain.connect(this.masterGain || this.ctx.destination);

      this.previewSource = this.ctx.createBufferSource();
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
}

export const audioEngine = new AudioEngine();
