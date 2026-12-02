<script lang="ts">
  // The app's metronome (Screens/Practice/MetronomeScreen.swift and its Customize sheet): tempo with -/+, slider and tap,
  // the beat grid (tap a beat: accent, normal, mute), time signature, subdivision and swing, sound and volume, gap training,
  // the speed trainer and presets. Settings: lib/practice/metronome.ts; timing: the engine's (lib/audio/timeline.ts) on a
  // Web Audio lookahead scheduler. With `drone`, the same clock also plays a drone or groove in that key (site only).
  import { onDestroy, onMount } from 'svelte';
  import { BeatClock, atAudioTime, click, playNotes, setClickVolume, stopAll } from '@/lib/audio/engine';
  import type { Tick } from '@/lib/audio/timeline';
  import {
    BPM_RANGE, CLICK_SOUNDS, COMMON_TIMES, MAX_BEATS, MAX_PRESETS, TapTempo, UNITS, autoName, cycleBeat, defaultSettings, normalize,
    positionToTempo, setTime, starterPresets, subdivisionTitle, summary, swings, tempoToPosition, tempoWord, timeTitle, toPattern,
    type MetronomeSettings, type Preset, type Subdivision,
  } from '@/lib/practice/metronome';
  import { GROOVES, grooveNotes, type Key } from '@/lib/practice/backing';
  import { load, save } from '@/lib/practice/local';
  import Seg from './Seg.svelte';
  import Select from '@/components/ui/Select.svelte';
  import { shortcuts } from '@/lib/practice/keys';

  let { bpm = $bindable(120), beatsPerBar = null, compact = false, persist = true, drone = null, grooveId = $bindable<string | null>(null), clickOn = $bindable(true), keys = false }: {
    bpm?: number; beatsPerBar?: number | null; compact?: boolean; persist?: boolean;
    /** Desktop shortcuts: space start/stop, arrows tempo, T tap. */
    keys?: boolean;
    /** A key turns on the drone/groove row; the groove plays on this metronome's beats. */
    drone?: Key | null; grooveId?: string | null; clickOn?: boolean;
  } = $props();

  let settings = $state<MetronomeSettings>(defaultSettings());
  let presets = $state<Preset[]>([]);
  let volume = $state(0.5);
  let running = $state(false);
  let beatNow = $state(-1);
  let shownBpm = $state<number | null>(null);
  let gapNow = $state(false);
  let ready = $state(false);
  const tap = new TapTempo();
  const clamp = (x: number) => Math.min(Math.max(Math.round(x), BPM_RANGE[0]), BPM_RANGE[1]);

  onMount(() => {
    if (persist) {
      const b = load('metronome.bpm', 120);
      bpm = b >= BPM_RANGE[0] && b <= BPM_RANGE[1] ? Math.round(b) : 120;
      settings = normalize(load('metronome.settings', null));
      presets = (load<unknown[] | null>('metronome.presets', null) ?? starterPresets()).map((p) => {
        const r = p as Partial<Preset>;
        return { id: String(r.id ?? Math.random()), name: String(r.name ?? 'Preset'), bpm: clamp(Number(r.bpm) || 120), settings: normalize(r.settings) };
      });
      volume = load('metronome.volume', 0.5);
    } else if (beatsPerBar) {
      settings = setTime(settings, { beats: beatsPerBar, unit: 4 }); // PracticeSongView.applySongTempo
    }
    ready = true;
  });
  $effect(() => {
    if (!ready || !persist) return;
    save('metronome.bpm', bpm); save('metronome.settings', $state.snapshot(settings)); save('metronome.presets', $state.snapshot(presets)); save('metronome.volume', volume);
  });

  // ---------- clock ----------
  let clock: BeatClock | null = null;
  let lights: ReturnType<typeof setTimeout>[] = [];
  const groove = $derived(drone && grooveId ? GROOVES.find((g) => g.id === grooveId) ?? null : null);

  function onTick(t: Tick, when: number) {
    if (clickOn && t.audible) click(t.level, when, settings.sound);
    if (groove && drone && t.tickInBeat === 0) {
      for (const n of grooveNotes(groove, drone, t.inBar, settings.time.beats, t.bpm)) {
        playNotes(n.midis.map((m, i) => ({ time: i * 0.022, midi: m, duration: n.hold, velocity: n.velocity })), when, 0.7);
      }
    }
    if (t.tickInBeat === 0) {
      lights.push(atAudioTime(when, () => { beatNow = t.inBar; shownBpm = t.bpm; gapNow = !t.audible && settings.beats[t.inBar] !== 0; }));
      if (lights.length > 32) lights = lights.slice(-16);
    }
  }

  function start() {
    setClickVolume(volume);
    clock ??= new BeatClock(toPattern(settings), bpm, onTick);
    clock.setPattern(toPattern(settings));
    clock.setBpm(bpm);
    clock.start();
    running = true;
  }
  function stop() {
    clock?.stop();
    lights.forEach(clearTimeout); lights = [];
    if (groove) stopAll();
    running = false; beatNow = -1; shownBpm = null; gapNow = false;
  }
  export function toggle() { if (running) stop(); else start(); }

  $effect(() => { const p = toPattern(settings); clock?.setPattern(p); });
  $effect(() => { const b = bpm; if (clock) { clock.setBpm(b); shownBpm = null; } });
  $effect(() => { if (running) setClickVolume(volume); });
  onDestroy(stop);
  onMount(() => keys ? shortcuts({
    Space: toggle, t: onTap,
    ArrowUp: () => (bpm = clamp(bpm + 1)), ArrowRight: () => (bpm = clamp(bpm + 1)),
    ArrowDown: () => (bpm = clamp(bpm - 1)), ArrowLeft: () => (bpm = clamp(bpm - 1)),
  }) : undefined);

  function onTap() {
    const r = tap.tap(performance.now() / 1000);
    if (r !== null) bpm = Math.round(r);
  }

  // ---------- presets ----------
  function apply(p: Preset) { bpm = p.bpm; settings = normalize($state.snapshot(p.settings)); }
  function savePreset() {
    const p: Preset = { id: String(Date.now()), name: autoName(bpm, settings), bpm, settings: $state.snapshot(settings) as MetronomeSettings };
    presets = [p, ...presets].slice(0, MAX_PRESETS);
  }

  const subOptions = $derived(([1, 2, 3, 4] as Subdivision[]).map((s) => ({ value: s, label: subdivisionTitle(s, settings.time.unit) })));
  const isCustomTime = $derived(!COMMON_TIMES.some((t) => t.beats === settings.time.beats && t.unit === settings.time.unit));
  const caption = $derived(
    running && gapNow ? 'Gap · keep time'
      : running && settings.trainer.isOn && !compact ? `BPM · to ${Math.round(settings.trainer.target)}`
      : `BPM · ${tempoWord(shownBpm ?? bpm)}`,
  );
</script>

<div class="mwrap"><div class="metro" class:compact>
<div class="stage">
  <div class="tempo">
    <button type="button" class="round" aria-label="Slower" onclick={() => (bpm = clamp(bpm - 1))}>−</button>
    <div class="bpm" aria-live="off">
      <b>{Math.round(shownBpm ?? bpm)}</b>
      <span>{caption}</span>
    </div>
    <button type="button" class="round" aria-label="Faster" onclick={() => (bpm = clamp(bpm + 1))}>+</button>
  </div>
  <input class="slider" type="range" min="0" max="1000" aria-label="Tempo" aria-valuetext={`${bpm} BPM`}
    value={Math.round(tempoToPosition(bpm) * 1000)} oninput={(e) => (bpm = positionToTempo(Number(e.currentTarget.value) / 1000))} />

  <div class="actions">
    <button type="button" class="btn" onclick={onTap}>Tap</button>
    <button type="button" class="btn primary go" onclick={toggle}>{running ? 'Stop' : 'Start'}</button>
  </div>

  <div class="grid" role="group" aria-label="Beats">
    {#each settings.beats as b, i (i)}
      <button type="button" class="cell s{b}" class:now={beatNow === i}
        aria-label={`Beat ${i + 1}, ${b === 2 ? 'accent' : b === 1 ? 'normal' : 'muted'}`}
        onclick={() => (settings = cycleBeat(settings, i))}><span>{i + 1}</span></button>
    {/each}
  </div>
  <p class="small muted center">{summary(settings)} · tap a beat to accent or mute it</p>
  {#if keys}<p class="keys-hint"><kbd>Space</kbd> start or stop · <kbd>←</kbd> <kbd>→</kbd> tempo · <kbd>T</kbd> tap</p>{/if}
</div>
<div class="side">


  {#if drone}
    <div class="mrow">
      <h3>Backing</h3>
      <Seg label="Backing" options={[{ value: null, label: 'Off' }, ...GROOVES.map((g) => ({ value: g.id, label: g.title }))]} bind:value={grooveId} />
      <label class="check"><input type="checkbox" bind:checked={clickOn} /> Click</label>
    </div>
  {/if}

  <div class="mrow">
    <h3>Time signature</h3>
    <div class="chips">
      {#each COMMON_TIMES as t (timeTitle(t))}
        <button type="button" class="tchip" aria-pressed={t.beats === settings.time.beats && t.unit === settings.time.unit}
          onclick={() => (settings = setTime(settings, t))}>{timeTitle(t)}</button>
      {/each}
    </div>
    {#if !compact}
      <div class="inline">
        <label>Beats <input type="number" min="1" max={MAX_BEATS} value={settings.time.beats}
          onchange={(e) => (settings = setTime(settings, { beats: Number(e.currentTarget.value) || 4, unit: settings.time.unit }))} /></label>
        <span class="unit">Beat note <Select label="Beat note" size="sm" options={UNITS.map((u) => ({ value: String(u), label: String(u) }))} value={String(settings.time.unit)} onchange={(v) => (settings = setTime(settings, { beats: settings.time.beats, unit: Number(v) }))} /></span>
        {#if isCustomTime}<span class="small muted">{timeTitle(settings.time)}</span>{/if}
      </div>
    {/if}
  </div>

  <div class="mrow">
    <h3>Subdivide</h3>
    <Seg label="Subdivision" options={subOptions} bind:value={settings.subdivision} />
    {#if swings(settings.subdivision)}
      <label class="inline">Swing
        <input type="range" min="0" max="1" step="0.01" bind:value={settings.swing} aria-valuetext={settings.swing < 0.01 ? 'Straight' : `${Math.round(settings.swing * 100)}%`} />
        <span class="small muted">{settings.swing < 0.01 ? 'Straight' : `${Math.round(settings.swing * 100)}%`}</span>
      </label>
    {/if}
  </div>

  {#if !compact}
    <div class="mrow">
      <h3>Sound</h3>
      <Seg label="Click sound" options={CLICK_SOUNDS.map((s) => ({ value: s.id, label: s.title }))} bind:value={settings.sound} />
      <label class="inline">Click volume <input type="range" min="0" max="1" step="0.01" bind:value={volume} /></label>
    </div>

    <div class="mrow">
      <h3>Train</h3>
      <label class="check"><input type="checkbox" bind:checked={settings.gap.isOn} /><span><b>Gap training</b><small>Mute bars, keep time</small></span></label>
      {#if settings.gap.isOn}
        <div class="inline">
          <label>Play bars <input type="number" min="1" max="8" bind:value={settings.gap.playBars} /></label>
          <label>Mute bars <input type="number" min="1" max="8" bind:value={settings.gap.muteBars} /></label>
        </div>
      {/if}
      <label class="check"><input type="checkbox" bind:checked={settings.trainer.isOn} /><span><b>Speed trainer</b><small>Faster every few bars</small></span></label>
      {#if settings.trainer.isOn}
        <div class="inline">
          <label>Add BPM <input type="number" min="1" max="20" bind:value={settings.trainer.step} /></label>
          <label>Every bars <input type="number" min="1" max="16" bind:value={settings.trainer.everyBars} /></label>
          <label>Up to <input type="number" min="20" max="400" step="5" bind:value={settings.trainer.target} /></label>
        </div>
      {/if}
    </div>

    <div class="mrow">
      <h3>Presets</h3>
      <ul class="presets">
        {#each presets as p (p.id)}
          <li>
            <button type="button" class="pname" onclick={() => apply(p)}><b>{p.name}</b><span>{p.bpm} BPM · {summary(p.settings)}</span></button>
            <button type="button" class="del" aria-label={`Delete ${p.name}`} onclick={() => (presets = presets.filter((x) => x.id !== p.id))}>×</button>
          </li>
        {/each}
      </ul>
      <button type="button" class="btn sm" onclick={savePreset} disabled={presets.length >= MAX_PRESETS}>Save current</button>
    </div>
  {/if}

</div>
</div></div>

<style>
  .mwrap { container-type: inline-size; }
  .metro { display: grid; grid-template-columns: minmax(0, 1fr); gap: 20px; align-items: start; }
  .stage { display: grid; gap: 20px; align-content: start; }
  .side { display: grid; gap: 14px; align-content: start; }
  .side > :first-child { border-top: 0; padding-top: 0; }
  .keys-hint { margin: 0; text-align: center; font-size: 12px; color: var(--muted); }
  @media (hover: none) { .keys-hint { display: none; } }
  kbd { font: 700 11px var(--font); padding: 2px 6px; border-radius: 6px; border: 1px solid var(--divider); background: var(--surface2); }
  .tempo { display: flex; align-items: center; justify-content: center; gap: 20px; }
  .round { width: 52px; height: 52px; border-radius: 50%; border: 1px solid var(--divider); background: var(--surface); color: var(--text); font: 700 26px var(--font); cursor: pointer; }
  .bpm { display: grid; justify-items: center; min-width: 0; }
  .bpm b { font: 900 88px/1 var(--font-round); letter-spacing: -.03em; font-variant-numeric: tabular-nums; }
  .compact .bpm b { font-size: 64px; }
  .bpm span { color: var(--muted); font-weight: 700; font-size: 14px; }
  .slider { width: 100%; accent-color: var(--primary); }
  .actions { display: flex; justify-content: center; gap: 10px; }
  .go { min-width: 140px; }
  .grid { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }
  .cell { width: 52px; height: 64px; border-radius: 14px; border: 2px solid var(--divider); background: var(--surface); cursor: pointer; display: grid; place-items: end center; padding-bottom: 6px;
    color: var(--muted); font: 800 13px var(--font-round); position: relative; overflow: hidden; }
  .cell::before { content: ''; position: absolute; left: 6px; right: 6px; bottom: 26px; border-radius: 8px; background: var(--outline); height: 14px; }
  .cell.s2::before { height: 30px; background: var(--text); }
  .cell.s0::before { height: 4px; background: var(--divider); }
  .cell.now { border-color: var(--primary); }
  .cell.now::before { background: var(--primary); }
  .center { text-align: center; margin: -6px 0 0; }
  .mrow { display: grid; gap: 10px; justify-items: start; padding-top: 14px; border-top: 1px solid var(--divider); }
  .mrow h3 { margin: 0; font-size: 15px; }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; }
  .tchip { height: 34px; padding: 0 14px; border-radius: 999px; border: 1px solid var(--divider); background: var(--surface); color: var(--text); font: 700 14px var(--font); cursor: pointer; }
  .tchip[aria-pressed='true'] { background: var(--fill); color: var(--on-primary); border-color: transparent; }
  .inline { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; font-size: 14px; font-weight: 600; }
  .inline label { display: inline-flex; align-items: center; gap: 6px; }
  .inline input[type='number'], .inline select { width: 70px; height: 36px; border-radius: 10px; border: 1px solid var(--divider); background: var(--surface); color: var(--text); padding: 0 8px; font: 600 15px var(--font); }
  .inline input[type='range'], .mrow input[type='range'] { accent-color: var(--primary); }
  .check { display: inline-flex; align-items: center; gap: 10px; font-weight: 700; font-size: 15px; }
  .check input { width: 18px; height: 18px; accent-color: var(--primary); }
  .presets { list-style: none; margin: 0; padding: 0; width: 100%; display: grid; gap: 6px; }
  .presets li { display: flex; align-items: center; gap: 6px; }
  .pname { flex: 1; display: grid; text-align: left; gap: 2px; padding: 10px 14px; border-radius: 12px; border: 1px solid var(--divider); background: var(--surface); color: var(--text); cursor: pointer; font: 15px var(--font); }
  .pname span { color: var(--muted); font-size: 13px; }
  .del { width: 36px; height: 36px; border-radius: 50%; border: 0; background: none; color: var(--muted); font-size: 22px; cursor: pointer; }
  @container (min-width: 760px) {
    .metro { grid-template-columns: minmax(0, 1fr) 340px; gap: 28px; }
    .bpm b { font-size: 148px; }
    .compact .bpm b { font-size: 112px; }
    .cell { width: 64px; height: 80px; }
    .compact .side { padding-left: 28px; border-left: 1px solid var(--divider); }
  }
  .metro:not(.compact) .stage, .metro:not(.compact) .side { padding: 28px 24px; border-radius: var(--radius); background: var(--surface); border: 1px solid var(--divider); box-shadow: var(--shadow); }
  .metro:not(.compact) .stage { padding-top: 40px; padding-bottom: 36px; }
  .check span { display: grid; gap: 1px; }
  .check small { font-weight: 600; font-size: 13px; color: var(--muted); }
  .unit { display: inline-flex; align-items: center; gap: 6px; }
  @media (max-width: 600px) { .metro:not(.compact) .stage, .metro:not(.compact) .side { padding: 24px 16px; } .tempo { gap: 12px; } }
</style>
