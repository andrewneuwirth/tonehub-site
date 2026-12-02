/**
 * YIN pitch detector, ported line for line from ToneHub/Practice/Tuner/PitchDetector.swift (de Cheveigné and Kawahara,
 * JASA 2002): DC removal, an RBJ Butterworth low-pass well above the top note, the difference function from a prefix
 * sum of squares, the cumulative mean normalized difference, the first dip under 0.12 (else the global minimum under
 * 0.35), and parabolic interpolation on the raw difference. vDSP calls became plain loops.
 */

export interface PitchEstimate { frequency: number; clarity: number; rms: number }

export const GUITAR_MIN_FREQUENCY = 50;
/** Below a 5-string bass's low B (B0, 30.9 Hz). */
export const BASS_MIN_FREQUENCY = 28;

export class PitchDetector {
  readonly minLag: number;
  readonly maxLag: number;
  readonly windowSize: number;
  readonly leadIn: number;
  threshold = 0.12;
  /** -75 dBFS. */
  silenceRMS = 0.00018;
  fallbackThreshold = 0.35;
  private readonly lp: [number, number, number, number, number];
  private readonly x: Float64Array;
  private readonly prefix: Float64Array;
  private readonly cmnd: Float64Array;
  private readonly diff: Float64Array;

  constructor(readonly sampleRate: number, readonly minFrequency = GUITAR_MIN_FREQUENCY, maxFrequency = 1400, windowSize?: number) {
    this.maxLag = Math.ceil(sampleRate / minFrequency) + 2;
    this.minLag = Math.max(2, Math.floor(sampleRate / maxFrequency));
    const defaultWindow = Math.round(0.0427 * sampleRate); // 2048 at 48 kHz
    this.windowSize = Math.max(windowSize ?? defaultWindow, 2 * this.maxLag);
    this.leadIn = Math.ceil(0.005 * sampleRate); // 5 ms
    const cutoff = Math.min(0.45 * sampleRate, Math.max(2000, 1.5 * maxFrequency));
    const w0 = (2 * Math.PI * cutoff) / sampleRate, alpha = Math.sin(w0) / (2 * 0.7071067811865476), a0 = 1 + alpha;
    this.lp = [(1 - Math.cos(w0)) / 2 / a0, (1 - Math.cos(w0)) / a0, (1 - Math.cos(w0)) / 2 / a0, (-2 * Math.cos(w0)) / a0, (1 - alpha) / a0];
    const n = this.windowSize + this.maxLag;
    this.x = new Float64Array(n);
    this.prefix = new Float64Array(n + 1);
    this.cmnd = new Float64Array(this.maxLag + 2);
    this.diff = new Float64Array(this.maxLag + 2);
  }

  /** Samples needed per call: lead-in + W + maxLag. */
  get requiredSamples() { return this.leadIn + this.windowSize + this.maxLag; }

  /** The pitch of the newest `requiredSamples` of `samples`; null for silence, too few samples, or no clear period. */
  detect(samples: ArrayLike<number>): PitchEstimate | null {
    const total = this.requiredSamples, w = this.windowSize, maxLag = this.maxLag, n = w + maxLag;
    if (samples.length < total) return null;
    const off = samples.length - total;

    // Remove DC, low-pass (vDSP_deq22 with two zero history samples), drop the lead-in.
    let mean = 0;
    for (let i = 0; i < total; i++) mean += samples[off + i];
    mean /= total;
    const [b0, b1, b2, a1, a2] = this.lp;
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    const x = this.x;
    for (let i = 0; i < total; i++) {
      const xi = samples[off + i] - mean;
      const y = b0 * xi + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      x2 = x1; x1 = xi; y2 = y1; y1 = y;
      if (i >= this.leadIn) x[i - this.leadIn] = y;
    }
    let m2 = 0;
    for (let i = 0; i < n; i++) m2 += x[i];
    m2 /= n;
    for (let i = 0; i < n; i++) x[i] -= m2;

    const prefix = this.prefix;
    prefix[0] = 0;
    for (let i = 0; i < n; i++) prefix[i + 1] = prefix[i] + x[i] * x[i];
    const windowEnergy = prefix[w];
    const rms = Math.sqrt(windowEnergy / w);
    if (rms < this.silenceRMS) return null;

    // d(tau) = e(0) + e(tau) - 2 r(tau); d'(tau) = d(tau) * tau / sum_{k<=tau} d(k) (YIN steps 2-3).
    const cmnd = this.cmnd, diff = this.diff;
    cmnd[0] = 1;
    let running = 0;
    for (let tau = 1; tau <= maxLag; tau++) {
      let r = 0;
      for (let j = 0; j < w; j++) r += x[j] * x[j + tau];
      const d = Math.max(0, windowEnergy + (prefix[tau + w] - prefix[tau]) - 2 * r);
      diff[tau] = d;
      running += d;
      cmnd[tau] = running > 0 ? (d * tau) / running : 1;
    }

    // YIN step 4: the first dip below the threshold, followed down to its local minimum.
    let chosen = -1;
    for (let tau = this.minLag; tau < maxLag; tau++) {
      if (cmnd[tau] < this.threshold) {
        while (tau + 1 < maxLag && cmnd[tau + 1] < cmnd[tau]) tau++;
        chosen = tau;
        break;
      }
    }
    if (chosen < 0) {
      let best = this.minLag;
      for (let t = this.minLag; t < maxLag; t++) if (cmnd[t] < cmnd[best]) best = t;
      if (cmnd[best] >= this.fallbackThreshold) return null;
      chosen = best;
    }
    // A pick on the last lag is not a dip: the period is longer than the lag range.
    if (chosen >= maxLag - 1) return null;

    // YIN step 5: parabolic interpolation on the raw difference.
    let period = chosen;
    if (chosen > 1 && chosen < maxLag) {
      const a = diff[chosen - 1], b = diff[chosen], c = diff[chosen + 1];
      const den = a - 2 * b + c;
      if (den > 0) {
        const shift = (0.5 * (a - c)) / den;
        if (Math.abs(shift) < 1) period += shift;
      }
    }
    if (period <= 0) return null;
    return { frequency: this.sampleRate / period, clarity: Math.max(0, 1 - cmnd[chosen]), rms };
  }
}

/**
 * What the tuner does with each estimate (PracticeController.handle): ignore unclear ones (clarity < 0.8), hold the last
 * reading for 0.6 s of silence, take the median of the last five, and hold back an estimate more than 80 cents from it
 * (an octave error on a pick attack) unless three in a row agree (a new note).
 */
export class PitchSmoother {
  private recent: number[] = [];
  private outliers: number[] = [];
  private lastPitchTime = -Infinity;

  /** The smoothed frequency, null when there is nothing to show, or undefined to keep showing the last one. */
  push(estimate: PitchEstimate | null, now: number): number | null | undefined {
    if (!estimate || estimate.clarity < 0.8) {
      if (now - this.lastPitchTime > 0.6) { this.recent = []; this.outliers = []; return null; }
      return undefined;
    }
    this.lastPitchTime = now;
    const current = median(this.recent);
    if (current !== null && Math.abs(1200 * Math.log2(estimate.frequency / current)) > 80) {
      this.outliers.push(estimate.frequency);
      if (this.outliers.length < 3) return undefined;
      this.recent = this.outliers;
      this.outliers = [];
    } else {
      this.outliers = [];
      this.recent.push(estimate.frequency);
      if (this.recent.length > 5) this.recent.shift();
    }
    return median(this.recent);
  }
}

const median = (v: number[]) => (v.length ? [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)] : null);
