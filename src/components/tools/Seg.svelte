<script lang="ts" generics="T">
  // A segmented control (the app's GTSegmentedControl): one choice of a few, as a radio group.
  let { options, value = $bindable(), label, onchange }: {
    options: { value: T; label: string }[]; value: T; label: string; onchange?: (v: T) => void;
  } = $props();
</script>

<div class="seg" role="radiogroup" aria-label={label}>
  {#each options as o (o.label)}
    <button type="button" role="radio" aria-checked={o.value === value} onclick={() => { value = o.value; onchange?.(o.value); }}>{o.label}</button>
  {/each}
</div>

<style>
  /* The site's segmented control (app.css .seg, the Songs tab switch), as buttons. */
  .seg { display: inline-flex; flex-wrap: wrap; gap: 4px; padding: 4px; border-radius: 22px; background: var(--surface); border: 1px solid var(--divider); max-width: 100%; }
  button { height: 36px; min-width: 40px; padding: 0 12px; border: 0; border-radius: 999px; background: none; color: var(--muted);
    font: 700 14px var(--font); cursor: pointer; white-space: nowrap; }
  button:hover { color: var(--text); }
  button[aria-checked='true'] { background: var(--primary); color: var(--on-primary); }
</style>
