/**
 * Artist, album and guitarist pages from MusicBrainz (CC0 core data only), live and cached a week at the edge
 * (songdata.cachedJson, 1 request a second). When the catalog import is loaded these read the database instead;
 * the URLs carry the MusicBrainz id so they stay the same.
 */
import { cachedJson } from '@/lib/songdata';
import { slugify } from '@/lib/apple';

const MB = 'https://musicbrainz.org/ws/2';
const UUID = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;
const GUITAR = /(?<!bass )guitar/i;
const STUDIO = (rg: any) => !(rg['secondary-types'] ?? []).length;

/** "/artist/ac-dc-66c662b6-…": readable slug, MusicBrainz id at the end (the id is what's looked up). */
export const mbPath = (kind: 'artist' | 'album', name: string, mbid: string) => `/${kind}/${slugify(name)}-${mbid}`;
export const mbidFrom = (slug: string | undefined) => slug?.match(UUID)?.[1] ?? null;
/** A recording's song page: found on Apple Music by ISRC (or title + artist) by /recording/[id]. */
export const recordingPath = (mbid: string, isrc?: string | null) => `/recording/${mbid}${isrc ? `?isrc=${isrc}` : ''}`;
export const coverPath = (rgid: string, px = 500) => `/img/cover/${rgid}/${px}`;
const year = (d?: string) => (d ? Number(d.slice(0, 4)) || null : null);

export interface AlbumRef { mbid: string; title: string; type: string; year: number | null }
export interface Person { mbid: string; name: string; role: string; years: string }
export interface RecordingRef { mbid: string; title: string; artist: string | null; role: string; year: number | null }
export interface Artist {
  mbid: string; name: string; kind: 'group' | 'person'; country: string | null; years: string; disambiguation: string | null;
  albums: AlbumRef[]; eps: AlbumRef[]; members: Person[]; bands: Person[]; guitarOn: RecordingRef[];
}

const span = (b?: string, e?: string, ended?: boolean) => {
  const by = b?.slice(0, 4), ey = e?.slice(0, 4);
  return by ? `${by}–${ey ?? (ended ? '' : 'now')}` : '';
};

export async function getArtist(mbid: string): Promise<Artist | null> {
  const a = await cachedJson(`${MB}/artist/${mbid}?fmt=json&inc=artist-rels+recording-rels`, {});
  if (!a?.id) return null;
  const rgs = await cachedJson(`${MB}/release-group?artist=${mbid}&type=album|ep&limit=100&fmt=json`, {});
  const groups: any[] = (rgs?.['release-groups'] ?? []).filter(STUDIO)
    .sort((x: any, y: any) => String(x['first-release-date'] || '9999').localeCompare(String(y['first-release-date'] || '9999')));
  const ref = (g: any): AlbumRef => ({ mbid: g.id, title: g.title, type: g['primary-type'], year: year(g['first-release-date']) });
  const rels: any[] = a.relations ?? [];
  const role = (r: any) => (r.attributes ?? []).filter((x: string) => !['original', 'founder'].includes(x)).join(', ') || 'member';
  // Groups list their members (backward "member of band"); people list their bands (forward).
  const members = rels.filter((r) => r.type === 'member of band' && r.direction === 'backward' && r.artist)
    .map((r) => ({ mbid: r.artist.id, name: r.artist.name, role: role(r), years: span(r.begin, r.end, r.ended) }));
  const bands = rels.filter((r) => r.type === 'member of band' && r.direction === 'forward' && r.artist)
    .map((r) => ({ mbid: r.artist.id, name: r.artist.name, role: role(r), years: span(r.begin, r.end, r.ended) }));
  // Recordings this artist played guitar on (instrument relationships), newest first, one row per recording.
  const seen = new Set<string>();
  const guitarOn = rels.filter((r) => r.type === 'instrument' && r.recording && GUITAR.test((r.attributes ?? []).join(' ')))
    .filter((r) => !seen.has(r.recording.id) && seen.add(r.recording.id))
    .map((r) => ({ mbid: r.recording.id, title: r.recording.title, artist: r.recording['artist-credit']?.[0]?.name ?? null,
      role: (r.attributes ?? []).join(' '), year: year(r.recording['first-release-date'] ?? r.begin) }))
    .sort((x, y) => (y.year ?? 0) - (x.year ?? 0));
  return {
    mbid: a.id, name: a.name, kind: a.type === 'Person' ? 'person' : 'group', country: a.country ?? a.area?.name ?? null,
    years: span(a['life-span']?.begin, a['life-span']?.end, a['life-span']?.ended), disambiguation: a.disambiguation || null,
    albums: groups.filter((g) => g['primary-type'] === 'Album').map(ref), eps: groups.filter((g) => g['primary-type'] === 'EP').map(ref),
    members, bands, guitarOn,
  };
}

export interface Track { n: string; title: string; ms: number | null; mbid: string; isrc: string | null }
export interface Album { mbid: string; title: string; type: string; year: number | null; date: string | null; artist: { mbid: string; name: string } | null; label: string | null; tracks: Track[] }

export async function getAlbum(rgid: string): Promise<Album | null> {
  const g = await cachedJson(`${MB}/release-group/${rgid}?fmt=json&inc=releases+artist-credits`, {});
  if (!g?.id) return null;
  // One release stands for the album: official first, then the earliest.
  const rel = [...(g.releases ?? [])].sort((x: any, y: any) =>
    (Number(y.status === 'Official') - Number(x.status === 'Official')) || String(x.date || '9999').localeCompare(String(y.date || '9999')))[0];
  const r = rel ? await cachedJson(`${MB}/release/${rel.id}?fmt=json&inc=recordings+isrcs+labels`, {}) : null;
  const multi = (r?.media ?? []).length > 1;
  const tracks: Track[] = (r?.media ?? []).flatMap((m: any, mi: number) => (m.tracks ?? []).map((t: any) => ({
    n: multi ? `${mi + 1}.${t.number ?? t.position}` : String(t.number ?? t.position), title: t.title, ms: t.length ?? t.recording?.length ?? null,
    mbid: t.recording?.id, isrc: t.recording?.isrcs?.[0] ?? null,
  })));
  const credit = g['artist-credit']?.[0]?.artist;
  return {
    mbid: g.id, title: g.title, type: g['primary-type'] ?? 'Album', year: year(g['first-release-date']), date: g['first-release-date'] || null,
    artist: credit?.id ? { mbid: credit.id, name: g['artist-credit'][0].name ?? credit.name } : null,
    label: r?.['label-info']?.[0]?.label?.name ?? null, tracks,
  };
}

/** For /recording/[id] when no ISRC came with the link. */
export async function getRecording(mbid: string): Promise<{ title: string; artist: string | null; isrcs: string[] } | null> {
  const r = await cachedJson(`${MB}/recording/${mbid}?fmt=json&inc=isrcs+artist-credits`, {});
  return r?.id ? { title: r.title, artist: r['artist-credit']?.[0]?.name ?? null, isrcs: r.isrcs ?? [] } : null;
}

export const mmss = (ms: number | null) => (ms ? `${Math.floor(ms / 60000)}:${String(Math.round(ms / 1000) % 60).padStart(2, '0')}` : '');
