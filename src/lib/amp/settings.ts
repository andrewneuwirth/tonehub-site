/** Song settings per amp (src/data/amp-settings.json, scripts/build-amps.mjs). Imported only by the prerendered amp
 *  pages, so the file never ships in the worker. */
import data from '@/data/amp-settings.json';

export interface AmpSongSetting { songId: string; songSlug: string; name: string; artist: string; confidence: string | null; gain: number; channel: string | null; note: string | null; knobs: Record<string, { text: string; pos: number }> }
type Row = [string, string | null, string | null, Record<string, [string, number]>];
const D = data as unknown as { songs: Record<string, { slug: string; name: string; artist: string; confidence: string | null; gain: number }>; amps: Record<string, Row[]> };

export const settingsFor = (slug: string): AmpSongSetting[] => (D.amps[slug] ?? []).map(([id, channel, note, k]) => ({
  songId: id, songSlug: D.songs[id].slug, name: D.songs[id].name, artist: D.songs[id].artist, confidence: D.songs[id].confidence, gain: D.songs[id].gain, channel, note,
  knobs: Object.fromEntries(Object.entries(k).map(([l, [text, pos]]) => [l, { text, pos }])),
}));
