<!--
  Select: the site's one picker (ported from Critpedia components/ui/Select.svelte; no native menus anywhere). A pill button that opens a listbox (Popover: dropdown, bottom sheet on phones).
  Server-rendered as the very same button the island uses (Leitwave, 2026-11-29: no layout shift at hydration), sized
  to its longest option by an invisible stack of every label, so neither hydration nor a new value changes its box.
  Without JS (and until the island mounts) a transparent native <select name> lies over the button in form mode, so
  the value can still be changed and sent; link mode falls back to a <details> list of links.

  Props
    label         string           Accessible name; also the sheet title on phones.
    options       Option[]         { value, label, count?, disabled?, icon?, href? } (ui/listbox.ts). count shows on
                                   the right; disabled options show but can't be chosen.
    value?        string | string[]  Selected value (array when multiple). Bindable.
    name?         string           Form field name (form mode). The value goes in hidden inputs.
    showLabel?    'hidden' | 'inline' | 'above'   inline: "Platform  PS5" in the pill. Default hidden.
    current?      string           inline only: text after the label. Default: the chosen option's label, or
                                   nothing while the first option (usually "All ...") is chosen.
    placeholder?  string           Shown when nothing is chosen.
    size?         'sm' | 'md'      Default md.
    (options may carry `group`: a heading over each run of options with the same group.)
    searchable?   boolean          Search box above the options. Default: more than 12 options.
    multiple?     boolean          Keep open and toggle options. Form mode only.
    submit?       boolean          Submit the surrounding form when the value changes (filter forms).
    block?        boolean          Full-width field look (forms in dialogs) instead of a pill.
    id?           string           id of the trigger, for an outside <label for>.
    onchange?     (value) => void
  Use with client:idle (or inside another island).
-->
<script lang="ts">
  import { onMount, tick } from 'svelte';
  import Popover from './Popover.svelte';
  import { filter, move, toggle, typeahead, type Option } from './listbox';

  let {
    label, options, value = $bindable(), name, showLabel = 'hidden', current, placeholder = 'Choose', size = 'md',
    searchable, multiple = false, submit = false, block = false, id, onchange,
  }: {
    label: string; options: Option[]; value?: string | string[]; name?: string; showLabel?: 'hidden' | 'inline' | 'above';
    current?: string; placeholder?: string; size?: 'sm' | 'md'; searchable?: boolean; multiple?: boolean; submit?: boolean;
    block?: boolean; id?: string; onchange?: (v: string | string[]) => void;
  } = $props();

  const uid = $props.id();
  const tid = $derived(id ?? `${uid}-t`);
  const lid = `${uid}-l`;
  const links = $derived(options.some((o) => o.href));
  const search = $derived(searchable ?? options.length > 12);
  const values = $derived(Array.isArray(value) ? value : value == null || value === '' && !options.some((o) => o.value === '') ? [] : [value]);
  const chosen = $derived(options.filter((o) => values.includes(o.value)));
  const isFirst = $derived(chosen.length === 1 && chosen[0] === options[0]);
  const text = $derived(multiple ? (chosen.length ? chosen.map((o) => o.label).join(', ') : placeholder) : (chosen[0]?.label ?? placeholder));
  const inlineText = $derived(current ?? (isFirst || !chosen.length ? '' : text));
  // Accent outline only on filters (inline label), where the first option is the default; tool pickers start on any value.
  const set = $derived(showLabel === 'inline' && !!inlineText);

  let mounted = $state(false);
  let open = $state(false);
  let query = $state('');
  let active = $state(-1);
  let root = $state<HTMLElement>();
  let trigger = $state<HTMLButtonElement>();
  let listEl = $state<HTMLElement>();
  let searchEl = $state<HTMLInputElement>();
  const shown = $derived(search ? filter(options, query) : options);
  const optId = (i: number) => `${uid}-o${i}`;

  let overlay = $state<HTMLSelectElement>();
  onMount(() => {
    // Picked in the native overlay before the island woke up: keep that choice.
    if (overlay && !multiple && overlay.value !== (values[0] ?? '') && options.some((o) => o.value === overlay!.value)) value = overlay.value;
    mounted = true;
  });

  let buf = '';
  let bufTimer: ReturnType<typeof setTimeout> | undefined;
  function typeKey(key: string) {
    clearTimeout(bufTimer);
    buf += key;
    bufTimer = setTimeout(() => (buf = ''), 600);
    const i = typeahead(shown, active, buf);
    if (i >= 0) active = i;
  }

  async function show(at?: 'first' | 'last') {
    query = '';
    const sel = options.findIndex((o) => values.includes(o.value));
    active = at === 'first' ? move(options, -1, 'Home') : at === 'last' ? move(options, -1, 'End') : sel >= 0 ? sel : move(options, -1, 'Home');
    open = true;
    await tick();
    // Touch screens: don't focus the search box, or the keyboard covers the sheet.
    (search && !matchMedia('(pointer: coarse)').matches ? searchEl : listEl)?.focus();
    scrollActive();
  }
  function hide(reason: 'escape' | 'outside' | 'other' | 'pick' = 'pick') {
    if (!open) return;
    open = false;
    clearTimeout(bufTimer); buf = '';
    if (reason === 'escape' || reason === 'pick') trigger?.focus();
  }
  function scrollActive() {
    void tick().then(() => document.getElementById(optId(active))?.scrollIntoView({ block: 'nearest' }));
  }

  async function pick(i: number) {
    const o = shown[i];
    if (!o || o.disabled) return;
    if (links) {
      hide();
      if (!values.includes(o.value) && o.href) {
        location.assign(o.href);
      }
      return;
    }
    if (multiple) { value = toggle(values, o.value); active = i; }
    else {
      const changed = !values.includes(o.value);
      value = o.value;
      hide();
      if (!changed) return;
    }
    onchange?.(value!);
    if (submit) { await tick(); trigger?.form?.requestSubmit(); }
  }

  function onTriggerKey(e: KeyboardEvent) {
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
      e.preventDefault();
      void show(e.key === 'ArrowUp' ? 'last' : undefined);
    } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && !search) {
      void show().then(() => typeKey(e.key));
    }
  }

  function onListKey(e: KeyboardEvent) {
    const k = e.key;
    if (['ArrowDown', 'ArrowUp', 'Home', 'End', 'PageUp', 'PageDown'].includes(k)) {
      // Home/End move the caret in the search box; arrows always move through options.
      if (search && (k === 'Home' || k === 'End') && e.target === searchEl) return;
      e.preventDefault();
      active = move(shown, active, k);
      scrollActive();
    } else if (k === 'Enter' || (k === ' ' && e.target !== searchEl)) {
      e.preventDefault();
      void pick(active);
    } else if (k === 'Tab') {
      hide('outside');
    } else if (e.target !== searchEl && k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      typeKey(k);
      scrollActive();
    }
  }

  const fmt = (n: number) => n.toLocaleString('en-US');
</script>

{#snippet face()}
  {#if showLabel === 'inline'}
    <span class="lab">{label}</span>{#if inlineText}<b class="val">{inlineText}</b>{/if}
  {:else}
    {#if chosen[0]?.icon && !multiple}<img class="ic" src={chosen[0].icon} alt="" width="16" height="16" />{/if}
    <span class="sizer"><span class="val" class:ph={!chosen.length}>{text}</span>{#if !multiple}{#each options as o (o.value)}<span class="ghost" aria-hidden="true">{o.label}</span>{/each}<span class="ghost" aria-hidden="true">{placeholder}</span>{/if}</span>
  {/if}
  <svg class="chev" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
{/snippet}

<span class="picker {size}" class:full={block} class:set bind:this={root}>
  {#if showLabel === 'above'}<label class="above" for={tid} id={`${uid}-lab`}>{label}</label>{/if}
  {#if !mounted && links}
    <!-- No-JS fallback for link mode. -->
    <details class="nojs" data-dropdown>
      <summary class="trig" aria-label={`${label}: ${text}`}>{@render face()}</summary>
      <ul class="pop-nojs" aria-label={label}>
        {#each options as o (o.value)}
          <li>{#if o.disabled}<span class="opt" aria-disabled="true">{o.label}{#if o.count != null}<span class="c">{fmt(o.count)}</span>{/if}</span>
            {:else}<a class="opt" href={o.href} aria-current={values.includes(o.value) ? 'true' : undefined}>{o.label}{#if o.count != null}<span class="c">{fmt(o.count)}</span>{/if}</a>{/if}</li>
        {/each}
      </ul>
    </details>
  {:else}
    {#if name && mounted}{#each values as v (v)}<input type="hidden" {name} value={v} />{/each}{/if}
    <span class="tw">
      <button bind:this={trigger} type="button" class="trig" id={tid} aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? `${uid}-p` : undefined}
        aria-label={showLabel === 'above' ? undefined : `${label}: ${text}`} aria-labelledby={showLabel === 'above' ? `${uid}-lab ${tid}` : undefined}
        tabindex={mounted ? undefined : -1} onclick={() => (open ? hide() : show())} onkeydown={onTriggerKey}>{@render face()}</button>
      {#if !mounted}
        <!-- Until the island mounts (or without JS): the native control, invisible, over the same box. -->
        <select bind:this={overlay} class="overlay" {name} {multiple} aria-label={label}>
          {#if !multiple && !options.some((o) => values.includes(o.value))}<option value="" disabled selected>{placeholder}</option>{/if}
          {#each options as o (o.value)}
            <option value={o.value} selected={values.includes(o.value)} disabled={o.disabled}>{o.label}{o.count != null ? ` (${fmt(o.count)})` : ''}</option>
          {/each}
        </select>
      {/if}
    </span>
    <Popover {open} {root} {label} id={`${uid}-p`} onclose={hide}>
      {#if search}
        <span class="sbox">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>
          <input bind:this={searchEl} value={query} oninput={(e) => { query = e.currentTarget.value; active = move(filter(options, query), -1, 'Home'); }} type="text" role="combobox" aria-expanded="true" aria-controls={lid} aria-autocomplete="list"
            aria-activedescendant={active >= 0 && shown[active] ? optId(active) : undefined} aria-label={`Search ${label.toLowerCase()}`} placeholder="Search" onkeydown={onListKey} autocomplete="off" spellcheck="false" />
        </span>
      {/if}
      <ul bind:this={listEl} id={lid} class="list" role="listbox" tabindex="-1" aria-label={label} aria-multiselectable={multiple || undefined}
        aria-activedescendant={active >= 0 && shown[active] ? optId(active) : undefined} onkeydown={onListKey}>
        {#each shown as o, i (o.value)}
          {@const on = values.includes(o.value)}
          {#if o.group && o.group !== shown[i - 1]?.group}<li class="grp" role="presentation">{o.group}</li>{/if}
          <li id={optId(i)} class="opt" class:act={i === active} class:on role="option" aria-selected={on} aria-disabled={o.disabled || undefined}
            onpointermove={() => { if (!o.disabled) active = i; }} onclick={() => pick(i)}>
            <svg class="ck" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>
            {#if o.icon}<img class="ic" src={o.icon} alt="" width="18" height="18" />{/if}
            <span class="ol">{o.label}</span>
            {#if o.count != null}<span class="c">{fmt(o.count)}</span>{/if}
          </li>
        {:else}
          <li class="none" role="presentation">No matches</li>
        {/each}
      </ul>
    </Popover>
  {/if}
</span>

<style>
  .picker { position: relative; display: inline-flex; flex-direction: column; gap: var(--s-1); vertical-align: middle; }
  .picker.full { display: flex; width: 100%; }
  .above { font-size: 13px; font-weight: 600; color: var(--ink-2); }

  /* Trigger: one look for the button, the native fallback and the <summary> fallback. */
  .trig {
    display: inline-flex; align-items: center; gap: 6px; min-width: 0; max-width: 100%;
    border: 1px solid var(--line); background: var(--card); color: var(--ink); border-radius: var(--r-pill);
    padding: 7px 12px 7px 14px; font-size: 14px; font-weight: 500; line-height: 1.3; white-space: nowrap; cursor: pointer; text-align: left;
    transition: border-color 0.15s, box-shadow 0.15s;
  }
  .sm .trig { padding: 5px 10px 5px 12px; font-size: 13px; }
  .full .trig { width: 100%; border-radius: var(--r-sm); border-color: var(--line-input); padding: 8px 12px; }
  .trig:hover { border-color: var(--line-strong); }
  .set .trig { border-color: var(--sky-ink); }
  .trig[aria-expanded='true'] { border-color: var(--sky-ink); box-shadow: 0 0 0 3px var(--focus-ring); }
  .trig:focus-visible { outline: none; border-color: var(--sky-ink); box-shadow: 0 0 0 3px var(--focus-ring); border-radius: var(--r-pill); }
  .full .trig:focus-visible { border-radius: var(--r-sm); }
  .lab { color: var(--muted); }
  .val { overflow: hidden; text-overflow: ellipsis; font-weight: 500; }
  b.val { font-weight: 600; }
  .full .val { flex: 1; }
  .ph { color: var(--muted); }
  .chev { color: var(--muted); flex: none; margin-left: 2px; transition: transform 0.15s; }
  .trig[aria-expanded='true'] .chev { transform: rotate(180deg); }
  .ic { border-radius: 4px; flex: none; object-fit: cover; }
  .tw { position: relative; display: inline-flex; max-width: 100%; }
  .full .tw { display: flex; width: 100%; }
  .overlay { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; font-size: 16px; }
  /* Every label in one grid cell: the widest sets the width; only the chosen one shows. */
  .sizer { display: inline-grid; min-width: 0; }
  .full .sizer { flex: 1; }
  .sizer > * { grid-area: 1 / 1; overflow: hidden; text-overflow: ellipsis; }
  .ghost { visibility: hidden; height: 0; }
  .nojs summary { list-style: none; }
  .nojs summary::-webkit-details-marker { display: none; }

  /* Options */
  .list { list-style: none; margin: 0; padding: 0; max-height: 320px; min-height: 0; flex: 0 1 auto; overflow-y: auto; overscroll-behavior: contain; outline: none; }
  :global(.is-sheet) .list { max-height: none; flex: 1; }
  .opt { display: flex; align-items: center; gap: var(--s-2); padding: 7px 10px 7px 8px; border-radius: var(--r-sm); font-size: 14px; color: var(--ink); cursor: pointer; white-space: nowrap; user-select: none; }
  .opt.act { background: var(--chip); }
  .list:focus-visible .opt.act, .sbox:focus-within + .list .opt.act { box-shadow: inset 0 0 0 2px var(--sky-edge); }
  .opt.on { background: var(--sky-tint); font-weight: 600; }
  .opt.on.act { background: var(--sky-wash); }
  .opt[aria-disabled='true'] { color: var(--faint); cursor: not-allowed; }
  .ck { flex: none; color: var(--sky-ink); visibility: hidden; }
  .on .ck { visibility: visible; }
  .ol { flex: 1; overflow: hidden; text-overflow: ellipsis; }
  .c { margin-left: auto; padding-left: var(--s-3); color: var(--muted); font-variant-numeric: tabular-nums; font-weight: 400; font-size: 13px; }
  .opt[aria-disabled='true'] .c { color: var(--faint); }
  .grp { padding: 10px 10px 4px; font-size: 12px; font-weight: 700; color: var(--muted); text-transform: uppercase; letter-spacing: .04em; }
  .none { padding: 10px; font-size: 14px; color: var(--muted); }
  .sbox { display: flex; align-items: center; gap: var(--s-2); margin: 4px 4px 6px; padding: 0 10px; height: 38px; border: 1px solid var(--line-input); border-radius: var(--r-sm); color: var(--muted); }
  .sbox:focus-within { border-color: var(--sky-ink); box-shadow: 0 0 0 3px var(--focus-ring); }
  .sbox input { flex: 1; min-width: 0; border: 0; background: none; font-size: 14px; color: var(--ink); outline: none; }

  /* No-JS link list: same look as the listbox. */
  .pop-nojs { position: absolute; top: calc(100% + 6px); left: 0; z-index: 40; min-width: 220px; max-height: 320px; overflow-y: auto; margin: 0; padding: var(--s-1); list-style: none; background: var(--card); border: 1px solid var(--line); border-radius: var(--r-md); box-shadow: var(--shadow-menu); }
  .pop-nojs a.opt[aria-current='true'] { background: var(--sky-tint); font-weight: 600; }
  .pop-nojs a.opt:hover { background: var(--chip); }

  /* Phones: big touch targets in the sheet. */
  @media (max-width: 640px) {
    .trig { min-height: 44px; }
    .opt { min-height: 48px; font-size: 16px; padding: 10px 12px 10px 10px; white-space: normal; }
    .c { font-size: 14px; }
    .sbox { height: 46px; margin: 4px 2px 6px; }
    .sbox input { font-size: 16px; }
  }
</style>
