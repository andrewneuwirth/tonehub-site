// Part tabs and the estimate -> rig rules (lib/amp/estimates.ts, lib/amp/rig.ts).
import { describe, expect, it } from 'vitest';
import guitars from '../../data/gear-guitars.json';
import { effectsList, mainPart, partTabs, pickupText, songEffects, type PartSettings } from './estimates';
import { builtInEffect, coverage, guitarLine, suggestedEffects } from './rig';

const P = (part: string, o: Partial<PartSettings> = {}): PartSettings => ({ part, start: null, confidence: 'high', pickup: null, guitar: null, gain: 5, bass: 5, mid: 5, treble: 5,
  presence: 5, cabTone: 5, cabResonance: 5, reverb: 0, delay: 0, delayMs: null, chorus: 0, wah: 0, ...o });
const G = (id: string) => (guitars as { id: string }[]).find((g) => g.id === id) as never;

describe('partTabs', () => {
  it('orders Riff, Clean, Chorus, Solo, Outro solo; unknown parts last; one tab per part', () => {
    const tabs = partTabs([P('Solo'), P('Outro solo'), P('Bridge'), P('Clean'), P('Riff'), P('Solo', { gain: 9 })]);
    expect(tabs.map((t) => t.part)).toEqual(['Riff', 'Clean', 'Solo', 'Outro solo', 'Bridge']);
    expect(tabs.find((t) => t.part === 'Solo')!.gain).toBe(5); // the first row of a part wins
  });
  it('a song with only a solo opens on the solo', () => expect(partTabs([P('Solo')])[0].part).toBe('Solo'));
});

describe('mainPart (amp pages)', () => {
  it('the riff, else the clean part, else the first', () => {
    expect(mainPart([P('Solo'), P('Riff')])!.part).toBe('Riff');
    expect(mainPart([P('Solo'), P('Clean')])!.part).toBe('Clean');
    expect(mainPart([P('Outro solo'), P('Solo')])!.part).toBe('Outro solo');
    expect(mainPart([])).toBeNull();
  });
});

describe('rows', () => {
  it('effects list, dry when none', () => {
    expect(effectsList(P('Solo', { reverb: 3, delay: 4, delayMs: 380, wah: 6.5 }))).toEqual(['Reverb 3', 'Delay 4 · 380 ms', 'Wah 6.5']);
    expect(effectsList(P('Riff'))).toEqual([]);
  });
  it('pickup text', () => {
    expect(pickupText({ pickup: 'neck', guitar: 'humbucker' })).toBe('Neck · humbucker');
    expect(pickupText({ pickup: null, guitar: 'single_coil' })).toBe('Single coil');
    expect(pickupText({ pickup: null, guitar: null })).toBeNull();
  });
  it('the estimated pickup replaces the gain rule on the visitor guitar', () => {
    const s = { gain: 7, bass: 5, mid: 5, treble: 6, presence: 5, boost: false };
    expect(guitarLine(s, G('fender.player-strat'), 'neck')).toBe('Strat · Neck pickup · Tone 8.5');
    expect(guitarLine(s, G('gibson.sg-standard'), 'middle')).toBe('SG · Both pickups · Tone 8.5');
    expect(guitarLine(s, G('fender.player-strat'), 'bridge+middle')).toBe('Strat · Bridge and middle · Tone 8.5');
  });
});

describe('estimated effects drive the amp effect knobs (ToneAdjustments.suggestedEffects with a rig)', () => {
  it('delay and reverb from the estimate, levels nudged by amount', () => {
    const p = P('Solo', { gain: 6, delay: 7, reverb: 1 });
    const fx = suggestedEffects({ gain: 6, bass: 5, mid: 5, treble: 5, presence: 5, boost: false, rig: songEffects(p) });
    expect(fx.delay).toBe(true);
    expect(fx.delayLevel).toBe(4);
    expect(fx.reverbLevel).toBe(2.5);
    expect(builtInEffect({ gain: 6, bass: 5, mid: 5, treble: 5, presence: 5, boost: false, rig: songEffects(P('Riff', { gain: 6 })) }, 'Delay', coverage([]))!.number).toBe(0);
  });
});
