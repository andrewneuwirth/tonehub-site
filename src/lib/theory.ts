/**
 * Scale theory for the scale pages and "What to solo with", ported from the app:
 * ToneHub/Practice/Train/MusicTheory.swift (ScaleShape, Fretboard.notes/positions/soloShapes, diatonicChord) and
 * NoteSpelling.swift (letter spelling: D minor has B♭ never A♯, G♭ major has C♭, the A blues ♭5 is E♭).
 * Pure functions, no I/O; tested in theory.test.ts.
 */

export type ShapeId = 'majorPentatonic' | 'minorPentatonic' | 'blues' | 'major' | 'naturalMinor' | 'dorian' | 'mixolydian';

interface ShapeDef {
  slug: string; title: string; intervals: number[];
  /** Letter steps above the root, one per interval (NoteSpelling.swift letterSteps). */
  letters: number[];
  minor: boolean;
  /** A mode's place in its parent major scale: semitones, letters. */
  mode?: [number, number];
}

export const SHAPES: Record<ShapeId, ShapeDef> = {
  majorPentatonic: { slug: 'major-pentatonic', title: 'major pentatonic', intervals: [0, 2, 4, 7, 9], letters: [0, 1, 2, 4, 5], minor: false },
  minorPentatonic: { slug: 'minor-pentatonic', title: 'minor pentatonic', intervals: [0, 3, 5, 7, 10], letters: [0, 2, 3, 4, 6], minor: true },
  blues: { slug: 'blues', title: 'blues', intervals: [0, 3, 5, 6, 7, 10], letters: [0, 2, 3, 4, 4, 6], minor: true },
  major: { slug: 'major', title: 'major', intervals: [0, 2, 4, 5, 7, 9, 11], letters: [0, 1, 2, 3, 4, 5, 6], minor: false },
  naturalMinor: { slug: 'natural-minor', title: 'natural minor', intervals: [0, 2, 3, 5, 7, 8, 10], letters: [0, 1, 2, 3, 4, 5, 6], minor: true },
  dorian: { slug: 'dorian', title: 'Dorian', intervals: [0, 2, 3, 5, 7, 9, 10], letters: [0, 1, 2, 3, 4, 5, 6], minor: true, mode: [2, 1] },
  mixolydian: { slug: 'mixolydian', title: 'Mixolydian', intervals: [0, 2, 4, 5, 7, 9, 10], letters: [0, 1, 2, 3, 4, 5, 6], minor: false, mode: [7, 4] },
};
export const SHAPE_IDS = Object.keys(SHAPES) as ShapeId[];

const mod = (n: number, m: number) => ((n % m) + m) % m;

// ---------- spelling ----------
const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const NATURALS = [0, 2, 4, 5, 7, 9, 11];

export interface Spelled { letter: number; acc: number }

/** `pc` written on `letter`, with whatever accidental that takes. */
export function spell(letter: number, pc: number): Spelled {
  const l = mod(letter, 7);
  let a = mod(pc - NATURALS[l], 12);
  if (a > 6) a -= 12;
  return { letter: l, acc: a };
}
export const pcOf = (n: Spelled) => mod(NATURALS[n.letter] + n.acc, 12);
export const noteName = (n: Spelled) => LETTERS[n.letter] + (n.acc > 0 ? '♯' : '♭').repeat(Math.abs(n.acc));
const up = (n: Spelled, semis: number, letters: number) => spell(n.letter + letters, pcOf(n) + semis);

/** A key's tonic as it is written: D♭ E♭ G♭ A♭ B♭ majors; C♯ E♭ F♯ G♯ B♭ minors (MusicKey.tonic). */
export function keyTonic(root: number, minor: boolean): Spelled {
  const letters = minor ? [0, 0, 1, 2, 2, 3, 3, 4, 4, 5, 6, 6] : [0, 1, 1, 2, 2, 3, 4, 4, 5, 5, 6, 6];
  const r = mod(root, 12);
  return spell(letters[r], r);
}

/** The root as this shape's key writes it; a mode takes its parent major's spelling (F♯ Dorian from E). */
export function shapeTonic(shape: ShapeId, root: number): Spelled {
  const d = SHAPES[shape];
  if (d.mode) return up(keyTonic(root - d.mode[0], false), d.mode[0], d.mode[1]);
  return keyTonic(root, d.minor);
}

/** Every note of the shape on `root`, spelled, in interval order. */
export function spelled(shape: ShapeId, root: number): Spelled[] {
  const start = shapeTonic(shape, root), d = SHAPES[shape];
  const out = d.intervals.map((iv, i) => up(start, iv, d.letters[i]));
  // The blues ♭5 as a guitarist reads it: A not B𝄫 (E♭ blues), E not F♭ (B♭ blues).
  if (shape === 'blues' && out[3].acc !== 0 && NATURALS.includes(pcOf(out[3]))) out[3] = spell(NATURALS.indexOf(pcOf(out[3])), pcOf(out[3]));
  return out;
}

const MAJOR = SHAPES.major.intervals;
/** Degree label by letter: "R", "♭3", "♭5", "♯4". */
export function degreeLabel(shape: ShapeId, semis: number): string {
  const s = mod(semis, 12), d = SHAPES[shape];
  const i = d.intervals.indexOf(s);
  if (i < 0) return ['R', '♭2', '2', '♭3', '3', '4', '♭5', '5', '♭6', '6', '♭7', '7'][s];
  if (i === 0) return 'R';
  const step = d.letters[i];
  let off = s - MAJOR[step];
  if (off > 6) off -= 12;
  if (off < -6) off += 12;
  return (off > 0 ? '♯' : '♭').repeat(Math.abs(off)) + String(step + 1);
}

const INTERVAL_NAMES: Record<string, string> = {
  R: 'Root', '♭2': 'Minor 2nd', '2': 'Major 2nd', '♭3': 'Minor 3rd', '3': 'Major 3rd', '4': 'Perfect 4th', '♯4': 'Augmented 4th',
  '♭5': 'Diminished 5th', '5': 'Perfect 5th', '♭6': 'Minor 6th', '6': 'Major 6th', '♭7': 'Minor 7th', '7': 'Major 7th',
};
export const intervalName = (label: string) => INTERVAL_NAMES[label] ?? label;

// ---------- slugs and titles ----------
export const scaleTitle = (shape: ShapeId, root: number) => `${noteName(shapeTonic(shape, root))} ${SHAPES[shape].title}`;
export function scaleSlug(shape: ShapeId, root: number): string {
  const t = shapeTonic(shape, root);
  return `${LETTERS[t.letter].toLowerCase()}${t.acc > 0 ? '-sharp' : t.acc < 0 ? '-flat' : ''}-${SHAPES[shape].slug}`;
}
export const scalePath = (shape: ShapeId, root: number) => `/scales/${scaleSlug(shape, root)}`;

// ---------- fretboard ----------
export const STANDARD = [40, 45, 50, 55, 59, 64];
export const FRETS = 15;

/**
 * How far a song's tuning (and capo) sounds from standard, in semitones, when every string moves the same amount:
 * "Eb Ab Db Gb Bb Eb" → -1, standard with capo 2 → 2. Drop D, open tunings, no notes or anything unparsed → null.
 * Standard-tuning shapes on (concert root - shift) land on the right frets in that tuning.
 */
export function tuningShift(notes: string | null, capo: number | null = null): number | null {
  const names = (notes ?? '').trim().split(/\s+/);
  if (names.length !== 6) return null;
  const pcs = names.map((n) => { const m = n.match(/^([A-G])([#♯b♭]?)$/); return m ? NATURALS[LETTERS.indexOf(m[1])] + (m[2] === '#' || m[2] === '♯' ? 1 : m[2] ? -1 : 0) : NaN; });
  const diffs = new Set(pcs.map((pc, i) => mod(pc - STANDARD[i], 12)));
  if (diffs.size !== 1 || pcs.some(Number.isNaN)) return null;
  const d = mod([...diffs][0] + (capo ?? 0), 12);
  return d > 6 ? d - 12 : d;
}

export interface FretNote { string: number; fret: number; name: string; degree: string; root: boolean; id: number }

/** Every position (frets 0…15) of the shape on `root`, low E string (0) first. id = string * 100 + fret. */
export function fretNotes(shape: ShapeId, root: number, frets = FRETS, tuning = STANDARD): FretNote[] {
  const names = new Map(spelled(shape, root).map((n) => [pcOf(n), noteName(n)]));
  const out: FretNote[] = [];
  tuning.forEach((open, s) => {
    for (let fret = 0; fret <= frets; fret++) {
      const pc = mod(open + fret, 12), name = names.get(pc);
      if (!name) continue;
      const deg = mod(pc - root, 12);
      out.push({ string: s, fret, name, degree: degreeLabel(shape, deg), root: deg === 0, id: s * 100 + fret });
    }
  });
  return out;
}

export const pitchClasses = (shape: ShapeId, root: number) => SHAPES[shape].intervals.map((iv) => mod(root + iv, 12));

/**
 * The shape split into hand positions (sets of FretNote ids), Position 1 first, starting on the root on the low string.
 * Pentatonics: five two-notes-per-string boxes; seven-note scales: seven three-notes-per-string patterns;
 * blues: the minor pentatonic boxes plus the ♭5 inside each box's frets. Fretboard.positions in the app.
 */
export function positions(shape: ShapeId, root: number, frets = FRETS, tuning = STANDARD): number[][] {
  const low = tuning[0], r = mod(root, 12);
  const lowFret = (pc: number) => mod(pc - low, 12);
  const rootFret = lowFret(r);
  const starts = (pc: number) => { const f = lowFret(pc); const both = [f, f + 12]; return [...both.filter((x) => x >= rootFret), ...both.filter((x) => x < rootFret)]; };

  if (shape === 'blues') {
    const blue = mod(r + 6, 12);
    return positions('minorPentatonic', r, frets, tuning).map((box) => {
      const fs = box.map((id) => id % 100), lo = Math.min(...fs), hi = Math.max(...fs);
      const out = new Set(box);
      tuning.forEach((open, s) => { for (let f = lo; f <= hi; f++) if (mod(open + f, 12) === blue) out.add(s * 100 + f); });
      return [...out].sort((a, b) => a - b);
    });
  }
  const n = SHAPES[shape].intervals.length;
  const perString = n === 5 ? 2 : n === 7 ? 3 : 0;
  if (!perString) return [];
  const pcs = new Set(pitchClasses(shape, r));
  const top = Math.max(...tuning) + frets + 24;
  const scale: number[] = [];
  for (let m = low - 12; m <= top; m++) if (pcs.has(mod(m, 12))) scale.push(m);
  const onNeck = (f: number) => f >= 0 && f <= frets;
  const box = (startFret: number) => {
    let i = scale.indexOf(low + startFret);
    if (i < 0) return null;
    const out: { s: number; f: number }[] = [];
    for (const [s, open] of tuning.entries()) for (let k = 0; k < perString; k++) {
      if (i >= scale.length) return null;
      out.push({ s, f: scale[i] - open }); i++;
    }
    return out;
  };
  return SHAPES[shape].intervals.map((iv) => {
    const built = starts(mod(r + iv, 12)).map(box).filter((b): b is { s: number; f: number }[] => !!b);
    const fits = built.find((b) => b.every((x) => onNeck(x.f)));
    const best = fits ?? built.reduce<{ s: number; f: number }[] | null>((a, b) => !a || b.filter((x) => onNeck(x.f)).length > a.filter((x) => onNeck(x.f)).length ? b : a, null) ?? [];
    return best.filter((x) => onNeck(x.f)).map((x) => x.s * 100 + x.f).sort((a, b) => a - b);
  });
}

// ---------- pitches to play ----------
/** MIDI note of a fret (standard tuning E2 A2 D3 G3 B3 E4). */
export const fretMidi = (string: number, fret: number, tuning = STANDARD) => tuning[string] + fret;
/** The root in a guitar's low-middle range (A2 to G♯3). */
const lowRoot = (root: number) => 45 + mod(root - 45, 12);
/** One octave of the scale up from the root and back down, as MIDI notes. */
export function scaleRun(shape: ShapeId, root: number): number[] {
  const r = lowRoot(root), upNotes = [...SHAPES[shape].intervals.map((iv) => r + iv), r + 12];
  return [...upNotes, ...upNotes.slice(0, -1).reverse()];
}
/** A strummable voicing, low to high: root on the low strings, the chord tones above, then root and 3rd an octave up. */
export function voicing(rootPc: number, ivs: number[]): number[] {
  const r = 40 + mod(rootPc - 40, 12);
  return [...new Set([...ivs.map((iv) => r + iv), r + 12, ...(ivs.length > 2 ? [r + ivs[1] + 12] : [r + 19])])].sort((a, b) => a - b);
}

// ---------- chords ----------
export interface ChordFit { name: string; numeral?: string; notes: string[]; midis: number[] }
const QUAL: [string, number[]][] = [['', [0, 4, 7]], ['m', [0, 3, 7]], ['5', [0, 7]], ['sus2', [0, 2, 7]], ['sus4', [0, 5, 7]], ['7', [0, 4, 7, 10]], ['m7', [0, 3, 7, 10]], ['maj7', [0, 4, 7, 11]]];
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];

/** Seven-note scales: the triad and 7th chord on each degree, with numerals. Otherwise: every chord built only from the scale's notes. */
export function chordsFor(shape: ShapeId, root: number): { triads: ChordFit[]; sevenths: ChordFit[]; other: ChordFit[] } {
  const d = SHAPES[shape], notes = spelled(shape, root), names = notes.map(noteName);
  const nameOf = new Map(notes.map((n) => [pcOf(n), noteName(n)]));
  const tones = (r: number, ivs: number[]) => ivs.map((iv) => nameOf.get(mod(r + iv, 12))!);
  if (d.intervals.length === 7) {
    const iv = d.intervals, triads: ChordFit[] = [], sevenths: ChordFit[] = [];
    for (let k = 0; k < 7; k++) {
      const r = iv[k], third = mod(iv[(k + 2) % 7] - r, 12), fifth = mod(iv[(k + 4) % 7] - r, 12), sev = mod(iv[(k + 6) % 7] - r, 12);
      const q = fifth === 6 ? 'dim' : third === 4 ? '' : 'm';
      const numeral = q === '' ? ROMAN[k] : ROMAN[k].toLowerCase() + (q === 'dim' ? '°' : '');
      const pcR = mod(root + r, 12);
      triads.push({ name: names[k] + q, numeral, notes: tones(pcR, [0, third, fifth]), midis: voicing(pcR, [0, third, fifth]) });
      const q7 = q === 'dim' ? 'm7♭5' : q === 'm' ? 'm7' : sev === 11 ? 'maj7' : '7';
      sevenths.push({ name: names[k] + q7, numeral: numeral.replace('°', 'ø') + (q7 === 'maj7' ? 'maj7' : '7'), notes: tones(pcR, [0, third, fifth, sev]), midis: voicing(pcR, [0, third, fifth, sev]) });
    }
    return { triads, sevenths, other: [] };
  }
  const pcs = new Set(pitchClasses(shape, root)), other: ChordFit[] = [];
  for (const n of notes) for (const [suffix, ivs] of QUAL) {
    if (ivs.every((x) => pcs.has(mod(pcOf(n) + x, 12)))) other.push({ name: noteName(n) + suffix, notes: tones(pcOf(n), ivs), midis: voicing(pcOf(n), ivs) });
  }
  return { triads: [], sevenths: [], other };
}

/** Other shapes with exactly the same notes (E minor pentatonic = G major pentatonic). */
export function sameNotes(shape: ShapeId, root: number): { shape: ShapeId; root: number }[] {
  const key = (s: ShapeId, r: number) => pitchClasses(s, r).slice().sort((a, b) => a - b).join();
  const want = key(shape, root), out: { shape: ShapeId; root: number }[] = [];
  for (const s of SHAPE_IDS) for (let r = 0; r < 12; r++) if (!(s === shape && r === mod(root, 12)) && key(s, r) === want) out.push({ shape: s, root: r });
  return out;
}

/** What to solo with over a key, best first (Fretboard.soloShapes): the pentatonic, the full scale, then the blues scale
 *  (on the relative minor's root for a major key). */
export function soloShapes(key: { root: number; minor: boolean }): { shape: ShapeId; root: number }[] {
  if (key.minor) return [{ shape: 'minorPentatonic', root: key.root }, { shape: 'naturalMinor', root: key.root }, { shape: 'blues', root: key.root }];
  return [{ shape: 'majorPentatonic', root: key.root }, { shape: 'major', root: key.root }, { shape: 'blues', root: mod(key.root + 9, 12) }];
}
