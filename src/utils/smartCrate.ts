// The rules of a smart crate: which songs belong in it.
import { SmartCrateCriteria, Track } from '../types';

export function matchesSmart(t: Track, c: SmartCrateCriteria) {
  if (c.bpmEnabled && (t.bpm < (c.minBpm ?? 0) || t.bpm > (c.maxBpm ?? 999))) return false;
  if (c.genreEnabled) {
    const genre = (t.genre || '').toLowerCase();
    const words = [c.genreMatchText ?? '', ...(c.genres ?? [])].map((w) => w.trim().toLowerCase()).filter(Boolean);
    if (words.length && !words.some((w) => genre.includes(w))) return false;
  }
  if (c.keyEnabled && c.camelotKeys?.length && !c.camelotKeys.includes(t.camelotKey)) return false;
  if (c.minRatingEnabled && (t.rating || 0) < (c.minRating ?? 0)) return false;
  return true;
}
