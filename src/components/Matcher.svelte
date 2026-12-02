<script lang="ts">
  // "Match a tone": a clip from the visitor's device -> amp settings. Nothing leaves the browser.
  // The flow is the app's file match (Screens/Match/FileMatch/FileMatchFlow.swift): the match moment
  // (MatchMagicView.swift: the amp card's knobs search while the clip is matched, then sweep and lock one by one,
  // a dot per knob, "Ready"), then the result card (MatchResultView.swift MatchedAmpCard + Shared/ToneReadout.swift)
  // on ToneHub's amp or the visitor's own (MockToneSettings.matchedAmp, AmpTranslator). The site adds what the app
  // shows elsewhere: the clip's waveform with the loudest 10 s the encoder reads (ToneMatcher.listenClip).
  import { onMount } from 'svelte';
  import type { Knobs } from '@/lib/match/match';
  import { ampCard, copyText, toneHubCard, type AmpCard, type CardAmp } from '@/lib/match/card';
  import { DialDriver } from '@/lib/match/dials';
  import type { Option } from '@/components/ui/listbox';
  import Select from '@/components/ui/Select.svelte';
  import KnobDial from '@/components/KnobDial.svelte';

  let { songId = null, songName = null, artist = null, ampOptions = [] }:
    { songId?: string | null; songName?: string | null; artist?: string | null; ampOptions?: Option[] } = $props();

  type Step = 'read' | 'find' | 'listen' | 'set';
  const STEPS: Record<Step, string> = { read: 'Reading your clip', find: 'Finding the loudest part', listen: 'Listening for the guitar', set: 'Setting the amp' };
  const BARS = 160;
  const STORE = 'rig.amp';

  let status = $state<'idle' | 'working' | 'done' | 'error'>('idle');
  let step = $state<Step>('read');
  let error = $state('');
  let fileName = $state('');
  let over = $state(false);
  let knobs = $state<Knobs | null>(null);

  // The clip: peaks for the waveform, how far it is drawn, the scan line, the loudest window.
  let pcm: Float32Array | null = null;
  let peaks = $state<number[]>([]);
  let drawn = $state(0);
  let scan = $state<number | null>(null);
  let win = $state<{ start: number; end: number; seconds: number } | null>(null);
  let duration = $state(0);

  // The amp: '' is ToneHub's amp.
  let ampSlug = $state('');
  let amps = $state<Map<string, CardAmp> | null>(null);
  const NOON: Knobs = { gain: 5, bass: 5, mid: 5, treble: 5, presence: 5, cabTone: 5, cabResonance: 5 };
  const card = $derived.by<AmpCard>(() => {
    const k = knobs ?? NOON;
    const amp = ampSlug ? amps?.get(ampSlug) : null;
    // Which built-in amp follows the matched gain (ToneHubAmp.closest), so it is named only once there is a match.
    return amp ? ampCard(amp, k) : knobs ? toneHubCard(k) : { ...toneHubCard(k), title: 'ToneHub amp', subtitle: null };
  });
  const setIdx = $derived(card.knobs.map((k, i) => (k.open ? -1 : i)).filter((i) => i >= 0));

  // The match moment's dials (DialDriver = KnobDialDriver).
  let driver: DialDriver | null = null;
  let values = $state<number[]>([]);
  let locked = $state(0);
  let raf = 0;
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Listen back.
  let playing = $state(false);
  let playAt = $state(0);
  let copied = $state(false);
  let justDone = $state(false);

  onMount(() => {
    let saved = '';
    try { saved = localStorage.getItem(STORE) ?? ''; } catch { /* storage blocked */ }
    if (saved && ampOptions.some((o) => o.value === saved)) { ampSlug = saved; void loadAmps(); }
    return () => { cancelAnimationFrame(raf); void stop(); };
  });

  async function loadAmps() {
    if (amps) return;
    const { AMPS } = await import('@/lib/amp/gear');
    amps = new Map(AMPS.filter((a) => a.tone).map((a) => [a.slug, a as CardAmp]));
  }

  async function chooseAmp(v: string | string[]) {
    const slug = String(v);
    try { if (slug) localStorage.setItem(STORE, slug); else localStorage.removeItem(STORE); } catch { /* storage blocked */ }
    if (slug) await loadAmps();
    ampSlug = slug;
    if (driver && status === 'working') driver.setTargets(setIdx.map((i) => card.knobs[i].value));
  }

  function pick(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) void run(file);
  }

  // Drag and drop: a file dropped anywhere on the matcher runs it, like choosing it.
  function drop(e: DragEvent) {
    e.preventDefault();
    over = false;
    if (status === 'working') return;
    const file = [...(e.dataTransfer?.files ?? [])].find((f) => /^(audio|video)\//.test(f.type) || /\.(mp3|m4a|wav|aac|flac|ogg|aiff?|mp4|mov)$/i.test(f.name));
    if (file) void run(file);
    else { error = 'Drop an audio file: MP3, M4A or WAV.'; status = 'error'; }
  }

  const wait = (ms: number) => new Promise((r) => setTimeout(r, reduced() ? 0 : ms));
  /** Animates `set(0...1)` over ms (one frame with reduced motion). */
  function sweep(ms: number, set: (u: number) => void) {
    return new Promise<void>((done) => {
      if (reduced()) { set(1); return done(); }
      const t0 = performance.now();
      const frame = (t: number) => {
        const u = Math.min((t - t0) / ms, 1);
        set(u);
        if (u < 1) requestAnimationFrame(frame); else done();
      };
      requestAnimationFrame(frame);
    });
  }

  function startDials() {
    driver = new DialDriver(setIdx.map((i) => card.knobs[i].value));
    values = driver.values.slice();
    locked = 0;
    let last = performance.now();
    const frame = (t: number) => {
      if (!driver) return;
      if (reduced() && driver.ready) driver.finish(); else driver.step(Math.min((t - last) / 1000, 0.05));
      last = t;
      values = driver.values.slice();
      locked = driver.locked.size;
      if (driver.done) { setTimeout(() => { driver = null; status = 'done'; justDone = true; setTimeout(() => (justDone = false), 1400); }, reduced() ? 0 : 250); return; }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
  }

  async function run(file: File) {
    cancelAnimationFrame(raf);
    await stop();
    fileName = file.name;
    status = 'working';
    error = '';
    knobs = null; driver = null; values = []; locked = 0;
    peaks = []; drawn = 0; scan = null; win = null;
    try {
      // 1. Reading your clip: decode, then draw the waveform left to right. The model loads meanwhile.
      step = 'read';
      const m = await import('@/lib/match/match');
      const model = m.getSession();
      model.catch(() => {}); // awaited below
      const [decoded] = await Promise.all([m.decodeFile(file), wait(250)]);
      pcm = decoded;
      duration = pcm.length / m.SAMPLE_RATE;
      peaks = peaksOf(pcm, BARS);
      await sweep(550, (u) => (drawn = u));

      // 2. Finding the loudest part: the scan line crosses the clip, the window the encoder reads lands.
      step = 'find';
      const start = m.loudestStart(pcm);
      const len = Math.min(pcm.length, Math.round(m.CLIP_SECONDS * m.SAMPLE_RATE));
      await sweep(650, (u) => (scan = u));
      scan = null;
      win = { start: start / pcm.length, end: (start + len) / pcm.length, seconds: start / m.SAMPLE_RATE };
      const clip = pcm.subarray(start, start + len);

      // 3. Listening for the guitar: the encoder on that window. The amp card's knobs search until it answers.
      step = 'listen';
      startDials();
      const [k] = await Promise.all([model.then(() => m.knobsForClip(clip)), wait(500)]);
      knobs = k;

      // 4. Setting the amp: the knobs sweep to the matched values and lock, one after another.
      step = 'set';
      if (driver) { driver.setTargets(setIdx.map((i) => card.knobs[i].value)); driver.ready = true; }
    } catch (err) {
      cancelAnimationFrame(raf);
      driver = null;
      const e = err as Error;
      error = e.message?.includes('decode') || e.name === 'EncodingError' ? "That file couldn't be read. Try an MP3, M4A or WAV." : (e.message || 'Something went wrong. Try again.');
      status = 'error';
    }
  }

  function peaksOf(x: Float32Array, n: number) {
    const out: number[] = [];
    const size = Math.max(1, Math.floor(x.length / n));
    let max = 1e-9;
    for (let b = 0; b < n; b++) {
      let p = 0;
      for (let i = b * size, end = Math.min(x.length, (b + 1) * size); i < end; i++) { const a = Math.abs(x[i]); if (a > p) p = a; }
      out.push(p); if (p > max) max = p;
    }
    return out.map((p) => p / max);
  }

  // Hear it: the analysed window through the site's audio engine.
  let src: AudioBufferSourceNode | null = null;
  async function stop() {
    if (!src) return;
    const s = src; src = null; playing = false;
    try { s.stop(); } catch { /* already ended */ }
  }
  async function hear() {
    if (playing) return stop();
    if (!pcm || !win) return;
    const { playPCM, now } = await import('@/lib/audio/engine');
    const a = Math.round(win.start * pcm.length), b = Math.round(win.end * pcm.length);
    const s = playPCM(pcm.subarray(a, b), 48000, 0.9);
    src = s; playing = true;
    const t0 = now(), len = (b - a) / 48000;
    s.addEventListener('ended', () => { if (src === s) { src = null; playing = false; } });
    const frame = () => { if (src !== s) return; playAt = Math.min((now() - t0) / len, 1); requestAnimationFrame(frame); };
    requestAnimationFrame(frame);
  }

  async function copy() {
    try { await navigator.clipboard.writeText(copyText(card)); copied = true; setTimeout(() => (copied = false), 1600); } catch { /* clipboard blocked */ }
  }

  const time = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const title = $derived(songName ?? fileName.replace(/\.[^.]+$/, ''));
  const subtitle = $derived(songName ? artist : null);
  const shown = (i: number) => {
    const j = setIdx.indexOf(i);
    if (status === 'done' || j < 0) return null;
    // Before the knobs start (the clip is still being read) they rest at 0, like the app's match moment.
    return driver ? { value: values[j] ?? 0, locked: driver.locked.has(j) } : { value: 0, locked: false };
  };
  // ToneReadout's columns and MatchedAmpCard.knobDiameter.
  const cols = $derived.by(() => { const n = card.knobs.length; return n <= 7 ? Math.max(n, 3) : n % 4 === 0 || n > 9 ? 4 : 3; });
  const dia = $derived(cols >= 5 ? 52 : cols === 4 ? 60 : 72);
  const playX = $derived(win ? win.start + (win.end - win.start) * playAt : 0);
</script>

<div class="matcher" class:over class:has={status !== 'idle'} role="region" aria-label="Match a tone"
  ondragenter={(e) => { e.preventDefault(); over = true; }}
  ondragover={(e) => { e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'; over = true; }}
  ondragleave={(e) => { if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) over = false; }}
  ondrop={drop}>

  {#if status === 'idle' || status === 'error'}
    <section class="zone panel">
      <span class="ic" aria-hidden="true"><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg></span>
      <p class="zt">{over ? 'Drop to match' : 'Drag a clip here'}</p>
      <p class="muted zs">An MP3, M4A or WAV, ideally a part where the guitar is loud.</p>
      <label class="btn primary drop">
        <input type="file" accept="audio/*,video/*" onchange={pick} />
        Choose a clip
      </label>
      <p class="muted small">The clip stays on this device and is never saved.</p>
      {#if status === 'error'}<p class="err" role="alert">{error}</p>{/if}
    </section>
  {:else}
    <div class="grid">
      <div class="main">
        <header class="song">
          <span class="cover" aria-hidden="true"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg></span>
          <span class="names"><b>{title}</b>{#if subtitle}<span class="muted">{subtitle}</span>{:else}<span class="muted">{time(duration)}</span>{/if}</span>
          <label class="btn sm drop again" class:busy={status === 'working'}>
            <input type="file" accept="audio/*,video/*" onchange={pick} disabled={status === 'working'} />
            Another clip
          </label>
        </header>

        <section class="panel wave" aria-label="Your clip">
          <svg viewBox={`0 0 ${BARS} 40`} preserveAspectRatio="none" aria-hidden="true">
            {#if win}<rect class="winbg" x={win.start * BARS} y="0" width={(win.end - win.start) * BARS} height="40" rx="1" />{/if}
            {#each peaks as p, i}
              {#if i / BARS < drawn}
                <rect class="bar" class:in={win && (i + 0.5) / BARS >= win.start && (i + 0.5) / BARS <= win.end}
                  x={i + 0.2} y={20 - Math.max(p, 0.03) * 18} width="0.6" height={Math.max(p, 0.03) * 36} rx="0.3" />
              {/if}
            {/each}
            {#if scan !== null}<line class="scan" x1={scan * BARS} x2={scan * BARS} y1="0" y2="40" />{/if}
            {#if playing}<line class="scan" x1={playX * BARS} x2={playX * BARS} y1="0" y2="40" />{/if}
          </svg>
          <div class="wl">
            {#if status === 'working'}
              <p class="live" aria-live="polite"><span class="dot"></span>{STEPS[step]}…</p>
            {:else if win}
              <button class="hear" type="button" onclick={hear} aria-label={playing ? 'Stop' : 'Hear the part that was matched'}>
                {#if playing}<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>
                {:else}<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>{/if}
              </button>
              <span><b>Hear it</b> <span class="muted">{time(win.seconds)}–{time(win.seconds + (win.end - win.start) * duration)} · the part that was matched</span></span>
            {/if}
          </div>
        </section>

        <section class="panel card" class:settled={status === 'done'} aria-label="Settings">
          <div class="ch">
            <h2>{card.title}</h2>
            {#if card.subtitle}<p class="muted">{card.subtitle}</p>{/if}
          </div>
          {#if card.channel}<span class="chip">Channel <b>{status === 'done' || locked > 0 ? card.channel : '…'}</b></span>{/if}
          <div class="knobs" style={`--cols:${cols}`}>
            {#each card.knobs as k, i (k.label + i)}
              {@const live = shown(i)}
              <KnobDial label={k.label} size={dia} open={k.open}
                value={live ? live.value : k.value}
                text={live && !live.locked ? (Math.round(live.value * 10) / 10).toFixed(1).replace(/\.0$/, '') : k.text}
                hint={live && !live.locked ? null : k.hint}
                locked={!live || live.locked} />
            {/each}
          </div>
          {#if card.fitHint && status === 'done'}<p class="fit">{card.fitHint}</p>{/if}
          <div class="foot">
            {#if status === 'working'}
              <span class="dots" role="img" aria-label={`Knobs set: ${locked} of ${setIdx.length}`}>{#each setIdx as _, j}<span class:on={j < locked}></span>{/each}</span>
            {:else if justDone}
              <span class="ready" aria-live="polite"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10"/></svg>Ready</span>
            {:else}
              <span>Matched from the clip</span>
            {/if}
          </div>
        </section>
      </div>

      <aside class="side">
        <section class="panel rig">
          <h3>Your amp</h3>
          <Select label="Your amp" options={ampOptions} value={ampSlug} searchable block onchange={chooseAmp} />
          <p class="muted small">{ampSlug ? 'Settings on its own knobs and dial.' : 'Pick yours to get settings on its own knobs.'}</p>
        </section>
        <div class="acts">
          <button class="btn" type="button" onclick={copy} disabled={status !== 'done'}>{copied ? 'Copied' : 'Copy settings'}</button>
          <a class="btn primary" href={songId ? `tonehub://song/apple/${songId}` : 'tonehub://match'}>Open in ToneHub</a>
        </div>
      </aside>
    </div>
  {/if}
</div>

<style>
  .panel { background: var(--surface); border: 1px solid var(--divider); border-radius: var(--radius); box-shadow: var(--shadow); }
  .drop { position: relative; cursor: pointer; }
  .drop input { position: absolute; inset: 0; opacity: 0; cursor: pointer; width: 100%; }

  /* Idle: one big drop zone. */
  .zone { display: grid; justify-items: center; gap: 8px; padding: 56px 24px; text-align: center; border: 2px dashed var(--divider); box-shadow: none; transition: border-color .15s, background .15s; }
  .over .zone { border-color: var(--primary); background: var(--tint); }
  .zone .ic { display: grid; place-items: center; width: 72px; height: 72px; border-radius: 20px; background: var(--tint); color: var(--primary); margin-bottom: 6px; }
  .zt { margin: 0; font: 800 24px var(--font-round); color: var(--text); }
  .zs { margin: 0 0 10px; }
  .zone .small { margin: 6px 0 0; }
  .err { color: var(--red); font-weight: 700; margin: 8px 0 0; }

  /* Working and done: the card in the main column, the amp picker beside it. */
  .grid { display: grid; grid-template-columns: minmax(0, 1fr) 320px; gap: 24px; align-items: start; }
  .main { display: grid; gap: 16px; min-width: 0; }
  .side { display: grid; gap: 12px; position: sticky; top: 88px; }
  .over .main { outline: 2px dashed var(--primary); outline-offset: 6px; border-radius: var(--radius); }

  .song { display: flex; align-items: center; gap: 14px; min-width: 0; }
  .cover { flex: none; display: grid; place-items: center; width: 56px; height: 56px; border-radius: 14px; background: var(--cover-ph-2); color: var(--primary); }
  .names { display: grid; min-width: 0; flex: 1; }
  .names b { font: 800 22px/1.2 var(--font-round); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .names .muted { font-size: 14px; }
  .again { flex: none; }
  .again.busy { opacity: .5; pointer-events: none; }

  .wave { padding: 16px 18px 12px; }
  .wave svg { display: block; width: 100%; height: 72px; }
  .bar { fill: var(--outline); opacity: .55; }
  .bar.in { fill: var(--primary); opacity: 1; }
  .winbg { fill: var(--tint); }
  .scan { stroke: var(--text); stroke-width: 2; vector-effect: non-scaling-stroke; }
  .wl { display: flex; align-items: center; gap: 10px; min-height: 36px; margin-top: 8px; font-size: 14px; }
  .live { display: flex; align-items: center; gap: 10px; margin: 0; font-weight: 700; }
  .dot { width: 10px; height: 10px; border-radius: 50%; background: var(--primary); animation: pulse 1s ease-in-out infinite; }
  @keyframes pulse { 50% { opacity: .3; transform: scale(.7); } }
  .hear { flex: none; display: flex; align-items: center; justify-content: center; padding: 0; width: 36px; height: 36px; border-radius: 50%; border: 0; background: var(--surface2); color: var(--text); cursor: pointer; }
  .hear:hover { background: var(--tint); color: var(--primary); }

  .card { padding: 22px 22px 18px; display: grid; gap: 16px; }
  .ch h2 { margin: 0; font-size: 22px; }
  .ch p { margin: 2px 0 0; font-size: 14px; }
  .chip { justify-self: start; background: var(--surface2); border: 0; color: var(--text2); }
  .knobs { display: flex; flex-wrap: wrap; justify-content: center; row-gap: 18px; max-width: max(560px, calc(var(--cols) * 96px)); width: 100%; justify-self: center; }
  .knobs > :global(*) { flex: 0 0 calc(100% / var(--cols)); }
  /* Phones: a row of seven is too tight; four per row. */
  @media (max-width: 560px) { .knobs > :global(*) { flex-basis: 25%; } }
  .dots { display: flex; justify-content: center; gap: 8px; width: 100%; }
  .dots span { width: 8px; height: 8px; border-radius: 50%; background: var(--surface2); box-shadow: inset 0 0 0 1px var(--divider); transition: background .2s; }
  .dots span.on { background: var(--text); box-shadow: none; }
  .fit { margin: 0; justify-self: start; font-size: 13px; font-weight: 700; color: var(--text2); background: var(--surface2); padding: 4px 10px; border-radius: 999px; }
  .foot { display: flex; align-items: center; min-height: 33px; font-size: 13px; color: var(--text3); border-top: 1px solid var(--divider); padding-top: 12px; }
  .ready { display: flex; width: 100%; justify-content: center; align-items: center; gap: 6px; font: 800 15px var(--font-round); color: var(--text); }

  .rig { padding: 18px; display: grid; gap: 10px; }
  .rig h3 { margin: 0; font-size: 17px; }
  .rig p { margin: 0; }
  .acts { display: grid; gap: 10px; }
  .acts .btn[disabled] { opacity: .5; cursor: default; }

  @media (max-width: 900px) {
    .grid { grid-template-columns: minmax(0, 1fr); }
    .side { position: static; }
    .side .acts { grid-template-columns: 1fr 1fr; }
  }
  @media (max-width: 480px) {
    .zone { padding: 40px 16px; }
    .card { padding: 18px 12px 14px; }
    .names b { font-size: 19px; }
    .wave { padding: 12px 12px 10px; }
    .wave svg { height: 56px; }
  }
  @media (prefers-reduced-motion: reduce) { .dot { animation: none; } }
</style>
