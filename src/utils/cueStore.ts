// Remembers each song's cue point and hot cues.
export interface SavedCues {
  cue: number;
  hot: Array<number | null>;
}

const KEY = 'lazzydj.cues';
export const HOT_CUE_COLORS = ['#ef4444', '#f59e0b', '#3b82f6', '#eab308'];

function readAll(): Record<string, SavedCues> {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}');
  } catch {
    return {};
  }
}

export const makeHotCue = (index: number, time: number) => ({
  id: index,
  time,
  label: String(index + 1),
  color: HOT_CUE_COLORS[index],
});

export function loadCues(trackId: string) {
  const saved = readAll()[trackId];
  return {
    cuePoint: saved?.cue ?? 0,
    hotCues: [0, 1, 2, 3].map((i) => {
      const time = saved?.hot?.[i];
      return typeof time === 'number' ? makeHotCue(i, time) : null;
    }),
  };
}

export function saveCues(trackId: string, cues: SavedCues) {
  localStorage.setItem(KEY, JSON.stringify({ ...readAll(), [trackId]: cues }));
}
