// Keeps imported songs on this computer so they are still there after a restart.
import { Track } from '../types';

export interface StoredTrack {
  id: string;
  sig: string;
  track: Omit<Track, 'audioBuffer'>;
  file: Blob;
}

const DB_NAME = 'lazzydj';
const STORE = 'tracks';

export const fileSignature = (file: File) => `${file.name}|${file.size}`;

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = action(tx.objectStore(STORE));
    tx.oncomplete = () => { db.close(); resolve(req.result); };
    tx.onabort = () => { db.close(); reject(tx.error); };
  });
}

const withoutAudio = ({ audioBuffer, ...meta }: Track) => meta;

export const loadStoredTracks = () => run<StoredTrack[]>('readonly', (s) => s.getAll());

export const saveStoredTrack = (track: Track, file: File) =>
  run('readwrite', (s) => s.put({ id: track.id, sig: fileSignature(file), track: withoutAudio(track), file }));

export async function getStoredFile(id: string): Promise<Blob> {
  const saved = await run<StoredTrack | undefined>('readonly', (s) => s.get(id));
  if (!saved) throw new Error('Song is not in the saved library');
  return saved.file;
}

export async function updateStoredTrack(track: Track) {
  const existing = await run<StoredTrack | undefined>('readonly', (s) => s.get(track.id));
  if (existing) await run('readwrite', (s) => s.put({ ...existing, track: withoutAudio(track) }));
}

export const removeStoredTrack = (id: string) => run('readwrite', (s) => s.delete(id));
