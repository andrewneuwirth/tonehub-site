<script lang="ts">
  // Your rig: pick a guitar, an amp and pedals once (the app's Rig screen). Saved on this device (lib/amp/rigstore.ts);
  // song pages then show each song's settings on this gear.
  import { onMount } from 'svelte';
  import Select from '@/components/ui/Select.svelte';
  import { hue } from '@/lib/practice/pedals';
  import { loadRig, pedalOrderList, saveRig, type Rig } from '@/lib/amp/rigstore';

  type Gear = {
    amps: { slug: string; brand: string; model: string; type: string }[];
    guitars: { id: string; brand: string; model: string; short: string; type: string; knobs: string[] }[];
    pedals: { id: string; brand: string; short: string; model: string; category: string }[];
  };
  let gear = $state<Gear | null>(null);
  let rig = $state<Rig>({ amp: null, guitar: null, pedals: [] });
  let addValue = $state('');
  let orderList = $state<string[]>([]);

  onMount(async () => {
    rig = loadRig();
    orderList = pedalOrderList();
    gear = await (await fetch('/rig/gear.json')).json();
  });
  const set = (r: Rig) => { rig = r; saveRig(r); };

  const ampOpts = $derived(gear ? [{ value: '', label: 'No amp' }, ...gear.amps.map((a) => ({ value: a.slug, label: `${a.brand} ${a.model}` }))] : []);
  const guitarOpts = $derived(gear ? [{ value: '', label: 'No guitar' }, ...gear.guitars.map((g) => ({ value: g.id, label: `${g.brand} ${g.model}` }))] : []);
  const pedalOpts = $derived(gear ? [{ value: '', label: 'Add a pedal' }, ...gear.pedals.filter((p) => !rig.pedals.includes(p.id)).map((p) => ({ value: p.id, label: `${p.brand} ${p.model}` }))] : []);
  const amp = $derived(gear?.amps.find((a) => a.slug === rig.amp) ?? null);
  const guitar = $derived(gear?.guitars.find((g) => g.id === rig.guitar) ?? null);
  const pedals = $derived(gear ? rig.pedals.map((id) => gear!.pedals.find((p) => p.id === id)).filter((p) => !!p) : []);
  const sameAsOrder = $derived(orderList.join() === rig.pedals.join());

  function addPedal(v: string | string[]) {
    const id = String(v);
    if (id && !rig.pedals.includes(id)) set({ ...rig, pedals: [...rig.pedals, id] });
    queueMicrotask(() => (addValue = ''));
  }
  function move(i: number, d: number) {
    const p = [...rig.pedals], j = i + d;
    if (j < 0 || j >= p.length) return;
    [p[i], p[j]] = [p[j], p[i]];
    set({ ...rig, pedals: p });
  }
  const cat = (c: string) => c[0].toUpperCase() + c.slice(1);
</script>

<div class="rig">
  <aside class="panel pick">
    {#if !gear}
      <p class="small muted">Loading the gear list…</p>
    {:else}
      <div class="field"><span class="lbl">Amp</span>
        <Select label="Amp" options={ampOpts} value={rig.amp ?? ''} searchable block onchange={(v) => set({ ...rig, amp: String(v) || null })} /></div>
      <div class="field"><span class="lbl">Guitar</span>
        <Select label="Guitar" options={guitarOpts} value={rig.guitar ?? ''} searchable block onchange={(v) => set({ ...rig, guitar: String(v) || null })} /></div>
      <div class="field"><span class="lbl">Pedals, in chain order</span>
        <Select label="Add a pedal" options={pedalOpts} bind:value={addValue} searchable block onchange={addPedal} /></div>
      {#if orderList.length && !sameAsOrder}
        <button type="button" class="btn sm" onclick={() => set({ ...rig, pedals: orderList.filter((id) => gear!.pedals.some((p) => p.id === id)) })}>Use my pedal order list ({orderList.length})</button>
      {/if}
      <p class="small muted">Saved on this device. No account.</p>
    {/if}
  </aside>

  <section class="panel stage">
    {#if !amp && !guitar && !pedals.length}
      <div class="none"><h3>No amp yet</h3><p class="muted">Pick your amp to see it here.</p></div>
    {:else}
    <div class="sum">
      <div class="art">
        {#if amp}<img src={`/amps/art/${amp.slug}.svg`} alt={`${amp.brand} ${amp.model}`} width="320" height="220" />
        {:else}<p class="muted">Pick your amp to see it here.</p>{/if}
      </div>
      <dl class="facts-list">
        <div><dt>Amp</dt><dd>{amp ? `${amp.brand} ${amp.model}` : '–'}{#if amp}<small>{amp.type}</small>{/if}</dd></div>
        <div><dt>Guitar</dt><dd>{guitar ? `${guitar.brand} ${guitar.model}` : '–'}{#if guitar}<small>{guitar.type}</small>{/if}</dd></div>
        <div><dt>Pedals</dt><dd>{pedals.length ? `${pedals.length} ${pedals.length === 1 ? 'pedal' : 'pedals'}` : '–'}</dd></div>
      </dl>
    </div>
    {/if}
    {#if pedals.length}
      <ol class="chain">
        {#each pedals as p, i (p.id)}
          <li>
            <span class="sw h-{hue(p.category)}" aria-hidden="true"></span>
            <span class="name"><b>{p.brand} {p.short}</b><small>{cat(p.category)}</small></span>
            <button type="button" class="mini" aria-label={`Move ${p.short} earlier`} disabled={i === 0} onclick={() => move(i, -1)}>↑</button>
            <button type="button" class="mini" aria-label={`Move ${p.short} later`} disabled={i === pedals.length - 1} onclick={() => move(i, 1)}>↓</button>
            <button type="button" class="mini" aria-label={`Remove ${p.short}`} onclick={() => set({ ...rig, pedals: rig.pedals.filter((x) => x !== p.id) })}>×</button>
          </li>
        {/each}
      </ol>
    {/if}
    {#if amp || guitar}
      <p class="next">Open any song with measured settings to see them on this rig. <a href="/songs">Song lists</a></p>
    {/if}
  </section>
</div>

<style>
  /* Category colours: the app's GTPalette glyph colours (UIKit/GTHue.swift), light and dark. */
  .rig { --ember: #CC3D1A; --amber: #9A6700; --indigo: #5146D9; --purple: #8A3BD1; --sky: #0A7AA6; --slate: var(--text2);
    display: grid; grid-template-columns: minmax(0, 1fr); gap: 20px; align-items: start; }
  :global(html[data-theme='dark']) .rig { --ember: #FF8466; --amber: #F5C04A; --indigo: #9C94FF; --purple: #C38DFA; --sky: #4FC3EE; }
  .rig > :global(.panel) { margin: 0; }
  @media (min-width: 1024px) { .rig { grid-template-columns: minmax(0, 1fr) 360px; gap: 28px; } .pick { grid-column: 2; grid-row: 1; position: sticky; top: 88px; } .stage { grid-column: 1; grid-row: 1; } }
  .h-ember { --h: var(--ember); } .h-amber { --h: var(--amber); } .h-indigo { --h: var(--indigo); } .h-purple { --h: var(--purple); } .h-sky { --h: var(--sky); } .h-slate { --h: var(--slate); }
  .pick { display: grid; gap: 14px; }
  .pick p { margin: 0; }
  .field { display: grid; gap: 6px; }
  .lbl { font-size: 13px; font-weight: 700; color: var(--muted); }
  .sum { display: grid; gap: 20px; align-items: center; }
  @media (min-width: 700px) { .sum { grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr); } }
  .art img { width: 100%; height: auto; display: block; }
  .facts-list { margin: 0; display: grid; gap: 14px; }
  .facts-list dt { font-size: 13px; font-weight: 700; color: var(--muted); }
  .facts-list dd { margin: 2px 0 0; font: 800 19px var(--font-round); }
  .facts-list small { display: block; font: 600 13px var(--font); color: var(--muted); }
  .chain { list-style: none; margin: 20px 0 0; padding: 0; display: grid; gap: 6px; }
  .chain li { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 14px; border: 1px solid var(--divider); background: var(--surface); }
  .sw { width: 10px; height: 32px; border-radius: 4px; background: var(--h); flex: none; }
  .name { display: grid; flex: 1; min-width: 0; }
  .name b { font-size: 15px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .name small { font-size: 12px; color: var(--muted); font-weight: 600; }
  .mini { width: 32px; height: 32px; border-radius: 50%; border: 0; background: none; color: var(--muted); font-size: 16px; cursor: pointer; }
  .mini:hover:not(:disabled) { background: var(--surface2); color: var(--text); }
  .mini:disabled { opacity: .3; cursor: default; }
  .none h3 { margin: 0; } .none p { margin: 6px 0 0; }
  .next { margin: 18px 0 0; font-size: 14px; color: var(--muted); }
</style>
