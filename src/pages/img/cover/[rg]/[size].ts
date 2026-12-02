/**
 * Album covers from the Cover Art Archive, served from tonehub.app: /img/cover/<release-group id>/<250|500|1200>.
 * CAA redirects to archive.org (~1 s); the first view fetches it, then the Workers Cache API keeps it 30 days.
 */
import type { APIRoute } from 'astro';

export const prerender = false;
const SIZES = new Set(['250', '500', '1200']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MONTH = 30 * 86400;

export const GET: APIRoute = async ({ params, request }) => {
  const { rg = '', size = '' } = params;
  if (!UUID.test(rg) || !SIZES.has(size)) return new Response('Not found', { status: 404 });
  const cache = (globalThis as unknown as { caches?: { default?: Cache } }).caches?.default;
  const key = new Request(new URL(`/img/cover/${rg}/${size}`, request.url).href);
  const hit = await cache?.match(key);
  if (hit) return hit;
  const res = await fetch(`https://coverartarchive.org/release-group/${rg}/front-${size}`, { headers: { 'User-Agent': 'ToneHub/1.0 (https://tonehub.app)' } });
  if (!res.ok || !(res.headers.get('content-type') ?? '').startsWith('image/')) {
    // Cache the miss at the edge for a day too: most catalog albums have no cover, and asking CAA again costs ~1 s each.
    const miss = new Response('Not found', { status: 404, headers: { 'Cache-Control': 'public, max-age=86400' } });
    await cache?.put(key, miss.clone());
    return miss;
  }
  const body = await res.arrayBuffer();
  const headers = { 'Content-Type': res.headers.get('content-type')!, 'Cache-Control': `public, max-age=${MONTH}, immutable` };
  await cache?.put(key, new Response(body, { headers }));
  return new Response(body, { headers });
};
