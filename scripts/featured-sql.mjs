#!/usr/bin/env node
// The guitar songs that lead the first pages of Songs and Albums (tonehub-app migration 013): from the researched
// amp settings (src/data/estimates.json), songs with a solo or a confident crunch/high-gain tone, from artists where
// such songs are common (so a pop act with one guitar song doesn't lead). Prints SQL that reloads the seed and
// rebuilds the featured tables; run it after build-research.mjs:
//   node scripts/featured-sql.mjs > /tmp/featured.sql && (cd ../tonehub-app && supabase db query --remote --yes -f /tmp/featured.sql)
//   node scripts/featured-sql.mjs --self-test
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { GUITAR_ACTS } from '../src/lib/guitar-acts.ts';

/** Same as catalog.match_key in SQL: lowercase letters and digits only, no leading "the". */
export const key = (s) => s.replace(/’/g, "'").replace(/&/g, 'and').toLowerCase().replace(/[^a-z0-9]+/g, '').replace(/^the/, '');

/** How clearly a song is a guitar song: confident part, +2 for a solo, +1 for crunch or more. 3+ counts. */
export const score = (song) => Math.max(0, ...song.parts.filter((p) => p.confidence !== 'low')
  .map((p) => (p.confidence === 'high' ? 2 : 1) + (/solo/i.test(p.part) ? 2 : 0) + (p.gain >= 6 ? 1 : 0)));

/** [{artist, title, score}] for artists with 5+ guitar songs, or 3+ that are at least half of what was researched. */
export function featured(estimates) {
  const by = new Map();
  for (const s of Object.values(estimates)) {
    const a = by.get(s.artist) ?? { all: 0, songs: [] };
    a.all++; const v = score(s); if (v >= 3) a.songs.push({ artist: s.artist, title: s.name, score: v });
    by.set(s.artist, a);
  }
  return [...by.values()].filter((a) => a.songs.length >= 5 || (a.songs.length >= 3 && a.songs.length / a.all >= 0.5)).flatMap((a) => a.songs);
}

const q = (s) => `'${s.replace(/'/g, "''")}'`;
/** The curated guitar acts lead each round. shortcut: the "Jimi Hendrix" entry's top song is a posthumous track
 *  (his 1967-70 records are credited to The Jimi Hendrix Experience), so the Experience stands in for him here. */
export const leadKeys = (acts) => [...new Set([...acts].map((a) => key(a === 'Jimi Hendrix' ? 'The Jimi Hendrix Experience' : a)))];

export function sql(rows, acts = []) {
  const seen = new Set(), vals = [];
  for (const r of rows) {
    const k = `${key(r.artist)}|${key(r.title)}`;
    if (!key(r.title) || seen.has(k)) continue;
    seen.add(k); vals.push(`(${q(key(r.artist))},${q(key(r.title))},${r.score})`);
  }
  const lead = leadKeys(acts).map((k) => `(${q(k)})`).join(',');
  return `begin;\ntruncate catalog.featured_artists;\n${lead ? `insert into catalog.featured_artists (artist_key) values ${lead};\n` : ''}truncate catalog.featured_seed;\ninsert into catalog.featured_seed (artist_key, title_key, score) values\n${vals.join(',\n')};\ncommit;\nselect catalog.build_featured();\nselect (select count(*) from catalog.featured_songs) songs, (select count(*) from catalog.featured_albums) albums;\n`;
}

if (process.argv.includes('--self-test')) {
  assert.equal(key("The Guns N’ Roses"), 'gunsnroses');
  assert.equal(key('AC/DC'), 'acdc');
  const P = (part, confidence, gain) => ({ part, confidence, gain });
  assert.equal(score({ parts: [P('Riff', 'high', 7), P('Solo', 'medium', 7)] }), 4);
  assert.equal(score({ parts: [P('Clean', 'low', 1)] }), 0);
  const song = (artist, i, parts) => [`${artist}${i}`, { artist, name: `Song ${i}`, parts }];
  const est = Object.fromEntries([
    ...[1, 2, 3, 4, 5].map((i) => song('Rock', i, [P('Solo', 'medium', 6)])),
    ...[1, 2, 3, 4].map((i) => song('Pop', i, i === 1 ? [P('Solo', 'medium', 5)] : [P('Riff', 'low', 2)])),
  ]);
  assert.deepEqual([...new Set(featured(est).map((r) => r.artist))], ['Rock']);
  assert.match(sql([{ artist: "Guns N' Roses", title: "Sweet Child O' Mine", score: 4 }]), /\('gunsnroses','sweetchildomine',4\)/);
  assert.deepEqual(leadKeys(['Jimi Hendrix', 'AC/DC']), ['jimihendrixexperience', 'acdc']);
  assert.match(sql([], ['Metallica']), /insert into catalog.featured_artists \(artist_key\) values \('metallica'\)/);
  console.log('self-test ok');
} else {
  process.stdout.write(sql(featured(JSON.parse(readFileSync(new URL('../src/data/estimates.json', import.meta.url), 'utf8'))), GUITAR_ACTS));
}
