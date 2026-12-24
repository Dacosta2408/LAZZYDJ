// Stems and the stem model, saved on this computer (used by the app and its stem worker)
export const STEM_DB = 'lazzydj-stems';
export type StemTable = 'meta' | 'data' | 'model';

export interface StemMeta { id: string; bytes: number; date: number }
export interface StemData { id: string; sampleRate: number; channels: Int16Array[] }

export function stemStore<T>(tables: StemTable[], mode: IDBTransactionMode, action: (tx: IDBTransaction) => IDBRequest<T> | void): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(STEM_DB, 1);
    open.onupgradeneeded = () => {
      open.result.createObjectStore('meta', { keyPath: 'id' });
      open.result.createObjectStore('data', { keyPath: 'id' });
      open.result.createObjectStore('model');
    };
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction(tables, mode);
      const request = action(tx);
      tx.oncomplete = () => { open.result.close(); resolve((request ? request.result : undefined) as T); };
      tx.onabort = () => { open.result.close(); reject(tx.error); };
    };
  });
}
