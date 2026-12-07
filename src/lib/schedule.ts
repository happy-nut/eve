import type { Note } from './notes.svelte';
import { asList, defaultDb, hoursOf, parseDb, serializeDb, spanOf, tagColor, type Hours, type Span } from './database';
import { dayKey } from './daily';
import { shiftDays } from './date';

/** a database whose rows have a day: the Daily calendar draws those rows and adds new ones to it */
export interface ScheduleSource { readonly id: string; readonly date: string; readonly status?: string }
export interface Planned<T> { readonly row: T; readonly span: Span; readonly hours?: Hours; readonly tag?: string }

export const SCHEDULE_NAME = 'Schedule';

export function sourceOf(page: Pick<Note, 'id' | 'body'>): ScheduleSource | null {
  const block = /```database\n([\s\S]*?)\n```/.exec(page.body);
  const d = block && parseDb(block[1]);
  const date = d && (d.props.find((p) => p.name === d.dateBy && p.type === 'date') ?? d.props.find((p) => p.type === 'date'));
  if (!d || !date) return null;
  const status = d.props.find((p) => p.name === d.groupBy && p.type === 'select') ?? d.props.find((p) => p.type === 'select');
  return { id: page.id, date: date.name, ...(status ? { status: status.name } : {}) };
}

export function plannedIn<T extends Pick<Note, 'parent' | 'deleted' | 'props'>>(sources: readonly ScheduleSource[], rows: readonly T[]): Planned<T>[] {
  const byId = new Map(sources.map((s) => [s.id, s]));
  return rows.flatMap((row) => {
    const source = row.parent && !row.deleted ? byId.get(row.parent) : undefined;
    const span = source && spanOf(row.props?.[source.date]);
    if (!source || !span) return [];
    const status = source.status && asList(row.props?.[source.status])[0];
    const hours = hoursOf(row.props?.[source.date]);
    return [{ row, span, ...(hours ? { hours } : {}), ...(status ? { tag: tagColor(status) } : {}) }];
  });
}

export const scheduleBody = (): string =>
  `# ${SCHEDULE_NAME}\n\n\`\`\`database\n${serializeDb({ ...defaultDb(), title: SCHEDULE_NAME, view: 'calendar', dateBy: 'Due' })}\n\`\`\`\n`;

export const madeByCalendar = (n: Pick<Note, 'body' | 'parent'>): boolean =>
  !n.parent && n.body.startsWith(`# ${SCHEDULE_NAME}\n`) && parseDb(/```database\n([\s\S]*?)\n```/.exec(n.body)?.[1] ?? '')?.dateBy === 'Due';

export interface NewEvent { readonly name: string; readonly days: readonly string[]; readonly time?: Hours; readonly remindMinutesBefore?: number | null }

const ALL_DAY_REMINDER_AT = '09:00';

/** the days picked in the New event sheet, and the first day of a run waiting for its last */
export interface Picking { readonly days: readonly string[]; readonly from: string | null }

export function pickDay(p: Picking, day: string, one = false): Picking {
  if (one) return { days: p.days.includes(day) ? p.days.filter((d) => d !== day) : [...p.days, day].sort(), from: null };
  if (p.from === null) return { days: [day], from: day };
  const [a, b] = p.from < day ? [p.from, day] : [day, p.from];
  const days: string[] = [];
  for (let d = a; d <= b; d = shiftDays(d, 1)) days.push(d);
  return { days, from: null };
}

export function runsOf(days: readonly string[]): Span[] {
  const runs: { start: string; end: string }[] = [];
  for (const d of [...new Set(days)].sort()) {
    const last = runs[runs.length - 1];
    if (last && shiftDays(last.end, 1) === d) last.end = d;
    else runs.push({ start: d, end: d });
  }
  return runs;
}

export function eventsOf(e: NewEvent): { value: string; reminder: string | null }[] {
  return runsOf(e.days).map(({ start, end }) => {
    const value = e.time ? `${start}T${e.time.start}/${end}T${e.time.end}` : end > start ? `${start}/${end}` : start;
    if (e.remindMinutesBefore == null) return { value, reminder: null };
    const [y, m, d] = start.split('-').map(Number), [h, mi] = (e.time?.start ?? ALL_DAY_REMINDER_AT).split(':').map(Number);
    const at = new Date(y, m - 1, d, h, mi - e.remindMinutesBefore);
    const time = `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
    return { value, reminder: `@${dayKey(at)} ${time} ⏰` };
  });
}

export const MIN_BLOCK_MINUTES = 30;
export const minutesOf = (hm: string): number => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));
/** an event's place in a week drawn by the hour: `day` of the week, `from`/`to` minutes into it, `col` of `cols` side by side */
export interface Block<T> { readonly row: Planned<T>; readonly day: number; readonly from: number; readonly to: number; readonly col: number; readonly cols: number }

export function weekLayout<T>(planned: readonly Planned<T>[], week: readonly string[]): { top: Planned<T>[]; blocks: Block<T>[] } {
  const top: Planned<T>[] = [];
  const timed: { row: Planned<T>; day: number; from: number; to: number }[] = [];
  for (const p of planned) {
    if (p.span.end < week[0] || p.span.start > week[week.length - 1]) continue;
    if (!p.hours || p.span.end > p.span.start) { top.push(p); continue; }
    const from = minutesOf(p.hours.start);
    timed.push({ row: p, day: week.indexOf(p.span.start), from, to: Math.max(minutesOf(p.hours.end), from + MIN_BLOCK_MINUTES) });
  }
  timed.sort((a, b) => a.day - b.day || a.from - b.from || b.to - a.to);
  const blocks: Block<T>[] = [];
  let cluster: { b: (typeof timed)[number]; col: number }[] = [], ends: number[] = [], reach = -1, day = -1;
  const close = () => { for (const { b, col } of cluster) blocks.push({ ...b, col, cols: ends.length }); cluster = []; ends = []; };
  for (const b of timed) {
    if (b.day !== day || b.from >= reach) { close(); day = b.day; reach = -1; }
    const free = ends.findIndex((end) => end <= b.from);
    const col = free < 0 ? ends.length : free;
    ends[col] = b.to;
    reach = Math.max(reach, b.to);
    cluster.push({ b, col });
  }
  close();
  return { top, blocks };
}
