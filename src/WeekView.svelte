<script lang="ts">
  import { onMount } from 'svelte';
  import { weekBars, type Hours, type Span } from './lib/database';
  import { followPointer } from './lib/followPointer';
  import { weekLayout, MIN_BLOCK_MINUTES, type Planned } from './lib/schedule';
  import { titleOf, type Note } from './lib/notes.svelte';

  let { week, today, cursor, planned, onpick, onopen, onnew }: {
    week: readonly string[]; today: string; cursor: string; planned: readonly Planned<Note>[];
    onpick: (key: string) => void; onopen: (n: Note) => void; onnew: (span: Span, time?: Hours) => void;
  } = $props();

  const STEP = 30;
  const layout = $derived(weekLayout(planned, week));
  const topBars = $derived(weekBars(layout.top, (p) => p.span, week));
  const topLanes = $derived(topBars.reduce((most, b) => Math.max(most, b.lane + 1), 0));
  const hm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const hourLabel = (h: number) => new Date(2026, 0, 1, h).toLocaleTimeString(undefined, { hour: 'numeric' });
  const head = (k: string) => new Date(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8)).toLocaleDateString(undefined, { weekday: 'short' });

  let nowAt = $state(0);
  onMount(() => {
    const set = () => { const d = new Date(); nowAt = d.getHours() * 60 + d.getMinutes(); };
    set();
    const clock = setInterval(set, 60_000);
    hours?.scrollTo({ top: hourHeight() * 7 - 8 });
    return () => clearInterval(clock);
  });

  let hours = $state<HTMLDivElement>();
  const hourHeight = () => (hours ? parseFloat(getComputedStyle(hours).getPropertyValue('--hour')) || 48 : 48);
  const minuteAt = (col: HTMLElement, y: number) => {
    const m = ((y - col.getBoundingClientRect().top) / col.getBoundingClientRect().height) * 24 * 60;
    return Math.max(0, Math.min(24 * 60 - STEP, Math.floor(m / STEP) * STEP));
  };

  let making = $state<{ day: string; from: number; to: number } | null>(null);
  let pressedBy = '';
  function press(e: PointerEvent, day: string) {
    pressedBy = e.pointerType;
    if (e.button !== 0 || e.pointerType === 'touch' || e.target !== e.currentTarget) return;
    const col = e.currentTarget as HTMLElement, from = minuteAt(col, e.clientY);
    making = { day, from, to: from + 2 * STEP };
    followPointer({
      press: e,
      move: (m) => { if (making) making = { day, from, to: Math.max(from + STEP, minuteAt(col, m.clientY) + STEP) }; },
      up: () => { const m = making; making = null; if (m) onnew({ start: day, end: day }, { start: hm(m.from), end: hm(m.to) }); },
      cancel: () => { making = null; },
    });
  }
  function tap(e: MouseEvent, day: string) {
    if (pressedBy !== 'touch' || e.target !== e.currentTarget) return;
    const from = minuteAt(e.currentTarget as HTMLElement, e.clientY);
    onnew({ start: day, end: day }, { start: hm(from), end: hm(from + 2 * STEP) });
  }
  const label = (p: Planned<Note>) => `${titleOf(p.row)}, ${p.span.start}${p.hours ? ` ${p.hours.start} – ${p.hours.end}` : ''}`;
</script>

<div class="wk">
  <div class="heads">
    <span class="gutter"></span>
    {#each week as k (k)}
      <button class="wday" data-day={k} class:today={k === today} class:cursor={k === cursor} tabindex={k === cursor ? 0 : -1} onclick={() => onpick(k)}>
        <span class="wname">{head(k)}</span><span class="wnum">{Number(k.slice(8))}</span>
      </button>
    {/each}
  </div>
  {#if topBars.length}
    <div class="top" style:--lanes={topLanes}>
      {#each topBars as b (b.row.row.id)}
        <button class="ev" class:before={b.before} class:after={b.after} tabindex="-1"
          style:grid-column="{b.from + 2} / {b.to + 3}" style:grid-row={b.lane + 1} style:--bar={b.row.tag ? `var(--tag-${b.row.tag})` : null}
          aria-label={label(b.row)} onclick={() => onopen(b.row.row)}>{#if b.row.hours && !b.before}<span class="at">{b.row.hours.start}</span>{/if}{titleOf(b.row.row)}</button>
      {/each}
    </div>
  {/if}
  <div class="hours" bind:this={hours}>
    <div class="canvas">
      <div class="gutter">
        {#each Array.from({ length: 23 }, (_, i) => i + 1) as h (h)}<span class="hl" style:top="calc(var(--hour) * {h})"><span class="long">{hourLabel(h)}</span><span class="short">{h}</span></span>{/each}
      </div>
      {#each week as k, i (k)}
        <!-- svelte-ignore a11y_click_events_have_key_events -->
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div class="col" data-day={k} onpointerdown={(e) => press(e, k)} onclick={(e) => tap(e, k)}>
          {#each layout.blocks.filter((b) => b.day === i) as b (b.row.row.id)}
            <button class="block" tabindex="-1" style:--bar={b.row.tag ? `var(--tag-${b.row.tag})` : null}
              style:top="calc(var(--hour) * {b.from / 60})" style:height="calc(var(--hour) * {(b.to - b.from) / 60} - 2px)"
              style:left="{(b.col / b.cols) * 100}%" style:width="calc({100 / b.cols}% - 3px)" class:short={b.to - b.from <= MIN_BLOCK_MINUTES}
              aria-label={label(b.row)} onclick={() => onopen(b.row.row)}>
              <span class="at">{b.row.hours?.start}</span><span class="what">{titleOf(b.row.row)}</span>
            </button>
          {/each}
          {#if making?.day === k}
            <div class="making" style:top="calc(var(--hour) * {making.from / 60})" style:height="calc(var(--hour) * {(making.to - making.from) / 60} - 2px)">{hm(making.from)} – {hm(making.to)}</div>
          {/if}
          {#if k === today}<div class="now" style:top="calc(var(--hour) * {nowAt / 60})"></div>{/if}
        </div>
      {/each}
    </div>
  </div>
</div>

<style>
  .wk { --hour: 48px; --gutter: 52px; flex: 1; min-height: 0; display: flex; flex-direction: column; user-select: none; -webkit-user-select: none; }
  .heads, .top { display: grid; grid-template-columns: var(--gutter) repeat(7, minmax(0, 1fr)); }
  .heads { padding-bottom: 6px; }
  .wday {
    display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 4px 0; border: 0; border-radius: 10px;
    background: none; color: var(--fg); font: inherit;
  }
  .wday:hover { background: var(--bg-hover); }
  .wday:focus { outline: none; }
  :global(.calendar:focus-within) .wday.cursor { background: var(--accent-soft); box-shadow: inset 0 0 0 2px var(--accent); }
  .wname { font-size: 11.5px; font-weight: 500; color: var(--fg-dim); }
  .wnum { width: 28px; height: 28px; line-height: 28px; border-radius: 50%; text-align: center; font-size: 15px; font-weight: 500; font-variant-numeric: tabular-nums; }
  .wday.today .wnum { background: var(--accent); color: var(--on-accent); font-weight: 600; }
  .top { grid-template-rows: repeat(var(--lanes), 20px); row-gap: 2px; padding-bottom: 6px; border-bottom: 1px solid var(--line); }
  .ev {
    display: block; min-width: 0; margin: 0 2px; padding: 0 6px; border: 0; border-radius: 5px;
    background: linear-gradient(var(--bar, var(--bg-input)), var(--bar, var(--bg-input))) var(--bg);
    color: var(--fg); font: inherit; font-size: 11.5px; text-align: left; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  .ev.before { margin-left: 0; border-top-left-radius: 0; border-bottom-left-radius: 0; }
  .ev.after { margin-right: 0; border-top-right-radius: 0; border-bottom-right-radius: 0; }
  .at { margin-right: 4px; color: var(--fg-dim); font-variant-numeric: tabular-nums; }
  .hours { flex: 1; min-height: 0; overflow-y: auto; }
  .canvas { position: relative; display: grid; grid-template-columns: var(--gutter) repeat(7, minmax(0, 1fr)); height: calc(var(--hour) * 24); }
  .gutter { position: relative; }
  .hl { position: absolute; right: 8px; transform: translateY(-50%); font-size: 10.5px; color: var(--fg-dim); white-space: nowrap; font-variant-numeric: tabular-nums; }
  .col {
    position: relative; border-left: 1px solid var(--line);
    background: repeating-linear-gradient(to bottom, var(--line) 0 1px, transparent 1px var(--hour));
  }
  .block {
    position: absolute; box-sizing: border-box; display: flex; flex-direction: column; align-items: flex-start; gap: 1px; overflow: hidden;
    margin: 1px 0 0 2px; padding: 3px 6px; border: 0; border-left: 3px solid var(--accent); border-radius: 5px;
    background: linear-gradient(var(--bar, var(--accent-soft)), var(--bar, var(--accent-soft))) var(--bg);
    color: var(--fg); font: inherit; font-size: 11.5px; line-height: 1.3; text-align: left;
  }
  .block.short { flex-direction: row; align-items: center; padding-top: 0; padding-bottom: 0; }
  .block .what { font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 100%; }
  .block:hover { box-shadow: inset 0 0 0 1px var(--line); }
  .making {
    position: absolute; left: 2px; right: 2px; padding: 3px 6px; border-radius: 5px; pointer-events: none;
    background: var(--accent-soft); box-shadow: inset 0 0 0 2px var(--accent); color: var(--fg); font-size: 11.5px; font-variant-numeric: tabular-nums;
  }
  .now { position: absolute; left: -1px; right: 0; height: 2px; margin-top: -1px; background: #ff453a; pointer-events: none; }
  .now::before { content: ''; position: absolute; left: -4px; top: -3px; width: 8px; height: 8px; border-radius: 50%; background: #ff453a; }
  :global(html.mobile) .wk { --hour: 44px; --gutter: 28px; }
  .hl .short { display: none; }
  :global(html.mobile) .hl { right: 6px; font-size: 10.5px; }
  :global(html.mobile) .hl .long { display: none; }
  :global(html.mobile) .hl .short { display: inline; }
  :global(html.mobile) .wname { font-size: 10.5px; }
  :global(html.mobile) .wnum { font-size: 14px; width: 26px; height: 26px; line-height: 26px; }
  :global(html.mobile) .block { padding: 2px 3px; font-size: 10px; border-left-width: 2px; margin-left: 1px; }
  :global(html.mobile) .block .at { display: none; }
  :global(html.mobile) .ev { font-size: 10px; padding: 0 3px; }
</style>
