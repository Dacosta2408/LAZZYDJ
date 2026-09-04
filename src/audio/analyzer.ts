// Harmonic Camelot & BPM Detection Algorithms

// Camelot Mapping:
// Minor keys: 1A = Abm/G#m, 2A = Ebm, 3A = Bbm, 4A = Fm, 5A = Cm, 6A = Gm, 7A = Dm, 8A = Am, 9A = Em, 10A = Bm, 11A = F#m, 12A = Dbm/C#m
// Major keys: 1B = B, 2B = F#, 3B = Db, 4B = Ab, 5B = Eb, 6B = Bb, 7B = F, 8B = C, 9B = G, 10B = D, 11B = A, 12B = E

export const CAMELOT_MAP: Record<string, { key: string; camelot: string; mode: 'major' | 'minor'; color: string }> = {
  'Am': { key: 'Am', camelot: '8A', mode: 'minor', color: '#06b6d4' },
  'C': { key: 'C', camelot: '8B', mode: 'major', color: '#0ea5e9' },
  'Em': { key: 'Em', camelot: '9A', mode: 'minor', color: '#3b82f6' },
  'G': { key: 'G', camelot: '9B', mode: 'major', color: '#6366f1' },
  'Bm': { key: 'Bm', camelot: '10A', mode: 'minor', color: '#8b5cf6' },
  'D': { key: 'D', camelot: '10B', mode: 'major', color: '#a855f7' },
  'F#m': { key: 'F#m', camelot: '11A', mode: 'minor', color: '#d946ef' },
  'A': { key: 'A', camelot: '11B', mode: 'major', color: '#ec4899' },
  'C#m': { key: 'C#m', camelot: '12A', mode: 'minor', color: '#f43f5e' },
  'E': { key: 'E', camelot: '12B', mode: 'major', color: '#ef4444' },
  'G#m': { key: 'G#m', camelot: '1A', mode: 'minor', color: '#f97316' },
  'B': { key: 'B', camelot: '1B', mode: 'major', color: '#f59e0b' },
  'D#m': { key: 'D#m', camelot: '2A', mode: 'minor', color: '#eab308' },
  'F#': { key: 'F#', camelot: '2B', mode: 'major', color: '#84cc16' },
  'A#m': { key: 'A#m', camelot: '3A', mode: 'minor', color: '#22c55e' },
  'C#': { key: 'C#', camelot: '3B', mode: 'major', color: '#10b981' },
  'Fm': { key: 'Fm', camelot: '4A', mode: 'minor', color: '#14b8a6' },
  'G#': { key: 'G#', camelot: '4B', mode: 'major', color: '#06b6d4' },
  'Cm': { key: 'Cm', camelot: '5A', mode: 'minor', color: '#0284c7' },
  'D#': { key: 'D#', camelot: '5B', mode: 'major', color: '#2563eb' },
  'Gm': { key: 'Gm', camelot: '6A', mode: 'minor', color: '#4f46e5' },
  'A#': { key: 'A#', camelot: '6B', mode: 'major', color: '#7c3aed' },
  'Dm': { key: 'Dm', camelot: '7A', mode: 'minor', color: '#9333ea' },
  'F': { key: 'F', camelot: '7B', mode: 'major', color: '#c026d3' },
};

// Krumhansl-Schmuckler Key Profiles for chromagram correlation
const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

/**
 * Real Algorithmic BPM Detection from decoded AudioBuffer
 */
export function detectBpm(audioBuffer: AudioBuffer): number {
  const channelData = audioBuffer.getChannelData(0);
  const sampleRate = audioBuffer.sampleRate;
  
  // Downsample to ~2205Hz for rapid peak energy calculation
  const downsampleFactor = Math.floor(sampleRate / 2205);
  const downsampledLength = Math.floor(channelData.length / downsampleFactor);
  const downsampled = new Float32Array(downsampledLength);
  
  for (let i = 0; i < downsampledLength; i++) {
    downsampled[i] = channelData[i * downsampleFactor];
  }
  
  const effSampleRate = sampleRate / downsampleFactor;
  
  // Calculate energy in small windows (approx 20ms)
  const windowSize = Math.floor(effSampleRate * 0.02);
  const energyCount = Math.floor(downsampledLength / windowSize);
  const energy = new Float32Array(energyCount);
  
  for (let i = 0; i < energyCount; i++) {
    let sum = 0;
    const start = i * windowSize;
    for (let j = 0; j < windowSize; j++) {
      const val = downsampled[start + j];
      sum += val * val;
    }
    energy[i] = Math.sqrt(sum / windowSize);
  }
  
  // Dynamic threshold peak detection
  const minInterval = Math.floor((effSampleRate / windowSize) * (60 / 180)); // 180 BPM
  const maxInterval = Math.floor((effSampleRate / windowSize) * (60 / 70));  // 70 BPM
  
  // Autocorrelation over energy signal
  let bestLag = 0;
  let maxCorr = -Infinity;
  
  const searchLimit = Math.min(maxInterval, energyCount / 2);
  for (let lag = minInterval; lag <= searchLimit; lag++) {
    let corr = 0;
    const len = Math.min(energyCount - lag, 1500);
    for (let i = 0; i < len; i++) {
      corr += energy[i] * energy[i + lag];
    }
    if (corr > maxCorr) {
      maxCorr = corr;
      bestLag = lag;
    }
  }
  
  if (bestLag <= 0) return 125.0; // fallback standard
  
  const secondsPerBeat = (bestLag * windowSize) / effSampleRate;
  let bpm = 60 / secondsPerBeat;
  
  // Clamp within realistic DJ tempo range (75 - 175)
  while (bpm < 75) bpm *= 2;
  while (bpm > 175) bpm /= 2;
  
  return Math.round(bpm * 10) / 10;
}

/**
 * Real Algorithmic Harmonic Key Detection (Chromagram + Krumhansl-Schmuckler)
 */
export function detectKey(audioBuffer: AudioBuffer): { key: string; camelot: string } {
  const channelData = audioBuffer.getChannelData(0);
  const sampleRate = audioBuffer.sampleRate;
  
  // Compute Chroma (12 pitch energy bins) using sample windows
  const chroma = new Float32Array(12);
  const windowLen = 2048;
  const numSteps = Math.min(Math.floor(channelData.length / windowLen), 120);
  const stepSize = Math.max(1, Math.floor(channelData.length / (numSteps * windowLen)));
  
  // Test frequencies corresponding to fundamental notes from octave 2 to 5 (65Hz - 1000Hz)
  for (let step = 0; step < numSteps; step++) {
    const offset = step * stepSize * windowLen;
    if (offset + windowLen > channelData.length) break;
    
    // Simple Goertzel/DFT evaluation for 12 semitones
    for (let note = 0; note < 12; note++) {
      // Check 3 octaves (A2, A3, A4 range)
      for (let oct = 2; oct <= 4; oct++) {
        const freq = 440 * Math.pow(2, (note - 9 + (oct - 4) * 12) / 12);
        if (freq > sampleRate / 2) continue;
        const k = (2 * Math.PI * freq) / sampleRate;
        let real = 0;
        let imag = 0;
        for (let n = 0; n < windowLen; n += 4) { // stride 4 for speed
          const s = channelData[offset + n];
          real += s * Math.cos(k * n);
          imag -= s * Math.sin(k * n);
        }
        chroma[note] += Math.sqrt(real * real + imag * imag);
      }
    }
  }
  
  // Normalize chroma
  let sumChroma = 0;
  for (let i = 0; i < 12; i++) sumChroma += chroma[i];
  if (sumChroma > 0) {
    for (let i = 0; i < 12; i++) chroma[i] /= sumChroma;
  }
  
  // Correlate with 24 Major & Minor Profiles
  let bestScore = -Infinity;
  let detectedKey = 'Am';
  
  for (let root = 0; root < 12; root++) {
    // Major correlation
    let majorScore = 0;
    for (let i = 0; i < 12; i++) {
      majorScore += chroma[(root + i) % 12] * MAJOR_PROFILE[i];
    }
    if (majorScore > bestScore) {
      bestScore = majorScore;
      detectedKey = NOTE_NAMES[root];
    }
    
    // Minor correlation
    let minorScore = 0;
    for (let i = 0; i < 12; i++) {
      minorScore += chroma[(root + i) % 12] * MINOR_PROFILE[i];
    }
    if (minorScore > bestScore) {
      bestScore = minorScore;
      detectedKey = NOTE_NAMES[root] + 'm';
    }
  }
  
  const mapped = CAMELOT_MAP[detectedKey] || { key: detectedKey, camelot: '8A' };
  return { key: mapped.key, camelot: mapped.camelot };
}

/**
 * Check harmonic compatibility between two Camelot keys
 */
export function evaluateHarmonicMix(
  camelotA: string,
  camelotB: string
): {
  status: 'PERFECT' | 'COMPATIBLE' | 'ENERGY_BOOST' | 'CLASH';
  badgeColor: string;
  description: string;
} {
  if (!camelotA || !camelotB) {
    return { status: 'COMPATIBLE', badgeColor: 'text-slate-400', description: 'Unknown' };
  }

  const numA = parseInt(camelotA.replace(/[AB]/, ''), 10);
  const letterA = camelotA.slice(-1);
  const numB = parseInt(camelotB.replace(/[AB]/, ''), 10);
  const letterB = camelotB.slice(-1);

  // Exact same key
  if (camelotA === camelotB) {
    return {
      status: 'PERFECT',
      badgeColor: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/30',
      description: 'Identical Key (Zero Phase Friction)',
    };
  }

  // Relative Major / Minor (e.g. 8A <-> 8B)
  if (numA === numB && letterA !== letterB) {
    return {
      status: 'COMPATIBLE',
      badgeColor: 'text-cyan-400 bg-cyan-500/10 border-cyan-500/30',
      description: 'Relative Major/Minor (Mood Shift Blend)',
    };
  }

  // Adjacent on Camelot Wheel (+1 or -1)
  const diff = Math.abs(numA - numB);
  const isAdjacent = diff === 1 || diff === 11;
  if (isAdjacent && letterA === letterB) {
    return {
      status: 'COMPATIBLE',
      badgeColor: 'text-sky-400 bg-sky-500/10 border-sky-500/30',
      description: 'Adjacent Key (Flawless Harmonic Transition)',
    };
  }

  // Energy Boost (+2 or +7 Camelot)
  if ((numB === (numA % 12) + 2 && letterA === letterB) || (numB === ((numA + 6) % 12) + 1)) {
    return {
      status: 'ENERGY_BOOST',
      badgeColor: 'text-amber-400 bg-amber-500/10 border-amber-500/30',
      description: 'Energy Boost (Harmonic Tension & Lift)',
    };
  }

  return {
    status: 'CLASH',
    badgeColor: 'text-rose-400 bg-rose-500/10 border-rose-500/30',
    description: 'Dissonant Interval (Best for Stem/Drum Only Mix)',
  };
}

/**
 * Generate waveform peak visual array from AudioBuffer (250 points)
 */
export function extractWaveformData(audioBuffer: AudioBuffer, points = 250): number[] {
  const channelData = audioBuffer.getChannelData(0);
  const blockSize = Math.floor(channelData.length / points);
  const waveform: number[] = [];

  for (let i = 0; i < points; i++) {
    const start = i * blockSize;
    let max = 0;
    for (let j = 0; j < blockSize; j += 4) {
      const val = Math.abs(channelData[start + j] || 0);
      if (val > max) max = val;
    }
    waveform.push(Math.min(1, max));
  }
  return waveform;
}
