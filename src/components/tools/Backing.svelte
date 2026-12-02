<script lang="ts">
  // Backing tracks (Screens/Practice/Train/BackingTracksScreen.swift + BackingFinder.swift): key, style and tempo build the
  // app's YouTube search (BackingSearch.query), opened on YouTube since the site has no API key. Under it, a drone or
  // groove in the key from the synth on the metronome's clock, which works offline.
  import { onMount } from 'svelte';
  import { DEFAULTS, STYLES, TEMPO_RANGE, query, youtubeSearchUrl, type StyleId } from '@/lib/practice/backing';
  import { keyName } from '@/lib/practice/chords';
  import { load, save } from '@/lib/practice/local';
  import KeyPicker from './KeyPicker.svelte';
  import Metronome from './Metronome.svelte';

  let root = $state(DEFAULTS.key.root);
  let minor = $state(DEFAULTS.key.minor);
  let style = $state<StyleId>(DEFAULTS.style);
  let tempo = $state<number | null>(DEFAULTS.bpm);
  let bpm = $state(90);
  let grooveId = $state<string | null>('drone');
  let ready = $state(false);

  onMount(() => {
    const k = load<{ root: number; minor: boolean } | null>('backing.key', null);
    if (k && Number.isInteger(k.root) && k.root >= 0 && k.root < 12) { root = k.root; minor = !!k.minor; }
    const s = load<string>('backing.style', DEFAULTS.style);
    if (STYLES.some((x) => x.id === s)) style = s as StyleId;
    const b = load<number>('backing.bpm', 0);
    tempo = b >= TEMPO_RANGE[0] && b <= TEMPO_RANGE[1] ? b : null;
    if (tempo) bpm = tempo;
    ready = true;
  });
  $effect(() => { if (ready) { save('backing.key', { root, minor }); save('backing.style', style); save('backing.bpm', tempo ?? 0); } });

  const q = $derived(query({ root, minor }, style, tempo));
  function setTempo(v: string) {
    const n = Math.round(Number(v));
    tempo = v === '' || !Number.isFinite(n) ? null : Math.min(Math.max(n, TEMPO_RANGE[0]), TEMPO_RANGE[1]);
    if (tempo) bpm = tempo;
  }
</script>

<div class="backing">
  <aside class="panel pick">
    <h3>Key</h3>
    <KeyPicker bind:root bind:minor />
    <h3 class="mt">Style</h3>
    <div class="chips">
      {#each STYLES as s (s.id)}
        <button type="button" class="tchip" aria-pressed={s.id === style} onclick={() => (style = s.id)}>{s.title}</button>
      {/each}
    </div>
    <h3 class="mt">Tempo</h3>
    <div class="tempo">
      <input type="number" min={TEMPO_RANGE[0]} max={TEMPO_RANGE[1]} placeholder="Any" value={tempo ?? ''} onchange={(e) => setTempo(e.currentTarget.value)} aria-label="Tempo in BPM" />
      <span class="muted">BPM</span>
      {#if tempo !== null}<button type="button" class="btn sm" onclick={() => (tempo = null)}>Any tempo</button>{/if}
    </div>
    <div class="find">
      <h3>Backing tracks</h3>
      <a class="btn primary" href={youtubeSearchUrl(q)} target="_blank" rel="noopener">Find on YouTube</a>
      <code>{q}</code>
    </div>
  </aside>

  <section class="panel stage">
    <h2>{keyName({ root, minor })}</h2>
    <p class="small muted sub">Drone, groove and click in this key.</p>
    <Metronome bind:bpm compact persist={false} drone={{ root, minor }} bind:grooveId keys />
  </section>
</div>

<style>
  .backing > :global(.panel) { margin: 0; }
  .backing { display: grid; grid-template-columns: minmax(0, 1fr); gap: 20px; align-items: start; }
  @media (min-width: 1024px) { .backing { grid-template-columns: minmax(0, 1fr) 340px; gap: 28px; } .pick { grid-column: 2; grid-row: 1; position: sticky; top: 88px; } .stage { grid-column: 1; grid-row: 1; } }
  .stage h2 { margin: 0; font-size: clamp(32px, 4vw, 48px); }
  .sub { margin: 4px 0 20px; }
  .pick h3 { margin: 0 0 10px; }
  .pick h3.mt { margin-top: 22px; }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; }
  .tchip { height: 36px; padding: 0 16px; border-radius: 999px; border: 1px solid var(--divider); background: var(--surface); color: var(--text); font: 700 14px var(--font); cursor: pointer; }
  .tchip[aria-pressed='true'] { background: var(--text); color: var(--surface); border-color: transparent; }
  .tempo { display: flex; align-items: center; gap: 10px; }
  .tempo input { width: 90px; height: 40px; border-radius: 12px; border: 1px solid var(--divider); background: var(--surface); color: var(--text); padding: 0 12px; font: 700 16px var(--font); }
  .find { display: grid; justify-items: start; gap: 10px; margin-top: 22px; padding-top: 18px; border-top: 1px solid var(--divider); }
  .find h3 { margin: 0; }
  .find code { font-size: 13px; color: var(--muted); overflow-wrap: anywhere; }
</style>
