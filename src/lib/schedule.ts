import type { Note } from './notes.svelte';
import { asList, defaultDb, parseDb, serializeDb, spanOf, tagColor, type Span } from './database';

/** a database whose rows have a day: the Daily calendar draws those rows and adds new ones to it */
export interface ScheduleSource { readonly id: string; readonly date: string; readonly status?: string }
export interface Planned<T> { readonly row: T; readonly span: Span; readonly tag?: string }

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
    return [{ row, span, ...(status ? { tag: tagColor(status) } : {}) }];
  });
}

export const scheduleBody = (): string =>
  `# ${SCHEDULE_NAME}\n\n\`\`\`database\n${serializeDb({ ...defaultDb(), title: SCHEDULE_NAME, view: 'calendar', dateBy: 'Due' })}\n\`\`\`\n`;
