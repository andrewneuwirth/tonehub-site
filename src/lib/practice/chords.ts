/**
 * Chords, ported from ToneHub/Practice/Train/ChordVoicing.swift (ChordBuilder: spelling, names, guitarShapes, validate,
 * fingers, score) and MusicTheory.swift (ChordQuality, MusicKey.diatonicChord, prefersFlats, noteName). Qualities are
 * data: src/data/chords.json. The app builds its guitar shapes by search, not from a table, so this does too.
 */
import data from '../../data/chords.json';
import { keyTonic, noteName, pcOf, spell, spelled as scaleSpelled, type Spelled } from '../theory';

const mod = (n: number, m: number) => ((n % m) + m) % m;

export type QualityId = keyof typeof data.qualities;
export interface Quality { intervals: number[]; letters: number[]; suffix: string; title: string; minorSpelling?: boolean }
export const QUALITIES = data.qualities as Record<QualityId, Quality>;
export const QUALITY_ORDER = data.ordered as QualityId[];
export const STANDARD = [40, 45, 50, 55, 59, 64]; // Fretboard.standardTuning

/** "m7♭5" for display (the app's suffix uses an ASCII b). */
export const suffixText = (q: QualityId) => QUALITIES[q].suffix.replace('b', '♭');

/** ChordBuilder.rootSpelling: D♭ major but C♯ minor, F♯ dim. */
export const rootSpelling = (pc: number, q: QualityId): Spelled => keyTonic(pc, !!QUALITIES[q].minorSpelling);

/** ChordBuilder.spelled: every tone on its letter (C dim7 is C E♭ G♭ B♭♭). */
export function chordTones(root: number, q: QualityId): Spelled[] {
  const start = rootSpelling(root, q), d = QUALITIES[q];
  return d.intervals.map((iv, i) => spell(start.letter + d.letters[i], pcOf(start) + iv));
}

/** ChordBuilder.name: "E♭m7", "C♯dim7", "Gsus4". */
export const chordName = (root: number, q: QualityId) => noteName(chordTones(root, q)[0]) + suffixText(q);

/** One fret per string (low E first), null = muted. */
export interface ChordShape { frets: (number | null)[]; midis: number[] }
/** "x32010", frets above 9 in brackets. */
export const tab = (s: ChordShape) => s.frets.map((f) => (f === null ? 'x' : f > 9 ? `(${f})` : String(f))).join('');
const bassOf = (s: ChordShape) => Math.min(...s.midis);

/** requiredPitchClasses: every tone, except a perfect 5th may be left out of a four-note chord. */
export function requiredPitchClasses(root: number, q: QualityId): Set<number> {
  let iv = QUALITIES[q].intervals;
  if (iv.length >= 4 && iv.includes(7)) iv = iv.filter((x) => x !== 7);
  return new Set(iv.map((x) => mod(root + x, 12)));
}

/** fingers: two or more notes on the lowest fret share a barre unless an open string sits under it. */
export function fingers(frets: (number | null)[]): number {
  const fretted = frets.flatMap((f, i) => (f !== null && f > 0 ? [[i, f] as const] : []));
  if (!fretted.length) return 0;
  const lo = Math.min(...fretted.map(([, f]) => f));
  const onLowest = fretted.filter(([, f]) => f === lo).map(([i]) => i);
  if (onLowest.length >= 2) {
    const a = Math.min(...onLowest), b = Math.max(...onLowest);
    let openUnder = false;
    for (let i = a; i <= b; i++) if (frets[i] === 0) openUnder = true;
    if (!openUnder) return 1 + fretted.filter(([, f]) => f > lo).length;
  }
  return fretted.length;
}

/** validate: at most four fingers, frets within four, the bass lowest and once, at most one muted string inside. */
export function validate(frets: (number | null)[], tuning: number[], required: Set<number>, bassPC: number, minStrings: number): ChordShape | null {
  const sounded = frets.flatMap((f, i) => (f !== null ? [i] : []));
  if (sounded.length < minStrings) return null;
  const first = sounded[0], last = sounded[sounded.length - 1];
  let internalMutes = 0;
  for (let i = first; i <= last; i++) if (frets[i] === null) internalMutes++;
  if (internalMutes > 1) return null;
  const midis = sounded.map((i) => tuning[i] + frets[i]!);
  const bass = tuning[first] + frets[first]!;
  if (mod(bass, 12) !== bassPC || midis.filter((m) => m <= bass).length !== 1) return null;
  const pcs = new Set(midis.map((m) => mod(m, 12)));
  for (const r of required) if (!pcs.has(r)) return null;
  if (fingers(frets) > 4) return null;
  const fretted = frets.filter((f): f is number => f !== null && f > 0);
  if (fretted.length && Math.max(...fretted) - Math.min(...fretted) > 3) return null;
  return { frets: [...frets], midis };
}

function score(s: ChordShape, nearBass: number): number {
  const sounded = s.frets.filter((f) => f !== null).length;
  const first = s.frets.findIndex((f) => f !== null), last = s.frets.length - 1 - [...s.frets].reverse().findIndex((f) => f !== null);
  let gaps = 0;
  for (let i = first; i <= last; i++) if (s.frets[i] === null) gaps++;
  const fretted = s.frets.filter((f): f is number => f !== null && f > 0);
  const span = fretted.length ? Math.max(...fretted) - Math.min(...fretted) : 0;
  const high = fretted.length ? Math.max(...fretted) : 0;
  return Math.abs(bassOf(s) - nearBass) + gaps * 6 - sounded * 5 + fingers(s.frets) * 2 + span * 2 + Math.floor(high / 3);
}

/** guitarShapes (root position): every playable shape, best first: more strings, fewer gaps, lower, bass near A2. */
export function guitarShapes(root: number, q: QualityId, nearBass = 45, tuning = STANDARD, maxFret = 12): ChordShape[] {
  const r = mod(root, 12), d = QUALITIES[q];
  const tones = new Set(d.intervals.map((x) => mod(r + x, 12)));
  const required = requiredPitchClasses(r, q);
  const bassPC = r; // inversion 0
  const minStrings = q === 'power' ? 2 : 3;
  const found = new Map<string, { shape: ChordShape; score: number }>();
  for (let window = 1; window <= Math.max(1, maxFret - 3); window++) {
    const allowOpen = window <= 2;
    const options = tuning.map((open) => {
      const o: (number | null)[] = [null];
      if (allowOpen && tones.has(mod(open, 12))) o.push(0);
      for (let f = window; f <= window + 3; f++) if (tones.has(mod(open + f, 12))) o.push(f);
      return o;
    });
    const frets: (number | null)[] = tuning.map(() => null);
    const walk = (s: number) => {
      if (s === tuning.length) {
        const shape = validate(frets, tuning, required, bassPC, minStrings);
        if (shape) {
          const key = tab(shape), sc = score(shape, nearBass), prev = found.get(key);
          if (!prev || sc < prev.score) found.set(key, { shape, score: sc });
        }
        return;
      }
      for (const f of options[s]) { frets[s] = f; walk(s + 1); }
      frets[s] = null;
    };
    walk(0);
  }
  return [...found.entries()].sort(([ka, a], [kb, b]) => (a.score !== b.score ? a.score - b.score : ka < kb ? -1 : ka > kb ? 1 : 0)).map(([, v]) => v.shape);
}

// ---------- keys (MusicKey) ----------
export interface Key { root: number; minor: boolean }

/** MusicKey.prefersFlats: F, B♭, E♭... majors and D, G, C... minors. */
export const prefersFlats = (k: Key) => [5, 10, 3, 8, 1, 6].includes(k.minor ? mod(k.root + 3, 12) : mod(k.root, 12));
export const keyName = (k: Key) => `${noteName(keyTonic(k.root, k.minor))} ${k.minor ? 'minor' : 'major'}`;

const MAJOR = [0, 2, 4, 5, 7, 9, 11], MINOR = [0, 2, 3, 5, 7, 8, 10];
/** MusicKey.noteName: by its scale letter when in the scale, else by the key's sharps or flats. */
export function noteInKey(k: Key, pc: number): string {
  const p = mod(pc, 12);
  const hit = scaleSpelled(k.minor ? 'naturalMinor' : 'major', k.root).find((n) => pcOf(n) === p);
  return hit ? noteName(hit) : (prefersFlats(k) ? ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'] : ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'])[p];
}

/** MusicKey.diatonicChord: the triad on each degree (0-based). */
export function diatonicChord(k: Key, degree: number): { root: number; quality: QualityId } {
  const scale = k.minor ? MINOR : MAJOR, d = mod(degree, 7), r = scale[d];
  const third = mod(scale[(d + 2) % 7] - r, 12), fifth = mod(scale[(d + 4) % 7] - r, 12);
  return { root: mod(k.root + r, 12), quality: fifth === 6 ? 'diminished' : third === 4 ? 'major' : 'minor' };
}

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
/** Roman numeral for a diatonic triad: upper case major, lower case minor, ° diminished. */
export function numeral(degree: number, q: QualityId): string {
  const n = ROMAN[degree];
  return q === 'major' ? n : q === 'minor' ? n.toLowerCase() : n.toLowerCase() + '°';
}
