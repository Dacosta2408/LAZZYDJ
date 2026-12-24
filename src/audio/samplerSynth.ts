/**
 * High-performance Web Audio sound generator for the 8-Pad Performance Sampler.
 * Generates crisp drum hits (Hi-hats, Kicks, Claps, Snares) and synth chord stabs.
 */
export interface SamplerPadDefinition {
  id: number;
  name: string;
  type: 'hihat' | 'kick' | 'clap' | 'snare' | 'synth' | 'fx';
  color: string; // Tailwind background or hex
  textColor?: string;
  bank: string;
}

export const SAMPLER_BANKS: Record<string, SamplerPadDefinition[]> = {
  'Instruments...': [
    { id: 1, name: '1. HiHat 1', type: 'hihat', color: '#00ff66', bank: 'Instruments...' },
    { id: 2, name: '2. HiHat 2', type: 'hihat', color: '#00ff66', bank: 'Instruments...' },
    { id: 3, name: '3. HiHat 3', type: 'hihat', color: '#00ff66', bank: 'Instruments...' },
    { id: 4, name: '4. Kick Clap', type: 'clap', color: '#ff7700', bank: 'Instruments...' },
    { id: 5, name: '5. Kick Hard', type: 'kick', color: '#ff7700', bank: 'Instruments...' },
    { id: 6, name: '6. Kick Snare', type: 'snare', color: '#ff7700', bank: 'Instruments...' },
    { id: 7, name: '7. Synth 1', type: 'synth', color: '#ff00cc', bank: 'Instruments...' },
    { id: 8, name: '8. Synth 2', type: 'synth', color: '#ff00cc', bank: 'Instruments...' },
  ],
  'DJ Sound FX': [
    { id: 1, name: '1. Air Horn', type: 'fx', color: '#06b6d4', bank: 'DJ Sound FX' },
    { id: 2, name: '2. Laser Zap', type: 'fx', color: '#06b6d4', bank: 'DJ Sound FX' },
    { id: 3, name: '3. Vinyl Scratch', type: 'fx', color: '#06b6d4', bank: 'DJ Sound FX' },
    { id: 4, name: '4. Sub Drop', type: 'kick', color: '#f59e0b', bank: 'DJ Sound FX' },
    { id: 5, name: '5. Siren Rise', type: 'fx', color: '#f59e0b', bank: 'DJ Sound FX' },
    { id: 6, name: '6. Tape Stop', type: 'fx', color: '#f59e0b', bank: 'DJ Sound FX' },
    { id: 7, name: '7. Vocal "Yeah"', type: 'synth', color: '#ec4899', bank: 'DJ Sound FX' },
    { id: 8, name: '8. Vocal "Drop"', type: 'synth', color: '#ec4899', bank: 'DJ Sound FX' },
  ],
};

export function triggerSamplerSound(ctx: AudioContext, pad: SamplerPadDefinition, volume = 0.8, out: AudioNode = ctx.destination) {
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    ctx.resume();
  }

  const now = ctx.currentTime;
  const master = ctx.createGain();
  master.gain.setValueAtTime(volume, now);
  master.connect(out);

  switch (pad.type) {
    case 'hihat': {
      // White noise through high-pass filter with snappy decay
      const bufferSize = ctx.sampleRate * 0.15;
      const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const output = noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        output[i] = Math.random() * 2 - 1;
      }

      const whiteNoise = ctx.createBufferSource();
      whiteNoise.buffer = noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.value = pad.id === 1 ? 8500 : pad.id === 2 ? 6500 : 9500;

      const gain = ctx.createGain();
      const decay = pad.id === 2 ? 0.25 : 0.08;
      gain.gain.setValueAtTime(0.7, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + decay);

      whiteNoise.connect(filter);
      filter.connect(gain);
      gain.connect(master);

      whiteNoise.start(now);
      whiteNoise.stop(now + decay);
      break;
    }

    case 'kick': {
      // Pitch dropping sine wave with transient click
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      const startFreq = pad.id === 5 ? 175 : 140;
      const endFreq = 42;
      const decay = 0.35;

      osc.frequency.setValueAtTime(startFreq, now);
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.12);

      gain.gain.setValueAtTime(1.0, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + decay);

      osc.connect(gain);
      gain.connect(master);

      osc.start(now);
      osc.stop(now + decay);
      break;
    }

    case 'clap': {
      // 808 style multi-pulse handclap + sub punch
      const subOsc = ctx.createOscillator();
      const subGain = ctx.createGain();
      subOsc.frequency.setValueAtTime(110, now);
      subOsc.frequency.exponentialRampToValueAtTime(50, now + 0.1);
      subGain.gain.setValueAtTime(0.6, now);
      subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      subOsc.connect(subGain);
      subGain.connect(master);
      subOsc.start(now);
      subOsc.stop(now + 0.2);

      // Noise pulses
      const bufferSize = ctx.sampleRate * 0.25;
      const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const output = noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        output[i] = Math.random() * 2 - 1;
      }
      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuffer;

      const bandpass = ctx.createBiquadFilter();
      bandpass.type = 'bandpass';
      bandpass.frequency.value = 1200;
      bandpass.Q.value = 1.2;

      const clapGain = ctx.createGain();
      clapGain.gain.setValueAtTime(0.8, now);
      clapGain.gain.setValueAtTime(0.3, now + 0.015);
      clapGain.gain.setValueAtTime(0.7, now + 0.03);
      clapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

      noise.connect(bandpass);
      bandpass.connect(clapGain);
      clapGain.connect(master);
      noise.start(now);
      noise.stop(now + 0.25);
      break;
    }

    case 'snare': {
      // Tone + noise burst
      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(90, now + 0.12);
      oscGain.gain.setValueAtTime(0.7, now);
      oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(oscGain);
      oscGain.connect(master);
      osc.start(now);
      osc.stop(now + 0.18);

      // Noise
      const bufferSize = ctx.sampleRate * 0.2;
      const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const output = noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        output[i] = Math.random() * 2 - 1;
      }
      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.value = 1400;
      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(0.6, now);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);

      noise.connect(filter);
      filter.connect(noiseGain);
      noiseGain.connect(master);
      noise.start(now);
      noise.stop(now + 0.2);
      break;
    }

    case 'synth': {
      // Rich minor chord stab (Am7 / Cm7) with lowpass filter decay
      const rootFreq = pad.id === 7 ? 220 : 293.66; // A3 or D4
      const chordFreqs = [rootFreq, rootFreq * 1.2, rootFreq * 1.5, rootFreq * 1.78]; // Root, m3, 5, m7

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(3200, now);
      filter.frequency.exponentialRampToValueAtTime(450, now + 0.35);
      filter.Q.value = 3.5;

      const chordGain = ctx.createGain();
      chordGain.gain.setValueAtTime(0.35, now);
      chordGain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);

      filter.connect(chordGain);
      chordGain.connect(master);

      chordFreqs.forEach((freq) => {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, now);
        osc.connect(filter);
        osc.start(now);
        osc.stop(now + 0.4);
      });
      break;
    }

    case 'fx': {
      // DJ Airhorn / Siren
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      if (pad.name.includes('Air Horn')) {
        osc.frequency.setValueAtTime(466.16, now); // Bb4
        osc.frequency.setValueAtTime(440, now + 0.08);
        osc.frequency.setValueAtTime(466.16, now + 0.16);
      } else {
        osc.frequency.setValueAtTime(350, now);
        osc.frequency.linearRampToValueAtTime(800, now + 0.3);
      }
      gain.gain.setValueAtTime(0.5, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);

      osc.connect(gain);
      gain.connect(master);
      osc.start(now);
      osc.stop(now + 0.4);
      break;
    }
  }
}
