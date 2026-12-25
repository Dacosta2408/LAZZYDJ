export interface Track {
  id: string;
  title: string;
  artist: string;
  duration: number; // in seconds
  bpm: number;
  key: string; // e.g. "Am", "C", "F#m"
  camelotKey: string; // e.g. "8A", "8B", "11A"
  bpmLocked?: boolean; // BPM was corrected by hand, so analysis leaves it alone
  keyLocked?: boolean; // the same for the key
  genre: string;
  source: 'demo' | 'local' | 'cloud';
  filePath?: string;
  audioBuffer?: AudioBuffer;
  waveformData: number[]; // normalized 0-1 peaks
  accentColor?: string;
  dateAdded?: string;
  year?: number;
  album?: string;
  bitrate?: string;
  rating?: number; // 1 to 5 stars
  comment?: string;
  colorTag?: string; // Serato track color tag
  playCount?: number;
  energy?: number; // 0 to 1 scale (calm -> intense)
}

export interface DeckState {
  deckId: 'A' | 'B' | 'C' | 'D';
  track: Track | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  bpm: number;
  originalBpm: number;
  tempoPitch: number; // percentage (-50 to +50)
  key: string;
  camelotKey: string;
  originalKey: string;
  keyLock: boolean;
  syncActive: boolean;
  volume: number; // 0 to 1
  gain: number; // 0 to 2
  eqHigh: number; // -26 to +6 dB
  eqMid: number; // -26 to +6 dB
  eqLow: number; // -26 to +6 dB
  filter: number; // -100 (full lowpass) to 100 (full highpass), 0 is flat
  loopActive: boolean;
  loopLength: number; // in beats: 0.25, 0.5, 1, 2, 4, 8, 16, 32
  loopStart: number;
  loopEnd: number;
  hotCues: Array<{ id: number; time: number; label: string; color: string } | null>;
  cuePoint: number;
  crossfaderAssign?: 'A' | 'B' | 'THRU';
  stems: {
    drums: number; // 0 to 1
    bass: number; // 0 to 1
    vocals: number; // 0 to 1
    drumsMute: boolean;
    bassMute: boolean;
    vocalsMute: boolean;
    drumsSolo: boolean;
    bassSolo: boolean;
    vocalsSolo: boolean;
  };
  vuMeter: {
    left: number;
    right: number;
  };
}

export type TransitionStyle = 'stem_swap' | 'eq_morph' | 'filter_sweep' | 'smooth_blend';

export interface AutoMixConfig {
  enabled: boolean;
  mode: 'bpm' | 'key' | 'both';
  transitionStyle: TransitionStyle;
  transitionBeats: number; // 4, 8, 16, 32, 64 beats
  autoSyncTempo: boolean;
  autoSyncKey: boolean;
  activeTransition: boolean;
  transitionProgress: number; // 0 to 1
  statusText: string;
  targetDeck: 'A' | 'B' | 'C' | 'D';
}

// Re-export AutomixEngine types
export type {
  AutomixState,
  TransitionMode,
  CrossfadeCurve,
  AutomixConfig,
  TransitionPoint,
  TransitionEvent,
  AutomixError,
} from './audio/automixEngine';

export interface SmartCrateCriteria {
  bpmEnabled?: boolean;
  minBpm?: number;
  maxBpm?: number;
  genreEnabled?: boolean;
  genres?: string[];
  genreMatchText?: string;
  keyEnabled?: boolean;
  camelotKeys?: string[];
  minRatingEnabled?: boolean;
  minRating?: number;
}

export interface Playlist {
  id: string;
  name: string;
  tracks: Track[];
  isCustom?: boolean;
  parentId?: string; // the folder this sits in
  color?: string; // Serato crate color tag
  iconType?: 'all' | 'crate' | 'smart' | 'prepare' | 'history' | 'folder';
  description?: string;
  smartCriteria?: SmartCrateCriteria;
}

export interface AudioEngineStats {
  sampleRate: number;
  bufferSize: number;
  latencyMs: number;
  outputLatencyMs: number;
  state: AudioContextState;
  isElectronMode: boolean;
}

export type WorkspaceMode = 'two-deck' | 'four-deck' | 'automix';

// Web MIDI mapping and controller types
export type MidiAction =
  | 'deckA.playPause' | 'deckA.cue' | 'deckA.sync' | 'deckA.pitch' | 'deckA.jog'
  | 'deckB.playPause' | 'deckB.cue' | 'deckB.sync' | 'deckB.pitch' | 'deckB.jog'
  | 'deckC.playPause' | 'deckC.cue' | 'deckC.sync' | 'deckC.pitch' | 'deckC.jog'
  | 'deckD.playPause' | 'deckD.cue' | 'deckD.sync' | 'deckD.pitch' | 'deckD.jog'
  | 'mixer.channelA.volume' | 'mixer.channelB.volume'
  | 'mixer.channelC.volume' | 'mixer.channelD.volume'
  | 'mixer.crossfader'
  | 'automix.start' | 'automix.pauseResume' | 'automix.stop' | 'automix.skip'
  | `deck${'A' | 'B' | 'C' | 'D'}.${'hotcue1' | 'hotcue2' | 'hotcue3' | 'hotcue4' | 'loop' | 'loopHalf' | 'loopDouble'}`
  | `deck${'A' | 'B' | 'C' | 'D'}.${'stemVocals' | 'stemDrums' | 'stemBass' | 'stemMelody' | 'acapella' | 'instrumental' | 'vocalEcho' | 'stemsAll'}`
  | `fx.${string}`;

export interface MidiMapping {
  action: MidiAction;
  channel: number; // 1-16 (or 0 for any)
  messageType: 'noteon' | 'controlchange';
  controlNumber: number; // Note # or CC #
}

export interface MidiDeviceInfo {
  id: string;
  name: string;
  manufacturer?: string;
  state: string;
  connection: string;
}
