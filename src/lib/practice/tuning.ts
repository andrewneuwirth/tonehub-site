/**
 * Tunings, tuner readings, capo and strobe maths, ported from ToneHub/Practice/Tuner/: Tuning.swift (NoteMath, Tuning,
 * TunerReading), Capo.swift (Tuning.capoed and its speller), Strobe.swift (StrobeMath), PitchDetector.swift
 * (needsBassRange), and the hint words from Screens/Practice/TunerScreen.swift. Presets are data: src/data/tunings.json.
 * Names use ♯ and ♭ like the rest of the site.
 */
import data from '../../data/tunings.json';
import { noteName, pcOf, spell, type Spelled } from '../theory';
import { BASS_MIN_FREQUENCY, GUITAR_MIN_FREQUENCY } from './pitch';

const mod = (n: number, m: number) => ((n % m) + m) % m;

export const SHARP_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
export const FLAT_NAMES = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];

/** NoteMath: MIDI 69 = A4, 40 = E2. */
export const midiForFrequency = (f: number, a4 = 440) => 69 + 12 * Math.log2(f / a4);
export const frequencyForMidi = (m: number, a4 = 440) => a4 * 2 ** ((m - 69) / 12);
export const pitchClassName = (midi: number, flats = false) => (flats ? FLAT_NAMES : SHARP_NAMES)[mod(midi, 12)];
export const midiName = (midi: number, flats = false) => pitchClassName(midi, flats) + String(Math.floor(midi / 12) - 1);

/** NoteMath.hasFlat: "Eb2", "E♭2", or "EB2" (a capitals keyboard; an upper-case B counts when an octave follows). */
export function hasFlat(text: string): boolean {
  const rest = text.trim().slice(1);
  const acc = rest[0];
  if (acc === undefined) return false;
  if (acc === 'b' || acc === '♭') return true;
  if (acc !== 'B') return false;
  const next = rest[1];
  return next !== undefined && (/\d/.test(next) || next === '-');
}

/** NoteMath.parse: "E2", "Eb2", "EB2", "D#3", "c4" to MIDI. Octave required. */
export function parseNote(text: string): number | null {
  const s = text.trim();
  const li = 'CDEFGAB'.indexOf((s[0] ?? '').toUpperCase());
  if (li < 0) return null;
  let pc = [0, 2, 4, 5, 7, 9, 11][li];
  let rest = s.slice(1);
  if (rest[0] === '#' || rest[0] === '♯') { pc += 1; rest = rest.slice(1); }
  else if (rest.length && hasFlat(s)) { pc -= 1; rest = rest.slice(1); }
  if (!/^-?\d+$/.test(rest)) return null;
  const octave = Number(rest);
  if (octave < -1 || octave > 9) return null;
  return (octave + 1) * 12 + pc;
}

export interface Tuning { id: string; name: string; notes: number[]; prefersFlats?: boolean; stringNames?: string[] }
export interface TuningGroup { id: string; name: string; tunings: Tuning[] }

export const TUNING_GROUPS = data.groups as TuningGroup[];
export const TUNINGS: Tuning[] = TUNING_GROUPS.flatMap((g) => g.tunings);
export const STANDARD_TUNING = TUNINGS[0];
export const findTuning = (id: string) => TUNINGS.find((t) => t.id === id) ?? null;

/** Spelled name of a string ("E2", "B♭2"). */
export const stringName = (t: Tuning, i: number) => t.stringNames?.[i] ?? midiName(t.notes[i], !!t.prefersFlats);
/** Without the octave ("E", "B♭"). */
export const stringPitchClass = (t: Tuning, i: number) => stringName(t, i).replace(/-?\d+$/, '');
export const tuningLabel = (t: Tuning) => t.notes.map((_, i) => stringName(t, i)).join(' ');

/** Tuning.custom: "D2 A2 D3 G3 A3 D4", space or comma separated, low to high. */
export function customTuning(text: string): Tuning | null {
  const parts = text.split(/[ ,]+/).filter(Boolean);
  const notes = parts.map(parseNote);
  if (!parts.length || notes.some((n) => n === null)) return null;
  return { id: 'custom', name: 'Custom', notes: notes as number[], prefersFlats: parts.some(hasFlat) };
}

/** needsBassRange / detectorMinFrequency: the lowest string, with two semitones of slack, below the guitar range. */
export function detectorMinFrequency(t: Tuning | null, a4 = 440): number {
  if (!t || !t.notes.length) return GUITAR_MIN_FREQUENCY;
  return frequencyForMidi(Math.min(...t.notes) - 2, a4) < GUITAR_MIN_FREQUENCY ? BASS_MIN_FREQUENCY : GUITAR_MIN_FREQUENCY;
}

// ---------- capo (Capo.swift) ----------
export const CAPO_FRETS = Array.from({ length: 10 }, (_, i) => i); // Tuning.capoRange 0...9

const up = (n: Spelled, semis: number, letters: number) => spell(n.letter + letters, pcOf(n) + semis);
/** SpelledNote.name(midi:): B♯3 and C♭4 keep their letter's octave. */
const spelledMidiName = (n: Spelled, midi: number) => noteName(n) + String(Math.floor((midi - n.acc) / 12) - 1);
const letterOf = (name: string) => 'CDEFGAB'.indexOf(name[0]);

/** Names for a capo'd first string: one on a white key; on a black key the table's choice first, then the other. */
export function capoTonics(pitchClass: number): Spelled[] {
  const preferred = [0, 1, 1, 2, 2, 3, 3, 4, 5, 5, 6, 6], other = [0, 0, 1, 1, 2, 3, 4, 4, 4, 5, 5, 6];
  const pc = mod(pitchClass, 12);
  const a = spell(preferred[pc], pc), b = spell(other[pc], pc);
  return a.letter === b.letter && a.acc === b.acc ? [a] : [a, b];
}

/** One per accidental, more for C♭, F♭, E♯, B♯ and double accidentals. */
export function readingCost(notes: Spelled[]): number {
  return notes.reduce((cost, n) => {
    const odd = (n.acc < 0 && (n.letter === 0 || n.letter === 3)) || (n.acc > 0 && (n.letter === 2 || n.letter === 6));
    return cost + Math.abs(n.acc) * (Math.abs(n.acc) > 1 ? 3 : 1) + (odd ? 2 : 0);
  }, 0);
}

/** Tuning.capoed: the strings sound `fret` semitones higher, spelled so standard with capo 1 reads F B♭ E♭ A♭ C F. */
export function capoed(t: Tuning, fret: number): Tuning {
  const anchor = t.notes[0];
  if (fret <= 0 || anchor === undefined) return t;
  const open = t.notes.map((m, i) => spell(letterOf(stringPitchClass(t, i)), m));
  const spellFrom = (tonic: Spelled) => open.map((o, i) => up(tonic, t.notes[i] - anchor, o.letter - open[0].letter));
  const candidates = capoTonics((anchor + fret) % 12).map(spellFrom);
  let spelled = candidates.reduce((best, c) => (readingCost(c) < readingCost(best) ? c : best), candidates[0]);
  // A custom tuning with odd intervals could come out as a double sharp or flat: the plain table on the tonic's side.
  if (spelled.some((n) => Math.abs(n.acc) > 1)) {
    const flats = spelled[0].acc < 0;
    spelled = t.notes.map((m) => spell(letterOf(pitchClassName(m + fret, flats)), m + fret));
  }
  const notes = t.notes.map((m) => m + fret);
  return { ...t, notes, stringNames: spelled.map((s, i) => spelledMidiName(s, notes[i])), prefersFlats: spelled.some((s) => s.acc < 0) };
}

// ---------- reading (TunerReading) ----------
export const IN_TUNE_CENTS = 3;

export interface TunerReading {
  frequency: number;
  targetMidi: number;
  noteName: string;
  /** Positive is sharp. */
  cents: number;
  stringIndex: number | null;
  /** False when a tuning is set but the note is near none of its strings: show the note only. */
  isTunable: boolean;
}
export const inTune = (r: TunerReading) => r.isTunable && Math.abs(r.cents) <= IN_TUNE_CENTS;

/** TunerReading.init. `tuning` null = chromatic (pass the capo'd tuning). `locked`: always tune to that string. */
export function reading(frequency: number, tuning: Tuning | null, a4 = 440, locked: number | null = null): TunerReading {
  const m = midiForFrequency(frequency, a4);
  if (tuning && locked !== null && locked >= 0 && locked < tuning.notes.length) {
    const target = tuning.notes[locked];
    return { frequency, targetMidi: target, stringIndex: locked, noteName: stringName(tuning, locked), isTunable: true, cents: (m - target) * 100 };
  }
  let best = 0;
  if (tuning) tuning.notes.forEach((n, i) => { if (Math.abs(m - n) < Math.abs(m - tuning.notes[best])) best = i; });
  // Snap to a string within just under a semitone, or anything below the lowest string (a slack string points up).
  const snaps = !!tuning && tuning.notes.length > 0 && (Math.abs(m - tuning.notes[best]) < 1 || m < Math.min(...tuning.notes));
  let target: number, stringIndex: number | null, name: string;
  if (tuning && snaps) { target = tuning.notes[best]; stringIndex = best; name = stringName(tuning, best); }
  else { target = Math.round(m); stringIndex = null; name = midiName(target, !!tuning?.prefersFlats); }
  return { frequency, targetMidi: target, noteName: name, stringIndex, isTunable: tuning === null || stringIndex !== null, cents: (m - target) * 100 };
}

/** TunerScreen hint. */
export function hint(cents: number): string {
  if (Math.abs(cents) <= 3) return 'Nice. Next string.';
  if (cents < -15) return 'Flat. Tighten the string.';
  if (cents < 0) return 'A little flat. Tighten the string slowly.';
  if (cents > 15) return 'Sharp. Loosen the string.';
  return 'A little sharp. Loosen the string slowly.';
}

/** TunerScreen offset: "-12 cents"; past a semitone "7 semitones flat" (the gauge stops at 50). */
export function offsetText(cents: number): string {
  if (Math.abs(cents) < 100) return `${cents >= 0 ? '+' : '−'}${Math.abs(Math.round(cents))} cents`;
  const s = Math.round(Math.abs(cents) / 100);
  return `${s} semitones ${cents < 0 ? 'flat' : 'sharp'}`;
}

// ---------- strobe (StrobeMath) ----------
export const STROBE = { periodsPerSecondPerCent: 0.1, maxSpeed: 4 };
/** Band periods per second, positive = right = sharp; 0 with no reading or in tune. */
export function strobeSpeed(cents: number | null): number {
  if (cents === null || !Number.isFinite(cents) || Math.abs(cents) <= IN_TUNE_CENTS) return 0;
  return Math.min(Math.max(cents * STROBE.periodsPerSecondPerCent, -STROBE.maxSpeed), STROBE.maxSpeed);
}
export const wrap = (x: number) => { if (!Number.isFinite(x)) return 0; const r = x - Math.floor(x); return r >= 1 ? 0 : r; };
/** The phase after `dt` seconds; a long gap (a background tab) is capped at 0.1 s. */
export const strobeAdvance = (phase: number, speed: number, dt: number) => (dt > 0 && Number.isFinite(dt) ? wrap(phase + speed * Math.min(dt, 0.1)) : wrap(phase));
/** Reduce Motion: bands sit still, shifted by the error (half a band at 50 cents or more). */
export function strobeStaticOffset(cents: number | null): number {
  if (cents === null || !Number.isFinite(cents) || Math.abs(cents) <= IN_TUNE_CENTS) return 0;
  return Math.min(Math.max(cents / 100, -0.5), 0.5);
}
