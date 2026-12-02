// ToneMatch encoder front end in plain TypeScript: the twin of tonebench.encoder.LogMel
// (~/Developer/tonematch/bench/tonebench/encoder.py) and the iOS LogMelFrontEnd.swift.
// mono 48 kHz -> RMS-normalize -> STFT 2048 / hop 512, periodic Hann, centered (reflect pad 1024)
// -> power -> 96 triangular HTK-mel bands 30 Hz-20 kHz -> 10*log10(. + 1e-10)
// -> minus the mean over all bands and frames -> / 20. Output is [band][frame], i.e. the C order
// of the model's (1, 1, 96, T) input. No imports, so it runs in the browser and under node.

export const SAMPLE_RATE = 48000;
export const N_FFT = 2048;
export const HOP = 512;
export const N_MELS = 96;
const N_BINS = N_FFT / 2 + 1;
const FMIN = 30;
const FMAX = 20000;

/** The model's frame range (as on iOS): 32..1024 frames. */
export const MIN_SAMPLES = 31 * HOP; // ~0.33 s
export const MAX_SAMPLES = 1024 * HOP - 1; // ~10.9 s
/** The clip the encoder reads: the loudest stretch of this length (as the iOS app does). */
export const CLIP_SECONDS = 10;

/** (N_MELS x N_BINS) row-major, built like encoder.mel_matrix(): float64 maths, stored as float32. */
export const MEL_MATRIX: Float32Array = (() => {
  const hz2mel = (f: number) => 2595 * Math.log10(1 + f / 700);
  const m0 = hz2mel(FMIN);
  const m1 = hz2mel(FMAX);
  const count = N_MELS + 2;
  const step = (m1 - m0) / (count - 1);
  // numpy linspace: start + i * step, last point exactly the stop value
  const pts = Array.from({ length: count }, (_, i) => 700 * (10 ** ((i === count - 1 ? m1 : m0 + i * step) / 2595) - 1));
  const fb = new Float32Array(N_MELS * N_BINS);
  for (let i = 0; i < N_MELS; i++) {
    const lo = pts[i], c = pts[i + 1], hi = pts[i + 2];
    for (let k = 0; k < N_BINS; k++) {
      const f = (k * SAMPLE_RATE) / N_FFT;
      const w = Math.min((f - lo) / (c - lo), (hi - f) / (hi - c));
      if (w > 0) fb[i * N_BINS + k] = w;
    }
  }
  return fb;
})();

// Periodic Hann (torch.hann_window(2048)), float32 like torch.
const WINDOW = Float32Array.from({ length: N_FFT }, (_, n) => 0.5 - 0.5 * Math.cos((2 * Math.PI * n) / N_FFT));

// Radix-2 FFT tables for N_FFT.
const LOG2N = Math.log2(N_FFT);
const BITREV = Uint32Array.from({ length: N_FFT }, (_, i) => {
  let r = 0;
  for (let b = 0; b < LOG2N; b++) r |= ((i >> b) & 1) << (LOG2N - 1 - b);
  return r;
});
const COS = Float64Array.from({ length: N_FFT / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / N_FFT));
const SIN = Float64Array.from({ length: N_FFT / 2 }, (_, i) => -Math.sin((2 * Math.PI * i) / N_FFT));

/** In-place complex FFT of (re, im), length N_FFT. */
function fft(re: Float64Array, im: Float64Array) {
  for (let i = 0; i < N_FFT; i++) {
    const j = BITREV[i];
    if (j > i) {
      let t = re[i]; re[i] = re[j]; re[j] = t;
      t = im[i]; im[i] = im[j]; im[j] = t;
    }
  }
  for (let size = 2; size <= N_FFT; size <<= 1) {
    const half = size >> 1;
    const stride = N_FFT / size;
    for (let start = 0; start < N_FFT; start += size) {
      for (let k = 0; k < half; k++) {
        const wr = COS[k * stride], wi = SIN[k * stride];
        const a = start + k, b = a + half;
        const xr = re[b] * wr - im[b] * wi;
        const xi = re[b] * wi + im[b] * wr;
        re[b] = re[a] - xr; im[b] = im[a] - xi;
        re[a] += xr; im[a] += xi;
      }
    }
  }
}

/**
 * The model input for a mono 48 kHz clip (MIN_SAMPLES..MAX_SAMPLES samples):
 * values [band][frame] (N_MELS x frames), frames = 1 + floor(samples / HOP).
 */
export function logMel(pcm48k: Float32Array): { values: Float32Array; frames: number } {
  const n = pcm48k.length;
  if (n < MIN_SAMPLES || n > MAX_SAMPLES) throw new Error(`clip must be ${MIN_SAMPLES}..${MAX_SAMPLES} samples at 48 kHz, got ${n}`);

  // 1. RMS normalisation: x / max(rms, 1e-6)
  let ss = 0;
  for (let i = 0; i < n; i++) ss += pcm48k[i] * pcm48k[i];
  const rms = Math.max(Math.fround(Math.sqrt(ss / n)), 1e-6);

  // 2. centered STFT with reflect padding (edge sample not repeated)
  const pad = N_FFT / 2;
  const padded = new Float32Array(n + 2 * pad);
  for (let j = 0; j < padded.length; j++) {
    let idx = Math.abs(j - pad);
    if (idx >= n) idx = 2 * (n - 1) - idx;
    padded[j] = pcm48k[idx] / rms;
  }
  const frames = 1 + Math.floor(n / HOP);
  const power = new Float64Array(N_BINS);
  const re = new Float64Array(N_FFT);
  const im = new Float64Array(N_FFT);
  const out = new Float32Array(N_MELS * frames);
  for (let f = 0; f < frames; f++) {
    const off = f * HOP;
    for (let i = 0; i < N_FFT; i++) {
      re[i] = padded[off + i] * WINDOW[i];
      im[i] = 0;
    }
    fft(re, im);
    // 3. power |X|^2
    for (let k = 0; k < N_BINS; k++) power[k] = re[k] * re[k] + im[k] * im[k];
    // 4. mel bands, then 10*log10(. + 1e-10)
    for (let m = 0; m < N_MELS; m++) {
      let acc = 0;
      const row = m * N_BINS;
      for (let k = 0; k < N_BINS; k++) {
        const w = MEL_MATRIX[row + k];
        if (w !== 0) acc += w * power[k];
      }
      out[m * frames + f] = 10 * Math.log10(acc + 1e-10);
    }
  }
  // 5. minus the clip mean over all bands and frames, divided by 20
  let mean = 0;
  for (let i = 0; i < out.length; i++) mean += out[i];
  mean /= out.length;
  for (let i = 0; i < out.length; i++) out[i] = (out[i] - mean) / 20;
  return { values: out, frames };
}

/**
 * Where the loudest CLIP_SECONDS of a mono 48 kHz signal starts (sample index), searched in quarter-second steps
 * (ToneMatcher.listenClip on iOS). 0 when the input is already short enough.
 */
export function loudestStart(pcm48k: Float32Array, seconds = CLIP_SECONDS): number {
  const length = Math.min(pcm48k.length, Math.round(seconds * SAMPLE_RATE));
  if (length >= pcm48k.length) return 0;
  const step = Math.round(0.25 * SAMPLE_RATE);
  const nb = Math.floor(pcm48k.length / step);
  const prefix = new Float64Array(nb + 1);
  for (let b = 0; b < nb; b++) {
    let e = 0;
    for (let i = b * step; i < (b + 1) * step; i++) e += pcm48k[i] * pcm48k[i];
    prefix[b + 1] = prefix[b] + e;
  }
  const blocks = Math.floor(length / step);
  let best = -1, bestStart = 0;
  for (let s = 0; s + blocks <= nb; s++) {
    const e = prefix[s + blocks] - prefix[s];
    if (e > best) { best = e; bestStart = s * step; }
  }
  return bestStart;
}

/** The loudest CLIP_SECONDS of a mono 48 kHz signal (the window loudestStart finds). Returns the input itself when it is already short enough. */
export function loudestClip(pcm48k: Float32Array, seconds = CLIP_SECONDS): Float32Array {
  const length = Math.min(pcm48k.length, Math.round(seconds * SAMPLE_RATE));
  if (length >= pcm48k.length) return pcm48k;
  const start = loudestStart(pcm48k, seconds);
  return pcm48k.subarray(start, start + length);
}
