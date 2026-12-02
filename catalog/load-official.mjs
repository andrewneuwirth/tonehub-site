#!/usr/bin/env node
// Loads the official flag and secondary types from data/out/release_groups.tsv (cols 8, 9) into catalog.release_groups
// (tonehub-app migration 20261202000014) without reloading anything else: only rows that differ from the column
// defaults (official = true, no secondary types) are sent, as chunked UPDATEs through the Supabase CLI.
//   node load-official.mjs [--dry]       (runs `supabase db query --remote` from ../../tonehub-app)
// shortcut: a group that goes back to the defaults in a newer dump isn't reset; reset all rows first if that matters.
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const APP = `${here}../../tonehub-app`;
const CHUNK = 4000;
const q = (s) => `'${s.replace(/'/g, "''")}'`;
const unesc = (s) => s.replace(/\\\\/g, '\\');   // COPY text escaping of the array literal

const rows = readFileSync(`${here}data/out/release_groups.tsv`, 'utf8').split('\n').filter(Boolean).map((l) => l.split('\t'))
  .map((r) => { if (r.length !== 9 || !['t', 'f'].includes(r[7])) throw new Error(`bad row: ${r[0]}`); return r; })
  .filter((r) => r[7] === 'f' || r[8] !== '{}');
console.error(`${rows.length} rows to update`);
const dir = mkdtempSync(`${tmpdir()}/rg-official-`);
for (let i = 0; i < rows.length; i += CHUNK) {
  const values = rows.slice(i, i + CHUNK).map((r) => `(${q(r[0])}::uuid, ${r[7] === 't'}, ${q(unesc(r[8]))}::text[])`).join(',\n');
  const file = `${dir}/chunk-${i / CHUNK}.sql`;
  writeFileSync(file, `update catalog.release_groups g set official = v.o, secondary_types = v.s
from (values\n${values}) v(mbid, o, s)
where g.mbid = v.mbid and (g.official, g.secondary_types) is distinct from (v.o, v.s);\n`);
  if (process.argv.includes('--dry')) { console.error(file); continue; }
  execFileSync('supabase', ['db', 'query', '--remote', '--yes', '-f', file], { cwd: APP, stdio: ['ignore', 'ignore', 'inherit'] });
  console.error(`${Math.min(i + CHUNK, rows.length)}/${rows.length}`);
}
