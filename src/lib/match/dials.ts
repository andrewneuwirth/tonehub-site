// The match moment's clock: KnobDialDriver from the app's Screens/Match/MatchMagicView.swift, stepped by the caller
// (requestAnimationFrame here, a 60 Hz task there). Knob i starts `lead + i * stagger` s in, overshoots once and settles
// on its target over `sweep` s, and is locked when its sweep ends. Until `ready` (the clip is still being matched) no
// knob locks: each searches back and forth from its start time; once ready they sweep from where they are to the
// targets, one after another.

const LEAD = 0.45, STAGGER = 0.5, SWEEP = 1.0;

/** KnobDialDriver.search: 0...5 and back while the match runs. */
export const search = (elapsed: number) => 2.5 - 2.5 * Math.cos(elapsed * 2.2);

/** KnobDialDriver.settle: one overshoot, then a smooth settle, from `from` at u = 0 to `to` at u = 1 (0...10). */
export function settle(from: number, to: number, u: number) {
  const k = (1 - u) * (1 - u) * Math.cos(2.5 * Math.PI * u);
  return Math.min(Math.max(to + (from - to) * k, 0), 10);
}

export class DialDriver {
  values: number[];
  locked = new Set<number>();
  ready = false;
  private t = 0;
  private resumed = 0;
  private starts: number[];
  private froms: number[];
  private since: (number | null)[];

  constructor(public targets: number[]) {
    const n = targets.length;
    this.values = new Array(n).fill(0);
    this.starts = targets.map((_, i) => LEAD + i * STAGGER);
    this.froms = new Array(n).fill(0);
    this.since = new Array(n).fill(null);
  }

  get done() { return this.locked.size === this.targets.length; }

  /** Advances the clock by dt seconds. */
  step(dt: number) {
    this.t += dt;
    const t = this.t;
    for (let i = 0; i < this.targets.length; i++) {
      if (this.locked.has(i)) continue;
      if (!this.ready && t >= this.starts[i]) {
        this.since[i] ??= t;
        this.values[i] = search(t - this.since[i]!);
        continue;
      }
      if (this.ready && this.since[i] !== null) {
        this.froms[i] = search(t - this.since[i]!);
        this.starts[i] = t + this.resumed++ * STAGGER;
        this.since[i] = null;
      }
      const u = (t - this.starts[i]) / SWEEP;
      if (u <= 0) { if (this.froms[i] !== 0) this.values[i] = this.froms[i]; continue; }
      if (u >= 1) { this.values[i] = this.targets[i]; this.locked.add(i); }
      else this.values[i] = settle(this.froms[i], this.targets[i], u);
    }
  }

  /** KnobDialDriver.setTargets: new values before the knobs lock (the match arrived, or the amp changed). Locked knobs
   *  jump to theirs; the arrays follow a different count. */
  setTargets(next: number[]) {
    const n = next.length;
    const fit = <T>(a: T[], fill: T) => [...a.slice(0, n), ...new Array<T>(Math.max(0, n - a.length)).fill(fill)];
    const last = this.starts.at(-1) ?? LEAD;
    this.targets = next.slice();
    this.values = fit(this.values, 0);
    this.locked = new Set([...this.locked].filter((i) => i < n));
    for (const i of this.locked) this.values[i] = next[i];
    this.starts = [...this.starts.slice(0, n), ...Array.from({ length: Math.max(0, n - this.starts.length) }, (_, j) => last + (j + 1) * STAGGER)];
    this.froms = fit(this.froms, 0);
    this.since = fit(this.since, null);
  }

  /** Reduce Motion: every knob set at once. */
  finish() {
    this.values = this.targets.slice();
    this.targets.forEach((_, i) => this.locked.add(i));
  }
}
