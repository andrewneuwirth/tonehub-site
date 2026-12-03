<script lang="ts">
  // "Amp settings": a song's settings per part (Riff / Solo / Clean tabs) on ToneHub's reference amp, or on the
  // visitor's own amp, guitar and pedals once a rig is saved (the app's result card: lib/amp/rig.ts ports
  // ToneMatchModel / ToneAdjustments / ResultExtras). Parts come from the estimates (lib/amp/estimates.ts); a song with
  // only a measured tone gets one "Recording" part. Runs in the browser from the saved rig.
  import { onDestroy, onMount } from 'svelte';
  import { coverage, dialValue, guitarLine, hint, isGainKnob, isOpen, matchedAmp, matchedPedals, pedalSummary, valueText, type KnobSetting, type ToneSettings } from '@/lib/amp/rig';
  import { hasRig, loadRig, saveRig, type Rig } from '@/lib/amp/rigstore';
  import Select from '@/components/ui/Select.svelte';
  import { effectsList, mainPart, partTabs, pickupText, songEffects, type PartSettings } from '@/lib/amp/estimates';
  import type { ToneBlock, ToneMatch } from '@/lib/amp/translator';

  let { parts, estimated, measured = null }: { parts: PartSettings[]; estimated: boolean; measured?: (ToneMatch & { confidence?: string }) | null } = $props();

  type Gear = { guitars: { id: string; brand: string; model: string; short: string; type: string; knobs: string[] }[]; pedals: { id: string; brand: string; short: string; category: string; knobs: { name: string; role: string }[] }[] };
  let rig = $state<Rig | null>(null);
  let amp = $state<{ slug: string; brand: string; model: string; panel: string[]; tone: ToneBlock | null } | null>(null);
  let gear = $state<Gear | null>(null);
  let loading = $state(false);
  let failed = $state(false);

  const tabs = $derived(partTabs(parts));
  let picked = $state<string | null>(null);
  const part = $derived(tabs.find((t) => t.part === picked) ?? tabs[0]);
  const s = $derived<ToneSettings>({ gain: part.gain, bass: part.bass, mid: part.mid, treble: part.treble, presence: part.presence, boost: false, rig: estimated ? songEffects(part) : null });

  async function refresh() {
    rig = loadRig();
    if (!hasRig(rig)) { amp = null; gear = null; return; }
    loading = true; failed = false;
    try {
      const [a, g] = await Promise.all([
        rig.amp ? fetch(`/amps/data/${rig.amp}.json`).then((r) => (r.ok ? r.json() : null)) : null,
        rig.guitar || rig.pedals.length ? fetch('/rig/gear.json').then((r) => r.json()) : null,
      ]);
      amp = a; gear = g;
    } catch { failed = true; }
    loading = false;
  }
  const onChange = () => void refresh();
  // "Show on your amp": pick the amp (and guitar) right here; saving fires rig-change, so this card redraws on it.
  type Pick = { amps: { slug: string; brand: string; model: string }[]; guitars: { id: string; brand: string; model: string }[] };
  let picking = $state(false);
  let pickList = $state<Pick | null>(null);
  async function openPicker() {
    picking = true;
    if (!pickList) { try { pickList = await (await fetch('/rig/gear.json')).json(); } catch { failed = true; } }
  }
  const pickRig = (r: Partial<Rig>) => saveRig({ ...(loadRig() ?? { amp: null, guitar: null, pedals: [] }), ...r });
  const ampChoices = $derived(pickList ? [{ value: '', label: 'Pick your amp' }, ...pickList.amps.map((a) => ({ value: a.slug, label: `${a.brand} ${a.model}` }))] : []);
  const guitarChoices = $derived(pickList ? [{ value: '', label: 'No guitar' }, ...pickList.guitars.map((g) => ({ value: g.id, label: `${g.brand} ${g.model}` }))] : []);
  onMount(() => { void refresh(); addEventListener('rig-change', onChange); addEventListener('storage', onChange); });
  onDestroy(() => { if (typeof window !== 'undefined') { removeEventListener('rig-change', onChange); removeEventListener('storage', onChange); } });

  const n = (name: string, v: number): KnobSetting => ({ name, number: Math.round(v * 2) / 2 });
  /** ToneHub's reference amp: the seven 0-10 dials the settings are written in. */
  const refKnobs = (t: { gain: number; bass: number; mid: number; treble: number; presence: number; cabTone?: number; cabResonance?: number }) => [
    n('Gain', t.gain), n('Bass', t.bass), n('Mid', t.mid), n('Treble', t.treble), n('Presence', t.presence),
    ...(t.cabTone !== undefined ? [n('Cab tone', t.cabTone)] : []), ...(t.cabResonance !== undefined ? [n('Cab res', t.cabResonance)] : []),
  ];
  const guitar = $derived(gear && rig?.guitar ? gear.guitars.find((g) => g.id === rig!.guitar) ?? null : null);
  const pedalItems = $derived(gear && rig ? rig.pedals.map((id) => gear!.pedals.find((p) => p.id === id)).filter((p) => !!p) : []);
  const result = $derived(amp ? matchedAmp(s, amp, pedalItems) : null);
  const line = $derived(guitar ? guitarLine(s, guitar, part.pickup) : null);
  const pickup = $derived(pickupText(part));
  const pedals = $derived(pedalItems.length ? matchedPedals(s, pedalItems) : []);
  const tone = $derived(result ? result.knobs.filter((k) => !result!.suggested.includes(k.name)) : refKnobs(part));
  const fx = $derived(result ? result.knobs.filter((k) => result!.suggested.includes(k.name)) : []);
  const effects = $derived(estimated ? effectsList(part) : []);
  // The measured tone on the same amp, as one line, to compare with the estimate.
  const measuredLine = $derived.by(() => {
    if (!estimated || !measured || part !== mainPart(tabs)) return null; // the preview is the song's main part
    const m: ToneSettings = { gain: measured.gain, bass: measured.bass, mid: measured.mid, treble: measured.treble, presence: measured.presence, boost: false };
    const ks = amp ? matchedAmp(m, amp, []).knobs.filter((k) => !result?.suggested.includes(k.name) && !isOpen(k)) : refKnobs(measured).slice(0, 5);
    return ks.map((k) => `${k.name} ${valueText(k)}`).join(' · ');
  });
  // An amp with no gain knob (a '65 Deluxe) can't get a driven part's gain by itself: say which pedal gives it, unless
  // the saved rig already has a drive pedal (then it shows under Suggested pedals).
  const gainPedal = $derived.by(() => {
    if (!amp || amp.panel.some(isGainKnob) || part.gain < 6 || coverage(pedalItems.map((p) => p.category)).drive) return null;
    return { name: part.gain >= 8 ? 'Distortion or fuzz' : 'Overdrive', knobs: [n('Drive', part.gain - 2), n('Tone', part.treble), n('Level', 6)] };
  });
  const angle = (k: KnobSetting) => -135 + 27 * dialValue(k);
  const rigName = $derived(rig ? [amp ? amp.model : null, guitar?.short, pedalItems.length ? `${pedalItems.length} ${pedalItems.length === 1 ? 'pedal' : 'pedals'}` : null].filter(Boolean).join(' · ') : '');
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
  {#if tabs.length > 1}
    <div class="tabs" role="tablist" aria-label="Song parts">
      {#each tabs as t (t.part)}
        <button type="button" role="tab" aria-selected={t.part === part.part} class:on={t.part === part.part} onclick={() => (picked = t.part)}>
          {t.part}{#if t.start}<small>{t.start}</small>{/if}
        </button>
      {/each}
    </div>
  {/if}

  <div class="ampcard" role={tabs.length > 1 ? 'tabpanel' : undefined}>
    {#if amp && result}
      <img class="art" src={`/amps/art/${amp.slug}.svg`} alt="" width="320" height="220" />
    {/if}
    <div class="body">
      <div class="head">
        <h3>
          {#if amp && result}{amp.brand} {amp.model}{#if result.channel}<span class="ch">{result.channel}</span>{/if}{:else}ToneHub reference amp{/if}
        </h3>
        {#if rig && hasRig(rig)}
          <span class="yours">Your rig: <b>{rigName}</b> <button type="button" class="linkish" onclick={openPicker}>Change</button></span>
        {:else if rig && !picking}
          <button type="button" class="yours linkish" onclick={openPicker}>Show on your amp</button>
        {/if}
      </div>
      {#if picking}
        <div class="picker">
          {#if !pickList}<p class="wait"><span class="hs-dot" aria-hidden="true"></span>Loading the amp list…</p>
          {:else}
            <Select label="Your amp" options={ampChoices} value={rig?.amp ?? ''} searchable block onchange={(v) => pickRig({ amp: String(v) || null })} />
            <Select label="Your guitar" options={guitarChoices} value={rig?.guitar ?? ''} searchable block onchange={(v) => pickRig({ guitar: String(v) || null })} />
            <p class="small muted">Saved on this device, used on every song. <a href="/rig">Add pedals</a> · <button type="button" class="linkish" onclick={() => (picking = false)}>Done</button></p>
          {/if}
        </div>
      {/if}
      {#if loading}<p class="wait"><span class="hs-dot" aria-hidden="true"></span>Loading your {rig?.amp ? 'amp' : 'gear'}…</p>{/if}
      {#if failed}<p class="small muted">Couldn't load your gear. Try again in a minute.</p>{/if}
      <ul class="knobs">{#each tone as k (k.name)}{@render knob(k)}{/each}</ul>
      {#if result?.fitHint}<p class="fit">{result.fitHint}</p>{/if}
      {#if fx.length}
        <p class="sub">Amp effects · Suggested</p>
        <ul class="knobs fx">{#each fx as k (k.name)}{@render knob(k, true)}{/each}</ul>
      {/if}
      {#if line}
        <p class="kv"><span>Guitar</span><b>{line}</b></p>
      {:else if pickup}
        <p class="kv"><span>Pickup</span><b>{pickup}</b></p>
      {/if}
      {#if estimated}
        <p class="kv"><span>Effects</span><b>{effects.length ? effects.join(', ') : 'None, dry'}</b></p>
      {/if}
    </div>
  </div>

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

  {#if gainPedal}
    <div class="pedals">
      <p class="sub">This amp has no gain knob · add a pedal for the drive</p>
      <div class="pscroll">
        <div class="pedal on">
          <p class="pn"><b>{gainPedal.name}</b><span>On</span></p>
          <ul class="knobs small">{#each gainPedal.knobs as k (k.name)}{@render knob(k)}{/each}</ul>
        </div>
      </div>
    </div>
  {/if}

  {#if amp && result}
    <p class="measured"><b>On ToneHub's reference amp</b>{refKnobs(part).map((k) => `${k.name} ${valueText(k)}`).join(' · ')}</p>
  {/if}

  {#if measuredLine}
    <p class="measured"><b>Measured from the recording's preview</b>{measuredLine}</p>
  {/if}
  <p class="src">
    {#if estimated}{part.confidence === 'low' ? 'A rough starting point.' : 'Estimated settings.'}{:else}Measured from the recording's preview{measured?.confidence === 'low' ? ' · mixed parts in the preview' : ''}.{/if}
    <a href="/match">Fine-tune with Match a tone</a>
  </p>
</div>

<style>
  .oyr { display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; min-width: 0; }
  .tabs { display: flex; gap: 22px; border-bottom: 1px solid var(--divider); overflow-x: auto; overflow-y: hidden; scrollbar-width: none; }
  .tabs button { flex: none; display: inline-flex; align-items: baseline; gap: 6px; padding: 8px 0 10px; border: 0; border-bottom: 3px solid transparent; margin-bottom: -1px; background: none; color: var(--muted); font: 800 16px var(--font); cursor: pointer; }
  .tabs button.on { color: var(--text); border-bottom-color: var(--primary); }
  .tabs small { font-size: 12px; font-weight: 700; color: var(--muted); }
  .ampcard { display: grid; grid-template-columns: minmax(0, 1fr); gap: 18px; min-width: 0; padding: 20px; border-radius: var(--radius); border: 1px solid var(--divider); background: var(--surface); box-shadow: var(--shadow); }
  @media (min-width: 760px) { .ampcard:has(.art) { grid-template-columns: 220px minmax(0, 1fr); align-items: start; } }
  .art { width: 100%; max-width: 260px; height: auto; display: block; }
  .body { min-width: 0; }
  .head { display: flex; align-items: baseline; justify-content: space-between; gap: 6px 14px; flex-wrap: wrap; margin: 0 0 14px; }
  .head h3 { margin: 0; font-size: 19px; display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
  .yours { font-size: 14px; color: var(--muted); }
  a.yours, .yours a, button.yours, .yours button { font-weight: 700; }
  .wait { display: flex; align-items: center; gap: 8px; margin: -4px 0 12px; font-size: 13px; color: var(--muted); }
  .ch { font: 700 12px var(--font); padding: 3px 8px; border-radius: 999px; background: var(--surface2); color: var(--muted); }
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
  .sub { margin: 16px 0 10px; font-size: 13px; font-weight: 800; color: var(--muted); }
  .kv { display: grid; grid-template-columns: 76px minmax(0, 1fr); gap: 10px; align-items: baseline; margin: 10px 0 0; }
  .knobs + .kv, .fit + .kv { margin-top: 18px; }
  .kv span { font-size: 13px; font-weight: 800; color: var(--muted); }
  .pscroll { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(220px, 260px); gap: 10px; overflow-x: auto; overflow-y: hidden; padding-bottom: 6px; scrollbar-width: thin; }
  .pedal { padding: 12px 14px; border-radius: 16px; border: 1px solid var(--divider); background: var(--surface); }
  .pedal.on { border-color: var(--primary); box-shadow: 0 0 0 1px var(--primary) inset; }
  .pn { display: flex; justify-content: space-between; align-items: baseline; margin: 0 0 10px; }
  .pn span { font-size: 12px; font-weight: 800; color: var(--muted); }
  .pedal.on .pn span { color: var(--primary); }
  .measured { margin: 0; font-size: 14px; display: grid; gap: 2px; }
  .measured b { font-size: 13px; color: var(--muted); }
  .src { margin: 0; font-size: 13px; color: var(--muted); }
  .linkish { background: none; border: 0; padding: 0; font: inherit; color: var(--accent, inherit); text-decoration: underline; cursor: pointer; }
  .picker { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin: 12px 0 4px; }
  .picker p { grid-column: 1 / -1; margin: 0; }
  @media (max-width: 640px) { .picker { grid-template-columns: 1fr; } }
</style>
