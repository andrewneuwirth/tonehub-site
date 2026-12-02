<script lang="ts">
  // The app's fretboard (FretboardScreen.swift FretboardView): 6 strings, 15 frets narrowing toward the body, pearl inlays,
  // roots as accent squares, other notes ink circles, open strings shown by their name before the nut.
  // Server-rendered whole; the island adds the position and label pickers, Play (up and down the scale or the chosen box,
  // each dot lighting as it sounds) and a tap on any note to hear it.
  import { onMount } from 'svelte';
  import { fretMidi, type FretNote } from '@/lib/theory';
  import { pluck, sequence, stop } from '@/lib/sound';

  let { notes, positions = [], title }: { notes: FretNote[]; positions?: number[][]; title: string } = $props();

  const FRETS = 15, OPEN = 36, FIRST = 58, TAPER = 0.982, GAP = 34, EDGE = 18, DOT = 28;
  const width = (f: number) => (f === 0 ? OPEN : FIRST * TAPER ** (f - 1));
  const wire = (f: number) => { let x = 0; for (let i = 0; i <= f; i++) x += width(i); return x; };
  const center = (f: number) => wire(f) - width(f) / 2;
  const y = (s: number) => EDGE + (5 - s) * GAP;
  const W = wire(FRETS) + 6, H = EDGE * 2 + 5 * GAP, NUM = 22;
  const TOP = 4, BOTTOM = H - 4;
  const STRINGS = ['E', 'A', 'D', 'G', 'B', 'e'];
  const fretList = Array.from({ length: FRETS }, (_, i) => i + 1);
  const mid = (y(2) + y(3)) / 2;

  let labels = $state<'names' | 'degrees' | 'none'>('names');
  let pos = $state(0);
  let scroller: HTMLDivElement | undefined = $state();
  let ready = $state(false);
  let playing = $state(false);
  let sounding = $state<number | null>(null);
  onMount(() => { ready = true; return () => { if (playing) stop(); }; });

  const focus = $derived(pos ? new Set(positions[pos - 1]) : null);
  const open = (s: number) => notes.find((n) => n.string === s && n.fret === 0);
  const label = (n: FretNote) => (labels === 'names' ? n.name : labels === 'degrees' ? n.degree : '');

  const midiOf = (n: FretNote) => fretMidi(n.string, n.fret);
  const byId = new Map(notes.map((n) => [n.id, n]));

  /** The chosen box low to high and back; on the whole neck, one octave up from the root on the low E string. */
  function run(): { midi: number; key: number }[] {
    let up: FretNote[];
    if (pos) {
      up = positions[pos - 1].map((id) => byId.get(id)!).filter(Boolean).sort((a, b) => midiOf(a) - midiOf(b) || a.string - b.string);
    } else {
      const root = notes.filter((n) => n.root && n.string === 0)[0];
      const from = root ? midiOf(root) : 40;
      const first = new Set(positions[0] ?? []);
      const midis = [...new Set(notes.map(midiOf))].filter((m) => m >= from && m <= from + 12).sort((a, b) => a - b);
      up = midis.map((m) => {
        const at = notes.filter((n) => midiOf(n) === m);
        return at.find((n) => first.has(n.id)) ?? at.sort((a, b) => a.fret - b.fret)[0];
      });
    }
    const items = up.map((n) => ({ midi: midiOf(n), key: n.id }));
    return [...items, ...items.slice(0, -1).reverse()];
  }

  function play() {
    if (playing) return stop();
    playing = true;
    sequence(run(), { step: 0.32, each: (k) => (sounding = k), end: () => { playing = false; sounding = null; } });
  }

  function tap(n: FretNote) {
    pluck(midiOf(n));
    sounding = n.id;
    const id = n.id;
    setTimeout(() => { if (sounding === id && !playing) sounding = null; }, 350);
  }

  function choose(p: number) {
    pos = p;
    // On a phone the neck scrolls: bring the chosen box into view.
    if (!scroller || !p) return;
    const lo = Math.min(...positions[p - 1].map((id) => id % 100));
    const x = lo > 0 ? wire(lo - 1) - 24 : 0;
    scroller.scrollTo({ left: Math.max(0, x * (scroller.scrollWidth / W)), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
</script>

<div class="fb">
  <div class="fb-controls">
    <button type="button" class="play" aria-pressed={playing} aria-label={playing ? 'Stop' : `Play ${title}${pos ? `, position ${pos}` : ''}`} onclick={play}>
      {#if playing}<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>Stop
      {:else}<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z"/></svg>Play{/if}
    </button>
    {#if positions.length}
      <div class="seg" role="group" aria-label="Position">
        <button type="button" aria-pressed={pos === 0} aria-label="Whole neck" onclick={() => choose(0)}>All</button>
        {#each positions as _, i}
          <button type="button" aria-pressed={pos === i + 1} aria-label={`Position ${i + 1}`} onclick={() => choose(i + 1)}>{i + 1}</button>
        {/each}
      </div>
    {/if}
    <div class="seg" role="group" aria-label="Labels">
      <button type="button" aria-pressed={labels === 'names'} onclick={() => (labels = 'names')}>Notes</button>
      <button type="button" aria-pressed={labels === 'degrees'} onclick={() => (labels = 'degrees')}>Degrees</button>
      <button type="button" aria-pressed={labels === 'none'} onclick={() => (labels = 'none')}>Dots</button>
    </div>
  </div>

  <div class="scroll" bind:this={scroller}>
   <div class="neck">
    <svg viewBox={`0 0 ${W} ${H + NUM}`} role="img" aria-label={`${title} on a guitar fretboard in standard tuning, frets 0 to ${FRETS}`}>
      <rect class="board" x={wire(0)} y={TOP} width={W - wire(0)} height={BOTTOM - TOP} rx="4" />
      {#each [3, 5, 7, 9, 15] as f}<circle class="inlay" cx={center(f)} cy={mid} r="7" />{/each}
      <circle class="inlay" cx={center(12)} cy={(y(1) + y(2)) / 2} r="7" />
      <circle class="inlay" cx={center(12)} cy={(y(3) + y(4)) / 2} r="7" />
      {#each fretList as f}<rect class="fret" x={wire(f) - 1.25} y={TOP} width="2.5" height={BOTTOM - TOP} />{/each}
      <rect class="nut" x={wire(0) - 6} y={TOP - 1} width="7" height={BOTTOM - TOP + 2} rx="1.5" />
      {#each STRINGS as _, s}<rect class="string" x={wire(0)} y={y(s) - (2.8 - s * 0.36) / 2} width={W - wire(0)} height={2.8 - s * 0.36} />{/each}

      <!-- Open strings: their name before the nut, in ink when the note is in the scale (accent for a root). -->
      {#each STRINGS as name, s}
        {@const o = open(s)}
        <text class="sname" class:on={!!o && sounding === o.id} class:in={!!o && !(focus && !focus.has(o.id))} class:root={o?.root && !(focus && !focus.has(o.id))} x={center(0) - 4} y={y(s)}>{o && labels !== 'names' && labels !== 'none' ? o.degree : name}</text>
      {/each}

      {#each notes.filter((n) => n.fret > 0) as n (n.id)}
        {@const dim = !!focus && !focus.has(n.id)}
        {@const size = dim ? 12 : DOT}
        <g class="dot" class:root={n.root} class:dim class:on={sounding === n.id}>
          {#if sounding === n.id}<circle class="ring" cx={center(n.fret)} cy={y(n.string)} r={DOT / 2 + 5} />{/if}
          {#if n.root}
            <rect x={center(n.fret) - size / 2} y={y(n.string) - size / 2} width={size} height={size} rx={dim ? 4 : 8} />
          {:else}
            <circle cx={center(n.fret)} cy={y(n.string)} r={size / 2} />
          {/if}
          {#if !dim && labels !== 'none'}<text x={center(n.fret)} y={y(n.string)}>{label(n)}</text>{/if}
        </g>
      {/each}

      {#each fretList as f}
        <text class="num" class:mark={[3, 5, 7, 9, 12, 15].includes(f)} x={center(f)} y={H + 14}>{f}</text>
      {/each}
    </svg>
    {#if ready}
      {#each notes as n (n.id)}
        <button type="button" class="hit" tabindex={focus && !focus.has(n.id) ? -1 : 0} aria-label={`Play ${n.name}, ${STRINGS[n.string]} string, ${n.fret ? `fret ${n.fret}` : 'open'}`}
          style={`left:${((n.fret ? center(n.fret) : center(0) - 4) / W) * 100}%;top:${(y(n.string) / (H + NUM)) * 100}%;width:${(DOT / W) * 100}%`}
          onclick={() => tap(n)}></button>
      {/each}
    {/if}
   </div>
  </div>
</div>

<style>
  .fb-controls { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 12px; margin-bottom: 16px; }
  .fb-controls > .seg:last-child { margin-left: auto; }
  .play { display: inline-flex; align-items: center; gap: 8px; height: 38px; padding: 0 16px 0 14px; border: 0; border-radius: 999px; cursor: pointer;
    background: var(--button-fill); color: var(--on-primary); font: 700 14px var(--font); }
  .play:hover { background: var(--button-fill-2); }
  .play:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
  .play[aria-pressed='true'] { background: var(--text); color: var(--surface); }
  .neck { position: relative; }
  .hit { position: absolute; aspect-ratio: 1; transform: translate(-50%, -50%); padding: 0; border: 0; border-radius: 50%; background: none; cursor: pointer; }
  .hit:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
  .ring { fill: none; stroke: var(--primary); stroke-width: 2.5; }
  .dot { transform-box: fill-box; transform-origin: center; transition: transform .12s ease-out; }
  .dot.on { transform: scale(1.18); }
  @media (prefers-reduced-motion: reduce) { .dot, .dot.on { transition: none; transform: none; } }
  :global(html:not(.js)) .fb-controls { display: none; }
  /* A segmented control like the app's: a track with the chosen segment lifted. No hover box. */
  .seg { display: inline-flex; flex-wrap: nowrap; gap: 2px; padding: 3px; border-radius: 999px; background: var(--surface2); }
  .seg button { min-width: 36px; height: 32px; padding: 0 12px; border: 0; border-radius: 999px; background: none; color: var(--muted);
    font: 700 14px var(--font); cursor: pointer; }
  .seg button[aria-pressed='true'] { background: var(--surface); color: var(--text); box-shadow: 0 1px 3px rgb(0 0 0 / .12); }
  .seg button:focus-visible { outline: 2px solid var(--focus); outline-offset: 1px; }
  @media (max-width: 640px) { .fb-controls { gap: 8px; } .seg button { min-width: 30px; padding: 0 9px; font-size: 13px; } }
  .scroll { overflow-x: auto; overflow-y: hidden; margin: 0 -4px; padding: 0 4px 4px; scrollbar-width: thin; }
  .neck > svg { display: block; width: 100%; min-width: 720px; height: auto; font-family: var(--font-round); }
  .board { fill: var(--neck-board); }
  .inlay { fill: var(--neck-inlay); }
  .fret { fill: var(--neck-fret); }
  .nut { fill: var(--neck-nut); stroke: var(--neck-nut-edge); stroke-width: 1; }
  .string { fill: var(--neck-string); }
  text { text-anchor: middle; dominant-baseline: central; font-weight: 800; }
  .sname { font-size: 13px; fill: var(--outline); font-weight: 700; }
  .sname.in { fill: var(--text); font-weight: 800; }
  .sname.on { fill: var(--primary); font-size: 16px; }
  .sname.root { fill: var(--fill); }
  .dot circle, .dot rect { fill: var(--text); }
  .dot.root rect { fill: var(--fill); }
  .dot text { font-size: 12px; fill: var(--surface); }
  .dot.root text { fill: var(--on-primary); }
  .dot.dim circle { opacity: .28; }
  .dot.dim rect { opacity: .45; }
  .num { font-size: 11px; font-weight: 600; fill: var(--outline); }
  .num.mark { font-weight: 800; fill: var(--text2); }
</style>
