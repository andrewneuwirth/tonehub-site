/**
 * The visitor's rig on this device (no account): localStorage "rig.amp" (amp slug from gear-amps.json, plain string),
 * "rig.guitar" (guitar id from gear-guitars.json, plain string), "rig.pedals" (JSON array of pedal ids, chain order).
 * The pedal-order tool's "pedalOrder.v1" list is offered as the starting point. Changes fire a "rig-change" event.
 */
export interface Rig { amp: string | null; guitar: string | null; pedals: string[] }
const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const str = (v: string | null) => { if (!v) return null; try { const j = JSON.parse(v); return typeof j === 'string' ? j : v; } catch { return v; } };

export function loadRig(): Rig {
  let pedals: string[] = [];
  try { const p = JSON.parse(read('rig.pedals') ?? '[]'); if (Array.isArray(p)) pedals = p.filter((x) => typeof x === 'string'); } catch { /* none */ }
  return { amp: str(read('rig.amp')), guitar: str(read('rig.guitar')), pedals };
}
export function saveRig(r: Rig) {
  try {
    r.amp ? localStorage.setItem('rig.amp', r.amp) : localStorage.removeItem('rig.amp');
    r.guitar ? localStorage.setItem('rig.guitar', r.guitar) : localStorage.removeItem('rig.guitar');
    localStorage.setItem('rig.pedals', JSON.stringify(r.pedals));
  } catch { /* private mode */ }
  dispatchEvent(new CustomEvent('rig-change'));
}
/** The pedal-order tool's chain (ids in order), if any. */
export function pedalOrderList(): string[] {
  try { const s = JSON.parse(read('pedalOrder.v1') ?? 'null'); return Array.isArray(s?.chain) ? s.chain.map((c: { id: string }) => c.id) : []; } catch { return []; }
}
export const hasRig = (r: Rig) => !!(r.amp || r.guitar || r.pedals.length);
