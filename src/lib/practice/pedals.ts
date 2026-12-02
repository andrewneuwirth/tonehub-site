/**
 * Pedal order, from the app's ToneHub/Gear/PedalCatalog.swift: the pedal list (PedalCatalogData.swift, copied to
 * src/data/pedals.json by scripts/build-amps.mjs), search (GearCatalog.searchWords: every word must match brand, model,
 * short name or category), chainSlot (the usual place in a chain; pedals keep the user's order within a slot) and the
 * category hues. The effects-loop split and the notes are the site's, built on chainSlot.
 */
import data from '../../data/pedals.json';

export interface Pedal { id: string; brand: string; model: string; short: string; category: string; knobs: { name: string; role: string; center?: boolean }[] }
export const PEDALS = data as Pedal[];
export const pedalById = (id: string) => PEDALS.find((p) => p.id === id) ?? null;

export const DRIVE = new Set(['boost', 'overdrive', 'distortion', 'fuzz', 'saturation']);
/** PedalCatalog.chainSlot. */
export function chainSlot(category: string): number {
  if (category === 'compressor') return 0;
  if (category === 'pitch') return 1;
  if (DRIVE.has(category)) return 2;
  if (category === 'amp sim') return 3;
  if (category === 'eq') return 4;
  if (category === 'noise gate') return 5;
  if (['chorus', 'flanger', 'phaser', 'tremolo'].includes(category)) return 6;
  if (category === 'delay') return 7;
  if (category === 'reverb') return 8;
  return 6;
}
/** What each slot is called in a note. */
export const SLOT_NAME = ['compression', 'pitch', 'drive', 'amp sim', 'EQ', 'the noise gate', 'modulation', 'delay', 'reverb'];

/** PedalCatalog.hue: the app's palette per category (GTHue.swift). */
export function hue(category: string): string {
  if (DRIVE.has(category) || category === 'amp sim') return 'ember';
  if (category === 'compressor') return 'amber';
  if (category === 'delay') return 'indigo';
  if (category === 'reverb') return 'purple';
  if (['chorus', 'flanger', 'phaser', 'tremolo'].includes(category)) return 'sky';
  return 'slate';
}

/** PedalCatalog.search, name order. */
const fold = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
const SORTED = [...PEDALS].sort((a, b) => (`${a.brand} ${a.model}` < `${b.brand} ${b.model}` ? -1 : 1));
const KEYS = SORTED.map((p) => fold(`${p.brand} ${p.model} ${p.short} ${p.category}`));
export function searchPedals(query: string): Pedal[] {
  const words = fold(query).split(' ').filter(Boolean);
  if (!words.length) return SORTED;
  return SORTED.filter((_, i) => words.every((w) => KEYS[i].includes(w)));
}

/** "Sort into the usual order": by chainSlot, the user's order kept within a slot (a stable sort). */
export const sortChain = <T extends { category: string }>(chain: T[]): T[] =>
  chain.map((p, i) => [p, i] as const).sort((a, b) => chainSlot(a[0].category) - chainSlot(b[0].category) || a[1] - b[1]).map(([p]) => p);

/** With an effects loop: modulation, delay and reverb go in the loop, and the noise gate with them (the common
 *  4-cable method puts the gate in the loop so it also cleans up the amp's preamp hiss). */
export const LOOP_CATEGORIES = new Set(['chorus', 'flanger', 'phaser', 'tremolo', 'vibrato', 'modulation', 'delay', 'reverb', 'noise gate']);
export function splitLoop<T extends { category: string }>(chain: T[], loop: boolean): { front: T[]; loop: T[] } {
  if (!loop) return { front: chain, loop: [] };
  return { front: chain.filter((p) => !LOOP_CATEGORIES.has(p.category)), loop: chain.filter((p) => LOOP_CATEGORIES.has(p.category)) };
}

/** One note per adjacent pair that departs from chainSlot: "Usual order puts drive before modulation". */
export function orderNotes<T extends { category: string }>(section: T[]): { index: number; text: string }[] {
  const out: { index: number; text: string }[] = [];
  for (let i = 1; i < section.length; i++) {
    const a = chainSlot(section[i - 1].category), b = chainSlot(section[i].category);
    if (a > b) out.push({ index: i, text: `Usual order puts ${SLOT_NAME[b]} before ${SLOT_NAME[a]}` });
  }
  return out;
}
