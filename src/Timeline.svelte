<script lang="ts">
  import { onMount } from 'svelte';
  import { asList, daysBetween, linksIn, moved, spanOf, spanValue, tagColor, type Edge, type PropDef, type Span } from './lib/database';
  import { followPointer } from './lib/followPointer';
  import { monthName } from './lib/date';
  import { monthsOver, outline, timelineDays } from './lib/timeline';
  import { titleOf, type Note } from './lib/notes.svelte';

  let { rows, date, status, parent, today, onspan, onopen, onadd }: {
    rows: readonly Note[]; date: PropDef; status?: PropDef; parent?: PropDef; today: string;
    onspan: (n: Note, value: string) => void; onopen: (n: Note) => void; onadd: (under?: Note) => void;
  } = $props();

  let folded = $state(new Set<string>());
  let moving = $state<{ id: string; edge: Edge; by: number } | null>(null);
  let making = $state<{ id: string; from: number; to: number } | null>(null);
  let dragged = false;
  let pressedBy = '';

  const idByTitle = $derived(new Map(rows.toReversed().map((r) => [titleOf(r), r.id])));
  const parentOf = (n: Note) => (parent ? idByTitle.get(linksIn(n.props?.[parent.name])[0] ?? '') ?? null : null);
  const ownSpan = (n: Note) => spanOf(n.props?.[date.name]);
  const spanNow = (n: Note) => { const s = ownSpan(n); return s && moving?.id === n.id ? moved(s, moving.edge, moving.by) : s; };
  const lines = $derived(outline(rows, (r) => r.id, parentOf, spanNow, folded));
  const days = $derived(timelineDays(rows.map(ownSpan), today));
  const months = $derived(monthsOver(days));
  const indexOf = (iso: string) => daysBetween(days[0], iso);
  const weekend = (iso: string) => { const w = new Date(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8)).getDay(); return w === 0 || w === 6; };
  const colour = (n: Note) => { const s = status && asList(n.props?.[status.name])[0]; return s ? `var(--tag-${tagColor(s)})` : null; };
  const label = (n: Note, s: Span | null) => `${titleOf(n)}${s ? `, ${s.end > s.start ? `${s.start} – ${s.end}` : s.start}` : ''}`;

  let scroller = $state<HTMLDivElement>();
  let ruler = $state<HTMLDivElement>();
  const dayWidth = () => (ruler ? ruler.getBoundingClientRect().width / days.length : 28);
  const dayAt = (x: number) => (ruler ? Math.max(0, Math.min(days.length - 1, Math.floor((x - ruler.getBoundingClientRect().left) / dayWidth()))) : 0);
  onMount(() => {
    const next = rows.map(ownSpan).filter((s): s is Span => !!s && s.end >= today).map((s) => (s.start < today ? today : s.start)).sort()[0];
    const at = indexOf(next ?? today);
    scroller?.scrollTo({ left: Math.max(0, (at - 2) * dayWidth()) });
  });

  function pressBar(e: PointerEvent, n: Note, edge: Edge) {
    const s = ownSpan(n);
    if (e.button !== 0 || e.pointerType === 'touch' || !s) return;
    e.stopPropagation();
    const from = dayAt(e.clientX);
    let by = 0;
    followPointer({
      press: e,
      move: (m) => { by = dayAt(m.clientX) - from; if (by) dragged = true; moving = { id: n.id, edge, by }; },
      up: () => { moving = null; if (by) onspan(n, spanValue(moved(s, edge, by), n.props?.[date.name])); if (dragged) setTimeout(() => (dragged = false)); },
      cancel: () => { moving = null; dragged = false; },
    });
  }
  const spanFrom = (a: number, b: number): Span => ({ start: days[Math.min(a, b)], end: days[Math.max(a, b)] });
  function pressTrack(e: PointerEvent, n: Note) {
    pressedBy = e.pointerType;
    if (e.button !== 0 || e.pointerType === 'touch' || e.target !== e.currentTarget || ownSpan(n)) return;
    e.preventDefault();
    const from = dayAt(e.clientX);
    making = { id: n.id, from, to: from };
    followPointer({
      press: e,
      move: (m) => { if (making) making = { id: n.id, from, to: dayAt(m.clientX) }; },
      up: () => { const m = making; making = null; if (m) onspan(n, spanValue(spanFrom(m.from, m.to))); },
      cancel: () => { making = null; },
    });
  }
  function tapTrack(e: MouseEvent, n: Note) {
    if (e.target !== e.currentTarget || ownSpan(n) || pressedBy !== 'touch') return;
    onspan(n, spanValue(spanFrom(dayAt(e.clientX), dayAt(e.clientX))));
  }
  const fold = (id: string) => { const next = new Set(folded); if (next.has(id)) next.delete(id); else next.add(id); folded = next; };
</script>

<div class="tline" class:busy={!!moving || !!making}>
  <div class="tl-scroll" bind:this={scroller}>
    <div class="tl-sheet" style:--days={days.length}>
      <div class="months">
        {#each months as m (m.month)}<span class="month" style:grid-column="{m.at + 2} / span {m.days}"><span>{monthName(`${m.month}-01`)}</span></span>{/each}
        <span class="corner"></span>
      </div>
      <div class="ruler-row">
        <div class="ruler" bind:this={ruler}>
          {#each days as iso (iso)}<span class="dnum" data-day={iso} class:off={weekend(iso)} class:today={iso === today}>{+iso.slice(8)}</span>{/each}
        </div>
        <span class="corner">Task</span>
      </div>
      <div class="body">
        <div class="shade" aria-hidden="true">
          {#each days as iso, i (iso)}{#if weekend(iso)}<span style:grid-column={i + 2}></span>{/if}{/each}
          <span class="now" style:grid-column={indexOf(today) + 2}></span>
        </div>
        {#each lines as l (l.row.id)}
          {@const s = l.span}
          <div class="line" data-task={titleOf(l.row)}>
            <!-- svelte-ignore a11y_click_events_have_key_events -->
            <!-- svelte-ignore a11y_no_static_element_interactions -->
            <div class="track" class:blank={!s} onpointerdown={(e) => pressTrack(e, l.row)} onclick={(e) => tapTrack(e, l.row)}>
              {#if l.under && l.kids}
                <span class="under" style:grid-column="{indexOf(l.under.start) + 1} / {indexOf(l.under.end) + 2}" aria-hidden="true"></span>
              {/if}
              {#if s}
                <button class="bar" class:moving={moving?.id === l.row.id} class:parent={l.kids > 0} class:short={daysBetween(s.start, s.end) < 2} style:--bar={colour(l.row)}
                  style:grid-column="{indexOf(s.start) + 1} / {indexOf(s.end) + 2}" aria-label={label(l.row, s)} tabindex="-1"
                  onpointerdown={(e) => pressBar(e, l.row, 'both')} onclick={() => { if (!dragged) onopen(l.row); }}>
                  <span class="grip start" aria-hidden="true" onpointerdown={(e) => pressBar(e, l.row, 'start')}></span>
                  <span class="bar-title">{titleOf(l.row)}</span>
                  <span class="grip end" aria-hidden="true" onpointerdown={(e) => pressBar(e, l.row, 'end')}></span>
                </button>
              {:else if making?.id === l.row.id}
                <span class="bar making" style:grid-column="{Math.min(making.from, making.to) + 1} / {Math.max(making.from, making.to) + 2}"></span>
              {/if}
            </div>
            <div class="name" style:--depth={l.depth}>
              {#if l.kids}
                <button class="fold" aria-label="{folded.has(l.row.id) ? 'Show' : 'Hide'} the tasks under {titleOf(l.row)}" aria-expanded={!folded.has(l.row.id)} onclick={() => fold(l.row.id)}>
                  <svg viewBox="0 0 16 16" class:shut={folded.has(l.row.id)}><path d="M4.5 6.5 8 10l3.5-3.5" /></svg>
                </button>
              {:else}<span class="fold"></span>{/if}
              <button class="task" class:top={l.depth === 0 && l.kids > 0} onclick={() => onopen(l.row)}>{titleOf(l.row)}</button>
              <button class="sub" aria-label="Add a task under {titleOf(l.row)}" title="Add a task under it" onclick={() => onadd(l.row)}>+</button>
            </div>
          </div>
        {/each}
      </div>
    </div>
  </div>
  <button class="new" onclick={() => onadd()}>+ New task</button>
  {#if !rows.some((r) => ownSpan(r))}<p class="hint">Drag across a task's row to give it days.</p>{/if}
</div>

<style>
  .tline { --name: 200px; --day: 30px; --row: 32px; user-select: none; -webkit-user-select: none; }
  :global(html.mobile) .tline { --name: 148px; --day: 28px; --row: 40px; }
  .tline.busy { cursor: grabbing; }
  .tl-scroll { overflow-x: auto; border-top: 1px solid var(--line); }
  .tl-sheet { width: calc(var(--name) + var(--day) * var(--days)); }
  .months, .ruler-row, .line, .shade { display: grid; grid-template-columns: var(--name) repeat(var(--days), var(--day)); }
  .ruler-row { grid-template-columns: var(--name) 1fr; border-bottom: 1px solid var(--line); }
  .ruler { grid-column: 2; grid-row: 1; display: grid; grid-template-columns: repeat(var(--days), var(--day)); }
  .corner { grid-column: 1; grid-row: 1; position: sticky; left: 0; background: var(--bg); color: var(--fg-dim); font-size: 0.85em; padding: 4px 8px; border-right: 1px solid var(--line); }
  .month { position: relative; min-width: 0; padding: 4px 0 2px; border-left: 1px solid var(--line); font-weight: 600; font-size: 0.88em; white-space: nowrap; }
  .month > span { position: sticky; left: calc(var(--name) + 6px); padding: 0 6px; }
  .dnum { text-align: center; font-size: 0.78em; line-height: 22px; color: var(--fg); font-variant-numeric: tabular-nums; }
  .dnum.off { color: var(--fg-dim); }
  .dnum.today { color: var(--on-accent); background: var(--accent); border-radius: 11px; margin: 0 2px; font-weight: 600; }
  .body { position: relative; }
  .shade { position: absolute; inset: 0; pointer-events: none; }
  .shade span { grid-row: 1; background: var(--bg-hover); }
  .shade .now { background: none; border-left: 2px solid #ff453a; margin-left: calc(var(--day) / 2 - 1px); }
  .line { position: relative; height: var(--row); border-bottom: 1px solid var(--line); }
  .track { grid-column: 2 / -1; grid-row: 1; display: grid; grid-template-columns: repeat(var(--days), var(--day)); align-items: center; position: relative; }
  .track.blank { cursor: crosshair; }
  .bar {
    grid-row: 1; position: relative; display: flex; align-items: center; min-width: 0; height: calc(var(--row) - 10px); margin: 0 2px; padding: 0 8px;
    border: 0; border-radius: 6px; background: linear-gradient(var(--bar, var(--accent-soft)), var(--bar, var(--accent-soft))) var(--bg);
    box-shadow: inset 0 0 0 1px var(--line); color: var(--fg); font: inherit; font-size: 0.86em; text-align: left; cursor: grab;
  }
  .bar.parent { font-weight: 600; }
  .bar:hover { box-shadow: inset 0 0 0 1px var(--fg-dim); }
  .bar.moving { box-shadow: 0 2px 8px rgba(0, 0, 0, 0.18); }
  .bar.making { background: var(--accent-soft); box-shadow: inset 0 0 0 2px var(--accent); }
  .bar-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .bar.short .bar-title { position: absolute; left: calc(100% + 6px); overflow: visible; pointer-events: none; }
  .grip { position: absolute; top: 0; bottom: 0; width: 8px; cursor: ew-resize; }
  .grip.start { left: 0; }
  .grip.end { right: 0; }
  .under { grid-row: 1; align-self: end; height: 4px; margin: 0 2px 3px; border-radius: 2px; background: var(--fg-dim); opacity: 0.45; }
  .name {
    grid-column: 1; grid-row: 1; position: sticky; left: 0; display: flex; align-items: center; min-width: 0;
    padding-left: calc(var(--depth) * 16px + 2px); background: var(--bg); border-right: 1px solid var(--line);
  }
  .fold { flex: none; width: 20px; height: 20px; display: inline-flex; align-items: center; justify-content: center; border: 0; background: none; color: var(--fg-dim); border-radius: 4px; padding: 0; }
  button.fold:hover { background: var(--bg-hover); color: var(--fg); }
  .fold svg { width: 12px; height: 12px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; transition: transform 0.15s; }
  .fold svg.shut { transform: rotate(-90deg); }
  .task { flex: 1; min-width: 0; padding: 4px; border: 0; background: none; color: var(--fg); font: inherit; text-align: left; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; border-radius: 4px; }
  .task.top { font-weight: 600; }
  .task:hover { background: var(--bg-hover); }
  .sub { flex: none; width: 22px; height: 22px; margin-right: 4px; border: 0; background: none; color: var(--fg-dim); border-radius: 4px; opacity: 0; }
  .line:hover .sub, .sub:focus-visible { opacity: 1; }
  .sub:hover { background: var(--bg-hover); color: var(--fg); }
  :global(html.mobile) .tline .sub { opacity: 1; width: 28px; height: 32px; margin-right: 0; }
  :global(html.mobile) .tline .name { padding-left: calc(var(--depth) * 12px); }
  .new { display: block; padding: 5px 8px; margin-top: 2px; border: 0; background: none; color: var(--fg-dim); font: inherit; border-radius: 6px; }
  .new:hover { background: var(--bg-hover); }
  .hint { color: var(--fg-dim); font-size: 0.88em; margin: 2px 8px; }
</style>
