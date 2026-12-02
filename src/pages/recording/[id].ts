/**
 * A MusicBrainz recording's song page: the Apple Music song with the same ISRC (?isrc= from album/guitarist links,
 * else the recording's own ISRCs), else an Apple search by title + artist. Redirects to /song/<apple id>-<slug>.
 */
import type { APIRoute } from 'astro';
import { searchSongs, songByIsrc, songPath } from '@/lib/apple';
import { getRecording } from '@/lib/mb';
import { normArtist, normTitle } from '@/lib/songdata';

export const prerender = false;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const GET: APIRoute = async ({ params, url, redirect, rewrite }) => {
  const id = params.id ?? '';
  if (!UUID.test(id)) return rewrite('/404');
  try {
    const given = url.searchParams.get('isrc');
    let song = given ? await songByIsrc(given) : null;
    if (!song) {
      const rec = await getRecording(id);
      if (!rec) return rewrite('/404');
      for (const isrc of rec.isrcs.slice(0, 3)) if ((song = await songByIsrc(isrc))) break;
      if (!song && rec.artist) {
        const want = normTitle(rec.title), who = normArtist(rec.artist);
        song = (await searchSongs(`${rec.title} ${rec.artist}`, 10)).find((s) => normTitle(s.name) === want && normArtist(s.artist).includes(who.split(' ')[0])) ?? null;
      }
    }
    return song ? redirect(songPath(song), 302) : rewrite('/404');
  } catch (e) {
    console.error('recording failed:', (e as Error).message);
    return rewrite('/404');
  }
};
