#!/usr/bin/env node
// "By the tone" lists for the Songs tab's Lists view, built from the research (src/data/estimates.json,
// song-tunings.json, song-rigs.json): high-gain riffs, clean tones, wah solos, drop D… Each song's album, year and
// cover come from the catalog (the same artist + title match as catalog.build_featured), so lists show original
// albums with Cover Art Archive covers. Writes src/data/tone-lists.json in lists.json's shape plus blurb and note.
//   node scripts/build-tone-lists.mjs            (needs the Supabase CLI linked in ../tonehub-app)
//   node scripts/build-tone-lists.mjs --self-test
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { GUITAR_ACTS } from '../src/lib/guitar-acts.ts';
/** Same as catalog.match_key (and scripts/featured-sql.mjs key). */
const key = (s) => s.replace(/’/g, "'").replace(/&/g, 'and').toLowerCase().replace(/[^a-z0-9]+/g, '').replace(/^the/, '');

const N = 20;
const fmt = (v) => (Math.round(v) === v ? String(v) : v.toFixed(1));
const main = (parts) => parts.find((p) => p.part === 'Riff') ?? parts.find((p) => p.part === 'Clean') ?? parts[0];
const solo = (parts) => parts.find((p) => /solo/i.test(p.part));
const sure = (p) => p && p.confidence !== 'low';

/** The lists: [slug, title, blurb, pick(song) -> note | null], from estimates (e), tunings (t) or rigs (r). */
export const DEFS = [
  ['high-gain-riffs', 'High-gain riffs', 'Riffs with the gain at 8 or more on ToneHub’s reference amp.', 'e',
    (s) => { const p = main(s.parts); return sure(p) && p.part === 'Riff' && p.gain >= 8 ? `Gain ${fmt(p.gain)}` : null; }],
  ['crunch-rhythm', 'Crunch rhythm', 'Classic crunch: riffs with the gain between 4 and 6.5.', 'e',
    (s) => { const p = main(s.parts); return sure(p) && p.part === 'Riff' && p.gain >= 4 && p.gain <= 6.5 ? `Gain ${fmt(p.gain)}` : null; }],
  ['clean-tones', 'Clean tones', 'Clean parts with the gain at 2 or less.', 'e',
    (s) => { const p = s.parts.find((x) => x.part === 'Clean') ?? main(s.parts); return sure(p) && p.gain <= 2 ? `Gain ${fmt(p.gain)}` : null; }],
  ['wah-solos', 'Wah solos', 'Solos played through a wah pedal.', 'e',
    (s) => { const p = solo(s.parts); return sure(p) && p.wah >= 4 ? `Wah ${fmt(p.wah)}` : null; }],
  ['neck-pickup-solos', 'Neck-pickup solos', 'Solos on the neck pickup: warm and round.', 'e',
    (s) => { const p = solo(s.parts); return sure(p) && p.pickup === 'neck' ? 'Neck pickup' : null; }],
  ['delay-and-echo', 'Delay and echo', 'Parts with a lot of delay.', 'e',
    (s) => { const p = s.parts.filter(sure).sort((a, b) => b.delay - a.delay)[0]; return p && p.delay >= 5 ? `Delay ${fmt(p.delay)}${p.delayMs ? ` · ${p.delayMs} ms` : ''}` : null; }],
  ['half-step-down', 'Half step down', 'Songs tuned down a half step (E♭ A♭ D♭ G♭ B♭ e♭), with a source.', 't',
    (t) => (/half step down/i.test(t.tuning) ? 'E♭ tuning' : null)],
  ['drop-d', 'Drop D', 'Songs in drop D (D A D G B E), with a source.', 't', (t) => (t.tuning === 'Drop D' ? 'Drop D' : null)],
  ['open-tunings', 'Open tunings', 'Songs in open G, D, E or A, with a source.', 't', (t) => (/^Open /.test(t.tuning) ? t.tuning : null)],
  ['original-rigs', 'Original rigs', 'Songs where we know the guitar, amp or effects used on the record, with sources.', 'r',
    (r) => { const p = r.parts?.find((x) => x.guitar || x.amp); return p ? (p.guitar?.name ?? p.amp?.name ?? null) : null; }],
];

/** Each list's songs, guitar-led acts first, then by artist fame; within an artist best-known first (catalog rank k);
 *  one song per artist per round so no artist fills a list. info(song) gives {k, fame} or null (unknown to the catalog). */
export function pick(defs, sources, lead, info = () => ({ k: 0, fame: 0 })) {
  return defs.map(([slug, title, blurb, src, fn]) => {
    const by = new Map();
    for (const [id, s] of Object.entries(sources[src])) {
      const note = fn(s); if (!note || !s.artist) continue;
      const i = info(s); if (!i) continue;
      const a = by.get(s.artist) ?? []; a.push({ id, name: s.name, artist: s.artist, note, ...i }); by.set(s.artist, a);
    }
    for (const a of by.values()) a.sort((x, y) => x.k - y.k);
    const fame = (a) => by.get(a)[0].fame;
    const artists = [...by.keys()].sort((a, b) => Number(lead.has(b)) - Number(lead.has(a)) || fame(b) - fame(a));
    const out = [];
    for (let r = 0; out.length < N && artists.some((a) => by.get(a).length > r); r++)
      for (const a of artists) if (by.get(a)[r] && out.length < N) out.push(by.get(a)[r]);
    return { slug, title, blurb, songs: out };
  });
}

/** Album, year and cover for each song from the catalog, one SQL round trip. The album is picked here rather than
 *  taken from catalog.songs (which can still hold a single until the next build_songs): every recording of the title,
 *  then the named album if given (picks), else the original studio album, earliest first. */
function albums(songs) {
  const q = (s) => `'${s.replace(/'/g, "''")}'`;
  const vals = [...new Map(songs.map((s) => [`${key(s.artist)}|${key(s.name)}`, s])).values()]
    .map((s) => `(${q(key(s.artist))},${q(key(s.name))},${q(s.album ? key(s.album) : '')})`).join(',');
  const sql = `with v(ak, tk, lk) as (values ${vals}),
arts as (select a.mbid, coalesce(a.fame, 0) fame, catalog.match_key(a.name) ak from catalog.artists a
  where catalog.match_key(a.name) in (select ak from v)),
hit as (select v.ak, v.tk, v.lk, arts.mbid amb, arts.fame, r.mbid from v join arts on arts.ak = v.ak
  join catalog.recordings r on r.artist_mbid = arts.mbid and catalog.match_key(r.title) = v.tk)
select distinct on (h.ak, h.tk) h.ak, h.tk, g.title album, g.year, g.mbid album_mbid, g.has_cover, h.fame,
  coalesce((select min(s.k) from catalog.songs s where s.artist_mbid = h.amb and catalog.match_key(s.title) = h.tk), 99999) k
from hit h join catalog.recording_release_groups t on t.recording_mbid = h.mbid
join catalog.release_groups g on g.mbid = t.release_group_mbid
order by h.ak, h.tk, h.fame desc, (h.lk <> '' and catalog.match_key(g.title) = h.lk) desc, g.canonical desc nulls last,
  (g.type = 'Album' and coalesce(cardinality(g.secondary_types), 0) = 0) desc, g.has_cover is false, g.year nulls last, g.mbid;`;
  const dir = mkdtempSync(join(tmpdir(), 'tl-')); writeFileSync(join(dir, 'q.sql'), sql);
  const out = execFileSync('supabase', ['db', 'query', '--remote', '--yes', '-f', join(dir, 'q.sql')],
    { cwd: new URL('../../tonehub-app/', import.meta.url).pathname, encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] });
  const rows = JSON.parse(out.slice(out.indexOf('{'))).rows ?? [];
  return new Map(rows.map((r) => [`${r.ak}|${r.tk}`, r]));
}
/** has_cover false = the archive has none; null = not checked yet (Art falls back to a lettered tile if it fails). */
const coverOf = (a) => (a && a.has_cover !== false ? `https://coverartarchive.org/release-group/${a.album_mbid}/front` : null);

if (process.argv.includes('--self-test')) {
  const e = { 1: { name: 'A', artist: 'Metallica', parts: [{ part: 'Riff', confidence: 'high', gain: 9, wah: 0, delay: 0 }] },
    2: { name: 'B', artist: 'Pop', parts: [{ part: 'Riff', confidence: 'high', gain: 8.5, wah: 0, delay: 0 }] },
    3: { name: 'C', artist: 'Metallica', parts: [{ part: 'Riff', confidence: 'low', gain: 9, wah: 0, delay: 0 }] } };
  const [hg] = pick(DEFS.slice(0, 1), { e }, new Set(['Metallica']), (x) => ({ k: x.name === 'A' ? 0 : 5, fame: x.artist === 'Pop' ? 99 : 1 }));
  assert.deepEqual(hg.songs.map((s) => s.name), ['A', 'B']);   // guitar act first, low confidence dropped
  assert.equal(hg.songs[0].note, 'Gain 9');
  console.log('self-test ok');
} else {
  const read = (f) => JSON.parse(readFileSync(new URL(`../src/data/${f}`, import.meta.url), 'utf8'));
  // song-tunings.json keeps the tuning in `name` and the song in `title`.
  const tl = Object.fromEntries(Object.entries(read('song-tunings.json')).map(([id, t]) => [id, { name: t.title, artist: t.artist, tuning: t.name }]));
  const sources = { e: read('estimates.json'), t: tl, r: read('song-rigs.json') };
  const picks = read('lists.json');
  const all = [...DEFS.flatMap(([, , , src, fn]) => Object.values(sources[src]).filter((x) => x.artist && fn(x))),
    ...picks.flatMap((l) => l.songs.filter((s) => !s.cover).flatMap((s) => [s, { ...s, name: s.name.replace(/\s*\((live|remaster(ed)?[^)]*)\)$/i, '') }]))];
  const found = albums(all);
  const look = (s) => found.get(`${key(s.artist)}|${key(s.name)}`) ?? null;
  // Picks (build-lists.mjs) with no cover get the catalog's album: the same one when it matches, else the original
  // studio album (their saved album is then a compilation like "A Decade of Hits").
  let filled = 0;
  const bare = (n) => n.replace(/\s*\((live|remaster(ed)?[^)]*)\)$/i, '');
  for (const l of picks) for (const s of l.songs) {
    const a = s.cover ? null : look(s) ?? look({ ...s, name: bare(s.name) });
    if (a && coverOf(a)) { Object.assign(s, { album: a.album, year: a.year ?? s.year, cover: coverOf(a) }); filled++; }
  }
  writeFileSync(new URL('../src/data/lists.json', import.meta.url), JSON.stringify(picks, null, 1) + '\n');
  console.log(`picks: ${filled} covers filled`);
  const out = pick(DEFS, sources, GUITAR_ACTS, look).map((l) => ({ slug: l.slug, title: l.title, blurb: l.blurb, kind: 'tone',
    songs: l.songs.map((s) => { const a = look(s); return { id: s.id, name: s.name, artist: s.artist, album: a.album, year: a.year, isrc: null,
      cover: coverOf(a), note: s.note }; }) }))
    .filter((l) => l.songs.length >= 8);
  writeFileSync(new URL('../src/data/tone-lists.json', import.meta.url), JSON.stringify(out, null, 1) + '\n');
  for (const l of out) console.log(`${l.title}: ${l.songs.length} songs (${l.songs.filter((s) => s.cover).length} with covers)`);
}
