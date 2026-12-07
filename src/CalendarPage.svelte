<script module lang="ts">
  let kept = '';
  let keptShown = '';
  type View = 'month' | 'week';
</script>

<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { focusNote } from './lib/popup';
  import { notes } from './lib/notes.svelte';
  import { previewOf } from './lib/markdown';
  import { ui, under } from './lib/ui.svelte';
  import { dailyId, dayKey, keyOfDaily, monthGrid } from './lib/daily';
  import { monthName, shiftDays, shiftMonths } from './lib/date';
  import { weekBars, type Span } from './lib/database';
  import { followPointer } from './lib/followPointer';
  import { eventsOf, plannedIn, sourceOf, type Planned } from './lib/schedule';
  import { titleOf, type Note } from './lib/notes.svelte';
  import Icon from './Icon.svelte';
  import WeekView from './WeekView.svelte';
  import { save, saved } from './lib/stored';
  import type { Hours } from './lib/database';

  let { onpick, ontemplate }: { onpick: (key: string) => void; ontemplate: () => void } = $props();

  let today = $state(dayKey(new Date()));
  const opening = kept || dayKey(new Date());
  let cursor = $state(opening);
  let shown = $state(keptShown || opening.slice(0, 7));
  $effect(() => { kept = cursor; keptShown = shown; });
  let view = $state<View>(saved<View>('eve.calendar.view', 'month') === 'week' ? 'week' : 'month');
  function setView(v: View) { view = v; save('eve.calendar.view', v); void moveTo(cursor); }
  function focusCursorIfNothingFocused() {
    if (!document.activeElement || document.activeElement === document.body) void moveTo(cursor);
  }
  onMount(focusCursorIfNothingFocused);
  $effect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const check = () => {
      clearTimeout(timer);
      const now = new Date();
      const key = dayKey(now);
      if (key !== today) { if (cursor === today) cursor = key; today = key; }
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      timer = setTimeout(check, midnight.getTime() - now.getTime() + 500);
    };
    check();
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    return () => { clearTimeout(timer); window.removeEventListener('focus', check); document.removeEventListener('visibilitychange', check); };
  });
  const parse = (k: string) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
  const cells = $derived(monthGrid(+shown.slice(0, 4), +shown.slice(5, 7) - 1));
  const title = $derived(monthName(view === 'week' ? cursor : `${shown}-01`));
  const week = $derived(Array.from({ length: 7 }, (_, i) => shiftDays(cursor, i - parse(cursor).getDay())));
  const weeks = $derived(Array.from({ length: 6 }, (_, w) => cells.slice(w * 7, w * 7 + 7)));
  const sources = $derived([...(notes.schedule ? [notes.schedule] : []), ...notes.pages].flatMap((p) => sourceOf(p) ?? []));
  const shownSources = $derived(sources.filter((s) => !notes.calendar.hidden.includes(s.id)));
  const planned = $derived(plannedIn(shownSources, notes.all));
  const barsOf = (week: readonly { key: string }[]) => weekBars(planned, (p: Planned<Note>) => p.span, week.map((c) => c.key));
  const weekdays = Array.from({ length: 7 }, (_, i) => new Date(2026, 8, 27 + i).toLocaleDateString(undefined, { weekday: 'short' }));

  const lines = $derived.by(() => {
    const m = new Map<string, string>();
    for (const n of notes.daily) m.set(keyOfDaily(n.id), previewOf(n.body, 120).replace(/\u00a0/g, ' ').trim());
    return m;
  });

  let grid = $state<HTMLDivElement>();
  async function moveTo(key: string, focus = true, turn = view === 'week' || !cells.some((c) => c.key === key)) {
    cursor = key;
    if (turn) shown = key.slice(0, 7);
    await tick();
    if (focus) grid?.querySelector<HTMLElement>('[data-day].cursor')?.focus();
  }
  const shift = (days: number) => shiftDays(cursor, days);
  const shiftMonth = (by: number) => (view === 'week' ? shift(by * 7) : shiftMonths(cursor.startsWith(shown) ? cursor : `${shown}-01`, by));
  async function remove(key: string) {
    const n = notes.daily.find((x) => x.id === dailyId(key));
    if (!n) return;
    const when = parse(key).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
    if (await ui.ask(`Delete the note for ${when}?`)) notes.remove(n.id);
    void moveTo(cursor);
  }
  function dayMenu(e: MouseEvent, key: string) {
    e.preventDefault();
    ui.openMenu(e, [
      { label: 'New event…', run: () => void newEvent({ start: key, end: key }) },
      ...(lines.has(key) ? [{ label: 'Delete', danger: true, run: () => void remove(key) }] : []),
    ]);
  }

  const scheduleName = (id: string) => titleOf(notes.all.find((n) => n.id === id)!);
  async function newEvent(span: Span, time?: Hours) {
    const days: string[] = [];
    for (let d = span.start; d <= span.end; d = shiftDays(d, 1)) days.push(d);
    const into = shownSources[0]?.id ?? sources[0]?.id ?? '';
    const e = await ui.newEvent(days, into, sources.map((s) => ({ id: s.id, label: scheduleName(s.id) })), time);
    if (e) {
      const id = e.into || notes.makeSchedule().id;
      const date = sources.find((s) => s.id === id)?.date ?? 'Due';
      for (const ev of eventsOf(e)) notes.addRow(id, e.name, { [date]: ev.value }, ev.reminder ?? '');
      if (notes.calendar.hidden.includes(id)) notes.setCalendar({ hidden: notes.calendar.hidden.filter((h) => h !== id) });
    }
    void moveTo(cursor);
  }
  function showMenu(anchor: HTMLElement) {
    const hidden = notes.calendar.hidden;
    ui.openMenu(under(anchor), sources.map((s) => ({
      label: scheduleName(s.id), checked: !hidden.includes(s.id),
      run: () => notes.setCalendar({ hidden: hidden.includes(s.id) ? hidden.filter((h) => h !== s.id) : [...hidden, s.id] }),
    })));
  }
  const openEvent = (n: Note) => void ui.openPage(n.body, (md) => notes.update(n.id, md), undefined, () => n.id).then(() => notes.flush(n.id));

  let making = $state<{ from: string; to: string } | null>(null);
  let dragged = false;
  const inMaking = (key: string) => !!making && making.from !== making.to && (making.from <= key ? key <= making.to : making.to <= key && key <= making.from);
  const dayAt = (x: number, y: number) =>
    document.elementsFromPoint(x, y).map((el) => el.closest<HTMLElement>('.calendar .day[data-day]')).find((el) => el && grid?.contains(el))?.dataset.day ?? null;
  function pressDay(e: PointerEvent, from: string) {
    if (e.button !== 0 || e.pointerType === 'touch') return;
    making = { from, to: from };
    followPointer({
      press: e,
      move: (m) => { const at = dayAt(m.clientX, m.clientY); if (at && making) making = { from, to: at }; },
      up: () => {
        const m = making;
        making = null;
        if (!m || m.to === m.from) return;
        dragged = true;
        setTimeout(() => (dragged = false));
        void newEvent(m.from < m.to ? { start: m.from, end: m.to } : { start: m.to, end: m.from });
      },
      cancel: () => { making = null; },
    });
  }
  const lanesOf = (bars: { lane: number }[]) => bars.reduce((most, b) => Math.max(most, b.lane + 1), 0);
  function onKey(e: KeyboardEvent) {
    if ((e.key === 'Backspace' || e.key === 'Delete') && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      e.stopPropagation();
      void remove(cursor);
      return;
    }
    const mod = e.metaKey || e.ctrlKey;
    const to =
      e.key === 'ArrowLeft' ? (mod ? shiftMonth(-1) : shift(-1)) :
      e.key === 'ArrowRight' ? (mod ? shiftMonth(1) : shift(1)) :
      e.key === 'ArrowUp' && !mod ? shift(-7) :
      e.key === 'ArrowDown' && !mod ? shift(7) : null;
    if (!to) return;
    e.preventDefault();
    e.stopPropagation();
    void moveTo(to, true, mod || undefined);
  }

  let renaming = $state(notes.calendar.name);
  $effect(() => { renaming = notes.calendar.name; });
  function rename() {
    if (renaming.trim() !== notes.calendar.name) notes.setCalendar({ name: renaming });
    renaming = notes.calendar.name;
  }
  async function changeIcon(anchor: HTMLElement) {
    const v = await ui.pickEmoji(anchor, notes.calendar.icon);
    if (v !== null) notes.setCalendar({ icon: v || '🗓️' });
    await tick();
    focusNote();
  }
</script>

<div class="calendar">
  <div class="head">
    <button class="big-icon" aria-label="Change icon" title="Change icon" onclick={(e) => changeIcon(e.currentTarget)}><Icon icon={notes.calendar.icon} size={44} /></button>
    <input class="name" bind:value={renaming} onblur={rename} spellcheck="false" aria-label="Name"
      onkeydown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); if (e.key === 'Escape') renaming = notes.calendar.name; else rename(); void moveTo(cursor); } }} />
  </div>
  <!-- the month's buttons keep the grid's arrows: after a click on ‹ or › the keyboard is on the day chosen (WebKit gives a
       clicked button no focus: it went to nothing, and → or ⌘→, its tip, did nothing) -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="bar" onkeydown={(e) => { if (e.key.startsWith('Arrow')) onKey(e); }}>
    <span class="month">{title}</span>
    <span class="gap"></span>
    <span class="break"></span>
    <div class="views" role="group" aria-label="View">
      <button aria-pressed={view === 'month'} onclick={() => setView('month')}>Month</button>
      <button aria-pressed={view === 'week'} onclick={() => setView('week')}>Week</button>
    </div>
    <button class="tool add-event" onclick={() => void newEvent({ start: cursor, end: cursor })}>
      <svg viewBox="0 0 16 16"><path d="M8 3v10M3 8h10"/></svg>
      Event
    </button>
    {#if sources.length}
      <button class="tool shown" aria-label="Schedules shown" data-tip="Schedules shown here" onclick={(e) => showMenu(e.currentTarget)}>
        <svg viewBox="0 0 16 16"><path d="M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8 12.1 12.5 8 12.5 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/></svg>
      </button>
    {/if}
    <button class="tpl" onclick={ontemplate} aria-label="Template" data-tip="What a new day starts as">
      <svg viewBox="0 0 16 16"><path d="M4 1.5h5L12.5 5v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V2.5a1 1 0 0 1 1-1z"/><path d="M9 1.5V5h3.5M5.5 8.5h5M5.5 11h3"/></svg>
      <span class="word">Template</span>
    </button>
    <button class="nav" aria-label="Previous {view}" data-tip="Previous {view}" data-keys="Mod-ArrowLeft" onclick={() => moveTo(shiftMonth(-1), true, true)}><svg viewBox="0 0 16 16"><path d="M10 3.5 5.5 8l4.5 4.5"/></svg></button>
    <button class="today-btn" onclick={() => moveTo(today, true, true)}>Today</button>
    <button class="nav" aria-label="Next {view}" data-tip="Next {view}" data-keys="Mod-ArrowRight" onclick={() => moveTo(shiftMonth(1), true, true)}><svg viewBox="0 0 16 16"><path d="M6 3.5 10.5 8 6 12.5"/></svg></button>
  </div>
  {#if view === 'week'}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="weekly" bind:this={grid} onkeydown={onKey}>
      <WeekView {week} {today} {cursor} {planned} onpick={(k) => { cursor = k; onpick(k); }} onopen={openEvent} onnew={(span, time) => void newEvent(span, time)} />
    </div>
  {:else}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="grid" bind:this={grid} onkeydown={onKey}>
    <div class="week wds">{#each weekdays as w, i (i)}<span class="wd">{w}</span>{/each}</div>
    {#each weeks as week (week[0].key)}
      {@const bars = barsOf(week)}
      <div class="week" class:planned={bars.length > 0} style:--lanes={lanesOf(bars)}>
        {#each week as c, i (c.key)}
          <button class="day" data-day={c.key} style:grid-column={i + 1} class:out={!c.inMonth} class:today={c.key === today} class:has={lines.has(c.key)}
            class:cursor={c.key === cursor} class:making={inMaking(c.key)} tabindex={c.key === cursor ? 0 : -1}
            onpointerdown={(e) => pressDay(e, c.key)} onclick={() => { if (dragged) return; cursor = c.key; onpick(c.key); }}
            oncontextmenu={(e) => dayMenu(e, c.key)}>
            <span class="num">{Number(c.key.slice(8))}</span>
            {#if lines.get(c.key)}<span class="line">{lines.get(c.key)}</span>{/if}
          </button>
          <button class="day-add" style:grid-column={i + 1} tabindex="-1" aria-label="New event on {c.key}"
            onclick={() => void newEvent({ start: c.key, end: c.key })}>+</button>
        {/each}
        {#each bars as b (b.row.row.id)}
          <button class="ev" class:before={b.before} class:after={b.after} tabindex="-1"
            style:grid-column="{b.from + 1} / {b.to + 2}" style:grid-row={b.lane + 2} style:--bar={b.row.tag ? `var(--tag-${b.row.tag})` : null}
            aria-label="{titleOf(b.row.row)}, {b.span.end > b.span.start ? `${b.span.start} – ${b.span.end}` : b.span.start}"
            onclick={() => openEvent(b.row.row)}>{#if b.row.hours && !b.before}<span class="at">{b.row.hours.start}</span>{/if}{titleOf(b.row.row)}</button>
        {/each}
      </div>
    {/each}
  </div>
  {/if}
</div>

<style>
  .calendar { height: 100%; box-sizing: border-box; display: flex; flex-direction: column; padding: 60px clamp(16px, 4vw, 48px) 24px; }
  .head { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; margin-bottom: 18px; }
  .big-icon {
    border: 0; background: none; line-height: 1; padding: 4px; margin-left: -4px; border-radius: 10px; transition: background 0.12s, transform 0.12s;
  }
  .big-icon:hover { background: var(--bg-hover); }
  .big-icon:active { transform: scale(0.95); }
  .name {
    width: 100%; border: 0; outline: none; background: none; padding: 0; color: var(--fg);
    font: inherit; font-size: 1.9em; font-weight: 700; letter-spacing: -0.02em;
  }
  .bar { display: flex; align-items: center; gap: 2px; margin-bottom: 10px; }
  .month { font-size: 15px; font-weight: 600; color: var(--fg); white-space: nowrap; }
  .gap { flex: 1; }
  .weekly { flex: 1; min-height: 0; display: flex; flex-direction: column; }
  .views { display: inline-flex; padding: 2px; margin-right: 6px; border-radius: 9px; background: var(--bg-input); }
  .views button {
    height: 26px; padding: 0 10px; border: 0; border-radius: 7px; background: none; color: var(--fg-dim); font: inherit; font-size: 12.5px;
  }
  .views button[aria-pressed='true'] { background: var(--bg-pop); color: var(--fg); font-weight: 500; box-shadow: 0 1px 2px rgba(0, 0, 0, 0.12); }
  :global(html.mobile) .views button { height: 30px; padding: 0 9px; font-size: 13.5px; }
  .break { display: none; }
  :global(html.mobile) .bar { flex-wrap: wrap; row-gap: 8px; }
  :global(html.mobile) .bar > * { order: 4; }
  :global(html.mobile) .bar > .month, :global(html.mobile) .bar > .gap { order: 0; }
  :global(html.mobile) .bar > .nav, :global(html.mobile) .bar > .today-btn { order: 1; }
  :global(html.mobile) .bar > .break { order: 2; display: block; flex-basis: 100%; }
  :global(html.mobile) .bar > .views { order: 3; margin-right: auto; }
  .nav, .today-btn {
    height: 30px; border: 0; border-radius: 8px; background: none; color: var(--fg-dim); font: inherit; font-size: 13px;
    display: inline-flex; align-items: center; justify-content: center; transition: background 0.12s, color 0.12s;
  }
  .nav { width: 30px; }
  .tpl, .tool {
    height: 30px; padding: 0 10px 0 8px; margin-right: 8px; border: 0; border-radius: 8px; background: none; color: var(--fg-dim);
    font: inherit; font-size: 13px; display: inline-flex; align-items: center; gap: 5px;
  }
  .tpl:hover, .tool:hover { background: var(--bg-hover); color: var(--fg); }
  .tool { margin-right: 0; }
  .tool.shown { padding: 0 8px; }
  :global(html.mobile) .tpl .word { display: none; }
  :global(html.mobile) .tpl, :global(html.mobile) .tool { height: 36px; font-size: 14px; margin-right: 2px; }
  .today-btn { padding: 0 12px; background: var(--bg-input); color: var(--fg); font-weight: 500; margin: 0 4px; }
  .nav:hover, .today-btn:hover { background: var(--bg-active); color: var(--fg); }
  svg { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
  .grid {
    flex: 1; min-height: 0; display: grid; gap: 6px; grid-template-rows: auto repeat(6, minmax(64px, 1fr));
    overflow-y: auto; user-select: none; -webkit-user-select: none;
  }
  .week {
    display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); column-gap: 6px; min-height: 0;
    grid-template-rows: minmax(0, 1fr) repeat(var(--lanes, 0), 20px) 4px; row-gap: 2px;
  }
  .wds { grid-template-rows: auto; }
  .wd { padding: 0 10px 2px; font-size: 11.5px; font-weight: 500; color: var(--fg-dim); letter-spacing: 0.02em; }
  .day {
    display: flex; flex-direction: column; align-items: stretch; gap: 4px; min-height: 64px; min-width: 0; padding: 8px 10px;
    border: 0; border-radius: 12px; background: none; color: var(--fg); font: inherit; text-align: left; overflow: hidden;
    transition: background 0.14s, transform 0.14s;
  }
  .day { grid-row: 1 / -1; }
  .day:hover { background: var(--bg-hover); }
  .day.making { background: var(--accent-soft); }
  .day-add {
    position: relative; z-index: var(--z-raised);
    grid-row: 1; justify-self: end; align-self: start; width: 22px; height: 22px; margin: 6px 6px 0 0; border: 0; border-radius: 6px;
    background: none; color: var(--fg-dim); font: inherit; font-size: 15px; line-height: 1; opacity: 0;
  }
  .day:hover + .day-add, .day-add:hover, .day-add:focus-visible { opacity: 1; }
  .day-add:hover { background: var(--bg-active); color: var(--fg); }
  .ev {
    position: relative; z-index: var(--z-raised);
    display: flex; align-items: center; min-width: 0; margin: 0 4px; padding: 0 6px; border: 0; border-radius: 5px;
    background: linear-gradient(var(--bar, var(--bg-input)), var(--bar, var(--bg-input))) var(--bg);
    color: var(--fg); font: inherit; font-size: 11.5px; text-align: left; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; display: block;
  }
  .ev .at { margin-right: 4px; color: var(--fg-dim); font-variant-numeric: tabular-nums; }
  .ev.before { margin-left: 0; border-top-left-radius: 0; border-bottom-left-radius: 0; }
  .ev.after { margin-right: 0; border-top-right-radius: 0; border-bottom-right-radius: 0; }
  .ev:hover { box-shadow: inset 0 0 0 1px var(--line); }
  .week.planned .line { -webkit-line-clamp: 1; line-clamp: 1; }
  .day:focus { outline: none; }
  .grid:focus-within .day.cursor { background: var(--accent-soft); box-shadow: inset 0 0 0 2px var(--accent); }
  .day:active { transform: scale(0.98); }
  .num { position: relative; }
  .day.has .num::after {
    content: ''; position: absolute; top: 50%; right: -8px; width: 5px; height: 5px; margin-top: -2.5px;
    border-radius: 50%; background: var(--accent);
  }
  .num {
    width: 26px; height: 26px; margin-left: -5px; border-radius: 50%; line-height: 26px; text-align: center;
    font-size: 13px; font-weight: 500; font-variant-numeric: tabular-nums;
  }
  .day.out { opacity: 0.35; }
  .day.today .num { background: var(--accent); color: var(--on-accent); font-weight: 600; }
  .line {
    font-size: 12px; line-height: 1.4; color: var(--fg-dim); overflow: hidden;
    display: -webkit-box; -webkit-line-clamp: 3; line-clamp: 3; -webkit-box-orient: vertical; word-break: break-word;
  }
  @media (max-height: 760px) {
    .line { -webkit-line-clamp: 1; line-clamp: 1; }
  }
  :global(html.mobile) .calendar { padding: 14px 12px 16px; }
  :global(html.mobile) .name { font-size: 1.65em; }
  :global(html.mobile) .month { font-size: 16px; }
  :global(html.mobile) .nav { flex: none; width: 40px; height: 40px; border-radius: 12px; }
  :global(html.mobile) .today-btn { height: 36px; font-size: 14px; border-radius: 10px; }
  :global(html.mobile) .grid { gap: 4px; grid-template-rows: auto repeat(6, minmax(48px, 1fr)); }
  :global(html.mobile) .week { column-gap: 4px; grid-template-rows: minmax(0, 1fr) repeat(var(--lanes, 0), 15px) 3px; }
  :global(html.mobile) .day-add { display: none; }
  :global(html.mobile) .ev { margin: 0 1px; padding: 0 3px; font-size: 10px; line-height: 15px; }
  :global(html.mobile) .day:hover { background: none; }
  :global(html.mobile) .day { min-height: 0; padding: 6px 3px 14px; gap: 2px; border-radius: 10px; align-items: center; }
  :global(html.mobile) .wd { padding: 0; font-size: 11px; text-align: center; }
  :global(html.mobile) .num { margin: 0; width: 26px; height: 26px; line-height: 26px; font-size: 13.5px; }
  :global(html.mobile) .day.has .num::after { top: auto; bottom: -8px; right: 50%; width: 5px; height: 5px; margin: 0 -2.5px 0 0; }
  :global(html.mobile) .line { display: none; }
</style>
