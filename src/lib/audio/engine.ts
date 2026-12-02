/**
 * The site's one audio engine: a single AudioContext made on the first user tap, the app's pluck voice and metronome
 * click (synth.ts, ported from GTRSynth.cpp / PracticeSynth.swift / GTRPracticeEngine.cpp), and a lookahead
 * scheduler for the click (BeatClock, timing from timeline.ts).
 *
 * NOTE for src/lib/sound.ts (scale and chord play buttons): this is the engine its SWITCH POINT names. Its five synth
 * calls map 1:1: playNote(midi, at, level), strumNow(midis, at), click(accent, at), stopAll(), now(). Wire it there
 * so the site keeps one AudioContext.
 */
import { notesClip, renderClick, strumNotes, type ClickLevel, type ClickSound, type TimedNote } from './synth';
import { Timeline, type Pattern, type Tick } from './timeline';

let ac: AudioContext | null = null;
let master: GainNode | null = null;
let clickBus: GainNode | null = null;
let voices: { src: AudioBufferSourceNode; gain: GainNode }[] = [];
const clicks = new Map<string, AudioBuffer>();

/** The shared context. Call it from a tap first: browsers only start audio after a user gesture. */
export function audio(): AudioContext {
  if (!ac) {
    ac = new AudioContext({ latencyHint: 'interactive' });
    master = ac.createGain();
    master.gain.value = 0.9;
    // Output limiter: notes from separate clips (fast taps, a scale over the metronome and drone) can sum past full
    // scale and distort. A fast, hard-knee compressor catches the peaks before the speakers. The app's single-clip
    // runs never reach it (notesClip normalizes to 0.85); this is the browser's extra safety net.
    const limiter = ac.createDynamicsCompressor();
    limiter.threshold.value = -6; limiter.knee.value = 0; limiter.ratio.value = 20;
    limiter.attack.value = 0.002; limiter.release.value = 0.12;
    master.connect(limiter).connect(ac.destination);
    clickBus = ac.createGain();
    clickBus.gain.value = 0.5; // the engine's default metronomeVolume
    clickBus.connect(master);
  }
  if (ac.state === 'suspended') void ac.resume();
  return ac;
}

export const now = () => audio().currentTime;

function play(data: Float32Array, at: number, level: number, bus: AudioNode) {
  const c = audio();
  const buf = c.createBuffer(1, data.length, c.sampleRate);
  buf.getChannelData(0).set(data);
  const src = c.createBufferSource(), gain = c.createGain();
  src.buffer = buf;
  gain.gain.value = level;
  src.connect(gain).connect(bus);
  src.start(Math.max(at, c.currentTime));
  const v = { src, gain };
  voices.push(v);
  src.onended = () => { voices = voices.filter((x) => x !== v); };
}

/** Plucked notes as one clip (PracticeSynth.notesClip), starting at `at`. `a4` tunes the synth (the tuner's reference). */
export function playNotes(notes: TimedNote[], at = now(), level = 1, a4 = 440) {
  const c = audio();
  const data = notesClip(notes, c.sampleRate, a4);
  if (data) play(data, at, level, master!);
}

/** One plucked note (FretboardScreen tap: 1.2 s). */
export function playNote(midi: number, at = now(), level = 0.5, duration = 1.2, a4 = 440) {
  playNotes([{ time: 0, midi, duration, velocity: 0.8 }], at, level, a4);
}

/** A strum, low string first, 22 ms apart (EarTraining.strum). */
export function strumNow(midis: number[], at = now(), level = 0.6, duration = 2.2) {
  playNotes(strumNotes(midis, 0, duration), at, level);
}

/** One metronome click. `level` may be a boolean (accent or not) for the scale buttons' old API. */
export function click(level: ClickLevel | boolean, at = now(), sound: ClickSound = 0) {
  const c = audio();
  const lv: ClickLevel = level === true ? 'accent' : level === false ? 'normal' : level;
  const key = `${sound}:${lv}:${c.sampleRate}`;
  let buf = clicks.get(key);
  if (!buf) {
    const data = renderClick(sound, lv, c.sampleRate);
    buf = c.createBuffer(1, data.length, c.sampleRate);
    buf.getChannelData(0).set(data);
    clicks.set(key, buf);
  }
  const src = c.createBufferSource();
  src.buffer = buf;
  src.connect(clickBus!);
  src.start(Math.max(at, c.currentTime));
}

/** A recorded clip (mono PCM at its own rate) through the master bus, now. Stop it with stopAll() or the returned source. */
export function playPCM(data: Float32Array, rate: number, level = 1): AudioBufferSourceNode {
  const c = audio();
  const buf = c.createBuffer(1, data.length, rate);
  buf.getChannelData(0).set(data);
  const src = c.createBufferSource(), gain = c.createGain();
  src.buffer = buf;
  gain.gain.value = level;
  src.connect(gain).connect(master!);
  src.start();
  const v = { src, gain };
  voices.push(v);
  src.addEventListener('ended', () => { voices = voices.filter((x) => x !== v); });
  return src;
}

/** Click volume, 0...1 (the app's click volume slider). */
export function setClickVolume(v: number) { audio(); clickBus!.gain.value = Math.min(Math.max(v, 0), 1); }

/** Silences every plucked voice with a short fade. Clicks are 60 ms at most and left to end. */
export function stopAll() {
  if (!ac) return;
  const t = ac.currentTime;
  for (const v of voices.splice(0)) {
    v.gain.gain.cancelScheduledValues(t);
    v.gain.gain.setTargetAtTime(0, t, 0.015);
    try { v.src.stop(t + 0.08); } catch { /* not started */ }
  }
}

/**
 * Lookahead scheduler: a 25 ms timer queues every click that falls in the next 120 ms on the audio clock, so timing is
 * sample-accurate whatever the main thread does. `onTick` gets each click and its audio time; it plays the click (or
 * anything else on that beat) there.
 */
export class BeatClock {
  static readonly lookahead = 0.12;
  static readonly interval = 25;
  private timeline: Timeline;
  private startAt = 0;
  private pending: Tick | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(private pattern: Pattern, private bpm: number, private onTick: (tick: Tick, when: number) => void) {
    this.timeline = new Timeline(pattern, bpm);
  }

  get running() { return this.timer !== null; }
  setBpm(bpm: number) { this.bpm = bpm; this.timeline.setBpm(bpm); }
  setPattern(p: Pattern) { this.pattern = p; this.timeline.setPattern(p); }

  /** Starts the count from zero (as the engine does) with the first click a moment from now, or at `at` (audio time). */
  start(at?: number) {
    this.stop();
    const c = audio();
    this.timeline = new Timeline(this.pattern, this.bpm);
    this.startAt = at ?? c.currentTime + 0.05;
    this.pending = this.timeline.next();
    this.pump();
    this.timer = setInterval(() => this.pump(), BeatClock.interval);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.pending = null;
  }

  private pump() {
    const horizon = audio().currentTime + BeatClock.lookahead;
    while (this.pending && this.startAt + this.pending.time < horizon) {
      this.onTick(this.pending, this.startAt + this.pending.time);
      this.pending = this.timeline.next();
    }
  }
}

/** Runs `fn` on the main thread when the audio clock reaches `when` (for lights and counters, not sound). */
export function atAudioTime(when: number, fn: () => void) {
  const ms = Math.max(0, (when - audio().currentTime) * 1000);
  return setTimeout(fn, ms);
}
