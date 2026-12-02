// The maths around the exported Demucs core (export_demucs.py): HTDemucs._spec/_magnitude and _mask/_ispec
// (torch.stft/istft, n_fft 4096, hop 1024, periodic Hann, normalized, centered with reflect padding), and
// demucs.apply.apply_model's split: 7.8 s segments, 25% overlap, triangular cross-fade. No imports: runs in the
// worker and under node (dsp.test.ts).

export const SR = 44100;
export const NFFT = 4096;
export const HOP = 1024;
export const SEG = 343980; // int(39/5 * 44100), the model's training length
export const FRAMES = Math.ceil(SEG / HOP); // 336
export const BINS = NFFT / 2; // the Nyquist bin is dropped
const PAD = (HOP / 2) * 3;

const WIN = Float64Array.from({ length: NFFT }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / NFFT));
const NORM = 1 / Math.sqrt(NFFT);

// In-place radix-2 complex FFT of size NFFT (sign -1 forward, +1 inverse, unscaled).
const COS = Float64Array.from({ length: NFFT / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / NFFT));
const SIN = Float64Array.from({ length: NFFT / 2 }, (_, i) => Math.sin((2 * Math.PI * i) / NFFT));
const REV = (() => {
  const r = new Uint32Array(NFFT), bits = Math.log2(NFFT);
  for (let i = 0; i < NFFT; i++) { let x = i, y = 0; for (let b = 0; b < bits; b++) { y = (y << 1) | (x & 1); x >>= 1; } r[i] = y; }
  return r;
})();
export function fft(re: Float64Array, im: Float64Array, sign: 1 | -1) {
  for (let i = 0; i < NFFT; i++) {
    const j = REV[i];
    if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let size = 2; size <= NFFT; size *= 2) {
    const half = size / 2, step = NFFT / size;
    for (let s = 0; s < NFFT; s += size) {
      for (let k = 0; k < half; k++) {
        const c = COS[k * step], sn = sign * SIN[k * step];
        const a = s + k, b = a + half;
        const tr = re[b] * c - im[b] * sn, ti = re[b] * sn + im[b] * c;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
      }
    }
  }
}

/** Reflect padding (numpy "reflect", no edge repeat). */
function reflect(x: ArrayLike<number>, left: number, right: number) {
  const n = x.length, out = new Float64Array(n + left + right);
  for (let i = 0; i < out.length; i++) {
    let j = i - left;
    if (j < 0) j = -j;
    if (j >= n) j = 2 * (n - 1) - j;
    out[i] = x[j];
  }
  return out;
}

/** _magnitude(_spec(mix)) for one SEG-long stereo segment: (4, BINS, FRAMES), re/im per channel, C order. */
export function spec(channels: Float32Array[]): Float32Array {
  const out = new Float32Array(4 * BINS * FRAMES);
  const re = new Float64Array(NFFT), im = new Float64Array(NFFT);
  channels.forEach((ch, c) => {
    const x = reflect(reflect(ch, PAD, PAD + FRAMES * HOP - SEG), NFFT / 2, NFFT / 2); // _spec's pad, then torch.stft's center
    for (let t = 0; t < FRAMES; t++) {
      const o = (t + 2) * HOP; // torch's frames 2..2+le
      for (let i = 0; i < NFFT; i++) { re[i] = x[o + i] * WIN[i]; im[i] = 0; }
      fft(re, im, -1);
      const r0 = (2 * c) * BINS * FRAMES, i0 = (2 * c + 1) * BINS * FRAMES;
      for (let f = 0; f < BINS; f++) { out[r0 + f * FRAMES + t] = re[f] * NORM; out[i0 + f * FRAMES + t] = im[f] * NORM; }
    }
  });
  return out;
}

/** _ispec of the model's guitar spectrogram (4, BINS, FRAMES) plus its time branch `wave` (2, SEG): the segment's guitar. */
export function ispec(s: Float32Array, wave: Float32Array): Float32Array[] {
  const n = HOP * (FRAMES + 3) + NFFT;
  const env = new Float64Array(n);
  for (let t = 0; t < FRAMES + 4; t++) for (let i = 0; i < NFFT; i++) env[t * HOP + i] += WIN[i] * WIN[i];
  const re = new Float64Array(NFFT), im = new Float64Array(NFFT);
  return [0, 1].map((c) => {
    const y = new Float64Array(n);
    const r0 = (2 * c) * BINS * FRAMES, i0 = (2 * c + 1) * BINS * FRAMES;
    for (let t = 0; t < FRAMES; t++) {
      // irfft: bins 0..BINS-1 from the model, Nyquist 0, the rest the conjugate mirror.
      re.fill(0); im.fill(0);
      for (let f = 0; f < BINS; f++) { re[f] = s[r0 + f * FRAMES + t]; im[f] = s[i0 + f * FRAMES + t]; }
      im[0] = 0;
      for (let f = 1; f < BINS; f++) { re[NFFT - f] = re[f]; im[NFFT - f] = -im[f]; }
      fft(re, im, 1);
      const o = (t + 2) * HOP, g = Math.sqrt(NFFT) / NFFT;
      for (let i = 0; i < NFFT; i++) y[o + i] += re[i] * g * WIN[i];
    }
    const out = new Float32Array(SEG), w = wave.subarray(c * SEG, (c + 1) * SEG);
    for (let i = 0; i < SEG; i++) { const k = NFFT / 2 + PAD + i; out[i] = y[k] / env[k] + w[i]; }
    return out;
  });
}

/** apply_model's split for `length` samples: segment offsets and the triangular weight. */
export function plan(length: number) {
  const stride = Math.floor(0.75 * SEG);
  const offsets: number[] = [];
  for (let o = 0; o < length; o += stride) offsets.push(o);
  const half = Math.floor(SEG / 2), weight = new Float32Array(SEG);
  for (let i = 0; i < half; i++) weight[i] = (i + 1) / half;
  for (let i = half; i < SEG; i++) weight[i] = (SEG - i) / half;
  return { offsets, weight };
}

/** TensorChunk.padded: the SEG-long input around [offset, offset + len), centered, zeros past the clip's ends. */
export function padded(x: Float32Array, offset: number, len: number): Float32Array {
  const delta = SEG - len, start = offset - Math.floor(delta / 2), out = new Float32Array(SEG);
  const a = Math.max(0, start), b = Math.min(x.length, start + SEG);
  out.set(x.subarray(a, b), a - start);
  return out;
}

/**
 * Overlap-add of the segments' outputs, as apply_model does. add() takes the model's SEG-long output for segment k;
 * final() is how many samples from the start are finished (no later segment touches them).
 */
export class Stitch {
  readonly out: Float32Array[];
  private sum: Float32Array;
  private k = 0;
  constructor(readonly length: number, readonly channels = 2, private p = plan(length)) {
    this.out = Array.from({ length: channels }, () => new Float32Array(length));
    this.sum = new Float32Array(length);
  }
  get count() { return this.p.offsets.length; }
  get offsets() { return this.p.offsets; }
  add(seg: Float32Array[]) {
    const o = this.p.offsets[this.k++], len = Math.min(SEG, this.length - o), trim = Math.floor((SEG - len) / 2);
    for (let i = 0; i < len; i++) {
      const w = this.p.weight[i];
      this.sum[o + i] += w;
      for (let c = 0; c < this.channels; c++) this.out[c][o + i] += w * seg[c][trim + i];
    }
  }
  /** Finished samples, normalized by the summed weight. */
  final(): Float32Array[] {
    const end = this.k >= this.count ? this.length : this.p.offsets[this.k];
    return this.out.map((ch) => { const y = ch.slice(0, end); for (let i = 0; i < end; i++) y[i] /= this.sum[i]; return y; });
  }
}

/** 16-bit PCM WAV of 1 or 2 channels. */
export function wav(channels: Float32Array[], rate: number): Blob {
  const n = channels[0].length, nc = channels.length, buf = new ArrayBuffer(44 + n * nc * 2), v = new DataView(buf);
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + n * nc * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, nc, true); v.setUint32(24, rate, true);
  v.setUint32(28, rate * nc * 2, true); v.setUint16(32, nc * 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, n * nc * 2, true);
  for (let i = 0, o = 44; i < n; i++) for (let c = 0; c < nc; c++, o += 2) {
    const s = Math.max(-1, Math.min(1, channels[c][i]));
    v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buf], { type: 'audio/wav' });
}
