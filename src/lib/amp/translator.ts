/**
 * Amp translator, ported 1:1 from the ToneHub app:
 * - ToneHub/Gear/AmpTone/ToneStack.swift: ToneGrid, PotTaper, FMV stack (Yeh & Smith, DAFx-06, eq. 1), passive
 *   Baxandall/James stack, RBJ cookbook EQ sections, ToneStackModel and the reference amp.
 * - ToneHub/Gear/AmpTone/AmpTranslator.swift: RefSettings, KnobScale, GainRange, AmpToneProfile, ToneFit,
 *   AmpTranslator.translate / fitTone (grid, Nelder-Mead, snap, polish) / role(forPanelKnob:) / panelRoles.
 * - tools/gen_amp_tone.py: how a gear.json `tone` block becomes a profile (profileFromTone below).
 * One file with no imports and only erasable TypeScript, so scripts/build-amps.mjs can run it under plain Node.
 */

// ---------- ToneGrid ----------
export const GRID_COUNT = 64;
const MIN_HZ = 40, MAX_HZ = 10_000, SAMPLE_RATE = 48_000;
export const FREQS = Array.from({ length: GRID_COUNT }, (_, i) => MIN_HZ * (MAX_HZ / MIN_HZ) ** (i / (GRID_COUNT - 1)));
const OMEGA = FREQS.map((f) => 2 * Math.PI * f);
const COS1 = FREQS.map((f) => Math.cos((2 * Math.PI * f) / SAMPLE_RATE));
const COS2 = FREQS.map((f) => Math.cos((4 * Math.PI * f) / SAMPLE_RATE));
/** Full weight over 100 Hz - 5 kHz, tapering to 0.3 at the grid ends. */
export const WEIGHTS = FREQS.map((f) => {
  if (f < 100) return 0.3 + (0.7 * Math.log(f / MIN_HZ)) / Math.log(100 / MIN_HZ);
  if (f > 5_000) return 0.3 + (0.7 * Math.log(MAX_HZ / f)) / Math.log(MAX_HZ / 5_000);
  return 1;
});

// ---------- knobs and tapers ----------
export type ToneKnob = 'bass' | 'mid' | 'treble' | 'presence' | 'tone_cut';
export const TONE_KNOBS: ToneKnob[] = ['bass', 'mid', 'treble', 'presence', 'tone_cut'];
/** KnobVector: positions 0...1, noon by default. */
export type KnobVector = Record<ToneKnob, number>;
export const noonKnobs = (): KnobVector => ({ bass: 0.5, mid: 0.5, treble: 0.5, presence: 0.5, tone_cut: 0.5 });

export type PotTaper = 'linear' | 'log' | 'reverse_log';
export function taperFraction(t: PotTaper, u: number): number {
  const x = Math.min(Math.max(u, 0), 1);
  if (t === 'log') return (81 ** x - 1) / 80;
  if (t === 'reverse_log') return 1 - (81 ** (1 - x) - 1) / 80;
  return x;
}

// ---------- circuits ----------
export interface FMVComponents { r1: number; r2: number; r3: number; r4: number; c1: number; c2: number; c3: number }
export const BASSMAN_5F6A: FMVComponents = { r1: 250e3, r2: 1e6, r3: 25e3, r4: 56e3, c1: 250e-12, c2: 20e-9, c3: 20e-9 };

/** Yeh & Smith eq. (1): dB at every grid point for treble t, mid m, bass l resistance fractions. */
export function fmvResponse(c: FMVComponents, t: number, m: number, l: number, out: number[]) {
  const { r1: R1, r2: R2, r3: R3, r4: R4, c1: C1, c2: C2, c3: C3 } = c;
  const b1 = t * C1 * R1 + m * C3 * R3 + l * (C1 * R2 + C2 * R2) + (C1 * R3 + C2 * R3);
  const b2 = t * (C1 * C2 * R1 * R4 + C1 * C3 * R1 * R4)
    - m * m * (C1 * C3 * R3 * R3 + C2 * C3 * R3 * R3)
    + m * (C1 * C3 * R1 * R3 + C1 * C3 * R3 * R3 + C2 * C3 * R3 * R3)
    + l * (C1 * C2 * R1 * R2 + C1 * C2 * R2 * R4 + C1 * C3 * R2 * R4)
    + l * m * (C1 * C3 * R2 * R3 + C2 * C3 * R2 * R3)
    + (C1 * C2 * R1 * R3 + C1 * C2 * R3 * R4 + C1 * C3 * R3 * R4);
  const c123 = C1 * C2 * C3;
  const b3 = l * m * (c123 * R1 * R2 * R3 + c123 * R2 * R3 * R4)
    - m * m * (c123 * R1 * R3 * R3 + c123 * R3 * R3 * R4)
    + m * (c123 * R1 * R3 * R3 + c123 * R3 * R3 * R4)
    + t * c123 * R1 * R3 * R4 - t * m * c123 * R1 * R3 * R4
    + t * l * c123 * R1 * R2 * R4;
  const a1 = (C1 * R1 + C1 * R3 + C2 * R3 + C2 * R4 + C3 * R4) + m * C3 * R3 + l * (C1 * R2 + C2 * R2);
  const a2 = m * (C1 * C3 * R1 * R3 - C2 * C3 * R3 * R4 + C1 * C3 * R3 * R3 + C2 * C3 * R3 * R3)
    + l * m * (C1 * C3 * R2 * R3 + C2 * C3 * R2 * R3)
    - m * m * (C1 * C3 * R3 * R3 + C2 * C3 * R3 * R3)
    + l * (C1 * C2 * R2 * R4 + C1 * C2 * R1 * R2 + C1 * C3 * R2 * R4 + C2 * C3 * R2 * R4)
    + (C1 * C2 * R1 * R4 + C1 * C3 * R1 * R4 + C1 * C2 * R3 * R4 + C1 * C2 * R1 * R3 + C1 * C3 * R3 * R4 + C2 * C3 * R3 * R4);
  const a3 = l * m * (c123 * R1 * R2 * R3 + c123 * R2 * R3 * R4)
    - m * m * (c123 * R1 * R3 * R3 + c123 * R3 * R3 * R4)
    + m * (c123 * R3 * R3 * R4 + c123 * R1 * R3 * R3 - c123 * R1 * R3 * R4)
    + l * c123 * R1 * R2 * R4 + c123 * R1 * R3 * R4;
  for (let i = 0; i < GRID_COUNT; i++) {
    const w = OMEGA[i], w2 = w * w, w3 = w2 * w;
    const nr = -b2 * w2, ni = b1 * w - b3 * w3;
    const dr = 1 - a2 * w2, di = a1 * w - a3 * w3;
    const mag2 = (nr * nr + ni * ni) / Math.max(dr * dr + di * di, 1e-300);
    out[i] = 10 * Math.log10(Math.max(mag2, 1e-30));
  }
}

export interface BaxandallComponents { ra: number; rb: number; pb: number; ca: number; cb: number; ct1: number; ct2: number; pt: number; ri: number; rl: number }
export const BAXANDALL_TEXTBOOK: BaxandallComponents = { ra: 100e3, rb: 10e3, pb: 1e6, ca: 10e-9, cb: 100e-9, ct1: 470e-12, ct2: 4.7e-9, pt: 1e6, ri: 22e3, rl: 1e6 };

type Cx = [number, number];
const add = (a: Cx, b: Cx): Cx => [a[0] + b[0], a[1] + b[1]];
const mul = (a: Cx, b: Cx): Cx => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const div = (a: Cx, b: Cx): Cx => { const d = b[0] * b[0] + b[1] * b[1]; return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]; };
const par = (a: Cx, b: Cx): Cx => div(mul(a, b), add(a, b));

/** Passive Baxandall/James stack: Thevenin reduction of each half and a Millman sum into the load. */
export function baxandallResponse(c: BaxandallComponents, b: number, t: number, out: number[]) {
  const rAW = Math.max((1 - b) * c.pb, 1), rWB = Math.max(b * c.pb, 1);
  const rTO = Math.max((1 - t) * c.pt, 1), rOU = Math.max(t * c.pt, 1);
  const one: Cx = [1, 0];
  for (let k = 0; k < GRID_COUNT; k++) {
    const w = OMEGA[k];
    const z1 = par([rAW, 0], [0, -1 / (w * c.ca)]);
    const z2 = par([rWB, 0], [0, -1 / (w * c.cb)]);
    const upper = add([c.ra, 0], z1), lower = add(z2, [c.rb, 0]);
    const vb = div(lower, add(upper, lower));
    const zb = add(par(upper, lower), [c.ri, 0]);
    const zc1: Cx = [0, -1 / (w * c.ct1)], zc2: Cx = [0, -1 / (w * c.ct2)];
    const tUpper = add(zc1, [rTO, 0]), tLower = add([rOU, 0], zc2);
    const vt = div(tLower, add(tUpper, tLower));
    const zt = par(tUpper, tLower);
    const yb = div(one, zb), yt = div(one, zt);
    const v = div(add(mul(vb, yb), mul(vt, yt)), add(add(yb, yt), [1 / c.rl, 0]));
    out[k] = 10 * Math.log10(Math.max(v[0] * v[0] + v[1] * v[1], 1e-30));
  }
}

// ---------- EQ sections ----------
export interface EQSection { knob: ToneKnob; kind: 'low_shelf' | 'high_shelf' | 'peak'; freq: number; minDB: number; maxDB: number; q: number; taper: PotTaper }

/** Adds one RBJ cookbook section's dB at knob position u. */
export function addSection(s: EQSection, u: number, out: number[]) {
  const g = s.minDB + (s.maxDB - s.minDB) * taperFraction(s.taper, u);
  if (Math.abs(g) < 1e-9) return;
  const A = 10 ** (g / 40);
  const w0 = (2 * Math.PI * s.freq) / SAMPLE_RATE;
  const c = Math.cos(w0), sn = Math.sin(w0);
  let b0: number, b1: number, b2: number, a0: number, a1: number, a2: number;
  if (s.kind === 'peak') {
    const al = sn / (2 * s.q);
    [b0, b1, b2] = [1 + al * A, -2 * c, 1 - al * A];
    [a0, a1, a2] = [1 + al / A, -2 * c, 1 - al / A];
  } else {
    const al = (sn / 2) * Math.sqrt((A + 1 / A) * (1 / s.q - 1) + 2);
    const sq = 2 * Math.sqrt(A) * al;
    if (s.kind === 'low_shelf') {
      [b0, b1, b2] = [A * ((A + 1) - (A - 1) * c + sq), 2 * A * ((A - 1) - (A + 1) * c), A * ((A + 1) - (A - 1) * c - sq)];
      [a0, a1, a2] = [(A + 1) + (A - 1) * c + sq, -2 * ((A - 1) + (A + 1) * c), (A + 1) + (A - 1) * c - sq];
    } else {
      [b0, b1, b2] = [A * ((A + 1) + (A - 1) * c + sq), -2 * A * ((A - 1) + (A + 1) * c), A * ((A + 1) + (A - 1) * c - sq)];
      [a0, a1, a2] = [(A + 1) - (A - 1) * c + sq, 2 * ((A - 1) - (A + 1) * c), (A + 1) - (A - 1) * c - sq];
    }
  }
  const bk = b0 * b0 + b1 * b1 + b2 * b2, bc1 = 2 * (b0 * b1 + b1 * b2), bc2 = 2 * b0 * b2;
  const ak = a0 * a0 + a1 * a1 + a2 * a2, ac1 = 2 * (a0 * a1 + a1 * a2), ac2 = 2 * a0 * a2;
  for (let i = 0; i < GRID_COUNT; i++) {
    const num = bk + bc1 * COS1[i] + bc2 * COS2[i];
    const den = ak + ac1 * COS1[i] + ac2 * COS2[i];
    out[i] += 10 * Math.log10(Math.max(num, 1e-30) / Math.max(den, 1e-30));
  }
}

// ---------- stack model ----------
export type Family = 'fender_tmb' | 'marshall_tmb' | 'mesa_tmb' | 'vox_topboost' | 'baxandall' | 'active_eq';
export type Passive = { fmv: FMVComponents } | { baxandall: BaxandallComponents } | null;
export interface ToneStackModel {
  family: Family;
  passive: Passive;
  sections: EQSection[];
  tapers: Partial<Record<ToneKnob, PotTaper>>;
  fixed: Partial<Record<ToneKnob, number>>;
}

/** The knobs this model responds to and the user can turn, in ToneKnob order. */
export function adjustable(m: ToneStackModel): ToneKnob[] {
  const set = new Set<ToneKnob>();
  if (m.passive && 'fmv' in m.passive) ['bass', 'mid', 'treble'].forEach((k) => set.add(k as ToneKnob));
  if (m.passive && 'baxandall' in m.passive) ['bass', 'treble'].forEach((k) => set.add(k as ToneKnob));
  for (const s of m.sections) set.add(s.knob);
  for (const k of Object.keys(m.fixed)) set.delete(k as ToneKnob);
  return TONE_KNOBS.filter((k) => set.has(k));
}

const fraction = (m: ToneStackModel, k: ToneKnob, v: KnobVector) => m.fixed[k] ?? taperFraction(m.tapers[k] ?? 'linear', v[k]);

export function passiveResponse(m: ToneStackModel, v: KnobVector, out: number[]) {
  if (m.passive && 'fmv' in m.passive) fmvResponse(m.passive.fmv, fraction(m, 'treble', v), fraction(m, 'mid', v), fraction(m, 'bass', v), out);
  else if (m.passive && 'baxandall' in m.passive) baxandallResponse(m.passive.baxandall, fraction(m, 'bass', v), fraction(m, 'treble', v), out);
  else out.fill(0);
}
export function addSections(m: ToneStackModel, v: KnobVector, out: number[]) {
  for (const s of m.sections) addSection(s, m.fixed[s.knob] ?? v[s.knob], out);
}
export function response(m: ToneStackModel, v: KnobVector): number[] {
  const out = new Array<number>(GRID_COUNT).fill(0);
  passiveResponse(m, v, out);
  addSections(m, v, out);
  return out;
}

const sec = (knob: ToneKnob, kind: EQSection['kind'], freq: number, minDB: number, maxDB: number, q: number): EQSection => ({ knob, kind, freq, minDB, maxDB, q, taper: 'linear' });
/** ToneHub's reference amp (bench/tonebench/amp.py): the amp the tone model's knobs refer to. */
export const REFERENCE: ToneStackModel = {
  family: 'active_eq', passive: null, tapers: {}, fixed: {},
  sections: [sec('bass', 'low_shelf', 110, -12, 12, 0.8), sec('mid', 'peak', 650, -12, 12, 0.7), sec('treble', 'high_shelf', 2800, -12, 12, 0.8), sec('presence', 'high_shelf', 4500, -8, 8, 0.8)],
};

// ---------- profile (gear.json `tone`, as tools/gen_amp_tone.py reads it) ----------
export type KnobScale = '0-10' | '1-10' | '0-12' | '1-12' | 'clock';
export interface GainRange { channel: string | null; refLow: number; refHigh: number; knobLow: number; knobHigh: number; curve: number }
export interface AmpToneProfile { id: string; model: ToneStackModel; confidence: string; basis: string; scale: KnobScale; gain: GainRange[] }

/** The `tone` block of a gear.json entry, as stored there. */
export interface ToneBlock {
  family: Family; confidence: string; basis: string; scale: KnobScale;
  stack?: Record<string, number> | null;
  eq?: { knob: ToneKnob; type: EQSection['kind']; freq: number; min_db: number; max_db: number; q?: number; taper?: PotTaper }[];
  tapers?: Partial<Record<ToneKnob, PotTaper>>;
  fixed?: Partial<Record<ToneKnob, number>>;
  gain: { channel?: string; ref: [number, number]; knob: [number, number]; curve?: number }[];
}

export function profileFromTone(id: string, t: ToneBlock): AmpToneProfile {
  let passive: Passive = null;
  if (t.stack) passive = t.family === 'baxandall' ? { baxandall: t.stack as unknown as BaxandallComponents } : { fmv: t.stack as unknown as FMVComponents };
  return {
    id, confidence: t.confidence, basis: t.basis, scale: t.scale,
    model: {
      family: t.family, passive, tapers: t.tapers ?? {}, fixed: t.fixed ?? {},
      sections: (t.eq ?? []).map((e) => ({ knob: e.knob, kind: e.type, freq: e.freq, minDB: e.min_db, maxDB: e.max_db, q: e.q ?? 0.7, taper: e.taper ?? 'linear' })),
    },
    gain: t.gain.map((g) => ({ channel: g.channel ?? null, refLow: g.ref[0], refHigh: g.ref[1], knobLow: g.knob[0], knobHigh: g.knob[1], curve: g.curve ?? 1 })),
  };
}

// ---------- dial scales (KnobScale) ----------
const STEPS: Record<KnobScale, number> = { '0-10': 20, '1-10': 18, '0-12': 24, '1-12': 22, clock: 20 };
export const scaleSteps = (s: KnobScale) => STEPS[s];
export const snap = (s: KnobScale, u: number) => Math.round(Math.min(Math.max(u, 0), 1) * STEPS[s]) / STEPS[s];
/** The number shown for rotation u (0...10 for a clock dial). */
export function dialNumber(s: KnobScale, u: number): number {
  const x = snap(s, u);
  switch (s) {
    case '1-10': return Math.round((1 + 9 * x) * 2) / 2;
    case '0-12': return Math.round(12 * x * 2) / 2;
    case '1-12': return Math.round((1 + 11 * x) * 2) / 2;
    default: return Math.round(x * 20) / 2;
  }
}
/** As printed: "6.5", "7", "1:30". */
export function dialText(s: KnobScale, u: number): string {
  const x = snap(s, u);
  if (s === 'clock') {
    const half = Math.round(x * 20);
    let hour = 7 + Math.floor(half / 2);
    if (hour > 12) hour -= 12;
    return `${hour}:${half % 2 === 0 ? '00' : '30'}`;
  }
  const v = dialNumber(s, x);
  return Math.round(v) === v ? String(v) : v.toFixed(1);
}

export const gainKnob = (r: GainRange, g: number) => {
  const span = Math.max(r.refHigh - r.refLow, 1e-6);
  const u = Math.min(Math.max((g - r.refLow) / span, 0), 1);
  return r.knobLow + (r.knobHigh - r.knobLow) * u ** r.curve;
};
const DEFAULT_RANGE: GainRange = { channel: null, refLow: 0, refHigh: 1, knobLow: 0.1, knobHigh: 0.9, curve: 1 };

/** AmpToneProfile.gainRange: the named channel, else the amp-wide range, else the one containing g, else the default. */
export function gainRange(p: AmpToneProfile, channel: string | null, g: number): GainRange {
  if (channel) { const r = p.gain.find((x) => x.channel?.toLowerCase() === channel.toLowerCase()); if (r) return r; }
  return p.gain.find((x) => x.channel === null) ?? p.gain.find((x) => g >= x.refLow && g <= x.refHigh) ?? DEFAULT_RANGE;
}

// ---------- translator ----------
/** The tone model's knobs on the reference amp, 0...1. */
export interface RefSettings { gain: number; bass: number; mid: number; treble: number; presence: number }
export type Role = 'gain' | ToneKnob;
export interface KnobValue { role: Role; position: number; text: string; number: number }
export type Fit = 'close' | 'near' | 'limited';
export const fitFor = (r: number): Fit => (r <= 1.0 ? 'close' : r <= 2.5 ? 'near' : 'limited');
/** ToneFit.hint. */
export const fitHint = (f: Fit) => (f === 'limited' ? 'Closest on this amp' : null);
export interface AmpSettings { profileID: string; channel: string | null; gain: KnobValue; tone: KnobValue[]; residualDB: number; fit: Fit; isDriveChannel: boolean }

export const NOON_PULL = 0.01;

export function residual(curve: number[], target: number[]): number {
  let sw = 0, sd = 0;
  for (let i = 0; i < curve.length; i++) { sw += WEIGHTS[i]; sd += WEIGHTS[i] * (curve[i] - target[i]); }
  const mean = sd / sw;
  let se = 0;
  for (let i = 0; i < curve.length; i++) { const e = curve[i] - target[i] - mean; se += WEIGHTS[i] * e * e; }
  return Math.sqrt(se / sw);
}

/** AmpTranslator.role(forPanelKnob:): what a printed knob name does, or null for one the translation doesn't cover. */
export function roleForPanelKnob(knob: string): Role | null {
  const k = knob.toLowerCase();
  if (k === 'overdrive') return null;
  if (k.includes('distortion')) return null;
  if (k.startsWith('post')) return null;
  if (k.includes('gain') || k.includes('drive') || k === 'pre' || k.includes('pre-amp')) return 'gain';
  if (k.includes('bass') || k === 'low') return 'bass';
  if (k.includes('mid')) return 'mid';
  if (k.includes('treble') || k === 'high') return 'treble';
  if (k.includes('presence')) return 'presence';
  if (k === 'tone cut' || k === 'cut') return 'tone_cut';
  return null;
}
export const panelRoles = (knobs: string[]) => new Set(knobs.map(roleForPanelKnob).filter((r): r is Role => r !== null));

/** Standard Nelder-Mead (reflection 1, expansion 2, contraction 0.5, shrink 0.5). */
export function nelderMead(start: number[], step: number, cost: (x: number[]) => number, maxIterations = 300, tolerance = 1e-7): number[] {
  const n = start.length;
  let simplex = [start.slice()];
  for (let i = 0; i < n; i++) { const p = start.slice(); p[i] = p[i] + (p[i] > 0.5 ? -step : step); simplex.push(p); }
  let values = simplex.map(cost);
  for (let it = 0; it < maxIterations; it++) {
    const order = values.map((_, i) => i).sort((a, b) => values[a] - values[b]);
    simplex = order.map((i) => simplex[i]);
    values = order.map((i) => values[i]);
    if (values[n] - values[0] < tolerance) break;
    const centroid = new Array<number>(n).fill(0);
    for (const p of simplex.slice(0, n)) for (let j = 0; j < n; j++) centroid[j] += p[j] / n;
    const along = (t: number) => centroid.map((c, j) => c + t * (simplex[n][j] - c));
    const reflected = along(-1), fr = cost(reflected);
    if (fr < values[0]) {
      const expanded = along(-2), fe = cost(expanded);
      if (fe < fr) { simplex[n] = expanded; values[n] = fe; } else { simplex[n] = reflected; values[n] = fr; }
    } else if (fr < values[n - 1]) {
      simplex[n] = reflected; values[n] = fr;
    } else {
      const contracted = fr < values[n] ? along(-0.5) : along(0.5);
      const fc = cost(contracted);
      if (fc < Math.min(fr, values[n])) { simplex[n] = contracted; values[n] = fc; }
      else {
        for (let i = 1; i <= n; i++) {
          simplex[i] = simplex[0].map((s0, j) => s0 + 0.5 * (simplex[i][j] - s0));
          values[i] = cost(simplex[i]);
        }
      }
    }
  }
  let best = 0;
  for (let i = 1; i < values.length; i++) if (values[i] < values[best]) best = i;
  return simplex[best].map((x) => Math.min(Math.max(x, 0), 1));
}

export interface ToneFitResult { knobs: ToneKnob[]; positions: KnobVector; residual: number; curve: number[] }

/** AmpTranslator.fitTone: coarse grid, Nelder-Mead from the best 4, snap to the dial, polish one step at a time. */
export function fitTone(target: number[], model: ToneStackModel, scale: KnobScale, only: Set<ToneKnob> | null = null): ToneFitResult {
  const knobs = adjustable(model).filter((k) => !only || only.has(k));
  let buffer = new Array<number>(GRID_COUNT).fill(0);
  const base = noonKnobs();
  const cache = new Map<string, number[]>();
  const passiveKnobs: ToneKnob[] = model.passive ? ['bass', 'mid', 'treble'] : [];
  const evaluate = (v: KnobVector) => {
    const key = passiveKnobs.map((k) => v[k]).join(',');
    const hit = cache.get(key);
    if (hit) buffer = hit.slice();
    else { passiveResponse(model, v, buffer); if (cache.size < 1024) cache.set(key, buffer.slice()); }
    addSections(model, v, buffer);
  };
  const cost = (x: number[]) => {
    const v = { ...base };
    let pull = 0;
    knobs.forEach((k, i) => {
      const u = Math.min(Math.max(x[i], 0), 1);
      v[k] = u;
      pull += (u - 0.5) * (u - 0.5);
      const out = x[i] - u;
      pull += 100 * out * out;
    });
    evaluate(v);
    const r = residual(buffer, target);
    return r * r + NOON_PULL * pull;
  };
  if (!knobs.length) {
    const curve = response(model, base);
    return { knobs: [], positions: base, residual: residual(curve, target), curve };
  }
  const n = knobs.length;
  const levels = n === 1 ? 11 : n === 2 ? 9 : n === 3 ? 5 : 4;
  const starts = 4;
  const noon = new Array<number>(n).fill(0.5);
  let top: { cost: number; x: number[] }[] = [{ cost: cost(noon), x: noon }];
  const idx = new Array<number>(n).fill(0);
  const total = levels ** n;
  for (let t = 0; t < total; t++) {
    const x = idx.map((i) => i / (levels - 1));
    const c = cost(x);
    if (top.length < starts || c < top[top.length - 1].cost) {
      top.push({ cost: c, x });
      top.sort((a, b) => a.cost - b.cost);
      if (top.length > starts) top.pop();
    }
    let d = 0;
    while (d < n) { idx[d]++; if (idx[d] < levels) break; idx[d] = 0; d++; }
  }
  let best = top[0].x, bestCost = Infinity;
  for (const s of top) {
    const x = nelderMead(s.x, 0.5 / (levels - 1) + 0.05, cost);
    const c = cost(x);
    if (c < bestCost) { bestCost = c; best = x; }
  }
  const step = 1 / STEPS[scale];
  let x = best.map((u) => snap(scale, u));
  let cx = cost(x);
  let improved = true, rounds = 0;
  while (improved && rounds < 12) {
    improved = false; rounds++;
    for (let i = 0; i < n; i++) for (const dir of [-1, 1]) {
      const y = x.slice();
      y[i] = Math.min(Math.max(y[i] + dir * step, 0), 1);
      const cy = cost(y);
      if (cy < cx - 1e-12) { x = y; cx = cy; improved = true; }
    }
  }
  knobs.forEach((k, i) => (base[k] = x[i]));
  const curve = response(model, base);
  return { knobs, positions: base, residual: residual(curve, target), curve };
}

/** AmpTranslator.translate (relative voicing, the default): the reference settings on this amp's own circuit and dial. */
export function translate(ref: RefSettings, amp: AmpToneProfile, channel: string | null = null, panel: Set<Role> | null = null): AmpSettings {
  const target = response(REFERENCE, { ...noonKnobs(), bass: ref.bass, mid: ref.mid, treble: ref.treble, presence: ref.presence });
  const noon = response(amp.model, noonKnobs()), refNoon = response(REFERENCE, noonKnobs());
  for (let i = 0; i < target.length; i++) target[i] += noon[i] - refNoon[i];
  const only = panel ? new Set(adjustable(amp.model).filter((k) => panel.has(k))) : null;
  const tone = fitTone(target, amp.model, amp.scale, only);
  const range = gainRange(amp, channel, ref.gain);
  const g = snap(amp.scale, gainKnob(range, ref.gain));
  const value = (role: Role, u: number): KnobValue => ({ role, position: u, text: dialText(amp.scale, u), number: dialNumber(amp.scale, u) });
  const named = amp.gain.filter((r) => r.channel !== null);
  const cleanest = named.length ? named.reduce((a, b) => (b.refLow < a.refLow ? b : a)) : null;
  return {
    profileID: amp.id, channel: range.channel ?? channel, gain: value('gain', g),
    tone: tone.knobs.map((k) => value(k, tone.positions[k])),
    residualDB: tone.residual, fit: fitFor(tone.residual),
    isDriveChannel: range.channel !== null && cleanest !== null && range !== cleanest,
  };
}

// ---------- one song on one amp (ToneMatchModel.matchedAmp, the translated part) ----------
/** ToneMatch's reference knobs for a song, 0-10 as stored in src/data/tone-matches.json. */
export interface ToneMatch { gain: number; bass: number; mid: number; treble: number; presence: number; cabTone?: number; cabResonance?: number; guitar?: boolean }
/** Per panel knob: as printed, and the rotation 0...1 for drawing. */
export interface SongSettings { knobs: Record<string, { text: string; pos: number }>; channel: string | null; residualDB: number; note: string | null }

/** The panel knobs the translation covers, as the dial prints them. With no gain knob on the panel (a Deluxe Reverb),
 *  the Volume knobs carry the gain (ToneMatchModel: gainIsVolume). Cab knobs are not amp knobs and are left out. */
export function songSettings(slug: string, panel: string[], tone: ToneBlock, m: ToneMatch): SongSettings {
  const p = profileFromTone(slug, tone);
  const s = translate({ gain: m.gain / 10, bass: m.bass / 10, mid: m.mid / 10, treble: m.treble / 10, presence: m.presence / 10 }, p, null, panelRoles(panel));
  const gainIsVolume = !panel.some((k) => roleForPanelKnob(k) === 'gain');
  const knobs: SongSettings['knobs'] = {};
  for (const label of panel) {
    const role = gainIsVolume && label.toLowerCase().startsWith('volume') ? 'gain' : roleForPanelKnob(label);
    const v = role === 'gain' ? s.gain : s.tone.find((t) => t.role === role);
    if (v) knobs[label] = { text: v.text, pos: v.position };
  }
  return { knobs, channel: s.channel, residualDB: Math.round(s.residualDB * 100) / 100, note: fitHint(s.fit) };
}
