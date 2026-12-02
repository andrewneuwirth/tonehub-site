/** The Songs tab's picked lists (src/data/lists.json, built by scripts/build-lists.mjs). */
import data from '@/data/lists.json';

export interface ListSong { id: string; name: string; artist: string; album: string; year: number | null; isrc: string | null; cover: string | null }
export interface SongList { slug: string; title: string; songs: ListSong[] }

export const LISTS = data as SongList[];
export const listBySlug = (slug: string | undefined) => LISTS.find((l) => l.slug === slug) ?? null;
/** Lists a song is on, for the song page's breadcrumb and "More from this list". */
export const listsFor = (id: string) => LISTS.filter((l) => l.songs.some((s) => s.id === id));
/** Covers for the home wall: every song with a Cover Art Archive cover, de-duplicated by cover. */
export const wallCovers = () => [...new Map(LISTS.flatMap((l) => l.songs).filter((s) => s.cover).map((s) => [s.cover, s])).values()];
