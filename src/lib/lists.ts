/** The Songs tab's lists: ToneHub picks (src/data/lists.json, scripts/build-lists.mjs) and "By the tone" lists from
 *  the research (src/data/tone-lists.json, scripts/build-tone-lists.mjs). */
import picks from '@/data/lists.json';
import tone from '@/data/tone-lists.json';

export interface ListSong { id: string; name: string; artist: string; album: string; year: number | null; isrc: string | null; cover: string | null; note?: string }
export interface SongList { slug: string; title: string; songs: ListSong[]; kind: 'pick' | 'tone'; blurb?: string }

export const PICKS: SongList[] = (picks as Omit<SongList, 'kind'>[]).map((l) => ({ ...l, kind: 'pick' }));
export const TONE_LISTS = tone as SongList[];
export const LISTS: SongList[] = [...PICKS, ...TONE_LISTS];
export const listBySlug = (slug: string | undefined) => LISTS.find((l) => l.slug === slug) ?? null;
/** Lists a song is on, for the song page's breadcrumb and "More from this list". */
export const listsFor = (id: string) => LISTS.filter((l) => l.songs.some((s) => s.id === id));
/** Covers for the home wall: every song with a Cover Art Archive cover, de-duplicated by cover. */
export const wallCovers = () => [...new Map(LISTS.flatMap((l) => l.songs).filter((s) => s.cover).map((s) => [s.cover, s])).values()];
