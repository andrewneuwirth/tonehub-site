// Builds the site's research data from the checker's kept rows (research/verified/*.jsonl). Re-run any time the
// research agent adds batches:
//
//   node scripts/build-research.mjs
//
// - src/data/estimates.json: appleId -> {name, artist, parts: [...]} (lib/amp/estimates.ts PartSettings), from
//   verified/estimates.jsonl. Rows with found:false are skipped.
// - src/data/song-tunings.json: appleId -> {name, notes, url, capo, capoUrl}, from verified/tunings.jsonl.
// - src/data/amp-settings-estimated.json: each estimated song's main part (Riff, else Clean) on every amp with a
//   `tone` block, through the AmpTranslator port, in amp-settings.json's compact shape. Songs with a measured guitar
//   tone (tone-matches.json) are left out: amp pages show the measured one. Run after scripts/build-amps.mjs.
//   Shape: {songs: {id: {slug, name, artist, confidence, gain}}, amps: {slug: {cols: [knob], rows: [[id, channel, note, ...dial step per col]]}}}.
//   (+ amp-settings-estimated-count.json, the song count the amps index needs without the big file.)
//
// Rows without an apple_id are matched to an Apple Music song here, once: first against src/data/lists.json, then the
// Apple catalog search (iTunes Search API, which needs no key). Answers, misses included, are cached in
// scripts/cache/apple-ids.json; delete a key there to retry it. Unmatched songs are listed at the end. Pages never search.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const at = (p) => join(ROOT, p);
const jsonl = (p) => existsSync(at(p)) ? readFileSync(at(p), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];

// ---------- matching (tested in build-research.test.mjs) ----------
/** "Sweet Child O' Mine (Remastered 2011)" -> "sweetchildomine". */
export const norm = (s) => (s ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/\s[-–]\s.*(remaster|version|mix|edit|mono|stereo|live|single|from).*$/, '').replace(/\([^)]*\)|\[[^\]]*\]/g, '')
  .replace(/&/g, 'and').replace(/\bpart\b/g, 'pt').replace(/^the\s+/, '').replace(/[^a-z0-9]+/g, '');
export const keyOf = (artist, title) => `${artist}|${title}`.toLowerCase();
const LIVE = /\blive\b|karaoke|tribute|cover|instrumental|demo|acoustic version/i;
/** The Apple search result that is this song: same title, same artist, studio version first. */
export function pickSong(results, artist, title) {
  const a = norm(artist), t = norm(title);
  const ok = results.filter((s) => norm(s.name) === t && (norm(s.artist) === a || norm(s.artist).includes(a) || a.includes(norm(s.artist))));
  return ok.find((s) => !LIVE.test(`${s.name} ${s.album ?? ''}`)) ?? null;
}

// ---------- Apple catalog search ----------
// The public iTunes Search API: same catalog and song ids as Apple Music, no key. ~20 requests a minute, so paced.
let last = 0;
async function searchSongs(term) {
  const url = `https://itunes.apple.com/search?country=us&media=music&entity=song&limit=25&term=${encodeURIComponent(term.slice(0, 80))}`;
  for (let attempt = 0; attempt < 6; attempt++) {
    const wait = Math.max(0, last + 3100 - Date.now()) + (attempt ? 15000 * attempt : 0);
    if (wait) await new Promise((r) => setTimeout(r, wait));
    last = Date.now();
    const res = await fetch(url, { headers: { 'user-agent': 'ToneHubBot/0.1 (https://tonehub.app)' } }).catch(() => null);
    if (!res || res.status === 403 || res.status === 429 || res.status >= 500) continue;
    if (!res.ok) throw new Error(`iTunes search ${res.status}`);
    const j = await res.json();
    return (j.results ?? []).map((d) => ({ id: String(d.trackId), name: d.trackName, artist: d.artistName, album: d.collectionName }));
  }
  throw new Error('iTunes search kept failing');
}

const slugify = (s) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80) || 'song';

async function main() {
  const { songSettings, scaleSteps } = await import('../src/lib/amp/translator.ts');
  const { mainPart } = await import('../src/lib/amp/estimates.ts');
  const listSongs = JSON.parse(readFileSync(at('src/data/lists.json'), 'utf8')).flatMap((l) => l.songs);
  const byId = new Map(listSongs.map((s) => [s.id, s]));
  const byKey = new Map(listSongs.map((s) => [keyOf(s.artist, s.name), s]));
  const CACHE = at('scripts/cache/apple-ids.json');
  const cache = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, 'utf8')) : {};
  const unmatched = [];

  /** Apple song for a research row: its apple_id, a list song, the cache, or a catalog search. */
  async function resolve(r) {
    if (r.apple_id) { const s = byId.get(String(r.apple_id)) ?? cache[`id:${r.apple_id}`]; return { id: String(r.apple_id), name: s?.name ?? r.title, artist: s?.artist ?? r.artist }; }
    const k = keyOf(r.artist, r.title);
    const l = byKey.get(k) ?? listSongs.find((s) => norm(s.name) === norm(r.title) && norm(s.artist) === norm(r.artist));
    if (l) return { id: l.id, name: l.name, artist: l.artist };
    if (!(k in cache)) {
      const s = pickSong(await searchSongs(`${r.title} ${r.artist}`), r.artist, r.title);
      cache[k] = s ? { id: s.id, name: s.name, artist: s.artist } : null;
      mkdirSync(dirname(CACHE), { recursive: true });
      writeFileSync(CACHE, JSON.stringify(cache, null, 1) + '\n');
    }
    if (!cache[k] && !unmatched.includes(`${r.artist} - ${r.title}`)) unmatched.push(`${r.artist} - ${r.title}`);
    return cache[k];
  }

  // ---------- estimates ----------
  const estimates = {};
  let parts = 0;
  for (const r of jsonl('research/verified/estimates.jsonl')) {
    if (r.found === false || !r.part || !r.knobs) continue;
    const s = await resolve(r);
    if (!s) continue;
    const e = (estimates[s.id] ??= { name: s.name, artist: s.artist, parts: [] });
    if (e.parts.some((p) => p.part === r.part)) continue; // first row per part wins (batches are append-only)
    const k = r.knobs, fx = r.effects ?? {};
    e.parts.push({ part: r.part, start: r.start ?? null, confidence: r.confidence ?? null, pickup: r.pickup ?? null, guitar: r.guitar_type ?? null,
      gain: k.gain, bass: k.bass, mid: k.mid, treble: k.treble, presence: k.presence, cabTone: k.cab_tone ?? 5, cabResonance: k.cab_res ?? 5,
      reverb: fx.reverb ?? 0, delay: fx.delay ?? 0, delayMs: fx.delay_ms ?? null, chorus: fx.chorus ?? 0, wah: fx.wah ?? 0 });
    parts++;
  }
  writeFileSync(at('src/data/estimates.json'), JSON.stringify(estimates) + '\n');

  // ---------- tunings ----------
  const tunings = {};
  for (const r of jsonl('research/verified/tunings.jsonl')) {
    if (r.found === false || !r.tuning?.name) continue;
    const s = await resolve(r);
    if (!s || tunings[s.id]) continue;
    tunings[s.id] = { name: r.tuning.name, notes: r.tuning.notes ?? null, url: r.tuning.url, capo: r.capo?.fret ?? null, capoUrl: r.capo?.url ?? null };
  }
  writeFileSync(at('src/data/song-tunings.json'), JSON.stringify(tunings, null, 1) + '\n');

  // ---------- amp pages: main part on every amp ----------
  const measured = JSON.parse(readFileSync(at('src/data/tone-matches.json'), 'utf8'));
  const amps = JSON.parse(readFileSync(at('src/data/gear-amps.json'), 'utf8')).filter((a) => a.tone);
  const songs = {}, out = {};
  const todo = Object.entries(estimates).filter(([id]) => !measured[id]?.guitar).map(([id, e]) => [id, e, mainPart(e.parts)]);
  for (const [id, e, p] of todo) songs[id] = { slug: `${id}-${slugify(`${e.name} ${e.artist}`)}`, name: e.name, artist: e.artist, confidence: p.confidence, gain: p.gain };
  // Compact (the file is songs x amps): per amp the knob columns once, and per song the dial step of each column
  // (positions are always on the amp's dial steps); lib/amp/settings.ts turns steps back into text with dialText.
  for (const amp of amps) {
    const steps = scaleSteps(amp.tone.scale);
    const rs = todo.map(([id, , p]) => [id, songSettings(amp.slug, amp.panel, amp.tone, p)]);
    const cols = amp.panel.filter((l) => rs.some(([, r]) => r.knobs[l]));
    out[amp.slug] = { cols, rows: rs.map(([id, r]) => [id, r.channel, r.note, ...cols.map((c) => (r.knobs[c] ? Math.round(r.knobs[c].pos * steps) : null))]) };
  }
  writeFileSync(at('src/data/amp-settings-estimated.json'), JSON.stringify({ songs, amps: out }));
  writeFileSync(at('src/data/amp-settings-estimated-count.json'), JSON.stringify({ songs: todo.length }) + '\n'); // for lib/amp/gear.ts

  console.log(`estimates: ${Object.keys(estimates).length} songs, ${parts} parts; ${todo.length} songs added to ${amps.length} amp pages`);
  console.log(`tunings: ${Object.keys(tunings).length} songs`);
  console.log(`unmatched (${unmatched.length}):${unmatched.length ? '\n  ' + unmatched.join('\n  ') : ' none'}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
