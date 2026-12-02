/** Song settings per amp: measured (src/data/amp-settings.json, scripts/build-amps.mjs) and estimated, the main part of
 *  each estimated song without a measured tone (src/data/amp-settings-estimated.json, scripts/build-research.mjs).
 *  Imported only by the prerendered amp pages, so the files never ship in the worker. */
import data from '@/data/amp-settings.json';
// ?raw: the file is several MB (songs x amps), too big for TypeScript to infer a type from (astro check runs out of memory).
import estimatedRaw from '@/data/amp-settings-estimated.json?raw';
import { ampBySlug } from './gear';
import { dialText, scaleSteps } from './translator';

export interface AmpSongSetting { songId: string; songSlug: string; name: string; artist: string; confidence: string | null; gain: number; channel: string | null; note: string | null; estimated: boolean; knobs: Record<string, { text: string; pos: number }> }
type Row = [string, string | null, string | null, Record<string, [string, number]>];
type File = { songs: Record<string, { slug: string; name: string; artist: string; confidence: string | null; gain: number }>; amps: Record<string, Row[]> };

const rowsOf = (D: File, slug: string, est: boolean): AmpSongSetting[] => (D.amps[slug] ?? []).map(([id, channel, note, k]) => ({
  songId: id, songSlug: D.songs[id].slug, name: D.songs[id].name, artist: D.songs[id].artist, confidence: D.songs[id].confidence, gain: D.songs[id].gain, channel, note, estimated: est,
  knobs: Object.fromEntries(Object.entries(k).map(([l, [text, pos]]) => [l, { text, pos }])),
}));
type Compact = { songs: File['songs']; amps: Record<string, { cols: string[]; rows: (string | number | null)[][] }> };
let est: Compact | null = null;
/** amp-settings-estimated.json (dial steps per column, see scripts/build-research.mjs) as amp-settings.json rows. */
function estimated(slug: string): File {
  est ??= JSON.parse(estimatedRaw) as Compact;
  const a = est.amps[slug], scale = ampBySlug(slug)?.tone?.scale;
  if (!a || !scale) return { songs: est.songs, amps: {} };
  const n = scaleSteps(scale);
  const rows = a.rows.map(([id, channel, note, ...steps]): Row => [id as string, channel as string | null, note as string | null,
    Object.fromEntries(a.cols.flatMap((c, i) => (steps[i] == null ? [] : [[c, [dialText(scale, (steps[i] as number) / n), (steps[i] as number) / n]]])))]);
  return { songs: est.songs, amps: { [slug]: rows } };
}
/** Measured songs first (low-confidence ones last among them), then the estimated ones by name. */
export const settingsFor = (slug: string): AmpSongSetting[] => [
  ...rowsOf(data as unknown as File, slug, false),
  ...rowsOf(estimated(slug), slug, true).sort((a, b) => a.name.localeCompare(b.name)),
];
