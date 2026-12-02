// Fame for ranking artists: how many Wikipedias have an article (Wikidata sitelinks, CC0).
// Writes data/wikidata/sitelinks.tsv (qid, count). 50 ids per wbgetentities call, one call at a time, resumable.
import { readFileSync, appendFileSync, existsSync } from 'node:fs';
const UA = 'ToneHubBot/0.1 (https://tonehub.app)';
const OUT = 'data/wikidata/sitelinks.tsv';
const done = new Set(existsSync(OUT) ? readFileSync(OUT, 'utf8').split('\n').map((l) => l.split('\t')[0]).filter(Boolean) : []);
const qids = [...new Set(readFileSync('data/wikidata/artists.tsv', 'utf8').split('\n').map((l) => l.split('\t')[1]).filter((q) => /^Q\d+$/.test(q ?? '') && !done.has(q)))];
console.error(`${qids.length} to fetch (${done.size} done)`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (let i = 0; i < qids.length; i += 50) {
  const ids = qids.slice(i, i + 50);
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(`https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=sitelinks&ids=${ids.join('|')}`, { headers: { 'User-Agent': UA } });
    if (r.ok) {
      const j = await r.json();
      appendFileSync(OUT, ids.map((q) => `${q}\t${Object.keys(j.entities?.[q]?.sitelinks ?? {}).filter((k) => k.endsWith('wiki') && k !== 'commonswiki').length}\n`).join(''));
      break;
    }
    await sleep(Number(r.headers.get('retry-after') ?? 0) * 1000 || 5000 * (attempt + 1));
  }
  if ((i / 50) % 100 === 0) console.error(`${i + ids.length}/${qids.length}`);
  await sleep(250);
}
console.error('done');
