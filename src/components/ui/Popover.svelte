<!--
  Popover: the panel Select opens (ported from Critpedia). Not used on its own.
  Shown with the browser's popover API (top layer), so no overflow, dialog or blurred header can clip it.
  Drops below its trigger (above when it fits better near the bottom of the window, right-aligned near the
  right edge) and follows it on scroll; on phones (<=640px) it is a bottom sheet over a scrim with the label
  as its title. Closes on a press outside `root` (or on the scrim), on Escape, and when another popover opens;
  `onclose` gets the reason so the owner can return focus ('escape') or leave it where the press went.

  Props
    open      boolean
    root      HTMLElement        The owner's wrapper (trigger + panel). Presses inside it don't close.
    onclose   (reason: 'escape' | 'outside' | 'other') => void
    label     string             Sheet title on phones.
    id?       string
    width?    number             Dropdown min-width in px (at least the trigger's width). Default 220.
    children  Snippet
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import { claim, place } from './listbox';

  type Reason = 'escape' | 'outside' | 'other';
  let { open, root, onclose, label, id, width = 220, children }: {
    open: boolean; root: HTMLElement | undefined; onclose: (r: Reason) => void; label: string; id?: string; width?: number; children: Snippet;
  } = $props();

  let panel = $state<HTMLElement>();
  let sheet = $state(false);

  $effect(() => {
    if (!open || !panel || !root) return;
    const r = root, p = panel;
    const isSheet = matchMedia('(max-width: 640px)').matches;
    sheet = isSheet;
    try { p.showPopover(); } catch { /* no popover API: it still shows as a fixed panel */ }
    const trig = (r.querySelector('button, summary') ?? r) as HTMLElement;
    const position = () => {
      if (isSheet) return;
      const t = trig.getBoundingClientRect();
      p.style.minWidth = `${Math.max(width, t.width)}px`;
      p.style.maxHeight = '';
      const { up, top, left } = place(t, p.getBoundingClientRect(), innerWidth, innerHeight);
      p.style.top = `${top}px`;
      p.style.left = `${left}px`;
      p.style.maxHeight = `${Math.max(160, up ? t.top - 14 : innerHeight - top - 8)}px`;
    };
    position();
    const release = claim(() => onclose('other'));
    // A popover opening also closes any open <details data-dropdown> (BaseLayout handles those).
    document.querySelectorAll<HTMLDetailsElement>('details[data-dropdown][open]').forEach((d) => { if (!d.contains(r)) d.open = false; });
    // The scrim is the panel's ::backdrop, so a press on it targets the panel itself.
    const onDown = (e: PointerEvent) => { if (!r.contains(e.target as Node) || e.target === p) onclose('outside'); };
    // Capture phase + preventDefault: Escape closes only the popover, not a <dialog> it sits in.
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onclose('escape'); } };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey, true);
    addEventListener('scroll', position, { capture: true, passive: true });
    addEventListener('resize', position);
    const html = document.documentElement;
    const prevOverflow = html.style.overflow;
    if (isSheet) html.style.overflow = 'hidden';
    return () => {
      release();
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey, true);
      removeEventListener('scroll', position, { capture: true });
      removeEventListener('resize', position);
      if (isSheet) html.style.overflow = prevOverflow;
    };
  });
</script>

{#if open}
  <div bind:this={panel} {id} popover="manual" class="pop" class:is-sheet={sheet}>
    {#if sheet}
      <p class="sh"><span>{label}</span><button type="button" class="x" aria-label="Close" onclick={() => onclose('escape')}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button></p>
    {/if}
    {@render children()}
  </div>
{/if}

<style>
  .pop {
    position: fixed; inset: auto; margin: 0; top: 0; left: 0; overflow: auto;
    max-width: min(360px, calc(100vw - 16px)); max-height: calc(100vh - 16px);
    background: var(--card); color: var(--ink); border: 1px solid var(--line); border-radius: var(--r-md); box-shadow: var(--shadow-menu);
    padding: var(--s-1); display: flex; flex-direction: column; text-align: left; font-family: var(--body); font-weight: 400; font-size: 14px; line-height: 1.4;
  }
  .pop:not(:popover-open) { display: flex; }
  .pop::backdrop { background: transparent; }
  .pop.is-sheet {
    inset: auto 0 0 0; width: 100%; max-width: none; max-height: 75vh;
    border-radius: var(--r) var(--r) 0 0; border-width: 1px 0 0; padding: 0 var(--s-2) calc(var(--s-3) + env(safe-area-inset-bottom));
    animation: rise 0.18s ease-out;
  }
  .pop.is-sheet::backdrop { background: var(--scrim); }
  .sh { display: flex; align-items: center; justify-content: space-between; gap: var(--s-3); padding: var(--s-2) var(--s-2) var(--s-2) var(--s-3); border-bottom: 1px solid var(--line); margin-bottom: var(--s-1); font-family: var(--display); font-weight: 700; font-size: 17px; }
  .x { width: 44px; height: 44px; display: grid; place-items: center; border: 0; background: none; border-radius: 50%; color: var(--ink-2); margin-right: calc(-1 * var(--s-2)); }
  .x:hover { background: var(--chip); }
  @keyframes rise { from { transform: translateY(24px); opacity: 0; } }
  @media (prefers-reduced-motion: reduce) { .pop.is-sheet { animation: none; } }
</style>
