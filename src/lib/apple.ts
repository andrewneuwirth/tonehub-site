/**
 * Apple Music catalog (US storefront): search and song lookup with a MusicKit developer token signed here (ES256).
 * Responses are kept in the Workers Cache API (per data center): songs a day, searches an hour.
 * Apple's artwork may only be shown next to playback or a "Listen on Apple Music" link (memory: tonehub-site).
 */
import { APPLE_TEAM_ID, MUSICKIT_KEY_ID, MUSICKIT_PRIVATE_KEY } from 'astro:env/server';

const API = 'https://api.music.apple.com/v1/catalog/us';

export interface Song {
  id: string; name: string; artist: string; album: string; isrc: string | null; year: number | null;
  genres: string[]; durationMs: number | null; artwork: string | null; appleUrl: string; preview: string | null;
}

/** Apple's artwork template at a square size. */
export const art = (tpl: string | null, px: number) => tpl?.replace('{w}', String(px)).replace('{h}', String(px)) ?? null;

const b64url = (b: ArrayBuffer | Uint8Array | string) =>
  btoa(typeof b === 'string' ? b : String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

let token: { jwt: string; exp: number } | null = null;
async function developerToken(): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (token && token.exp - now > 300) return token.jwt;
  if (!APPLE_TEAM_ID || !MUSICKIT_KEY_ID || !MUSICKIT_PRIVATE_KEY) throw new Error('MusicKit key not configured');
  const pem = MUSICKIT_PRIVATE_KEY.replace(/\\n/g, '\n').replace(/-----[^-]+-----/g, '').replace(/\s/g, '');
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const exp = now + 3600;
  const input = `${b64url(JSON.stringify({ alg: 'ES256', kid: MUSICKIT_KEY_ID }))}.${b64url(JSON.stringify({ iss: APPLE_TEAM_ID, iat: now, exp }))}`;
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(input));
  token = { jwt: `${input}.${b64url(sig)}`, exp };
  return token.jwt;
}

const edge = () => (globalThis as unknown as { caches?: { default?: Cache } }).caches?.default ?? null;

async function get(path: string, ttl: number): Promise<any> {
  const url = `${API}${path}`;
  const cache = edge();
  const hit = await cache?.match(url);
  if (hit) return hit.json();
  let res = await fetch(url, { headers: { Authorization: `Bearer ${await developerToken()}` } });
  // Apple sometimes answers 401/429 to a valid token under load; one retry after a short wait.
  for (const wait of [600, 1500]) {
    if (res.status !== 401 && res.status !== 429) break;
    await new Promise((r) => setTimeout(r, wait));
    res = await fetch(url, { headers: { Authorization: `Bearer ${await developerToken()}` } });
  }
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Apple Music ${res.status}`);
  const body = await res.text();
  await cache?.put(url, new Response(body, { headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${ttl}` } }));
  return JSON.parse(body);
}

function toSong(d: any): Song {
  const a = d.attributes;
  return {
    id: d.id, name: a.name, artist: a.artistName, album: a.albumName ?? '', isrc: a.isrc ?? null,
    year: a.releaseDate ? Number(a.releaseDate.slice(0, 4)) : null, genres: (a.genreNames ?? []).filter((g: string) => g !== 'Music'),
    durationMs: a.durationInMillis ?? null, artwork: a.artwork?.url ?? null, appleUrl: a.url, preview: a.previews?.[0]?.url ?? null,
  };
}

export async function searchSongs(term: string, limit = 25): Promise<Song[]> {
  const t = term.trim().slice(0, 80);
  if (t.length < 2) return [];
  const j = await get(`/search?types=songs&limit=${limit}&term=${encodeURIComponent(t.toLowerCase())}`, 3600);
  return (j?.results?.songs?.data ?? []).map(toSong);
}

export async function getSong(id: string): Promise<Song | null> {
  if (!/^\d{1,20}$/.test(id)) return null;
  const j = await get(`/songs/${id}`, 86400);
  return j?.data?.[0] ? toSong(j.data[0]) : null;
}

/** "back-in-black" for URLs; ids carry the identity, the slug is for people. */
export const slugify = (s: string) =>
  s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80) || 'song';

export const songPath = (s: Pick<Song, 'id' | 'name' | 'artist'>) => `/song/${s.id}-${slugify(`${s.name} ${s.artist}`)}`;

/** Songs with this ISRC (several releases can share one); the earliest-listed one stands for it. */
export async function songByIsrc(isrc: string): Promise<Song | null> {
  if (!/^[A-Z]{2}[A-Z0-9]{3}\d{7}$/i.test(isrc)) return null;
  const j = await get(`/songs?filter[isrc]=${isrc.toUpperCase()}`, 86400);
  const all: Song[] = (j?.data ?? []).map(toSong);
  return all.sort((a, b) => (a.year ?? 9999) - (b.year ?? 9999))[0] ?? null;
}
