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

export interface NewEvent { readonly name: string; readonly days: readonly string[]; readonly time?: Hours; readonly remindMinutesBefore?: number | null }

const ALL_DAY_REMINDER_AT = '09:00';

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
