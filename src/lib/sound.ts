/**
 * Play buttons' sound: scale runs, strums, a metronome, one tapped note. Starting anything stops what was playing.
 *
 * Two layers. The
 * sound comes from the shared engine (src/lib/audio, the app's GTRSynth port); the transport below (sequence, metronome,
 * stop and the onEnd/session bookkeeping that drives button states and lit dots) only calls its five functions.
 */
// ---------- synth: the shared engine, a port of the app's GTRSynth/PracticeSynth (src/lib/audio) ----------
// One AudioContext for the whole site; the transport below only calls these five.
import { click as engineClick, now, playNote as enginePlay, playNotes, stopAll, strumNow as engineStrum } from '@/lib/audio/engine';
export { now, stopAll };
export const playNote = (midi: number, at = now(), level = 0.5) => enginePlay(midi, at, level);
export const click = (accent: boolean, at = now()) => engineClick(accent, at);
export const strumNow = (midis: number[], at = now()) => engineStrum(midis, at);

let session = 0;
let onEnd: (() => void) | null = null;
const timers: number[] = [];

// ---------- transport ----------
/** Stops whatever is playing and tells its owner (the button or fretboard that started it). */
export function stop() {
  session++;
  timers.splice(0).forEach(clearTimeout);
  stopAll();
  const done = onEnd; onEnd = null; done?.();
}

function begin(end?: () => void) { stop(); onEnd = end ?? null; return session; }
function finish(s: number, ms: number) {
  timers.push(window.setTimeout(() => { if (s === session) { const done = onEnd; onEnd = null; done?.(); } }, ms));
}

/** One note now (a tapped fret). Doesn't stop a sequence's owner state beyond the sound itself. */
export function pluck(midi: number) { begin(); playNote(midi, now() + 0.01); }

/** Notes one after another; `each` gets each item's key as it sounds (null at the end). */
export function sequence<K>(items: { midi: number; key?: K }[], opts: { step?: number; each?: (k: K | null) => void; end?: () => void } = {}) {
  const s = begin(() => { opts.each?.(null); opts.end?.(); });
  const step = opts.step ?? 0.3, lead = 0.05, t0 = now() + lead;
  // One clip for the whole run, normalized to 0.85 peak, like the app (FretboardScreen: 0.55 s per note, notesClip).
  // Separate overlapping notes summed past full scale and distorted (owner, A♭ major pentatonic).
  playNotes(items.map((it, i) => ({ time: i * step, midi: it.midi, duration: 0.55, velocity: 0.8 })), t0, 1);
  items.forEach((it, i) => {
    timers.push(window.setTimeout(() => { if (s === session) opts.each?.(it.key ?? null); }, (lead + i * step) * 1000));
  });
  finish(s, (lead + items.length * step + 0.6) * 1000);
}

/** A chord, strummed. */
export function strum(midis: number[], end?: () => void) {
  const s = begin(end);
  strumNow(midis, now() + 0.02);
  finish(s, 1600);
}

/** A click at `bpm`, the first beat of each bar higher, until stopped. */
export function metronome(bpm: number, beats: number, end?: () => void) {
  const s = begin(end), gap = 60 / bpm;
  let next = now() + 0.06, beat = 0;
  const tick = () => {
    if (s !== session) return;
    while (next < now() + 0.15) { click(beat % beats === 0, next); next += gap; beat++; }
    timers.length = 0; // only this loop's own timer is pending
    timers.push(window.setTimeout(tick, 30));
  };
  tick();
}
