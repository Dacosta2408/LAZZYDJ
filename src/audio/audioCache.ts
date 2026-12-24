// Decoded audio is large (tens of MB per song), so saved songs are only held in
// memory while a deck or preview is using them.
import { Track } from '../types';
import { getStoredFile } from '../utils/libraryStore';

const stored = new Set<string>();
const holders = new Map<string, Set<Track>>();
const pending = new Map<string, Promise<AudioBuffer>>();

export const markStored = (id: string) => { stored.add(id); };

export function forgetAudio(id: string) {
  stored.delete(id);
  holders.delete(id);
}

export const canLoadAudio = (track: Track) => !!track.audioBuffer || stored.has(track.id);

export function holdAudio(track: Track) {
  if (!track.audioBuffer || !stored.has(track.id)) return;
  if (!holders.has(track.id)) holders.set(track.id, new Set());
  holders.get(track.id)!.add(track);
}

export async function ensureAudio(track: Track, ctx: BaseAudioContext): Promise<AudioBuffer> {
  const held = holders.get(track.id)?.values().next().value?.audioBuffer;
  let buffer = track.audioBuffer ?? held;
  if (!buffer) {
    let job = pending.get(track.id);
    if (!job) {
      job = getStoredFile(track.id)
        .then((file) => file.arrayBuffer())
        .then((bytes) => ctx.decodeAudioData(bytes))
        .finally(() => pending.delete(track.id));
      pending.set(track.id, job);
    }
    buffer = await job;
  }
  track.audioBuffer = buffer;
  holdAudio(track);
  return buffer;
}

export function releaseAudio(keep: Set<string>) {
  for (const [id, tracks] of holders) {
    if (keep.has(id)) continue;
    tracks.forEach((t) => { delete t.audioBuffer; });
    holders.delete(id);
  }
}
