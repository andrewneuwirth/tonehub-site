/**
 * The guitar catalog in the Guitars Supabase project (catalog.* tables, read through public SECURITY DEFINER
 * functions; migration tonehub-app/supabase/migrations/20261202000001_catalog_core.sql). Pages read only this, never
 * MusicBrainz or Wikidata live (owner, 2026-12-02: the Leitwave/CritPicks architecture).
 * Answers are kept in the Workers Cache API: fresh for `ttl`, then served stale while one request refreshes it.
 */
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from 'astro:env/server';
import { slugify } from '@/lib/apple';

const edge = () => (globalThis as unknown as { caches?: { default?: Cache } }).caches?.default ?? null;
const STORED = 'x-th-stored';

async function call(fn: string, args: Record<string, unknown>): Promise<unknown> {
  if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) throw new Error('catalog not configured');
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
  if (!res.ok) throw new Error(`catalog ${fn} ${res.status}`);
  return res.json();
}

/** A catalog function's answer, edge-cached: fresh for ttl seconds, then stale-while-revalidate for a day. */
async function rpc<T>(fn: string, args: Record<string, unknown>, ttl = 3600): Promise<T> {
  const cache = edge();
  const key = `https://catalog.internal/${fn}?${new URLSearchParams(Object.entries(args).filter(([, v]) => v != null).map(([k, v]) => [k, typeof v === 'object' ? JSON.stringify(v) : String(v)]))}`;
  const hit = await cache?.match(key);
  const store = async () => {
    const body = JSON.stringify(await call(fn, args));
    await cache?.put(key, new Response(body, { headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${ttl + 86400}`, [STORED]: String(Date.now()) } }));
    return JSON.parse(body) as T;
  };
  if (hit) {
    const age = (Date.now() - Number(hit.headers.get(STORED) ?? 0)) / 1000;
    if (age > ttl) store().catch(() => {});   // stale: answer now, refresh behind it
    return hit.json() as Promise<T>;
  }
  return store();
}

export interface ReleaseRef { mbid: string; title: string; slug: string; type: 'Album' | 'EP' | 'Single'; year: number | null; date: string | null; cover: boolean | null }
export interface ArtistPage { mbid: string; name: string; slug: string; genres: string[]; qid: string | null; releases: ReleaseRef[] }
export interface ArtistCard { mbid: string; name: string; slug: string; genres: string[]; album_count: number }
export interface Release { mbid: string; title: string; slug: string; type: string; year: number | null; date: string | null; cover: boolean | null; artistCredit: string; artist: { name: string; slug: string; mbid: string } | null }

export const getArtist = (slug: string) => rpc<ArtistPage | null>('catalog_artist', { p_slug: slug });
export const listArtists = (o: { genre?: string | null; q?: string | null; limit?: number; offset?: number } = {}) =>
  rpc<{ total: number; items: ArtistCard[] }>('catalog_artists', { p_genre: o.genre ?? null, p_q: o.q ?? null, p_limit: o.limit ?? 60, p_offset: o.offset ?? 0 });
export const listGenres = (limit = 40) => rpc<{ genre: string; artists: number }[]>('catalog_genres', { p_limit: limit }, 86400);
export const getRelease = (mbid: string) => rpc<Release | null>('catalog_release', { p_mbid: mbid });

export const artistPath = (a: { slug: string }) => `/artist/${a.slug}`;
export const releasePath = (r: { slug: string; mbid: string }) => `/album/${r.slug}-${r.mbid}`;
/** Covers: mirrored to img.tonehub.app by catalog/images; until a cover is mirrored, our cached /img/cover route fetches it once. */
export const coverUrl = (rgid: string, px: 250 | 500 = 500) => `/img/cover/${rgid}/${px}`;
export const photoUrl = (mbid: string, px: 160 | 512 = 512) => `https://img.tonehub.app/people/${mbid}-${px}.webp`;
export const genreSlug = (g: string) => slugify(g);

// ---------- Songs › Browse (migration 20261202000003) ----------
export interface BrowseFilter { sort?: string; genre?: string; decade?: string; type?: string }
export interface BrowseItem { mbid: string; title: string; slug: string; type: string; year: number | null; artist_credit: string; artist: string; artist_slug: string }
export const browse = (f: BrowseFilter, skip = 0, lim = 48) => rpc<{ total: number; items: BrowseItem[] }>('catalog_browse', { f, skip, lim }, 3600);
export const browseOptions = () => rpc<{ genres: { value: string; n: number }[]; decades: { value: number; n: number }[] }>('catalog_browse_options', {}, 86400);

// ---------- home (migration 20261202000004) ----------
export interface NewRelease { mbid: string; title: string; slug: string; type: string; year: number; date: string; artist: string; artist_slug: string }
export const catalogStats = () => rpc<{ artists: number; releases: number; albums: number }>('catalog_stats', {}, 86400);
export const newReleases = (lim = 12) => rpc<NewRelease[]>('catalog_new_releases', { lim }, 3600);

// ---------- search (migration 20261202000006): our catalog first, Apple Music songs after ----------
export interface SearchHits { artists: ArtistCard[]; releases: { mbid: string; title: string; slug: string; type: string; year: number | null; artist: string; artist_slug: string }[] }
export const searchCatalog = (q: string, lim = 6) => rpc<SearchHits>('catalog_search', { q: q.trim().toLowerCase().slice(0, 80), lim }, 3600);
