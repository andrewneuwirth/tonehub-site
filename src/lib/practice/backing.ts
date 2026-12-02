/**
 * Backing tracks. The app finds them on YouTube: ToneHub/Practice/Train/BackingSearch.swift builds one query for a
 * key, style and tempo (ported here as `query`), and BackingFinder.swift runs it through the YouTube Data API and ranks
 * the results. The site has no YouTube API key, so it opens the same query on YouTube instead. The in-browser drone and
 * groove (src/data/grooves.json) are site only: the app has none.
 */
import data from '../../data/backing.json';
import grooveData from '../../data/grooves.json';
import { keyTonic } from '../theory';

export interface Key { root: number; minor: boolean }
export type StyleId = 'rock' | 'blues' | 'funk' | 'metal' | 'ballad' | 'jazz' | 'pop' | 'acoustic';
export const STYLES = data.styles as { id: StyleId; title: string; words: string[] }[];
export const TEMPO_RANGE = data.tempoRange as [number, number];
export const DEFAULTS = data.defaults as { key: Key; style: StyleId; bpm: number | null };

/** MusicKey.englishName: "E minor", "Bb major" (ASCII accidentals, as YouTube titles spell them). */
export function englishName(k: Key): string {
  const t = keyTonic(k.root, k.minor);
  const name = 'CDEFGAB'[t.letter] + (t.acc > 0 ? '#' : 'b').repeat(Math.abs(t.acc));
  return `${name} ${k.minor ? 'minor' : 'major'}`;
}

/** BackingSearch.query: "E minor blues backing track 90 bpm guitar". */
export function query(k: Key, style: StyleId, bpm: number | null): string {
  const parts = [englishName(k), style, 'backing track'];
  if (bpm !== null) parts.push(`${bpm} bpm`);
  parts.push('guitar');
  return parts.join(' ');
}

export const youtubeSearchUrl = (q: string) => `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;

// ---------- drone and groove (site only) ----------
export interface GrooveStep { beat: number; notes: number[]; velocity: number; hold: number | 'bar' }
export interface Groove { id: string; title: string; steps: GrooveStep[] }
export const GROOVES = grooveData.grooves as Groove[];

/** The key's root in octave 2 (C2 = 36 ... B2 = 47), low enough to sit under a guitar. */
export const grooveRoot = (k: Key) => 36 + (((k.root % 12) + 12) % 12);

/** The plucks a groove plays on beat `inBar` of a bar, as MIDI notes with how long they ring. */
export function grooveNotes(g: Groove, k: Key, inBar: number, beatsPerBar: number, bpm: number): { midis: number[]; velocity: number; hold: number }[] {
  const root = grooveRoot(k), beat = 60 / bpm;
  return g.steps.filter((s) => s.beat === inBar && s.beat < beatsPerBar)
    .map((s) => ({ midis: s.notes.map((n) => root + n), velocity: s.velocity, hold: s.hold === 'bar' ? beat * beatsPerBar : s.hold }));
}

