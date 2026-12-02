// Shared helpers: Postgres COPY text-format fields.
import { statfsSync } from 'node:fs';

/** One COPY text field: null -> \N; backslash, tab, newline, CR escaped. */
export const tsv = (v) => (v == null || v === '' ? '\\N' : String(v).replace(/\\/g, '\\\\').replace(/\t/g, '\\t').replace(/\n/g, '\\n').replace(/\r/g, '\\r'));
export const row = (...vs) => vs.map(tsv).join('\t') + '\n';
/** A Postgres array literal (goes through tsv() afterwards, which doubles the backslashes for COPY). */
export const pgArray = (xs) => '{' + xs.map((s) => '"' + s.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"').join(',') + '}';

export const MIN_FREE = 10 * 2 ** 30;
export function checkDisk(path) {
  const { bavail, bsize } = statfsSync(path);
  if (bavail * bsize < MIN_FREE) { console.error('free disk under 10 GB, aborting'); process.exit(2); }
}
