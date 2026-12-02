import { describe, expect, it } from 'vitest';
import { PitchDetector, PitchSmoother, BASS_MIN_FREQUENCY } from './pitch';
import { capoed, customTuning, detectorMinFrequency, findTuning, offsetText, parseNote, reading, strobeSpeed, stringName, tuningLabel, STANDARD_TUNING } from './tuning';
import { TapTempo, cycleBeat, defaultSettings, normalize, positionToTempo, setTime, tempoToPosition, toPattern, trainerTempo } from './metronome';
import { chordName, diatonicChord, fingers, guitarShapes, noteInKey, tab } from './chords';
import { query } from './backing';
import { Timeline, defaultPattern, tickOffset, barIsGap } from '../audio/timeline';
import { notesClip, renderClick } from '../audio/synth';

const SR = 48000;
const cents = (a: number, b: number) => 1200 * Math.log2(a / b);

function sine(f: number, n: number, amp = 0.3) { return Float32Array.from({ length: n }, (_, i) => amp * Math.sin((2 * Math.PI * f * i) / SR)); }
/** Band-limited sawtooth (harmonics up to 8 kHz), like a bright string. */
function saw(f: number, n: number, amp = 0.3) {
  const out = new Float32Array(n), H = Math.floor(8000 / f);
  for (let h = 1; h <= H; h++) for (let i = 0; i < n; i++) out[i] += (amp / h) * Math.sin((2 * Math.PI * f * h * i) / SR);
  return out;
}

describe('PitchDetector (PitchDetector.swift)', () => {
  const d = new PitchDetector(SR);
  it('needs lead-in + window + max lag', () => {
    expect(d.maxLag).toBe(962);
    expect(d.windowSize).toBe(2050);
    expect(d.requiredSamples).toBe(240 + 2050 + 962);
  });
  for (const f of [82.407, 110, 146.83, 196, 246.94, 329.63, 440, 987.77]) {
    it(`sine ${f} Hz within 1 cent`, () => {
      const e = d.detect(sine(f, 4096))!;
      expect(Math.abs(cents(e.frequency, f))).toBeLessThan(1);
      expect(e.clarity).toBeGreaterThan(0.9);
    });
    it(`sawtooth ${f} Hz within 1 cent (no octave error)`, () => {
      const e = d.detect(saw(f, 4096))!;
      expect(Math.abs(cents(e.frequency, f))).toBeLessThan(1);
    });
  }
  it('low E 82.4 Hz reads as E2 in standard tuning', () => {
    const e = d.detect(saw(82.407, 4096))!;
    const r = reading(e.frequency, STANDARD_TUNING);
    expect(r.noteName).toBe('E2');
    expect(r.stringIndex).toBe(0);
    expect(Math.abs(r.cents)).toBeLessThan(1);
  });
  it('silence and noise give nothing', () => {
    expect(d.detect(new Float32Array(4096))).toBeNull();
    expect(d.detect(new Float32Array(100))).toBeNull();
  });
  it('a bass B0 needs the bass range', () => {
    expect(detectorMinFrequency(findTuning('bass5'))).toBe(BASS_MIN_FREQUENCY);
    expect(detectorMinFrequency(STANDARD_TUNING)).toBe(50);
    const bass = new PitchDetector(SR, BASS_MIN_FREQUENCY);
    const e = bass.detect(saw(30.87, 8192))!;
    expect(Math.abs(cents(e.frequency, 30.87))).toBeLessThan(1.5);
  });
});

describe('PitchSmoother (PracticeController.handle)', () => {
  it('holds back a single octave jump, takes three in a row', () => {
    const s = new PitchSmoother();
    expect(s.push({ frequency: 110, clarity: 0.95, rms: 0.1 }, 0)).toBe(110);
    expect(s.push({ frequency: 220, clarity: 0.95, rms: 0.1 }, 0.03)).toBeUndefined();
    expect(s.push({ frequency: 110.2, clarity: 0.95, rms: 0.1 }, 0.06)).toBe(110.2);
    s.push({ frequency: 147, clarity: 0.95, rms: 0.1 }, 0.1);
    s.push({ frequency: 147, clarity: 0.95, rms: 0.1 }, 0.13);
    expect(s.push({ frequency: 147, clarity: 0.95, rms: 0.1 }, 0.16)).toBe(147);
  });
  it('holds through 0.6 s of silence, then clears', () => {
    const s = new PitchSmoother();
    s.push({ frequency: 110, clarity: 0.95, rms: 0.1 }, 0);
    expect(s.push(null, 0.5)).toBeUndefined();
    expect(s.push({ frequency: 110, clarity: 0.5, rms: 0.1 }, 0.7)).toBeNull();
  });
});

describe('tunings and readings (Tuning.swift)', () => {
  it('parses notes like the app', () => {
    expect(parseNote('E2')).toBe(40);
    expect(parseNote('Eb2')).toBe(39);
    expect(parseNote('EB2')).toBe(39);
    expect(parseNote('d#3')).toBe(51);
    expect(parseNote('E')).toBeNull();
    expect(customTuning('D2 A2 D3 G3 A3 D4')!.notes).toEqual([38, 45, 50, 55, 57, 62]);
    expect(customTuning('D2 X2')).toBeNull();
  });
  it('E3 between D and G strings shows as itself, untunable', () => {
    const r = reading(164.81, STANDARD_TUNING);
    expect(r.stringIndex).toBeNull();
    expect(r.isTunable).toBe(false);
    expect(r.noteName).toBe('E3');
  });
  it('a slack low string still points up at it', () => {
    const r = reading(70, STANDARD_TUNING);
    expect(r.stringIndex).toBe(0);
    expect(r.cents).toBeLessThan(-200);
    expect(offsetText(r.cents)).toMatch(/semitones flat/);
  });
  it('locked string and chromatic mode', () => {
    expect(reading(100, STANDARD_TUNING, 440, 1).noteName).toBe('A2');
    expect(reading(440, null).noteName).toBe('A4');
  });
  it('strobe speed', () => {
    expect(strobeSpeed(2)).toBe(0);
    expect(strobeSpeed(10)).toBeCloseTo(1);
    expect(strobeSpeed(-90)).toBe(-4);
  });
});

describe('capo (Capo.swift)', () => {
  it('standard with capo 1 reads F B♭ E♭ A♭ C F', () => {
    expect(tuningLabel(capoed(STANDARD_TUNING, 1))).toBe('F2 B♭2 E♭3 A♭3 C4 F4');
  });
  it('capo 2 is F♯ B E A C♯ F♯', () => {
    expect(tuningLabel(capoed(STANDARD_TUNING, 2))).toBe('F♯2 B2 E3 A3 C♯4 F♯4');
  });
  it('capo 4 on standard picks the easier side (G♯ not A♭)', () => {
    const t = capoed(STANDARD_TUNING, 4);
    expect(t.notes).toEqual([44, 49, 54, 59, 63, 68]);
    expect(tuningLabel(t)).toBe('G♯2 C♯3 F♯3 B3 D♯4 G♯4');
  });
  it('capo 0 is the tuning itself; drop D keeps its letters', () => {
    expect(capoed(STANDARD_TUNING, 0)).toBe(STANDARD_TUNING);
    expect(stringName(capoed(findTuning('dropd')!, 2), 0)).toBe('E2');
  });
});

describe('metronome (MetronomeSettings.swift, TapTempo.swift)', () => {
  it('tap tempo averages the last four intervals and resets after 2 s', () => {
    const t = new TapTempo();
    expect(t.tap(0)).toBeNull();
    expect(t.tap(0.5)).toBe(120);
    t.tap(1.0); t.tap(1.5); t.tap(2.0);
    expect(t.tap(2.6)).toBeCloseTo(60 / ((2.6 - 0.5) / 4));
    expect(t.tap(5)).toBeNull();
    expect(t.tap(5.25)).toBe(240);
  });
  it('clamps to 20...400', () => {
    const t = new TapTempo();
    t.tap(0);
    expect(t.tap(0.1)).toBe(400);
  });
  it('time signature changes keep custom beats, refresh default ones', () => {
    let s = defaultSettings();
    s = setTime(s, { beats: 6, unit: 8 });
    expect(s.beats).toEqual([2, 1, 1, 2, 1, 1]);
    s = cycleBeat(s, 1);
    s = setTime(s, { beats: 3, unit: 4 });
    expect(s.beats).toEqual([2, 0, 1]);
  });
  it('normalizes stored junk', () => {
    const s = normalize({ time: { beats: 99, unit: 5 }, swing: 7, sound: 9 });
    expect(s.time).toEqual({ beats: 32, unit: 4 });
    expect(s.swing).toBe(1);
    expect(s.sound).toBe(0);
  });
  it('speed trainer steps every N bars to the target', () => {
    const tr = { isOn: true, step: 4, everyBars: 4, target: 110 };
    expect(trainerTempo(tr, 3, 100)).toBe(100);
    expect(trainerTempo(tr, 4, 100)).toBe(104);
    expect(trainerTempo(tr, 12, 100)).toBe(110);
  });
  it('tempo slider track', () => {
    expect(tempoToPosition(40)).toBeCloseTo(0.05);
    expect(tempoToPosition(220)).toBeCloseTo(0.85);
    expect(positionToTempo(tempoToPosition(133))).toBe(133);
  });
});

describe('scheduler timing (GTRPracticeEngine.cpp metronome)', () => {
  const times = (tl: Timeline, n: number) => Array.from({ length: n }, () => tl.next());
  it('4/4 at 120: a click every 0.5 s, beat 1 accented', () => {
    const ticks = times(new Timeline(defaultPattern(4), 120), 9);
    expect(ticks.map((t) => t.time)).toEqual([0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4]);
    expect(ticks.map((t) => t.level)).toEqual(['accent', 'normal', 'normal', 'normal', 'accent', 'normal', 'normal', 'normal', 'accent']);
    expect(ticks[4].barIndex).toBe(1);
  });
  it('swung 8ths put the off-beat at the swing fraction', () => {
    expect(tickOffset(2, 0.6675, 1)).toBeCloseTo(0.6675);
    expect(tickOffset(4, 0.75, 3)).toBeCloseTo(0.875);
    expect(tickOffset(3, 0.5, 2)).toBeCloseTo(2 / 3);
    const s = { ...defaultSettings(), subdivision: 2 as const, swing: 0.67 };
    const ticks = times(new Timeline(toPattern(s), 60), 4);
    expect(ticks[1].time).toBeCloseTo(0.5 + 0.25 * 0.67);
    expect(ticks[1].level).toBe('sub');
    expect(ticks[2].time).toBe(1);
  });
  it('gap training mutes whole bars', () => {
    expect([0, 1, 2, 3, 4].map((b) => barIsGap(3, 1, b))).toEqual([false, false, false, true, false]);
    const s = { ...defaultSettings(), gap: { isOn: true, playBars: 1, muteBars: 1 } };
    const ticks = times(new Timeline(toPattern(s), 120), 8);
    expect(ticks.map((t) => t.audible)).toEqual([true, true, true, true, false, false, false, false]);
  });
  it('the speed trainer changes the beat length from the stepped bar', () => {
    const s = { ...defaultSettings(), trainer: { isOn: true, step: 20, everyBars: 1, target: 400 } };
    const ticks = times(new Timeline(toPattern(s), 60), 6);
    expect(ticks.slice(0, 5).map((t) => t.time)).toEqual([0, 1, 2, 3, 4]);
    expect(ticks[4].bpm).toBe(80);
    expect(ticks[5].time).toBeCloseTo(4.75);
  });
  it('muted beats still count', () => {
    const s = { ...defaultSettings(), beats: [0, 2, 0, 2] as (0 | 1 | 2)[] };
    const ticks = times(new Timeline(toPattern(s), 90), 4);
    expect(ticks.map((t) => t.audible)).toEqual([false, true, false, true]);
    expect(ticks[3].beat).toBe(4);
  });
});

describe('chords (ChordVoicing.swift)', () => {
  it('names and spellings', () => {
    expect(chordName(1, 'major')).toBe('D♭');
    expect(chordName(1, 'minor')).toBe('C♯m');
    expect(chordName(3, 'halfDiminished7')).toBe('E♭m7♭5');
  });
  it('finds the open shapes', () => {
    expect(guitarShapes(0, 'major').map(tab)).toContain('x32010');
    expect(guitarShapes(4, 'major').map(tab)).toContain('022100');
    expect(guitarShapes(9, 'minor').map(tab)).toContain('x02210');
    expect(guitarShapes(7, 'major').map(tab)).toContain('320003');
  });
  it('every shape is playable, root in the bass', () => {
    for (const s of guitarShapes(2, 'dominant7')) {
      expect(fingers(s.frets)).toBeLessThanOrEqual(4);
      expect(Math.min(...s.midis) % 12).toBe(2);
    }
  });
  it('power chords need two strings', () => {
    expect(guitarShapes(4, 'power').map(tab)[0]).toMatch(/^02/);
  });
  it('chords in a key', () => {
    const g = { root: 7, minor: false };
    expect([0, 1, 2, 3, 4, 5, 6].map((d) => { const c = diatonicChord(g, d); return c.quality; })).toEqual(['major', 'minor', 'minor', 'major', 'major', 'minor', 'diminished']);
    expect(noteInKey({ root: 2, minor: true }, 10)).toBe('B♭');
    expect(noteInKey(g, 6)).toBe('F♯');
  });
});

describe('backing search (BackingSearch.swift)', () => {
  it('builds the app query', () => {
    expect(query({ root: 4, minor: true }, 'blues', 90)).toBe('E minor blues backing track 90 bpm guitar');
    expect(query({ root: 10, minor: false }, 'rock', null)).toBe('Bb major rock backing track guitar');
  });
});

describe('synth (GTRSynth.cpp)', () => {
  it('renders a normalized, deterministic pluck at the right pitch', () => {
    const a = notesClip([{ time: 0, midi: 45, duration: 1 }], SR)!;
    const b = notesClip([{ time: 0, midi: 45, duration: 1 }], SR)!;
    expect(a).toEqual(b);
    expect(Math.max(...Array.from(a, Math.abs))).toBeCloseTo(0.85, 3);
    const e = new PitchDetector(SR).detect(a.subarray(4800, 4800 + 4096))!;
    expect(Math.abs(cents(e.frequency, 110))).toBeLessThan(5);
  });
  it('clicks are short and start at once', () => {
    const c = renderClick(1, 'accent', SR);
    expect(c.length).toBe(Math.floor(0.035 * SR));
    expect(c[0]).not.toBe(0);
  });
});

import { PEDALS, chainSlot, orderNotes, searchPedals, sortChain, splitLoop } from './pedals';
describe('pedal order (PedalCatalog.swift)', () => {
  it("has the app's 209 pedals plus 8 from research/verified/gear.jsonl", () => expect(PEDALS.length).toBe(217));
  it('chainSlot', () => {
    expect(['compressor', 'pitch', 'fuzz', 'amp sim', 'eq', 'noise gate', 'phaser', 'delay', 'reverb', 'octave'].map(chainSlot)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 6]);
  });
  it('sorts by slot and keeps the user order within a slot', () => {
    const c = [{ id: 'rev', category: 'reverb' }, { id: 'fuzz', category: 'fuzz' }, { id: 'od', category: 'overdrive' }, { id: 'comp', category: 'compressor' }];
    expect(sortChain(c).map((p) => p.id)).toEqual(['comp', 'fuzz', 'od', 'rev']);
  });
  it('effects loop takes modulation, delay, reverb and the gate', () => {
    const c = [{ category: 'overdrive' }, { category: 'noise gate' }, { category: 'chorus' }, { category: 'delay' }];
    const s = splitLoop(c, true);
    expect(s.front.map((p) => p.category)).toEqual(['overdrive']);
    expect(s.loop.map((p) => p.category)).toEqual(['noise gate', 'chorus', 'delay']);
  });
  it('notes only where the order departs from chainSlot', () => {
    expect(orderNotes([{ category: 'chorus' }, { category: 'overdrive' }])).toEqual([{ index: 1, text: 'Usual order puts drive before modulation' }]);
    expect(orderNotes([{ category: 'overdrive' }, { category: 'chorus' }])).toEqual([]);
  });
  it('search needs every word', () => {
    expect(searchPedals('boss delay').every((p) => p.brand === 'BOSS' && p.category === 'delay')).toBe(true);
    expect(searchPedals('ts9').length).toBeGreaterThan(0);
  });
});
