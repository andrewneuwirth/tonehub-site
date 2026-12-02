import { describe, expect, it } from 'vitest';
import amps from '../../data/gear-amps.json';
import { CLIP_SECONDS, SAMPLE_RATE, loudestClip, loudestStart } from './features';
import { DialDriver, settle } from './dials';
import { ampCard, channelName, copyText, toneHubCard, type CardAmp } from './card';

const K = { gain: 5.2, bass: 6.1, mid: 4.4, treble: 6.9, presence: 5.5, cabTone: 5, cabResonance: 4 };
const amp = (slug: string) => (amps as unknown as CardAmp[]).find((a) => a.slug === slug)!;

describe('loudest window (ToneMatcher.listenClip)', () => {
  it('finds the loud stretch and matches loudestClip', () => {
    const pcm = new Float32Array(30 * SAMPLE_RATE).fill(0.01);
    pcm.fill(0.5, 12 * SAMPLE_RATE, 22 * SAMPLE_RATE);
    const start = loudestStart(pcm);
    expect(start).toBe(12 * SAMPLE_RATE);
    const clip = loudestClip(pcm);
    expect(clip.length).toBe(CLIP_SECONDS * SAMPLE_RATE);
    expect(clip.byteOffset / 4).toBe(start);
  });
  it('is 0 for a clip shorter than the window', () => {
    expect(loudestStart(new Float32Array(5 * SAMPLE_RATE).fill(0.2))).toBe(0);
  });
});

describe('result card (MockToneSettings.matchedAmp)', () => {
  it('ToneHub amp: the gain ladder pick and four half-step knobs', () => {
    const c = toneHubCard(K);
    expect(c.title).toBe('ToneHub Roadhouse');
    expect(c.knobs.map((k) => `${k.label} ${k.text}`)).toEqual(['Gain 5', 'Bass 6', 'Mid 4.5', 'Treble 7', 'Presence 5.5', 'Cab tone 5', 'Cab body 4']);
    expect(toneHubCard({ ...K, gain: 8 }).title).toBe('ToneHub Dark Stack');
  });
  it('Katana: translated knobs, a channel, levels left to the player, effects off the card', () => {
    const c = ampCard(amp('boss-katana-50-mkii'), K);
    expect(c.channel).toBe('Lead');
    expect(c.knobs.map((k) => k.label)).toEqual(['Gain', 'Volume', 'Bass', 'Middle', 'Treble', 'Master']);
    expect(c.knobs.find((k) => k.label === 'Master')!.open).toBe(true);
    expect(copyText(c)).toMatch(/^Boss Katana-50 MkII · Lead · Gain [\d.]+ · Bass [\d.]+ · Middle [\d.]+ · Treble [\d.]+$/);
  });
  it('Deluxe Reverb: Volume carries the gain on its 1-10 dial', () => {
    const c = ampCard(amp('fender-65-deluxe-reverb'), K);
    expect(c.knobs.map((k) => k.label)).toEqual(['Volume', 'Treble', 'Bass']);
    expect(c.knobs.every((k) => !k.open && Number(k.text) >= 1 && Number(k.text) <= 10)).toBe(true);
  });
  it('channel names', () => {
    expect(channelName('CH3')).toBe('3');
    expect(channelName('DIRTY')).toBe('Dirty');
    expect(channelName('OD1')).toBe('OD1');
  });
});

describe('dial driver (KnobDialDriver)', () => {
  it('searches without locking until ready, then settles on every target', () => {
    const d = new DialDriver([6.5, 3, 8]);
    for (let i = 0; i < 300; i++) d.step(1 / 60);
    expect(d.locked.size).toBe(0);
    expect(d.values.some((v) => v > 0)).toBe(true);
    d.ready = true;
    for (let i = 0; i < 240; i++) d.step(1 / 60);
    expect(d.done).toBe(true);
    expect(d.values).toEqual([6.5, 3, 8]);
  });
  it('settle overshoots once and ends on the target', () => {
    expect(settle(0, 6, 0)).toBe(0);
    expect(settle(0, 6, 1)).toBeCloseTo(6, 9);
    expect(Math.max(...Array.from({ length: 50 }, (_, i) => settle(0, 6, i / 50)))).toBeGreaterThan(6);
  });
});
