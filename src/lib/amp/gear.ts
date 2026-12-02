/** The amps from the app's gear catalog (src/data/gear-amps.json, built by scripts/build-amps.mjs) and their song settings. */
import data from '@/data/gear-amps.json';
import type { ToneBlock } from './translator';
import estimated from '@/data/amp-settings-estimated-count.json';

export interface AmpKnob { label: string; role: string; dial: string; group?: string }
export interface Amp {
  slug: string; brand: string; model: string; aka: string[]; kind: 'amp' | 'multi'; type: AmpType; tech: string | null;
  illustration: string; finish: string | null; verified: boolean; inAppPicker: boolean; songs?: number; panel: string[]; knobs: AmpKnob[]; channels: string[]; tone: ToneBlock | null;
}
export type AmpType = 'guitar' | 'multi' | 'bass' | 'acoustic';

export const AMPS = data as unknown as Amp[];
export const TYPE_LABEL: Record<AmpType, string> = { guitar: 'Guitar amp', multi: 'Multi-FX', bass: 'Bass amp', acoustic: 'Acoustic amp' };
export const ampBySlug = (slug: string | undefined) => AMPS.find((a) => a.slug === slug) ?? null;
/** Measured songs (build-amps.mjs) plus the estimated ones every amp with tone data gets (build-research.mjs). */
export const songCount = (slug: string) => { const a = AMPS.find((x) => x.slug === slug); return (a?.songs ?? 0) + (a?.tone ? estimated.songs : 0); };
/** The knobs a card draws: the app's panel for the amp (gear.json labels), in printed order. */
export const cardKnobs = (a: Amp): AmpKnob[] => a.panel.map((label) => a.knobs.find((k) => k.label === label || label.endsWith(k.label)) ?? { label, role: '', dial: 'unknown' });
