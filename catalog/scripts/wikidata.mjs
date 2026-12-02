#!/usr/bin/env node
// Rock / metal / blues / punk artists from the Wikidata Query Service (CC0) -> data/wikidata/artists.tsv
//   node scripts/wikidata.mjs            (~5 min)
//   node scripts/wikidata.mjs --self-test
// Genres: everything P279* under ROOTS. Artists: every item with a MusicBrainz artist id (P434) and a genre (P136),
// fetched in 100 slices by QID suffix and filtered here (in-closure genre; P31 human or a musical-ensemble class).
// One request at a time, 2 s apart, Retry-After honoured (pattern from film-music/packages/catalog/scripts/wikidata.mjs).
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { row } from './lib.mjs';

const ENDPOINT = 'https://query.wikidata.org/sparql';
const UA = 'ToneHubBot/0.1 (https://tonehub.app)';
const OUT = fileURLToPath(new URL('../data/wikidata/', import.meta.url));
const PAUSE_MS = 2000;

// Labels verified on Wikidata 2026-12-02. Most extras are already inside the rock/metal/punk closure; they are listed
// because Wikidata's subclass graph is patchy (heavy metal's closure is only 32 genres).
export const ROOTS = {
  Q11399: 'rock music', Q38848: 'heavy metal', Q9759: 'blues', Q3071: 'punk rock',
  Q11366: 'alternative rock', Q11365: 'grunge', Q183504: 'indie rock', Q83270: 'hard rock', Q613408: 'country rock',
  Q10926: 'emo', Q377910: 'post-hardcore', Q10922: 'hardcore punk', Q11363: 'screamo', Q828305: 'skate punk',
  Q598929: 'post-punk', Q7749: 'rock and roll', Q203720: 'rockabilly', Q209137: 'post-rock', Q272167: 'shoegaze',
  Q1132152: 'math rock', Q181861: 'noise rock', Q837837: 'power pop', Q186472: 'folk rock', Q189045: 'Britpop',
  Q206159: 'psychedelic rock', Q211573: 'garage rock', Q49451: 'progressive rock', Q193355: 'blues rock',
  Q379671: 'post-grunge', Q20378: 'alternative metal', Q263734: 'nu metal', Q483352: 'thrash metal',
  Q483251: 'death metal', Q132438: 'black metal', Q186170: 'doom metal', Q484344: 'progressive metal',
  Q720959: 'sludge metal', Q617240: 'stoner rock', Q183862: 'metalcore',
};
const HUMAN = 'Q5';
const ENSEMBLE = 'Q2088357'; // musical ensemble; musical group, band, duo... are subclasses

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let readyAt = 0, requests = 0;

async function sparql(query) {
  for (let attempt = 0; attempt < 6; attempt++) {
    await sleep(Math.max(0, readyAt - Date.now()));
    readyAt = Date.now() + PAUSE_MS;
    requests++;
    let res;
    try {
      res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'user-agent': UA, accept: 'application/sparql-results+json', 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ query }),
        signal: AbortSignal.timeout(90_000),
      });
    } catch (e) {
      if (e.name === 'TimeoutError') throw new Error('timeout');
      console.error(`  fetch error: ${e.message}`);
      readyAt = Date.now() + PAUSE_MS * 2 ** (attempt + 1);
      continue;
    }
    const body = await res.text();
    if (res.ok) { try { return JSON.parse(body).results.bindings; } catch { throw new Error('timeout'); } }
    if (body.includes('TimeoutException') || res.status === 504) throw new Error('timeout');
    if (res.status !== 429 && res.status < 500) throw new Error(`HTTP ${res.status}: ${body.slice(0, 300)}`);
    const ra = Number(res.headers.get('retry-after'));
    readyAt = Date.now() + (ra > 0 ? ra * 1000 : PAUSE_MS * 2 ** (attempt + 1));
    console.error(`  HTTP ${res.status}, waiting ${Math.round((readyAt - Date.now()) / 1000)}s`);
  }
  throw new Error('gave up after retries');
}

async function sliced(build, suffix) {
  try {
    const rows = await sparql(build(suffix));
    console.error(`  slice ${suffix}: ${rows.length}`);
    return rows;
  } catch (e) {
    if (e.message !== 'timeout' || suffix.length >= 4) throw e;
    console.error(`  slice ${suffix} timed out, splitting`);
    const rows = [];
    for (let d = 0; d < 10; d++) rows.push(...(await sliced(build, `${d}${suffix}`)));
    return rows;
  }
}

const qid = (uri) => uri?.slice(uri.lastIndexOf('/') + 1);
const list = (b) => (b?.value ? b.value.split('|').filter(Boolean) : []);
const LABEL = (x, l) => `OPTIONAL { ${x} rdfs:label ${l}e FILTER(LANG(${l}e) = "en") } OPTIONAL { ${x} rdfs:label ${l}m FILTER(LANG(${l}m) = "mul") } BIND(COALESCE(${l}e, ${l}m) AS ${l})`;
const QIDS = (v) => `(GROUP_CONCAT(DISTINCT STRAFTER(STR(${v}), "entity/"); separator="|") AS ${v}s)`;

const closureQuery = (roots) => `SELECT DISTINCT ?g ?l WHERE { VALUES ?root { ${roots.map((r) => `wd:${r}`).join(' ')} } ?g wdt:P279* ?root . ${LABEL('?g', '?l')} }`;
const artistsQuery = (suffix) => `
SELECT ?a (SAMPLE(?l) AS ?label) (GROUP_CONCAT(DISTINCT ?mb; separator="|") AS ?mbs) ${QIDS('?g')} ${QIDS('?t')} WHERE {
  ?a wdt:P434 ?mb ; wdt:P136 ?g . FILTER(STRENDS(STR(?a), "${suffix}"))
  OPTIONAL { ?a wdt:P31 ?t }
  ${LABEL('?a', '?l')}
} GROUP BY ?a`;

/** Keep an artist when it is a human or ensemble and has an in-closure genre; returns its rows (one per MB id) or []. */
export function shapeArtist(a, genres, ensembles) {
  if (!a.types.some((t) => t === HUMAN || ensembles.has(t))) return [];
  const g = [...new Set(a.genres.filter((x) => genres.has(x)).map((x) => genres.get(x)))].sort();
  if (!g.length) return [];
  return a.mbids.map((mb) => ({ mbid: mb.toLowerCase(), qid: a.qid, name: a.label, genres: g }));
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const t0 = Date.now();
  const genres = new Map();
  for (const b of await sparql(closureQuery(Object.keys(ROOTS)))) genres.set(qid(b.g.value), b.l?.value ?? qid(b.g.value));
  console.error(`genre closure: ${genres.size}`);
  const ensembles = new Set((await sparql(closureQuery([ENSEMBLE]))).map((b) => qid(b.g.value)));
  console.error(`ensemble classes: ${ensembles.size}`);
  const raw = [];
  for (let i = 0; i < 100; i++) raw.push(...(await sliced(artistsQuery, String(i).padStart(2, '0'))));
  // Suffixes 00-99 miss single-digit QIDs (Q1-Q9): none are artists.
  const seen = new Set();
  let out = '', dupes = 0, kept = 0;
  for (const b of raw) {
    const a = { qid: qid(b.a.value), label: b.label?.value ?? null, mbids: list(b.mbs), genres: list(b.gs), types: list(b.ts) };
    for (const r of shapeArtist(a, genres, ensembles)) {
      if (seen.has(r.mbid)) { dupes++; continue; }
      seen.add(r.mbid); kept++;
      out += row(r.mbid, r.qid, r.name, r.genres.join('|'));
    }
  }
  writeFileSync(`${OUT}artists.tsv`, out);
  writeFileSync(`${OUT}genres.tsv`, [...genres].map(([q, l]) => row(q, l)).join(''));
  const meta = { fetched: new Date().toISOString(), items_with_mb_and_genre: raw.length, genres: genres.size, artists: kept, duplicate_mbids: dupes, requests, seconds: Math.round((Date.now() - t0) / 1000) };
  writeFileSync(`${OUT}meta.json`, JSON.stringify(meta, null, 2) + '\n');
  console.error(JSON.stringify(meta));
}

if (process.argv[2] === '--self-test') {
  const genres = new Map([['Q11399', 'rock music'], ['Q11365', 'grunge']]);
  const ens = new Set(['Q5741069']);
  assert.deepEqual(shapeArtist({ qid: 'Q1', label: 'Nirvana', mbids: ['5B11F4CE-A62D-471E-81FC-A69A8278C7DA'], genres: ['Q11365', 'Q11399', 'Q37073'], types: ['Q5741069'] }, genres, ens),
    [{ mbid: '5b11f4ce-a62d-471e-81fc-a69a8278c7da', qid: 'Q1', name: 'Nirvana', genres: ['grunge', 'rock music'] }]);
  assert.deepEqual(shapeArtist({ qid: 'Q2', label: 'x', mbids: ['a'], genres: ['Q37073'], types: ['Q5'] }, genres, ens), []); // pop only
  assert.deepEqual(shapeArtist({ qid: 'Q3', label: 'x', mbids: ['a'], genres: ['Q11399'], types: ['Q95074'] }, genres, ens), []); // fictional character
  assert.equal(shapeArtist({ qid: 'Q4', label: 'x', mbids: ['a', 'b'], genres: ['Q11399'], types: ['Q5'] }, genres, ens).length, 2);
  console.log('ok');
} else await main();
