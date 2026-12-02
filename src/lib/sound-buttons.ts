/**
 * Play buttons in server-rendered pages, by data attribute (one listener for the page):
 *   data-seq="45,48,50"   notes one after another (a scale)
 *   data-strum="40,47,52" a quick strum (a chord)
 *   data-metro="92" data-beats="4"  a click at that tempo until pressed again
 * The pressed button shows aria-pressed="true" while it sounds; starting anything else stops it.
 */
import { metronome, sequence, stop, strum } from './sound';

let current: HTMLButtonElement | null = null;
const nums = (s: string) => s.split(',').map(Number).filter((n) => Number.isFinite(n));

document.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-seq], button[data-strum], button[data-metro]');
  if (!b) return;
  if (b === current) { stop(); return; }
  const done = () => { b.setAttribute('aria-pressed', 'false'); if (current === b) current = null; };
  const start = () => { current = b; b.setAttribute('aria-pressed', 'true'); };
  if (b.dataset.seq) { sequence(nums(b.dataset.seq).map((midi) => ({ midi })), { step: 0.28, end: done }); start(); }
  else if (b.dataset.strum) { strum(nums(b.dataset.strum), done); start(); }
  else if (b.dataset.metro) { metronome(Number(b.dataset.metro), Number(b.dataset.beats) || 4, done); start(); }
});
