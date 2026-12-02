<script lang="ts">
  // "On your rig": the song's measured settings on the visitor's own amp, guitar and pedals (the app's result card:
  // lib/amp/rig.ts ports ToneMatchModel / ToneAdjustments / ResultExtras). Runs in the browser from the saved rig.
  import { onDestroy, onMount } from 'svelte';
  import { dialValue, guitarLine, hint, isOpen, matchedAmp, matchedPedals, pedalSummary, valueText, type KnobSetting, type ToneSettings } from '@/lib/amp/rig';
  import { hasRig, loadRig, type Rig } from '@/lib/amp/rigstore';
  import type { ToneBlock } from '@/lib/amp/translator';

  let { match }: { match: { gain: number; bass: number; mid: number; treble: number; presence: number; confidence?: string } } = $props();

  type Gear = { guitars: { id: string; brand: string; model: string; short: string; type: string; knobs: string[] }[]; pedals: { id: string; brand: string; short: string; category: string; knobs: { name: string; role: string }[] }[] };
  let rig = $state<Rig | null>(null);
  let amp = $state<{ slug: string; brand: string; model: string; panel: string[]; tone: ToneBlock | null } | null>(null);
  let gear = $state<Gear | null>(null);
  let failed = $state(false);

  const s: ToneSettings = { gain: match.gain, bass: match.bass, mid: match.mid, treble: match.treble, presence: match.presence, boost: false };

  async function refresh() {
    rig = loadRig();
    if (!hasRig(rig)) return;
    try {
      const [a, g] = await Promise.all([
        rig.amp ? fetch(`/amps/data/${rig.amp}.json`).then((r) => (r.ok ? r.json() : null)) : null,
        rig.guitar || rig.pedals.length ? fetch('/rig/gear.json').then((r) => r.json()) : null,
      ]);
      amp = a; gear = g;
    } catch { failed = true; }
  }
  const onChange = () => void refresh();
  onMount(() => { void refresh(); addEventListener('rig-change', onChange); addEventListener('storage', onChange); });
  onDestroy(() => { if (typeof window !== 'undefined') { removeEventListener('rig-change', onChange); removeEventListener('storage', onChange); } });

  const guitar = $derived(gear && rig?.guitar ? gear.guitars.find((g) => g.id === rig!.guitar) ?? null : null);
  const pedalItems = $derived(gear && rig ? rig.pedals.map((id) => gear!.pedals.find((p) => p.id === id)).filter((p) => !!p) : []);
  const result = $derived(amp ? matchedAmp(s, amp, pedalItems) : null);
  const line = $derived(guitar ? guitarLine(s, guitar) : null);
  const pedals = $derived(pedalItems.length ? matchedPedals(s, pedalItems) : []);
  const tone = $derived(result ? result.knobs.filter((k) => !result!.suggested.includes(k.name)) : []);
  const fx = $derived(result ? result.knobs.filter((k) => result!.suggested.includes(k.name)) : []);
  const angle = (k: KnobSetting) => -135 + 27 * dialValue(k);
</script>

{#snippet knob(k: KnobSetting, muted = false)}
  <li class:muted>
    <span class="dial" class:open={isOpen(k)} style={`--a:${angle(k)}deg`} aria-hidden="true"></span>
    <b class:open={isOpen(k)}>{valueText(k)}</b>
    <span class="kn">{k.name}</span>
    {#if hint(k)}<span class="hint">{hint(k)}</span>{/if}
  </li>
{/snippet}

<div class="oyr">
  {#if !rig}
    <p class="small muted">Loading…</p>
  {:else if !hasRig(rig)}
    <div class="cta">
      <div><h3>See this song on your gear</h3><p>Pick your amp, guitar and pedals once. They stay on this device.</p></div>
      <a class="btn primary" href="/rig">Set up your rig</a>
    </div>
  {:else}
    <div class="chip-row">
      <span class="chip">Your rig: <b>{[amp ? amp.model : null, guitar?.short, pedalItems.length ? `${pedalItems.length} ${pedalItems.length === 1 ? 'pedal' : 'pedals'}` : null].filter(Boolean).join(' · ')}</b></span>
      <a class="change" href="/rig">Change</a>
    </div>
    {#if failed}<p class="small muted">Couldn't load your gear. Try again in a minute.</p>{/if}
    {#if amp && result}
      <div class="ampcard">
        <img class="art" src={`/amps/art/${amp.slug}.svg`} alt="" width="320" height="220" />
        <div class="body">
          <h3>{amp.brand} {amp.model}{#if result.channel}<span class="ch">{result.channel}</span>{/if}</h3>
          <ul class="knobs">{#each tone as k (k.name)}{@render knob(k)}{/each}</ul>
          {#if result.fitHint}<p class="fit">{result.fitHint}</p>{/if}
          {#if fx.length}
            <p class="sub">Effects · Suggested</p>
            <ul class="knobs fx">{#each fx as k (k.name)}{@render knob(k, true)}{/each}</ul>
          {/if}
          {#if line}<p class="gl"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M14 4l6 6M17 7l-8 8M9 15c-2-2-6-1-6 2s3 4 5 2 1-3 1-4z"/></svg>{line}</p>{/if}
        </div>
      </div>
    {:else if line}
      <p class="gl solo">{line}</p>
    {/if}
    {#if pedals.length}
      <div class="pedals">
        <p class="sub">Suggested pedals · {pedalSummary(pedals)}</p>
        <div class="pscroll">
          {#each pedals as p (p.id)}
            <div class="pedal" class:on={p.isOn}>
              <p class="pn"><b>{p.name}</b><span>{p.isOn ? 'On' : 'Off'}</span></p>
              <ul class="knobs small">{#each p.settings as k (k.name)}{@render knob(k, !p.isOn)}{/each}</ul>
            </div>
          {/each}
        </div>
      </div>
    {/if}
    <p class="src">Measured from the recording's preview{match.confidence === 'low' ? ' · mixed parts in the preview' : ''}. <a href="/match">Fine-tune with Match a tone</a></p>
  {/if}
</div>

<style>
  .oyr { display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; min-width: 0; }
  .cta { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 14px; padding: 20px 22px; border-radius: var(--radius); background: var(--tint); }
  .cta h3 { margin: 0; font-size: 18px; }
  .cta p { margin: 4px 0 0; color: var(--text2); }
  .chip-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
  .change { font-weight: 700; font-size: 14px; }
  .ampcard { display: grid; grid-template-columns: minmax(0, 1fr); gap: 18px; min-width: 0; padding: 20px; border-radius: var(--radius); border: 1px solid var(--divider); background: var(--surface); box-shadow: var(--shadow); }
  @media (min-width: 760px) { .ampcard { grid-template-columns: 220px minmax(0, 1fr); align-items: start; } }
  .art { width: 100%; max-width: 260px; height: auto; display: block; }
  .body { min-width: 0; }
  .body h3 { margin: 0 0 12px; font-size: 19px; display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
  .ch { font: 700 12px var(--font); text-transform: uppercase; letter-spacing: .05em; padding: 3px 8px; border-radius: 999px; background: var(--surface2); color: var(--muted); }
  .knobs { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(72px, 1fr)); gap: 12px 8px; }
  .knobs li { display: grid; justify-items: center; gap: 2px; text-align: center; min-width: 0; }
  .knobs b { font: 900 20px var(--font-round); }
  .knobs li b.open { font: 700 13px/1.6 var(--font); color: var(--muted); }
  .knobs .kn { font-size: 12px; font-weight: 700; color: var(--muted); max-width: 100%; overflow-wrap: anywhere; }
  .knobs .hint { font-size: 11px; color: var(--muted); }
  .knobs li.muted b { color: var(--muted); }
  .knobs.small { grid-template-columns: repeat(auto-fill, minmax(64px, 1fr)); }
  .knobs.small b { font-size: 16px; }
  .dial { width: 30px; height: 30px; border-radius: 50%; background: var(--text); position: relative; box-shadow: 0 0 0 3px var(--surface2); }
  .dial::after { content: ''; position: absolute; left: 50%; top: 3px; width: 3px; height: 11px; margin-left: -1.5px; border-radius: 2px; background: var(--surface); transform-origin: 50% 12px; transform: rotate(var(--a)); }
  .dial.open { background: var(--surface2); }
  .dial.open::after { display: none; }
  .muted .dial { opacity: .55; }
  .fit { margin: 12px 0 0; font-size: 13px; font-weight: 700; color: var(--muted); }
  .sub { margin: 16px 0 10px; font-size: 13px; font-weight: 800; color: var(--muted); text-transform: uppercase; letter-spacing: .04em; }
  .gl { display: flex; align-items: center; gap: 8px; margin: 16px 0 0; font-weight: 700; }
  .gl.solo { margin: 0; }
  .pscroll { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(220px, 260px); gap: 10px; overflow-x: auto; overflow-y: hidden; padding-bottom: 6px; scrollbar-width: thin; }
  .pedal { padding: 12px 14px; border-radius: 16px; border: 1px solid var(--divider); background: var(--surface); }
  .pedal.on { border-color: var(--primary); box-shadow: 0 0 0 1px var(--primary) inset; }
  .pn { display: flex; justify-content: space-between; align-items: baseline; margin: 0 0 10px; }
  .pn span { font-size: 12px; font-weight: 800; color: var(--muted); text-transform: uppercase; }
  .pedal.on .pn span { color: var(--primary); }
  .src { margin: 0; font-size: 13px; color: var(--muted); }
</style>
