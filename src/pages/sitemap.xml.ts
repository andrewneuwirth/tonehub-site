/** Sitemap: the fixed pages, every scale page, every list, and every song on a list. Other song pages are found through links and search. */
import type { APIRoute } from 'astro';
import { LISTS } from '@/lib/lists';
import { songPath } from '@/lib/apple';
import { SHAPE_IDS, scalePath } from '@/lib/theory';

export const prerender = false;
const SITE = 'https://tonehub.app';
const COMPARE = ['', '/best-apps-for-amp-settings', ...['chatgpt', 'toneadapt', 'boss-tone-exchange', 'fender-tone', 'spark-tonecloud', 'tonex-tonenet', 'tone3000'].map((x) => `/tonehub-vs-${x}`)].map((p) => `/compare${p}`);

export const GET: APIRoute = () => {
  const paths = new Set(['/', '/songs', '/scales', '/match', '/app', '/support', '/privacy', '/terms', ...COMPARE]);
  for (const id of SHAPE_IDS) for (let r = 0; r < 12; r++) paths.add(scalePath(id, r));
  for (const l of LISTS) { paths.add(`/songs/${l.slug}`); for (const s of l.songs) paths.add(songPath(s)); }
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[...paths].map((p) => `  <url><loc>${SITE}${p}</loc></url>`).join('\n')}\n</urlset>\n`;
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
};
