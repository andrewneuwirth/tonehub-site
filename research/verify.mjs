#!/usr/bin/env node
// Checks research results so only facts we can prove reach the site.
//   node research/verify.mjs <job>        e.g. tunings, rigs, settings, gear, photos
// Reads research/out/<job>/*.jsonl, writes research/verified/<job>.jsonl (kept) and research/rejected/<job>.jsonl
// (dropped, with the reason). Safe to re-run: pages are cached in research/.cache.
//
// Song facts (tunings, rigs, settings): every claim carries {url, quote}. The page at `url` is fetched and the quote
// must appear in its text (case, spacing and punctuation ignored). A claim whose quote isn't on its page is dropped.
// Gear: the manual/product URL must load. Photos: the Wikimedia Commons file must exist and have a free licence
// (CC0, public domain, CC BY, CC BY-SA); its author and licence are recorded for the credit line.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('.', import.meta.url).pathname;
const job = process.argv[2];
if (!job) { console.error('usage: node research/verify.mjs <tunings|rigs|settings|gear|photos>'); process.exit(1); }
const UA = 'ToneHubResearchCheck/1.0 (https://tonehub.app)';
const CACHE = join(ROOT, '.cache'); mkdirSync(CACHE, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const norm = (s) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/[’‘`´]/g, "'").replace(/[“”]/g, '"').replace(/[^a-z0-9]+/g, ' ').trim();

async function pageText(url) {
  const f = join(CACHE, createHash('sha1').update(url).digest('hex') + '.txt');
  if (existsSync(f)) return readFileSync(f, 'utf8');
  let text = '';
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml,*/*' }, redirect: 'follow', signal: AbortSignal.timeout(20000) });
    if (r.ok) text = (await r.text()).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"');
    else text = `__HTTP_${r.status}__`;
  } catch (e) { text = `__ERROR__ ${e.message}`; }
  writeFileSync(f, text);
  await sleep(400);
  return text;
}

async function quoteOnPage(c) {
  if (!c || !c.url || !c.quote) return 'missing url or quote';
  if (!/^https?:\/\//.test(c.url)) return 'bad url';
  const text = await pageText(c.url);
  if (text.startsWith('__')) return `page did not load (${text.slice(0, 40)})`;
  const q = norm(c.quote);
  if (q.split(' ').length < 4) return 'quote too short (need 4+ words)';
  return norm(text).includes(q) ? null : 'quote not found on page';
}

// Every {url, quote} object anywhere in a row.
function claims(row, path = '') {
  const out = [];
  if (row && typeof row === 'object') {
    if ('url' in row && 'quote' in row) out.push({ path, c: row });
    for (const [k, v] of Object.entries(row)) if (v && typeof v === 'object') out.push(...claims(v, path ? `${path}.${k}` : k));
  }
  return out;
}

async function commons(file) {
  const t = encodeURIComponent(`File:${file.replace(/^File:/i, '')}`);
  const r = await fetch(`https://commons.wikimedia.org/w/api.php?action=query&titles=${t}&prop=imageinfo&iiprop=extmetadata|url&format=json`, { headers: { 'User-Agent': UA } });
  const p = Object.values((await r.json()).query?.pages ?? {})[0];
  const m = p?.imageinfo?.[0]?.extmetadata;
  if (!m) return { error: 'file not on Commons' };
  const lic = (m.LicenseShortName?.value ?? '').trim();
  const free = /^(cc0|public domain|pd|cc by(-sa)? [0-9.]+)/i.test(lic) && !/nc|nd/i.test(lic);
  if (!free) return { error: `not a free licence: ${lic || 'unknown'}` };
  return { license: lic, author: (m.Artist?.value ?? '').replace(/<[^>]+>/g, '').trim(), source: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file.replace(/^File:/i, ''))}` };
}

const dir = join(ROOT, 'out', job);
if (!existsSync(dir)) { console.error(`nothing in research/out/${job}/`); process.exit(1); }
const rows = readdirSync(dir).filter((f) => f.endsWith('.jsonl')).flatMap((f) =>
  readFileSync(join(dir, f), 'utf8').split('\n').filter((l) => l.trim()).map((l, i) => { try { return JSON.parse(l); } catch { return { __bad: `${f}:${i + 1}` }; } }));
const kept = [], dropped = [];
let measured = null;
for (const row of rows) {
  if (row.__bad) { dropped.push({ row, reason: `not valid JSON at ${row.__bad}` }); continue; }
  if (job === 'photos') {
    if (!row.commons_file) { dropped.push({ row, reason: 'no commons_file' }); continue; }
    const c = await commons(row.commons_file); await sleep(300);
    c.error ? dropped.push({ row, reason: c.error }) : kept.push({ ...row, ...c });
    continue;
  }
  if (job === 'estimates') {
    // Estimates have no quotes: check shape and ranges, and compare the main part with ToneHub's measured tone.
    if (row.found === false) { kept.push(row); continue; }
    const PARTS = ['Riff', 'Solo', 'Clean', 'Chorus', 'Outro solo'];
    const K = ['gain', 'bass', 'mid', 'treble', 'presence', 'cab_tone', 'cab_res'];
    const bad = [];
    if (!row.artist || !row.title) bad.push('missing artist/title');
    if (!PARTS.includes(row.part)) bad.push(`part must be one of ${PARTS.join(', ')}`);
    for (const k of K) { const v = row.knobs?.[k]; if (typeof v !== 'number' || v < 0 || v > 10 || (v * 2) % 1) bad.push(`knobs.${k} must be 0-10 in 0.5 steps`); }
    if (row.knobs && K.every((k) => row.knobs[k] === 5)) bad.push('every knob at 5 (a non-answer)');
    if (!['high', 'medium', 'low'].includes(row.confidence)) bad.push('confidence must be high|medium|low');
    if (bad.length) { dropped.push({ row, reason: bad.join('; ') }); continue; }
    // Agreement with the measured preview (main part only): flag, don't delete.
    measured ??= JSON.parse(readFileSync(join(ROOT, '..', 'src', 'data', 'tone-matches.json'), 'utf8'));
    const m = row.apple_id && measured[row.apple_id];
    if (m && (row.part === 'Riff' || row.part === 'Clean')) {
      const dg = Math.abs(m.gain - row.knobs.gain), dt = Math.abs(m.treble - row.knobs.treble);
      row.__measured = { gain: m.gain, treble: m.treble, d_gain: dg, d_treble: dt };
      if (m.confidence !== 'low' && (dg > 2.5 || dt > 2.5)) dropped.push({ row, reason: `disagrees with measured tone (gain ${m.gain} vs ${row.knobs.gain}, treble ${m.treble} vs ${row.knobs.treble}): review`, flag: true });
    }
    kept.push(row);
    continue;
  }
  if (job === 'gear') {
    const t = row.source ? await pageText(row.source) : '__none__';
    t.startsWith('__') ? dropped.push({ row, reason: 'source (manual/product page) did not load' }) : kept.push(row);
    continue;
  }
  // Song facts: drop each unproven claim; keep the row if anything proven is left.
  const cs = claims(row);
  const failed = [];
  for (const { path, c } of cs) { const why = await quoteOnPage(c); if (why) { failed.push(`${path}: ${why}`); c.__failed = why; } }
  const ok = cs.length - failed.length;
  if (!cs.length) dropped.push({ row, reason: 'no sourced claims' });
  else if (!ok) dropped.push({ row, reason: failed.join('; ') });
  else kept.push({ ...row, __checked: { ok, failed } });
}
mkdirSync(join(ROOT, 'verified'), { recursive: true }); mkdirSync(join(ROOT, 'rejected'), { recursive: true });
writeFileSync(join(ROOT, 'verified', `${job}.jsonl`), kept.map((r) => JSON.stringify(r)).join('\n') + (kept.length ? '\n' : ''));
writeFileSync(join(ROOT, 'rejected', `${job}.jsonl`), dropped.map((r) => JSON.stringify(r)).join('\n') + (dropped.length ? '\n' : ''));
console.log(`${job}: ${rows.length} rows, ${kept.length} kept, ${dropped.length} dropped -> research/verified/${job}.jsonl`);
