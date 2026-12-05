<script lang="ts">
  import { scale } from 'svelte/transition';
  import { panelIn } from './lib/motion';
  import { sheet, lastShown } from './lib/popup';
  import { ui } from './lib/ui.svelte';
  import { monthGrid } from './lib/daily';
  import { monthName, shiftDays, shiftMonths, weekdayNames } from './lib/date';
  import { followPointer } from './lib/followPointer';
  import { pickDay, runsOf } from './lib/schedule';
  import Scrim from './Scrim.svelte';
  import Select from './Select.svelte';

  const req = $derived.by(lastShown(() => ui.eventReq));
  const first = ui.eventReq?.days.toSorted()[0] ?? '';

  let name = $state('');
  let days = $state(new Set(ui.eventReq?.days ?? []));
  let from = $state<string | null>(null);
  let into = $state(ui.eventReq?.into ?? '');
  let allDay = $state(!ui.eventReq?.time);
  let start = $state(ui.eventReq?.time?.start ?? '09:00');
  let end = $state(ui.eventReq?.time?.end ?? '10:00');
  let remind = $state('off');
  let cursor = $state(first);
  let shown = $state(first.slice(0, 7));

  const REMIND: [string, string][] = [['off', 'No reminder'], ['0', 'At the start'], ['10', '10 minutes before'], ['30', '30 minutes before'], ['60', '1 hour before'], ['1440', '1 day before']];
  const remindOptions = $derived(allDay ? REMIND.map(([v, l]): [string, string] => [v, v === '0' ? 'On the day at 9:00' : v === '1440' ? 'The day before at 9:00' : l]).filter(([v]) => v === 'off' || v === '0' || v === '1440') : REMIND);
  $effect(() => { if (!remindOptions.some(([v]) => v === remind)) remind = '0'; });

  const cells = $derived(monthGrid(+shown.slice(0, 4), +shown.slice(5, 7) - 1));
  const weekdays = weekdayNames().map((w) => w.slice(0, 2));
  const short = (k: string) => new Date(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8)).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const picked = $derived(runsOf([...days]).map((r) => (r.end > r.start ? `${short(r.start)} – ${short(r.end)}` : short(r.start))).join(', '));
  const badHours = $derived(!allDay && runsOf([...days]).some((r) => r.start === r.end) && end < start);
  const ready = $derived(days.size > 0 && !badHours);

  function add() {
    if (!ready) return;
    ui.doneEvent({
      name: name.trim() || 'Untitled', days: [...days], into,
      ...(allDay ? {} : { time: { start, end } }),
      remindMinutesBefore: remind === 'off' ? null : Number(remind),
    });
  }

  const between = (a: string, b: string) => {
    const [from, to] = a < b ? [a, b] : [b, a];
    const out: string[] = [];
    for (let d = from; d <= to; d = shiftDays(d, 1)) out.push(d);
    return out;
  };
  let grid = $state<HTMLDivElement>();
  const dayAt = (x: number, y: number) =>
    document.elementsFromPoint(x, y).map((el) => el.closest<HTMLElement>('.event-sheet .eday[data-day]')).find((el) => el && grid?.contains(el))?.dataset.day ?? null;
  function pick(d: string, one = false) {
    const p = pickDay({ days: [...days], from }, d, one);
    days = new Set(p.days);
    from = p.from;
    cursor = d;
  }
  function press(e: PointerEvent, at: string) {
    if (e.button !== 0) return;
    e.preventDefault();
    cursor = at;
    const one = e.metaKey || e.ctrlKey || e.shiftKey, was = new Set(days);
    let moved = false;
    followPointer({
      press: e, holdPageScroll: true,
      move: (m) => {
        const to = dayAt(m.clientX, m.clientY);
        if (!to || (!moved && to === at)) return;
        moved = true;
        from = null;
        days = new Set([...(one ? was : []), ...between(at, to)]);
      },
      up: () => { if (!moved) pick(at, one); },
    });
  }
  function gridKey(e: KeyboardEvent) {
    const by = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' ? -7 : e.key === 'ArrowDown' ? 7 : 0;
    if (e.key === ' ') { e.preventDefault(); pick(cursor, e.metaKey || e.ctrlKey || e.shiftKey); return; }
    if (!by) return;
    e.preventDefault();
    cursor = shiftDays(cursor, by);
    if (!cells.some((c) => c.key === cursor && c.inMonth)) shown = cursor.slice(0, 7);
    queueMicrotask(() => grid?.querySelector<HTMLElement>(`[data-day="${cursor}"]`)?.focus());
  }
  const turn = (by: number) => { shown = shiftMonths(`${shown}-01`, by).slice(0, 7); };

  const appear = (node: Element) => sheet(node, (n) => scale(n, panelIn));
  const focusName = (el: HTMLInputElement) => { el.focus(); };
</script>

<Scrim layer="sheet" tint="var(--scrim)" onclose={() => ui.doneEvent(null)} />
<div class="event-sheet" transition:appear|global role="dialog" aria-modal="true" aria-label="New event">
  <input class="ename" use:focusName bind:value={name} placeholder="New event" spellcheck="false" aria-label="Name"
    onkeydown={(e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); add(); } }} />

  <div class="month">
    <span class="mname">{monthName(`${shown}-01`)}</span>
    <button class="step" aria-label="Previous month" onclick={() => turn(-1)}><svg viewBox="0 0 16 16"><path d="M10 3.5 5.5 8l4.5 4.5"/></svg></button>
    <button class="step" aria-label="Next month" onclick={() => turn(1)}><svg viewBox="0 0 16 16"><path d="M6 3.5 10.5 8 6 12.5"/></svg></button>
  </div>
  <!-- svelte-ignore a11y_interactive_supports_focus -->
  <div class="egrid" bind:this={grid} role="grid" aria-label="Days" aria-multiselectable="true" tabindex="-1" onkeydown={gridKey}>
    {#each weekdays as w, i (i)}<span class="ewd">{w}</span>{/each}
    {#each cells as c (c.key)}
      {@const on = days.has(c.key)}
      <button class="eday" data-day={c.key} class:out={!c.inMonth} class:on class:joinl={on && days.has(shiftDays(c.key, -1))}
        class:joinr={on && days.has(shiftDays(c.key, 1))} role="gridcell" aria-selected={on} tabindex={c.key === cursor ? 0 : -1}
        onpointerdown={(e) => press(e, c.key)} onclick={(e) => { if (e.detail === 0) pick(c.key); }}>{Number(c.key.slice(8))}</button>
    {/each}
  </div>
  <p class="picked">{days.size ? picked : 'No days'}</p>
  <p class="how">{from ? 'Now tap the last day' : 'Tap the first day, then the last'}</p>

  <label class="row">
    <span>All day</span>
    <input type="checkbox" class="switch" bind:checked={allDay} aria-label="All day" />
  </label>
  {#if !allDay}
    <div class="row hours">
      <input type="time" bind:value={start} aria-label="Starts" step="300" />
      <span class="to">–</span>
      <input type="time" bind:value={end} aria-label="Ends" step="300" class:bad={badHours} />
    </div>
  {/if}
  <div class="row">
    <span>Remind</span>
    <Select value={remind} options={remindOptions} label="Remind" onchange={(v) => (remind = v)} />
  </div>
  {#if req.schedules.length > 1}
    <div class="row">
      <span>In</span>
      <Select value={into} options={req.schedules.map((s): [string, string] => [s.id, s.label])} label="In" onchange={(v) => (into = v)} />
    </div>
  {/if}

  <div class="actions">
    <button onclick={() => ui.doneEvent(null)}>Cancel</button>
    <button class="primary" disabled={!ready} onclick={add}>{runsOf([...days]).length > 1 ? `Add ${runsOf([...days]).length} events` : 'Add'}</button>
  </div>
</div>

<style>
  .event-sheet {
    position: fixed; z-index: var(--z-sheet); top: 50%; left: 50%; transform: translate(-50%, -50%);
    width: min(360px, 92vw); max-height: 92vh; overflow-y: auto; box-sizing: border-box; padding: 16px 16px 14px;
    border-radius: var(--panel-radius); background: var(--bg-pop); box-shadow: var(--panel-shadow); font-size: 13px;
  }
  :global(html.mobile) .event-sheet {
    top: auto; bottom: 0; left: 0; right: 0; transform: none; width: auto; max-height: 90vh;
    border-radius: 20px 20px 0 0; padding: 18px 16px calc(14px + var(--bottom, 0px)); font-size: 15px;
  }
  .ename {
    width: 100%; box-sizing: border-box; border: 0; outline: none; background: none; padding: 2px 0 10px; color: var(--fg);
    font: inherit; font-size: 18px; font-weight: 600;
  }
  .month { display: flex; align-items: center; gap: 2px; margin-bottom: 4px; }
  .mname { flex: 1; font-weight: 600; }
  .step { width: 28px; height: 28px; border: 0; border-radius: 8px; background: none; color: var(--fg-dim); display: inline-flex; align-items: center; justify-content: center; }
  .step:hover { background: var(--bg-hover); color: var(--fg); }
  svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
  .egrid { display: grid; grid-template-columns: repeat(7, 1fr); row-gap: 2px; touch-action: none; user-select: none; -webkit-user-select: none; outline: none; }
  .ewd { text-align: center; font-size: 11px; color: var(--fg-dim); padding-bottom: 4px; }
  .eday {
    --round: 17px; height: 34px; margin: 0; border: 0; border-radius: var(--round); background: none; color: var(--fg); font: inherit; font-variant-numeric: tabular-nums;
  }
  :global(html.mobile) .eday { height: 40px; --round: 20px; }
  .eday.out { color: var(--fg-dim); }
  .eday:hover { background: var(--bg-hover); }
  .eday.on { background: var(--accent); color: var(--on-accent); font-weight: 600; }
  .eday.joinl:not(:nth-child(7n + 8)) { border-top-left-radius: 0; border-bottom-left-radius: 0; }
  .eday.joinr:not(:nth-child(7n + 14)) { border-top-right-radius: 0; border-bottom-right-radius: 0; }
  .eday:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
  .picked { margin: 8px 0 0; min-height: 1.4em; font-weight: 600; }
  .how { margin: 2px 0 10px; color: var(--fg-dim); font-size: 12px; }
  :global(html.mobile) .how { font-size: 13px; }
  .row { display: flex; align-items: center; justify-content: space-between; gap: 10px; min-height: 36px; }
  .row.hours { justify-content: flex-end; }
  .to { color: var(--fg-dim); }
  input[type='time'] { font: inherit; border: 0; border-radius: 8px; padding: 5px 8px; background: var(--bg-input); color: var(--fg); outline: none; }
  input[type='time']:focus { box-shadow: 0 0 0 2px var(--accent-soft); }
  input[type='time'].bad { box-shadow: 0 0 0 2px #ff453a; }
  .switch {
    appearance: none; width: 34px; height: 20px; border-radius: 10px; margin: 0; position: relative; flex: none;
    background: var(--bg-active); transition: background 0.2s;
  }
  .switch::after {
    content: ''; position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 50%;
    background: #fff; box-shadow: 0 1px 2px rgba(0, 0, 0, 0.25); transition: transform 0.2s;
  }
  .switch:checked { background: var(--accent); }
  .switch:checked::after { transform: translateX(14px); }
  .actions { display: flex; justify-content: flex-end; gap: 6px; margin-top: 14px; }
  .actions button {
    font: inherit; font-weight: 500; padding: 7px 14px; border-radius: 8px; border: 0; background: var(--bg-input); color: var(--fg);
  }
  :global(html.mobile) .actions button { padding: 11px 18px; border-radius: 12px; flex: 1; }
  .actions button:hover { background: var(--bg-hover); }
  .actions .primary { background: var(--accent); color: var(--on-accent); }
  .actions .primary:disabled { opacity: 0.4; }
</style>
