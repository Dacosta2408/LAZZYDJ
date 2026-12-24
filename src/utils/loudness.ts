// Auto volume: how much to turn a song up or down so every song plays about as loud.
const TARGET = 0.2; // average level aimed for, about -14 dB
const cache = new WeakMap<AudioBuffer, number>();

export function loudnessGain(buffer: AudioBuffer): number {
  let gain = cache.get(buffer);
  if (gain !== undefined) return gain;
  const block = Math.floor(buffer.sampleRate * 0.4);
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
  let total = 0;
  let counted = 0;
  let peak = 0;
  for (let start = 0; start < buffer.length; start += block) {
    const end = Math.min(buffer.length, start + block);
    let sum = 0;
    for (const data of channels) {
      for (let i = start; i < end; i++) {
        const value = data[i];
        sum += value * value;
        if (value > peak) peak = value;
        else if (-value > peak) peak = -value;
      }
    }
    const power = sum / ((end - start) * channels.length);
    // Silence and very quiet intros do not count
    if (power > 0.0001) {
      total += power;
      counted++;
    }
  }
  gain = counted ? Math.min(2, Math.max(0.4, TARGET / Math.sqrt(total / counted))) : 1;
  // Never push a song so far that it distorts
  if (peak > 0) gain = Math.min(gain, Math.max(1, 1.25 / peak));
  cache.set(buffer, gain);
  return gain;
}
