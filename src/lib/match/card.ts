// A match result on one amp, as the app's result card draws it. Ported from the ToneHub app:
// - Screens/Match/ToneMatchModel.swift: MockToneSettings.matchedAmp / setting(forAmpKnob:) / channelName, KnobSetting
//   (valueText, hint, clockWords).
// - Gear/GearStore.swift: ToneHubAmp (title, subtitle, knobs, closest(toGain:)).
// - Screens/Match/ToneAdjustments.swift: isBuiltInEffect (effect knobs are suggestions, never matched: left off here).
// The user's amp goes through the ported AmpTranslator (lib/amp/translator.ts songSettings), as the amp pages do.
import { songSettings, type ToneBlock } from '../amp/translator';
import type { Knobs } from './match';

/** One dial: where it points (0...10), the number shown big, the clock words under it, or an open "Your call" level. */
export interface CardKnob { label: string; value: number; text: string; hint: string | null; open: boolean }
export interface AmpCard {
  title: string; subtitle: string | null; channel: string | null; knobs: CardKnob[];
  /** AmpTranslator's ToneFit.hint: "Closest on this amp" when the residual is high. */
  fitHint: string | null; isToneHub: boolean;
}
export interface CardAmp { slug: string; brand: string; model: string; panel: string[]; tone: ToneBlock }

const clamp = (v: number) => Math.min(Math.max(v, 0), 10);
const half = (v: number) => Math.round(clamp(v) * 2) / 2;
const format = (v: number) => (Math.round(v) === v ? String(v) : v.toFixed(1));
const num = (label: string, v: number): CardKnob => ({ label, value: half(v), text: format(half(v)), hint: null, open: false });
const open = (label: string): CardKnob => ({ label, value: 0, text: 'Your call', hint: null, open: true });

/** ToneHubAmp.closest(toGain:) over the gain ladder, with title and subtitle. */
export function toneHubAmp(gain: number) {
  return gain < 4 ? { title: 'Studio Clean', subtitle: 'Breaks up when pushed' }
    : gain < 7 ? { title: 'Roadhouse', subtitle: 'Raw, medium gain' }
    : { title: 'Dark Stack', subtitle: 'Thick, dark rhythm' };
}

/** The ToneHub amp: all seven measured knobs (the app shows four; the web has room for presence and the cab pair). */
export function toneHubCard(k: Knobs): AmpCard {
  const amp = toneHubAmp(k.gain);
  return {
    title: `ToneHub ${amp.title}`, subtitle: amp.subtitle, channel: null, fitHint: null, isToneHub: true,
    knobs: [num('Gain', k.gain), num('Bass', k.bass), num('Mid', k.mid), num('Treble', k.treble), num('Presence', k.presence),
      num('Cab tone', k.cabTone), num('Cab body', k.cabResonance)],
  };
}

export function isBuiltInEffect(knob: string) {
  const k = knob.toLowerCase();
  return k === 'reverb tone' || k === 'delay time' || k === 'echo/rev' || k.includes('delay') || k.includes('reverb') || k.startsWith('booster')
    || ['mod', 'effect', 'fx', 'fx level', 'speed', 'intensity', 'depth'].includes(k);
}

/** "CH3" -> "3", "DIRTY" -> "Dirty", "OD1" stays (MockToneSettings.channelName). */
export function channelName(raw: string) {
  const upper = raw.toUpperCase();
  if (upper.startsWith('CH') && /^\d+$/.test(upper.slice(2))) return upper.slice(2);
  if (raw === upper && raw.length > 3 && /^[A-Za-z ]+$/.test(raw)) return raw.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
  return raw;
}

/** "12:00" -> "noon", "2:00" -> "2 o'clock", "1:30" stays (KnobSetting.clockWords). */
const clockWords = (t: string) => {
  const [h, m] = t.split(':');
  return m === '00' ? (h === '12' ? 'noon' : `${h} o'clock`) : t;
};

/** MockToneSettings.setting(forAmpKnob:): the rule for a knob the translation doesn't set. */
function ruleKnob(label: string, k: Knobs): CardKnob {
  const l = label.toLowerCase();
  if (l === 'overdrive') return { label, value: k.gain >= 6.5 ? 10 : 0, text: k.gain >= 6.5 ? 'On' : 'Off', hint: null, open: false };
  if (l.includes('gain') || l.includes('drive') || l === 'pre' || l.includes('pre-amp')) return num(label, k.gain);
  if (l.includes('distortion')) return num(label, Math.max(0, k.gain - 4));
  if (l.includes('bass') || l === 'low') return num(label, k.bass);
  if (l.includes('mid')) return num(label, k.mid);
  if (l.includes('treble') || l === 'high') return num(label, k.treble);
  if (l.includes('presence')) return num(label, k.presence);
  if (l === 'tone cut') return num(label, 10 - k.treble);
  if (l === 'tone') return num(label, k.treble);
  if (l.includes('master') || l.includes('volume') || l === 'post' || l.includes('level') || l === 'output') return open(label);
  return num(label, 5);
}

/** The match on the user's amp: the translated knobs in panel order, the rule for the rest, effects left off. */
export function ampCard(amp: CardAmp, k: Knobs): AmpCard {
  const s = songSettings(amp.slug, amp.panel, amp.tone, k);
  const knobs = amp.panel.filter((l) => !isBuiltInEffect(l)).map((label): CardKnob => {
    const v = s.knobs[label];
    if (!v) return ruleKnob(label, k);
    // A clock dial still reads 0...10 big, its clock position small under it (KnobSetting.valueText / hint).
    const clock = v.text.includes(':');
    return { label, value: v.pos * 10, text: clock ? format(Math.round(v.pos * 20) / 2) : v.text, hint: clock ? clockWords(v.text) : null, open: false };
  });
  return {
    title: `${amp.brand} ${amp.model}`, subtitle: null, channel: s.channel ? channelName(s.channel) : null,
    knobs, fitHint: s.note, isToneHub: false,
  };
}

/** "Boss Katana-50 MkII · Crunch · Gain 5.5 · Bass 6 · Middle 4.5 · Treble 7": the set knobs, not the open levels. */
export const copyText = (c: AmpCard) =>
  [c.title, c.channel, ...c.knobs.filter((x) => !x.open).map((x) => `${x.label} ${x.text}`)].filter(Boolean).join(' · ');
