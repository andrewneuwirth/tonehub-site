<script lang="ts">
  // Chord finder: a root and a quality give the shapes the app's ChordBuilder.guitarShapes finds (one hand, four
  // fingers, four frets, the root in the bass), best first, each strummed on tap. Then the triads of a key
  // (MusicKey.diatonicChord). The app has no chord progressions, so there are none here.
  import { now, strumNow } from '@/lib/audio/engine';
  import {
    QUALITIES, QUALITY_ORDER, chordName, chordTones, rootSpelling, diatonicChord, guitarShapes, keyName, noteInKey, numeral, suffixText, type QualityId,
  } from '@/lib/practice/chords';
  import { noteName } from '@/lib/theory';
  import ChordDiagram from './ChordDiagram.svelte';
  import KeyPicker from './KeyPicker.svelte';

  let root = $state(0);
  let quality = $state<QualityId>('major');
  let keyRoot = $state(0); // the chord's default root, C
  let keyMinor = $state(false);
  let playing = $state<string | null>(null);
  let timer: ReturnType<typeof setTimeout> | undefined;

  const SHOWN = 8;
  // Open-position shapes (an open string, nothing above the 4th fret) ahead of barres; the sort keeps the order otherwise.
  const isOpen = (s: { frets: (number | null)[] }) => s.frets.includes(0) && s.frets.every((f) => f === null || f <= 4);
  const ranked = (r: number, q: QualityId) => guitarShapes(r, q).sort((a, b) => Number(isOpen(b)) - Number(isOpen(a)));
  const shapes = $derived(ranked(root, quality).slice(0, SHOWN));
  const tones = $derived(chordTones(root, quality).map(noteName));
  const key = $derived({ root: keyRoot, minor: keyMinor });
  const triads = $derived([0, 1, 2, 3, 4, 5, 6].map((d) => {
    const c = diatonicChord(key, d);
    return { ...c, degree: d, name: noteInKey(key, c.root) + suffixText(c.quality), shape: ranked(c.root, c.quality)[0] };
  }));

  function play(id: string, midis: number[]) {
    strumNow(midis);
    playing = id;
    clearTimeout(timer);
    timer = setTimeout(() => (playing = null), 1200);
  }
  function pick(r: number, q: QualityId) { root = r; quality = q; document.getElementById('finder')?.scrollIntoView({ behavior: 'smooth' }); }
</script>

<div class="cf">
  <div class="cf-top" id="finder">
    <aside class="panel pick">
      <h3>Root</h3>
      <div class="roots" role="radiogroup" aria-label="Root">
        {#each Array.from({ length: 12 }, (_, i) => i) as r (r)}
          <button type="button" role="radio" aria-checked={r === root} onclick={() => (root = r)}>{noteName(rootSpelling(r, quality))}</button>
        {/each}
      </div>
      <h3 class="mt">Type</h3>
      <div class="chips">
        {#each QUALITY_ORDER as q (q)}
          <button type="button" class="tchip" aria-pressed={q === quality} onclick={() => (quality = q)}>{QUALITIES[q].title}</button>
        {/each}
      </div>
    </aside>
    <section class="panel stage">
      <div class="head">
        <h2>{chordName(root, quality)}</h2>
        <span class="muted">{tones.join(' ')}</span>
        <span class="small muted count">{shapes.length} shapes</span>
      </div>
      {#if shapes.length}
        <div class="shapes">
          {#each shapes as s, i (i)}
            <ChordDiagram shape={s} name={chordName(root, quality)} playing={playing === `f${i}`} onplay={() => play(`f${i}`, s.midis)} />
          {/each}
        </div>
        <p class="small muted">Standard tuning, root in the bass, best shapes first. Tap one to strum it.</p>
      {:else}
        <p class="muted">No shape fits one hand for this chord.</p>
      {/if}
    </section>
  </div>

  <section class="panel">
    <h3>Chords in a key</h3>
    <KeyPicker bind:root={keyRoot} bind:minor={keyMinor} label="Key" />
    <p class="small muted">{keyName(key)}: the triad on each note of the scale.</p>
    <ol class="triads">
      {#each triads as t (t.degree)}
        <li>
          <span class="num">{numeral(t.degree, t.quality)}</span>
          <button type="button" class="tname" onclick={() => pick(t.root, t.quality)}>{t.name}</button>
          {#if t.shape}
            <button type="button" class="playbtn" aria-label={`Play ${t.name}`} aria-pressed={playing === `k${t.degree}`} onclick={() => play(`k${t.degree}`, t.shape!.midis)}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15l13-7.5z" /></svg>
            </button>
          {/if}
        </li>
      {/each}
    </ol>
    <button type="button" class="btn sm" onclick={() => { const t0 = now() + 0.05; triads.forEach((t, i) => t.shape && strumNow(t.shape.midis, t0 + i, 0.6, 0.9)); }}>Play all seven</button>
  </section>
</div>

<style>
  .cf { display: grid; gap: 20px; }
  .cf-top > :global(.panel) { margin: 0; }
  .cf-top { display: grid; grid-template-columns: minmax(0, 1fr); gap: 20px; align-items: start; }
  @media (min-width: 1024px) { .cf-top { grid-template-columns: minmax(0, 1fr) 340px; gap: 28px; } .pick { grid-column: 2; grid-row: 1; position: sticky; top: 88px; } .stage { grid-column: 1; grid-row: 1; } }
  .roots { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 6px; }
  .roots button { height: 40px; border-radius: 10px; border: 1px solid var(--divider); background: var(--surface); color: var(--text); font: 800 15px var(--font-round); cursor: pointer; }
  .roots button[aria-checked='true'] { background: var(--fill); border-color: transparent; color: var(--on-primary); }
  .count { margin-left: auto; }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; }
  .tchip { height: 34px; padding: 0 14px; border-radius: 999px; border: 1px solid var(--divider); background: var(--surface); color: var(--text); font: 700 14px var(--font); cursor: pointer; }
  .tchip[aria-pressed='true'] { background: var(--fill); color: var(--on-primary); border-color: transparent; }
  .head { display: flex; align-items: baseline; gap: 14px; flex-wrap: wrap; }
  .head h2 { margin: 0; font-size: clamp(40px, 5vw, 64px); }
  .shapes { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 12px; margin: 18px 0 12px; }
  .triads { list-style: none; margin: 14px 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(130px, 1fr)); gap: 8px; }
  .triads li { display: flex; align-items: center; gap: 8px; padding: 10px 12px; border-radius: 14px; border: 1px solid var(--divider); background: var(--surface); }
  .num { font: 800 13px var(--font-round); color: var(--muted); min-width: 28px; }
  .tname { flex: 1; text-align: left; border: 0; background: none; padding: 0; color: var(--text); font: 800 18px var(--font-round); cursor: pointer; }
  .playbtn[aria-pressed='true'] { background: var(--fill); color: var(--on-primary); }
</style>
