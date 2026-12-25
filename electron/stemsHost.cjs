// Stem separation in its own low-priority process, so the screen and the sound are left alone
const os = require('os');
// ONNX Runtime reports usage to Microsoft unless this is set before it loads
process.env.ORT_DISABLE_TELEMETRY = '1';
const ort = require('onnxruntime-node');
const { separate } = require('./scnet.cjs');

try { os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL); } catch {}

const model = process.argv[2];
const sessions = {};
let playing = false;
let gpuFailed = false;

async function session(kind) {
  if (!sessions[kind]) {
    sessions[kind] = await ort.InferenceSession.create(model, kind === 'dml'
      // Optimising must be off: with it, some graphics cards (GTX 1050 Ti) return garbled stems
      ? { executionProviders: ['dml'], graphOptimizationLevel: 'disabled', enableMemPattern: false }
      : { executionProviders: ['cpu'], intraOpNumThreads: Math.max(2, Math.floor(os.cpus().length / 3)) });
  }
  return sessions[kind];
}

// Graphics card while nothing plays; processor while a song plays, so the animations stay smooth
async function pick() {
  if (!playing && !gpuFailed) {
    try { return await session('dml'); } catch (err) { gpuFailed = true; console.error('Stems: graphics card not used:', err.message); }
  }
  return session('cpu');
}

process.parentPort.on('message', async ({ data }) => {
  if (data.type === 'playing') { playing = data.value; return; }
  const { id, left, right } = data;
  const progress = (value) => process.parentPort.postMessage({ type: 'progress', id, value });
  try {
    let channels;
    try {
      channels = await separate(ort, pick, left, right, progress);
    } catch (err) {
      if (gpuFailed) throw err;
      gpuFailed = true; // try once more on the processor
      console.error('Stems: retrying on the processor:', err.message);
      channels = await separate(ort, pick, left, right, progress);
    }
    process.parentPort.postMessage({ type: 'done', id, channels });
  } catch (err) {
    process.parentPort.postMessage({ type: 'error', id, message: String(err.message || err) });
  }
});
