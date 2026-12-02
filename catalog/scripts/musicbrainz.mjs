#!/usr/bin/env node
// Streams MusicBrainz JSON dumps (CC0 core data only) and builds the guitar-song catalog TSVs. Nothing big touches disk.
//   node scripts/musicbrainz.mjs release-group [dumpDir]  studio Album/EP/Single release groups of data/wikidata/artists.tsv
//     (+ secondary types; finish adds official = the group has an Official release)
//   node scripts/musicbrainz.mjs release [dumpDir]        one 22 GB pass: compact candidates (gzip) + best release per group
//   node scripts/musicbrainz.mjs finish                   candidates -> data/out/*.tsv (sort-based dedupe, low memory)
//   node scripts/musicbrainz.mjs --self-test
// dumpDir defaults to LATEST. Needs curl, xz, tar, shasum, sort on PATH.
// Licence: tags, genres, rating(s), annotation (CC BY-NC-SA) are never read: rows are shaped field by field from
// explicitly named CC0 keys, so those keys never reach any output.
import { spawn, execFileSync } from 'node:child_process';
import { createInterface } from 'node:readline';
import { createWriteStream, createReadStream, readFileSync, writeFileSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { createGzip, createGunzip } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { row, pgArray, checkDisk } from './lib.mjs';

const BASE = 'https://data.metabrainz.org/pub/musicbrainz/data/json-dumps';
const UA = 'ToneHubBot/0.1 (https://tonehub.app)';
const DATA = fileURLToPath(new URL('../data/', import.meta.url));
const WORK = `${DATA}work/`, OUT = `${DATA}out/`;
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;

export const PRIMARY = ['Album', 'EP', 'Single']; // index = rank when picking a recording's primary release group
export const EXCLUDE = new Set(['Compilation', 'Live', 'Remix', 'DJ-mix', 'Mixtape/Street', 'Demo', 'Interview', 'Audiobook', 'Spokenword']);
const COUNTRY_RANK = { US: 0, GB: 1, XW: 2, XE: 3 };

export const acText = (ac) => (ac ?? []).map((c) => (c.name ?? c.artist?.name ?? '') + (c.joinphrase ?? '')).join('');

/** Main artist mbid if the release group is kept, else null. */
export function keepReleaseGroup(rg, artists) {
  if (!PRIMARY.includes(rg['primary-type'])) return null;
  if ((rg['secondary-types'] ?? []).some((t) => EXCLUDE.has(t))) return null;
  return (rg['artist-credit'] ?? []).map((c) => c.artist?.id).find((id) => artists.has(id)) ?? null;
}

const credits = (rels) => (rels ?? []).filter((x) => x['target-type'] === 'artist' && x.artist?.id)
  .map((x) => [x.artist.id, x.artist.name, x.type, x.attributes ?? []]);

/** Compact candidate from a release row: only the CC0 fields the catalog uses. Video recordings are dropped. */
export function shapeRelease(r, artists, rgMain) {
  const events = r['release-events'] ?? [];
  const dates = [r.date, ...events.map((e) => e.date)].filter(Boolean).sort();
  const countries = [r.country, ...events.flatMap((e) => e.area?.['iso-3166-1-codes'] ?? [])].filter(Boolean);
  const tracks = [];
  for (const m of r.media ?? []) for (const t of m.tracks ?? []) {
    const rec = t.recording;
    if (!rec?.id || rec.video) continue;
    const ac = rec['artist-credit'] ?? t['artist-credit'];
    const main = (ac ?? []).map((c) => c.artist?.id).find((id) => artists.has(id)) ?? rgMain;
    tracks.push([rec.id, rec.title ?? t.title, rec.length ?? t.length ?? null, rec.isrcs ?? [], m.position, t.position, acText(ac), main, credits(rec.relations)]);
  }
  return { id: r.id, rg: r['release-group'].id, status: r.status ?? null, date: dates[0] ?? null, countries, tracks, credits: credits(r.relations) };
}

/** Sort key: Official first, then earliest date, then US/GB/XW/XE, then most tracks, then id (stable). */
export const releaseKey = (c) => [c.status === 'Official' ? 0 : 1, c.date ?? '9999', Math.min(4, ...c.countries.map((x) => COUNTRY_RANK[x] ?? 4)), -c.tracks.length, c.id];
export const better = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i]; return false; };
/** A recording's primary release group: Album, then EP, then Single; earliest first-release-date; then mbid. */
export const primaryRank = (type, date, rg) => `${PRIMARY.indexOf(type)}${date ?? '9999'}${rg}`;

function stream(entity, dir) {
  const url = `${BASE}/${dir}/${entity}.tar.xz`;
  const sum = `${WORK}${entity}.tar.xz.sha256`;
  console.error(`streaming ${url}`);
  // tee hashes the archive on the fly so it can be checked against the dump's SHA256SUMS.
  const sh = spawn('bash', ['-o', 'pipefail', '-c', `curl -sSfL -A "$UA" "$URL" | tee >(shasum -a 256 > "$SUM") | xz -dc -T0 | tar -xOf - mbdump/${entity}`],
    { env: { ...process.env, UA, URL: url, SUM: sum }, stdio: ['ignore', 'pipe', 'inherit'] });
  const done = async () => {
    const code = await new Promise((r) => (sh.exitCode !== null ? r(sh.exitCode) : sh.on('close', r)));
    const sums = await (await fetch(`${BASE}/${dir}/SHA256SUMS`, { headers: { 'user-agent': UA } })).text();
    const expected = sums.split('\n').find((l) => l.endsWith(`*${entity}.tar.xz`))?.split(' ')[0];
    let got = '';
    for (let i = 0; i < 60 && !got; i++) { try { got = readFileSync(sum, 'utf8').split(' ')[0]; } catch {} if (!got) await new Promise((r) => setTimeout(r, 500)); }
    return { dump: dir, pipe_exit: code, sha256: got, sha256_ok: !!got && got === expected };
  };
  return { lines: createInterface({ input: sh.stdout, crlfDelay: Infinity }), done, kill: () => sh.kill() };
}

const readTsv = (p) => readFileSync(p, 'utf8').split('\n').filter(Boolean).map((l) => l.split('\t'));
const writeAll = async (w, s) => { if (!w.write(s)) await new Promise((r) => w.once('drain', r)); };
const close = (w) => new Promise((r) => w.end(r));

async function releaseGroups(dir) {
  const artists = new Set(readTsv(`${DATA}wikidata/artists.tsv`).map((r) => r[0]));
  const out = createWriteStream(`${WORK}release_groups.tsv`);
  const names = new Map();
  const s = stream('release-group', dir);
  let read = 0, kept = 0, bad = 0;
  const t0 = Date.now();
  for await (const line of s.lines) {
    if (++read % 500000 === 0) console.error(`${read} read, ${kept} kept, ${Math.round((Date.now() - t0) / 1000)}s`);
    if (!(line.match(UUID) ?? []).some((u) => artists.has(u))) continue;
    let rg; try { rg = JSON.parse(line); } catch { bad++; continue; }
    const main = keepReleaseGroup(rg, artists);
    if (!main) continue;
    for (const c of rg['artist-credit']) if (artists.has(c.artist?.id)) names.set(c.artist.id, c.artist.name);
    await writeAll(out, row(rg.id, rg.title, rg['primary-type'], rg['first-release-date'], acText(rg['artist-credit']), main, pgArray(rg['secondary-types'] ?? [])));
    kept++;
  }
  await close(out);
  writeFileSync(`${WORK}mb_artist_names.tsv`, [...names].map(([id, n]) => row(id, n)).join(''));
  const meta = { ...(await s.done()), entity: 'release-group', read, kept, artists_matched: names.size, unparsable: bad, seconds: Math.round((Date.now() - t0) / 1000) };
  writeFileSync(`${WORK}release-group.meta.json`, JSON.stringify(meta, null, 2) + '\n');
  console.error(JSON.stringify(meta));
  if (meta.pipe_exit !== 0 || !meta.sha256_ok) process.exit(1);
}

async function releases(dir) {
  const artists = new Set(readTsv(`${DATA}wikidata/artists.tsv`).map((r) => r[0]));
  const rgMain = new Map(readTsv(`${WORK}release_groups.tsv`).map((r) => [r[0], r[5]]));
  const gz = createGzip({ level: 4 });
  const file = createWriteStream(`${WORK}candidates.ndjson.gz`);
  gz.pipe(file);
  const best = new Map(); // rg -> [key, releaseId]
  const s = stream('release', dir);
  let read = 0, kept = 0, bad = 0;
  const t0 = Date.now();
  for await (const line of s.lines) {
    if (++read % 500000 === 0) { console.error(`${read} read, ${kept} kept, ${Math.round((Date.now() - t0) / 1000)}s`); checkDisk(DATA); }
    if (!(line.match(UUID) ?? []).some((u) => rgMain.has(u))) continue;
    let r; try { r = JSON.parse(line); } catch { bad++; continue; }
    const rg = r['release-group']?.id;
    if (!rgMain.has(rg)) continue;
    const c = shapeRelease(r, artists, rgMain.get(rg));
    const key = releaseKey(c);
    const cur = best.get(rg);
    if (!cur || better(key, cur[0])) best.set(rg, [key, c.id]);
    await writeAll(gz, JSON.stringify(c) + '\n');
    kept++;
  }
  await new Promise((r) => { file.on('close', r); gz.end(); });
  writeFileSync(`${WORK}chosen.tsv`, [...best].map(([rg, [, id]]) => row(rg, id)).join(''));
  const meta = { ...(await s.done()), entity: 'release', read, candidates: kept, release_groups_with_release: best.size, unparsable: bad, seconds: Math.round((Date.now() - t0) / 1000) };
  writeFileSync(`${WORK}release.meta.json`, JSON.stringify(meta, null, 2) + '\n');
  console.error(JSON.stringify(meta));
  if (meta.pipe_exit !== 0 || !meta.sha256_ok) process.exit(1);
}

const sortFile = (args, src, dst) => execFileSync('bash', ['-c', `LC_ALL=C sort -S 2G -T "$W" -t "$(printf '\\t')" ${args} "$SRC" > "$DST"`], { env: { ...process.env, W: WORK, SRC: src, DST: dst }, stdio: 'inherit' });

async function finish() {
  const t0 = Date.now();
  mkdirSync(OUT, { recursive: true });
  const rgs = new Map(readTsv(`${WORK}release_groups.tsv`).map((r) => [r[0], r]));
  const chosen = new Map(readTsv(`${WORK}chosen.tsv`).map(([rg, id]) => [id, rg]));
  const recsTmp = createWriteStream(`${WORK}recordings.unsorted.tsv`);
  const credTmp = createWriteStream(`${WORK}credits.unsorted.tsv`);
  const links = createWriteStream(`${OUT}recording_release_groups.tsv`);
  const relCred = createWriteStream(`${OUT}release_credits.tsv`);
  const statusOf = new Map(); // rg -> chosen release's status; Official sorts first, so not Official = the group has no Official release
  let n = 0, linkRows = 0;
  for await (const line of createInterface({ input: createReadStream(`${WORK}candidates.ndjson.gz`).pipe(createGunzip()), crlfDelay: Infinity })) {
    if (!line.includes(`"id":"`)) continue;
    const c = JSON.parse(line);
    if (chosen.get(c.id) !== c.rg) continue;
    n++;
    statusOf.set(c.rg, c.status);
    const [, , type, date] = rgs.get(c.rg);
    const rank = primaryRank(type, date === '\\N' ? null : date, c.rg);
    for (const [rec, title, len, isrcs, disc, pos, ac, main, cr] of c.tracks) {
      await writeAll(recsTmp, row(rec, rank, title, len, isrcs.join(','), c.rg, c.id, disc, pos, ac, main));
      await writeAll(links, row(rec, c.rg, c.id, disc, pos)); linkRows++;
      for (const [a, name, t, attrs] of cr) await writeAll(credTmp, row(rec, a, name, t, pgArray(attrs)));
    }
    for (const [a, name, t, attrs] of c.credits) await writeAll(relCred, row(c.id, a, name, t, pgArray(attrs)));
  }
  await Promise.all([recsTmp, credTmp, links, relCred].map(close));
  // Dedupe recordings on several kept release groups: keep the row with the lowest primaryRank, drop the rank column.
  sortFile('-k1,1 -k2,2', `${WORK}recordings.unsorted.tsv`, `${WORK}recordings.sorted.tsv`);
  execFileSync('bash', ['-c', `awk -F'\\t' -v OFS='\\t' '$1 != prev { prev = $1; $2 = ""; sub(/\\t\\t/, "\\t"); print }' "$W/recordings.sorted.tsv" > "$O/tracks.tsv"`], { env: { ...process.env, W: WORK, O: OUT } });
  sortFile('-u', `${WORK}credits.unsorted.tsv`, `${OUT}credits.tsv`);
  for (const f of ['recordings.unsorted.tsv', 'recordings.sorted.tsv', 'credits.unsorted.tsv']) rmSync(`${WORK}${f}`);
  // Release groups with their chosen release, official flag and secondary types; artists that head at least one kept group, named as MusicBrainz names them.
  const relOf = new Map([...chosen].map(([id, rg]) => [rg, id]));
  writeFileSync(`${OUT}release_groups.tsv`, [...rgs.values()].filter((r) => relOf.has(r[0])).map((r) => [...r.slice(0, 6), relOf.get(r[0]), statusOf.get(r[0]) === 'Official' ? 't' : 'f', r[6] ?? '{}'].join('\t') + '\n').join(''));
  const mbName = new Map(readTsv(`${WORK}mb_artist_names.tsv`));
  const heads = new Set([...rgs.values()].map((r) => r[5]));
  const art = readTsv(`${DATA}wikidata/artists.tsv`).filter((r) => heads.has(r[0]));
  writeFileSync(`${OUT}artists.tsv`, art.map(([mb, q, label, g]) => row(mb, q, mbName.get(mb) ?? (label === '\\N' ? null : label), pgArray(g === '\\N' ? [] : g.split('|')))).join(''));
  const count = (f, filter = '') => Number(execFileSync('bash', ['-c', `${filter ? `grep -cE '${filter}'` : 'wc -l <'} "${OUT}${f}"`]).toString().trim());
  const meta = {
    chosen_releases: n, artists: art.length, release_groups: relOf.size, recordings: count('tracks.tsv'), recording_release_group_links: linkRows,
    isrcs: Number(execFileSync('bash', ['-c', `cut -f4 "${OUT}tracks.tsv" | grep -v '^\\\\N$' | tr ',' '\\n' | LC_ALL=C sort -u | wc -l`]).toString().trim()),
    credits: count('credits.tsv'), guitar_credits: count('credits.tsv', '\tinstrument\t.*guitar'), release_credits: count('release_credits.tsv'),
    release_guitar_credits: count('release_credits.tsv', '\tinstrument\t.*guitar'),
    bytes: Object.fromEntries(['artists', 'release_groups', 'tracks', 'recording_release_groups', 'credits', 'release_credits'].map((f) => [f, statSync(`${OUT}${f}.tsv`).size])),
    seconds: Math.round((Date.now() - t0) / 1000),
  };
  writeFileSync(`${OUT}meta.json`, JSON.stringify(meta, null, 2) + '\n');
  console.error(JSON.stringify(meta));
}

async function main() {
  const [cmd, dirArg] = process.argv.slice(2);
  assert(['release-group', 'release', 'finish'].includes(cmd), 'usage: musicbrainz.mjs release-group|release|finish [dumpDir]');
  mkdirSync(WORK, { recursive: true });
  checkDisk(DATA);
  if (cmd === 'finish') return finish();
  const dir = dirArg ?? (await (await fetch(`${BASE}/LATEST`, { headers: { 'user-agent': UA } })).text()).trim();
  if (cmd === 'release-group') return releaseGroups(dir);
  await releases(dir);
  await finish();
}

if (process.argv[2] === '--self-test') {
  const A = new Set(['acdc']);
  const ac = [{ name: 'AC/DC', joinphrase: ' feat. ', artist: { id: 'acdc', name: 'AC/DC' } }, { name: 'X', joinphrase: '', artist: { id: 'x', name: 'X' } }];
  assert.equal(acText(ac), 'AC/DC feat. X');
  assert.equal(keepReleaseGroup({ 'primary-type': 'Album', 'secondary-types': [], 'artist-credit': ac }, A), 'acdc');
  assert.equal(keepReleaseGroup({ 'primary-type': 'Album', 'secondary-types': ['Live'], 'artist-credit': ac }, A), null);
  assert.equal(keepReleaseGroup({ 'primary-type': 'Album', 'secondary-types': ['Soundtrack'], 'artist-credit': ac }, A), 'acdc');
  assert.equal(keepReleaseGroup({ 'primary-type': 'Broadcast', 'artist-credit': ac }, A), null);
  assert.equal(keepReleaseGroup({ 'primary-type': 'Single', 'artist-credit': [ac[1]] }, A), null);
  const rel = (x) => ({ 'target-type': 'artist', type: 'instrument', attributes: ['guitar'], artist: { id: 'ay', name: 'Angus Young' }, ...x });
  const r = {
    id: 'r1', status: 'Official', date: '', country: null, tags: [{ name: 'nope' }], genres: [{ name: 'nope' }], annotation: 'nope',
    'release-group': { id: 'g1' }, 'release-events': [{ date: '1980-07-25', area: { 'iso-3166-1-codes': ['GB'] } }],
    relations: [rel({ type: 'producer', attributes: [] }), { 'target-type': 'url', type: 'discogs', url: {} }],
    media: [{ position: 1, tracks: [
      { position: 1, title: 'Hells Bells', recording: { id: 'rec1', title: 'Hells Bells', length: 312000, isrcs: ['AUAP08000045'], 'artist-credit': [{ ...ac[0], joinphrase: '' }], relations: [rel(), rel({ 'target-type': 'work', artist: undefined, work: {} })] } },
      { position: 2, title: 'Video', recording: { id: 'v', video: true } },
    ] }],
  };
  const c = shapeRelease(r, A, 'acdc');
  assert.deepEqual(c, { id: 'r1', rg: 'g1', status: 'Official', date: '1980-07-25', countries: ['GB'], credits: [['ay', 'Angus Young', 'producer', []]],
    tracks: [['rec1', 'Hells Bells', 312000, ['AUAP08000045'], 1, 1, 'AC/DC', 'acdc', [['ay', 'Angus Young', 'instrument', ['guitar']]]]] });
  assert(!JSON.stringify(c).includes('nope'), 'NC fields leaked');
  const k = (o) => releaseKey({ status: 'Official', date: '1980', countries: ['DE'], tracks: [1], id: 'b', ...o });
  assert(better(k({}), k({ status: 'Bootleg', date: '1970' })));        // Official beats an earlier bootleg
  assert(better(k({ date: '1979' }), k({ countries: ['US'] })));        // earlier date beats country
  assert(better(k({ countries: ['XE', 'US'] }), k({ countries: ['GB'] }))); // any US event counts
  assert(better(k({ tracks: [1, 2] }), k({})));                        // more tracks
  assert(better(k({ date: '1980' }), k({ date: null })));              // undated last
  assert(!better(k({}), k({})));
  assert(primaryRank('Album', '1990', 'z') < primaryRank('Single', '1980', 'a'));
  assert(primaryRank('Album', '1980', 'z') < primaryRank('Album', '1990', 'a'));
  assert(primaryRank('EP', '2000', 'z') < primaryRank('EP', null, 'a'));
  assert.equal(row(null, 'a\tb\\c\n', 3), '\\N\ta\\tb\\\\c\\n\t3\n');
  assert.equal(row(pgArray(['electric guitar', 'say "hi"'])), '{"electric guitar","say \\\\"hi\\\\""}\n');
  console.log('ok');
} else await main();
