<script lang="ts">
  // Read-only knob: GTKnobDial + GTKnobReadout from the app (UIKit/GTControls.swift). A 270 degree track from 7:30 to
  // 4:30, the value arc in the tint, a domed face and the pointer; an open knob (a level the player sets) is a dashed
  // track with no pointer. The number under it, the clock words for an amp with no printed numbers, then the label.
  let { label, value, text, hint = null, open = false, locked = true, size = 60 }:
    { label: string; value: number; text: string; hint?: string | null; open?: boolean; locked?: boolean; size?: number } = $props();

  const uid = $props.id();
  const f = $derived(Math.min(Math.max(value / 10, 0), 1));
  const ring = $derived(Math.max((size * 6) / 64, 4));
  const r = $derived(size / 2 - ring / 2);
  const c = $derived(2 * Math.PI * r);
  const pl = $derived(size / 2 - ring - 3);
</script>

<span class="knob" class:locked class:open role="img" aria-label={`${label}, ${text}${hint ? `, ${hint}` : ''}`}>
  <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
    <defs>
      <radialGradient id={`${uid}-g`} cx="35%" cy="30%" r="60%"><stop offset="0" stop-color="var(--surface)" /><stop offset="1" stop-color="var(--surface2)" /></radialGradient>
    </defs>
    <g transform={`rotate(135 ${size / 2} ${size / 2})`}>
      {#if open}
        <path class="dash" d={`M ${size / 2 + r} ${size / 2} A ${r} ${r} 0 1 1 ${size / 2} ${size / 2 - r}`} fill="none" stroke-width={Math.max(ring / 3, 1.5)} stroke-dasharray="2 5" />
      {:else}
        <circle class="track" cx={size / 2} cy={size / 2} {r} fill="none" stroke-width={ring} stroke-dasharray={`${0.75 * c} ${c}`} />
        <circle class="arc" cx={size / 2} cy={size / 2} {r} fill="none" stroke-width={ring} stroke-dasharray={`${0.75 * c * f} ${c}`} />
      {/if}
    </g>
    <circle class="face" cx={size / 2} cy={size / 2} r={size / 2 - ring} fill={`url(#${uid}-g)`} />
    {#if !open}
      <line class="ptr" x1={size / 2} y1={size / 2} x2={size / 2} y2={size / 2 - pl} stroke-width="3" stroke-linecap="round"
        style={`transform: rotate(${-135 + 270 * f}deg); transform-origin: ${size / 2}px ${size / 2}px`} />
    {/if}
  </svg>
  <b class="v">{text}</b>
  {#if hint}<span class="h">{hint}</span>{/if}
  <span class="l">{label}</span>
</span>

<style>
  .knob { display: grid; justify-items: center; gap: 2px; text-align: center; min-width: 0; }
  svg { overflow: visible; margin-bottom: 4px; }
  .track { stroke: var(--surface2); }
  .arc { stroke: var(--text3); }
  .locked .arc { stroke: var(--primary); }
  .dash { stroke: var(--outline); opacity: .6; stroke-linecap: round; }
  .face { filter: drop-shadow(0 2px 3px rgb(0 0 0 / .18)); }
  :global(html[data-theme='dark']) .face { filter: drop-shadow(0 2px 3px rgb(0 0 0 / .45)); }
  .ptr { stroke: var(--text); }
  .v { font: 800 24px/1.1 var(--font-round); color: var(--text3); font-variant-numeric: tabular-nums; white-space: nowrap; }
  .locked .v { color: var(--text); }
  .open .v { font-size: 17px; color: var(--text2); }
  .h { font-size: 11px; font-weight: 500; color: var(--text3); margin-top: -2px; }
  .l { font-size: 13px; font-weight: 500; color: var(--text2); line-height: 1.25; }
  /* After the match moment: a new amp's values glide into place (the moment itself is driven frame by frame). */
  :global(.settled) .arc { transition: stroke-dasharray .45s cubic-bezier(.34, 1.4, .64, 1), stroke .2s; }
  :global(.settled) .ptr { transition: transform .45s cubic-bezier(.34, 1.4, .64, 1); }
  @media (prefers-reduced-motion: reduce) { :global(.settled) .arc, :global(.settled) .ptr { transition: none; } }
</style>
