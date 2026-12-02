/**
 * The app's practice voices as pure functions (no Web Audio here, so they run in tests):
 * - renderNotes: ToneHub/Practice/Synth/GTRSynth.cpp (gtr_synth_render, karplusStrong): a Karplus-Strong string with a
 *   first-order allpass for exact tuning, a darkened noise burst minus a pick-position comb, a DC blocker and a 60 ms
 *   release. Plus PracticeSynth.swift (events for a4, notesClip: one buffer per note group, normalized to 0.85 peak).
 * - renderClick: the metronome click from ToneHub/Practice/Engine/GTRPracticeEngine.cpp (struct Click): up to two sine
 *   partials and a first-differenced noise burst under one exponential envelope.
 */

/** A note to pluck (EarTraining.swift TimedNote). */
export interface TimedNote { time: number; midi: number; duration: number; velocity?: number }

/** xorshift32, one per event (GTRSynth.cpp Noise). */
class Noise {
  state: number;
  constructor(seed: number) { this.state = (seed >>> 0) === 0 ? 0x9e3779b9 : seed >>> 0; }
  next(): number {
    let s = this.state;
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    this.state = s;
    return s * (2 / 4294967296) - 1;
  }
}

const clamp = (x: number, lo: number, hi: number) => Math.min(Math.max(x, lo), hi);
const midiToHz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** GTRSynth.cpp karplusStrong: adds one string into `out` from `start`. */
function karplusStrong(out: Float32Array, start: number, rate: number, frequency: number, length: number, holdSeconds: number,
  gain: number, brightness: number, t60: number, noise: Noise) {
  const period = rate / clamp(frequency, 20, rate / 4);
  let n = Math.floor(period - 0.5);
  let frac = period - 0.5 - n;
  if (frac < 0.1) { n -= 1; frac += 1; }
  n = Math.max(2, n);
  const c = (1 - frac) / (1 + frac);
  const loss = 0.001 ** (1 / (frequency * Math.max(0.05, t60)));

  const line = new Float32Array(n), burst = new Float32Array(n);
  const a = 0.15 + 0.75 * (1 - clamp(brightness, 0, 1));
  let z = 0;
  for (let i = 0; i < n; i++) { z = (1 - a) * noise.next() + a * z; burst[i] = z; }
  const pick = Math.max(1, Math.floor(n * 0.13));
  let mean = 0;
  for (let i = 0; i < n; i++) { const v = burst[i] - (i >= pick ? burst[i - pick] : 0); line[i] = v; mean += v; }
  mean /= n;
  let peak = 1e-6;
  for (let i = 0; i < n; i++) { line[i] -= mean; peak = Math.max(peak, Math.abs(line[i])); }
  for (let i = 0; i < n; i++) line[i] /= peak;

  const total = Math.floor(length * rate), hold = Math.floor(holdSeconds * rate), release = Math.floor(0.06 * rate);
  let idx = 0, prev = 0, apX = 0, apY = 0, dcX = 0, dcY = 0;
  for (let k = 0; k < total; k++) {
    const x = line[idx];
    const avg = 0.5 * (x + prev);
    prev = x;
    const ap = c * avg + apX - c * apY;
    apX = avg; apY = ap;
    line[idx] = loss * ap;
    if (++idx === n) idx = 0;
    const y = x - dcX + 0.995 * dcY; // DC blocker
    dcX = x; dcY = y;
    let env = 1;
    if (k > hold) env = Math.max(0, 1 - (k - hold) / Math.max(1, release));
    if (env <= 0) break;
    const i = start + k;
    if (i >= out.length) break;
    if (i >= 0) out[i] += gain * env * y;
  }
}

/** gtr_synth_tail_seconds: the pluck rings 60 ms past its hold. */
export const tailSeconds = (duration: number) => duration + 0.06;

/** gtr_synth_render without wrap: every note into one buffer. Returns the buffer and its peak. */
export function renderNotes(notes: TimedNote[], sampleRate: number, frames: number, seed: number): { out: Float32Array; peak: number } {
  const out = new Float32Array(Math.max(0, frames));
  notes.forEach((e, i) => {
    const start = Math.round(Math.max(0, e.time) * sampleRate);
    if (start >= frames) return;
    const noise = new Noise((seed ^ Math.imul(0x9e3779b9, i + 1)) >>> 0);
    const vel = clamp(e.velocity ?? 0.8, 0, 1);
    const hold = Math.max(0.02, e.duration);
    // Higher strings decay faster, like real ones.
    karplusStrong(out, start, sampleRate, midiToHz(e.midi), hold + 0.06, hold, 0.5 * vel, 0.4 + 0.5 * vel,
      clamp(4 - (e.midi - 40) * 0.05, 1.2, 4), noise);
  });
  let peak = 0;
  for (let i = 0; i < out.length; i++) peak = Math.max(peak, Math.abs(out[i]));
  return { out, peak };
}

/** PracticeSynth.notesClip: a one-shot buffer of plucked notes, tuned to `a4`, normalized to `target` peak. */
export function notesClip(notes: TimedNote[], sampleRate: number, a4 = 440, target = 0.85): Float32Array | null {
  if (!notes.length) return null;
  const shift = 12 * Math.log2(a4 / 440);
  const events = notes.map((n) => ({ ...n, midi: n.midi + shift }));
  const end = Math.max(...events.map((e) => e.time + tailSeconds(e.duration)));
  const seed = (Math.imul(notes.length, 7919) + Math.round(notes[0].midi)) >>> 0;
  const { out, peak } = renderNotes(events, sampleRate, Math.floor((end + 0.05) * sampleRate), seed);
  if (peak > 0) { const g = target / peak; for (let i = 0; i < out.length; i++) out[i] *= g; }
  return out;
}

/** EarTraining.swift ChordQuestion.strum: low to high, 22 ms apart, velocity 0.7. */
export const strumNotes = (midis: number[], time = 0, duration = 2.2): TimedNote[] =>
  midis.map((m, i) => ({ time: time + i * 0.022, midi: m, duration: duration - i * 0.022, velocity: 0.7 }));

// ---------- the metronome click ----------

/** GTRClickSound: 0 classic (beep), 1 wood, 2 soft, 3 tick. */
export type ClickSound = 0 | 1 | 2 | 3;
/** ClickLevel: a subdivision, a beat, an accented beat. */
export type ClickLevel = 'sub' | 'normal' | 'accent';

/** GTRPracticeEngine.cpp Click.trigger + next, rendered to a buffer. */
export function renderClick(sound: ClickSound, level: ClickLevel, sampleRate: number, seed = 0x9e3779b9): Float32Array {
  const accent = level === 'accent';
  const gain = accent ? 1 : level === 'normal' ? 0.75 : 0.45;
  let f1 = 0, f2 = 0, tau = 0.01, length = 0.04, a2 = 0, noise = 0;
  switch (sound) {
    case 1: f1 = accent ? 1250 : 950; f2 = f1 * 2.43; a2 = 0.45; noise = 0.12; tau = 0.007; length = 0.035; break; // wood
    case 2: f1 = accent ? 880 : 660; f2 = f1 * 2; a2 = 0.12; tau = 0.018; length = 0.06; break; // soft
    case 3: f1 = accent ? 3200 : 4200; noise = 0.9; tau = accent ? 0.006 : 0.003; length = 0.025; break; // tick
    default: f1 = accent ? 2000 : 1200; // classic
  }
  const TWO_PI = 2 * Math.PI;
  const inc1 = TWO_PI * f1 / sampleRate, inc2 = TWO_PI * f2 / sampleRate;
  const amp1 = gain * (sound === 3 ? 0.4 : 1), amp2 = gain * a2, noiseAmp = gain * noise;
  const decay = Math.exp(-1 / (tau * sampleRate));
  const out = new Float32Array(Math.floor(length * sampleRate));
  let p1 = 0, p2 = 0, env = 1, last = 0, rng = seed >>> 0;
  for (let i = 0; i < out.length; i++) {
    p1 += inc1; if (p1 > TWO_PI) p1 -= TWO_PI;
    let s = amp1 * Math.sin(p1);
    if (amp2 !== 0) { p2 += inc2; if (p2 > TWO_PI) p2 -= TWO_PI; s += amp2 * Math.sin(p2); }
    if (noiseAmp !== 0) {
      rng ^= rng << 13; rng >>>= 0; rng ^= rng >>> 17; rng ^= rng << 5; rng >>>= 0;
      const white = (rng | 0) / 2147483648;
      s += noiseAmp * 0.5 * (white - last); // first difference: a bright, dry hiss
      last = white;
    }
    out[i] = s * env;
    env *= decay;
  }
  return out;
}
