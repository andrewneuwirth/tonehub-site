/**
 * Old static-site URLs (privacy.html etc., possibly linked from the App Store listing) go to their clean paths,
 * and every page carries the security headers that public/_headers gives static files.
 */
import { defineMiddleware } from 'astro:middleware';

const OLD = /^\/(index|privacy|terms|support)\.html$/;

export const onRequest = defineMiddleware(async (ctx, next) => {
  const m = ctx.url.pathname.match(OLD);
  if (m) return ctx.redirect(m[1] === 'index' ? '/' : `/${m[1]}`, 301);
  const res = await next();
  try {
    res.headers.set('X-Content-Type-Options', 'nosniff');
    res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.headers.set('X-Frame-Options', 'DENY');
    // The tuner listens to the mic (on tap, never recorded); every other page keeps it off.
    const mic = ctx.url.pathname === '/tools/tuner' ? '(self)' : '()';
    res.headers.set('Permissions-Policy', `camera=(), microphone=${mic}, geolocation=()`);
  } catch { /* immutable (redirect) */ }
  return res;
});
