/** Search-as-you-type for the header box (Base.astro), grouped like Leitwave's. `part=catalog` (artists, albums,
 * songs, lists: our DB, fast) and `part=apple` (more songs: Apple Music, ~2 s cold) let the box show our results
 * without waiting on Apple; no `part` returns both. The Apple part drops songs the catalog part already shows (it
 * re-reads the same edge-cached catalog answer), since the box can't de-dupe the two itself. */
import type { APIRoute } from 'astro';
import { art, searchSongs, songPath } from '@/lib/apple';
import { LISTS } from '@/lib/lists';
import { artistPath, notShown, recordingPath, releasePath, searchCatalog } from '@/lib/catalog';
import { photoOf } from '@/lib/photos';

export const prerender = false;
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': status === 200 ? 'public, max-age=300' : 'no-store' } });

export const GET: APIRoute = async ({ url }) => {
  const q = (url.searchParams.get('q') ?? '').trim().slice(0, 80);
  if (q.length < 2) return json({ groups: [] });
  const ql = q.toLowerCase();
  const part = url.searchParams.get('part');
  const wantCat = part !== 'apple', wantApple = part !== 'catalog';
  const lists = !wantCat ? [] : LISTS.filter((l) => l.title.toLowerCase().includes(ql)).slice(0, 3)
    .map((l) => ({ href: `/songs/${l.slug}`, title: l.title, meta: `List · ${l.songs.length} songs`, img: null }));
  try {
    // Our catalog first (artists, albums, songs), then Apple Music songs; either failing leaves the other.
    const [cat, apple] = await Promise.all([
      searchCatalog(q, 4).catch((e: Error) => { console.error('catalog search failed:', e.message); return null; }),
      !wantApple ? [] : searchSongs(q, 6).catch((e: Error) => { console.error('apple search failed:', e.message); return []; }),
    ]);
    const known = cat?.songs ?? [];
    const artists = !wantCat ? [] : (cat?.artists ?? []).map((a) => ({ href: artistPath(a), title: a.name, meta: `Artist · ${a.album_count} releases`, img: photoOf(a.mbid)?.src ?? null, round: true }));
    const albums = !wantCat ? [] : (cat?.releases ?? []).map((r) => ({ href: releasePath(r), title: r.title, meta: `${r.type} · ${r.artist}${r.year ? ` · ${r.year}` : ''}`, img: `https://img.tonehub.app/covers/${r.mbid}-250.jpg` }));
    const ours = !wantCat ? [] : known.map((s) => ({ href: recordingPath(s.mbid), title: s.title, meta: `Song · ${s.artist}${s.year ? ` · ${s.year}` : ''}`, img: `https://img.tonehub.app/covers/${s.album_mbid}-250.jpg` }));
    const songs = notShown(apple, known).slice(0, known.length ? 4 : 6)
      .map((s) => ({ href: songPath(s), title: s.name, meta: `Song · ${s.artist}`, img: art(s.artwork, 80) }));
    return json({ groups: [
      artists.length && { label: 'Artists', items: artists }, albums.length && { label: 'Albums', items: albums },
      ours.length && { label: 'Songs', items: ours },
      songs.length && { label: known.length ? 'More songs' : 'Songs', items: songs }, lists.length && { label: 'Lists', items: lists },
    ].filter(Boolean) });
  } catch (e) {
    console.error('api/search failed:', (e as Error).message);
    return json({ error: 'unavailable' }, 502);
  }
};
