import { Track } from '../types';
import { extractWaveformData } from './analyzer';

/**
 * Creates high quality offline-rendered multi-track audio buffers for demo tracks.
 * Each track has clear kick/snare drums, deep resonant bassline, and melodic synth/vocal hooks,
 * allowing real-time stem isolation (drums, bass, vocals/synth) and true BPM/harmonic mixing.
 */
export function generateDemoTrack(
  ctx: AudioContext,
  title: string,
  artist: string,
  bpm: number,
  key: string,
  camelotKey: string,
  genre: string,
  accentColor: string,
  style: 'house' | 'techno' | 'disco' | 'bass' | 'dnb'
): Track {
  const duration = 64; // 64 seconds loopable set piece
  const sampleRate = ctx.sampleRate || 44100;
  const numSamples = Math.floor(sampleRate * duration);
  const buffer = ctx.createBuffer(2, numSamples, sampleRate);
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);

  const beatDuration = 60 / bpm;
  const totalBeats = Math.floor(duration / beatDuration);

  // Musical note frequencies for the key
  const baseFreq = getBaseFrequencyForKey(key);

  // Generate multi-track audio into the buffer
  for (let sample = 0; sample < numSamples; sample++) {
    const t = sample / sampleRate;
    const currentBeat = t / beatDuration;
    const beatFraction = currentBeat % 1;
    const bar = Math.floor(currentBeat / 4);
    const beatInBar = Math.floor(currentBeat % 4);

    let drumSignal = 0;
    let bassSignal = 0;
    let melodicSignal = 0;

    // --- 1. DRUM STEM ---
    // Kick drum on every beat (or breakbeat pattern)
    if (style === 'dnb') {
      // DnB kick on beat 0, snare on beat 2
      const isKick = beatInBar === 0 || (beatInBar === 2 && beatFraction > 0.5);
      if (isKick) {
        const kickEnv = Math.exp(-beatFraction * 20);
        const kickPitch = 120 * Math.exp(-beatFraction * 28) + 45;
        drumSignal += Math.sin(2 * Math.PI * kickPitch * beatFraction * beatDuration) * kickEnv * 0.7;
      }
      // Snare on beat 1.5 or 2
      if (beatInBar === 1 || beatInBar === 3) {
        const snareEnv = Math.exp(-beatFraction * 14);
        const noise = (Math.random() * 2 - 1) * 0.35;
        const snareTone = Math.sin(2 * Math.PI * 190 * beatFraction * beatDuration) * 0.3;
        drumSignal += (noise + snareTone) * snareEnv;
      }
    } else {
      // 4-on-the-floor kick
      const kickEnv = Math.exp(-beatFraction * 22);
      const kickPitch = 135 * Math.exp(-beatFraction * 32) + 48;
      drumSignal += Math.sin(2 * Math.PI * kickPitch * beatFraction * beatDuration) * kickEnv * 0.75;

      // Claps / Snares on beats 1 and 3 (0-indexed: 1, 3)
      if (beatInBar === 1 || beatInBar === 3) {
        const clapEnv = Math.exp(-beatFraction * 16);
        const noise = (Math.random() * 2 - 1) * 0.4;
        const clapTone = Math.sin(2 * Math.PI * 220 * beatFraction * beatDuration) * 0.25;
        drumSignal += (noise + clapTone) * clapEnv;
      }

      // Hi-hats on off-beats (& of each beat)
      const offbeat = (beatFraction + 0.5) % 1;
      const hatEnv = Math.exp(-offbeat * 32);
      const hatNoise = (Math.random() * 2 - 1) * 0.18;
      drumSignal += hatNoise * hatEnv;
    }

    // --- 2. BASS STEM ---
    // Resonant bass pattern following root and minor 3rd / 5th
    const bassNote = (bar % 2 === 0) ? baseFreq : baseFreq * (style === 'techno' ? 1.0 : 1.2);
    const bassEnv = Math.max(0, 1 - (beatFraction * 1.5));
    // Warm saturated saw / sine bass
    const bassOsc1 = Math.sin(2 * Math.PI * (bassNote / 2) * t);
    const bassOsc2 = Math.sin(2 * Math.PI * (bassNote) * t) * 0.4;
    bassSignal = (bassOsc1 + bassOsc2) * bassEnv * 0.45;

    // --- 3. VOCAL / SYNTH MELODIC STEM ---
    // Arpeggiator or melodic lead chord
    const noteSteps = [1, 1.2, 1.334, 1.5, 1.667];
    const stepIdx = Math.floor((currentBeat * 2) % noteSteps.length);
    const leadFreq = baseFreq * 2 * noteSteps[stepIdx];
    const leadEnv = Math.exp(-(currentBeat % 0.5) * 8);

    // Formant-like vowel resonance (giving vocal-like quality)
    const vocalFormant = Math.sin(2 * Math.PI * leadFreq * t) * 0.2 +
                         Math.sin(2 * Math.PI * (leadFreq * 1.5) * t) * 0.15;
    melodicSignal = vocalFormant * leadEnv * 0.35;

    // Stereo panning spread for melodic signals
    const leftSig = drumSignal * 0.5 + bassSignal * 0.5 + melodicSignal * 0.45;
    const rightSig = drumSignal * 0.5 + bassSignal * 0.5 + melodicSignal * 0.55;

    // Soft clip limiter to keep signal pristine
    left[sample] = Math.tanh(leftSig);
    right[sample] = Math.tanh(rightSig);
  }

  const waveform = extractWaveformData(buffer, 220);

  return {
    id: `track-${title.toLowerCase().replace(/\s+/g, '-')}`,
    title,
    artist,
    duration,
    bpm,
    key,
    camelotKey,
    genre,
    accentColor,
    source: 'demo',
    audioBuffer: buffer,
    waveformData: waveform,
    dateAdded: '2026-08-20',
    year: 2025,
    rating: 5,
    album: 'Lazzy Club Trax Vol. 1',
    bitrate: '320 kbps MP3',
    comment: 'Peak time weapon',
    colorTag: accentColor,
    playCount: 0,
  };
}

function getBaseFrequencyForKey(key: string): number {
  switch (key) {
    case 'Am': case 'A': return 110; // A2
    case 'Em': case 'E': return 82.4; // E2
    case 'Cm': case 'C': return 65.4; // C2
    case 'F#m': case 'F#': return 92.5; // F#2
    case 'Fm': case 'F': return 87.3; // F2
    case 'Gm': case 'G': return 98.0; // G2
    case 'Dm': case 'D': return 73.4; // D2
    default: return 110;
  }
}

/**
 * Creates default factory DJ library with 5 ready-to-spin tracks
 */
export function getInitialDemoTracks(ctx: AudioContext): Track[] {
  return [
    generateDemoTrack(
      ctx,
      'Neon Velocity',
      'CyberPulse',
      126,
      'Am',
      '8A',
      'Cyber Tech / Electro',
      '#06b6d4',
      'house'
    ),
    generateDemoTrack(
      ctx,
      'Apex Horizon',
      'Mirage Synth',
      126,
      'C',
      '8B',
      'Progressive Melodic',
      '#38bdf8',
      'house'
    ),
    generateDemoTrack(
      ctx,
      'Subterranean Pulse',
      'Krypton 9',
      128,
      'Em',
      '9A',
      'Peak Time Techno',
      '#8b5cf6',
      'techno'
    ),
    generateDemoTrack(
      ctx,
      'Solar Odyssey',
      'Astraea',
      124,
      'F#m',
      '11A',
      'Deep Groove / Afro Tech',
      '#f59e0b',
      'disco'
    ),
    generateDemoTrack(
      ctx,
      'Vortex Drift',
      'NeuroDyne',
      172,
      'Fm',
      '4A',
      'Liquid Drum & Bass',
      '#ec4899',
      'dnb'
    ),
    generateDemoTrack(
      ctx,
      'Starlight Euphoria',
      'Velvet Groove',
      124,
      'Gm',
      '6A',
      'Nu-Disco / Sunset Vibes',
      '#10b981',
      'disco'
    ),
    generateDemoTrack(
      ctx,
      'Acid Resonance',
      'TB-303 Unit',
      130,
      'Dm',
      '7A',
      'Acid / Peak Rave',
      '#f43f5e',
      'techno'
    ),
  ];
}
