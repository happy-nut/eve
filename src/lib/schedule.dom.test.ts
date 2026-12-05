import { test, expect } from 'vitest';
import { eventsOf, pickDay, plannedIn, scheduleBody, sourceOf, weekLayout } from './schedule';
import { hoursOf } from './database';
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

test('days picked one by one become one event for each run of days in a row', () => {
  const made = eventsOf({ name: 'Trip', days: ['2026-12-11', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-31', '2027-01-01'] });
  expect(made.map((m) => m.value)).toEqual(['2026-12-03/2026-12-05', '2026-12-11', '2026-12-31/2027-01-01']);
  expect(made.every((m) => m.reminder === null)).toBe(true);
});

test('an event with hours keeps them in its date, and is planned on its days the same', () => {
  const [one, two] = eventsOf({ name: 'Dentist', days: ['2026-12-09', '2026-12-10'], time: { start: '09:30', end: '10:15' } });
  expect(one.value).toBe('2026-12-09T09:30/2026-12-10T10:15');
  expect(two).toBeUndefined();
  expect(hoursOf(one.value)).toEqual({ start: '09:30', end: '10:15' });
  expect(hoursOf('2026-12-09')).toBeNull();
  const planned = plannedIn([sourceOf(work)!], [{ id: 'a', parent: 'w', deleted: false, props: { Start: one.value } }]);
  expect(planned.map((p) => [p.span.start, p.span.end, p.hours?.start])).toEqual([['2026-12-09', '2026-12-10', '09:30']]);
});

test('a reminder rings before the start of each event: at its hour, or at 9:00 on a day without one', () => {
  expect(eventsOf({ name: 'Call', days: ['2026-12-09'], time: { start: '09:30', end: '10:00' }, remindMinutesBefore: 10 }).map((m) => m.reminder))
    .toEqual(['@2026-12-09 09:20 ⏰']);
  expect(eventsOf({ name: 'Trip', days: ['2026-12-01', '2026-12-03', '2026-12-04'], remindMinutesBefore: 0 }).map((m) => m.reminder))
    .toEqual(['@2026-12-01 09:00 ⏰', '@2026-12-03 09:00 ⏰']);
  expect(eventsOf({ name: 'Rent', days: ['2026-12-01'], time: { start: '00:10', end: '01:00' }, remindMinutesBefore: 1440 }).map((m) => m.reminder))
    .toEqual(['@2026-11-30 00:10 ⏰']);
});

test('a week by the hour: one day with hours is a block at its hours, side by side with the ones it overlaps; days without hours, or many days, go along the top', () => {
  const week = ['2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12'];
  const rows = [
    ['standup', '2026-12-07T09:30/2026-12-07T10:00'],
    ['review', '2026-12-07T09:45/2026-12-07T11:00'],
    ['lunch', '2026-12-07T12:00/2026-12-07T13:00'],
    ['call', '2026-12-07T10:30/2026-12-07T10:30'],
    ['trip', '2026-12-08/2026-12-09'],
    ['late', '2026-12-08T22:00/2026-12-09T01:00'],
    ['dentist', '2026-12-10'],
    ['away', '2026-12-20T09:00/2026-12-20T10:00'],
  ].map(([id, Start]) => ({ id, parent: 'w', deleted: false, props: { Start } }));
  const { top, blocks } = weekLayout(plannedIn([sourceOf(work)!], rows), week);
  const at = Object.fromEntries(blocks.map((b) => [b.row.row.id, [b.day, b.from, b.to, b.col, b.cols]]));
  expect(at).toEqual({
    standup: [1, 570, 600, 0, 2],
    review: [1, 585, 660, 1, 2],
    call: [1, 630, 660, 0, 2],
    lunch: [1, 720, 780, 0, 1],
  });
  expect(top.map((p) => p.row.id).sort()).toEqual(['dentist', 'late', 'trip']);
});

test('days are picked as a first day and a last: two taps make 4 to 17, across months too; a modifier adds or takes out one day', () => {
  let p = pickDay({ days: ['2026-12-05'], from: null }, '2026-12-04');
  expect(p).toEqual({ days: ['2026-12-04'], from: '2026-12-04' });
  p = pickDay(p, '2026-12-17');
  expect([p.days.length, p.days[0], p.days.at(-1), p.from]).toEqual([14, '2026-12-04', '2026-12-17', null]);
  expect(pickDay(pickDay(p, '2027-01-03'), '2026-12-28').days).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']);
  expect(pickDay(pickDay(p, '2026-12-20'), '2026-12-20')).toEqual({ days: ['2026-12-20'], from: null });
  const two = pickDay(p, '2026-12-24', true);
  expect([two.days.length, two.days.includes('2026-12-24'), two.from]).toEqual([15, true, null]);
  expect(pickDay(two, '2026-12-24', true).days.length).toBe(14);
});
