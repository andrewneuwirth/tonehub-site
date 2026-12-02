// Ported from Critpedia (components/ui/listbox.ts). Pure logic for Select: keyboard moves over options, type-ahead, search filter,
// popover placement and "one popover open at a time". No DOM here, so it is unit-tested (listbox.test.ts).

export interface Option {
  value: string;
  label: string;
  count?: number;
  disabled?: boolean;
  /** Image URL shown before the label. */
  icon?: string;
  /** Link mode: choosing the option goes to this URL instead of setting a form value. */
  href?: string;
  /** A heading drawn above the first option of each run with the same group (options come sorted by group). */
  group?: string;
}

const enabled = (o: Option | undefined) => !!o && !o.disabled;

/** Index after a navigation key, skipping disabled options. Returns `from` when nothing else fits. */
export function move(opts: Option[], from: number, key: string): number {
  const n = opts.length;
  const scan = (start: number, step: 1 | -1) => {
    for (let i = start; i >= 0 && i < n; i += step) if (enabled(opts[i])) return i;
    return from;
  };
  switch (key) {
    case 'ArrowDown': return scan(from < 0 ? 0 : from + 1, 1);
    case 'ArrowUp': return scan(from < 0 ? n - 1 : from - 1, -1);
    case 'Home': case 'PageUp': return scan(0, 1);
    case 'End': case 'PageDown': return scan(n - 1, -1);
    default: return from;
  }
}

/** First enabled option whose label starts with `query`, searching after `from` and wrapping. -1 if none. */
export function typeahead(opts: Option[], from: number, query: string): number {
  const q = query.toLowerCase();
  if (!q) return -1;
  const n = opts.length;
  // A repeated single letter ("ppp") cycles through options starting with that letter, like a native select.
  const cycle = q.length > 1 && [...q].every((c) => c === q[0]);
  const needle = cycle ? q[0]! : q;
  const start = cycle || q.length === 1 ? from + 1 : Math.max(from, 0);
  for (let k = 0; k < n; k++) {
    const i = (start + k) % n;
    const o = opts[i]!;
    if (enabled(o) && o.label.toLowerCase().startsWith(needle)) return i;
  }
  return -1;
}

/** Options whose label contains every word of `query` (case-insensitive). */
export function filter(opts: Option[], query: string): Option[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return opts;
  return opts.filter((o) => { const l = o.label.toLowerCase(); return words.every((w) => l.includes(w)); });
}

/** Toggle `value` in a multi-select value list. */
export const toggle = (values: string[], value: string) => (values.includes(value) ? values.filter((v) => v !== value) : [...values, value]);

interface Box { top: number; bottom: number; left: number; right: number }
/**
 * Where a dropdown goes (fixed, viewport coordinates): below its trigger unless it doesn't fit there and fits
 * better above (`up`), lined up with the trigger's left edge unless that runs off the right side (`end`: line
 * up the right edges). `left` is kept inside the window.
 */
export function place(trigger: Box, panel: { width: number; height: number }, vw: number, vh: number, gap = 6, margin = 8) {
  const below = vh - trigger.bottom - gap - margin;
  const above = trigger.top - gap - margin;
  // Open downward whenever a usable list fits below (about 6 rows); flip up only when the space below is cramped.
  const up = panel.height > below && below < 260 && above > below;
  const end = trigger.left + panel.width > vw - margin && trigger.right - panel.width >= margin;
  const top = up ? Math.max(margin, trigger.top - gap - panel.height) : trigger.bottom + gap;
  const left = Math.max(margin, Math.min(end ? trigger.right - panel.width : trigger.left, vw - margin - panel.width));
  return { up, end, top, left };
}

// One popover open at a time across every island on the page (they share this module).
let current: (() => void) | null = null;
/** Register `close` as the open popover, closing the previous one. Returns the release function. */
export function claim(close: () => void): () => void {
  if (current && current !== close) current();
  current = close;
  return () => { if (current === close) current = null; };
}
