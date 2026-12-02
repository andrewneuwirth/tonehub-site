<script lang="ts">
  // One chord shape as a box diagram: strings low E on the left, x / o above the nut, dots on the frets, the start fret
  // when the shape sits up the neck. Tap to strum.
  import { tab, type ChordShape } from '@/lib/practice/chords';

  let { shape, name, onplay, playing = false }: { shape: ChordShape; name: string; onplay: () => void; playing?: boolean } = $props();

  const W = 112, H = 130, L = 30, T = 30, GAP = 15, ROW = 22, ROWS = 4;
  const fretted = $derived(shape.frets.filter((f): f is number => f !== null && f > 0));
  const start = $derived(fretted.length && Math.max(...fretted) > ROWS ? Math.min(...fretted) : 1);
  const x = (s: number) => L + s * GAP;
</script>

<button type="button" class="cd" class:playing onclick={onplay} aria-label={`${name}, ${tab(shape)}, play`}>
  <svg viewBox="0 0 {W} {H}" aria-hidden="true">
    {#if start === 1}<rect x={L - 1} y={T - 4} width={GAP * 5 + 2} height="4" rx="1" fill="var(--text)" />{/if}
    {#each Array.from({ length: ROWS + 1 }, (_, i) => i) as r (r)}
      <line x1={L} x2={L + GAP * 5} y1={T + r * ROW} y2={T + r * ROW} stroke="var(--outline)" stroke-width="1" />
    {/each}
    {#each Array.from({ length: 6 }, (_, s) => s) as s (s)}
      <line x1={x(s)} x2={x(s)} y1={T} y2={T + ROWS * ROW} stroke="var(--outline)" stroke-width="1" />
      {@const f = shape.frets[s]}
      {#if f === null}
        <text x={x(s)} y={T - 10} text-anchor="middle" class="mark">×</text>
      {:else if f === 0}
        <circle cx={x(s)} cy={T - 14} r="4" fill="none" stroke="var(--text)" stroke-width="1.5" />
      {:else}
        <circle cx={x(s)} cy={T + (f - start + 0.5) * ROW} r="6.5" fill="var(--text)" />
      {/if}
    {/each}
    {#if start > 1}<text x={L - 12} y={T + ROW * 0.5 + 4} class="fret">{start}fr</text>{/if}
  </svg>
  <span>{tab(shape)}</span>
</button>

<style>
  .cd { width: 100%; display: grid; justify-items: center; gap: 2px; padding: 8px 6px 10px; border-radius: 14px; border: 1px solid var(--divider); background: var(--surface); color: var(--text); cursor: pointer; }
  .cd:hover { border-color: var(--outline); }
  .cd.playing { border-color: var(--primary); box-shadow: 0 0 0 2px var(--tint); }
  svg { width: 100%; max-width: 170px; height: auto; }
  .mark { font: 700 13px var(--font); fill: var(--muted); }
  .fret { font: 700 10px var(--font); fill: var(--muted); text-anchor: end; }
  span { font: 700 12px ui-monospace, SFMono-Regular, Menlo, monospace; color: var(--muted); }
</style>
