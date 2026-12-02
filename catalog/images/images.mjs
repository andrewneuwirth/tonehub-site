#!/usr/bin/env node
// Images for tonehub.app, the Leitwave way (film-music/packages/catalog/scripts/person-photos.mjs + mirror-covers.mjs):
// free Wikimedia Commons photos for people found through Wikidata (P434 = MusicBrainz artist id, image P18), credited,
// and Cover Art Archive fronts for release groups, all mirrored into R2 (tonehub-images, https://img.tonehub.app).
//
//   node images.mjs seed        MusicBrainz API: the songs in src/data/lists.json -> their artists, band members, credited
//                               people and release groups (out/seed.json). The priority slice; ~6 min at 1 req/s.
//   node images.mjs run         photos + covers for seed, then ../data/out/{artists,credits,release_groups}.tsv (the
//                               catalog import); waits for those files while the import runs, exits when all are done.
//   node images.mjs research    photos for the artists in research/verified/photos.jsonl (Commons files picked by hand)
//   node images.mjs --self-test
//
// Resumable: every finished item is in out/*.tsv or out/*.ndjson and is skipped next time; just run `run` again.
// Uploads go through the Cloudflare REST API with wrangler's OAuth token (as Leitwave does), paced under its
// ~1200 requests / 5 min limit, which is the bottleneck (~4 objects/s).
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync, statSync, rmSync, createReadStream } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash, createHmac } from 'node:crypto';
import { createInterface } from 'node:readline';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const UA = 'ToneHubBot/0.1 (https://tonehub.app)';
const HERE = import.meta.dirname, OUT = join(HERE, 'out'), CAT = join(HERE, '../data/out');
const ACCOUNT = '569aeaef067d311899cc3ac121c724e5', BUCKET = 'tonehub-images';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chunks = (xs, n) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));
const readNd = (f) => existsSync(join(OUT, f)) ? readFileSync(join(OUT, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
const readTsv = (p) => existsSync(p) ? readFileSync(p, 'utf8').split('\n').filter(Boolean).map((l) => l.split('\t')) : [];
const cell = (v) => v == null ? '\\N' : String(v).replace(/[\t\n\r\\]/g, ' ');
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

// ---------- pure helpers (self-tested) ----------
export const fileName = (v) => decodeURIComponent(v.replace(/^https?:\/\/commons\.wikimedia\.org\/wiki\/Special:FilePath\//, '')).replace(/_/g, ' ').trim();
export const plain = (html) => html == null ? null : (String(html).replace(/<[^>]*>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/\s+/g, ' ').trim().replace(/^(.+) \1$/, '$1').slice(0, 200) || null);
/** Keep CC0 / public domain / CC BY / CC BY-SA only (Commons' NonFree flag unset). */
export function freeLicence(m) {
  const name = plain(m.LicenseShortName?.value);
  if (!name || m.NonFree?.value === 'true' || /\b(NC|ND)\b|non-?commercial|no ?deriv|fair use|all rights/i.test(name)) return null;
  return /^(CC0|CC[- ]BY(-SA)?( \d|$)|CC[- ]PD|Public domain|PD\b|PD-|PDM|No restrictions)/i.test(name) ? name : null;
}
/** The square to keep: full width (or height), from 12% down the spare height, so a face near the top stays in. */
export function square(w, h) { const side = Math.min(w, h); return { sx: Math.floor((w - side) / 2), sy: Math.floor((h - side) * 0.12), side }; }
/** credits.tsv attrs column is a Postgres array literal like {guitar,"lead guitar"}. */
export const isGuitar = (type, attrs) => type === 'instrument' && /guitar/i.test(attrs ?? '');
export const creditText = (author, license) => `Photo: ${author ?? 'Unknown author'}, ${license}, via Wikimedia Commons`;

function selfTest() {
  assert.equal(fileName('http://commons.wikimedia.org/wiki/Special:FilePath/Angus%20Young_2015.jpg'), 'Angus Young 2015.jpg');
  assert.equal(freeLicence({ LicenseShortName: { value: 'CC BY-SA 4.0' } }), 'CC BY-SA 4.0');
  assert.equal(freeLicence({ LicenseShortName: { value: 'CC BY 2.0' } }), 'CC BY 2.0');
  assert.equal(freeLicence({ LicenseShortName: { value: 'Public domain' } }), 'Public domain');
  assert.equal(freeLicence({ LicenseShortName: { value: 'CC BY-NC 2.0' } }), null);
  assert.equal(freeLicence({ LicenseShortName: { value: 'GFDL' } }), null);
  assert.equal(freeLicence({ LicenseShortName: { value: 'CC BY-SA 3.0' }, NonFree: { value: 'true' } }), null);
  assert.equal(plain('<a href="x">Jane Doe</a> Jane Doe'), 'Jane Doe');
  assert.deepEqual(square(800, 1000), { sx: 0, sy: 24, side: 800 });
  assert.deepEqual(square(1000, 600), { sx: 200, sy: 0, side: 600 });
  assert.ok(isGuitar('instrument', '{"lead guitar"}') && isGuitar('instrument', '{"electric guitar"}') && !isGuitar('instrument', '{drums}') && !isGuitar('producer', '{}'));
  const sp = signPut({ host: 'a.r2.cloudflarestorage.com', kid: 'K', secret: 'S' }, 'people/x y.webp', Buffer.from('hi'), 'image/webp', new Date('2026-12-02T06:00:00Z'));
  assert.equal(sp.url, 'https://a.r2.cloudflarestorage.com/tonehub-images/people/x%20y.webp');
  assert.match(sp.headers.authorization, /^AWS4-HMAC-SHA256 Credential=K\/20261202\/auto\/s3\/aws4_request, SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date, Signature=[0-9a-f]{64}$/);
  console.log('self-test ok'); process.exit(0);
}

// ---------- polite HTTP ----------
function gate(n) { let free = n; const q = []; return async (fn) => { while (!free) await new Promise((r) => q.push(r)); free--; try { return await fn(); } finally { free++; q.shift()?.(); } }; }
function spaced(ms) { let at = 0; return async () => { const t = Math.max(Date.now(), at); at = t + ms; await sleep(t - Date.now()); }; }
/** JSON or bytes; null on 404. Backs off on 429/5xx/network errors. */
async function get(url, { as = 'json', lane = (f) => f(), pace = async () => {}, headers = {} } = {}) {
  for (let attempt = 0; attempt < 7; attempt++) {
    await pace();
    const r = await lane(async () => {
      try {
        const res = await fetch(url, { headers: { 'user-agent': UA, ...headers }, redirect: 'follow', signal: AbortSignal.timeout(90_000) });
        return { status: res.status, ra: res.headers.get('retry-after'), body: res.ok ? (as === 'json' ? await res.json() : Buffer.from(await res.arrayBuffer())) : (await res.body?.cancel(), null) };
      } catch (e) { return { status: 0, error: e.message }; }
    });
    if (r.status === 200) return r.body;
    if (r.status === 404) return null;
    if (r.status && r.status < 500 && r.status !== 429) throw new Error(`HTTP ${r.status} ${url.slice(0, 140)}`);
    await sleep(Math.max(+r.ra * 1000 || 0, 2000 * 2 ** attempt));
  }
  throw new Error(`kept failing: ${url.slice(0, 140)}`);
}

// ---------- R2 (S3-compatible API, SigV4) ----------
// Credentials are derived at runtime and kept in memory only: access key id = the API token's id, secret = sha256(token).
let S3;
async function s3Creds() {
  const tok = execFileSync('op', ['item', 'get', 'tonehub R2 account api token cloudlfare', '--fields', 'credential', '--reveal'], { encoding: 'utf8' }).trim();
  const acc = execFileSync('npx', ['wrangler', 'whoami'], { cwd: join(HERE, '../..'), encoding: 'utf8' }).match(/\b[0-9a-f]{32}\b/)[0];
  const v = await (await fetch(`https://api.cloudflare.com/client/v4/accounts/${acc}/tokens/verify`, { headers: { authorization: `Bearer ${tok}` } })).json();
  if (!v.success) throw new Error('R2 token verify failed');
  S3 = { host: `${acc}.r2.cloudflarestorage.com`, kid: v.result.id, secret: sha256(tok) };
}
const sha256 = (x) => createHash('sha256').update(x).digest('hex');
const hmac = (k, x) => createHmac('sha256', k).update(x).digest();
/** SigV4 headers for a PUT of `body` to /<BUCKET>/<key> (region auto, service s3). */
export function signPut({ host, kid, secret }, key, body, type, now = new Date()) {
  const amz = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, ''), day = amz.slice(0, 8);
  const path = `/${BUCKET}/` + key.split('/').map(encodeURIComponent).join('/'), hash = sha256(body);
  const h = { 'content-type': type, host, 'x-amz-content-sha256': hash, 'x-amz-date': amz };
  const names = Object.keys(h).sort().join(';');
  const creq = ['PUT', path, '', ...Object.keys(h).sort().map((k) => `${k}:${h[k]}`), '', names, hash].join('\n');
  const scope = `${day}/auto/s3/aws4_request`;
  const sig = createHmac('sha256', ['auto', 's3', 'aws4_request'].reduce(hmac, hmac('AWS4' + secret, day))).update(['AWS4-HMAC-SHA256', amz, scope, sha256(creq)].join('\n')).digest('hex');
  return { url: `https://${host}${path}`, headers: { ...h, authorization: `AWS4-HMAC-SHA256 Credential=${kid}/${scope}, SignedHeaders=${names}, Signature=${sig}` } };
}
const r2 = gate(+(process.env.UPLOAD_CONCURRENCY ?? 24));
let bytesUp = 0, puts = 0;
async function put(key, body, type) {
  if (!S3) { // 1Password locked: wrangler's own OAuth login, one CLI call per object (slow, for small runs)
    const f = join(tmpdir(), `r2-${process.pid}-${puts}`); writeFileSync(f, body);
    execFileSync('npx', ['wrangler', 'r2', 'object', 'put', `${BUCKET}/${key}`, '--file', f, '--content-type', type, '--cache-control', 'public, max-age=31536000, immutable', '--remote'], { cwd: join(HERE, '../..'), stdio: 'ignore' });
    rmSync(f); bytesUp += body.length; puts++; return;
  }
  for (let attempt = 0; ; attempt++) {
    const { status, text, ra } = await r2(async () => {
      try {
        const { url, headers } = signPut(S3, key, body, type);
        const r = await fetch(url, { method: 'PUT', body, signal: AbortSignal.timeout(60_000), headers: { ...headers, 'cache-control': 'public, max-age=31536000, immutable' } });
        return { status: r.status, text: await r.text(), ra: +r.headers.get('retry-after') || 0 };
      } catch (e) { return { status: 0, text: e.message }; }
    });
    if (status === 200) { bytesUp += body.length; puts++; return; }
    if (attempt >= 7 || (status && status < 500 && status !== 429)) throw new Error(`R2 ${key}: ${status} ${text.slice(0, 160)}`);
    await sleep(Math.max(ra * 1000, 1000 * 2 ** attempt));
  }
}

// ---------- seed: lists.json -> MusicBrainz ----------
const mbPace = spaced(1100);
const mb = (path) => get(`https://musicbrainz.org/ws/2/${path}${path.includes('?') ? '&' : '?'}fmt=json`, { pace: mbPace });
const EXCLUDE = /Compilation|Live|Remix|DJ-mix|Demo/;
async function seed() {
  const lists = JSON.parse(readFileSync(join(HERE, '../../src/data/lists.json'), 'utf8'));
  const songs = [...new Map(lists.flatMap((l) => l.songs).map((s) => [s.q, s])).values()];
  const people = new Map(), rgs = new Set(), artists = new Set();
  const addPerson = (id, name, why) => { if (!people.has(id)) people.set(id, { mbid: id, name, why }); };
  for (const [i, s] of songs.entries()) {
    const cover = s.cover?.match(/release-group\/([0-9a-f-]{36})/)?.[1];
    if (cover) rgs.add(cover);
    let rid = s.isrc ? (await mb(`isrc/${s.isrc}`))?.recordings?.[0]?.id : null;
    if (!rid) {
      const q = `recording:"${s.name.replace(/"/g, '')}" AND artist:"${s.artist.replace(/"/g, '')}"`;
      rid = (await mb(`recording?limit=1&query=${encodeURIComponent(q)}`))?.recordings?.[0]?.id;
    }
    if (!rid) { log(`  seed: no recording for ${s.q}`); continue; }
    const rec = await mb(`recording/${rid}?inc=artist-credits+releases+release-groups+artist-rels`);
    for (const c of rec['artist-credit'] ?? []) { addPerson(c.artist.id, c.artist.name, 'artist'); artists.add(c.artist.id); }
    for (const x of rec.relations ?? []) if (x.artist) addPerson(x.artist.id, x.artist.name, `${x.type}${x.attributes?.length ? ':' + x.attributes.join('|') : ''}`);
    if (!cover) {
      const groups = (rec.releases ?? []).map((r) => ({ ...r['release-group'], date: r.date ?? '9999' }))
        .filter((g) => g.id && !(g['secondary-types'] ?? []).some((t) => EXCLUDE.test(t))).sort((a, b) => a.date.localeCompare(b.date));
      const g = groups.find((g) => g.title?.toLowerCase() === s.album?.toLowerCase()) ?? groups.find((g) => g['primary-type'] === 'Album') ?? groups[0];
      if (g) rgs.add(g.id);
    }
    if (i % 25 === 0) log(`  seed songs ${i + 1}/${songs.length}`);
  }
  for (const id of artists) { // band members (Don Felder, Glenn Frey ...)
    const a = await mb(`artist/${id}?inc=artist-rels`);
    for (const x of a?.relations ?? []) if (x.type === 'member of band' && x.direction === 'backward' && x.artist) addPerson(x.artist.id, x.artist.name, 'member');
  }
  writeFileSync(join(OUT, 'seed.json'), JSON.stringify({ people: [...people.values()], rgs: [...rgs] }, null, 1));
  log(`seed: ${songs.length} songs -> ${people.size} people (${artists.size} artists), ${rgs.size} release groups`);
}

// ---------- the queues, in priority order ----------
/** Catalog import outputs, once finished (all present, last write > 2 min ago). */
function catalogReady() {
  const fs = ['artists.tsv', 'credits.tsv', 'release_groups.tsv'].map((f) => join(CAT, f));
  return fs.every(existsSync) && Date.now() - Math.max(...fs.map((f) => statSync(f).mtimeMs)) > 120_000;
}
async function queues() {
  const s = existsSync(join(OUT, 'seed.json')) ? JSON.parse(readFileSync(join(OUT, 'seed.json'), 'utf8')) : { people: [], rgs: [] };
  const people = [...s.people.map((p) => p.mbid)], rgs = [...s.rgs];
  if (!catalogReady()) return { people, rgs, complete: false };
  const arts = readTsv(join(CAT, 'artists.tsv')).map((r) => r[0]);
  const rank = new Map(arts.map((a, i) => [a, i]));
  for (const a of arts) people.push(a);
  for (const id of readTsv(join(CAT, 'release_groups.tsv')).map((r) => [r[0], rank.get(r[5]) ?? 1e9]).sort((a, b) => a[1] - b[1]).map((r) => r[0])) rgs.push(id); // not push(...): 414k args overflow the stack
  const guitar = new Map(), other = new Map();
  for await (const line of createInterface({ input: createReadStream(join(CAT, 'credits.tsv')), crlfDelay: Infinity })) {
    const [, a, , type, attrs] = line.split('\t');
    const m = isGuitar(type, attrs) ? guitar : other; m.set(a, (m.get(a) ?? 0) + 1);
  }
  const byCount = (m) => [...m].sort((a, b) => b[1] - a[1]).map((x) => x[0]);
  for (const p of [...byCount(guitar), ...byCount(other)]) people.push(p);
  return { people: [...new Set(people)], rgs: [...new Set(rgs)], complete: true };
}

// ---------- photos ----------
const sparqlPace = spaced(1500);
async function sparql(query) {
  for (let attempt = 0; attempt < 7; attempt++) {
    await sparqlPace();
    try {
      const r = await fetch('https://query.wikidata.org/sparql', {
        method: 'POST', signal: AbortSignal.timeout(90_000), body: new URLSearchParams({ query }),
        headers: { 'user-agent': UA, accept: 'application/sparql-results+json', 'content-type': 'application/x-www-form-urlencoded' },
      });
      const body = await r.text();
      if (r.ok) return JSON.parse(body).results.bindings;
      if (r.status !== 429 && r.status < 500) throw new Error(`SPARQL ${r.status}: ${body.slice(0, 200)}`);
      await sleep(Number(r.headers.get('retry-after')) * 1000 || 3000 * 2 ** attempt);
    } catch (e) { if (String(e.message).startsWith('SPARQL 4')) throw e; await sleep(3000 * 2 ** attempt); }
  }
  throw new Error('SPARQL kept failing');
}
const commons = gate(4);
const PHOTO_COLS = ['mbid', 'key', 'width', 'height', 'license', 'author', 'source_url', 'credit', 'qid', 'file', 'license_url'];
async function photos(all) {
  const wd = new Map(readNd('wikidata.ndjson').map((x) => [x.mbid, x]));
  const meta = new Map(readNd('commons.ndjson').map((x) => [x.file, x]));
  if (!existsSync(join(OUT, 'photos.tsv'))) writeFileSync(join(OUT, 'photos.tsv'), PHOTO_COLS.join('\t') + '\n');
  const done = new Set([...readTsv(join(OUT, 'photos.tsv')).map((r) => r[0]), ...readTsv(join(OUT, 'photo-skips.tsv')).filter((r) => !r[1].startsWith('error') && r[1] !== 'no P18 image').map((r) => r[0])]);
  const lead = new Map(readNd('enwiki.ndjson').map((x) => [x.mbid, x]));
  const fileOf = (m) => wd.get(m).file ?? lead.get(m)?.file ?? null;
  const todo = all.filter((m) => !done.has(m));
  log(`photos: ${all.length} people, ${todo.length} to do`);
  let n = 0;
  for (const batch of chunks(todo, 300)) {
    const need = batch.filter((m) => !wd.has(m));
    if (need.length) {
      const bs = await sparql(`SELECT ?v ?item ?img WHERE { VALUES ?v { ${need.map((v) => JSON.stringify(v)).join(' ')} } ?item wdt:P434 ?v . OPTIONAL { ?item wdt:P18 ?img } }`);
      const got = new Map();
      for (const b of bs) if (!got.has(b.v.value) || (!got.get(b.v.value).file && b.img)) got.set(b.v.value, { mbid: b.v.value, qid: b.item.value.split('/').pop(), file: b.img ? fileName(b.img.value) : null });
      const lines = need.map((m) => got.get(m) ?? { mbid: m, qid: null, file: null });
      appendFileSync(join(OUT, 'wikidata.ndjson'), lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
      for (const l of lines) wd.set(l.mbid, l);
    }
    // No P18: the English Wikipedia lead image of the article on the same item (the QID came from P434 = this mbid).
    for (const lb of chunks(batch.filter((m) => wd.get(m).qid && !wd.get(m).file && !lead.has(m)), 50)) {
      const e = await get('https://www.wikidata.org/w/api.php?' + new URLSearchParams({ action: 'wbgetentities', format: 'json', props: 'sitelinks',
        sitefilter: 'enwiki', ids: [...new Set(lb.map((m) => wd.get(m).qid))].join('|') }), { lane: commons });
      const title = new Map(lb.map((m) => [m, e?.entities?.[wd.get(m).qid]?.sitelinks?.enwiki?.title ?? null]));
      const titles = [...new Set([...title.values()].filter(Boolean))], img = new Map();
      if (titles.length) {
        const j = await get('https://en.wikipedia.org/w/api.php?' + new URLSearchParams({ action: 'query', format: 'json', formatversion: '2',
          prop: 'pageimages', piprop: 'name', titles: titles.join('|') }), { lane: commons });
        const back = new Map(titles.map((t) => [t, t]));
        for (const x of j?.query?.normalized ?? []) back.set(x.to, x.from);
        for (const pg of j?.query?.pages ?? []) if (pg.pageimage) img.set(back.get(pg.title) ?? pg.title, pg.pageimage.replace(/_/g, ' '));
      }
      const lines = lb.map((m) => ({ mbid: m, title: title.get(m), file: img.get(title.get(m)) ?? null }));
      appendFileSync(join(OUT, 'enwiki.ndjson'), lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
      for (const l of lines) lead.set(l.mbid, l);
    }
    await commonsInfo(batch.map(fileOf), meta);
    await Promise.all(batch.map(async (mbid) => {
      const w = wd.get(mbid);
      if (!w.qid) return skip(mbid, 'no wikidata item');
      if (await mirror(mbid, w.qid, fileOf(mbid), meta)) n++;
    }));
    writePhotosJson();
    log(`  photos: ${n} uploaded this run; ${puts} puts, ${(bytesUp / 1e6).toFixed(1)} MB up, ${(puts / ((Date.now() - T0) / 1000)).toFixed(1)} puts/s`);
  }
}

/** Commons file info (licence, author, thumb) for files not yet in `meta`; cached in out/commons.ndjson. */
async function commonsInfo(names, meta) {
  const files = [...new Set(names.filter((f) => f && !meta.has(f)))];
  for (const fb of chunks(files, 50)) {
    const j = await get('https://commons.wikimedia.org/w/api.php?' + new URLSearchParams({
      action: 'query', format: 'json', formatversion: '2', prop: 'imageinfo', iiprop: 'url|extmetadata|mime|size', iiurlwidth: '960',
      iiextmetadatafilter: 'Artist|LicenseShortName|LicenseUrl|NonFree', titles: fb.map((f) => 'File:' + f).join('|'),
    }), { lane: commons });
    const back = new Map(fb.map((f) => ['File:' + f, f]));
    for (const x of j?.query?.normalized ?? []) back.set(x.to, back.get(x.from));
    const lines = (j?.query?.pages ?? []).map((pg) => {
      const ii = pg.imageinfo?.[0], m = ii?.extmetadata ?? {};
      return { file: back.get(pg.title) ?? pg.title.replace(/^File:/, ''), ok: !!(ii && freeLicence(m)), missing: !ii,
        license: (ii && freeLicence(m)) ?? plain(m.LicenseShortName?.value), author: plain(m.Artist?.value),
        license_url: m.LicenseUrl?.value?.replace(/^http:/, 'https:') || null, page: ii?.descriptionurl?.replace(/^http:/, 'https:') ?? null,
        thumb: ii?.thumburl ?? ii?.url ?? null, w: ii?.thumbwidth ?? ii?.width, h: ii?.thumbheight ?? ii?.height };
    });
    appendFileSync(join(OUT, 'commons.ndjson'), lines.map((l) => JSON.stringify(l)).join('\n') + (lines.length ? '\n' : ''));
    for (const l of lines) meta.set(l.file, l);
  }
}
const skip = (mbid, why) => appendFileSync(join(OUT, 'photo-skips.tsv'), `${mbid}\t${why}\n`);
/** One person's photo: square crops at 512 and 160 to R2, a row in out/photos.tsv. True when uploaded. */
async function mirror(mbid, qid, file, meta) {
  const m = file && meta.get(file);
  if (!file) return skip(mbid, 'no P18 or enwiki lead image'), false;
  if (!m || m.missing) return skip(mbid, 'commons file missing'), false;
  if (!m.ok) return skip(mbid, `not free: ${m.license}`), false;
  const tmp = join(tmpdir(), 'tonehub-photos'); mkdirSync(tmp, { recursive: true });
  try {
    const bytes = await get(m.thumb, { as: 'bytes', lane: commons });
    if (!bytes) return skip(mbid, 'thumb 404'), false;
    const src = join(tmp, `${mbid}.src`); writeFileSync(src, bytes);
    // real pixel size of the file (the API's thumb size can be off by one or be the smaller original)
    const [pw, ph] = execFileSync('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', src], { encoding: 'utf8' }).match(/\d+$/gm).map(Number);
    const { sx, sy, side } = square(pw, ph);
    for (const size of [512, 160]) {
      const dst = join(tmp, `${mbid}-${size}.webp`);
      execFileSync('cwebp', ['-quiet', '-q', size > 300 ? '80' : '82', '-crop', sx, sy, side, side, '-resize', size, size, src, '-o', dst].map(String));
      await put(`people/${mbid}-${size}.webp`, readFileSync(dst), 'image/webp'); rmSync(dst);
    }
    rmSync(src);
    appendFileSync(join(OUT, 'photos.tsv'), [mbid, `people/${mbid}-512.webp`, 512, 512, m.license, m.author, m.page, creditText(m.author, m.license), qid, file, m.license_url].map(cell).join('\t') + '\n');
    return true;
  } catch (e) { skip(mbid, `error: ${e.message.slice(0, 160)}`); return false; }
}

/** research/verified/photos.jsonl: Commons files the research agent picked per artist mbid (checked: exists, free
 *  licence). Same mirroring and credit as the Wikidata photos; licence and author are re-read from Commons here. */
async function researchPhotos() {
  const rows = readFileSync(join(HERE, '../../research/verified/photos.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((r) => r.found && r.commons_file);
  const done = new Set(readTsv(join(OUT, 'photos.tsv')).map((r) => r[0]));
  const todo = [...new Map(rows.filter((r) => !done.has(r.mbid)).map((r) => [r.mbid, r])).values()];
  const meta = new Map(readNd('commons.ndjson').map((x) => [x.file, x]));
  log(`research photos: ${rows.length} rows, ${todo.length} to do`);
  await commonsInfo(todo.map((r) => r.commons_file), meta);
  let n = 0;
  for (const batch of chunks(todo, 25)) { n += (await Promise.all(batch.map((r) => mirror(r.mbid, null, r.commons_file, meta)))).filter(Boolean).length; writePhotosJson(); }
  log(`research photos: ${n} uploaded, ${todo.length - n} skipped (out/photo-skips.tsv)`);
}

/** src/data/photos.json, which the site reads until the database is loaded. */
function writePhotosJson() {
  const rows = readTsv(join(OUT, 'photos.tsv')).slice(1);
  writeFileSync(join(HERE, '../../src/data/photos.json'), JSON.stringify(Object.fromEntries(rows.map((r) => [r[0], { credit: r[7], source: r[6] }])), null, 1) + '\n');
}
const T0 = Date.now();

// ---------- covers ----------
const caa = gate(6);
async function covers(all) {
  if (!existsSync(join(OUT, 'covers.tsv'))) writeFileSync(join(OUT, 'covers.tsv'), 'rgid\thas500\thas250\n');
  const done = new Set(readTsv(join(OUT, 'covers.tsv')).map((r) => r[0]));
  const todo = all.filter((r) => !done.has(r));
  log(`covers: ${all.length} release groups, ${todo.length} to do`);
  let n = 0, hit = 0, i = 0;
  const one = async (rg) => {
    try {
      const has = [];
      for (const size of [500, 250]) {
        const b = await get(`https://coverartarchive.org/release-group/${rg}/front-${size}`, { as: 'bytes', lane: caa });
        if (b) await put(`covers/${rg}-${size}.jpg`, b, b[0] === 0x89 ? 'image/png' : 'image/jpeg');
        has.push(b ? 1 : 0);
        if (!b && size === 500) { has.push(0); break; } // no front at all
      }
      appendFileSync(join(OUT, 'covers.tsv'), `${rg}\t${has[0]}\t${has[1]}\n`);
      hit += has[0]; if (++n % 200 === 0) log(`  covers: ${n}/${todo.length}, ${hit} found, ${(bytesUp / 1e6).toFixed(1)} MB up`);
    } catch (e) { log(`  cover ${rg}: ${e.message}`); }
  };
  await Promise.all(Array.from({ length: 6 }, async () => { while (i < todo.length) await one(todo[i++]); }));
  log(`  covers: ${n} done this pass, ${hit} found`);
}

/** Every release group the import loaded (data/work/release_groups.tsv): Albums, then EPs, then Singles, each by artist
 *  fame (Wikipedia sitelinks, re-read every batch while that file fills). One CAA download per group: the 250 is made
 *  locally from the 500. Results also go to out/covers-db.tsv (rgid, has_cover) for loading into the database. */
const caaAll = gate(+(process.env.CAA_CONCURRENCY ?? 12));
async function coversAll() {
  const W = join(HERE, '../data/wikidata'), TYPE = { Album: 0, EP: 1, Single: 2 };
  if (!existsSync(join(OUT, 'covers.tsv'))) writeFileSync(join(OUT, 'covers.tsv'), 'rgid\thas500\thas250\n');
  if (!existsSync(join(OUT, 'covers-db.tsv'))) writeFileSync(join(OUT, 'covers-db.tsv'), readTsv(join(OUT, 'covers.tsv')).slice(1).map((r) => `${r[0]}\t${r[1]}\n`).join(''));
  const done = new Set(readTsv(join(OUT, 'covers.tsv')).map((r) => r[0]));
  const qid = new Map(readTsv(join(W, 'artists.tsv')).map((r) => [r[0], r[1]]));
  const left = readTsv(join(HERE, '../data/work/release_groups.tsv')).filter((r) => !done.has(r[0])).map((r) => ({ id: r[0], t: TYPE[r[2]] ?? 3, q: qid.get(r[5]), a: r[5] }));
  log(`covers-all: ${left.length} release groups to do`);
  const tmp = join(tmpdir(), 'tonehub-covers'); mkdirSync(tmp, { recursive: true });
  const t0 = Date.now(); let n = 0, hit = 0;
  const one = async (rg) => {
    try {
      const b = await get(`https://coverartarchive.org/release-group/${rg}/front-500`, { as: 'bytes', lane: caaAll });
      if (b) {
        await put(`covers/${rg}-500.jpg`, b, b[0] === 0x89 ? 'image/png' : 'image/jpeg');
        const src = join(tmp, `${rg}.src`), dst = join(tmp, `${rg}-250.jpg`); writeFileSync(src, b);
        execFileSync('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '76', '-Z', '250', src, '--out', dst], { stdio: 'ignore' });
        await put(`covers/${rg}-250.jpg`, readFileSync(dst), 'image/jpeg'); rmSync(src); rmSync(dst);
      }
      appendFileSync(join(OUT, 'covers.tsv'), `${rg}\t${b ? 1 : 0}\t${b ? 1 : 0}\n`);
      appendFileSync(join(OUT, 'covers-db.tsv'), `${rg}\t${b ? 1 : 0}\n`);
      n++; if (b) hit++;
    } catch (e) { log(`  cover ${rg}: ${e.message.slice(0, 160)}`); }
  };
  while (left.length) {
    const fame = new Map(readTsv(join(W, 'sitelinks.tsv')).map((r) => [r[0], +r[1]]));
    for (const r of left) r.f = fame.get(r.q) ?? 0;
    left.sort((x, y) => x.t - y.t || y.f - x.f || (x.a < y.a ? -1 : x.a > y.a ? 1 : 0));
    const batch = left.splice(0, 2000); let i = 0;
    await Promise.all(Array.from({ length: 16 }, async () => { while (i < batch.length) await one(batch[i++].id); }));
    const secs = (Date.now() - t0) / 1000;
    log(`  covers-all: ${n} done, ${hit} found (${(100 * hit / n).toFixed(0)}%), ${(n / secs).toFixed(1)} groups/s, ${left.length} left (~${(left.length / (n / secs) / 3600).toFixed(1)} h), last fame ${batch.at(-1).f}`);
  }
}

// ---------- run ----------
const cmd = process.argv[2];
mkdirSync(OUT, { recursive: true });
if (cmd === '--self-test') selfTest();
else if (cmd === 'seed') await seed();
else if (cmd === 'research') { // small run: falls back to wrangler uploads when 1Password can't be unlocked
  try { await s3Creds(); } catch { log('1Password locked: uploading through wrangler instead'); }
  await researchPhotos();
}
else if (cmd === 'probe') { // re-puts one existing object through the S3 API, to check the credentials and signer
  // and times re-putting every mirrored cover (same bytes, so harmless) to measure throughput
  await s3Creds();
  const keys = readTsv(join(OUT, 'covers.tsv')).filter((r) => r[1] === '1').flatMap((r) => [`covers/${r[0]}-500.jpg`, `covers/${r[0]}-250.jpg`]);
  const bodies = await Promise.all(keys.map(async (k) => Buffer.from(await (await fetch(`https://img.tonehub.app/${k}`)).arrayBuffer())));
  const t = Date.now(); await Promise.all(keys.map((k, i) => put(k, bodies[i], 'image/jpeg')));
  log(`probe: ${keys.length} puts in ${((Date.now() - t) / 1000).toFixed(1)} s = ${(keys.length / ((Date.now() - t) / 1000)).toFixed(1)} puts/s`);
}
else if (cmd === 'run') {
  await s3Creds();
  if (!existsSync(join(OUT, 'seed.json'))) await seed();
  const photoLoop = async () => { // low priority next to the covers: shares the R2 lane, uses its own Commons lane
    for (;;) {
      const q = await queues();
      await photos(q.people);
      if (q.complete) break;
      log('catalog import not finished yet (catalog/data/out); photos check again in 10 min');
      await sleep(600_000);
    }
  };
  await Promise.all([photoLoop(), process.env.NO_COVERS ? null : coversAll()]);
  log('all done');
} else { console.log('usage: images.mjs seed|run|--self-test'); process.exit(1); }
