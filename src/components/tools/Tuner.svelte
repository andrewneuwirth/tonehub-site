<script lang="ts">
  // The app's tuner (Screens/Practice/TunerScreen.swift): tuning, capo and strobe controls, needle gauge or strobe, the
  // note, cents or "In tune", a hint, and the strings (tap one to lock it and hear its note). Detection is the app's
  // YIN (lib/practice/pitch.ts) on the mic, about 30 times a second like TunerAnalyzer.swift.
  import { onDestroy, onMount } from 'svelte';
  import { audio, playNote } from '@/lib/audio/engine';
  import { PitchDetector, PitchSmoother } from '@/lib/practice/pitch';
  import {
    CAPO_FRETS, TUNING_GROUPS, capoed, customTuning, detectorMinFrequency, findTuning, hint, inTune, offsetText, reading as makeReading,
    strobeAdvance, strobeSpeed, strobeStaticOffset, stringName, stringPitchClass, wrap, type TunerReading,
  } from '@/lib/practice/tuning';
  import { load, save } from '@/lib/practice/local';
  import Seg from './Seg.svelte';
  import Select from '@/components/ui/Select.svelte';
  import { shortcuts } from '@/lib/practice/keys';

  const CHROMATIC = 'chromatic', CUSTOM = 'custom';
  let tuningId = $state('standard');
  let customText = $state('D2 A2 D3 G3 A3 D4');
  let capo = $state(0);
  let strobe = $state(false);
  let a4 = $state(440);
  let locked = $state<number | null>(null);
  let reading = $state<TunerReading | null>(null);
  let listening = $state(false);
  let error = $state('');
  let ready = $state(false);

  const base = $derived(tuningId === CHROMATIC ? null : tuningId === CUSTOM ? customTuning(customText) : findTuning(tuningId));
  /** PracticeController.tunerTuning: the tuning with the capo applied (null in chromatic mode). */
  const tuning = $derived(base ? capoed(base, capo) : null);
  const tunable = $derived(reading?.isTunable ? reading : null);
  const good = $derived(reading ? inTune(reading) : false);

  onMount(() => {
    tuningId = load('tuner.tuning', 'standard');
    customText = load('tuner.custom', customText);
    capo = load('tuner.capo', 0);
    strobe = load('tuner.strobe', false);
    const r = load('tuner.referenceA4', 440);
    a4 = r >= 430 && r <= 450 ? r : 440;
    ready = true;
  });
  $effect(() => {
    if (!ready) return;
    save('tuner.tuning', tuningId); save('tuner.custom', customText); save('tuner.capo', capo); save('tuner.strobe', strobe); save('tuner.referenceA4', a4);
  });
  $effect(() => { void tuningId; void capo; locked = null; });

  // ---------- mic ----------
  let stream: MediaStream | null = null;
  let source: MediaStreamAudioSourceNode | null = null;
  let analyser: AnalyserNode | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let detector: PitchDetector | null = null;
  const smoother = new PitchSmoother();

  async function start() {
    error = '';
    try {
      const c = audio();
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      source = c.createMediaStreamSource(stream);
      analyser = c.createAnalyser();
      analyser.fftSize = 16384;
      source.connect(analyser);
      const buf = new Float32Array(analyser.fftSize);
      listening = true;
      timer = setInterval(() => {
        if (!analyser) return;
        const minF = detectorMinFrequency(tuning, a4);
        if (!detector || detector.sampleRate !== c.sampleRate || detector.minFrequency !== minF) detector = new PitchDetector(c.sampleRate, minF);
        analyser.getFloatTimeDomainData(buf);
        const f = smoother.push(detector.detect(buf), performance.now() / 1000);
        if (f === null) reading = null;
        else if (f !== undefined) reading = makeReading(f, tuning, a4, locked);
      }, 33);
    } catch (e) {
      stop();
      error = (e as Error).name === 'NotAllowedError' ? 'Mic access was blocked. Allow it in the browser to tune.' : 'No mic found.';
    }
  }

  function stop() {
    if (timer) clearInterval(timer);
    timer = null;
    source?.disconnect();
    stream?.getTracks().forEach((t) => t.stop());
    stream = null; source = null; analyser = null;
    listening = false;
    reading = null;
  }

  /** PracticeController.playReference: the string's target note on the synth, 2.5 s. */
  function playReference(i: number) {
    if (!tuning) return;
    playNote(tuning.notes[i], undefined, 0.9, 2.5, a4);
  }

  // ---------- strobe (StrobeMath) ----------
  let phase = $state(0);
  let raf = 0, last = 0;
  const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function frame(t: number) {
    const dt = last ? (t - last) / 1000 : 0;
    last = t;
    phase = reduce ? wrap(strobeStaticOffset(tunable?.cents ?? null)) : strobeAdvance(phase, strobeSpeed(tunable?.cents ?? null), dt);
    raf = requestAnimationFrame(frame);
  }
  $effect(() => {
    if (strobe && listening) { last = 0; raf = requestAnimationFrame(frame); return () => cancelAnimationFrame(raf); }
  });

  onDestroy(stop);
  onMount(() => shortcuts({ Space: () => (listening ? stop() : start()), s: () => (strobe = !strobe) }));

  const tuningOptions = [
    { value: CHROMATIC, label: 'Chromatic' },
    ...TUNING_GROUPS.flatMap((g) => g.tunings.map((t) => ({ value: t.id, label: t.name }))),
    { value: CUSTOM, label: 'Your own tuning' },
  ];
  const capoOptions = CAPO_FRETS.map((f) => ({ value: String(f), label: f === 0 ? 'No capo' : `Capo ${f}` }));
  const a4Options = Array.from({ length: 21 }, (_, i) => ({ value: String(430 + i), label: `${430 + i} Hz` }));
  /** A 3+3 headstock for six strings: D A E down the left, G B E down the right. Other counts: one row. */
  const sides = $derived(tuning && tuning.notes.length === 6 ? { left: [2, 1, 0], right: [3, 4, 5] } : null);

  // ---------- gauge geometry (TunerGauge: -50...+50 cents over ±80°) ----------
  const R = 120, CX = 150, CY = 140;
  const pt = (deg: number, r: number) => { const a = ((deg - 90) * Math.PI) / 180; return [CX + r * Math.cos(a), CY + r * Math.sin(a)]; };
  const arc = (from: number, to: number) => { const [x1, y1] = pt(from, R), [x2, y2] = pt(to, R); return `M${x1} ${y1} A${R} ${R} 0 0 1 ${x2} ${y2}`; };
  const ticks = Array.from({ length: 11 }, (_, i) => (i - 5) * 10);
  const needle = $derived(tunable ? Math.min(Math.max(tunable.cents, -50), 50) * 1.6 : null);

  const pc = (name: string) => name.replace(/-?\d+$/, '');
  const oct = (name: string) => name.match(/-?\d+$/)?.[0] ?? '';
  const bandColor = $derived(!tunable ? 'var(--outline)' : good ? 'var(--ok)' : 'var(--primary)');
</script>

{#snippet peg(i: number)}
  {#if tuning}
    <button type="button" class="peg" class:active={reading?.stringIndex === i} class:locked={locked === i}
      aria-pressed={locked === i} aria-label={`String ${tuning.notes.length - i}, ${stringName(tuning, i)}`}
      onclick={() => (locked = locked === i ? null : i)}>
      <b>{stringPitchClass(tuning, i)}</b><small>{tuning.notes.length - i}</small>
    </button>
  {/if}
{/snippet}

<div class="tuner">
  <section class="stage">
    <div class="head-grid" class:sided={!!sides}>
      {#if sides}<div class="side left">{#each sides.left as i (i)}{@render peg(i)}{/each}</div>{/if}
      <div class="dial" aria-hidden="true">
        {#if strobe}
          <svg viewBox="0 0 300 150" class="strobe">
            {#each [0, 1] as row (row)}
              {@const y = 14 + row * 62}
              {@const period = 50}
              {@const shift = wrap(phase * (row === 0 ? 1 : 2)) * period}
              <clipPath id="sr{row}"><rect x="0" y={y} width="300" height="52" rx="14" /></clipPath>
              <rect x="0" y={y} width="300" height="52" rx="14" fill="var(--surface2)" />
              <g clip-path="url(#sr{row})" opacity={row === 0 ? 1 : 0.6}>
                {#each Array.from({ length: 8 }, (_, k) => (k - 1) * period + shift) as x (x)}
                  <path d="M{x + 18} {y} h{period / 2} L{x + period / 2} {y + 52} h{-period / 2} Z" fill={bandColor} />
                {/each}
              </g>
            {/each}
            <path d="M150 4 V146" stroke="var(--outline)" stroke-width="2" stroke-linecap="round" />
          </svg>
        {:else}
          <svg viewBox="0 0 300 160">
            <path d={arc(-80, 80)} stroke="var(--surface2)" stroke-width="14" fill="none" stroke-linecap="round" />
            <path d={arc(-4.8, 4.8)} stroke="var(--ok)" stroke-width="14" fill="none" />
            {#each ticks as k (k)}
              {@const long = k === 0 || Math.abs(k) === 50}
              {@const [x1, y1] = pt(k * 1.6, R - (long ? 30 : 26))}
              {@const [x2, y2] = pt(k * 1.6, R - 14)}
              <line {x1} {y1} {x2} {y2} stroke="var(--outline)" stroke-width={k === 0 ? 3 : 2} stroke-linecap="round" />
            {/each}
            {#if needle !== null}
              {@const [nx, ny] = pt(needle, R - 20)}
              <line x1={CX} y1={CY} x2={nx} y2={ny} stroke={good ? 'var(--ok)' : 'var(--primary)'} stroke-width="4" stroke-linecap="round" />
            {/if}
            <circle cx={CX} cy={CY} r="8" fill={needle === null ? 'var(--outline)' : good ? 'var(--ok)' : 'var(--primary)'} />
          </svg>
        {/if}
      </div>
      {#if sides}<div class="side right">{#each sides.right as i (i)}{@render peg(i)}{/each}</div>{/if}
    </div>

    <div class="note" aria-live="polite">
      {#if reading}
        <p class="big">{pc(reading.noteName)}<sub>{oct(reading.noteName)}</sub></p>
        {#if tunable}
          <p class="pill" class:ok={good}>{good ? 'In tune' : `${tunable.cents < 0 ? '↓' : '↑'} ${offsetText(tunable.cents)}`}</p>
          <p class="hint">{hint(tunable.cents)}</p>
        {/if}
      {:else}
        <p class="placeholder">{listening ? 'Play a string' : 'Start the tuner, then play a string'}</p>
      {/if}
    </div>

    {#if tuning && !sides}
      <div class="row-pegs" role="group" aria-label="Strings">{#each tuning.notes as _, i (i)}{@render peg(i)}{/each}</div>
    {/if}
    {#if tuning && locked !== null && locked < tuning.notes.length}
      <div class="lockrow">
        <button type="button" class="btn sm" onclick={() => (locked = null)}>Auto</button>
        <button type="button" class="btn sm" onclick={() => playReference(locked!)}>Play {stringPitchClass(tuning, locked)}</button>
      </div>
    {:else if tuning}
      <p class="small muted center">Tap a string to tune to it only and hear its note.</p>
    {/if}

    <div class="go">
      <button type="button" class="start" class:on={listening} onclick={() => (listening ? stop() : start())}>
        {#if listening}<span class="dot" aria-hidden="true"></span>Stop{:else}<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>Start tuner{/if}
      </button>
      {#if error}<p class="err">{error}</p>{/if}
      <p class="small muted">The mic is used only while the tuner runs. Nothing is recorded or uploaded.</p>
    </div>
  </section>

  <aside class="controls panel">
    <div class="field">
      <span class="lbl">Tuning</span>
      <Select label="Tuning" options={tuningOptions} bind:value={tuningId} block />
    </div>
    {#if tuningId === CUSTOM}
      <label class="field">
        <span class="lbl">Notes, low string to high</span>
        <input bind:value={customText} placeholder="D2 A2 D3 G3 A3 D4" autocomplete="off" spellcheck="false" />
        {#if !base}<em>Like E2 E♭3, with spaces.</em>{/if}
      </label>
    {/if}
    {#if tuning}
      <p class="small muted notes">{tuning.notes.map((_, i) => stringName(tuning!, i)).join(' ')}</p>
    {/if}
    <div class="two">
      {#if tuningId !== CHROMATIC}
        <div class="field">
          <span class="lbl">Capo</span>
          <Select label="Capo" options={capoOptions} value={String(capo)} onchange={(v) => (capo = Number(v))} block />
        </div>
      {/if}
      <div class="field">
        <span class="lbl">Reference A4</span>
        <Select label="Reference A4" options={a4Options} value={String(a4)} onchange={(v) => (a4 = Number(v))} block />
      </div>
    </div>
    <div class="field">
      <span class="lbl">Display</span>
      <Seg label="Display" options={[{ value: false, label: 'Needle' }, { value: true, label: 'Strobe' }]} bind:value={strobe} />
    </div>
    <p class="keys-hint"><kbd>Space</kbd> start or stop · <kbd>S</kbd> needle or strobe</p>
  </aside>
</div>

<style>
  .tuner { --ok: #1f9d55; display: grid; grid-template-columns: minmax(0, 1fr); gap: 20px; align-items: start; }
  :global(html[data-theme='dark']) .tuner { --ok: #4ade80; }
  @media (min-width: 1024px) { .tuner { grid-template-columns: minmax(0, 1fr) 340px; gap: 28px; } }
  .stage { display: grid; gap: 18px; justify-items: center; padding: 28px 20px; border-radius: var(--radius); background: var(--surface); border: 1px solid var(--divider); box-shadow: var(--shadow); }
  .head-grid { width: 100%; display: grid; justify-items: center; }
  .head-grid.sided { grid-template-columns: 1fr minmax(0, 520px) 1fr; align-items: center; gap: 12px; }
  .side { display: grid; gap: 14px; }
  .side.left { justify-self: end; }
  .side.right { justify-self: start; }
  .dial { width: 100%; max-width: 520px; }
  .dial svg { width: 100%; height: auto; display: block; }
  .peg { width: 64px; height: 64px; border-radius: 50%; border: 2px solid var(--divider); background: var(--surface2); color: var(--text2); cursor: pointer;
    display: grid; place-items: center; align-content: center; gap: 0; position: relative; outline-offset: 4px; }
  .peg b { font: 900 22px/1 var(--font-round); }
  .peg small { font: 700 10px var(--font); color: var(--muted); }
  .peg:hover { border-color: var(--outline); }
  .peg.active { background: var(--fill); border-color: transparent; color: var(--on-primary); }
  .peg.active small { color: var(--on-primary); }
  .peg.locked { outline: 3px solid var(--text); }
  .row-pegs { display: flex; flex-wrap: wrap; justify-content: center; gap: 10px; }
  .note { text-align: center; min-height: 160px; display: grid; align-content: start; justify-items: center; gap: 8px; }
  .big { margin: 0; font: 900 clamp(96px, 12vw, 168px)/1 var(--font-round); letter-spacing: -.03em; }
  .big sub { font-size: .25em; color: var(--muted); vertical-align: baseline; margin-left: 4px; }
  .pill { margin: 0; padding: 5px 14px; border-radius: 999px; background: var(--tint); color: var(--primary); font-weight: 800; font-size: 16px; }
  .pill.ok { background: color-mix(in srgb, var(--ok) 18%, transparent); color: var(--ok); }
  .hint { margin: 2px 0 0; font-size: 17px; }
  .placeholder { margin: 36px 0 0; font: 800 24px var(--font-round); color: var(--outline); }
  .lockrow { display: flex; justify-content: center; gap: 8px; }
  .center { text-align: center; margin: 0; }
  .go { display: grid; justify-items: center; gap: 8px; text-align: center; }
  .go p { margin: 0; }
  .start { display: inline-flex; align-items: center; gap: 10px; height: 60px; padding: 0 34px; border-radius: 999px; border: 0; cursor: pointer;
    background: var(--button-fill); color: var(--on-primary); font: 800 18px var(--font-round); box-shadow: var(--shadow); }
  .start:hover { background: var(--button-fill-2); }
  .start.on { background: var(--surface2); color: var(--text); }
  .dot { width: 10px; height: 10px; border-radius: 50%; background: var(--red); animation: pulse 1.2s ease-in-out infinite; }
  @keyframes pulse { 50% { opacity: .35; } }
  @media (prefers-reduced-motion: reduce) { .dot { animation: none; } }
  .err { color: var(--red); font-weight: 600; }
  .controls { display: grid; gap: 16px; }
  @media (min-width: 1024px) { .controls { position: sticky; top: 88px; } }
  .field { display: grid; gap: 6px; }
  .lbl { font-size: 13px; font-weight: 700; color: var(--muted); }
  .field input { height: 44px; border-radius: 12px; border: 1px solid var(--divider); background: var(--surface); color: var(--text); padding: 0 12px; font: 600 15px var(--font); }
  .field em { color: var(--red); font-style: normal; font-weight: 600; font-size: 14px; }
  .notes { margin: -8px 0 0; }
  .two { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  .keys-hint { margin: 0; font-size: 12px; color: var(--muted); }
  @media (hover: none) { .keys-hint { display: none; } }
  kbd { font: 700 11px var(--font); padding: 2px 6px; border-radius: 6px; border: 1px solid var(--divider); background: var(--surface2); }
  @media (max-width: 600px) {
    .stage { padding: 20px 12px; }
    .head-grid.sided { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 8px; }
    .head-grid.sided .dial { grid-column: 1 / -1; grid-row: 1; }
    .side { grid-auto-flow: column; gap: 6px; }
    .side.left, .side.right { justify-self: center; }
    .side.left { direction: rtl; }
    .peg { width: 46px; height: 46px; }
    .peg b { font-size: 18px; }
  }
</style>
