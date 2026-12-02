/**
 * Estimated amp settings per song part (src/data/estimates.json, built by scripts/build-research.mjs from
 * research/verified/estimates.jsonl). Knobs are on ToneHub's reference amp, 0-10, the same scale as tone-matches.json.
 * No imports and only erasable TypeScript, so scripts/build-research.mjs can run it under plain Node.
 */
export interface PartSettings {
  part: string; start: string | null; confidence: string | null; pickup: string | null; guitar: string | null;
  gain: number; bass: number; mid: number; treble: number; presence: number; cabTone: number; cabResonance: number;
  reverb: number; delay: number; delayMs: number | null; chorus: number; wah: number;
}

/** Tab order on the song page: the solo first, so it opens selected (what most visitors come for). */
export const PART_ORDER = ['Solo', 'Outro solo', 'Riff', 'Clean', 'Chorus'];
const rank = (p: string) => { const i = PART_ORDER.indexOf(p); return i < 0 ? PART_ORDER.length : i; };

/** The song page's tabs: one per part, in PART_ORDER; the first is selected. */
export const partTabs = <T extends { part: string }>(parts: T[]): T[] =>
  parts.filter((p, i) => parts.findIndex((q) => q.part === p.part) === i).sort((a, b) => rank(a.part) - rank(b.part));

/** The part that stands for the song on amp pages: the riff, else the clean part, else the first. */
export const mainPart = <T extends { part: string }>(parts: T[]): T | null =>
  parts.find((p) => p.part === 'Riff') ?? parts.find((p) => p.part === 'Clean') ?? parts[0] ?? null;

/** ToneAdjustments.SongEffects: the researched effects that replace the gain rule's (lib/amp/rig.ts). Amounts 0-10
 *  map to the app's on/off plus -1/0/+1 hint: 1 or more is on, 2 or less is "less", 6 or more is "more". Drive and
 *  compressor keep the gain rule's choice (the estimate's gain already includes any drive pedal). */
export interface SongEffects { drive: boolean; driveIsBoost: boolean; compressor: boolean; delay: boolean; reverb: boolean; mod: boolean; tremolo: boolean; delayAmount: number; reverbAmount: number; modAmount: number }
const amount = (v: number) => (v <= 2 ? -1 : v >= 6 ? 1 : 0);
export const songEffects = (p: PartSettings): SongEffects => ({
  drive: p.gain >= 7, driveIsBoost: false, compressor: p.gain < 4.5, tremolo: false,
  delay: p.delay >= 1, reverb: p.reverb >= 1, mod: p.chorus >= 1,
  delayAmount: amount(p.delay), reverbAmount: amount(p.reverb), modAmount: amount(p.chorus),
});

const fmt = (v: number) => (Math.round(v) === v ? String(v) : v.toFixed(1));
/** The effects row: "Reverb 3", "Delay 4 · 380 ms", "Wah 6"; empty when dry. */
export function effectsList(p: PartSettings): string[] {
  const out: string[] = [];
  if (p.reverb > 0) out.push(`Reverb ${fmt(p.reverb)}`);
  if (p.delay > 0) out.push(`Delay ${fmt(p.delay)}${p.delayMs ? ` · ${p.delayMs} ms` : ''}`);
  if (p.chorus > 0) out.push(`Chorus ${fmt(p.chorus)}`);
  if (p.wah > 0) out.push(`Wah ${fmt(p.wah)}`);
  return out;
}

const PICKUP: Record<string, string> = { bridge: 'Bridge', middle: 'Middle', neck: 'Neck', 'bridge+middle': 'Bridge and middle', 'neck+middle': 'Neck and middle', both: 'Both pickups' };
const GUITAR: Record<string, string> = { humbucker: 'humbucker', single_coil: 'single coil', p90: 'P-90', acoustic: 'acoustic' };
/** The pickup row: "Neck · humbucker", "Bridge", or null. */
export function pickupText(p: Pick<PartSettings, 'pickup' | 'guitar'>): string | null {
  const parts = [p.pickup ? PICKUP[p.pickup] ?? null : null, p.guitar ? GUITAR[p.guitar] ?? null : null].filter(Boolean) as string[];
  if (!parts.length) return null;
  parts[0] = parts[0][0].toUpperCase() + parts[0].slice(1);
  return parts.join(' · ');
}
