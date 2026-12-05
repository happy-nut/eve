import { test, expect } from 'vitest';
import { monthsOver, outline, timelineDays } from './timeline';
import type { Span } from './database';

type Task = { id: string; parent?: string; span?: Span };
const at = (start: string, end = start): Span => ({ start, end });
const lines = (tasks: Task[], folded: string[] = []) =>
  outline(tasks, (t) => t.id, (t) => t.parent ?? null, (t) => t.span ?? null, new Set(folded));

test('a work breakdown: each task under its parent in the given order, a parent carrying the days of everything under it', () => {
  const tasks: Task[] = [
    { id: 'build', span: at('2026-12-07', '2026-12-09') },
    { id: 'design' },
    { id: 'api', parent: 'build', span: at('2026-12-10', '2026-12-14') },
    { id: 'sketch', parent: 'design', span: at('2026-12-01', '2026-12-02') },
    { id: 'db', parent: 'api', span: at('2026-12-15', '2026-12-18') },
    { id: 'review', parent: 'design' },
  ];
  expect(lines(tasks).map((l) => [l.row.id, l.depth, l.kids])).toEqual([
    ['build', 0, 1], ['api', 1, 1], ['db', 2, 0], ['design', 0, 2], ['sketch', 1, 0], ['review', 1, 0],
  ]);
  const by = Object.fromEntries(lines(tasks).map((l) => [l.row.id, l]));
  expect(by.build.under).toEqual(at('2026-12-10', '2026-12-18'));
  expect(by.design.under).toEqual(at('2026-12-01', '2026-12-02'));
  expect(by.db.under).toBeNull();
});

test('a folded task hides what is under it and still spans it; a parent not in the list, itself, or a loop leaves a task at the top', () => {
  const tasks: Task[] = [
    { id: 'a', span: at('2026-12-01') },
    { id: 'b', parent: 'a', span: at('2026-12-05') },
    { id: 'c', parent: 'b', span: at('2026-12-09') },
    { id: 'gone', parent: 'nowhere' },
    { id: 'me', parent: 'me' },
    { id: 'x', parent: 'y' },
    { id: 'y', parent: 'x' },
  ];
  const folded = lines(tasks, ['b']);
  expect(folded.map((l) => l.row.id)).toEqual(['a', 'b', 'gone', 'me', 'x', 'y']);
  expect(folded.find((l) => l.row.id === 'b')!.under).toEqual(at('2026-12-09'));
  expect(folded.find((l) => l.row.id === 'a')!.under).toEqual(at('2026-12-05', '2026-12-09'));
  expect(lines(tasks).filter((l) => l.row.id === 'x' || l.row.id === 'y').map((l) => [l.row.id, l.depth])).toEqual([['x', 0], ['y', 1]]);
});

test('the days laid out run from a week before the first task (or today) to five weeks after the last', () => {
  const days = timelineDays([at('2026-12-10', '2026-12-20'), null], '2026-12-05');
  expect(days[0]).toBe('2026-11-28');
  expect(days.at(-1)).toBe('2027-01-24');
  expect(new Set(days).size).toBe(days.length);
  expect(monthsOver(days)).toEqual([
    { month: '2026-11', at: 0, days: 3 }, { month: '2026-12', at: 3, days: 31 }, { month: '2027-01', at: 34, days: 24 },
  ]);
});
