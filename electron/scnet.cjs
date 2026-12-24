// SCNet stem separation: the sound processing around the model (starrytong/SCNet, MIT)
const N = 4096, HOP = 1024, BINS = N / 2 + 1;
const SEGMENT = 485100; // 11 s at 44.1 kHz
const PADDED = 486400;
const FRAMES = 476;
const OVERLAP = SEGMENT >> 2;
const STEP = SEGMENT - OVERLAP;
const SCALE = 1 / Math.sqrt(N);

const cos = new Float64Array(N / 2), sin = new Float64Array(N / 2), rev = new Uint16Array(N);
for (let i = 0; i < N / 2; i++) { cos[i] = Math.cos((2 * Math.PI * i) / N); sin[i] = Math.sin((2 * Math.PI * i) / N); }
for (let i = 0; i < N; i++) { let r = 0; for (let b = 0; b < 12; b++) r |= ((i >> b) & 1) << (11 - b); rev[i] = r; }

function fft(re, im) {
  for (let i = 0; i < N; i++) {
    const j = rev[i];
    if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let size = 2; size <= N; size *= 2) {
    const half = size / 2, step = N / size;
    for (let start = 0; start < N; start += size) {
      for (let k = 0; k < half; k++) {
        const a = start + k, b = a + half, c = cos[k * step], s = sin[k * step];
        const tr = re[b] * c + im[b] * s, ti = im[b] * c - re[b] * s;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
      }
    }
  }
}

const re = new Float64Array(N), im = new Float64Array(N);

// One channel of audio into the model's picture of it (centred, mirrored edges, rectangular window)
function stft(signal, spec, channel) {
  const half = N / 2, length = signal.length;
  const at = (i) => signal[i < 0 ? -i : i >= length ? 2 * length - 2 - i : i];
  for (let t = 0; t < FRAMES; t++) {
    for (let i = 0; i < N; i++) { re[i] = at(t * HOP - half + i); im[i] = 0; }
    fft(re, im);
    for (let f = 0; f < BINS; f++) {
      spec[(channel * 2 * BINS + f) * FRAMES + t] = re[f] * SCALE;
      spec[((channel * 2 + 1) * BINS + f) * FRAMES + t] = im[f] * SCALE;
    }
  }
}

// And back again. `plane` is the first of the two planes (real, imaginary) of one channel of one stem
function istft(spec, plane) {
  const out = new Float32Array(PADDED + N), weight = new Float32Array(PADDED + N);
  for (let t = 0; t < FRAMES; t++) {
    for (let f = 0; f < BINS; f++) {
      re[f] = spec[(plane * BINS + f) * FRAMES + t];
      im[f] = -spec[((plane + 1) * BINS + f) * FRAMES + t]; // conjugate, so the forward FFT inverts
    }
    im[0] = 0; im[N / 2] = 0;
    for (let f = 1; f < N / 2; f++) { re[N - f] = re[f]; im[N - f] = -im[f]; }
    fft(re, im);
    for (let i = 0; i < N; i++) { out[t * HOP + i] += re[i] * SCALE; weight[t * HOP + i] += 1; }
  }
  const result = new Float32Array(SEGMENT);
  for (let i = 0; i < SEGMENT; i++) result[i] = out[i + N / 2] / weight[i + N / 2];
  return result;
}

/** Runs the model on one segment. Returns 8 channels: drums, bass, other, vocals (left, right each) */
async function separateSegment(ort, session, left, right) {
  const spec = new Float32Array(4 * BINS * FRAMES);
  stft(left, spec, 0);
  stft(right, spec, 1);
  // The model expects the picture to be evened out, and its answer scaled back
  let sum = 0;
  for (let i = 0; i < spec.length; i++) sum += spec[i];
  const mean = sum / spec.length;
  let squares = 0;
  for (let i = 0; i < spec.length; i++) squares += (spec[i] - mean) ** 2;
  const std = Math.sqrt(squares / (spec.length - 1));
  for (let i = 0; i < spec.length; i++) spec[i] = (spec[i] - mean) / (1e-5 + std);

  const answer = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', spec, [1, 4, BINS, FRAMES]) });
  const stems = answer[session.outputNames[0]].data;
  for (let i = 0; i < stems.length; i++) stems[i] = stems[i] * std + mean;

  const channels = [];
  for (let c = 0; c < 8; c++) channels.push(istft(stems, c * 2));
  return channels;
}

// The four stems should add back up to the song. If not, the hardware computed it wrong
function checkAnswer(channels, mix) {
  let signal = 0, error = 0;
  for (let i = 0; i < SEGMENT; i++) {
    const sum = channels[0][i] + channels[2][i] + channels[4][i] + channels[6][i];
    signal += mix[i] ** 2;
    error += (sum - mix[i]) ** 2;
  }
  if (signal / SEGMENT > 1e-4 && !(error < signal)) throw new Error('The stems came out garbled.');
}

/**
 * Splits a whole song. `getSession` is asked before every segment, so the caller can move
 * between graphics card and processor. Returns 8 Int16 channels.
 */
async function separate(ort, getSession, left, right, onProgress = () => {}) {
  const length = left.length;
  const starts = [0];
  while (starts[starts.length - 1] + SEGMENT < length) starts.push(starts[starts.length - 1] + STEP);
  const out = Array.from({ length: 8 }, () => new Int16Array(length));
  let tails = null; // end of the previous segment, waiting to be blended
  for (let n = 0; n < starts.length; n++) {
    const start = starts[n];
    const l = new Float32Array(PADDED), r = new Float32Array(PADDED);
    l.set(left.subarray(start, start + SEGMENT));
    r.set(right.subarray(start, start + SEGMENT));
    const channels = await separateSegment(ort, await getSession(), l, r);
    checkAnswer(channels, l);
    const last = n === starts.length - 1;
    for (let c = 0; c < 8; c++) {
      const data = channels[c];
      if (tails) for (let i = 0; i < OVERLAP; i++) { const w = i / OVERLAP; data[i] = data[i] * w + tails[c][i] * (1 - w); }
      const end = Math.min(last ? SEGMENT : STEP, length - start);
      for (let i = 0; i < end; i++) out[c][start + i] = Math.max(-1, Math.min(1, data[i])) * 32767;
    }
    tails = channels.map((data) => data.slice(STEP));
    onProgress((n + 1) / starts.length);
    await new Promise((resolve) => setImmediate(resolve)); // let messages in between segments
  }
  return out;
}

module.exports = { separate };
