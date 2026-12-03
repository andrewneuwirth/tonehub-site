/**
 * A song's tone on the visitor's own rig: the app's result screen rules, ported 1:1 from
 * - ToneHub/Screens/Match/ToneMatchModel.swift: MockToneSettings.setting(forAmpKnob:gainIsVolume:),
 *   setting(forGuitarKnob:), guitarLine(for:) (marked MOCK in the app: a first version of the pickup rule),
 *   matchedAmp(_:guitar:pedals:) (the translated-amp branch), KnobSetting.valueText / hint.
 * - ToneHub/Screens/Match/ToneAdjustments.swift: suggestedEffects (the gain rule; the site has no researched rigs),
 *   PedalCoverage, builtInEffect(forAmpKnob:pedals:), isBuiltInEffect, matchedPedals, setting(forPedalKnob:).
 * - ToneHub/Screens/Match/ResultExtras.swift: PedalsOnLine.summary ("TS9 + DD-8 on").
 * - ToneHub/Gear/AmpTone/AmpTranslator+Gear.swift: AmpSettings.setting(forKnob:) and knobSetting.
 * Not ported: amp-type selectors and the clean-channel Volume rule (the site has no selector data), and the modeler
 * "pick an amp model" note.
 */
import { DRIVE } from '../practice/pedals.ts';
import { dialNumber, panelRoles, profileFromTone, roleForPanelKnob, translate, fitHint, type ToneBlock } from './translator.ts';
import type { SongEffects } from './estimates.ts';

/** KnobSetting: a 0-10 number, a text ("On", "Your call"), or a position on the amp's own dial. */
export type KnobSetting = { name: string; number?: number; text?: string; dial?: { value: number; text: string } };
export const YOUR_CALL = 'Your call';
const fmt = (v: number) => (Math.round(v) === v ? String(v) : v.toFixed(1));
const isClock = (t: string) => t.includes(':');
/** KnobSetting.valueText. */
export function valueText(k: KnobSetting): string {
  if (k.number !== undefined) return fmt(k.number);
  if (k.dial) return isClock(k.dial.text) ? fmt(Math.round(k.dial.value * 2) / 2) : k.dial.text;
  return k.text ?? '';
}
/** KnobSetting.hint: where a clock dial's pointer sits ("noon", "2 o'clock", "1:30"). */
export function hint(k: KnobSetting): string | null {
  if (!k.dial || !isClock(k.dial.text)) return null;
  const [h, m] = k.dial.text.split(':');
  return m === '00' ? (h === '12' ? 'noon' : `${h} o'clock`) : k.dial.text;
}
/** Where the dial points, 0...10 (KnobSetting.dialValue). */
export const dialValue = (k: KnobSetting) => k.number ?? k.dial?.value ?? (k.text === 'On' ? 10 : 0);
export const isOpen = (k: KnobSetting) => k.text === YOUR_CALL;

/** MockToneSettings: ToneHub's 0-10 dials. `boost`: a drive pedal in front as a boost (not measured: false).
 *  `rig`: the song's researched effects (withRig(_:)); null uses the gain rule. */
export interface ToneSettings { gain: number; bass: number; mid: number; treble: number; presence: number; boost: boolean; rig?: SongEffects | null }
const num = (name: string, v: number): KnobSetting => ({ name, number: Math.round(Math.min(Math.max(v, 0), 10) * 2) / 2 });

/** MockToneSettings.setting(forAmpKnob:gainIsVolume:): the rule for amps without tone-stack data. */
export function settingForAmpKnob(s: ToneSettings, knob: string, gainIsVolume: boolean): KnobSetting {
  const k = knob.toLowerCase();
  if (gainIsVolume && k.startsWith('volume')) return num(knob, s.gain);
  if (k === 'overdrive') return { name: knob, text: s.gain >= 6.5 ? 'On' : 'Off' };
  if (k.includes('gain') || k.includes('drive') || k === 'pre' || k.includes('pre-amp')) return num(knob, s.gain);
  if (k.includes('distortion')) return num(knob, Math.max(0, s.gain - 4));
  if (k.includes('bass') || k === 'low') return num(knob, s.bass);
  if (k.includes('mid')) return num(knob, s.mid);
  if (k.includes('treble') || k === 'high') return num(knob, s.treble);
  if (k.includes('presence')) return num(knob, s.presence);
  if (k === 'tone cut') return num(knob, 10 - s.treble);
  if (k === 'tone') return num(knob, s.treble);
  if (k.includes('reverb')) return num(knob, s.gain > 6 ? 1.5 : 3);
  if (k.includes('master') || k.includes('volume') || k === 'post' || k.includes('level') || k === 'output') return { name: knob, text: YOUR_CALL };
  return num(knob, 5);
}

/** setting(forGuitarKnob:): volume up, tone a little rolled off for darker songs. */
export const settingForGuitarKnob = (s: ToneSettings, knob: string): KnobSetting =>
  knob.toLowerCase().includes('tone') ? { name: knob, number: Math.min(10, Math.round((s.treble + 2.5) * 2) / 2) } : { name: knob, number: 10 };

export interface Guitar { id: string; brand: string; model: string; short: string; type: string; knobs: string[] }
/** guitarLine(for:) (MOCK in the app): "Strat · Bridge pickup · Tone 8". Null when there is nothing to say.
 *  `pickup`: the part's estimated pickup (lib/amp/estimates.ts), which replaces the gain rule when known. */
export function guitarLine(s: ToneSettings, g: Guitar, pickup: string | null = null): string | null {
  const parts = [g.short];
  const type = g.type.toLowerCase();
  const onePickup = type.includes('· 1 ');
  const three = type.includes('3 ') || type.includes('hss') || type.includes('hsh');
  if (!onePickup) {
    if (pickup === 'bridge' || pickup === 'neck') parts.push(pickup === 'bridge' ? 'Bridge pickup' : 'Neck pickup');
    else if (pickup) parts.push(three && pickup !== 'both' ? (pickup === 'middle' ? 'Middle pickup' : pickup === 'bridge+middle' ? 'Bridge and middle' : 'Neck and middle') : three ? 'Middle pickup' : 'Both pickups');
    else if (s.gain >= 6.5) parts.push('Bridge pickup');
    else if (s.treble <= 5.5 && s.gain < 5) parts.push('Neck pickup');
    else parts.push(three ? 'Middle pickup' : 'Both pickups');
  }
  const tone = g.knobs.find((k) => k.toLowerCase().includes('tone'));
  if (tone) parts.push(`Tone ${valueText(settingForGuitarKnob(s, tone))}`);
  return parts.length > 1 ? parts.join(' · ') : null;
}

// ---------- effects (ToneAdjustments.swift) ----------
export interface SuggestedEffects { drive: boolean; driveAsBoost: boolean; compressor: boolean; gate: boolean; delay: boolean; reverb: boolean; mod: boolean; tremolo: boolean; delayLevel: number; reverbLevel: number; modLevel: number }
/** suggestedEffects: the researched rig's effects when there is one, else the gain rule. */
export function suggestedEffects(s: ToneSettings): SuggestedEffects {
  const baseReverb = s.gain >= 7 ? 1.5 : 2.5;
  const rig = s.rig;
  if (!rig) return { drive: s.boost || s.gain >= 7, driveAsBoost: s.boost && s.gain < 8, compressor: s.gain < 4.5, gate: s.gain >= 8, delay: s.gain >= 6.5, reverb: true,
    mod: false, tremolo: false, delayLevel: 3, reverbLevel: baseReverb, modLevel: 3 };
  const step = (base: number, amount: number) => Math.min(Math.max(base + amount, 1), 6);
  return { drive: rig.drive, driveAsBoost: rig.drive && rig.driveIsBoost && s.gain >= 5, compressor: rig.compressor, gate: s.gain >= 8, delay: rig.delay, reverb: true,
    mod: rig.mod, tremolo: rig.tremolo, delayLevel: step(3, rig.delayAmount), reverbLevel: rig.reverb ? step(3.5, rig.reverbAmount) : baseReverb, modLevel: step(3, rig.modAmount) };
}
export const MODULATION = new Set(['chorus', 'flanger', 'phaser', 'tremolo', 'vibrato', 'modulation', 'rotary', 'uni-vibe']);
export const TREMOLO = new Set(['tremolo', 'vibrato']);
/** PedalCoverage: which effect families the visitor's pedals carry (one owner per effect). */
export function coverage(categories: string[]) {
  const c = { drive: false, delay: false, reverb: false, mod: false, tremolo: false };
  for (const x of categories) {
    if (DRIVE.has(x)) c.drive = true;
    if (x === 'delay') c.delay = true;
    if (x === 'reverb') c.reverb = true;
    if (TREMOLO.has(x)) c.tremolo = true; else if (MODULATION.has(x)) c.mod = true;
  }
  return c;
}
export function isBuiltInEffect(knob: string): boolean {
  const k = knob.toLowerCase();
  return k === 'reverb tone' || k === 'delay time' || k === 'echo/rev' || k.includes('delay') || k.includes('reverb') || k.startsWith('booster')
    || ['mod', 'effect', 'fx', 'fx level', 'speed', 'intensity', 'depth'].includes(k);
}
/** builtInEffect(forAmpKnob:pedals:): the amp's own effect knobs, unless one of the visitor's pedals owns the effect. */
export function builtInEffect(s: ToneSettings, knob: string, cov: ReturnType<typeof coverage>): KnobSetting | null {
  if (!isBuiltInEffect(knob)) return null;
  const k = knob.toLowerCase(), fx = suggestedEffects(s);
  const drive = fx.drive && !cov.drive, delay = fx.delay && !cov.delay, reverb = fx.reverb && !cov.reverb, mod = fx.mod && !cov.mod, tremolo = fx.tremolo && !cov.tremolo;
  const n = (v: number): KnobSetting => ({ name: knob, number: Math.round(v * 2) / 2 });
  if (k === 'reverb tone') return n(5);
  if (k === 'delay time') return { name: knob, text: YOUR_CALL };
  if (k === 'echo/rev') return n(delay ? fx.delayLevel : reverb ? fx.reverbLevel : 0);
  if (k.includes('delay')) return n(delay ? fx.delayLevel : 0);
  if (k.includes('reverb')) return n(reverb ? fx.reverbLevel : 0);
  if (k.startsWith('booster')) return n(drive ? (fx.driveAsBoost ? 5 : 3.5) : mod ? fx.modLevel : 0);
  if (['mod', 'effect', 'fx', 'fx level'].includes(k)) return n(mod || tremolo ? fx.modLevel : 0);
  if (['speed', 'intensity', 'depth'].includes(k)) return n(tremolo ? 4 : 0);
  return null;
}

export interface PedalIn { id: string; short: string; category: string; knobs: { name: string; role: string }[] }
export interface MatchedPedal { id: string; name: string; category: string; isOn: boolean; settings: KnobSetting[] }
/** setting(forPedalKnob:category:boost:fx:). */
function settingForPedalKnob(s: ToneSettings, knob: { name: string; role: string }, category: string, boost: boolean, fx: SuggestedEffects): KnobSetting {
  const n = (v: number) => num(knob.name, v);
  const yours: KnobSetting = { name: knob.name, text: YOUR_CALL };
  switch (knob.role) {
    case 'gain': case 'drive': return n(boost ? 2.5 : s.gain - 3);
    case 'tone': case 'treble': return n(s.treble);
    case 'bass': return n(s.bass);
    case 'mid': return n(s.mid);
    case 'presence': return n(s.presence);
    case 'level': return boost ? n(7) : yours;
    case 'volume': case 'time': case 'pitch': case 'preset': return yours;
    case 'mix': return n(category === 'delay' ? fx.delayLevel : category === 'reverb' ? fx.reverbLevel : category === 'compressor' ? 6 : 4);
    case 'feedback': return n(3);
    case 'decay': return n(4);
    case 'pre_delay': return n(3);
    case 'rate': return n(3);
    case 'depth': return n(4);
    case 'modulation': return n(2);
    case 'reverb': return n(2);
    case 'sustain': return n(5);
    case 'threshold': case 'ratio': return n(4);
    default: return n(5);
  }
}
/** matchedPedals: which of the visitor's pedals are on, with every knob set. */
export function matchedPedals(s: ToneSettings, pedals: PedalIn[]): MatchedPedal[] {
  const fx = suggestedEffects(s);
  const order = s.gain >= 8 ? ['distortion', 'fuzz', 'overdrive', 'boost', 'saturation'] : ['overdrive', 'boost', 'distortion', 'fuzz', 'saturation'];
  const drive = fx.drive ? order.map((c) => pedals.find((p) => p.category === c)).find(Boolean) ?? null : null;
  const modPedal = pedals.find((p) => MODULATION.has(p.category) && !TREMOLO.has(p.category));
  return pedals.map((p) => {
    let isOn: boolean;
    if (DRIVE.has(p.category)) isOn = p.id === drive?.id;
    else if (p.category === 'compressor') isOn = fx.compressor;
    else if (p.category === 'noise gate') isOn = fx.gate;
    else if (p.category === 'delay') isOn = fx.delay;
    else if (p.category === 'reverb') isOn = fx.reverb;
    else if (MODULATION.has(p.category)) isOn = TREMOLO.has(p.category) ? fx.tremolo : fx.mod && p.id === modPedal?.id;
    else isOn = false;
    return { id: p.id, name: p.short, category: p.category, isOn, settings: p.knobs.map((k) => settingForPedalKnob(s, k, p.category, fx.driveAsBoost, fx)) };
  });
}
/** PedalsOnLine.summary: "TS9 + DD-8 on", or "Pedals off". */
export function pedalSummary(pedals: MatchedPedal[]): string {
  const on = pedals.filter((p) => p.isOn).map((p) => p.name);
  return on.length ? `${on.join(' + ')} on` : 'Pedals off';
}

// ---------- the amp card ----------
export interface AmpIn { slug: string; panel: string[]; tone: ToneBlock | null }
export interface MatchedAmp { knobs: KnobSetting[]; fitHint: string | null; channel: string | null; suggested: string[] }
export const isGainKnob = (k: string) => { const l = k.toLowerCase(); return !l.startsWith('post') && (l.includes('gain') || l.includes('drive') || l === 'pre' || l.includes('pre-amp')); };

/** matchedAmp(_:guitar:pedals:): the visitor's amp's own knobs at these settings. */
export function matchedAmp(s: ToneSettings, amp: AmpIn, pedals: PedalIn[]): MatchedAmp {
  const hasGainKnob = amp.panel.some(isGainKnob);
  const gainIsVolume = !hasGainKnob;
  const cov = coverage(pedals.map((p) => p.category));
  const p = amp.tone ? profileFromTone(amp.slug, amp.tone) : null;
  const t = p ? translate({ gain: s.gain / 10, bass: s.bass / 10, mid: s.mid / 10, treble: s.treble / 10, presence: s.presence / 10 }, p, null, panelRoles(amp.panel)) : null;
  const fromTranslated = (knob: string, v: { position: number; text: string }): KnobSetting =>
    p!.scale === '0-10' ? { name: knob, number: dialNumber(p!.scale, v.position) } : { name: knob, dial: { value: v.position * 10, text: v.text } };
  const suggested: string[] = [];
  const knobs = amp.panel.map((knob): KnobSetting => {
    const fx = builtInEffect(s, knob, cov);
    if (fx) { if (!isOpen(fx)) suggested.push(knob); return fx; }
    if (t) {
      if (gainIsVolume && knob.toLowerCase().startsWith('volume')) return fromTranslated(knob, t.gain);
      // AmpSettings.setting(forKnob:): the Crush's Overdrive switch follows the gain's channel.
      if (knob.toLowerCase() === 'overdrive' && t.channel !== null) return { name: knob, text: t.isDriveChannel ? 'On' : 'Off' };
      const role = roleForPanelKnob(knob);
      const v = role === 'gain' ? t.gain : role ? t.tone.find((x) => x.role === role) : undefined;
      if (v) return fromTranslated(knob, v);
    }
    return settingForAmpKnob(s, knob, gainIsVolume);
  });
  return { knobs, fitHint: t ? fitHint(t.fit) : null, channel: t?.channel ?? null, suggested };
}
