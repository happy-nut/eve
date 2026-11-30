import { test, expect } from 'vitest';
import { plannedIn, scheduleBody, sourceOf } from './schedule';
import type { PropValue } from './notes.svelte';

const db = (schema: object) => `# Work\n\n\`\`\`database\n${JSON.stringify(schema)}\n\`\`\`\n`;
const work = { id: 'w', body: db({ title: 'Work', props: [{ name: 'Status', type: 'select', options: ['Done'] }, { name: 'Due', type: 'date' }, { name: 'Start', type: 'date' }], view: 'table', dateBy: 'Start' }) };

test('a database with a date is a schedule: its calendar date, or its first, and its Select for colours', () => {
  expect(sourceOf(work)).toEqual({ id: 'w', date: 'Start', status: 'Status' });
  expect(sourceOf({ id: 'x', body: db({ title: 'X', props: [{ name: 'When', type: 'date' }], view: 'table' }) })).toEqual({ id: 'x', date: 'When' });
  expect(sourceOf({ id: 'y', body: db({ title: 'Y', props: [{ name: 'Status', type: 'select' }], view: 'table' }) })).toBeNull();
  expect(sourceOf({ id: 'z', body: '# Plain\n\ntext\n' })).toBeNull();
});

test("a schedule's rows with a day or a span are planned, coloured by their Status; others, gone ones and other pages' are not", () => {
  const rows: { id: string; parent: string; deleted: boolean; props: Record<string, PropValue> }[] = [
    { id: 'a', parent: 'w', deleted: false, props: { Start: '2026-12-03/2026-12-05', Status: 'Done' } },
    { id: 'b', parent: 'w', deleted: false, props: { Start: '2026-12-09' } },
    { id: 'c', parent: 'w', deleted: false, props: { Due: '2026-12-09' } },
    { id: 'd', parent: 'w', deleted: true, props: { Start: '2026-12-09' } },
    { id: 'e', parent: 'other', deleted: false, props: { Start: '2026-12-09' } },
  ];
  const planned = plannedIn([sourceOf(work)!], rows);
  expect(planned.map((p) => [p.row.id, p.span.start, p.span.end])).toEqual([['a', '2026-12-03', '2026-12-05'], ['b', '2026-12-09', '2026-12-09']]);
  expect(planned[0].tag).toBeTruthy();
  expect(planned[1].tag).toBeUndefined();
});

test('a new Schedule page is a database shown as a calendar by Due', () => {
  expect(sourceOf({ id: 's', body: scheduleBody() })).toEqual({ id: 's', date: 'Due', status: 'Status' });
  expect(scheduleBody()).toMatch(/^# Schedule\n/);
});
