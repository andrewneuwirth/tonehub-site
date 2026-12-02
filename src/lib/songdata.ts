/**
 * Per-song facts beyond Apple: key/tempo/time signature (GetSongBPM, same matching as the app's GetSongBPMClient.swift),
 * recording credits (MusicBrainz by ISRC) and what to solo with (worked out from the key).
 * Every lookup is cached a week in the Workers Cache API; a failure is a missing section, never a broken page.
 */
import { GETSONGBPM_API_KEY } from 'astro:env/server';
import { noteName, sameNotes, scalePath, scaleRun, scaleTitle, soloShapes, spelled } from './theory';

const WEEK = 7 * 86400;
const UA = 'ToneHub/1.0 (https://tonehub.app; support@tonehub.app)';
const edge = () => (globalThis as unknown as { caches?: { default?: Cache } }).caches?.default ?? null;

// MusicBrainz allows 1 request a second (503 past it). shortcut: per isolate, not global; fine while uncached song
// views are rare, move to a queue/Durable Object if 503s show up in logs.
let mbNext = 0;
async function mbTurn() {
  const wait = mbNext - Date.now();
  mbNext = Math.max(Date.now(), mbNext) + 1100;
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
}

/** Fetch JSON through the edge cache. The cache key never includes secrets (they go in headers). */
export async function cachedJson(url: string, headers: Record<string, string>, ttl = WEEK): Promise<any> {
  const cache = edge();
  const hit = await cache?.match(url);
  if (hit) return hit.json();
  if (url.startsWith('https://musicbrainz.org/')) await mbTurn();
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json', ...headers } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${new URL(url).host} ${res.status}`);
  const body = await res.text();
  await cache?.put(url, new Response(body, { headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${ttl}` } }));
  return JSON.parse(body);
}

// ---------- normalization (SongNormalization.swift) ----------
const SUFFIXES = [
  /\s*[([][^)\]]*(remaster|remastered|live|mono|stereo|version|edit|mix|demo|feat\.?|ft\.?|featuring)[^)\]]*[)\]]/gi,
  /\s+-\s+.*(remaster|remastered|live|mono|stereo|version|edit|mix|demo).*$/gi,
];
const fold = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/[’'`"]/g, '');
const collapse = (s: string) => s.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export function normTitle(s: string): string {
  let t = fold(s);
  for (const p of [...SUFFIXES, /\s+(feat\.?|ft\.?|featuring)\s+.*$/gi]) t = t.replace(p, '');
  return collapse(t) || s.toLowerCase().trim();
}
export const normArtist = (s: string) => collapse(fold(s).replace(/\s+(feat\.?|ft\.?|featuring)\s+.*$/i, '')) || s.toLowerCase().trim();
/** As people write it: straight apostrophes, no "(Remastered 2011)" suffix, case kept. */
export function plain(s: string): string {
  let t = s.replace(/[’‘`]/g, "'");
  for (const p of SUFFIXES) t = t.replace(p, '');
  return t.trim();
}

// ---------- GetSongBPM ----------
export interface Bpm { key: Key | null; tempo: number | null; beatsPerBar: number | null; pageUrl: string | null }

/** Picks the same song: exact title + artist, else normalized title + artist (one artist name may contain the other). */
export function pickBpm(items: any[], title: string, artist: string): Bpm | null {
  const wantT = normTitle(title), wantA = normArtist(artist), exact = title.trim().toLowerCase();
  const t = (i: any) => normTitle(i?.title ?? ''), a = (i: any) => normArtist(i?.artist?.name ?? '');
  const same = (i: any) => {
    const got = a(i);
    if (!got || !wantA) return false;
    if (got === wantA) return true;
    return Math.min(got.length, wantA.length) >= 4 && (got.includes(wantA) || wantA.includes(got));
  };
  const best = items.find((i) => String(i?.title ?? '').trim().toLowerCase() === exact && a(i) === wantA)
    ?? items.find((i) => t(i) === wantT && a(i) === wantA)
    ?? items.find((i) => t(i) === wantT && same(i));
  if (!best) return null;
  const key = parseKey(best.key_of);
  const tempoN = Number(best.tempo);
  const tempo = tempoN >= 30 && tempoN <= 300 ? Math.round(tempoN) : null;
  const beats = Number(String(best.time_sig ?? '').split('/')[0]);
  if (!key && !tempo) return null;
  return { key, tempo, beatsPerBar: beats >= 2 && beats <= 7 ? beats : null, pageUrl: best.uri ?? null };
}

export async function getBpm(title: string, artist: string): Promise<Bpm | null> {
  if (!GETSONGBPM_API_KEY) return null;
  const pt = plain(title), pa = plain(artist);
  const main = pa.split(' & ')[0].split(', ')[0].trim() || pa;
  const attempts: [string, string][] = [
    ['both', `song:${pt} artist:${pa}`], ['both', `song:${pt} artist:${main}`],
    ['both', `song:${normTitle(title)} artist:${normArtist(artist)}`], ['song', pt],
  ];
  const seen = new Set<string>();
  for (const [type, lookup] of attempts) {
    if (seen.has(type + lookup)) continue;
    seen.add(type + lookup);
    const url = `https://api.getsong.co/search/?type=${type}&limit=10&lookup=${encodeURIComponent(lookup)}`;
    const j = await cachedJson(url, { 'X-API-KEY': GETSONGBPM_API_KEY });
    const hit = Array.isArray(j?.search) ? pickBpm(j.search, title, artist) : null;
    if (hit) return hit;
  }
  return null;
}

// ---------- keys and what to solo with ----------
const SHARPS = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const FLATS = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
const LETTER: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export interface Key { root: number; minor: boolean }

/** GetSongBPM's key_of: "Em", "F#", "Bb", "C♯m". */
export function parseKey(s: unknown): Key | null {
  const m = typeof s === 'string' ? s.trim().match(/^([A-G])([#♯b♭]?)\s*(m|min|minor)?$/i) : null;
  if (!m) return null;
  const acc = m[2] === '#' || m[2] === '♯' ? 1 : m[2] === 'b' || m[2] === '♭' ? -1 : 0;
  return { root: (LETTER[m[1].toUpperCase()] + acc + 12) % 12, minor: !!m[3] };
}

/** Flat keys spell with flats (F, B♭, E♭… majors; D, G, C… minors), like the app's MusicKey.prefersFlats. */
const flats = (k: Key) => [5, 10, 3, 8, 1, 6].includes(k.minor ? (k.root + 3) % 12 : k.root);
export const note = (pc: number, k: Key) => (flats(k) ? FLATS : SHARPS)[((pc % 12) + 12) % 12];
export const keyName = (k: Key) => `${note(k.root, k)} ${k.minor ? 'minor' : 'major'}`;

/** What to solo with (the app's Fretboard.soloShapes), with each scale's notes and page. */
export function soloScales(k: Key) {
  return soloShapes(k).map(({ shape, root }) => ({
    name: scaleTitle(shape, root), href: scalePath(shape, root), notes: spelled(shape, root).map(noteName),
    same: sameNotes(shape, root).map((x) => scaleTitle(x.shape, x.root)), run: scaleRun(shape, root),
  }));
}

// ---------- MusicBrainz: who played what ----------
export interface Credit { mbid: string; name: string; role: string }
export interface Credits {
  recordingUrl: string; firstRelease: string | null; guitar: Credit[]; other: Credit[];
  /** The credited artist and the original studio album (release group), for the artist and album links. */
  artist: { mbid: string; name: string } | null; album: { mbid: string; title: string } | null;
}

const GUITAR = /(?<!bass )guitar/i;

/** Recording credits by ISRC: instrument and production credits on the recording, writers from its work. */
export async function getCredits(isrc: string | null): Promise<Credits | null> {
  if (!isrc || !/^[A-Z]{2}[A-Z0-9]{3}\d{7}$/i.test(isrc)) return null;
  const found = await cachedJson(`https://musicbrainz.org/ws/2/isrc/${isrc.toUpperCase()}?fmt=json`, {});
  const recs: any[] = found?.recordings ?? [];
  if (!recs.length) return null;
  const id = recs[0].id;
  const r = await cachedJson(`https://musicbrainz.org/ws/2/recording/${id}?fmt=json&inc=artist-rels+work-rels+work-level-rels+releases+release-groups+artist-credits`, {});
  if (!r) return null;
  const rels: any[] = r.relations ?? [];
  // One entry per person, roles joined: "Angus Young – guitar, writer". Guitarists first, then everyone else.
  const people = new Map<string, Credit & { guitar: boolean }>();
  const add = (mbid: string, name: string, role: string, guitar = false) => {
    if (!mbid || !name) return;
    const p = people.get(mbid);
    if (!p) { people.set(mbid, { mbid, name, role, guitar }); return; }
    if (!p.role.split(', ').includes(role)) p.role += `, ${role}`;
    p.guitar ||= guitar;
  };
  for (const rel of rels) {
    const a = rel.artist;
    if (!a?.id) continue;
    if (rel.type === 'instrument' || rel.type === 'vocal') {
      // attributes: ["electric guitar"], ["lead", "guitar"], ["lead vocals"]...
      const role = ((rel.attributes ?? []).join(' ') || (rel.type === 'vocal' ? 'vocals' : 'instruments'))
        .replace(/^drums \(drum set\)$/, 'drums').replace(/^(electric )?bass guitar$/, 'bass');
      add(a.id, a.name, role, GUITAR.test(role));
    } else if (['producer', 'engineer', 'mix', 'recording'].includes(rel.type)) {
      add(a.id, a.name, rel.type === 'mix' ? 'mixing' : rel.type === 'recording' ? 'recording engineer' : rel.type);
    }
  }
  for (const w of rels.filter((x) => x.type === 'performance' && x.work)) {
    for (const wr of w.work.relations ?? []) {
      if ((wr.type === 'composer' || wr.type === 'writer' || wr.type === 'lyricist') && wr.artist?.id) add(wr.artist.id, wr.artist.name, 'writer');
    }
  }
  // "engineer, recording engineer" → "recording engineer".
  for (const p of people.values()) {
    const roles = p.role.split(', ');
    if (roles.some((x) => x !== 'engineer' && x.endsWith('engineer'))) p.role = roles.filter((x) => x !== 'engineer').join(', ');
  }
  // Guitarists' own roles lead with the guitar part.
  const all = [...people.values()].map(({ guitar, ...c }) => ({ c, guitar }));
  const guitar = all.filter((x) => x.guitar).map((x) => x.c);
  const other = all.filter((x) => !x.guitar).map((x) => x.c);
  const credit = r['artist-credit']?.[0]?.artist;
  const releases: any[] = r.releases ?? [];
  // The original studio album: an Album release group with no secondary type (not a compilation or live), earliest first.
  const albums = releases.filter((x) => x['release-group']?.['primary-type'] === 'Album' && !(x['release-group']?.['secondary-types'] ?? []).length)
    .sort((x, y) => String(x.date || '9999').localeCompare(String(y.date || '9999')));
  const rg = albums[0]?.['release-group'] ?? null;
  const dates = releases.map((x) => x.date).filter(Boolean).sort();
  return {
    recordingUrl: `https://musicbrainz.org/recording/${id}`, firstRelease: r['first-release-date'] || dates[0] || null, guitar, other,
    artist: credit?.id ? { mbid: credit.id, name: credit.name } : null, album: rg ? { mbid: rg.id, title: rg.title } : null,
  };
}

/** "Jul 21, 1987" / "Jul 1987" / "1987" from MusicBrainz's YYYY[-MM[-DD]]. */
export function releaseDate(d: string): string {
  const [y, m, day] = d.split('-').map(Number);
  if (!m) return String(y);
  return new Date(Date.UTC(y, m - 1, day || 1)).toLocaleDateString('en-US', { month: 'short', ...(day ? { day: 'numeric' } : {}), year: 'numeric', timeZone: 'UTC' });
}

/** Apple's album name without remaster/deluxe tags: "Ride the Lightning (Remastered) [2016 Remastered Version]" → "Ride the Lightning". */
export const albumName = (s: string) => s.replace(/\s*[([][^)\]]*(remaster|deluxe|expanded|anniversary)[^)\]]*[)\]]/gi, '').trim() || s;

// ---------- tabs ----------
export const tabLinks = (title: string, artist: string) => {
  const text = `${plain(title)} ${plain(artist)}`;
  return [
    // Logos downloaded once (resized to 96 px), not hotlinked. Sources:
    // https://static3.songsterr.com/production-main/static3/media/apple-iphone-retina-180px-BzU4hLsiZs82RZLV.png
    // https://www.ultimate-guitar.com/static/public/ug/img/product_icons/ug/apple-touch-icon-192x192_v3.png
    { name: 'Songsterr', logo: '/logos/songsterr.png', what: 'Interactive tabs', url: `https://www.songsterr.com/?pattern=${encodeURIComponent(text)}` },
    { name: 'Ultimate Guitar', logo: '/logos/ultimate-guitar.png', what: 'Tabs and chords', url: `https://www.ultimate-guitar.com/search.php?search_type=title&value=${encodeURIComponent(text)}` },
  ];
};
