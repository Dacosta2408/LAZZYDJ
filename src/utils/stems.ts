// Preparing, saving and loading stems
import { useSyncExternalStore } from 'react';
import { audioEngine } from '../audio/audioEngine';
import { ensureAudio } from '../audio/audioCache';
import { Track } from '../types';
import { stemStore, StemData, StemMeta } from './stemStore';

export const STEM_NAMES = ['drums', 'bass', 'other', 'vocals'] as const;
export type StemName = (typeof STEM_NAMES)[number];
type DeckId = 'A' | 'B' | 'C' | 'D';

const MAX_BYTES = 20e9; // oldest stems are removed past this
const RATE = 44100;
/** The built-in crate whose songs are split ahead of time */
export const STEMS_CRATE = 'pl-stems';
export type StemAction = StemName | 'acapella' | 'instrumental' | 'vocalEcho' | 'all';

interface State {
  saved: Record<string, number>; // track id -> bytes
  queue: string[]; // waiting or being worked on, first is the current one
  stage: 'download' | 'start' | 'separate';
  progress: number;
  error: { id: string; message: string } | null;
  version: number; // changes when a deck's stems change
}

let state: State = { saved: {}, queue: [], stage: 'start', progress: 0, error: null, version: 0 };
const listeners = new Set<() => void>();
const update = (change: Partial<State>) => {
  state = { ...state, ...change };
  listeners.forEach((l) => l());
};
export const useStems = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => state);

const meta = () => stemStore<StemMeta[]>(['meta'], 'readonly', (tx) => tx.objectStore('meta').getAll());
// Which songs already have stems must be known before any are queued
const ready = meta()
  .then((all) => update({ saved: Object.fromEntries(all.map((m) => [m.id, m.bytes])) }))
  .catch((err) => console.error('Could not open the saved stems:', err));

const waiting = new Map<string, Track>();
let worker: Worker | null = null;

// The desktop app splits with SCNet, which comes with it. The browser version still uses the download.
const bridge = (window as unknown as {
  lazydj?: {
    separateStems?: (id: string, left: Float32Array, right: Float32Array, playing: boolean) => Promise<{ channels?: Int16Array[]; error?: string }>;
    stemsPlaying?: (value: boolean) => void;
    cancelStems?: () => void;
    onStemsProgress?: (listener: (id: string, value: number) => void) => void;
  };
}).lazydj;
const desktop = bridge?.separateStems ? bridge : null;
desktop?.onStemsProgress?.((id, value) => { if (id === state.queue[0]) update({ stage: 'separate', progress: value }); });
const anyPlaying = () => (['A', 'B', 'C', 'D'] as const).some((deck) => audioEngine.getDeck(deck).isPlaying);
let run = 0; // changes on cancel, so a late answer is ignored

async function splitOnDesktop(id: string, left: Float32Array, right: Float32Array) {
  const mine = run;
  const watch = setInterval(() => desktop!.stemsPlaying!(anyPlaying()), 500);
  try {
    const answer = await desktop!.separateStems!(id, left, right, anyPlaying());
    if (mine !== run) return;
    if (!answer.channels) return fail(id, answer.error || 'The stem engine could not start.');
    try {
      await save(id, answer.channels);
    } catch {
      return fail(id, 'The stems could not be saved. Check the free space on this computer.');
    }
    if (mine === run) finish();
  } finally {
    clearInterval(watch);
  }
}

const hasModel = () => stemStore<number>(['model'], 'readonly', (tx) => tx.objectStore('model').count()).then((n) => n > 0);

/** Queues songs for stem separation. Asks first if the model still has to be downloaded. */
export async function prepareStems(tracks: Track[], soon = false) {
  await ready;
  const todo = tracks.filter((t) => !state.saved[t.id] && (soon || !state.queue.includes(t.id)));
  if (!todo.length) return;
  if (!desktop && !state.queue.length && !(await hasModel()) && !window.confirm('Stems needs a one-time download of about 172 MB. Download it now?')) return;
  navigator.storage?.persist?.();
  todo.forEach((t) => waiting.set(t.id, t));
  const idle = !state.queue.length;
  const ids = todo.map((t) => t.id);
  // Songs Auto Mix needs soon go right after the one being worked on
  const queue = soon
    ? [...state.queue.slice(0, 1), ...ids.filter((id) => id !== state.queue[0]), ...state.queue.slice(1).filter((id) => !ids.includes(id))]
    : [...state.queue, ...ids.filter((id) => !state.queue.includes(id))];
  update({ queue, error: null });
  if (idle) next();
}

let kept = new Set<string>();
/** Songs in Stems Prepare are never removed to make room */
export const keepStems = (ids: string[]) => { kept = new Set(ids); };

/** Takes songs out of the waiting line. The one being worked on is finished */
export function unqueueStems(ids: string[]) {
  const gone = new Set(ids.filter((id) => id !== state.queue[0]));
  if (!state.queue.some((id) => gone.has(id))) return;
  gone.forEach((id) => waiting.delete(id));
  update({ queue: state.queue.filter((id) => !gone.has(id)) });
}

export function cancelStems() {
  run++;
  desktop?.cancelStems?.();
  worker?.terminate();
  worker = null;
  waiting.clear();
  update({ queue: [], progress: 0 });
}

function finish(change: Partial<State> = {}) {
  waiting.delete(state.queue[0]);
  update({ ...change, queue: state.queue.slice(1), progress: 0, stage: 'start' });
  next();
}

const fail = (id: string, message: string) => {
  console.error('Stems failed:', message);
  finish({ error: { id, message } });
};

async function next() {
  const id = state.queue[0];
  const track = id && waiting.get(id);
  if (!id || !track) return;
  try {
    // The model wants 44.1 kHz stereo
    const audio = await ensureAudio(track, audioEngine.getContext());
    const offline = new OfflineAudioContext(2, Math.ceil(audio.duration * RATE), RATE);
    const source = offline.createBufferSource();
    source.buffer = audio;
    source.connect(offline.destination);
    source.start();
    const stereo = await offline.startRendering();
    audioEngine.releaseUnusedAudio();
    if (state.queue[0] !== id) return; // cancelled meanwhile

    if (desktop) {
      update({ stage: 'start' });
      await splitOnDesktop(id, stereo.getChannelData(0).slice(), stereo.getChannelData(1).slice());
      return;
    }

    if (!worker) {
      worker = new Worker(new URL('./stems.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = async ({ data }) => {
        if (data.id !== state.queue[0]) return;
        if (data.type === 'progress') update({ stage: data.stage, progress: data.value });
        else if (data.type === 'error') {
          worker?.terminate();
          worker = null;
          fail(data.id, data.message);
        } else {
          try {
            await save(data.id, data.channels);
            finish();
          } catch (err) {
            fail(data.id, 'The stems could not be saved. Check the free space on this computer.');
          }
        }
      };
      worker.onerror = (e) => {
        worker?.terminate();
        worker = null;
        fail(state.queue[0], e.message || 'The stem engine could not start.');
      };
    }
    const left = stereo.getChannelData(0).slice();
    const right = stereo.getChannelData(1).slice();
    worker.postMessage({ id, left, right }, [left.buffer, right.buffer]);
  } catch (err) {
    fail(id, err instanceof Error ? err.message : 'This song could not be read.');
  }
}

async function save(id: string, channels: Int16Array[]) {
  const bytes = channels.reduce((sum, c) => sum + c.byteLength, 0);
  const old = (await meta()).sort((a, b) => a.date - b.date);
  let total = old.reduce((sum, m) => sum + m.bytes, bytes);
  if (old.reduce((sum, m) => sum + (kept.has(m.id) ? m.bytes : 0), bytes) > MAX_BYTES) throw new Error('Stem storage is full.');
  const saved = { ...state.saved };
  for (const m of old) {
    if (total <= MAX_BYTES) break;
    if (kept.has(m.id)) continue;
    await removeStems(m.id);
    delete saved[m.id];
    total -= m.bytes;
  }
  await stemStore(['meta', 'data'], 'readwrite', (tx) => {
    tx.objectStore('data').put({ id, sampleRate: RATE, channels } as StemData);
    tx.objectStore('meta').put({ id, bytes, date: Date.now() } as StemMeta);
  });
  update({ saved: { ...saved, [id]: bytes } });
}

export async function removeStems(id: string) {
  await stemStore(['meta', 'data'], 'readwrite', (tx) => {
    tx.objectStore('data').delete(id);
    tx.objectStore('meta').delete(id);
  });
  const saved = { ...state.saved };
  delete saved[id];
  update({ saved });
}

export async function clearStems() {
  await stemStore(['meta', 'data'], 'readwrite', (tx) => {
    tx.objectStore('data').clear();
    tx.objectStore('meta').clear();
  });
  update({ saved: {} });
}

export const isStemQueued = (trackId: string) => state.queue.includes(trackId);
export const hasSavedStems = (trackId: string) => !!state.saved[trackId];

const loading = new Map<string, Promise<void>>();

/** Reads the saved stems of the song on a deck into the audio engine */
export function loadStems(deck: DeckId, trackId: string): Promise<void> {
  if (audioEngine.hasStems(deck, trackId)) return Promise.resolve();
  const key = deck + trackId;
  let job = loading.get(key);
  if (!job) {
    job = (async () => {
      const data = await stemStore<StemData | undefined>(['data'], 'readonly', (tx) => tx.objectStore('data').get(trackId));
      if (!data) return removeStems(trackId);
      if (audioEngine.getDeck(deck).track?.id !== trackId) return; // another song was loaded meanwhile
      const buffer = audioEngine.getContext().createBuffer(data.channels.length, data.channels[0].length, data.sampleRate);
      data.channels.forEach((channel, i) => {
        const out = buffer.getChannelData(i);
        for (let s = 0; s < channel.length; s++) out[s] = channel[s] / 32767;
      });
      audioEngine.setStemBuffer(deck, trackId, buffer);
    })().finally(() => loading.delete(key));
    loading.set(key, job);
  }
  return job;
}

/** Turns one stem of the song on a deck on or off, reading the saved stems the first time */
export async function toggleStem(deck: DeckId, trackId: string, name: StemName) {
  await loadStems(deck, trackId);
  if (!audioEngine.hasStems(deck, trackId)) return;
  const on = audioEngine.getStemsOn(deck, trackId);
  audioEngine.setStemOn(deck, STEM_NAMES.indexOf(name), !on[STEM_NAMES.indexOf(name)]);
  update({ version: state.version + 1 });
}

/** One press for the buttons on a deck and on a controller. A song without stems is prepared first */
export async function stemAction(deck: DeckId, action: StemAction) {
  const track = audioEngine.getDeck(deck).track;
  if (!track) return;
  await ready;
  if (!state.saved[track.id]) return prepareStems([track], true);
  if (action !== 'acapella' && action !== 'instrumental' && action !== 'vocalEcho' && action !== 'all') return toggleStem(deck, track.id, action);
  await loadStems(deck, track.id);
  if (!audioEngine.hasStems(deck, track.id)) return;
  if (action === 'vocalEcho') audioEngine.vocalEcho(deck);
  else {
    const want = STEM_NAMES.map((name) => action === 'all' || (name === 'vocals') === (action === 'acapella'));
    // Pressing the same button again brings the whole song back
    const same = audioEngine.getStemsOn(deck, track.id).every((on, i) => on === want[i]);
    audioEngine.setStemsOn(deck, same ? [true, true, true, true] : want);
  }
  update({ version: state.version + 1 });
}
