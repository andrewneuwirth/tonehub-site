<script lang="ts">
  // Practice a song, ported from Screens/Practice/PracticeSongView.swift and Practice/Session/PracticeSession.swift:
  // the YouTube player (IFrame API, as YouTubePlayer.swift drives it), a scrubber with the loop drawn on it, ±10 s,
  // "Loop a part" (first tap marks the start, second the end), speed from the player's own rates (0.5, 0.75, 1), and the
  // options Speed Up as I Go and Count-In. Then the metronome at the song's tempo and metre (borrowed, never stored),
  // a drone or groove in the song's key on the same clock, and what to solo with. "Wait for Me" needs a guitar input
  // level and is left out.
  import { onDestroy, onMount } from 'svelte';
  import { atAudioTime, click, now } from '@/lib/audio/engine';
  import { fretNotes, positions, scaleTitle, soloShapes } from '@/lib/theory';
  import { keyName } from '@/lib/practice/chords';
  import Fretboard from '@/components/Fretboard.svelte';
  import Metronome from '@/components/tools/Metronome.svelte';
  import Seg from '@/components/tools/Seg.svelte';
  import { shortcuts } from '@/lib/practice/keys';
  import { STATE, clock, describeError, loadYouTube, practiceRates, type YTPlayer } from './youtube';

  let { videoId, key, bpm, beatsPerBar, title, artist }: {
    videoId: string | null; key: { root: number; minor: boolean } | null; bpm: number | null; beatsPerBar: number | null; title: string; artist: string;
  } = $props();

  // ---------- player ----------
  let host: HTMLDivElement | undefined = $state();
  let player: YTPlayer | null = null;
  let ready = $state(false);
  let state = $state<number>(STATE.unstarted);
  let rates = $state<number[]>([1]);
  let rate = $state(1);
  let error = $state('');
  let currentTime = $state(0);
  let duration = $state(0);
  const isPlaying = $derived(state === STATE.playing || state === STATE.buffering);

  // ---------- session (PracticeSession) ----------
  type Loop = { start: number; end: number };
  let loop = $state<Loop | null>(null);
  let looping = $state(false);
  let pendingStart = $state<number | null>(null);
  let passes = $state(0);
  let speedUp = $state(false);
  let countIn = $state(false);
  let counting = $state<number | null>(null);
  let seekHold: { target: number; until: number } | null = null;
  let tick: ReturnType<typeof setInterval> | null = null;
  let countTimers: ReturnType<typeof setTimeout>[] = [];
  let metroBpm = $state(bpm ? Math.round(bpm) : 120);

  onMount(() => {
    if (!videoId || !host) return;
    loadYouTube().then((YT) => {
      const el = document.createElement('div'); // the API replaces it with its iframe
      host!.appendChild(el);
      player = new YT.Player(el, {
        videoId: videoId!, width: '100%', height: '100%',
        playerVars: { playsinline: 1, rel: 0, origin: location.origin },
        events: {
          onReady: (e) => { ready = true; rates = practiceRates(e.target.getAvailablePlaybackRates()); duration = e.target.getDuration() || 0; },
          onStateChange: (e) => { state = e.data; },
          onPlaybackRateChange: (e) => { rate = e.data; },
          onError: (e) => { error = describeError(e.data); },
        },
      });
    }).catch(() => { error = 'Couldn’t load the YouTube player. Check your connection.'; });
    tick = setInterval(onTick, 100);
    return shortcuts({ Space: () => ready && togglePlay(), ArrowLeft: () => ready && seek(currentTime - 10), ArrowRight: () => ready && seek(currentTime + 10), l: () => ready && markLoopPoint() });
  });
  onDestroy(() => {
    if (tick) clearInterval(tick);
    cancelCountIn();
    try { player?.destroy(); } catch { /* gone */ }
  });

  /** PracticeSession.tick: read the player; at the loop's end go back to its start (count-in, speed up as I go). */
  function onTick() {
    if (!player || !ready) return;
    const reported = player.getCurrentTime() || 0;
    const t = performance.now();
    if (seekHold && t < seekHold.until && Math.abs(reported - seekHold.target) > 1.5) currentTime = seekHold.target;
    else { seekHold = null; currentTime = reported; }
    const d = player.getDuration() || 0;
    if (d > 0) duration = d;
    if (!loop || !looping || !isPlaying || currentTime < loop.end - 0.1) return;
    passes++;
    seekHold = null;
    if (speedUp) { const next = rates.find((r) => r > rate + 0.001); if (next) setRate(next); }
    if (countIn) { player.pauseVideo(); begin(loop.start); }
    else seekRaw(loop.start);
  }

  function seekRaw(t: number) { player?.seekTo(t, true); currentTime = t; }

  function play() {
    counting = null;
    player?.playVideo();
    if (rate !== 1) player?.setPlaybackRate(rate);
  }

  function togglePlay() {
    if (isPlaying || counting !== null) { cancelCountIn(); player?.pauseVideo(); }
    else begin(null);
  }

  /** Seeks (when given), then plays after the count-in if it is on. */
  function begin(from: number | null) {
    cancelCountIn();
    if (from !== null) { seekHold = null; seekRaw(from); }
    if (countIn) { player?.pauseVideo(); runCountIn(); } else play();
  }

  /** runCountIn: one bar of plain clicks at the metronome tempo times the practice speed, then the song. */
  function runCountIn() {
    const beats = beatsPerBar ?? 4;
    const interval = 60 / Math.max(30, metroBpm * rate);
    const t0 = now() + 0.1;
    for (let i = 0; i < beats; i++) {
      click(i === 0 ? 'accent' : 'normal', t0 + i * interval);
      countTimers.push(atAudioTime(t0 + i * interval, () => (counting = i + 1)));
    }
    counting = 0;
    countTimers.push(atAudioTime(t0 + beats * interval, play));
  }

  function cancelCountIn() { countTimers.forEach(clearTimeout); countTimers = []; counting = null; }

  /** PracticeSession.seek: clamped; a target outside the loop stops looping; a later marked start is dropped. */
  function seek(seconds: number) {
    const end = duration > 0 ? Math.max(0, duration - 0.5) : Math.max(0, seconds);
    const t = Math.min(Math.max(0, seconds), end);
    if (loop && looping && (t < loop.start - 0.05 || t >= loop.end - 0.1)) { looping = false; passes = 0; }
    if (pendingStart !== null && t < pendingStart) pendingStart = null;
    seekRaw(t);
    seekHold = { target: t, until: performance.now() + 1500 };
    if (isPlaying && rate !== 1) player?.setPlaybackRate(rate);
  }

  /** markLoopPoint: the first tap marks the start (and plays); the second marks the end and starts looping. */
  function markLoopPoint() {
    if (pendingStart !== null) {
      const a = pendingStart, b = currentTime;
      pendingStart = null;
      if (b <= a + 1) return;
      loop = { start: a, end: b }; looping = true; passes = 0;
      begin(a);
    } else {
      pendingStart = currentTime;
      if (!isPlaying && counting === null) begin(null);
    }
  }
  function toggleLoop() {
    if (!loop) return;
    if (looping) { looping = false; return; }
    looping = true; passes = 0; begin(loop.start);
  }
  function clearLoop() { loop = null; looping = false; pendingStart = null; }

  function setRate(r: number) { rate = r; player?.setPlaybackRate(r); }
  /** Turning Speed Up on at full speed starts from the slowest speed. */
  function setSpeedUp(on: boolean) {
    speedUp = on;
    if (on && rate >= 1 && rates[0] < 1) setRate(rates[0]);
  }

  // ---------- solo ----------
  const solo = $derived(key ? soloShapes(key) : []);
  let soloIndex = $state(0);
  const pick = $derived(solo[soloIndex] ?? null);
</script>

<div class="room">
 <div class="main">
  <section class="video">
    {#if videoId}
      <div class="frame"><div bind:this={host}></div></div>
      {#if error}<p class="err">{error}</p>{/if}
    {:else}
      <div class="empty">
        <h3>No video yet</h3>
        <p>{title} · {artist}</p>
      </div>
    {/if}
  </section>

  {#if videoId}
    <section class="panel transport">
      <div class="scrub">
        <span class="t">{clock(currentTime)}</span>
        <div class="bar">
          {#if loop}<span class="loop" class:off={!looping} style={`left:${(loop.start / (duration || 1)) * 100}%;width:${((loop.end - loop.start) / (duration || 1)) * 100}%`}></span>{/if}
          {#if pendingStart !== null}<span class="mark" style={`left:${(pendingStart / (duration || 1)) * 100}%`}></span>{/if}
          <input type="range" min="0" max={duration || 1} step="0.1" value={currentTime} disabled={!ready} aria-label="Position"
            aria-valuetext={`${clock(currentTime)} of ${clock(duration)}`} oninput={(e) => seek(Number(e.currentTarget.value))} />
        </div>
        <span class="t">{clock(duration)}</span>
      </div>
      <div class="buttons">
        <button type="button" class="round" disabled={!ready} aria-label="Back 10 seconds" onclick={() => seek(currentTime - 10)}>−10</button>
        <button type="button" class="round big" disabled={!ready} aria-label={isPlaying || counting !== null ? 'Pause' : 'Play'} onclick={togglePlay}>
          {#if counting !== null}<b>{counting || '·'}</b>
          {:else if isPlaying}<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 4h4v16H6zM14 4h4v16h-4z" /></svg>
          {:else}<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15l13-7.5z" /></svg>{/if}
        </button>
        <button type="button" class="round" disabled={!ready} aria-label="Forward 10 seconds" onclick={() => seek(currentTime + 10)}>+10</button>
      </div>

      <div class="loops">
        {#if pendingStart !== null}
          <button type="button" class="btn sm primary" onclick={markLoopPoint}>End loop here</button>
          <span class="small muted">From {clock(pendingStart)} · now {clock(currentTime)}</span>
        {:else if loop}
          <button type="button" class="btn sm" class:primary={looping} aria-pressed={looping} onclick={toggleLoop}>Loop {clock(loop.start)}–{clock(loop.end)}</button>
          {#if looping && passes > 0}<span class="small muted">{passes} {passes === 1 ? 'pass' : 'passes'}</span>{/if}
          <button type="button" class="btn sm" onclick={clearLoop}>Clear</button>
        {:else}
          <button type="button" class="btn sm" disabled={!ready} onclick={markLoopPoint}>Loop a part</button>
        {/if}
      </div>

      <p class="keys-hint"><kbd>Space</kbd> play or pause · <kbd>←</kbd> <kbd>→</kbd> 10 s · <kbd>L</kbd> mark loop</p>
      <div class="speed">
        <h3>Speed</h3>
        <Seg label="Speed" options={rates.map((r) => ({ value: r, label: `${r}×` }))} value={rate} onchange={setRate} />
      </div>
      <div class="opts">
        <label class="check"><input type="checkbox" checked={speedUp} onchange={(e) => setSpeedUp(e.currentTarget.checked)} /> Speed up as I go <span class="muted">· a little faster each loop</span></label>
        <label class="check"><input type="checkbox" bind:checked={countIn} /> Count-in <span class="muted">· {Math.round(metroBpm * rate)} BPM{bpm && Math.round(bpm) === metroBpm ? ' · song tempo' : ''}</span></label>
      </div>
    </section>
  {/if}

  </div>
  <section class="panel aside">
    <div class="head">
      <h3>Metronome{key ? ' and backing' : ''}</h3>
      <span class="small muted">{bpm ? `${Math.round(bpm)} BPM` : 'Tempo unknown'}{beatsPerBar ? ` · ${beatsPerBar}/4` : ''}{key ? ` · ${keyName(key)}` : ''}</span>
    </div>
    <Metronome bind:bpm={metroBpm} beatsPerBar={beatsPerBar} compact persist={false} drone={key} />
  </section>

  {#if pick && key}
    <section class="panel">
      <div class="head"><h3>What to solo with</h3><span class="small muted">over {keyName(key)}</span></div>
      <Seg label="Scale" options={solo.map((s, i) => ({ value: i, label: scaleTitle(s.shape, s.root) }))} bind:value={soloIndex} />
      {#key soloIndex}
        <div class="neck"><Fretboard notes={fretNotes(pick.shape, pick.root)} positions={positions(pick.shape, pick.root)} title={scaleTitle(pick.shape, pick.root)} /></div>
      {/key}
    </section>
  {/if}
</div>

<style>
  .room { display: grid; grid-template-columns: minmax(0, 1fr); gap: 20px; align-items: start; }
  .main { display: grid; gap: 16px; min-width: 0; }
  .room > :global(.panel), .main > :global(.panel) { margin: 0; }
  @media (min-width: 1024px) {
    .room { grid-template-columns: minmax(0, 1fr) 360px; gap: 28px; }
    .aside { position: sticky; top: 88px; }
    .room > :last-child:not(.aside) { grid-column: 1 / -1; }
  }
  .frame { position: relative; aspect-ratio: 16 / 9; border-radius: var(--radius); overflow: hidden; background: #000; }
  .frame > div, .frame :global(iframe) { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; }
  .err { color: var(--red); font-weight: 600; margin: 8px 0 0; }
  .empty { display: grid; place-items: center; gap: 6px; aspect-ratio: 16 / 9; max-height: 320px; width: 100%; text-align: center; padding: 24px;
    border: 1.5px dashed var(--divider); border-radius: var(--radius); color: var(--muted); }
  .empty h3 { margin: 0; font-size: 19px; color: var(--text); }
  .empty p { margin: 0; }
  .transport { display: grid; gap: 16px; }
  .scrub { display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: 12px; }
  .t { font: 700 13px var(--font); color: var(--muted); font-variant-numeric: tabular-nums; }
  .bar { position: relative; height: 28px; display: grid; align-items: center; }
  .bar input { width: 100%; margin: 0; accent-color: var(--primary); position: relative; }
  .loop { position: absolute; top: 4px; bottom: 4px; border-radius: 6px; background: var(--tint); border: 1.5px solid var(--primary); }
  .loop.off { border-style: dashed; opacity: .6; }
  .mark { position: absolute; top: 2px; bottom: 2px; width: 3px; margin-left: -1px; border-radius: 2px; background: var(--primary); }
  .buttons { display: flex; justify-content: center; align-items: center; gap: 18px; }
  .round { width: 48px; height: 48px; border-radius: 50%; border: 1px solid var(--divider); background: var(--surface); color: var(--text); font: 800 13px var(--font); cursor: pointer; display: grid; place-items: center; }
  .round.big { width: 64px; height: 64px; background: var(--button-fill); color: var(--on-primary); border-color: transparent; }
  .round.big b { font: 900 24px var(--font-round); }
  .round:disabled { opacity: .45; cursor: default; }
  .loops { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
  .speed { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
  .speed h3, .head h3 { margin: 0; font-size: 15px; }
  .opts { display: grid; gap: 8px; }
  .check { display: inline-flex; align-items: center; gap: 8px; font-weight: 700; font-size: 15px; flex-wrap: wrap; }
  .check input { width: 18px; height: 18px; accent-color: var(--primary); }
  .head { display: flex; align-items: baseline; gap: 12px; flex-wrap: wrap; margin-bottom: 14px; }
  .neck { margin-top: 14px; }
  .keys-hint { margin: -6px 0 0; font-size: 12px; color: var(--muted); }
  @media (hover: none) { .keys-hint { display: none; } }
  kbd { font: 700 11px var(--font); padding: 2px 6px; border-radius: 6px; border: 1px solid var(--divider); background: var(--surface2); }
</style>
