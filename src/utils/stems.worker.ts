// Splits one song at a time into drums, bass, other and vocals, away from the screen and the sound
import * as ort from 'onnxruntime-web/webgpu';
import { DemucsProcessor, CONSTANTS } from 'demucs-web';
import { stemStore } from './stemStore';

const post = (message: unknown, transfer: Transferable[] = []) => (self as any).postMessage(message, transfer);
let processor: any = null;
let backend = 'wasm';
let current = '';

async function model(): Promise<ArrayBuffer> {
  const saved = await stemStore<Blob | undefined>(['model'], 'readonly', (tx) => tx.objectStore('model').get('htdemucs'));
  if (saved) return saved.arrayBuffer();

  const response = await fetch(CONSTANTS.DEFAULT_MODEL_URL);
  if (!response.ok || !response.body) throw new Error('The stem model could not be downloaded. Check your internet and try again.');
  const total = Number(response.headers.get('Content-Length')) || 172_000_000;
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.length;
    post({ type: 'progress', id: current, stage: 'download', value: Math.min(1, loaded / total) });
  }
  if (loaded < total * 0.98) throw new Error('The download stopped early. Try again.');
  const blob = new Blob(chunks as BlobPart[]);
  await stemStore(['model'], 'readwrite', (tx) => { tx.objectStore('model').put(blob, 'htdemucs'); });
  return blob.arrayBuffer();
}

async function load() {
  if (processor) return;
  const gpu = (navigator as any).gpu;
  backend = gpu && (await gpu.requestAdapter({ powerPreference: 'high-performance' })) ? 'webgpu' : 'wasm';
  const next = new DemucsProcessor({
    ort,
    sessionOptions: { executionProviders: backend === 'webgpu' ? ['webgpu', 'wasm'] : ['wasm'] },
    onProgress: ({ progress }: { progress: number }) => post({ type: 'progress', id: current, stage: 'separate', value: Math.min(1, progress) }),
  });
  const buffer = await model();
  post({ type: 'progress', id: current, stage: 'start', value: 0 });
  await next.loadModel(buffer);
  processor = next;
}

const toInt16 = (samples: Float32Array) => {
  const out = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) out[i] = Math.max(-1, Math.min(1, samples[i])) * 32767;
  return out;
};

self.onmessage = async (event: MessageEvent<{ id: string; left: Float32Array; right: Float32Array }>) => {
  const { id, left, right } = event.data;
  current = id;
  try {
    await load();
    const stems = await processor.separate(left, right);
    const channels = [stems.drums, stems.bass, stems.other, stems.vocals].flatMap((s: any) => [toInt16(s.left), toInt16(s.right)]);
    post({ type: 'done', id, channels, backend }, channels.map((c) => c.buffer));
  } catch (err) {
    post({ type: 'error', id, message: err instanceof Error ? err.message : String(err) });
  }
};
