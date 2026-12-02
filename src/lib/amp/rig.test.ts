// The app's result rules (ToneMatchModel.swift, ToneAdjustments.swift, ResultExtras.swift) on the site.
import { describe, expect, it } from 'vitest';
import amps from '../../data/gear-amps.json';
import guitars from '../../data/gear-guitars.json';
import pedals from '../../data/pedals.json';
import { builtInEffect, coverage, guitarLine, matchedAmp, matchedPedals, pedalSummary, settingForAmpKnob, valueText, hint, type ToneSettings } from './rig';

const S = (gain: number, treble = 6, o: Partial<ToneSettings> = {}): ToneSettings => ({ gain, bass: 5, mid: 5, treble, presence: 5, boost: false, ...o });
const G = (id: string) => (guitars as { id: string }[]).find((g) => g.id === id) as never;
const P = (id: string) => (pedals as { id: string }[]).find((p) => p.id === id) as never;
const A = (slug: string) => (amps as { slug: string }[]).find((a) => a.slug === slug) as never;

describe('guitarLine (ToneMatchModel.swift, MOCK in the app)', () => {
  it('bridge at high gain, neck when dark and clean, middle on a 3-pickup guitar otherwise', () => {
    expect(guitarLine(S(7), G('fender.player-strat'))).toBe('Strat · Bridge pickup · Tone 8.5');
    expect(guitarLine(S(3, 5), G('fender.player-strat'))).toBe('Strat · Neck pickup · Tone 7.5');
    expect(guitarLine(S(5), G('fender.player-strat'))).toBe('Strat · Middle pickup · Tone 8.5');
    expect(guitarLine(S(5), G('gibson.sg-standard'))).toBe('SG · Both pickups · Tone 8.5');
  });
  it('one pickup: no pickup word; no tone knob: no tone', () => {
    expect(guitarLine(S(7), G('gibson.lp-junior'))).toBe('LP Junior · Tone 8.5');
    expect(guitarLine(S(7), G('kramer.baretta'))).toBeNull();
  });
});

describe('pedals (ToneAdjustments.swift)', () => {
  const rig = ['boss-cs-3-compression-sustainer', 'ibanez-ts9-tube-screamer', 'boss-ds-1-distortion', 'boss-dd-8-digital-delay', 'electro-harmonix-holy-grail-nano'].map(P).filter(Boolean);
  it('high gain: the distortion before the overdrive, delay and reverb on, compressor off', () => {
    const m = matchedPedals(S(8.5), rig);
    expect(m.filter((p) => p.isOn).map((p) => p.category)).toEqual(['distortion', 'delay', 'reverb']);
    expect(pedalSummary(m)).toMatch(/ on$/);
  });
  it('clean: compressor and reverb on, no drive', () => {
    const m = matchedPedals(S(3), rig);
    expect(m.filter((p) => p.isOn).map((p) => p.category)).toEqual(['compressor', 'reverb']);
  });
  it('drive knob at gain minus 3, levels are the player\'s call', () => {
    const ts9 = matchedPedals(S(7), [P('ibanez-ts9-tube-screamer')])[0];
    expect(ts9.isOn).toBe(true);
    const drive = ts9.settings.find((k) => /drive/i.test(k.name))!;
    expect(drive.number).toBe(4);
    expect(ts9.settings.find((k) => /level/i.test(k.name))!.text).toBe('Your call');
  });
  it('no pedals: "Pedals off"', () => expect(pedalSummary(matchedPedals(S(3), [P('boss-ds-1-distortion')]))).toBe('Pedals off'));
  it("a pedal owns its effect: the amp's reverb goes to 0", () => {
    expect(builtInEffect(S(5), 'Reverb', coverage([]))!.number).toBe(2.5);
    expect(builtInEffect(S(5), 'Reverb', coverage(['reverb']))!.number).toBe(0);
    expect(builtInEffect(S(8), 'Booster/Mod', coverage([]))!.number).toBe(3.5);
  });
});

describe('matchedAmp', () => {
  it('Katana: translated tone knobs, effects from the rule, levels open', () => {
    const m = matchedAmp(S(5), A('boss-katana-50-mkii'), []);
    const by = Object.fromEntries(m.knobs.map((k) => [k.name, valueText(k)]));
    expect(Object.keys(by)).toEqual(['Gain', 'Volume', 'Bass', 'Middle', 'Treble', 'Booster/Mod', 'Delay/FX', 'Reverb', 'Master']);
    expect(by.Volume).toBe('Your call');
    expect(by.Reverb).toBe('2.5');
    expect(m.suggested).toContain('Reverb');
  });
  it('a clock-dial amp shows a 0-10 number with the clock as the hint', () => {
    const m = matchedAmp(S(5), A('fender-mustang-lt25'), []);
    const gain = m.knobs.find((k) => k.name === 'Gain')!;
    expect(gain.dial).toBeTruthy();
    expect(hint(gain)).toMatch(/noon|o'clock|:/);
  });
  it('an amp without tone data falls back to the rule', () => {
    const m = matchedAmp(S(6), A('ampeg-ba-108-v2'), []);
    expect(m.knobs.find((k) => k.name === 'Gain')!.number).toBe(6);
    expect(m.fitHint).toBeNull();
  });
  it('rule: overdrive switch, tone cut, volume as gain', () => {
    expect(settingForAmpKnob(S(7), 'Overdrive', false).text).toBe('On');
    expect(settingForAmpKnob(S(5, 7), 'Tone Cut', false).number).toBe(3);
    expect(settingForAmpKnob(S(6), 'Volume', true).number).toBe(6);
  });
});
