/**
 * Old static-site URLs (privacy.html etc., possibly linked from the App Store listing) go to their clean paths,
 * and every page carries the security headers that public/_headers gives static files. Server-rendered pages are the
 * same for everyone (no sign-in), so GET pages are kept in the edge cache for 10 minutes: repeat visits skip the
 * database and Apple Music calls. The key carries the build id, so a deploy starts fresh.
 */
import { defineMiddleware } from 'astro:middleware';

const OLD = /^\/(index|privacy|terms|support)\.html$/;
const PAGE_TTL = 600;
const edge = () => (globalThis as unknown as { caches?: { default?: Cache } }).caches?.default ?? null;
// Pages log a failed lookup (and render a "not loading" note) with console.error; such a page must not be cached.
// Counted per isolate, so a concurrent request's error also skips caching: the safe direction.
let errors = 0;
const logError = console.error.bind(console);
console.error = (...a: unknown[]) => { errors++; logError(...a); };
const cacheable = (req: Request, url: URL) => req.method === 'GET' && !url.pathname.startsWith('/api/') && !url.pathname.startsWith('/dev/');

export const onRequest = defineMiddleware(async (ctx, next) => {
  const m = ctx.url.pathname.match(OLD);
  if (m) return ctx.redirect(m[1] === 'index' ? '/' : `/${m[1]}`, 301);
  const cache = !import.meta.env.DEV && cacheable(ctx.request, ctx.url) ? edge() : null;   // dev: always fresh
  const key = cache ? new Request(`${ctx.url.origin}${ctx.url.pathname}${ctx.url.search}${ctx.url.search ? '&' : '?'}__b=${import.meta.env.BUILD_ID}`) : null;
  const hit = key ? await cache!.match(key) : undefined;
  if (hit) return hit;
  const before = errors;
  const res = await next();
  try {
    res.headers.set('X-Content-Type-Options', 'nosniff');
    res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.headers.set('X-Frame-Options', 'DENY');
    // The tuner listens to the mic (on tap, never recorded); every other page keeps it off.
    const mic = ctx.url.pathname === '/tools/tuner' ? '(self)' : '()';
    res.headers.set('Permissions-Policy', `camera=(), microphone=${mic}, geolocation=()`);
  } catch { /* immutable (redirect) */ }
  if (key && res.status === 200 && (res.headers.get('Content-Type') ?? '').includes('text/html') && !res.headers.has('Set-Cookie')) {
    try {
      res.headers.set('Cache-Control', `public, max-age=0, s-maxage=${PAGE_TTL}`);
      await cache!.put(key, res.clone());   // reads the whole body, so the page has finished rendering after this
      if (errors !== before) await cache!.delete(key);
    } catch { /* streaming or immutable: serve uncached */ }
  }
  return res;
});
