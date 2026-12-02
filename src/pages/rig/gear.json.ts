/** The pickers' lists for Your rig: amps (name only), guitars and pedals (with knobs). Static, cached. */
import type { APIRoute } from 'astro';
import { AMPS, TYPE_LABEL } from '@/lib/amp/gear';
import guitars from '@/data/gear-guitars.json';
import pedals from '@/data/pedals.json';

export const prerender = true;
export const GET: APIRoute = () => new Response(JSON.stringify({
  amps: AMPS.map((a) => ({ slug: a.slug, brand: a.brand, model: a.model, type: TYPE_LABEL[a.type] })),
  guitars, pedals,
}), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=86400' } });
