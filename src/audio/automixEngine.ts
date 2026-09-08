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

import { Track } from '../types';
import { audioEngine } from './audioEngine';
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
  /** Swap bass / low-end frequencies at the 50% transition progress point to prevent phase cancellation */
  autoEqBassSwap: boolean;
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
  mashupWarning: (event: { outgoingTrack: Track; incomingTrack: Track; safety: MashupSafetyCheck }) => void;
}

// ============================================================================
// DEFAULT CONFIGURATION
// ============================================================================

export const DEFAULT_AUTOMIX_CONFIG: AutomixConfig = {
  transitionMode: 'SMOOTH',
  phraseLengthBars: 32,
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
  unloadBuffersAfterPlay: true,
  preCueLeadTimeSeconds: 8,
};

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
  private activeDeckId: DeckId = 'A';
  private standbyDeckId: DeckId = 'B';
  
  // Web Audio Context reference
  private audioCtx: AudioContext | null = null;

  // Active transition monitoring
  private activeTransition: TransitionPoint | null = null;
  private transitionEventData: TransitionEvent | null = null;
  private transitionProgressTimer: number | null = null;
  private monitorIntervalId: number | null = null;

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
    this.config = { ...this.config, ...newConfig };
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
    this.emit('queueUpdate', this.getQueue());

    // If automix is actively running and standby deck is empty, auto-load next track
    if (this.state !== 'IDLE' && this.playlistQueue.length > 0) {
      const standbyDeck = this.standbyDeckId === 'A' ? audioEngine?.deckA : audioEngine?.deckB;
      if (!standbyDeck?.track) {
        this.autoLoadNextTrack();
      }
    }
  }

  /**
   * Enqueues one or multiple tracks to the end of the automix playlist
   */
  public enqueue(tracks: Track | Track[]) {
    const toAdd = Array.isArray(tracks) ? tracks : [tracks];
    this.playlistQueue.push(...toAdd);
    this.emit('queueUpdate', this.getQueue());

    // If automix is actively running and standby deck is empty, auto-load next track
    if (this.state !== 'IDLE' && this.playlistQueue.length > 0) {
      const standbyDeck = this.standbyDeckId === 'A' ? audioEngine?.deckA : audioEngine?.deckB;
      if (!standbyDeck?.track) {
        this.autoLoadNextTrack();
      }
    }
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
      this.emit('queueUpdate', this.getQueue());
      return true;
    }
    return false;
  }

  /**
   * Clears the entire queue
   */
  public clearQueue() {
    this.playlistQueue = [];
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

  /**
   * Auto-loads the next suitable track from the playlist queue into the standby deck.
   * If harmonic mixing is enabled, searches for Camelot key compatibility.
   */
  public autoLoadNextTrack(): boolean {
    if (this.playlistQueue.length === 0) {
      this.emit('error', {
        code: 'EMPTY_PLAYLIST',
        message: 'Playlist queue is empty. Cannot auto-load next track.',
      });
      return false;
    }

    const standbyDeckId = this.standbyDeckId;
    const activeDeck = this.activeDeckId === 'A' ? audioEngine?.deckA : audioEngine?.deckB;
    const currentTrack = activeDeck?.track || null;

    let selectedIndex = 0;

    // Multi-criteria selection: Genre compatibility, Harmonic Camelot key, and Energy flow
    if (currentTrack && this.playlistQueue.length > 1) {
      const bestIdx = this.findBestNextTrackIndex(currentTrack);
      if (bestIdx !== -1) {
        selectedIndex = bestIdx;
      }
    } else if (this.config.harmonicMixing && currentTrack && currentTrack.camelotKey) {
      const compatibleIdx = this.findHarmonicMatchIndex(currentTrack.camelotKey);
      if (compatibleIdx !== -1) {
        selectedIndex = compatibleIdx;
      }
    }

    // Dequeue track
    const [nextTrack] = this.playlistQueue.splice(selectedIndex, 1);
    this.emit('queueUpdate', this.getQueue());

    this.setState('LOADING');

    try {
      // Check audioBuffer presence in browser environment
      if (!nextTrack.audioBuffer && typeof window !== 'undefined') {
        throw new Error(`Track "${nextTrack.title}" has no decoded audio buffer.`);
      }

      // Check BPM mismatch against active deck
      if (currentTrack && this.config.syncTempo) {
        const sync = this.calculateBpmSync(currentTrack.bpm, nextTrack.bpm);
        if (!sync.isCompatible) {
          this.emit('error', {
            code: 'BPM_MISMATCH_EXCEEDED',
            message: `BPM mismatch between "${currentTrack.title}" (${currentTrack.bpm} BPM) and "${nextTrack.title}" (${nextTrack.bpm} BPM) exceeds ${this.config.maxBpmMismatch * 100}%.`,
            details: {
              outgoingBpm: currentTrack.bpm,
              incomingBpm: nextTrack.bpm,
              mismatch: sync.mismatchPercentage,
            },
          });
        }
      }

      // Check Genre Compatibility & Mashup Safety
      if (currentTrack && currentTrack.genre && nextTrack.genre) {
        const bpmRatio = currentTrack.bpm > 0 ? Math.abs(currentTrack.bpm - nextTrack.bpm) / currentTrack.bpm : 0;
        const safety = checkMashupSafety(currentTrack.genre, nextTrack.genre, bpmRatio, {
          energy1: currentTrack.energy,
          energy2: nextTrack.energy,
        });

        if (safety.needsConfirmation) {
          this.emit('mashupWarning', {
            outgoingTrack: currentTrack,
            incomingTrack: nextTrack,
            safety,
          });
        }
      }

      // Load into audio engine deck if available
      if (audioEngine && typeof audioEngine.loadTrack === 'function') {
        audioEngine.loadTrack(standbyDeckId, nextTrack);
      }
      this.emit('trackLoad', standbyDeckId, nextTrack);

      this.setState(activeDeck?.isPlaying ? 'PLAYING' : 'CUEING');
      return true;
    } catch (err) {
      this.emit('error', {
        code: 'LOAD_FAILURE',
        message: `Failed to load track "${nextTrack.title}" into Deck ${standbyDeckId}.`,
        details: { error: String(err) },
      });
      this.setState('IDLE');
      return false;
    }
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
  // PLAYBACK MONITORING & TRANSITION TRIGGER
  // ==========================================================================

  /**
   * Starts the automix background monitoring loop.
   * Periodically checks active deck playback position to trigger pre-cueing and transitions.
   */
  public start() {
    this.getAudioContext();

    if (this.monitorIntervalId) {
      clearInterval(this.monitorIntervalId);
      this.monitorIntervalId = null;
    }

    const activeDeck = this.activeDeckId === 'A' ? audioEngine?.deckA : audioEngine?.deckB;
    const standbyDeck = this.standbyDeckId === 'A' ? audioEngine?.deckA : audioEngine?.deckB;

    // Auto-load into active deck if empty
    if (!activeDeck?.track && this.playlistQueue.length > 0) {
      this.autoLoadNextTrack();
    }
    // Auto-load into standby deck if empty
    if (!standbyDeck?.track && this.playlistQueue.length > 0) {
      this.autoLoadNextTrack();
    }

    const updatedActiveDeck = this.activeDeckId === 'A' ? audioEngine?.deckA : audioEngine?.deckB;
    if (updatedActiveDeck && !updatedActiveDeck.isPlaying && updatedActiveDeck.track) {
      if (audioEngine && typeof audioEngine.play === 'function') {
        audioEngine.play(this.activeDeckId);
      }
      this.setState('PLAYING');
    } else if (this.state === 'IDLE') {
      this.setState(updatedActiveDeck?.track ? 'PLAYING' : 'LOADING');
    }

    // Run high-frequency monitor (every 100ms)
    const setIntervalFn = typeof window !== 'undefined' ? window.setInterval : setInterval;
    this.monitorIntervalId = setIntervalFn(() => {
      this.tick();
    }, 100) as unknown as number;
  }

  /**
   * Stops the automix engine and halts active monitoring
   */
  public stop() {
    if (this.monitorIntervalId) {
      clearInterval(this.monitorIntervalId);
      this.monitorIntervalId = null;
    }
    if (this.transitionProgressTimer) {
      cancelAnimationFrame(this.transitionProgressTimer);
      this.transitionProgressTimer = null;
    }
    this.activeTransition = null;
    this.setState('IDLE');
  }

  /**
   * Internal tick: monitors playback position for transition triggers
   */
  private tick() {
    if (this.state === 'MIXING' || this.state === 'LOADING') return;

    const activeDeck = this.activeDeckId === 'A' ? audioEngine.deckA : audioEngine.deckB;
    const standbyDeck = this.standbyDeckId === 'A' ? audioEngine.deckA : audioEngine.deckB;

    if (!activeDeck.track || !activeDeck.isPlaying) {
      // If standby deck has track and queue is ready, start it
      if (standbyDeck.track && !standbyDeck.isPlaying && this.state === 'CUEING') {
        this.swapDecks();
        audioEngine.play(this.activeDeckId);
        this.setState('PLAYING');
      }
      return;
    }

    const currentTrackTime = audioEngine.getCurrentTime(this.activeDeckId);
    const duration = activeDeck.track.duration;

    // 1. Check if standby deck needs to be loaded
    if (!standbyDeck.track && this.playlistQueue.length > 0) {
      this.autoLoadNextTrack();
      return;
    }

    // 2. Pre-cue incoming deck if approaching transition zone
    const phraseDuration = this.calculatePhraseDuration(activeDeck.track.bpm);
    const transitionTriggerTime = duration - phraseDuration;
    const preCueTriggerTime = transitionTriggerTime - this.config.preCueLeadTimeSeconds;

    if (currentTrackTime >= preCueTriggerTime && this.state === 'PLAYING' && standbyDeck.track) {
      this.prepareStandbyDeck();
    }

    // 3. Trigger transition when reaching the calculated downbeat boundary
    if (currentTrackTime >= transitionTriggerTime && standbyDeck.track) {
      this.triggerTransition();
    }
  }

  /**
   * Prepares and cues standby deck (tempo sync, beat alignment)
   */
  private prepareStandbyDeck() {
    const activeDeck = this.activeDeckId === 'A' ? audioEngine.deckA : audioEngine.deckB;
    const standbyDeck = this.standbyDeckId === 'A' ? audioEngine.deckA : audioEngine.deckB;

    if (!activeDeck.track || !standbyDeck.track) return;

    this.setState('CUEING');

    // Tempo Sync: Pitch-preserving playback rate
    if (this.config.syncTempo) {
      const sync = this.calculateBpmSync(activeDeck.track.bpm, standbyDeck.track.bpm);
      audioEngine.setPlaybackRate(this.standbyDeckId, sync.syncRate);
    } else {
      audioEngine.setPlaybackRate(this.standbyDeckId, 1.0);
    }

    // Reset EQ and filters on standby deck
    audioEngine.setEq(this.standbyDeckId, 0, 0, 0);
    audioEngine.setFilter(this.standbyDeckId, 0);
    audioEngine.setVolume(this.standbyDeckId, 1.0);
  }

  // ==========================================================================
  // TRANSITION EXECUTION (WEB AUDIO API PRECISE SCHEDULING)
  // ==========================================================================

  /**
   * Executes a seamless quantized crossfade transition from active deck to standby deck
   */
  public triggerTransition() {
    if (this.state === 'MIXING') return;

    const ctx = this.getAudioContext();
    const outgoingDeckId = this.activeDeckId;
    const incomingDeckId = this.standbyDeckId;

    const outgoingDeck = outgoingDeckId === 'A' ? audioEngine.deckA : audioEngine.deckB;
    const incomingDeck = incomingDeckId === 'A' ? audioEngine.deckA : audioEngine.deckB;

    if (!outgoingDeck.track || !incomingDeck.track) {
      this.emit('error', {
        code: 'DECK_NOT_READY',
        message: 'Cannot execute transition: one or both decks do not have an active track.',
      });
      return;
    }

    const currentTrackTime = audioEngine.getCurrentTime(outgoingDeckId);
    const transitionPoint = this.calculateTransitionPoint(
      currentTrackTime,
      outgoingDeck.track.duration,
      outgoingDeck.track.bpm
    );

    this.activeTransition = transitionPoint;
    this.setState('MIXING');

    // Start incoming deck synchronized to Web Audio API currentTime
    if (!incomingDeck.isPlaying) {
      audioEngine.play(incomingDeckId, 0);
    }

    const startTime = ctx.currentTime;
    const duration = this.config.transitionMode === 'CUT' ? 0.05 : transitionPoint.durationSeconds;
    const endTime = startTime + duration;

    const transEvent: TransitionEvent = {
      outgoingDeckId,
      incomingDeckId,
      outgoingTrack: outgoingDeck.track,
      incomingTrack: incomingDeck.track,
      transitionMode: this.config.transitionMode,
      startTime,
      duration,
      phraseBars: transitionPoint.bars,
      curve: this.config.crossfadeCurve,
      bpm: outgoingDeck.track.bpm,
    };
    this.transitionEventData = transEvent;

    this.emit('transitionStart', transEvent);

    // Apply automated transition effect preset based on transitionMode
    if (typeof audioEngine.applyTransitionPreset === 'function') {
      try {
        if (this.config.transitionMode === 'SMOOTH') {
          audioEngine.applyTransitionPreset('smoothFade', outgoingDeckId, duration);
        } else if (this.config.transitionMode === 'CUT') {
          audioEngine.applyTransitionPreset('dropIn', incomingDeckId, 0.2);
        } else if (this.config.transitionMode === 'MASHUP') {
          audioEngine.applyTransitionPreset('reverbTail', outgoingDeckId, duration);
        } else if (this.config.transitionMode === 'ECHO') {
          audioEngine.applyTransitionPreset('echoOut', outgoingDeckId, duration, { bpm: outgoingDeck.track.bpm });
        }
      } catch (e) {
        console.warn('[AutomixEngine] Failed to apply transition effect preset:', e);
      }
    }

    // Apply Web Audio API Automation Curve
    this.scheduleWebAudioCrossfade(outgoingDeckId, incomingDeckId, startTime, duration);

    // Animation progress loop for UI listeners
    const onFrame = () => {
      const now = ctx.currentTime;
      const rawProgress = (now - startTime) / duration;
      const progress = Math.max(0, Math.min(1, rawProgress));

      this.emit('transitionProgress', progress, transEvent);

      // Auto EQ Bass Swap at 50% midpoint
      if (this.config.autoEqBassSwap && this.config.transitionMode === 'SMOOTH') {
        if (progress < 0.5) {
          audioEngine.setEq(outgoingDeckId, 0, 0, 0);
          audioEngine.setEq(incomingDeckId, 0, 0, -20); // cut bass on incoming
        } else {
          audioEngine.setEq(outgoingDeckId, 0, 0, -26); // cut bass on outgoing
          audioEngine.setEq(incomingDeckId, 0, 0, 0);   // restore bass on incoming
        }
      }

      if (now < endTime && this.state === 'MIXING') {
        this.transitionProgressTimer = requestAnimationFrame(onFrame);
      } else {
        this.completeTransition();
      }
    };

    this.transitionProgressTimer = requestAnimationFrame(onFrame);
  }

  /**
   * Schedules GainNode curves directly onto Web Audio audio graph
   */
  private scheduleWebAudioCrossfade(
    outgoingDeckId: DeckId,
    incomingDeckId: DeckId,
    startTime: number,
    duration: number
  ) {
    const outgoingFader = outgoingDeckId === 'A' ? audioEngine.deckA.faderGain : audioEngine.deckB.faderGain;
    const incomingFader = incomingDeckId === 'A' ? audioEngine.deckA.faderGain : audioEngine.deckB.faderGain;

    try {
      outgoingFader.gain.cancelScheduledValues(0);
      incomingFader.gain.cancelScheduledValues(0);

      const initial = this.evaluateCrossfadeCurve(0, this.config.crossfadeCurve);
      outgoingFader.gain.setValueAtTime(initial.gainA, startTime);
      incomingFader.gain.setValueAtTime(initial.gainB, startTime);

      // Multi-point piecewise linear ramp provides precise curve shape
      // without locking the AudioParam with an un-cancellable curve event
      const samplePoints = 32;
      for (let i = 1; i <= samplePoints; i++) {
        const progress = i / samplePoints;
        const pointTime = startTime + progress * duration;
        const { gainA, gainB } = this.evaluateCrossfadeCurve(progress, this.config.crossfadeCurve);
        outgoingFader.gain.linearRampToValueAtTime(gainA, pointTime);
        incomingFader.gain.linearRampToValueAtTime(gainB, pointTime);
      }
    } catch {
      // Fallback linear ramp if curve fails
      try {
        outgoingFader.gain.cancelScheduledValues(0);
        incomingFader.gain.cancelScheduledValues(0);
        outgoingFader.gain.setValueAtTime(1.0, startTime);
        incomingFader.gain.setValueAtTime(0.0, startTime);
        outgoingFader.gain.linearRampToValueAtTime(0, startTime + duration);
        incomingFader.gain.linearRampToValueAtTime(1, startTime + duration);
      } catch {
        // Safe fallback
      }
    }
  }

  /**
   * Finalizes transition, stops outgoing deck, swaps roles, and frees buffer memory
   */
  private completeTransition() {
    const outgoingDeckId = this.activeDeckId;
    const outgoingDeck = outgoingDeckId === 'A' ? audioEngine.deckA : audioEngine.deckB;
    const finishedTrack = outgoingDeck.track;

    // Stop outgoing deck
    audioEngine.stop(outgoingDeckId);

    // Reset outgoing deck fader and effects safely
    const outgoingFader = outgoingDeckId === 'A' ? audioEngine.deckA.faderGain : audioEngine.deckB.faderGain;
    const ctx = this.getAudioContext();
    const now = ctx.currentTime;
    try {
      outgoingFader.gain.cancelScheduledValues(0);
      outgoingFader.gain.setValueAtTime(1.0, now);
    } catch {
      outgoingFader.gain.value = 1.0;
    }

    // Reset EQ and Effects on finished deck
    audioEngine.setEq(outgoingDeckId, 0, 0, 0);
    audioEngine.resetEffects(outgoingDeckId);

    // Swap deck roles: standby becomes active
    this.swapDecks();
    this.setState('PLAYING');

    if (this.transitionEventData) {
      this.emit('transitionEnd', this.transitionEventData);
    }

    this.activeTransition = null;
    this.transitionEventData = null;

    // Memory Efficiency: Unload decoded audio buffers after playback
    if (this.config.unloadBuffersAfterPlay && finishedTrack) {
      this.unloadTrackMemory(finishedTrack, outgoingDeckId);
    }

    // Auto-load next track into new standby deck
    if (this.playlistQueue.length > 0) {
      this.autoLoadNextTrack();
    }
  }

  /**
   * Unloads decoded audio buffer to prevent memory leaks during extended sets
   */
  private unloadTrackMemory(track: Track, deckId: DeckId) {
    const deck = deckId === 'A' ? audioEngine.deckA : audioEngine.deckB;
    if (deck.source) {
      try {
        deck.source.stop();
        deck.source.disconnect();
      } catch {
        // ignore
      }
      deck.source = null;
    }
    deck.track = null;

    // Remove buffer reference from track object if it was a dynamically loaded audio file
    if (track.source === 'local') {
      track.audioBuffer = undefined;
    }

    this.emit('trackUnload', track.id);
  }

  /**
   * Swaps Active and Standby Deck IDs
   */
  private swapDecks() {
    const prevActive = this.activeDeckId;
    this.activeDeckId = this.standbyDeckId;
    this.standbyDeckId = prevActive;
  }

  /**
   * Aborts an active transition and resets state
   */
  public abortTransition() {
    if (this.state !== 'MIXING') return;

    if (this.transitionProgressTimer) {
      cancelAnimationFrame(this.transitionProgressTimer);
      this.transitionProgressTimer = null;
    }

    // Stop incoming deck
    audioEngine.stop(this.standbyDeckId);

    // Reset faders safely
    const ctx = this.getAudioContext();
    const now = ctx.currentTime;
    const gainA = this.activeDeckId === 'A' ? 1.0 : 0.0;
    const gainB = this.activeDeckId === 'B' ? 1.0 : 0.0;
    try {
      audioEngine.deckA.faderGain.gain.cancelScheduledValues(0);
      audioEngine.deckB.faderGain.gain.cancelScheduledValues(0);
      audioEngine.deckA.faderGain.gain.setValueAtTime(gainA, now);
      audioEngine.deckB.faderGain.gain.setValueAtTime(gainB, now);
    } catch {
      audioEngine.deckA.faderGain.gain.value = gainA;
      audioEngine.deckB.faderGain.gain.value = gainB;
    }
    audioEngine.resetEffects('A');
    audioEngine.resetEffects('B');

    this.setState('PLAYING');
    this.activeTransition = null;

    this.emit('error', {
      code: 'TRANSITION_ABORTED',
      message: 'Automix transition was aborted by user or system.',
    });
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
