/** Each amp's drawing as an SVG file (for client islands like Your rig, which can't render Astro components). */
import type { APIRoute } from 'astro';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import AmpArt from '@/components/amp/AmpArt.astro';
import { AMPS, ampBySlug } from '@/lib/amp/gear';

export const prerender = true;
export function getStaticPaths() { return AMPS.map((a) => ({ params: { slug: a.slug } })); }
export const GET: APIRoute = async ({ params }) => {
  const a = ampBySlug(params.slug)!;
  const container = await AstroContainer.create();
  const svg = await container.renderToString(AmpArt, { props: { slug: a.slug, brand: a.brand, model: a.model, illustration: a.illustration, finish: a.finish, knobs: a.panel, tech: a.tech, size: 'card' } });
  return new Response(svg.replace(/<!--[\s\S]*?-->/g, '').trim(), { headers: { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'public, max-age=86400' } });
};
