/**
 * Metronome timing, ported from the audio thread of ToneHub/Practice/Engine/GTRPracticeEngine.cpp (the metronome block
 * of the render loop, gtr_metronome_tick_offset, gtr_metronome_bar_is_gap, clampedPattern). The engine counts samples;
 * here time is seconds from the start, so the Web Audio scheduler (engine.ts BeatClock) can place every click exactly.
 * Beat-level choices (accent, mute, gap bar, subdivision, swing, tempo) are latched at the start of each beat, as there.
 */

export type BeatState = 0 | 1 | 2; // mute, normal, accent (GTRBeatState)

/** GTRMetronomePattern. */
export interface Pattern {
  beatsPerBar: number;
  beats: BeatState[];
  /** Clicks per beat: 1, 2, 3 or 4. */
  subdivision: number;
  /** 0.5 straight ... 0.75 hard. */
  swing: number;
  sound: 0 | 1 | 2 | 3;
  gapPlayBars: number;
  gapMuteBars: number;
  rampStepBpm: number;
  rampEveryBars: number;
  rampTargetBpm: number;
}

export const BPM_MIN = 20, BPM_MAX = 400;
const clamp = (x: number, lo: number, hi: number) => Math.min(Math.max(x, lo), hi);

/** gtr_metronome_pattern_default: accent on beat 1, nothing else. */
export function defaultPattern(beats: number): Pattern {
  const n = clamp(beats, 1, 32);
  return { beatsPerBar: n, beats: Array.from({ length: n }, (_, i) => (i === 0 ? 2 : 1)), subdivision: 1, swing: 0.5, sound: 0,
    gapPlayBars: 0, gapMuteBars: 0, rampStepBpm: 0, rampEveryBars: 0, rampTargetBpm: 400 };
}

/** GTRPracticeEngine.cpp clampedPattern. */
export function clampPattern(p: Pattern): Pattern {
  const fin = (x: number, lo: number, hi: number, d: number) => (Number.isFinite(x) ? clamp(x, lo, hi) : d);
  return {
    ...p,
    beatsPerBar: clamp(Math.round(p.beatsPerBar), 1, 32),
    beats: p.beats.map((b) => Math.min(b, 2) as BeatState),
    subdivision: clamp(Math.round(p.subdivision), 1, 4),
    swing: fin(p.swing, 0.5, 0.75, 0.5),
    sound: clamp(p.sound, 0, 3) as Pattern['sound'],
    gapPlayBars: clamp(p.gapPlayBars, 0, 64), gapMuteBars: clamp(p.gapMuteBars, 0, 64),
    rampStepBpm: fin(p.rampStepBpm, 0, 50, 0), rampEveryBars: clamp(p.rampEveryBars, 0, 64), rampTargetBpm: fin(p.rampTargetBpm, 20, 400, 400),
  };
}

/** gtr_metronome_tick_offset: a subdivision tick's place in its beat, as a fraction of the beat. */
export function tickOffset(subdivision: number, swing: number, tick: number): number {
  const sw = clamp(swing, 0.5, 0.75);
  switch (subdivision) {
    case 2: return tick === 1 ? sw : 0;
    case 3: return tick / 3;
    case 4: return Math.floor(tick / 2) * 0.5 + (tick % 2 === 1 ? sw * 0.5 : 0); // two swung pairs
    default: return 0;
  }
}

/** gtr_metronome_bar_is_gap. */
export const barIsGap = (playBars: number, muteBars: number, barIndex: number) =>
  playBars > 0 && muteBars > 0 && barIndex >= 0 && barIndex % (playBars + muteBars) >= playBars;

/** One click (GTRClickEvent plus what the UI shows). */
export interface Tick {
  /** Seconds from the start. */
  time: number;
  /** Beats since start, 1-based (gtr_practice_metronome_beat_count). */
  beat: number;
  inBar: number;
  tickInBeat: number;
  barIndex: number;
  audible: boolean;
  accent: boolean;
  level: 'sub' | 'normal' | 'accent';
  /** The tempo this beat plays at (the speed trainer moves it). */
  bpm: number;
}

/** The metronome's state machine: next() gives each click in order. */
export class Timeline {
  private pattern: Pattern;
  private currentBpm: number;
  private beatStartAt = 0;
  private nextTickAt = 0;
  private tickInBeat = 0;
  private beatsClicked = 0;
  private inBar = 0;
  private barIndex = -1;
  private barMuted = false;
  private beatAudible = true;
  private beatAccent = false;
  private beatSpan = 0.5;
  private beatSub = 1;
  private beatSwing = 0.5;

  constructor(pattern: Pattern, bpm: number) {
    this.pattern = clampPattern(pattern);
    this.currentBpm = clamp(bpm, BPM_MIN, BPM_MAX);
  }

  /** A tempo change (the user, a count-in) wins over the speed trainer's ramp; it applies from the next beat. */
  setBpm(bpm: number) { this.currentBpm = clamp(bpm, BPM_MIN, BPM_MAX); }
  /** A new pattern applies from the next beat (the engine picks it up per block). */
  setPattern(p: Pattern) { this.pattern = clampPattern(p); }
  get bpm() { return this.currentBpm; }

  next(): Tick {
    const p = this.pattern;
    if (this.tickInBeat === 0) {
      // A new beat.
      if (this.beatsClicked > 0 && ++this.inBar >= p.beatsPerBar) this.inBar = 0;
      if (this.inBar >= p.beatsPerBar) this.inBar = 0;
      if (this.inBar === 0) {
        this.barIndex++;
        this.barMuted = barIsGap(p.gapPlayBars, p.gapMuteBars, this.barIndex);
        // Speed trainer: a step toward the target at the start of every Nth bar.
        if (p.rampStepBpm > 0 && p.rampEveryBars > 0 && this.barIndex > 0 && this.barIndex % p.rampEveryBars === 0) {
          const target = p.rampTargetBpm;
          if (this.currentBpm < target) this.currentBpm = Math.min(target, this.currentBpm + p.rampStepBpm);
          else if (this.currentBpm > target) this.currentBpm = Math.max(target, this.currentBpm - p.rampStepBpm);
        }
      }
      const state = p.beats[this.inBar] ?? 1;
      this.beatAudible = !this.barMuted && state !== 0;
      this.beatAccent = state === 2;
      this.beatSpan = 60 / clamp(this.currentBpm, BPM_MIN, BPM_MAX);
      this.beatSub = p.subdivision;
      this.beatSwing = p.swing;
      this.beatsClicked++;
    }
    const tick: Tick = {
      time: this.nextTickAt, beat: this.beatsClicked, inBar: this.inBar, tickInBeat: this.tickInBeat, barIndex: this.barIndex,
      audible: this.beatAudible, accent: this.beatAccent,
      level: this.tickInBeat > 0 ? 'sub' : this.beatAccent ? 'accent' : 'normal', bpm: this.currentBpm,
    };
    if (++this.tickInBeat >= this.beatSub) {
      this.tickInBeat = 0;
      this.beatStartAt += this.beatSpan;
      this.nextTickAt = this.beatStartAt;
    } else {
      this.nextTickAt = this.beatStartAt + tickOffset(this.beatSub, this.beatSwing, this.tickInBeat) * this.beatSpan;
    }
    return tick;
  }
}
