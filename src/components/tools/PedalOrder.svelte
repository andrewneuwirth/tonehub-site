<script lang="ts">
  // Pedal order guide: pick pedals from the app's pedal list (PedalCatalog.swift), drag or step them into order, or sort
  // them by PedalCatalog.chainSlot (the user's order kept within a slot). With an effects loop, modulation, delay, reverb
  // and the gate move into the loop. Saved on this device.
  import { onMount } from 'svelte';
  import { hue, orderNotes, pedalById, searchPedals, sortChain, splitLoop, type Pedal } from '@/lib/practice/pedals';
  import { load, save } from '@/lib/practice/local';

  type Item = Pedal & { key: string };
  let chain = $state<Item[]>([]);
  let loop = $state(false);
  let query = $state('');
  let ready = $state(false);
  let sorted = $state(false);

  onMount(() => {
    const s = load<{ chain: { key: string; id: string }[]; loop: boolean } | null>('pedalOrder.v1', null);
    if (s && Array.isArray(s.chain)) chain = s.chain.flatMap((c) => { const p = pedalById(c.id); return p ? [{ ...p, key: String(c.key) }] : []; });
    loop = !!s?.loop;
    ready = true;
  });
  $effect(() => { if (ready) save('pedalOrder.v1', { chain: chain.map((c) => ({ key: c.key, id: c.id })), loop }); });

  const results = $derived(query.trim() ? searchPedals(query).slice(0, 12) : []);
  const parts = $derived(splitLoop(chain, loop));
  const frontNotes = $derived(orderNotes(parts.front));
  const loopNotes = $derived(orderNotes(parts.loop));

  function add(p: Pedal) { chain = [...chain, { ...p, key: `${p.id}-${Date.now()}` }]; query = ''; sorted = false; }
  function remove(key: string) { chain = chain.filter((c) => c.key !== key); }
  function sortUsual() { chain = sortChain(chain); sorted = true; setTimeout(() => (sorted = false), 1600); }
  /** Moves an item within its section (front or loop) and rebuilds the chain from both sections. */
  function move(section: 'front' | 'loop', from: number, to: number) {
    const list = [...parts[section]];
    if (to < 0 || to >= list.length || from === to) return;
    const [x] = list.splice(from, 1);
    list.splice(to, 0, x);
    chain = section === 'front' ? [...list, ...parts.loop] : [...parts.front, ...list];
  }

  // ---------- drag (pointer events: mouse, pen and touch) ----------
  let drag = $state<{ section: 'front' | 'loop'; key: string } | null>(null);
  function startDrag(e: PointerEvent, section: 'front' | 'loop', key: string) {
    e.preventDefault();
    drag = { section, key };
    const onMove = (ev: PointerEvent) => {
      if (!drag) return;
      const el = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>('[data-row]');
      if (!el || el.dataset.section !== drag.section) return;
      const list = parts[drag.section];
      const from = list.findIndex((c) => c.key === drag!.key), to = Number(el.dataset.index);
      if (from >= 0 && from !== to) move(drag.section, from, to);
    };
    const end = () => { drag = null; removeEventListener('pointermove', onMove); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); };
    addEventListener('pointermove', onMove);
    addEventListener('pointerup', end);
    addEventListener('pointercancel', end);
  }

  // ---------- chain drawing ----------
  const BW = 96, BH = 64, GAP = 30, ICON = 64;
  const label = (p: Pedal) => (p.short.length > 12 ? p.short.slice(0, 11) + '…' : p.short);
  const geo = $derived.by(() => {
    const front = parts.front, lp = parts.loop;
    const guitarX = 10, firstX = guitarX + ICON + GAP;
    const ampX = firstX + front.length * (BW + GAP);
    const loopW = lp.length * (BW + GAP) - GAP;
    const loopX = Math.max(ampX - loopW + 60, firstX + 16);
    const width = Math.max(ampX + 110, loop ? loopX + loopW + 30 : 0) + 10;
    return { firstX, ampX, loopX, width, height: loop ? 230 : 110 };
  });
  const cat = (c: string) => c[0].toUpperCase() + c.slice(1);
</script>

{#snippet rows(section: 'front' | 'loop', list: Item[], notes: { index: number; text: string }[])}
  <ol class="rows">
    {#each list as p, i (p.key)}
      {@const note = notes.find((n) => n.index === i)}
      {#if note}<li class="note" aria-live="polite">{note.text}</li>{/if}
      <li class="row" class:dragging={drag?.key === p.key} data-row data-section={section} data-index={i}>
        <button type="button" class="handle" aria-label={`Drag ${p.short}`} onpointerdown={(e) => startDrag(e, section, p.key)}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg>
        </button>
        <span class="sw h-{hue(p.category)}" aria-hidden="true"></span>
        <span class="name"><b>{p.brand} {p.short}</b><small>{cat(p.category)}</small></span>
        <span class="ctl">
          <button type="button" class="mini" aria-label={`Move ${p.short} earlier`} disabled={i === 0} onclick={() => move(section, i, i - 1)}>↑</button>
          <button type="button" class="mini" aria-label={`Move ${p.short} later`} disabled={i === list.length - 1} onclick={() => move(section, i, i + 1)}>↓</button>
          <button type="button" class="mini" aria-label={`Remove ${p.short}`} onclick={() => remove(p.key)}>×</button>
        </span>
      </li>
    {/each}
  </ol>
{/snippet}

<div class="po">
  <aside class="panel pick">
    <label class="lbl" for="pq">Add a pedal</label>
    <input id="pq" class="q" type="search" bind:value={query} placeholder="Search 209 pedals" autocomplete="off" spellcheck="false" />
    {#if results.length}
      <ul class="results">
        {#each results as p (p.id)}
          <li><button type="button" onclick={() => add(p)}><span class="sw h-{hue(p.category)}" aria-hidden="true"></span><span class="name"><b>{p.brand} {p.short}</b><small>{cat(p.category)}</small></span><span class="plus" aria-hidden="true">+</span></button></li>
        {/each}
      </ul>
    {:else if query.trim()}
      <p class="small muted">No pedals match.</p>
    {/if}
    <div class="acts">
      <button type="button" class="btn primary" disabled={chain.length < 2} onclick={sortUsual}>{sorted ? 'Sorted' : 'Sort into the usual order'}</button>
      <label class="switch"><input type="checkbox" role="switch" bind:checked={loop} /><span>Amp has an effects loop</span></label>
      {#if chain.length}<button type="button" class="btn sm" onclick={() => (chain = [])}>Clear all</button>{/if}
    </div>
    <p class="small muted">Usual order: compressor, pitch, drive, amp sim, EQ, noise gate, modulation, delay, reverb. With an effects loop, modulation, delay and reverb go in the loop, and the noise gate too (4-cable method).</p>
    <p class="small muted">Saved on this device.</p>
  </aside>

  <section class="stage panel">
    <div class="chain-scroll">
      <svg class="chain" viewBox="0 0 {geo.width} {geo.height}" style={`min-width:${Math.round(geo.width * 0.7)}px`} role="img"
        aria-label={`Signal chain: guitar, ${parts.front.map((p) => p.short).join(', ') || 'no pedals'}, amp${loop ? `; effects loop: ${parts.loop.map((p) => p.short).join(', ') || 'empty'}` : ''}`}>
        <defs><marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" class="arrow" /></marker></defs>
        <!-- guitar -->
        <g transform="translate(10 18)">
          <path class="gtr" d="M14 52 C2 50 2 34 12 30 C10 22 18 16 24 22 L44 4 L50 10 L30 30 C36 36 30 44 22 42 C22 50 20 54 14 52 Z" />
          <text x="30" y="80" class="cap">Guitar</text>
        </g>
        {#each parts.front as p, i (p.key)}
          {@const x = geo.firstX + i * (BW + GAP)}
          <line x1={x - GAP + 2} y1="50" x2={x - 2} y2="50" class="cable" marker-end="url(#arr)" />
          <g class="pedal h-{hue(p.category)}">
            <rect x={x} y={50 - BH / 2} width={BW} height={BH} rx="10" />
            <circle cx={x + 18} cy={50 - 12} r="5" class="knob" /><circle cx={x + BW / 2} cy={50 - 12} r="5" class="knob" /><circle cx={x + BW - 18} cy={50 - 12} r="5" class="knob" />
            <text x={x + BW / 2} y={50 + 12} class="pname">{label(p)}</text>
          </g>
        {/each}
        <line x1={geo.ampX - GAP + 2} y1="50" x2={geo.ampX - 2} y2="50" class="cable" marker-end="url(#arr)" />
        <g class="amp">
          <rect x={geo.ampX} y="16" width="100" height="68" rx="8" />
          <rect x={geo.ampX + 8} y="24" width="84" height="14" rx="3" class="grille" />
          <text x={geo.ampX + 50} y="62" class="aname">Amp</text>
        </g>
        {#if loop}
          {@const y = 170}
          <text x={geo.ampX + 14} y="102" class="cap right">Send</text>
          <text x={geo.ampX + 86} y="102" class="cap left">Return</text>
          {#if parts.loop.length}
            <path d="M{geo.ampX + 20} 84 V114 H{geo.loopX - 16} V{y} H{geo.loopX - 2}" class="cable" fill="none" marker-end="url(#arr)" />
            {#each parts.loop as p, i (p.key)}
              {@const x = geo.loopX + i * (BW + GAP)}
              {#if i > 0}<line x1={x - GAP + 2} y1={y} x2={x - 2} y2={y} class="cable" marker-end="url(#arr)" />{/if}
              <g class="pedal h-{hue(p.category)}">
                <rect x={x} y={y - BH / 2} width={BW} height={BH} rx="10" />
                <circle cx={x + 18} cy={y - 12} r="5" class="knob" /><circle cx={x + BW / 2} cy={y - 12} r="5" class="knob" /><circle cx={x + BW - 18} cy={y - 12} r="5" class="knob" />
                <text x={x + BW / 2} y={y + 12} class="pname">{label(p)}</text>
              </g>
            {/each}
            {@const endX = geo.loopX + parts.loop.length * (BW + GAP) - GAP}
            <path d="M{endX + 2} {y} H{endX + 20} V114 H{geo.ampX + 80} V86" class="cable" fill="none" marker-end="url(#arr)" />
          {:else}
            <path d="M{geo.ampX + 20} 84 V{y - 30} H{geo.ampX + 80} V86" class="cable dashed" fill="none" marker-end="url(#arr)" />
            <text x={geo.ampX + 50} y={y - 38} class="cap">Loop empty</text>
          {/if}
        {/if}
      </svg>
    </div>

    {#if !chain.length}
      <div class="empty"><h3>No pedals yet</h3><p>Search for your pedals to add them.</p></div>
    {:else}
      <h3>{loop ? 'Before the amp' : 'Your chain'}</h3>
      {#if parts.front.length}{@render rows('front', parts.front, frontNotes)}{:else}<p class="small muted">Nothing before the amp.</p>{/if}
      {#if loop}
        <h3 class="mt">Effects loop</h3>
        {#if parts.loop.length}{@render rows('loop', parts.loop, loopNotes)}{:else}<p class="small muted">Nothing in the loop.</p>{/if}
      {/if}
    {/if}
  </section>

</div>

<style>
  /* Category colours: the app's GTPalette glyph colours (UIKit/GTHue.swift), light and dark. */
  .po { --ember: #CC3D1A; --amber: #9A6700; --indigo: #5146D9; --purple: #8A3BD1; --sky: #0A7AA6; --slate: var(--text2);
    display: grid; grid-template-columns: minmax(0, 1fr); gap: 20px; align-items: start; }
  :global(html[data-theme='dark']) .po { --ember: #FF8466; --amber: #F5C04A; --indigo: #9C94FF; --purple: #C38DFA; --sky: #4FC3EE; }
  .po > :global(.panel) { margin: 0; }
  @media (min-width: 1024px) { .po { grid-template-columns: minmax(0, 1fr) 340px; gap: 28px; } .pick { grid-column: 2; grid-row: 1; position: sticky; top: 88px; } .stage { grid-column: 1; grid-row: 1; } }
  .h-ember { --h: var(--ember); } .h-amber { --h: var(--amber); } .h-indigo { --h: var(--indigo); } .h-purple { --h: var(--purple); } .h-sky { --h: var(--sky); } .h-slate { --h: var(--slate); }
  .chain-scroll { overflow-x: auto; overflow-y: hidden; scrollbar-width: thin; margin-bottom: 18px; padding: 8px 0; border-radius: var(--radius-sm); background: var(--surface2); }
  .chain { display: block; height: auto; width: 100%; }
  .cable { stroke: var(--outline); stroke-width: 2.5; stroke-linecap: round; }
  .cable.dashed { stroke-dasharray: 5 5; }
  .arrow { fill: var(--outline); }
  .gtr { fill: var(--text); }
  .cap { font: 700 11px var(--font); fill: var(--muted); text-anchor: middle; }
  .cap.left { text-anchor: start; } .cap.right { text-anchor: end; }
  .pedal rect { fill: color-mix(in srgb, var(--h) 16%, var(--surface)); stroke: var(--h); stroke-width: 2; }
  .pedal .knob { fill: var(--h); }
  .pname { font: 800 11px var(--font-round); fill: var(--text); text-anchor: middle; }
  .amp rect { fill: var(--band-dark); }
  .amp .grille { fill: color-mix(in srgb, var(--band-dark-text) 18%, transparent); }
  .aname { font: 800 14px var(--font-round); fill: var(--band-dark-text); text-anchor: middle; }
  h3 { margin: 0 0 10px; font-size: 15px; }
  .rows { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
  .row { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 14px; border: 1px solid var(--divider); background: var(--surface); }
  .row.dragging { border-color: var(--primary); box-shadow: var(--shadow); }
  .handle { width: 32px; height: 40px; display: grid; place-items: center; border: 0; background: none; color: var(--muted); cursor: grab; touch-action: none; }
  .row.dragging .handle { cursor: grabbing; }
  .sw { width: 10px; height: 34px; border-radius: 4px; background: var(--h); flex: none; }
  .name { display: grid; flex: 1; min-width: 0; }
  .name b { font-size: 15px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .name small { font-size: 12px; color: var(--muted); font-weight: 600; }
  .ctl { display: flex; gap: 2px; }
  .mini { width: 32px; height: 32px; border-radius: 50%; border: 0; background: none; color: var(--muted); font-size: 16px; cursor: pointer; }
  .mini:hover:not(:disabled) { background: var(--surface2); color: var(--text); }
  .mini:disabled { opacity: .3; cursor: default; }
  .note { font-size: 13px; font-weight: 700; color: var(--primary); padding: 2px 12px; }
  .pick { display: grid; gap: 12px; }
  .lbl { font-size: 13px; font-weight: 700; color: var(--muted); }
  .q { height: 44px; border-radius: 12px; border: 1px solid var(--divider); background: var(--surface); color: var(--text); padding: 0 14px; font: 15px var(--font); }
  .q:focus { outline: none; border-color: var(--primary); }
  .results { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; max-height: 360px; overflow-y: auto; overflow-x: hidden; }
  .results button { width: 100%; display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 12px; border: 1px solid transparent; background: none; color: var(--text); cursor: pointer; text-align: left; }
  .results button:hover { background: var(--surface2); }
  .plus { font: 800 20px var(--font); color: var(--primary); }
  .acts { display: grid; gap: 10px; justify-items: start; padding-top: 6px; }
  .switch { display: inline-flex; align-items: center; gap: 10px; font-weight: 700; font-size: 15px; cursor: pointer; }
  .switch input { width: 40px; height: 22px; appearance: none; border-radius: 999px; background: var(--surface2); border: 1px solid var(--divider); position: relative; cursor: pointer; transition: background .15s; }
  .switch input::after { content: ''; position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 50%; background: var(--surface); box-shadow: 0 1px 2px rgba(0, 0, 0, .3); transition: transform .15s; }
  .switch input:checked { background: var(--primary); border-color: transparent; }
  .switch input:checked::after { transform: translateX(18px); }
  @media (prefers-reduced-motion: reduce) { .switch input, .switch input::after { transition: none; } }
  .pick p { margin: 0; }
</style>
