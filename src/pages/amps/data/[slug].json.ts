/** One amp's panel and tone data, for the client-side "On your rig" panel. */
import type { APIRoute } from 'astro';
import { AMPS, ampBySlug } from '@/lib/amp/gear';

export const prerender = true;
export function getStaticPaths() { return AMPS.map((a) => ({ params: { slug: a.slug } })); }
export const GET: APIRoute = ({ params }) => {
  const a = ampBySlug(params.slug)!;
  return new Response(JSON.stringify({ slug: a.slug, brand: a.brand, model: a.model, panel: a.panel, tone: a.tone }), { headers: { 'Content-Type': 'application/json' } });
};
