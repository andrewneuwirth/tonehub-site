<script lang="ts">
  // Key choice: 12 tonics spelled as the key writes them (MusicKey.tonic), and major or minor.
  import { keyTonic, noteName } from '@/lib/theory';
  import Seg from './Seg.svelte';

  let { root = $bindable(0), minor = $bindable(false), label = 'Key', withMode = true }: { root?: number; minor?: boolean; label?: string; withMode?: boolean } = $props();
</script>

<div class="kp">
  <div class="kgrid" role="radiogroup" aria-label={label}>
    {#each Array.from({ length: 12 }, (_, i) => i) as r (r)}
      <button type="button" role="radio" aria-checked={r === root} onclick={() => (root = r)}>{noteName(keyTonic(r, minor))}</button>
    {/each}
  </div>
  {#if withMode}
    <Seg label="Major or minor" options={[{ value: false, label: 'Major' }, { value: true, label: 'Minor' }]} bind:value={minor} />
  {/if}
</div>

<style>
  .kp { display: grid; gap: 10px; justify-items: start; }
  .kgrid { width: 100%; display: grid; grid-template-columns: repeat(auto-fill, minmax(44px, 1fr)); gap: 6px; }
  button { height: 38px; display: grid; place-items: center; border-radius: 10px; border: 1px solid var(--divider); background: var(--surface); color: var(--text);
    font: 800 15px var(--font-round); cursor: pointer; padding: 0; }
  button:hover { border-color: var(--outline); }
  button[aria-checked='true'] { background: var(--fill); border-color: transparent; color: var(--on-primary); }
</style>
