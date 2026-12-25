/**
 * LAZZYDJ AutomixEngine
 * 
 * Professional Web Audio API & TypeScript Automix System.
 * Handles playlist queue management, dual-deck auto-loading, phrase-quantized transition detection,
 * downbeat beat-grid alignment, pitch-preserving tempo synchronization, configurable crossfade curves,
 * and memory-efficient buffer lifecycle management.
 * 
 * Architecture:
 * - Precise Web Audio API scheduling via audioContext.currentTime
 * - State Machine: IDLE -> LOADING -> CUEING -> MIXING -> PLAYING
 * - Transition Modes: SMOOTH (long fade), CUT (instant downbeat cut), MASHUP (layered blend)
 * - Zero external dependencies.
 */

import { gridFor } from './beatGrid';
import { entryPoint, nextBar, planMix } from './mixPlan';
import { Track } from '../types';
import { audioEngine } from './audioEngine';
import { getSettings } from '../utils/settings';
import { canLoadAudio } from './audioCache';
import { hasSavedStems, isStemQueued, loadStems, prepareStems } from '../utils/stems';
import { pickStemStyle, stemLevels, StemMixChoice, StemStyle } from './stemMix';
import {
  scoreGenreCompatibility,
  checkMashupSafety,
  matchEnergyProfiles,
  sortPlaylistByFlow,
  suggestTransitionStyle,
  type TransitionRecommendation,
  type MashupSafetyCheck,
} from '../utils/genreAnalysis';

// ============================================================================
// TYPE DEFINITIONS
// ============================================================================

/**
 * Automix State Machine States:
 * - IDLE: No automix running, queue waiting or empty
 * - LOADING: Pre-fetching and decoding next track into standby deck
 * - CUEING: Aligning beat grid and cueing standby deck to downbeat
 * - MIXING: Active crossfade transition executing via Web Audio API scheduling
 * - PLAYING: Single deck playing out, monitoring for optimal outro transition point
 */
export type AutomixState = 'IDLE' | 'LOADING' | 'CUEING' | 'MIXING' | 'PLAYING';

/**
 * Supported transition styles
 */
export type TransitionMode = 'SMOOTH' | 'CUT' | 'MASHUP' | 'ECHO';

/**
 * Crossfade attenuation curves
 */
export type CrossfadeCurve = 'linear' | 'logarithmic' | 'exponential';

/**
 * Deck Identifier
 */
export type DeckId = 'A' | 'B';

/**
 * Automix Configuration options
 */
export interface AutomixConfig {
  /** Transition style mode: SMOOTH (gradual phrase blend), CUT (instant drop cut), MASHUP (layered phrase play) */
  transitionMode: TransitionMode;
  /** Phrase length in musical bars for the transition (e.g. 16 or 32 bars) */
  phraseLengthBars: number;
  /** Beats per bar (default 4 for 4/4 electronic/club music) */
  beatsPerBar: number;
  /** Crossfade curve type: linear, logarithmic (constant-power), or exponential */
  crossfadeCurve: CrossfadeCurve;
  /** Automatically adjust incoming track tempo (playback rate) to match outgoing track BPM */
  syncTempo: boolean;
  /** Enable pitch-preserving time stretch (locks musical key while adjusting tempo) */
  preservePitch: boolean;
  /** Automatically detect and prefer harmonically compatible tracks from queue */
  harmonicMixing: boolean;
  /** Maximum allowable BPM mismatch percentage before triggering error (default 0.20 = 20%) */
  maxBpmMismatch: number;
  /** Whether to attempt half-time or double-time matching if mismatch > 20% (e.g. 70 bpm vs 140 bpm) */
  allowHalfDoubleTempo: boolean;
  /** Minimum outro margin in seconds before end of track to trigger transition if phrase calculation exceeds duration */
  minOutroDurationSeconds: number;
  /** Shift the next song up or down a little when its key clashes with the playing one */
  autoKeyMatch: boolean;
  /** Swap bass / low-end frequencies at the 50% transition progress point to prevent phase cancellation */
  autoEqBassSwap: boolean;
  /** Blend songs part by part (drums, bass, melody, vocals) */
  stemMix: StemMixChoice;
  /** Unload audio buffer memory after playback ends to avoid browser memory leaks */
  unloadBuffersAfterPlay: boolean;
  /** Pre-cue lead time in seconds before transition to have standby deck ready */
  preCueLeadTimeSeconds: number;
  /** Automatically prefer genre-compatible tracks during next track selection */
  genreMixing?: boolean;
  /** Automatically match energy profiles during next track selection */
  energyMatching?: boolean;
}

/**
 * Transition timing and schedule calculation payload
 */
export interface TransitionPoint {
  /** Time in seconds into the outgoing track where transition begins */
  startPositionSeconds: number;
  /** Total duration of the crossfade transition in seconds */
  durationSeconds: number;
  /** Calculated end position in seconds into the outgoing track */
  endPositionSeconds: number;
  /** Number of musical bars scheduled for transition */
  bars: number;
  /** Total number of beats in transition */
  beats: number;
  /** Quantized audioContext.currentTime when transition will trigger */
  scheduledAudioContextTime: number;
  /** Ratio of incoming BPM to outgoing BPM */
  tempoRatio: number;
  /** Effective master BPM during transition */
  masterBpm: number;
}

/**
 * Event fired when a transition starts or finishes
 */
export interface TransitionEvent {
  outgoingDeckId: DeckId;
  incomingDeckId: DeckId;
  outgoingTrack: Track;
  incomingTrack: Track;
  transitionMode: TransitionMode;
  startTime: number; // audioContext.currentTime
  duration: number; // in seconds
  phraseBars: number;
  curve: CrossfadeCurve;
  bpm: number;
  progress?: number; // 0 to 1
  stemStyle?: StemStyle | null; // set when the songs are blended part by part
}

/**
 * Automix Error details
 */
export interface AutomixError {
  code:
    | 'EMPTY_PLAYLIST'
    | 'LOAD_FAILURE'
    | 'BPM_MISMATCH_EXCEEDED'
    | 'AUDIO_CONTEXT_SUSPENDED'
    | 'DECK_NOT_READY'
    | 'TRANSITION_ABORTED';
  message: string;
  details?: Record<string, unknown>;
}

/**
 * Automix event listener callbacks
 */
export interface AutomixEventListenerMap {
  transitionStart: (event: TransitionEvent) => void;
  transitionEnd: (event: TransitionEvent) => void;
  transitionProgress: (progress: number, event: TransitionEvent) => void;
  trackLoad: (deckId: DeckId, track: Track) => void;
  trackUnload: (trackId: string) => void;
  stateChange: (newState: AutomixState, prevState: AutomixState) => void;
  queueUpdate: (queue: Track[]) => void;
  error: (error: AutomixError) => void;
  crossfader: (position: number) => void;
  mashupWarning: (event: { outgoingTrack: Track; incomingTrack: Track; safety: MashupSafetyCheck }) => void;
}

// ============================================================================
// DEFAULT CONFIGURATION
// ============================================================================

export const DEFAULT_AUTOMIX_CONFIG: AutomixConfig = {
  transitionMode: 'SMOOTH',
  phraseLengthBars: 16,
  beatsPerBar: 4,
  crossfadeCurve: 'logarithmic',
  syncTempo: true,
  preservePitch: true,
  harmonicMixing: true,
  genreMixing: true,
  energyMatching: true,
  maxBpmMismatch: 0.20, // 20% limit
  allowHalfDoubleTempo: true,
  minOutroDurationSeconds: 15,
  autoEqBassSwap: true,
  autoKeyMatch: true,
  stemMix: 'OFF',
  unloadBuffersAfterPlay: false,
  preCueLeadTimeSeconds: 8,
};

/** Stretching a song further than this sounds wrong, so such songs get a quick change instead */
const MAX_STRETCH = 0.1;

/** The Camelot code of a key after moving it by a number of semitones */
function shiftKey(camelot: string, semitones: number) {
  const number = parseInt(camelot);
  if (isNaN(number) || !semitones) return camelot;
  return `${((((number - 1 + semitones * 7) % 12) + 12) % 12) + 1}${camelot.slice(-1)}`;
}

// ============================================================================
// AUTOMIX ENGINE CLASS
// ============================================================================

/**
 * AutomixEngine
 * 
 * Orchestrates seamless, beat-matched DJ transitions between Deck A and Deck B
 * utilizing Web Audio API precision clock scheduling.
 */
export class AutomixEngine {
  private config: AutomixConfig;
  private state: AutomixState = 'IDLE';
  private playlistQueue: Track[] = [];
  private library: Track[] = [];

  /** Every song in the app, used when Auto Mix is set to carry on from the library */
  public setLibrary(tracks: Track[]) {
    this.library = tracks;
  }
  private activeDeckId: DeckId = 'A';
  private standbyDeckId: DeckId = 'B';
  
  // Web Audio Context reference
  private audioCtx: AudioContext | null = null;

  // Active transition monitoring
  private transitionEventData: TransitionEvent | null = null;
  private monitorIntervalId: ReturnType<typeof setInterval> | null = null;

  // Session state
  private running = false;
  private standbyReady = false;
  private holdAutoMix = false;
  private mix: { start: number; duration: number; bassSwapped: boolean; stems: StemStyle | null } | null = null;
  private stemsAsked = new Set<string>();
  private glide: { deckId: DeckId; from: number; start: number } | null = null;
  private pool: Track[] = [];
  /** Where the coming mix starts in the playing song */
  private plan: { id: string; start: number; length: number; madeAt: number } | null = null;

  // Event Listeners
  private listeners: {
    [K in keyof AutomixEventListenerMap]: Set<AutomixEventListenerMap[K]>;
  } = {
    transitionStart: new Set(),
    transitionEnd: new Set(),
    transitionProgress: new Set(),
    trackLoad: new Set(),
    trackUnload: new Set(),
    stateChange: new Set(),
    queueUpdate: new Set(),
    error: new Set(),
    crossfader: new Set(),
    mashupWarning: new Set(),
  };

  /**
   * Constructs an instance of AutomixEngine
   * @param config Optional initial configuration overrides
   * @param customContext Optional custom AudioContext (defaults to shared audioEngine context)
   */
  constructor(config?: Partial<AutomixConfig>, customContext?: AudioContext) {
    this.config = { ...DEFAULT_AUTOMIX_CONFIG, ...config };
    if (customContext) {
      this.audioCtx = customContext;
    }
  }

  // ==========================================================================
  // INITIALIZATION & AUDIO CONTEXT
  // ==========================================================================

  /**
   * Ensures Web Audio API context is initialized and active
   */
  public getAudioContext(): AudioContext {
    if (!this.audioCtx) {
      if (typeof window !== 'undefined' && (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)) {
        this.audioCtx = audioEngine.getContext();
      } else {
        // Safe fallback mock for headless / Node / unit testing
        this.audioCtx = {
          currentTime: 0,
          state: 'running' as AudioContextState,
          resume: async () => {},
          close: async () => {},
          createGain: () => ({
            gain: {
              value: 1,
              setValueCurveAtTime: () => {},
              linearRampToValueAtTime: () => {},
              cancelScheduledValues: () => {},
            },
          }),
        } as unknown as AudioContext;
      }
    }
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      this.audioCtx.resume?.().catch((err) => {
        this.emit('error', {
          code: 'AUDIO_CONTEXT_SUSPENDED',
          message: 'AudioContext failed to resume.',
          details: { error: String(err) },
        });
      });
    }
    return this.audioCtx;
  }

  /**
   * Returns the current engine state machine status
   */
  public getState(): AutomixState {
    return this.state;
  }

  /**
   * Internal state transition handler
   */
  private setState(newState: AutomixState) {
    if (this.state === newState) return;
    const prevState = this.state;
    this.state = newState;
    this.emit('stateChange', newState, prevState);
  }

  /**
   * Returns current automix configuration
   */
  public getConfig(): AutomixConfig {
    return { ...this.config };
  }

  /**
   * Updates configuration dynamically
   */
  public updateConfig(newConfig: Partial<AutomixConfig>) {
    const harmonicTurnedOn = newConfig.harmonicMixing === true && !this.config.harmonicMixing;
    if (newConfig.stemMix && newConfig.stemMix !== this.config.stemMix) this.stemsAsked.clear();
    this.config = { ...this.config, ...newConfig };
    if (harmonicTurnedOn) this.orderQueueByKey();
    if (this.mix && newConfig.crossfadeCurve) audioEngine.crossfaderCurve = newConfig.crossfadeCurve;
    if (this.mix && newConfig.autoEqBassSwap === false) {
      audioEngine.setEq('A', 0, 0, 0);
      audioEngine.setEq('B', 0, 0, 0);
    }
  }

  // ==========================================================================
  // PLAYLIST QUEUE MANAGEMENT
  // ==========================================================================

  /**
   * Returns a copy of the current playlist queue
   */
  public getQueue(): Track[] {
    return [...this.playlistQueue];
  }

  /**
   * Replaces or initializes the playlist queue
   */
  public setQueue(tracks: Track[]) {
    this.playlistQueue = [...tracks];
    this.remember(tracks);
    this.emit('queueUpdate', this.getQueue());

    this.fillStandby();
  }

  /**
   * Enqueues one or multiple tracks to the end of the automix playlist
   */
  public enqueue(tracks: Track | Track[]) {
    let toAdd = Array.isArray(tracks) ? tracks : [tracks];
    // New songs are arranged by key; songs already in the queue keep their places
    if (this.config.harmonicMixing) {
      const last = this.playlistQueue[this.playlistQueue.length - 1] ?? audioEngine.getDeck(this.activeDeckId)?.track;
      toAdd = this.orderByKey(toAdd, last?.camelotKey);
    }
    this.playlistQueue.push(...toAdd);
    this.remember(toAdd);
    this.emit('queueUpdate', this.getQueue());

    this.fillStandby();
  }

  /**
   * Inserts a track as the next in queue (priority cue)
   */
  public enqueueNext(track: Track) {
    this.playlistQueue.unshift(track);
    this.emit('queueUpdate', this.getQueue());
  }

  /**
   * Removes a track from queue by ID
   */
  public removeFromQueue(trackId: string): boolean {
    const idx = this.playlistQueue.findIndex((t) => t.id === trackId);
    if (idx !== -1) {
      this.playlistQueue.splice(idx, 1);
      this.pool = this.pool.filter((t) => t.id !== trackId);
      this.emit('queueUpdate', this.getQueue());
      return true;
    }
    return false;
  }

  /** A song's details were edited: use the new copy everywhere */
  public updateTrack(track: Track) {
    const swap = (t: Track) => (t.id === track.id ? track : t);
    this.playlistQueue = this.playlistQueue.map(swap);
    this.pool = this.pool.map(swap);
    this.plan = null;
    this.emit('queueUpdate', this.getQueue());
  }

  /** The running order: the song playing, the one loaded next, then the queue */
  public getSet(): Track[] {
    const songs: (Track | null | undefined)[] = this.running
      ? [audioEngine.getDeck(this.activeDeckId)?.track, this.standbyReady ? audioEngine.getDeck(this.standbyDeckId)?.track : null]
      : [];
    return [...songs.filter((t): t is Track => !!t), ...this.playlistQueue];
  }

  /** Plays a saved set list: these songs, in this order, after the one that is playing */
  public loadSet(tracks: Track[]) {
    const playing = this.running ? audioEngine.getDeck(this.activeDeckId)?.track?.id : undefined;
    const songs = tracks[0]?.id === playing ? tracks.slice(1) : tracks;
    this.pool = [...tracks];
    if (!this.mix) this.standbyReady = false;
    this.setQueue(songs);
  }

  /**
   * Clears the entire queue
   */
  public clearQueue() {
    this.playlistQueue = [];
    this.pool = [];
    this.emit('queueUpdate', []);
  }

  /**
   * Shuffles the playlist queue in place (Fisher-Yates)
   */
  public shuffleQueue() {
    for (let i = this.playlistQueue.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [this.playlistQueue[i], this.playlistQueue[j]] = [this.playlistQueue[j], this.playlistQueue[i]];
    }
    this.emit('queueUpdate', this.getQueue());
  }

  // ==========================================================================
  // CALCULATION LOGIC: TIMING, PHRASE, DOWNBEAT & BPM SYNC
  // ==========================================================================

  /**
   * Calculates the exact duration in seconds for a musical phrase
   * Equation: durationSeconds = (phraseLengthBars * beatsPerBar * 60) / bpm
   * 
   * @param bpm Beats per minute of the track
   * @param bars Number of musical bars (e.g. 16, 32)
   * @param beatsPerBar Beats per bar (default 4 for 4/4 time)
   */
  public calculatePhraseDuration(
    bpm: number,
    bars: number = this.config.phraseLengthBars,
    beatsPerBar: number = this.config.beatsPerBar
  ): number {
    if (bpm <= 0) return 30; // fallback safe default
    const totalBeats = bars * beatsPerBar;
    return (totalBeats * 60) / bpm;
  }

  /**
   * Calculates effective tempo playback rate adjustment between incoming and outgoing tracks
   * Supports checking >20% mismatch and optional 1:2 / 2:1 harmonic half/double tempo
   */
  public calculateBpmSync(
    outgoingBpm: number,
    incomingBpm: number
  ): {
    syncRate: number;
    effectiveBpm: number;
    mismatchPercentage: number;
    isCompatible: boolean;
    isHalfTime: boolean;
    isDoubleTime: boolean;
  } {
    if (incomingBpm <= 0 || outgoingBpm <= 0) {
      return {
        syncRate: 1.0,
        effectiveBpm: incomingBpm,
        mismatchPercentage: 0,
        isCompatible: true,
        isHalfTime: false,
        isDoubleTime: false,
      };
    }

    let directRatio = outgoingBpm / incomingBpm;
    let mismatch = Math.abs(directRatio - 1.0);
    let isHalfTime = false;
    let isDoubleTime = false;
    let finalRatio = directRatio;

    // Check if within standard tolerance (e.g. 20%)
    if (mismatch > this.config.maxBpmMismatch && this.config.allowHalfDoubleTempo) {
      // Check Half-Time match (e.g. 140 BPM outgoing vs 70 BPM incoming)
      const halfRatio = (outgoingBpm * 0.5) / incomingBpm;
      if (Math.abs(halfRatio - 1.0) <= this.config.maxBpmMismatch) {
        finalRatio = halfRatio;
        mismatch = Math.abs(halfRatio - 1.0);
        isHalfTime = true;
      } else {
        // Check Double-Time match (e.g. 70 BPM outgoing vs 140 BPM incoming)
        const doubleRatio = (outgoingBpm * 2.0) / incomingBpm;
        if (Math.abs(doubleRatio - 1.0) <= this.config.maxBpmMismatch) {
          finalRatio = doubleRatio;
          mismatch = Math.abs(doubleRatio - 1.0);
          isDoubleTime = true;
        }
      }
    }

    const isCompatible = mismatch <= this.config.maxBpmMismatch;

    return {
      syncRate: finalRatio,
      effectiveBpm: incomingBpm * finalRatio,
      mismatchPercentage: Math.round(mismatch * 1000) / 10,
      isCompatible,
      isHalfTime,
      isDoubleTime,
    };
  }

  /**
   * Aligns downbeat grid timing between outgoing and incoming tracks
   * Quantizes the transition trigger to the nearest 4-bar or 8-bar musical boundary
   * 
   * @param currentTrackTime Elapsed time in outgoing track (seconds)
   * @param trackDuration Total duration of outgoing track (seconds)
   * @param bpm BPM of outgoing track
   * @param phraseBars Phrase length in bars (default 16 or 32)
   * @param beatsPerBar Beats per bar (default 4)
   */
  public calculateTransitionPoint(
    currentTrackTime: number,
    trackDuration: number,
    bpm: number,
    phraseBars: number = this.config.phraseLengthBars,
    beatsPerBar: number = this.config.beatsPerBar
  ): TransitionPoint {
    const ctx = this.getAudioContext();
    const beatDuration = 60 / bpm;
    const barDuration = beatDuration * beatsPerBar;
    const totalPhraseDuration = barDuration * phraseBars;

    // Target start position is (duration - phraseDuration)
    // If track is short, clamp so minimum outro duration is respected
    let targetStart = trackDuration - totalPhraseDuration;
    if (targetStart < currentTrackTime + 2) {
      targetStart = Math.max(currentTrackTime + 2, trackDuration - this.config.minOutroDurationSeconds);
    }

    // Quantize targetStart to downbeat grid (nearest bar boundary)
    const nearestBarIndex = Math.floor(targetStart / barDuration);
    const quantizedStart = nearestBarIndex * barDuration;

    // Remaining duration to track end
    const transitionDuration = Math.max(4, Math.min(totalPhraseDuration, trackDuration - quantizedStart));

    // AudioContext scheduled timestamp
    const timeUntilStart = Math.max(0, quantizedStart - currentTrackTime);
    const scheduledAudioTime = ctx.currentTime + timeUntilStart;

    return {
      startPositionSeconds: quantizedStart,
      durationSeconds: transitionDuration,
      endPositionSeconds: quantizedStart + transitionDuration,
      bars: phraseBars,
      beats: phraseBars * beatsPerBar,
      scheduledAudioContextTime: scheduledAudioTime,
      tempoRatio: 1.0,
      masterBpm: bpm,
    };
  }

  /**
   * Evaluates crossfade attenuation gains for Deck A and Deck B based on curve and normalized progress [0, 1]
   * 
   * - linear: gainA = 1 - t, gainB = t
   * - logarithmic (constant-power): gainA = cos(t * PI/2), gainB = sin(t * PI/2) [preserves perceived 0dB loudness]
   * - exponential: gainA = (1 - t)^2, gainB = t^2
   */
  public evaluateCrossfadeCurve(
    progress: number,
    curve: CrossfadeCurve = this.config.crossfadeCurve
  ): { gainA: number; gainB: number } {
    const t = Math.max(0, Math.min(1, progress));

    switch (curve) {
      case 'linear':
        return {
          gainA: 1 - t,
          gainB: t,
        };

      case 'exponential':
        return {
          gainA: Math.pow(1 - t, 2),
          gainB: Math.pow(t, 2),
        };

      case 'logarithmic':
      default: {
        // Constant power formula: equal loudness across entire crossfade spectrum
        const angle = t * 0.5 * Math.PI;
        return {
          gainA: Math.cos(angle),
          gainB: Math.sin(angle),
        };
      }
    }
  }

  // ==========================================================================
  // DECK MANAGEMENT & AUTOMATIC LOADING
  // ==========================================================================

  private orderQueueByKey() {
    this.playlistQueue = this.orderByKey(this.playlistQueue, audioEngine.getDeck(this.activeDeckId)?.track?.camelotKey);
    this.emit('queueUpdate', this.getQueue());
  }

  /** Each song is followed by one in a matching key where there is one */
  private orderByKey(tracks: Track[], key?: string) {
    const left = [...tracks];
    const ordered: Track[] = [];
    while (left.length) {
      const match = left.findIndex((t) => key && t.camelotKey && this.isHarmonicallyCompatible(key, t.camelotKey));
      const [next] = left.splice(Math.max(0, match), 1);
      ordered.push(next);
      key = next.camelotKey;
    }
    return ordered;
  }

  /** Keeps every track seen this session so the set can repeat when the queue runs out */
  private remember(tracks: Track[]) {
    for (const t of tracks) {
      if (!this.pool.some((p) => p.id === t.id)) this.pool.push(t);
    }
  }

  /** Takes the next playable track, in the order shown in the queue */
  private takeNext(): Track | null {
    if (this.playlistQueue.length === 0) {
      const atEnd = getSettings().queueEnd;
      if (atEnd === 'stop') return null;
      const onDeck = [audioEngine.deckA?.track?.id, audioEngine.deckB?.track?.id];
      const from = atEnd === 'library' && this.library.length ? this.library : this.pool;
      this.playlistQueue = from.filter((t) => !onDeck.includes(t.id));
      this.shuffleQueue();
      if (this.config.harmonicMixing) this.orderQueueByKey();
    }
    let next = this.playlistQueue.shift();
    while (next && !canLoadAudio(next) && typeof window !== 'undefined') {
      this.emit('error', { code: 'LOAD_FAILURE', message: `Skipped "${next.title}": no audio loaded.` });
      next = this.playlistQueue.shift();
    }
    this.emit('queueUpdate', this.getQueue());
    return next ?? null;
  }

  private loadInto(deckId: DeckId, track: Track) {
    void audioEngine.loadTrack(deckId, track);
    audioEngine.setPlaybackRate(deckId, 1);
    this.emit('trackLoad', deckId, track);
  }

  private fillStandby() {
    if (!this.running || this.mix || this.standbyReady) return;
    const next = this.takeNext();
    if (!next) return;
    this.loadInto(this.standbyDeckId, next);
    this.standbyReady = true;
  }

  /** Loads the next queued track onto the standby deck */
  public autoLoadNextTrack(): boolean {
    const next = this.takeNext();
    if (!next) {
      this.emit('error', { code: 'EMPTY_PLAYLIST', message: 'Playlist queue is empty.' });
      return false;
    }
    this.loadInto(this.standbyDeckId, next);
    this.standbyReady = true;
    return true;
  }

  /**
   * Helper: Multi-criteria track selector evaluating genre compatibility, harmonic key,
   * energy matching, and tempo proximity from the playlist queue.
   */
  private findBestNextTrackIndex(currentTrack: Track): number {
    let bestScore = -Infinity;
    let bestIndex = 0;

    for (let i = 0; i < this.playlistQueue.length; i++) {
      const candidate = this.playlistQueue[i];
      let candidateScore = 0;

      // 1. Genre Compatibility (0 - 100, weight 40%)
      if (this.config.genreMixing !== false && currentTrack.genre && candidate.genre) {
        const gScore = scoreGenreCompatibility(currentTrack.genre, candidate.genre);
        candidateScore += gScore * 0.4;
      } else {
        candidateScore += 50 * 0.4; // neutral fallback
      }

      // 2. Harmonic Key Match (0 - 100, weight 30%)
      if (this.config.harmonicMixing && currentTrack.camelotKey && candidate.camelotKey) {
        const isHarmonic = this.isHarmonicallyCompatible(currentTrack.camelotKey, candidate.camelotKey);
        candidateScore += (isHarmonic ? 100 : 30) * 0.3;
      }

      // 3. Energy Profile Match (0 - 100, weight 20%)
      if (this.config.energyMatching !== false) {
        const e1 = currentTrack.energy ?? 0.7;
        const e2 = candidate.energy ?? 0.7;
        candidateScore += matchEnergyProfiles(e1, e2) * 0.2;
      }

      // 4. BPM Proximity (0 - 100, weight 10%)
      if (this.config.syncTempo && currentTrack.bpm && candidate.bpm) {
        const sync = this.calculateBpmSync(currentTrack.bpm, candidate.bpm);
        candidateScore += (sync.isCompatible ? 100 : 10) * 0.1;
      }

      if (candidateScore > bestScore) {
        bestScore = candidateScore;
        bestIndex = i;
      }
    }

    return bestIndex;
  }

  /**
   * Checks if two Camelot keys are harmonically compatible
   */
  private isHarmonicallyCompatible(key1: string, key2: string): boolean {
    if (key1 === key2) return true;
    const num1 = parseInt(key1);
    const letter1 = key1.slice(-1).toUpperCase();
    const num2 = parseInt(key2);
    const letter2 = key2.slice(-1).toUpperCase();

    if (isNaN(num1) || isNaN(num2)) return false;

    // Same number, relative major/minor
    if (num1 === num2 && letter1 !== letter2) return true;

    // Adjacent numbers, same mode
    if (letter1 === letter2) {
      const prev = num1 === 1 ? 12 : num1 - 1;
      const next = num1 === 12 ? 1 : num1 + 1;
      return num2 === prev || num2 === next;
    }

    return false;
  }

  /**
   * Evaluates mashup safety between currently playing track and incoming track
   */
  public checkMashupSafetyWithCurrent(incomingTrack: Track): MashupSafetyCheck | null {
    const activeDeck = this.activeDeckId === 'A' ? audioEngine?.deckA : audioEngine?.deckB;
    const currentTrack = activeDeck?.track;
    if (!currentTrack) return null;

    const bpmRatio = currentTrack.bpm > 0 ? Math.abs(currentTrack.bpm - incomingTrack.bpm) / currentTrack.bpm : 0;
    return checkMashupSafety(currentTrack.genre, incomingTrack.genre, bpmRatio, {
      energy1: currentTrack.energy,
      energy2: incomingTrack.energy,
    });
  }

  /**
   * Recommends transition style (smooth, cut, mashup, echo) based on genre analysis
   */
  public getRecommendedTransitionStyle(outgoingTrack: Track, incomingTrack: Track): TransitionRecommendation {
    return suggestTransitionStyle(outgoingTrack.genre, incomingTrack.genre, {
      energy1: outgoingTrack.energy,
      energy2: incomingTrack.energy,
      bpm1: outgoingTrack.bpm,
      bpm2: incomingTrack.bpm,
    });
  }

  /**
   * Reorders the current playlist queue for optimal energy flow and genre harmony
   */
  public sortQueueByFlow(): Track[] {
    const sorted = sortPlaylistByFlow(this.playlistQueue);
    this.playlistQueue = sorted;
    this.emit('queueUpdate', this.getQueue());
    return this.getQueue();
  }

  /**
   * Helper: Searches queue for Camelot harmonic key matches
   * Compatible keys: Same key (e.g. 8A -> 8A), Relative major/minor (8A -> 8B),
   * Adjacent keys (+1 or -1 on Camelot wheel: 8A -> 7A or 9A)
   */
  private findHarmonicMatchIndex(currentKey: string): number {
    const num = parseInt(currentKey);
    const letter = currentKey.slice(-1).toUpperCase(); // 'A' or 'B'
    if (isNaN(num)) return -1;

    const adjacentNumPrev = num === 1 ? 12 : num - 1;
    const adjacentNumNext = num === 12 ? 1 : num + 1;
    const oppositeLetter = letter === 'A' ? 'B' : 'A';

    const compatibleKeys = new Set([
      currentKey,
      `${num}${oppositeLetter}`,
      `${adjacentNumPrev}${letter}`,
      `${adjacentNumNext}${letter}`,
    ]);

    return this.playlistQueue.findIndex((t) => t.camelotKey && compatibleKeys.has(t.camelotKey));
  }

  // ==========================================================================
  // PLAYBACK MONITORING & TRANSITIONS
  // ==========================================================================

  private side(deckId: DeckId) {
    return deckId === 'A' ? -1 : 1;
  }

  private rate(deckId: DeckId) {
    const deck = audioEngine.getDeck(deckId);
    return deck.playbackRate * deck.timeStretchRatio || 1;
  }

  private setCrossfader(position: number) {
    audioEngine.updateCrossfader(position);
    this.emit('crossfader', position);
  }

  public isRunning() {
    return this.running;
  }

  /** Plays the current deck without restarting the session (used by resume) */
  public resume() {
    if (this.running) audioEngine.play(this.activeDeckId);
  }

  /** Starts an automix session. A deck that is already playing keeps playing. */
  public start() {
    if (this.running) return;
    this.getAudioContext();

    const a = audioEngine.deckA;
    const b = audioEngine.deckB;
    if (this.playlistQueue.length === 0 && !a?.isPlaying && !b?.isPlaying && !a?.track) {
      this.emit('error', { code: 'EMPTY_PLAYLIST', message: 'Add tracks to the queue before starting Automix.' });
      return;
    }

    let active: DeckId = 'A';
    if (b?.isPlaying && (!a?.isPlaying || audioEngine.getCrossfaderPosition() > 0)) active = 'B';
    this.activeDeckId = active;
    this.standbyDeckId = active === 'A' ? 'B' : 'A';
    audioEngine.pause(this.standbyDeckId);

    this.remember(this.playlistQueue);
    if (!audioEngine.getDeck(active).isPlaying) {
      const first = this.takeNext();
      if (first) this.loadInto(active, first);
      audioEngine.play(active, 0);
    }
    if (!audioEngine.getDeck(active).isPlaying) {
      this.emit('error', { code: 'DECK_NOT_READY', message: 'Automix could not start playback.' });
      return;
    }

    this.running = true;
    this.standbyReady = false;
    this.holdAutoMix = false;
    this.glide = null;
    this.plan = null;
    audioEngine.setEq('A', 0, 0, 0);
    audioEngine.setEq('B', 0, 0, 0);
    this.setCrossfader(this.side(active));
    this.fillStandby();
    this.setState('PLAYING');
    this.monitorIntervalId = setInterval(() => this.tick(), 50);
  }

  /**
   * Stops automix and silences the decks.
   * Pass keepPlaying when only switching back to a manual view.
   */
  public stop(keepPlaying = false) {
    if (this.monitorIntervalId !== null) {
      clearInterval(this.monitorIntervalId);
      this.monitorIntervalId = null;
    }
    this.cancelMix();
    this.running = false;
    this.standbyReady = false;
    this.glide = null;
    this.plan = null;
    if (!keepPlaying) {
      for (const id of ['A', 'B', 'C', 'D'] as const) audioEngine.stop(id);
      this.resetDecks();
      this.setCrossfader(0);
    }
    this.setState('IDLE');
  }

  private tick() {
    if (!this.running) return;
    if (this.mix) {
      this.advanceMix();
      return;
    }

    const deck = audioEngine.getDeck(this.activeDeckId);
    if (!deck.track) return;

    if (!deck.isPlaying) {
      // Finished on its own: move on. Paused by the user: wait.
      if (deck.ended) {
        this.fillStandby();
        if (this.standbyReady) this.beginMix(0.1);
        else this.stop(); // the list is finished
      }
      return;
    }

    // Ease the new track back to its natural tempo after a synced mix
    if (this.glide) {
      const p = Math.min(1, (this.getAudioContext().currentTime - this.glide.start) / 16);
      audioEngine.setPlaybackRate(this.glide.deckId, this.glide.from + (1 - this.glide.from) * p);
      if (p >= 1) this.glide = null;
    }

    this.fillStandby();
    this.readyStems();
    if (!this.standbyReady || this.holdAutoMix) return;

    const plan = this.currentPlan();
    if (plan && audioEngine.getCurrentTime(this.activeDeckId) >= plan.start - 0.02) this.startPlanned(plan);
  }

  private startPlanned(plan: { start: number; length: number }) {
    const length = this.config.transitionMode === 'CUT' ? 0.1 : plan.length / this.rate(this.activeDeckId);
    this.plan = null;
    this.beginMix(Math.max(0.1, length), plan.start);
  }

  /** The tempo change needed for the next song, or null when the two are too far apart */
  private tempoFor(from: DeckId, to: DeckId) {
    const outgoing = audioEngine.getDeck(from).track;
    const incoming = audioEngine.getDeck(to).track;
    if (!outgoing || !incoming) return null;
    const sync = this.calculateBpmSync(gridFor(outgoing).bpm * this.rate(from), gridFor(incoming).bpm);
    return sync.isCompatible && Math.abs(sync.syncRate - 1) <= MAX_STRETCH ? sync.syncRate : null;
  }

  private currentPlan() {
    const out = audioEngine.getDeck(this.activeDeckId).track;
    const next = audioEngine.getDeck(this.standbyDeckId).track;
    if (!out || !next) return null;
    const now = audioEngine.getCurrentTime(this.activeDeckId);
    const { phraseLengthBars, transitionMode, syncTempo } = this.config;
    const id = [out.id, next.id, !!out.audioBuffer, !!next.audioBuffer, phraseLengthBars, transitionMode, syncTempo].join('|');
    const grid = gridFor(out);
    // Made again after a change of song or setting, or a jump backwards or far ahead
    if (!this.plan || this.plan.id !== id || now < this.plan.madeAt - 1 || now > this.plan.start + 240 / grid.bpm) {
      const tooFar = syncTempo && this.tempoFor(this.activeDeckId, this.standbyDeckId) === null;
      const bars = transitionMode === 'CUT' ? 1 : tooFar ? 2 : phraseLengthBars;
      this.plan = { id, madeAt: now, ...planMix(grid, now, bars) };
    }
    return this.plan;
  }

  /** With stem mixing on, gets the stems of this song and the next ones ready ahead of time */
  private readyStems() {
    if (this.config.stemMix === 'OFF') return;
    const decks = [this.activeDeckId, ...(this.standbyReady ? [this.standbyDeckId] : [])];
    const soon = [...decks.map((id) => audioEngine.getDeck(id).track), ...this.playlistQueue.slice(0, 3)].filter((t): t is Track => !!t);
    const fresh = soon.filter((t) => !this.stemsAsked.has(t.id) && !hasSavedStems(t.id));
    if (fresh.length) {
      fresh.forEach((t) => this.stemsAsked.add(t.id));
      // Sent together with those still waiting, so the nearest songs stay first in line
      prepareStems(soon.filter((t) => fresh.includes(t) || isStemQueued(t.id)), true).catch((err) => console.error('[AutomixEngine] Could not prepare stems:', err));
    }
    for (const id of decks) {
      const track = audioEngine.getDeck(id).track;
      if (track && hasSavedStems(track.id) && !audioEngine.hasStems(id, track.id)) {
        loadStems(id, track.id).catch((err) => console.error('[AutomixEngine] Could not read stems:', err));
      }
    }
  }

  /** Mix into the next track now: it comes in on the next bar */
  public triggerTransition() {
    if (this.mix) return;
    if (!this.running) {
      this.emit('error', { code: 'DECK_NOT_READY', message: 'Start Automix first.' });
      return;
    }
    this.fillStandby();
    const deck = audioEngine.getDeck(this.activeDeckId);
    if (!this.standbyReady || !deck.track) return;
    if (!deck.isPlaying) audioEngine.play(this.activeDeckId);
    this.holdAutoMix = false;
    const plan = this.currentPlan();
    if (!plan) return;
    const grid = gridFor(deck.track);
    const now = audioEngine.getCurrentTime(this.activeDeckId);
    const start = nextBar(grid, now);
    // Too close to the end to wait for the bar
    if (start >= grid.end - 1) {
      this.plan = null;
      this.beginMix(Math.max(0.1, (deck.track.duration - now) / this.rate(this.activeDeckId)), now);
      return;
    }
    plan.start = start;
    plan.length = Math.min(plan.length, grid.end - start);
    plan.madeAt = now;
  }

  private beginMix(duration: number, mixStart?: number) {
    const from = this.activeDeckId;
    const to = this.standbyDeckId;
    const outgoing = audioEngine.getDeck(from);
    const incoming = audioEngine.getDeck(to);
    if (!outgoing.track || !incoming.track) return;

    let tempo = 1;
    let matched = Math.abs(outgoing.track.bpm * this.rate(from) - incoming.track.bpm) < incoming.track.bpm * 0.02;
    const synced = this.config.syncTempo && duration > 0.5 ? this.tempoFor(from, to) : null;
    if (synced !== null) {
      tempo = synced;
      matched = true;
    }
    // Bar one of the new song lands on bar one of the old. If we are a few milliseconds late, it starts that far in
    const late = mixStart === undefined ? 0 : Math.max(0, audioEngine.getCurrentTime(from) - mixStart) / this.rate(from);
    const startAt = entryPoint(gridFor(incoming.track)) + late * tempo;
    this.glide = null;
    this.plan = null;
    audioEngine.crossfaderCurve = this.config.crossfadeCurve;
    audioEngine.setKeyLock(to, this.config.preservePitch);
    audioEngine.setPlaybackRate(to, tempo);
    // A clashing key is moved up or down by at most two semitones to fit
    const keyOut = outgoing.track.camelotKey && shiftKey(outgoing.track.camelotKey, outgoing.pitchShiftSemitones);
    let keyIn = incoming.track.camelotKey;
    let shift = 0;
    if (this.config.autoKeyMatch && this.config.preservePitch && matched && duration > 4 && keyOut && keyIn && !this.isHarmonicallyCompatible(keyOut, keyIn)) {
      shift = [1, -1, 2, -2].find((s) => this.isHarmonicallyCompatible(keyOut, shiftKey(incoming.track!.camelotKey!, s))) ?? 0;
      keyIn = shiftKey(keyIn, shift);
    }
    audioEngine.setPitchShift(to, shift);
    // Part by part blending needs the stems of both songs; without them this is a normal mix
    let stems: StemStyle | null = null;
    if (this.config.stemMix !== 'OFF' && this.config.transitionMode !== 'CUT' && duration > 4
      && audioEngine.hasStems(from, outgoing.track.id) && audioEngine.hasStems(to, incoming.track.id)) {
      const now = audioEngine.getCurrentTime(from);
      stems = pickStemStyle(this.config.stemMix, {
        tempoMatched: matched,
        keysMatch: !keyOut || !keyIn || this.isHarmonicallyCompatible(keyOut, keyIn),
        outgoingSings: audioEngine.hasVocals(from, now, now + duration * this.rate(from)),
        incomingSings: audioEngine.hasVocals(to, startAt, startAt + duration * tempo),
      });
      // Songs that cannot be matched change over quickly
      if (!matched) duration = Math.min(duration, this.calculatePhraseDuration(outgoing.track.bpm * this.rate(from), 4));
      const levels = stemLevels(stems, 0);
      audioEngine.setStemMix(from, levels.out);
      audioEngine.setStemMix(to, levels.in);
    }
    audioEngine.setEq(to, 0, 0, !stems && this.config.autoEqBassSwap && this.config.transitionMode !== 'CUT' ? -20 : 0);
    audioEngine.setFilter(to, 0);
    this.setCrossfader(this.side(from));
    audioEngine.play(to, startAt);
    if (!incoming.isPlaying) {
      audioEngine.setStemMix(from, null);
      this.standbyReady = false;
      return;
    }

    const start = this.getAudioContext().currentTime;
    this.mix = { start, duration, bassSwapped: false, stems };
    this.transitionEventData = {
      outgoingDeckId: from,
      incomingDeckId: to,
      outgoingTrack: outgoing.track,
      incomingTrack: incoming.track,
      transitionMode: this.config.transitionMode,
      startTime: start,
      duration,
      phraseBars: this.config.phraseLengthBars,
      curve: this.config.crossfadeCurve,
      bpm: outgoing.track.bpm,
      stemStyle: stems,
    };
    this.setState('MIXING');
    this.emit('transitionStart', this.transitionEventData);

    if (typeof audioEngine.applyTransitionPreset === 'function' && duration > 0.5 && !stems) {
      try {
        if (this.config.transitionMode === 'SMOOTH') audioEngine.applyTransitionPreset('smoothFade', from, duration);
        else if (this.config.transitionMode === 'MASHUP') audioEngine.applyTransitionPreset('reverbTail', from, duration);
        else if (this.config.transitionMode === 'ECHO') audioEngine.applyTransitionPreset('echoOut', from, duration, { bpm: outgoing.track.bpm * this.rate(from) });
      } catch (e) {
        console.warn('[AutomixEngine] Failed to apply transition effect preset:', e);
      }
    }
  }

  private advanceMix() {
    if (!this.mix || !this.transitionEventData) return;
    const from = this.activeDeckId;
    const to = this.standbyDeckId;
    const outgoing = audioEngine.getDeck(from);
    // The user paused a deck in the middle of a mix
    if (!audioEngine.getDeck(to).isPlaying || (!outgoing.isPlaying && !outgoing.ended)) {
      this.abortTransition();
      return;
    }

    const elapsed = this.getAudioContext().currentTime - this.mix.start;
    const progress = outgoing.ended ? 1 : Math.max(0, Math.min(1, elapsed / this.mix.duration));
    if (this.mix.stems) {
      // The parts do the blending, so the crossfader waits in the middle
      const position = progress < 0.2 ? this.side(from) * (1 - progress / 0.2)
        : progress > 0.8 ? this.side(to) * ((progress - 0.8) / 0.2) : 0;
      this.setCrossfader(position);
      const levels = stemLevels(this.mix.stems, progress);
      audioEngine.setStemMix(from, levels.out);
      audioEngine.setStemMix(to, levels.in);
    } else {
      this.setCrossfader(this.side(from) + (this.side(to) - this.side(from)) * progress);
    }
    this.emit('transitionProgress', progress, this.transitionEventData);

    if (!this.mix.stems && !this.mix.bassSwapped && progress >= 0.5 && this.config.autoEqBassSwap && this.config.transitionMode !== 'CUT') {
      audioEngine.setEq(from, 0, 0, -26);
      audioEngine.setEq(to, 0, 0, 0);
      this.mix.bassSwapped = true;
    }
    if (progress >= 1) this.finishMix();
  }

  private finishMix() {
    const from = this.activeDeckId;
    const to = this.standbyDeckId;
    const event = this.transitionEventData;

    audioEngine.stop(from);
    this.resetDecks();
    this.activeDeckId = to;
    this.standbyDeckId = from;
    this.mix = null;
    this.transitionEventData = null;
    audioEngine.crossfaderCurve = 'logarithmic';
    this.standbyReady = false;
    this.holdAutoMix = false;
    this.setCrossfader(this.side(to));
    if (Math.abs(this.rate(to) - 1) > 0.001) {
      this.glide = { deckId: to, from: this.rate(to), start: this.getAudioContext().currentTime };
    }
    this.setState('PLAYING');
    if (event) this.emit('transitionEnd', event);
    this.fillStandby();
  }

  private resetDecks() {
    for (const id of ['A', 'B'] as DeckId[]) {
      audioEngine.setEq(id, 0, 0, 0);
      audioEngine.resetEffects(id);
      audioEngine.setStemMix(id, null);
    }
  }

  private cancelMix() {
    if (!this.mix) return;
    const event = this.transitionEventData;
    audioEngine.stop(this.standbyDeckId);
    this.resetDecks();
    this.mix = null;
    this.transitionEventData = null;
    audioEngine.crossfaderCurve = 'logarithmic';
    this.setCrossfader(this.side(this.activeDeckId));
    if (event) this.emit('transitionEnd', event);
  }

  /** Cancels the mix in progress and stays on the current song */
  public abortTransition() {
    if (!this.mix) return;
    this.cancelMix();
    this.holdAutoMix = true;
    this.setState('PLAYING');
  }

  // ==========================================================================
  // EVENT SUBSCRIPTIONS (TYPED EMITTER)
  // ==========================================================================

  /**
   * Subscribes to automix events
   */
  public on<K extends keyof AutomixEventListenerMap>(
    event: K,
    listener: AutomixEventListenerMap[K]
  ): () => void {
    this.listeners[event].add(listener);
    return () => {
      this.off(event, listener);
    };
  }

  /**
   * Unsubscribes from an automix event
   */
  public off<K extends keyof AutomixEventListenerMap>(
    event: K,
    listener: AutomixEventListenerMap[K]
  ) {
    this.listeners[event].delete(listener);
  }

  /**
   * Emits an internal automix event
   */
  private emit<K extends keyof AutomixEventListenerMap>(
    event: K,
    ...args: Parameters<AutomixEventListenerMap[K]>
  ) {
    this.listeners[event].forEach((fn) => {
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (fn as any)(...args);
      } catch (err) {
        console.error(`[AutomixEngine] Error in ${event} listener:`, err);
      }
    });
  }
}
