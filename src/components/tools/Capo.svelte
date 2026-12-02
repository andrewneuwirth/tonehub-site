<script lang="ts">
  // Capo: Capo.swift's Tuning.capoed. The strings sound higher by the capo's fret and are spelled from the first string
  // (standard with capo 1 reads F B♭ E♭ A♭ C F). Below, the chord a shape sounds as with the capo on (the shape's root
  // moved up by the fret, named by ChordBuilder).
  import { onMount } from 'svelte';
  import { playNote, strumNow } from '@/lib/audio/engine';
  import { CAPO_FRETS, STANDARD_TUNING, TUNING_GROUPS, capoed, findTuning, stringName, stringPitchClass } from '@/lib/practice/tuning';
  import { chordName, guitarShapes, rootSpelling, suffixText, type QualityId } from '@/lib/practice/chords';
  import { noteName, spell } from '@/lib/theory';
  import { load, save } from '@/lib/practice/local';
  import Select from '@/components/ui/Select.svelte';

  let tuningId = $state('standard');
  let fret = $state(2);
  let ready = $state(false);
  onMount(() => { tuningId = findTuning(load('capo.tuning', 'standard')) ? load('capo.tuning', 'standard') : 'standard'; fret = load('capo.fret', 2); ready = true; });
  $effect(() => { if (ready) { save('capo.tuning', tuningId); save('capo.fret', fret); } });

  const open = $derived(findTuning(tuningId) ?? STANDARD_TUNING);
  const sounding = $derived(capoed(open, fret));
  /** Open-position shapes players move under a capo. */
  const SHAPES: { root: number; quality: QualityId }[] = [
    { root: 0, quality: 'major' }, { root: 9, quality: 'major' }, { root: 7, quality: 'major' }, { root: 4, quality: 'major' }, { root: 2, quality: 'major' },
    { root: 9, quality: 'minor' }, { root: 4, quality: 'minor' }, { root: 2, quality: 'minor' },
  ];
  const isStandard = $derived(open.id === 'standard');
  // The sounding chord spelled like the capoed strings: the shape's root moved by the same letters as the low string (capo 1: D♭, not C♯).
  const L = 'CDEFGAB';
  const shift = $derived(L.indexOf(stringName(sounding, 0)[0]) - L.indexOf(stringName(open, 0)[0]));
  const sounds = (r: number, q: QualityId) => noteName(spell(rootSpelling(r, q).letter + shift, r + fret)) + suffixText(q);
  /** The open shape's frets with the capo's fret added (open strings sound at the capo). */
  function capoShape(root: number, q: QualityId) {
    const s = guitarShapes(root, q)[0];
    return s ? s.midis.map((m) => m + fret) : [];
  }

  const tuningOptions = TUNING_GROUPS.flatMap((g) => g.tunings.map((t) => ({ value: t.id, label: t.name })));
  // Neck geometry (like Fretboard.svelte): frets narrow toward the body; high string on top.
  const FRETS = 12, NUT = 46, FIRST = 62, TAPER = 0.972, GAP = 30, TOP = 22;
  const width = (f: number) => FIRST * TAPER ** (f - 1);
  const wire = (f: number) => { let x = NUT; for (let i = 1; i <= f; i++) x += width(i); return x; };
  const mid = (f: number) => (f === 0 ? NUT / 2 : wire(f) - width(f) / 2);
  const W = wire(FRETS) + 8;
  const H = $derived(TOP * 2 + (open.notes.length - 1) * GAP);
  const sy = (s: number) => TOP + (open.notes.length - 1 - s) * GAP;
</script>

<div class="capo">
  <aside class="panel pick">
    <div class="field">
      <span class="lbl">Tuning</span>
      <Select label="Tuning" options={tuningOptions} bind:value={tuningId} block />
    </div>
    <h3 class="mt">Capo fret</h3>
    <div class="frets" role="radiogroup" aria-label="Capo fret">
      {#each CAPO_FRETS as f (f)}
        <button type="button" role="radio" aria-checked={f === fret} onclick={() => (fret = f)}>{f === 0 ? 'None' : f}</button>
      {/each}
    </div>
    <p class="small muted">Or tap a fret on the neck.</p>
  </aside>

  <section class="panel stage">
    <div class="neck-scroll">
      <svg class="neck" viewBox="0 0 {W} {H + 26}" role="img" aria-label={`Neck with the capo ${fret ? `at fret ${fret}` : 'off'}`}>
        <rect class="board" x={NUT} y={TOP - 12} width={W - NUT - 4} height={H - TOP * 2 + 24} rx="4" />
        {#each [3, 5, 7, 9] as f (f)}<circle class="inlay" cx={mid(f)} cy={H / 2} r="6" />{/each}
        <circle class="inlay" cx={mid(12)} cy={H / 2 - GAP} r="6" /><circle class="inlay" cx={mid(12)} cy={H / 2 + GAP} r="6" />
        {#each Array.from({ length: FRETS }, (_, i) => i + 1) as f (f)}
          <rect class="wire" x={wire(f) - 1.25} y={TOP - 12} width="2.5" height={H - TOP * 2 + 24} />
          {#if f <= 9}
            <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
            <rect class="hit" x={wire(f - 1)} y="0" width={width(f)} height={H} aria-hidden="true" onclick={() => (fret = f)} />
          {/if}
          <text class="num" x={mid(f)} y={H + 18}>{f}</text>
        {/each}
        <rect class="nut" x={NUT - 6} y={TOP - 13} width="7" height={H - TOP * 2 + 26} rx="1.5" />
        {#each open.notes as _, s (s)}
          <rect class="string" x={NUT} y={sy(s) - 1} width={W - NUT - 4} height={2.6 - s * 0.25} />
          <text class="open" x={NUT / 2 - 4} y={sy(s)}>{stringPitchClass(open, s)}</text>
        {/each}
        {#if fret > 0}
          <rect class="capo-bar" x={wire(fret) - width(fret) * 0.62} y={TOP - 18} width="14" height={H - TOP * 2 + 36} rx="7" />
          {#each sounding.notes as _, s (s)}
            <g class="sound">
              <circle cx={wire(fret) - width(fret) * 0.62 + 34} cy={sy(s)} r="12" />
              <text x={wire(fret) - width(fret) * 0.62 + 34} y={sy(s)}>{stringPitchClass(sounding, s)}</text>
            </g>
          {/each}
        {/if}
      </svg>
    </div>

    <ul class="strings">
      {#each sounding.notes as _, s (s)}
        {@const n = sounding.notes.length - 1 - s}
        <li>
          <button type="button" aria-label={`Play ${stringName(sounding, n)}`} onclick={() => playNote(sounding.notes[n], undefined, 0.8, 2)}>
            <small>{stringName(open, n)}</small><b>{stringName(sounding, n)}</b>
          </button>
        </li>
      {/each}
    </ul>

    {#if isStandard}
      <h3 class="mt">Shapes with capo {fret || 'off'}</h3>
      <ul class="shape-list">
        {#each SHAPES as s (s.root + s.quality)}
          <li>
            <span>Play <b>{chordName(s.root, s.quality)}</b> shape</span>
            <span class="arrow" aria-hidden="true">→</span>
            <span>sounds <b>{sounds(s.root, s.quality)}</b></span>
            <button type="button" class="playbtn" aria-label={`Play ${sounds(s.root, s.quality)}`} onclick={() => strumNow(capoShape(s.root, s.quality))}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15l13-7.5z" /></svg></button>
          </li>
        {/each}
      </ul>
    {/if}
  </section>
</div>

<style>
  .capo > :global(.panel) { margin: 0; }
  .capo { display: grid; grid-template-columns: minmax(0, 1fr); gap: 20px; align-items: start; }
  @media (min-width: 1024px) { .capo { grid-template-columns: minmax(0, 1fr) 340px; gap: 28px; } .pick { grid-column: 2; grid-row: 1; position: sticky; top: 88px; } .stage { grid-column: 1; grid-row: 1; } }
  .field { display: grid; gap: 6px; }
  .lbl { font-size: 13px; font-weight: 700; color: var(--muted); }
  .pick h3 { margin: 0 0 10px; }
  .pick h3.mt { margin-top: 22px; }
  .pick p { margin: 10px 0 0; }
  .frets { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 6px; }
  .frets button { height: 40px; border-radius: 10px; border: 1px solid var(--divider); background: var(--surface); color: var(--text); font: 800 15px var(--font-round); cursor: pointer; }
  .frets button[aria-checked='true'] { background: var(--fill); color: var(--on-primary); border-color: transparent; }
  .neck-scroll { overflow-x: auto; overflow-y: hidden; scrollbar-width: thin; }
  .neck { display: block; width: 100%; min-width: 620px; height: auto; }
  .board { fill: var(--neck-board); }
  .inlay { fill: var(--neck-inlay); }
  .wire { fill: var(--neck-fret); }
  .nut { fill: var(--neck-nut); stroke: var(--neck-nut-edge); }
  .string { fill: var(--neck-string); }
  .hit { fill: transparent; cursor: pointer; }
  .hit:hover { fill: color-mix(in srgb, var(--primary) 10%, transparent); }
  .num { font: 700 11px var(--font); fill: var(--muted); text-anchor: middle; }
  .open { font: 800 14px var(--font-round); fill: var(--text2); text-anchor: middle; dominant-baseline: central; }
  .capo-bar { fill: var(--text); opacity: .92; }
  .sound circle { fill: var(--fill); }
  .sound text { font: 800 11px var(--font-round); fill: var(--on-primary); text-anchor: middle; dominant-baseline: central; }
  .strings { list-style: none; margin: 18px 0 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(84px, 1fr)); gap: 8px; }
  .strings button { width: 100%; display: grid; justify-items: center; gap: 2px; padding: 10px 6px; border-radius: 14px; border: 1px solid var(--divider); background: var(--surface); color: var(--text); cursor: pointer; }
  .strings button:hover { border-color: var(--outline); }
  .strings small { color: var(--muted); font-size: 12px; font-weight: 700; }
  .strings b { font: 800 20px var(--font-round); }
  .shape-list { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 8px; }
  .shape-list li { display: flex; align-items: center; gap: 10px; padding: 10px 14px; border-radius: 14px; border: 1px solid var(--divider); background: var(--surface); }
  .shape-list li .playbtn { margin-left: auto; }
  .shape-list li > span { white-space: nowrap; }
  .arrow { color: var(--muted); }
  @media (max-width: 420px) { .shape-list li { gap: 6px; font-size: 15px; padding: 10px 10px 10px 12px; } }
</style>
