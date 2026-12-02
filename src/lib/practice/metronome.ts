/**
 * The metronome as the app's UI sees it, ported from ToneHub/Practice/Metronome/MetronomeSettings.swift (TimeSignature,
 * BeatState, Subdivision, ClickSound, GapTraining, SpeedTrainer, MetronomeSettings, MetronomePreset.starters) and
 * TapTempo.swift, plus PracticeController.swift (bpmRange, pushPattern) and Screens/Practice/MetronomeScreen.swift
 * (TempoTrack, the tempo word). Pure; tested in practice.test.ts.
 */
import { defaultPattern, type BeatState, type Pattern } from '../audio/timeline';

export type { BeatState };
export const BPM_RANGE: [number, number] = [20, 400]; // PracticeController.bpmRange
/** DrillTempo.step (Drills.swift): the speed trainer's default step. */
const DRILL_STEP = 4;

export interface TimeSignature { beats: number; unit: number }
export const MAX_BEATS = 32;
export const UNITS = [2, 4, 8, 16];
export const COMMON_TIMES: TimeSignature[] = [[2, 4], [3, 4], [4, 4], [5, 4], [6, 8], [7, 8], [9, 8], [12, 8]].map(([beats, unit]) => ({ beats, unit }));
export const timeTitle = (t: TimeSignature) => `${t.beats}/${t.unit}`;
/** 6/8, 9/8, 12/8: felt in groups of three. */
export const isCompound = (t: TimeSignature) => t.unit === 8 && t.beats % 3 === 0 && t.beats > 3;
/** Beat 1 accented, and the start of each group of three in a compound metre. */
export const defaultBeats = (t: TimeSignature): BeatState[] =>
  Array.from({ length: t.beats }, (_, i) => (i === 0 || (isCompound(t) && i % 3 === 0) ? 2 : 1));
export const clampTime = (t: TimeSignature): TimeSignature =>
  ({ beats: Math.min(Math.max(Math.round(t.beats), 1), MAX_BEATS), unit: UNITS.includes(t.unit) ? t.unit : 4 });
/** Tapping a beat cycles accent → normal → mute → accent. */
export const nextBeat = (b: BeatState): BeatState => (b === 2 ? 1 : b === 1 ? 0 : 2);

export type Subdivision = 1 | 2 | 3 | 4;
const noteName = (v: number) => ({ 4: 'Quarters', 8: '8ths', 16: '16ths', 32: '32nds' } as Record<number, string>)[v] ?? `1/${v}`;
/** Named relative to the beat note: 8ths over a quarter-note beat, 16ths over an 8th. */
export const subdivisionTitle = (s: Subdivision, unit: number) => (s === 1 ? 'Off' : s === 3 ? 'Triplets' : noteName(unit * s));
/** Swing moves the off-beat of pairs, so it applies to 2 and 4. */
export const swings = (s: Subdivision) => s === 2 || s === 4;

export type ClickSoundId = 0 | 1 | 2 | 3;
export const CLICK_SOUNDS: { id: ClickSoundId; title: string }[] = [{ id: 0, title: 'Beep' }, { id: 1, title: 'Wood' }, { id: 2, title: 'Soft' }, { id: 3, title: 'Tick' }];

export interface GapTraining { isOn: boolean; playBars: number; muteBars: number }
export const GAP_BAR_RANGE: [number, number] = [1, 8];
export interface SpeedTrainer { isOn: boolean; step: number; everyBars: number; target: number }
export const TRAINER_STEP_RANGE: [number, number] = [1, 20];
export const TRAINER_EVERY_RANGE: [number, number] = [1, 16];

/** SpeedTrainer.tempo: the tempo at bar `barIndex` (0-based) starting from `start`, as the engine plays it. */
export function trainerTempo(t: SpeedTrainer, barIndex: number, start: number): number {
  if (!t.isOn || t.step <= 0 || t.everyBars <= 0 || barIndex <= 0) return start;
  const steps = Math.floor(barIndex / t.everyBars);
  return start < t.target ? Math.min(t.target, start + steps * t.step) : Math.max(t.target, start - steps * t.step);
}

export interface MetronomeSettings {
  time: TimeSignature;
  beats: BeatState[];
  subdivision: Subdivision;
  /** 0 = straight, 1 = hard swing (2:1 is about 0.67). */
  swing: number;
  sound: ClickSoundId;
  gap: GapTraining;
  trainer: SpeedTrainer;
}

export function defaultSettings(): MetronomeSettings {
  const time = { beats: 4, unit: 4 };
  return { time, beats: defaultBeats(time), subdivision: 1, swing: 0, sound: 0,
    gap: { isOn: false, playBars: 3, muteBars: 1 }, trainer: { isOn: false, step: DRILL_STEP, everyBars: 4, target: 160 } };
}

/** setTime: beats that survive keep their state, new ones are normal; a pattern still at the default takes the new default. */
export function setTime(s: MetronomeSettings, t: TimeSignature): MetronomeSettings {
  const time = clampTime(t);
  const wasDefault = s.beats.join() === defaultBeats(s.time).join();
  return { ...s, time, beats: wasDefault ? defaultBeats(time) : Array.from({ length: time.beats }, (_, i) => s.beats[i] ?? 1) };
}

export function cycleBeat(s: MetronomeSettings, i: number): MetronomeSettings {
  if (i < 0 || i >= s.beats.length) return s;
  return { ...s, beats: s.beats.map((b, k) => (k === i ? nextBeat(b) : b)) };
}

/** The engine's swing fraction: 0.5 (straight) ... 0.75. */
export const swingFraction = (s: MetronomeSettings) => 0.5 + 0.25 * Math.min(Math.max(s.swing, 0), 1);

/** "4/4 · 8ths · Wood". */
export function summary(s: MetronomeSettings): string {
  const parts = [timeTitle(s.time)];
  if (s.subdivision !== 1) {
    const sub = subdivisionTitle(s.subdivision, s.time.unit);
    parts.push(swings(s.subdivision) && s.swing > 0.01 ? `${sub} swing` : sub);
  }
  if (s.sound !== 0) parts.push(CLICK_SOUNDS[s.sound].title);
  if (s.gap.isOn) parts.push('Gaps');
  if (s.trainer.isOn) parts.push('Trainer');
  return parts.join(' · ');
}

const clampN = (x: unknown, lo: number, hi: number, d: number) => (typeof x === 'number' && Number.isFinite(x) ? Math.min(Math.max(x, lo), hi) : d);

/** normalized(): repairs anything a stored value got wrong (here: localStorage JSON), field by field. */
export function normalize(raw: unknown): MetronomeSettings {
  const d = defaultSettings();
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<MetronomeSettings>;
  const time = clampTime({ beats: clampN(r.time?.beats, 1, MAX_BEATS, 4), unit: clampN(r.time?.unit, 2, 16, 4) });
  const beats = Array.from({ length: time.beats }, (_, i) => {
    const b = Array.isArray(r.beats) ? r.beats[i] : undefined;
    return (b === 0 || b === 1 || b === 2 ? b : 1) as BeatState;
  });
  const sub = [1, 2, 3, 4].includes(r.subdivision as number) ? (r.subdivision as Subdivision) : 1;
  const sound = [0, 1, 2, 3].includes(r.sound as number) ? (r.sound as ClickSoundId) : 0;
  return {
    time, beats: Array.isArray(r.beats) ? beats : defaultBeats(time), subdivision: sub, swing: clampN(r.swing, 0, 1, 0), sound,
    gap: { isOn: !!r.gap?.isOn, playBars: clampN(r.gap?.playBars, 1, 8, d.gap.playBars), muteBars: clampN(r.gap?.muteBars, 1, 8, d.gap.muteBars) },
    trainer: { isOn: !!r.trainer?.isOn, step: clampN(r.trainer?.step, 1, 20, d.trainer.step), everyBars: Math.round(clampN(r.trainer?.everyBars, 1, 16, d.trainer.everyBars)),
      target: clampN(r.trainer?.target, 20, 400, d.trainer.target) },
  };
}

/** PracticeController.pushPattern: the settings as the engine's pattern. `plain`: a count-in (beat 1 accented, nothing else). */
export function toPattern(s: MetronomeSettings, plain = false): Pattern {
  const p = defaultPattern(s.time.beats);
  if (plain) return { ...p, sound: s.sound };
  return { ...p, beats: s.beats.slice(0, p.beatsPerBar), subdivision: s.subdivision, swing: swingFraction(s), sound: s.sound,
    ...(s.gap.isOn ? { gapPlayBars: s.gap.playBars, gapMuteBars: s.gap.muteBars } : {}),
    ...(s.trainer.isOn ? { rampStepBpm: s.trainer.step, rampEveryBars: s.trainer.everyBars, rampTargetBpm: s.trainer.target } : {}) };
}

export interface Preset { id: string; name: string; bpm: number; settings: MetronomeSettings }
export const MAX_PRESETS = 12; // MetronomePresetStore.maxCount

/** MetronomePreset.autoName: "4/4 · 90 BPM · 8ths". */
export function autoName(bpm: number, s: MetronomeSettings): string {
  const parts = [timeTitle(s.time), `${Math.round(bpm)} BPM`];
  if (s.subdivision !== 1) parts.push(subdivisionTitle(s.subdivision, s.time.unit));
  return parts.join(' · ');
}

/** MetronomePreset.starters. */
export function starterPresets(): Preset[] {
  const backbeat = { ...defaultSettings(), beats: [0, 2, 0, 2] as BeatState[] };
  const shuffle = { ...defaultSettings(), subdivision: 2 as Subdivision, swing: 0.67, sound: 1 as ClickSoundId };
  const sixEight = { ...setTime(defaultSettings(), { beats: 6, unit: 8 }), sound: 2 as ClickSoundId };
  return [
    { id: 'backbeat', name: 'Backbeat (2 and 4)', bpm: 90, settings: backbeat },
    { id: 'shuffle', name: 'Shuffle', bpm: 110, settings: shuffle },
    { id: 'six-eight', name: 'Slow 6/8', bpm: 150, settings: sixEight },
  ];
}

/** TapTempo.swift: averages the intervals between the most recent taps. */
export class TapTempo {
  resetInterval = 2.0;
  maxIntervals = 4;
  bpmRange: [number, number] = [20, 400];
  taps: number[] = [];

  /** A tap at `time` seconds (any monotonic clock). The tempo once there are two taps in the sequence. */
  tap(time: number): number | null {
    const last = this.taps[this.taps.length - 1];
    if (last !== undefined && (time - last > this.resetInterval || time <= last)) this.taps = [];
    this.taps.push(time);
    if (this.taps.length > this.maxIntervals + 1) this.taps.splice(0, this.taps.length - this.maxIntervals - 1);
    if (this.taps.length < 2) return null;
    const average = (this.taps[this.taps.length - 1] - this.taps[0]) / (this.taps.length - 1);
    if (average <= 0) return null;
    return Math.min(Math.max(60 / average, this.bpmRange[0]), this.bpmRange[1]);
  }

  reset() { this.taps = []; }
}

/** MetronomeScreen.swift TempoTrack: 40–220 BPM gets 80% of the slider. */
const KNOTS: [number, number][] = [[20, 0], [40, 0.05], [220, 0.85], [400, 1]];
export function tempoToPosition(bpm: number): number {
  const b = Math.min(Math.max(bpm, KNOTS[0][0]), KNOTS[KNOTS.length - 1][0]);
  for (let i = 1; i < KNOTS.length; i++) if (b <= KNOTS[i][0]) {
    const [lb, lp] = KNOTS[i - 1], [hb, hp] = KNOTS[i];
    return lp + ((b - lb) / (hb - lb)) * (hp - lp);
  }
  return 1;
}
export function positionToTempo(pos: number): number {
  const p = Math.min(Math.max(pos, 0), 1);
  for (let i = 1; i < KNOTS.length; i++) if (p <= KNOTS[i][1]) {
    const [lb, lp] = KNOTS[i - 1], [hb, hp] = KNOTS[i];
    return Math.round(lb + ((p - lp) / (hp - lp)) * (hb - lb));
  }
  return KNOTS[KNOTS.length - 1][0];
}

/** MetronomeScreen.swift tempoWord. */
export function tempoWord(bpm: number): string {
  if (bpm < 60) return 'very slow';
  if (bpm < 80) return 'slow';
  if (bpm < 110) return 'medium';
  if (bpm < 140) return 'upbeat';
  if (bpm < 180) return 'fast';
  return 'very fast';
}
