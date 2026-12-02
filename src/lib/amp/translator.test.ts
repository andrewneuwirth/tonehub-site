// Ported from the app's ToneHubTests/AmpTranslatorTests.swift and AmpToneFixtures.swift (reference dB values there).
import { describe, expect, it } from 'vitest';
import amps from '../../data/gear-amps.json';
import sample from './fixtures/tone-matches.sample.json';
import {
  BASSMAN_5F6A, BAXANDALL_TEXTBOOK, FREQS, GRID_COUNT, REFERENCE, adjustable, baxandallResponse, dialNumber, dialText, fitTone, fmvResponse,
  gainRange, noonKnobs, panelRoles, profileFromTone, response, scaleSteps, songSettings, taperFraction, translate,
  type AmpToneProfile, type ToneBlock, type ToneKnob,
} from './translator';

type Amp = { slug: string; panel: string[]; tone: ToneBlock | null };
const AMPS = amps as unknown as Amp[];
const profile = (id: string): AmpToneProfile => { const a = AMPS.find((x) => x.slug === id)!; return profileFromTone(id, a.tone!); };
const ref = (gain: number, bass: number, mid: number, treble: number, presence = 0.5) => ({ gain, bass, mid, treble, presence });
const IDX = [0, 7, 14, 21, 28, 35, 42, 49, 56, 63];
const JCM800 = { r1: 220e3, r2: 1e6, r3: 25e3, r4: 33e3, c1: 470e-12, c2: 22e-9, c3: 22e-9 };

describe('ToneStack (ToneStack.swift, AmpToneFixtures.swift)', () => {
  it('grid is 64 log-spaced points, 40 Hz to 10 kHz', () => {
    expect(FREQS.length).toBe(64);
    expect(FREQS[0]).toBeCloseTo(40, 9);
    expect(FREQS[63]).toBeCloseTo(10_000, 6);
  });
  it('FMV matches Yeh & Smith', () => {
    const cases: [typeof BASSMAN_5F6A, number, number, number, number[]][] = [
      [BASSMAN_5F6A, 0.5, 0.5, 0.5, [-1.6024, -2.0789, -3.9332, -7.3134, -11.1599, -12.2202, -9.4660, -6.6543, -5.1591, -4.5920]],
      [BASSMAN_5F6A, 0.1, 0.9, 0.3, [-2.4682, -2.5165, -3.9401, -6.4059, -8.6782, -9.7369, -9.6152, -8.9277, -8.3835, -8.1455]],
      [BASSMAN_5F6A, 0.9, 0.0, 1.0, [-0.9307, -1.5697, -3.5173, -7.7313, -16.2108, -16.6591, -8.0358, -3.8540, -1.9400, -1.2357]],
      [BASSMAN_5F6A, 0.3, 1.0, 0.05, [-8.6879, -6.7791, -6.2218, -6.6256, -7.7197, -8.5090, -7.9427, -6.6552, -5.7706, -5.4063]],
      [JCM800, 0.5, 0.5, 0.5, [-0.9701, -1.1786, -2.4325, -5.0498, -8.0375, -8.3334, -6.2519, -4.6884, -4.0316, -3.8134]],
      [JCM800, 0.9, 0.0, 1.0, [-0.5321, -0.8498, -2.0498, -5.2528, -12.4926, -11.9613, -5.2559, -2.4228, -1.3887, -1.0572]],
    ];
    for (const [c, t, m, l, db] of cases) {
      const out = new Array(GRID_COUNT).fill(0);
      fmvResponse(c, t, m, l, out);
      IDX.forEach((i, k) => expect(Math.abs(out[i] - db[k])).toBeLessThan(0.01));
    }
  });
  it('Baxandall matches nodal analysis', () => {
    const cases: [number, number, number[]][] = [
      [0.5, 0.5, [-20.5888, -21.6666, -21.6319, -20.8739, -19.7133, -18.5844, -17.9295, -17.6740, -17.5914, -17.5665]],
      [1.0, 0.0, [-9.8380, -14.1833, -17.8520, -19.7208, -20.2262, -21.1526, -23.5976, -27.5759, -32.4196, -37.5958]],
    ];
    for (const [b, t, db] of cases) {
      const out = new Array(GRID_COUNT).fill(0);
      baxandallResponse(BAXANDALL_TEXTBOOK, b, t, out);
      IDX.forEach((i, k) => expect(Math.abs(out[i] - db[k])).toBeLessThan(0.01));
    }
  });
  it('reference amp matches the bench EQ', () => {
    const cases: [number, number, number, number, number[]][] = [
      [0.5, 0.5, 0.5, 0.5, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]],
      [0.2, 0.8, 0.65, 0.3, [-6.7683, -5.3201, -1.7668, 1.6333, 5.6757, 6.1951, 2.8059, 2.0536, 1.3405, 0.5736]],
      [0.9, 0.1, 0.4, 1.0, [8.9817, 6.9980, 2.3551, -2.1813, -7.4471, -8.0652, -3.2551, -0.6783, 2.7008, 5.0538]],
    ];
    for (const [bass, mid, treble, presence, db] of cases) {
      const out = response(REFERENCE, { ...noonKnobs(), bass, mid, treble, presence });
      IDX.forEach((i, k) => expect(Math.abs(out[i] - db[k])).toBeLessThan(0.01));
    }
  });
  it('tapers', () => {
    expect(taperFraction('log', 0.5)).toBeCloseTo(0.1, 12);
    expect(taperFraction('reverse_log', 0.5)).toBeCloseTo(0.9, 12);
    expect(taperFraction('linear', 0.3)).toBeCloseTo(0.3, 12);
  });
  it('a fixed mid removes the knob', () => {
    expect(adjustable(profile('fender-65-deluxe-reverb').model)).toEqual(['bass', 'treble']);
    expect(adjustable(profile('vox-ac30c2').model)).toEqual(['bass', 'treble', 'tone_cut']);
  });
});

describe('AmpTranslator (AmpTranslatorTests.swift)', () => {
  it('round trip returns the same knobs', () => {
    const cases: [string, Partial<Record<ToneKnob, number>>][] = [
      ['fender-65-twin-reverb', { bass: 11 / 18, mid: 7 / 18, treble: 13 / 18 }],
      ['fender-65-deluxe-reverb', { bass: 6 / 18, treble: 12 / 18 }],
      ['marshall-jcm800-2203', { bass: 0.4, mid: 0.7, treble: 0.6, presence: 0.5 }],
      ['boss-katana-100-mkii', { bass: 0.25, mid: 0.8, treble: 0.55, presence: 0.35 }],
      ['hiwatt-dr103-custom-100', { bass: 0.6, mid: 0.4, treble: 0.5, presence: 0.3 }],
    ];
    for (const [id, knobs] of cases) {
      const p = profile(id);
      const fit = fitTone(response(p.model, { ...noonKnobs(), ...knobs }), p.model, p.scale);
      expect(fit.residual, id).toBeLessThan(0.05);
      for (const [k, v] of Object.entries(knobs)) expect(Math.abs(fit.positions[k as ToneKnob] - v!), `${id} ${k}`).toBeLessThanOrEqual(1.01 / scaleSteps(p.scale));
    }
  });
  it('neutral reference gives noon on every amp', () => {
    for (const id of ['fender-65-twin-reverb', 'marshall-jcm800-2203', 'vox-ac30c2', 'boss-katana-50-mkii']) {
      const s = translate(ref(0.5, 0.5, 0.5, 0.5), profile(id));
      expect(s.residualDB, id).toBeLessThan(0.05);
      for (const v of s.tone) expect(Math.abs(v.position - 0.5), `${id} ${v.role}`).toBeLessThanOrEqual(0.051);
    }
  });
  it('more reference treble never gives less treble', () => {
    const p = profile('fender-65-twin-reverb');
    let last = -1;
    for (let t = 0.1; t <= 0.91; t += 0.2) {
      const v = translate(ref(0.4, 0.5, 0.5, t), p).tone.find((x) => x.role === 'treble')!.position;
      expect(v).toBeGreaterThanOrEqual(last - 1e-9);
      last = v;
    }
  });
  it('an amp with fixed mids reports the residual (Deluxe Reverb vs Katana)', () => {
    const r = ref(0.3, 0.5, 1.0, 0.5);
    const deluxe = translate(r, profile('fender-65-deluxe-reverb'));
    const katana = translate(r, profile('boss-katana-50-mkii'));
    expect(deluxe.residualDB).toBeGreaterThan(katana.residualDB + 1);
    expect(katana.fit).toBe('close');
  });
  it('gain staging per channel (Katana)', () => {
    const k = profile('boss-katana-50-mkii');
    expect(gainRange(k, 'Clean', 0.1).channel).toBe('CLEAN');
    expect(translate(ref(0, 0.5, 0.5, 0.5), k, 'Clean').gain.position).toBeCloseTo(0.1, 1);
    expect(Math.abs(translate(ref(0.25, 0.5, 0.5, 0.5), k, 'Clean').gain.position - 0.8)).toBeLessThanOrEqual(0.026);
    expect(gainRange(k, null, 0.9).channel).toBe('BROWN');
  });
  it('fits only the panel knobs', () => {
    const p = profile('boss-katana-100-mkii');
    const r = ref(0.4, 0.5, 0.5, 0.5, 1.0);
    const panel = panelRoles(['Gain', 'Volume', 'Bass', 'Middle', 'Treble']);
    expect([...panel].sort()).toEqual(['bass', 'gain', 'mid', 'treble']);
    const all = translate(r, p), shown = translate(r, p, null, panel);
    expect(all.tone.some((v) => v.role === 'presence')).toBe(true);
    expect(shown.tone.map((v) => v.role)).toEqual(['bass', 'mid', 'treble']);
    expect(shown.residualDB).toBeGreaterThanOrEqual(all.residualDB - 1e-9);
  });
  it('a scoop on a two-knob amp is not close (Frontman 10G)', () => {
    const p = profile('fender-frontman-10g');
    expect(adjustable(p.model)).toEqual(['bass', 'treble']);
    const s = translate(ref(0.3, 0.5, 0, 0.5), p, null, panelRoles(['Gain', 'Volume', 'Treble', 'Bass']));
    expect(s.fit).not.toBe('close');
    expect(s.tone.some((v) => v.role === 'mid')).toBe(false);
  });
  it("the Crush's overdrive follows the gain range", () => {
    const crush = profile('orange-crush-20rt');
    const clean = translate(ref(0.5, 0.5, 0.5, 0.5), crush), dirty = translate(ref(0.55, 0.5, 0.5, 0.5), crush);
    expect([clean.channel, clean.isDriveChannel]).toEqual(['CLEAN', false]);
    expect([dirty.channel, dirty.isDriveChannel]).toEqual(['DIRTY', true]);
    expect(translate(ref(0.9, 0.5, 0.5, 0.5), profile('fender-65-twin-reverb')).isDriveChannel).toBe(false);
  });
  it('panel-less knobs are removed from the data (Katana, Mustang LT25, Pathfinder 10)', () => {
    expect(adjustable(profile('boss-katana-50-mkii').model)).not.toContain('presence');
    for (const id of ['fender-frontman-10g', 'fender-mustang-lt25', 'vox-pathfinder-10']) expect(adjustable(profile(id).model), id).not.toContain('mid');
  });
  it('dial scales', () => {
    expect(dialText('clock', 0)).toBe('7:00');
    expect(dialText('clock', 0.5)).toBe('12:00');
    expect(dialText('clock', 0.55)).toBe('12:30');
    expect(dialText('clock', 1)).toBe('5:00');
    expect(dialText('1-10', 0)).toBe('1');
    expect(dialText('1-10', 1)).toBe('10');
    expect(dialNumber('1-12', 0.5)).toBe(6.5);
    expect(dialText('0-10', 0.66)).toBe('6.5');
  });
});

describe('song settings (build pipeline)', () => {
  const amp = (id: string) => AMPS.find((a) => a.slug === id)!;
  const m = (sample as Record<string, { gain: number; bass: number; mid: number; treble: number; presence: number }>)['1533513537'];
  it('Katana: panel knobs only, gain in a channel range', () => {
    const s = songSettings('boss-katana-50-mkii', amp('boss-katana-50-mkii').panel, amp('boss-katana-50-mkii').tone!, m);
    expect(Object.keys(s.knobs)).toEqual(['Gain', 'Bass', 'Middle', 'Treble']);
    expect(s.channel).toBe('BROWN');
  });
  it('Deluxe Reverb: no gain knob, so Volume carries the gain; no mid', () => {
    const s = songSettings('fender-65-deluxe-reverb', amp('fender-65-deluxe-reverb').panel, amp('fender-65-deluxe-reverb').tone!, m);
    expect(Object.keys(s.knobs)).toEqual(['Volume', 'Treble', 'Bass']);
  });
  it('Vox AC15: no mid, Tone Cut instead', () => {
    const s = songSettings('vox-ac15c1', amp('vox-ac15c1').panel, amp('vox-ac15c1').tone!, m);
    expect(Object.keys(s.knobs)).toEqual(['Treble', 'Bass', 'Tone Cut']);
  });
  it('a mid-only sound on a Deluxe Reverb says "Closest on this amp"', () => {
    const s = songSettings('fender-65-deluxe-reverb', amp('fender-65-deluxe-reverb').panel, amp('fender-65-deluxe-reverb').tone!, { gain: 3, bass: 0, mid: 10, treble: 0, presence: 5 });
    expect(s.note).toBe('Closest on this amp');
  });
});
