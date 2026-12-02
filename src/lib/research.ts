/**
 * The song page's research data (scripts/build-research.mjs), looked up by Apple id, else by normalized artist + title
 * so other releases of the same song (remasters, compilations) find it too.
 * shortcut: whole research files in the worker (~300 KB); move to the database when they grow past a few thousand songs.
 */
import estimates from '@/data/estimates.json';
import songTunings from '@/data/song-tunings.json';
import songRigs from '@/data/song-rigs.json';
import type { PartSettings } from '@/lib/amp/estimates';
import { normArtist, normTitle } from '@/lib/songdata';

export interface Tuning { name: string; notes: string | null; url: string; capo: number | null; capoUrl: string | null; title: string; artist: string }
export interface Sourced { name: string; url: string }
export interface RigPart { part: string; player: Sourced | null; guitar: Sourced | null; pickup: Sourced | null; amp: Sourced | null; cab: Sourced | null; effects: Sourced[]; studio: Sourced | null }

const key = (name: string, artist: string) => `${normArtist(artist)}|${normTitle(name)}`;
function lookup<T>(data: Record<string, T>, nameOf: (v: T) => [string, string]) {
  const byName = new Map<string, T>();
  for (const v of Object.values(data)) { const k = key(...nameOf(v)); if (!byName.has(k)) byName.set(k, v); }
  return (song: { id: string; name: string; artist: string }): T | null => data[song.id] ?? byName.get(key(song.name, song.artist)) ?? null;
}

export const estimateFor = lookup(estimates as Record<string, { name: string; artist: string; parts: PartSettings[] }>, (v) => [v.name, v.artist]);
export const tuningFor = lookup(songTunings as Record<string, Tuning>, (v) => [v.title, v.artist]);
export const rigFor = lookup(songRigs as Record<string, { name: string; artist: string; parts: RigPart[] }>, (v) => [v.name, v.artist]);
