/**
 * LAZZYDJ Harmonic Mixing & Camelot Wheel Engine
 * 
 * Comprehensive music theory module providing:
 * 1. Complete 24-key Camelot Wheel encoding (12 Minor 1A-12A / A1-A12, 12 Major 1B-12B / B1-B12)
 * 2. Bi-directional key conversions (keyToCamelot, camelotToKey) with enharmonic tolerance
 * 3. Exact DJ compatibility scoring (100, 80, 70, 60, 20)
 * 4. Harmonic next-key suggestions for available tracks
 * 5. Shortest-path key modulation route planning across the Camelot cylinder
 * 6. Playlist harmonic sorting and transition analysis for live DJ sets
 */

import type { Track } from '../types';

// ============================================================================
// Types & Interfaces
// ============================================================================

export type CamelotMode = 'A' | 'B'; // 'A' = Minor, 'B' = Major

export interface CamelotKeyInfo {
  /** Canonical Camelot notation, e.g. "8A", "8B" */
  camelot: string;
  /** Alternate Camelot notation, e.g. "A8", "B8" */
  altCamelot: string;
  /** Clock hour number (1 - 12) */
  hour: number;
  /** Mode: 'A' for minor, 'B' for major */
  mode: CamelotMode;
  /** Standard DJ short musical key, e.g. "Am", "C", "F#m" */
  musicalKey: string;
  /** Full musical scale name, e.g. "A minor", "C major" */
  scaleName: string;
  /** Enharmonic equivalent key name if applicable, e.g. "Abm" for "G#m" */
  enharmonics: string[];
  /** Serato/Traktor/Mixed In Key standard color hex */
  color: string;
  /** Adjacent harmonic connections */
  adjacent: {
    /** -1 hour (counter-clockwise on wheel, energy drop) */
    minusOne: string;
    /** +1 hour (clockwise on wheel, energy lift) */
    plusOne: string;
    /** Relative major/minor (same hour, mode swap) */
    relative: string;
    /** -2 hours (moderate energy drop) */
    minusTwo: string;
    /** +2 hours (energy boost) */
    plusTwo: string;
  };
}

export interface KeySuggestion {
  camelot: string;
  musicalKey: string;
  score: number;
  relationship: 'SAME_KEY' | 'ADJACENT_HOUR' | 'RELATIVE_MODE' | 'TWO_HOURS' | 'DIAGONAL' | 'INCOMPATIBLE';
  description: string;
}

export interface HarmonicTransitionStep {
  fromCamelot: string;
  toCamelot: string;
  fromKey: string;
  toKey: string;
  score: number;
  transitionDescription: string;
}

export interface PlaylistTransitionAnalysis {
  fromTrack: Track;
  toTrack: Track;
  fromCamelot: string;
  toCamelot: string;
  score: number;
  isHarmonicallyCompatible: boolean;
  bpmDifference: number;
  transitionType: string;
}

export interface HarmonicSortOptions {
  /** Starting track ID or starting Camelot key (e.g. "8A" or "Am") */
  startingPoint?: string;
  /** Weight given to BPM proximity vs Camelot compatibility (0.0 to 1.0, default 0.3) */
  bpmWeight?: number;
  /** Prefer energy ascent (clockwise on wheel) over descent */
  preferEnergyAscent?: boolean;
}

// ============================================================================
// 1. Camelot Wheel Data Structure & Encoding
// ============================================================================

/**
 * Complete 24-key Camelot Wheel Dictionary
 * Clockwise order adds one sharp / removes one flat along the Circle of Fifths.
 * 8B = C Major (0 sharps/flats), 8A = A Minor (0 sharps/flats).
 */
export const CAMELOT_WHEEL: Record<string, CamelotKeyInfo> = {
  // Minor Keys (A Row: 1A - 12A)
  '1A': {
    camelot: '1A',
    altCamelot: 'A1',
    hour: 1,
    mode: 'A',
    musicalKey: 'G#m',
    scaleName: 'G# minor',
    enharmonics: ['Abm', 'Ab minor', 'G# minor', 'G#min', 'Abmin'],
    color: '#00D4FF',
    adjacent: { minusOne: '12A', plusOne: '2A', relative: '1B', minusTwo: '11A', plusTwo: '3A' },
  },
  '2A': {
    camelot: '2A',
    altCamelot: 'A2',
    hour: 2,
    mode: 'A',
    musicalKey: 'D#m',
    scaleName: 'D# minor',
    enharmonics: ['Ebm', 'Eb minor', 'D# minor', 'D#min', 'Ebmin'],
    color: '#00FFC2',
    adjacent: { minusOne: '1A', plusOne: '3A', relative: '2B', minusTwo: '12A', plusTwo: '4A' },
  },
  '3A': {
    camelot: '3A',
    altCamelot: 'A3',
    hour: 3,
    mode: 'A',
    musicalKey: 'A#m',
    scaleName: 'A# minor',
    enharmonics: ['Bbm', 'Bb minor', 'A# minor', 'A#min', 'Bbmin'],
    color: '#00FF55',
    adjacent: { minusOne: '2A', plusOne: '4A', relative: '3B', minusTwo: '1A', plusTwo: '5A' },
  },
  '4A': {
    camelot: '4A',
    altCamelot: 'A4',
    hour: 4,
    mode: 'A',
    musicalKey: 'Fm',
    scaleName: 'F minor',
    enharmonics: ['F minor', 'Fmin'],
    color: '#88FF00',
    adjacent: { minusOne: '3A', plusOne: '5A', relative: '4B', minusTwo: '2A', plusTwo: '6A' },
  },
  '5A': {
    camelot: '5A',
    altCamelot: 'A5',
    hour: 5,
    mode: 'A',
    musicalKey: 'Cm',
    scaleName: 'C minor',
    enharmonics: ['C minor', 'Cmin'],
    color: '#D4FF00',
    adjacent: { minusOne: '4A', plusOne: '6A', relative: '5B', minusTwo: '3A', plusTwo: '7A' },
  },
  '6A': {
    camelot: '6A',
    altCamelot: 'A6',
    hour: 6,
    mode: 'A',
    musicalKey: 'Gm',
    scaleName: 'G minor',
    enharmonics: ['G minor', 'Gmin'],
    color: '#FFEA00',
    adjacent: { minusOne: '5A', plusOne: '7A', relative: '6B', minusTwo: '4A', plusTwo: '8A' },
  },
  '7A': {
    camelot: '7A',
    altCamelot: 'A7',
    hour: 7,
    mode: 'A',
    musicalKey: 'Dm',
    scaleName: 'D minor',
    enharmonics: ['D minor', 'Dmin'],
    color: '#FFAA00',
    adjacent: { minusOne: '6A', plusOne: '8A', relative: '7B', minusTwo: '5A', plusTwo: '9A' },
  },
  '8A': {
    camelot: '8A',
    altCamelot: 'A8',
    hour: 8,
    mode: 'A',
    musicalKey: 'Am',
    scaleName: 'A minor',
    enharmonics: ['A minor', 'Amin'],
    color: '#FF6600',
    adjacent: { minusOne: '7A', plusOne: '9A', relative: '8B', minusTwo: '6A', plusTwo: '10A' },
  },
  '9A': {
    camelot: '9A',
    altCamelot: 'A9',
    hour: 9,
    mode: 'A',
    musicalKey: 'Em',
    scaleName: 'E minor',
    enharmonics: ['E minor', 'Emin'],
    color: '#FF0033',
    adjacent: { minusOne: '8A', plusOne: '10A', relative: '9B', minusTwo: '7A', plusTwo: '11A' },
  },
  '10A': {
    camelot: '10A',
    altCamelot: 'A10',
    hour: 10,
    mode: 'A',
    musicalKey: 'Bm',
    scaleName: 'B minor',
    enharmonics: ['B minor', 'Bmin'],
    color: '#FF0099',
    adjacent: { minusOne: '9A', plusOne: '11A', relative: '10B', minusTwo: '8A', plusTwo: '12A' },
  },
  '11A': {
    camelot: '11A',
    altCamelot: 'A11',
    hour: 11,
    mode: 'A',
    musicalKey: 'F#m',
    scaleName: 'F# minor',
    enharmonics: ['Gbm', 'Gb minor', 'F# minor', 'F#min', 'Gbmin'],
    color: '#CC00FF',
    adjacent: { minusOne: '10A', plusOne: '12A', relative: '11B', minusTwo: '9A', plusTwo: '1A' },
  },
  '12A': {
    camelot: '12A',
    altCamelot: 'A12',
    hour: 12,
    mode: 'A',
    musicalKey: 'C#m',
    scaleName: 'C# minor',
    enharmonics: ['Dbm', 'Db minor', 'C# minor', 'C#min', 'Dbmin'],
    color: '#6600FF',
    adjacent: { minusOne: '11A', plusOne: '1A', relative: '12B', minusTwo: '10A', plusTwo: '2A' },
  },

  // Major Keys (B Row: 1B - 12B)
  '1B': {
    camelot: '1B',
    altCamelot: 'B1',
    hour: 1,
    mode: 'B',
    musicalKey: 'B',
    scaleName: 'B major',
    enharmonics: ['B major', 'Bmaj', 'Cb', 'Cb major', 'Cbmaj'],
    color: '#00D4FF',
    adjacent: { minusOne: '12B', plusOne: '2B', relative: '1A', minusTwo: '11B', plusTwo: '3B' },
  },
  '2B': {
    camelot: '2B',
    altCamelot: 'B2',
    hour: 2,
    mode: 'B',
    musicalKey: 'F#',
    scaleName: 'F# major',
    enharmonics: ['F# major', 'F#maj', 'Gb', 'Gb major', 'Gbmaj'],
    color: '#00FFC2',
    adjacent: { minusOne: '1B', plusOne: '3B', relative: '2A', minusTwo: '12B', plusTwo: '4B' },
  },
  '3B': {
    camelot: '3B',
    altCamelot: 'B3',
    hour: 3,
    mode: 'B',
    musicalKey: 'C#',
    scaleName: 'C# major',
    enharmonics: ['C# major', 'C#maj', 'Db', 'Db major', 'Dbmaj'],
    color: '#00FF55',
    adjacent: { minusOne: '2B', plusOne: '4B', relative: '3A', minusTwo: '1B', plusTwo: '5B' },
  },
  '4B': {
    camelot: '4B',
    altCamelot: 'B4',
    hour: 4,
    mode: 'B',
    musicalKey: 'Ab',
    scaleName: 'Ab major',
    enharmonics: ['Ab major', 'Abmaj', 'G#', 'G# major', 'G#maj'],
    color: '#88FF00',
    adjacent: { minusOne: '3B', plusOne: '5B', relative: '4A', minusTwo: '2B', plusTwo: '6B' },
  },
  '5B': {
    camelot: '5B',
    altCamelot: 'B5',
    hour: 5,
    mode: 'B',
    musicalKey: 'Eb',
    scaleName: 'Eb major',
    enharmonics: ['Eb major', 'Ebmaj', 'D#', 'D# major', 'D#maj'],
    color: '#D4FF00',
    adjacent: { minusOne: '4B', plusOne: '6B', relative: '5A', minusTwo: '3B', plusTwo: '7B' },
  },
  '6B': {
    camelot: '6B',
    altCamelot: 'B6',
    hour: 6,
    mode: 'B',
    musicalKey: 'Bb',
    scaleName: 'Bb major',
    enharmonics: ['Bb major', 'Bbmaj', 'A#', 'A# major', 'A#maj'],
    color: '#FFEA00',
    adjacent: { minusOne: '5B', plusOne: '7B', relative: '6A', minusTwo: '4B', plusTwo: '8B' },
  },
  '7B': {
    camelot: '7B',
    altCamelot: 'B7',
    hour: 7,
    mode: 'B',
    musicalKey: 'F',
    scaleName: 'F major',
    enharmonics: ['F major', 'Fmaj'],
    color: '#FFAA00',
    adjacent: { minusOne: '6B', plusOne: '8B', relative: '7A', minusTwo: '5B', plusTwo: '9B' },
  },
  '8B': {
    camelot: '8B',
    altCamelot: 'B8',
    hour: 8,
    mode: 'B',
    musicalKey: 'C',
    scaleName: 'C major',
    enharmonics: ['C major', 'Cmaj'],
    color: '#FF6600',
    adjacent: { minusOne: '7B', plusOne: '9B', relative: '8A', minusTwo: '6B', plusTwo: '10B' },
  },
  '9B': {
    camelot: '9B',
    altCamelot: 'B9',
    hour: 9,
    mode: 'B',
    musicalKey: 'G',
    scaleName: 'G major',
    enharmonics: ['G major', 'Gmaj'],
    color: '#FF0033',
    adjacent: { minusOne: '8B', plusOne: '10B', relative: '9A', minusTwo: '7B', plusTwo: '11B' },
  },
  '10B': {
    camelot: '10B',
    altCamelot: 'B10',
    hour: 10,
    mode: 'B',
    musicalKey: 'D',
    scaleName: 'D major',
    enharmonics: ['D major', 'Dmaj'],
    color: '#FF0099',
    adjacent: { minusOne: '9B', plusOne: '11B', relative: '10A', minusTwo: '8B', plusTwo: '12B' },
  },
  '11B': {
    camelot: '11B',
    altCamelot: 'B11',
    hour: 11,
    mode: 'B',
    musicalKey: 'A',
    scaleName: 'A major',
    enharmonics: ['A major', 'Amaj'],
    color: '#CC00FF',
    adjacent: { minusOne: '10B', plusOne: '12B', relative: '11A', minusTwo: '9B', plusTwo: '1B' },
  },
  '12B': {
    camelot: '12B',
    altCamelot: 'B12',
    hour: 12,
    mode: 'B',
    musicalKey: 'E',
    scaleName: 'E major',
    enharmonics: ['E major', 'Emaj'],
    color: '#6600FF',
    adjacent: { minusOne: '11B', plusOne: '1B', relative: '12A', minusTwo: '10B', plusTwo: '2B' },
  },
};

/**
 * Precomputed lookup mapping for all possible key spellings, enharmonics,
 * and Camelot formats to their canonical Camelot representation ("1A" - "12B").
 */
const NORMALIZED_LOOKUP: Map<string, string> = new Map();

// Populate lookup dictionary
(() => {
  for (const [canonical, info] of Object.entries(CAMELOT_WHEEL)) {
    // 1. Canonical and alternate Camelot codes
    NORMALIZED_LOOKUP.set(canonical.toLowerCase(), canonical);
    NORMALIZED_LOOKUP.set(info.altCamelot.toLowerCase(), canonical);

    // 2. Primary musical key
    NORMALIZED_LOOKUP.set(info.musicalKey.toLowerCase(), canonical);
    NORMALIZED_LOOKUP.set(info.scaleName.toLowerCase(), canonical);

    // 3. Enharmonics and alternate syntax
    for (const enh of info.enharmonics) {
      NORMALIZED_LOOKUP.set(enh.toLowerCase(), canonical);
    }
  }

  // Common additional variations
  const extras: Record<string, string> = {
    // Minors
    'a minor': '8A', 'amin': '8A', 'am': '8A', 'a-': '8A',
    'e minor': '9A', 'emin': '9A', 'em': '9A', 'e-': '9A',
    'b minor': '10A', 'bmin': '10A', 'bm': '10A', 'b-': '10A',
    'f# minor': '11A', 'f#min': '11A', 'f#m': '11A', 'gb minor': '11A', 'gbmin': '11A', 'gbm': '11A',
    'c# minor': '12A', 'c#min': '12A', 'c#m': '12A', 'db minor': '12A', 'dbmin': '12A', 'dbm': '12A',
    'g# minor': '1A', 'g#min': '1A', 'g#m': '1A', 'ab minor': '1A', 'abmin': '1A', 'abm': '1A',
    'd# minor': '2A', 'd#min': '2A', 'd#m': '2A', 'eb minor': '2A', 'ebmin': '2A', 'ebm': '2A',
    'a# minor': '3A', 'a#min': '3A', 'a#m': '3A', 'bb minor': '3A', 'bbmin': '3A', 'bbm': '3A',
    'f minor': '4A', 'fmin': '4A', 'fm': '4A', 'f-': '4A',
    'c minor': '5A', 'cmin': '5A', 'cm': '5A', 'c-': '5A',
    'g minor': '6A', 'gmin': '6A', 'gm': '6A', 'g-': '6A',
    'd minor': '7A', 'dmin': '7A', 'dm': '7A', 'd-': '7A',

    // Majors
    'c major': '8B', 'cmaj': '8B', 'c': '8B', 'c+': '8B',
    'g major': '9B', 'gmaj': '9B', 'g': '9B', 'g+': '9B',
    'd major': '10B', 'dmaj': '10B', 'd': '10B', 'd+': '10B',
    'a major': '11B', 'amaj': '11B', 'a': '11B', 'a+': '11B',
    'e major': '12B', 'emaj': '12B', 'e': '12B', 'e+': '12B',
    'b major': '1B', 'bmaj': '1B', 'b': '1B', 'cb': '1B',
    'f# major': '2B', 'f#maj': '2B', 'f#': '2B', 'gb': '2B', 'gb major': '2B', 'gbmaj': '2B',
    'c# major': '3B', 'c#maj': '3B', 'c#': '3B', 'db': '3B', 'db major': '3B', 'dbmaj': '3B',
    'g# major': '4B', 'g#maj': '4B', 'ab': '4B', 'ab major': '4B', 'abmaj': '4B',
    'd# major': '5B', 'd#maj': '5B', 'eb': '5B', 'eb major': '5B', 'ebmaj': '5B',
    'a# major': '6B', 'a#maj': '6B', 'bb': '6B', 'bb major': '6B', 'bbmaj': '6B',
    'f major': '7B', 'fmaj': '7B', 'f': '7B', 'f+': '7B',
  };

  for (const [key, val] of Object.entries(extras)) {
    NORMALIZED_LOOKUP.set(key.toLowerCase().trim(), val);
  }
})();

/**
 * Parses and normalizes a Camelot notation string.
 * Supports standard "8A", "12B", as well as alternate "A8", "B12".
 * 
 * @param input Raw Camelot string
 * @returns { hour: number, mode: 'A' | 'B', canonical: string }
 * @throws Error if input is not a valid Camelot code
 */
export function parseCamelot(input: string): { hour: number; mode: CamelotMode; canonical: string } {
  if (!input || typeof input !== 'string') {
    throw new Error(`Invalid Camelot input: "${input}". Expected string.`);
  }

  const clean = input.trim().toUpperCase();

  // Pattern 1: Number followed by Letter, e.g. "8A", "12B"
  const matchNumFirst = clean.match(/^(\d{1,2})([AB])$/);
  if (matchNumFirst) {
    const hour = parseInt(matchNumFirst[1], 10);
    const mode = matchNumFirst[2] as CamelotMode;
    if (hour >= 1 && hour <= 12) {
      return { hour, mode, canonical: `${hour}${mode}` };
    }
  }

  // Pattern 2: Letter followed by Number, e.g. "A8", "B12"
  const matchLetterFirst = clean.match(/^([AB])(\d{1,2})$/);
  if (matchLetterFirst) {
    const mode = matchLetterFirst[1] as CamelotMode;
    const hour = parseInt(matchLetterFirst[2], 10);
    if (hour >= 1 && hour <= 12) {
      return { hour, mode, canonical: `${hour}${mode}` };
    }
  }

  // Fallback check against full lookup
  const found = NORMALIZED_LOOKUP.get(clean.toLowerCase());
  if (found) {
    const info = CAMELOT_WHEEL[found];
    return { hour: info.hour, mode: info.mode, canonical: info.camelot };
  }

  throw new Error(`Invalid Camelot code: "${input}". Expected format like "8A", "8B", "A8", or "B8".`);
}

/**
 * Converts any standard musical key string to its canonical Camelot notation.
 * Handles major/minor suffixes, flats/sharps, enharmonics, and existing Camelot codes.
 * 
 * Examples:
 * - keyToCamelot("Am") -> "8A"
 * - keyToCamelot("A minor") -> "8A"
 * - keyToCamelot("C") -> "8B"
 * - keyToCamelot("C major") -> "8B"
 * - keyToCamelot("Abm") -> "1A"
 * - keyToCamelot("Eb") -> "5B"
 * - keyToCamelot("A8") -> "8A"
 * 
 * @param key Musical key name or Camelot code
 * @returns Canonical Camelot notation, e.g. "8A", "11B"
 */
export function keyToCamelot(key: string): string {
  if (!key || typeof key !== 'string') {
    return '8A'; // Safe fallback to Am
  }

  const clean = key.trim();

  // Try direct parse if already Camelot
  try {
    const parsed = parseCamelot(clean);
    return parsed.canonical;
  } catch {
    // Continue to standard lookup
  }

  const lower = clean.toLowerCase().replace(/\s+/g, ' ');

  // Direct lookup
  const hit = NORMALIZED_LOOKUP.get(lower);
  if (hit) return hit;

  // Try stripping hyphens or extra punctuation
  const simplified = lower.replace(/[-_]/g, ' ').trim();
  const hit2 = NORMALIZED_LOOKUP.get(simplified);
  if (hit2) return hit2;

  // Heuristic: check if ends with 'm' (minor) vs plain (major)
  if (clean.endsWith('m') && !clean.endsWith('maj')) {
    const root = clean.slice(0, -1);
    const candidate = `${root} minor`.toLowerCase();
    const found = NORMALIZED_LOOKUP.get(candidate);
    if (found) return found;
  }

  return '8A';
}

/**
 * Converts a Camelot notation code to its standard musical key name.
 * 
 * Examples:
 * - camelotToKey("8A") -> "Am"
 * - camelotToKey("8B") -> "C"
 * - camelotToKey("1A") -> "G#m"
 * - camelotToKey("1B") -> "B"
 * - camelotToKey("A8") -> "Am"
 * - camelotToKey("B12") -> "E"
 * 
 * @param camelot Camelot code (e.g. "8A", "A8", "12B")
 * @returns Standard musical key name (e.g. "Am", "C", "F#m")
 */
export function camelotToKey(camelot: string): string {
  if (!camelot || typeof camelot !== 'string') {
    return 'Am';
  }

  try {
    const { canonical } = parseCamelot(camelot);
    const info = CAMELOT_WHEEL[canonical];
    return info ? info.musicalKey : 'Am';
  } catch {
    // If not a Camelot code, check if it's already a musical key
    const asCamelot = keyToCamelot(camelot);
    const info = CAMELOT_WHEEL[asCamelot];
    return info ? info.musicalKey : 'Am';
  }
}

/**
 * Returns detailed metadata for a given Camelot code or musical key.
 */
export function getCamelotKeyInfo(keyOrCamelot: string): CamelotKeyInfo {
  const canonical = keyToCamelot(keyOrCamelot);
  return CAMELOT_WHEEL[canonical] || CAMELOT_WHEEL['8A'];
}

// ============================================================================
// 2. Compatibility Scoring
// ============================================================================

/**
 * Scores harmonic compatibility between two keys on a 0 to 100 scale according
 * to standard DJ harmonic mixing rules:
 * 
 * - Perfect match (same key): 100
 * - Compatible (±1 hour on wheel, same row): 80
 * - Relative major/minor (same number, A↔B): 70
 * - Compatible (±2 hours, same row): 60
 * - Incompatible (>2 hours, or different rows with >0 hours): 20
 * 
 * @param camelot1 First key (Camelot code e.g. "8A" or musical key "Am")
 * @param camelot2 Second key (Camelot code e.g. "9A" or musical key "Em")
 * @returns Compatibility score (100, 80, 70, 60, or 20)
 */
export function scoreCompatibility(camelot1: string, camelot2: string): number {
  if (!camelot1 || !camelot2) {
    return 20;
  }

  let c1: { hour: number; mode: CamelotMode; canonical: string };
  let c2: { hour: number; mode: CamelotMode; canonical: string };

  try {
    c1 = parseCamelot(keyToCamelot(camelot1));
    c2 = parseCamelot(keyToCamelot(camelot2));
  } catch {
    return 20;
  }

  const sameRow = c1.mode === c2.mode;
  const rawDiff = Math.abs(c1.hour - c2.hour);
  // Shortest circular distance along 12 hours (1 - 12 wrap)
  const deltaHours = Math.min(rawDiff, 12 - rawDiff);

  // 1. Perfect match (same key, e.g. 8A to 8A)
  if (deltaHours === 0 && sameRow) {
    return 100;
  }

  // 2. Compatible (±1 hour on wheel, same row, e.g. 8A to 9A or 8A to 7A)
  if (deltaHours === 1 && sameRow) {
    return 80;
  }

  // 3. Relative major/minor (same number, A↔B, e.g. 8A to 8B)
  if (deltaHours === 0 && !sameRow) {
    return 70;
  }

  // 4. Compatible (±2 hours, same row, e.g. 8A to 10A or 8A to 6A)
  if (deltaHours === 2 && sameRow) {
    return 60;
  }

  // 5. Incompatible (>2 hours, or different rows with >0 hours, e.g. 8A to 4A, 8A to 3B)
  return 20;
}

/**
 * Returns a human-readable diagnosis and relationship category of a transition.
 */
export function describeHarmonicTransition(
  camelot1: string,
  camelot2: string
): {
  score: number;
  status: 'PERFECT' | 'COMPATIBLE' | 'ENERGY_BOOST' | 'RELATIVE' | 'CLASH';
  badgeClass: string;
  description: string;
} {
  const score = scoreCompatibility(camelot1, camelot2);

  if (score === 100) {
    return {
      score,
      status: 'PERFECT',
      badgeClass: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/30',
      description: 'Perfect Match: Identical key with zero harmonic friction.',
    };
  }

  if (score === 80) {
    const c1 = parseCamelot(keyToCamelot(camelot1));
    const c2 = parseCamelot(keyToCamelot(camelot2));
    const isClockwise = ((c1.hour % 12) + 1 === c2.hour) || (c1.hour === 12 && c2.hour === 1);
    const direction = isClockwise ? 'Energy Lift (+1 Hour)' : 'Smooth Wind-Down (-1 Hour)';

    return {
      score,
      status: 'COMPATIBLE',
      badgeClass: 'text-sky-400 bg-sky-500/10 border-sky-500/30',
      description: `Compatible: Adjacent key on wheel (${direction}).`,
    };
  }

  if (score === 70) {
    return {
      score,
      status: 'RELATIVE',
      badgeClass: 'text-cyan-400 bg-cyan-500/10 border-cyan-500/30',
      description: 'Relative Major/Minor: Mood shift blend sharing all 7 scale notes.',
    };
  }

  if (score === 60) {
    return {
      score,
      status: 'ENERGY_BOOST',
      badgeClass: 'text-amber-400 bg-amber-500/10 border-amber-500/30',
      description: 'Two-Hour Step: Noticeable harmonic tension with strong energy push.',
    };
  }

  return {
    score,
    status: 'CLASH',
    badgeClass: 'text-rose-400 bg-rose-500/10 border-rose-500/30',
    description: 'Harmonic Clash: Distant key. Recommended for quick cut or drum intro mix.',
  };
}

// ============================================================================
// 3. Best Next Key Suggestions
// ============================================================================

/**
 * Suggests and ranks compatible keys from a collection of available keys,
 * sorted by compatibility score in descending order.
 * 
 * @param currentCamelot Currently playing track key (e.g. "8A" or "Am")
 * @param availableKeys Array of available keys from library tracks
 * @returns Array of sorted compatible keys with their scores
 */
export function suggestCompatibleKeys(
  currentCamelot: string,
  availableKeys: string[]
): Array<{ camelot: string; score: number }> {
  if (!availableKeys || availableKeys.length === 0) {
    return [];
  }

  const current = keyToCamelot(currentCamelot);
  const scoredMap = new Map<string, number>();

  for (const rawKey of availableKeys) {
    const candidate = keyToCamelot(rawKey);
    const score = scoreCompatibility(current, candidate);

    // Keep highest score if duplicates exist
    const existing = scoredMap.get(candidate);
    if (existing === undefined || score > existing) {
      scoredMap.set(candidate, score);
    }
  }

  const results: Array<{ camelot: string; score: number }> = [];
  for (const [camelot, score] of scoredMap.entries()) {
    results.push({ camelot, score });
  }

  // Sort descending by score; if tied, sort by canonical Camelot key
  results.sort((a, b) => {
    if (b.score !== a.score) {
      return b.score - a.score;
    }
    return a.camelot.localeCompare(b.camelot);
  });

  return results;
}

/**
 * Detailed suggestion ranking providing musical key names and relationship tags.
 */
export function suggestCompatibleKeysDetailed(
  currentCamelot: string,
  availableKeys: string[]
): KeySuggestion[] {
  const basic = suggestCompatibleKeys(currentCamelot, availableKeys);

  return basic.map(({ camelot, score }) => {
    const musicalKey = camelotToKey(camelot);
    let relationship: KeySuggestion['relationship'] = 'INCOMPATIBLE';

    if (score === 100) relationship = 'SAME_KEY';
    else if (score === 80) relationship = 'ADJACENT_HOUR';
    else if (score === 70) relationship = 'RELATIVE_MODE';
    else if (score === 60) relationship = 'TWO_HOURS';

    const desc = describeHarmonicTransition(currentCamelot, camelot);

    return {
      camelot,
      musicalKey,
      score,
      relationship,
      description: desc.description,
    };
  });
}

// ============================================================================
// 4. Key Modulation Planning
// ============================================================================

/**
 * Plans a smooth modulation sequence between any two keys on the Camelot wheel.
 * Uses Breadth-First Search (BFS) along harmonic edges (±1 hour on same row,
 * or relative major/minor mode switch) to find the shortest, smoothest route.
 * 
 * Example:
 * - planKeyModulation("5A", "8A") -> ["5A", "6A", "7A", "8A"]
 * - planKeyModulation("8A", "5A") -> ["8A", "7A", "6A", "5A"]
 * - planKeyModulation("11A", "2A") -> ["11A", "12A", "1A", "2A"] (wraps 12 to 1)
 * - planKeyModulation("5A", "8B") -> ["5A", "6A", "7A", "8A", "8B"]
 * - planKeyModulation("8A", "8B") -> ["8A", "8B"]
 * - planKeyModulation("8A", "8A") -> ["8A"]
 * 
 * @param fromCamelot Starting key (e.g. "5A")
 * @param toCamelot Target destination key (e.g. "8A")
 * @returns Array of keys representing the path from start to destination
 */
export function planKeyModulation(fromCamelot: string, toCamelot: string): string[] {
  const start = keyToCamelot(fromCamelot);
  const target = keyToCamelot(toCamelot);

  if (start === target) {
    return [start];
  }

  // Graph adjacency helper for Camelot wheel
  const getNeighbors = (node: string): string[] => {
    const info = CAMELOT_WHEEL[node];
    if (!info) return [];

    // Order neighbors: same mode clockwise, same mode counter-clockwise, relative major/minor
    return [info.adjacent.plusOne, info.adjacent.minusOne, info.adjacent.relative];
  };

  // Breadth-First Search (BFS) for shortest path
  const queue: string[][] = [[start]];
  const visited = new Set<string>([start]);

  while (queue.length > 0) {
    const path = queue.shift()!;
    const current = path[path.length - 1];

    if (current === target) {
      return path;
    }

    for (const neighbor of getNeighbors(current)) {
      if (!visited.has(neighbor)) {
        visited.add(neighbor);
        queue.push([...path, neighbor]);
      }
    }
  }

  // Fallback direct path if disconnected
  return [start, target];
}

/**
 * Returns a step-by-step breakdown of a modulation path with compatibility scores.
 */
export function planKeyModulationDetailed(
  fromCamelot: string,
  toCamelot: string
): HarmonicTransitionStep[] {
  const path = planKeyModulation(fromCamelot, toCamelot);
  const steps: HarmonicTransitionStep[] = [];

  for (let i = 0; i < path.length - 1; i++) {
    const from = path[i];
    const to = path[i + 1];
    const score = scoreCompatibility(from, to);
    const desc = describeHarmonicTransition(from, to);

    steps.push({
      fromCamelot: from,
      toCamelot: to,
      fromKey: camelotToKey(from),
      toKey: camelotToKey(to),
      score,
      transitionDescription: desc.description,
    });
  }

  return steps;
}

// ============================================================================
// 5. Playlist Harmonic Sorting & Set Analysis Integration
// ============================================================================

/**
 * Harmonically sorts a playlist of tracks for a live DJ set.
 * Uses a greedy nearest-neighbor algorithm that maximizes harmonic compatibility
 * while respecting tempo (BPM) proximity to prevent awkward tempo or harmonic jumps.
 * 
 * @param tracks Array of library tracks to sort
 * @param options Harmonic sorting configuration
 * @returns Newly sorted array of tracks
 */
export function sortPlaylistHarmonically(
  tracks: Track[],
  options: HarmonicSortOptions = {}
): Track[] {
  if (!tracks || tracks.length <= 1) {
    return tracks ? [...tracks] : [];
  }

  const remaining = [...tracks];
  const sorted: Track[] = [];
  const bpmWeight = Math.max(0, Math.min(1, options.bpmWeight ?? 0.3));
  const harmonicWeight = 1.0 - bpmWeight;

  // 1. Determine starting track
  let startIndex = 0;
  if (options.startingPoint) {
    const idx = remaining.findIndex((t) => t.id === options.startingPoint);
    if (idx !== -1) {
      startIndex = idx;
    } else {
      // Check if startingPoint is a key, e.g. "8A" or "Am"
      const targetCamelot = keyToCamelot(options.startingPoint);
      const keyMatchIdx = remaining.findIndex((t) => keyToCamelot(t.camelotKey || t.key) === targetCamelot);
      if (keyMatchIdx !== -1) {
        startIndex = keyMatchIdx;
      }
    }
  }

  // Extract starting track
  const current = remaining.splice(startIndex, 1)[0];
  sorted.push(current);

  // 2. Greedily find next best track
  while (remaining.length > 0) {
    const prevTrack = sorted[sorted.length - 1];
    const prevCamelot = keyToCamelot(prevTrack.camelotKey || prevTrack.key);
    const prevBpm = prevTrack.bpm || 125;

    let bestIndex = 0;
    let bestScore = -Infinity;

    for (let i = 0; i < remaining.length; i++) {
      const candidate = remaining[i];
      const candCamelot = keyToCamelot(candidate.camelotKey || candidate.key);
      const candBpm = candidate.bpm || 125;

      // Harmonic compatibility score (0 - 100)
      const hScore = scoreCompatibility(prevCamelot, candCamelot);

      // BPM proximity score (0 - 100), penalty for large tempo shifts
      const bpmDiff = Math.abs(candBpm - prevBpm);
      const bpmScore = Math.max(0, 100 - bpmDiff * 8);

      // Energy ascent preference bonus (clockwise on wheel, e.g. 8A to 9A)
      let energyBonus = 0;
      if (options.preferEnergyAscent) {
        const p1 = parseCamelot(prevCamelot);
        const p2 = parseCamelot(candCamelot);
        if (p1.mode === p2.mode && ((p1.hour % 12) + 1 === p2.hour || (p1.hour === 12 && p2.hour === 1))) {
          energyBonus = 5;
        }
      }

      const totalScore = hScore * harmonicWeight + bpmScore * bpmWeight + energyBonus;

      if (totalScore > bestScore) {
        bestScore = totalScore;
        bestIndex = i;
      }
    }

    sorted.push(remaining.splice(bestIndex, 1)[0]);
  }

  // 3. Post-processing optimization: 2-opt / insertion local search to prevent stranded tracks
  // Evaluates candidate sequences to maximize harmonic transitions (>= 60)
  const evaluateChain = (chain: Track[]): number => {
    let scoreSum = 0;
    let penalty = 0;
    for (let k = 0; k < chain.length - 1; k++) {
      const c1 = keyToCamelot(chain[k].camelotKey || chain[k].key);
      const c2 = keyToCamelot(chain[k + 1].camelotKey || chain[k + 1].key);
      const s = scoreCompatibility(c1, c2);
      scoreSum += s;
      if (s < 60) {
        penalty += (60 - s) * 5; // Strongly penalize harmonic clashes
      }
    }
    return scoreSum - penalty;
  };

  let improved = true;
  let passes = 0;
  const fixedStart = Boolean(options.startingPoint);
  const startIdx = fixedStart ? 1 : 0;

  while (improved && passes < 25) {
    improved = false;
    passes++;
    let currentBest = evaluateChain(sorted);

    // Try moving each track to all valid positions
    for (let i = startIdx; i < sorted.length; i++) {
      for (let j = startIdx; j < sorted.length; j++) {
        if (i === j) continue;
        const testChain = [...sorted];
        const [moved] = testChain.splice(i, 1);
        testChain.splice(j, 0, moved);

        const newScore = evaluateChain(testChain);
        if (newScore > currentBest + 0.01) {
          sorted.length = 0;
          sorted.push(...testChain);
          currentBest = newScore;
          improved = true;
          break;
        }
      }
      if (improved) break;
    }

    if (!improved) {
      // Try 2-opt block reversals
      for (let i = startIdx; i < sorted.length - 1; i++) {
        for (let j = i + 1; j < sorted.length; j++) {
          const testChain = [...sorted];
          const reversed = testChain.slice(i, j + 1).reverse();
          testChain.splice(i, reversed.length, ...reversed);

          const newScore = evaluateChain(testChain);
          if (newScore > currentBest + 0.01) {
            sorted.length = 0;
            sorted.push(...testChain);
            currentBest = newScore;
            improved = true;
            break;
          }
        }
        if (improved) break;
      }
    }
  }

  return sorted;
}

/**
 * Analyzes an ordered track playlist and evaluates every consecutive transition.
 * Returns detailed scores, compatibility flags, and transition summaries.
 * 
 * @param tracks Ordered array of tracks in playlist
 * @returns Array of transition analyses between adjacent tracks
 */
export function analyzePlaylistHarmonicFlow(tracks: Track[]): PlaylistTransitionAnalysis[] {
  if (!tracks || tracks.length < 2) {
    return [];
  }

  const analysis: PlaylistTransitionAnalysis[] = [];

  for (let i = 0; i < tracks.length - 1; i++) {
    const from = tracks[i];
    const to = tracks[i + 1];

    const fromCam = keyToCamelot(from.camelotKey || from.key);
    const toCam = keyToCamelot(to.camelotKey || to.key);

    const score = scoreCompatibility(fromCam, toCam);
    const bpmDiff = Math.round(Math.abs((to.bpm || 125) - (from.bpm || 125)) * 10) / 10;
    const desc = describeHarmonicTransition(fromCam, toCam);

    analysis.push({
      fromTrack: from,
      toTrack: to,
      fromCamelot: fromCam,
      toCamelot: toCam,
      score,
      isHarmonicallyCompatible: score >= 60,
      bpmDifference: bpmDiff,
      transitionType: desc.status,
    });
  }

  return analysis;
}
