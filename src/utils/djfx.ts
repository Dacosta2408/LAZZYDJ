// DJ FX: sample pads under each deck. The user's own sounds are saved on this computer.
import { useSyncExternalStore } from 'react';
import { audioEngine } from '../audio/audioEngine';
import { SAMPLER_BANKS, triggerSamplerSound } from '../audio/samplerSynth';

export type FxDeck = 'A' | 'B' | 'C' | 'D';
export const FX_DECKS: FxDeck[] = ['A', 'B', 'C', 'D'];
export const MAX_PADS = 16;

export interface UserSound { id: string; name: string }
interface State {
  sounds: UserSound[];
  pads: Record<FxDeck, string[]>;
  volume: Record<FxDeck, number>;
}

const BUILTIN = SAMPLER_BANKS['DJ Sound FX'];
const BUILTIN_IDS = BUILTIN.map((p) => `builtin-${p.id}`);
const KEY = 'lazzydj.djfx';
const DB = 'lazzydj-djfx';

function initial(): State {
  const pads = { A: [...BUILTIN_IDS], B: [...BUILTIN_IDS], C: [...BUILTIN_IDS], D: [...BUILTIN_IDS] };
  const volume = { A: 0.8, B: 0.8, C: 0.8, D: 0.8 };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
    return { sounds: [], pads: { ...pads, ...saved.pads }, volume: { ...volume, ...saved.volume } };
  } catch {
    return { sounds: [], pads, volume };
  }
}

let state = initial();
const listeners = new Set<() => void>();

function update(change: Partial<State>) {
  state = { ...state, ...change };
  try {
    localStorage.setItem(KEY, JSON.stringify({ pads: state.pads, volume: state.volume }));
  } catch {
    // Still applies until the app is closed
  }
  listeners.forEach((l) => l());
}

export const useDjFx = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => state);

export function padInfo(id: string, sounds: UserSound[]) {
  const builtin = BUILTIN[BUILTIN_IDS.indexOf(id)];
  if (builtin) return { name: builtin.name.replace(/^\d+\.\s*/, ''), own: false };
  const sound = sounds.find((s) => s.id === id);
  return sound ? { name: sound.name, own: true } : null;
}

interface Stored { id: string; name: string; file: Blob }

function store<T>(mode: IDBTransactionMode, action: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB, 1);
    open.onupgradeneeded = () => { open.result.createObjectStore('sounds', { keyPath: 'id' }); };
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('sounds', mode);
      const request = action(tx.objectStore('sounds'));
      tx.oncomplete = () => { open.result.close(); resolve(request.result); };
      tx.onabort = () => { open.result.close(); reject(tx.error); };
    };
  });
}

store<Stored[]>('readonly', (s) => s.getAll())
  .then((all) => update({ sounds: all.map(({ id, name }) => ({ id, name })) }))
  .catch((err) => console.error('Could not open the DJ FX sounds:', err));

const buffers = new Map<string, AudioBuffer>();
const outputs: Partial<Record<FxDeck, GainNode>> = {};
const playing: Record<FxDeck, Set<AudioBufferSourceNode>> = { A: new Set(), B: new Set(), C: new Set(), D: new Set() };

function output(deck: FxDeck) {
  let node = outputs[deck];
  if (!node) {
    const ctx = audioEngine.getContext();
    node = ctx.createGain();
    node.gain.value = state.volume[deck];
    // Into the master bus, so the master volume and recording include it
    node.connect(audioEngine.getMasterInput());
    outputs[deck] = node;
  }
  return node;
}

export function setFxVolume(deck: FxDeck, value: number) {
  const volume = Math.max(0, Math.min(1, value));
  outputs[deck]?.gain.setTargetAtTime(volume, outputs[deck]!.context.currentTime, 0.01);
  update({ volume: { ...state.volume, [deck]: volume } });
}

export async function playPad(deck: FxDeck, id: string) {
  const ctx = audioEngine.getContext();
  const out = output(deck);
  const builtin = BUILTIN[BUILTIN_IDS.indexOf(id)];
  if (builtin) return triggerSamplerSound(ctx, builtin, 0.9, out);
  let buffer = buffers.get(id);
  if (!buffer) {
    const saved = await store<Stored | undefined>('readonly', (s) => s.get(id));
    if (!saved) throw new Error('That sound is no longer saved');
    buffer = await ctx.decodeAudioData(await saved.file.arrayBuffer());
    buffers.set(id, buffer);
  }
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.connect(out);
  playing[deck].add(source);
  source.onended = () => { playing[deck].delete(source); source.disconnect(); };
  source.start();
}

export function stopPads(deck: FxDeck) {
  playing[deck].forEach((s) => s.stop());
}

/** Saves sounds from the PC and puts them on the given deck. Returns the names that could not be read. */
export async function addSounds(files: File[], deck: FxDeck) {
  const failed: string[] = [];
  for (const file of files) {
    const id = `sound-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const name = file.name.replace(/\.[^.]+$/, '');
    try {
      buffers.set(id, await audioEngine.getContext().decodeAudioData(await file.arrayBuffer()));
      await store('readwrite', (s) => s.put({ id, name, file }));
    } catch (err) {
      console.error('Could not add the sound:', file.name, err);
      failed.push(file.name);
      continue;
    }
    const pads = state.pads[deck].length < MAX_PADS ? { ...state.pads, [deck]: [...state.pads[deck], id] } : state.pads;
    update({ sounds: [...state.sounds, { id, name }], pads });
  }
  return failed;
}

export function togglePad(deck: FxDeck, id: string) {
  const list = state.pads[deck];
  if (!list.includes(id) && list.length >= MAX_PADS) return;
  update({ pads: { ...state.pads, [deck]: list.includes(id) ? list.filter((x) => x !== id) : [...list, id] } });
}

export function resetPads(deck: FxDeck) {
  update({ pads: { ...state.pads, [deck]: [...BUILTIN_IDS] } });
}

export async function renameSound(id: string, name: string) {
  const saved = await store<Stored | undefined>('readonly', (s) => s.get(id));
  if (saved) await store('readwrite', (s) => s.put({ ...saved, name }));
  update({ sounds: state.sounds.map((s) => (s.id === id ? { id, name } : s)) });
}

export async function deleteSound(id: string) {
  await store('readwrite', (s) => s.delete(id));
  buffers.delete(id);
  const pads = { ...state.pads };
  FX_DECKS.forEach((d) => { pads[d] = pads[d].filter((x) => x !== id); });
  update({ sounds: state.sounds.filter((s) => s.id !== id), pads });
}
