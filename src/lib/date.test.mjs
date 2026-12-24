import assert from 'node:assert/strict';
import MarkdownIt from 'markdown-it';
import reminderCases from './reminderCases.json' with { type: 'json' };
import { isoDay, dayFrom, daysFrom, dateLabel, setDayFormat, typedDay, dayChoices, dateMarkdown,
  shiftDays, shiftMonths, monthGrid, weekdayNames, remindersIn, remindChoices, remindTime, chipLabel } from './date.ts';

// a fixed "now", late enough in the day that a UTC-based answer would land on the next date
const now = new Date(2026, 8, 24, 23, 30); // 2026-09-24, local

assert.equal(isoDay(now), '2026-09-24', 'the local day, not the UTC one');
assert.equal(dayFrom(0, now), '2026-09-24');
assert.equal(dayFrom(-1, now), '2026-09-23');
assert.equal(dayFrom(1, now), '2026-09-25');
assert.equal(dayFrom(-24, now), '2026-08-31', 'stepping back over a month boundary');

assert.equal(daysFrom('2026-09-24', now), 0);
assert.equal(daysFrom('2026-09-23', now), -1);
assert.equal(daysFrom('2026-09-25', now), 1);
assert.equal(daysFrom('2026-10-01', now), 7);
assert.equal(daysFrom('not a date', now), null);
assert.equal(daysFrom('2026-02-31', now), null, 'a day that does not exist is not a day');

// the same stored day reads differently as the days pass — the whole point of storing the day
const written = '2026-09-24';
assert.equal(dateLabel(written, now, 'en'), 'today');
assert.equal(dateLabel(written, new Date(2026, 8, 25, 9, 0), 'en'), 'yesterday');
assert.equal(dateLabel(written, new Date(2026, 8, 23, 9, 0), 'en'), 'tomorrow');
assert.equal(dateLabel(written, new Date(2026, 8, 26, 9, 0), 'en'), '2026.09.24', 'further out: the date');
setDayFormat('dashes');
assert.equal(dateLabel(written, new Date(2026, 8, 26, 9, 0), 'en'), '2026-09-24', 'the date with dashes, when Settings says so');
assert.equal(dateLabel(written, now, 'en'), 'today', 'a day beside today still reads as a word');
setDayFormat('dots');

assert.equal(typedDay('2026-09-24'), '2026-09-24');
assert.equal(typedDay('2026.9.4'), '2026-09-04', 'dots and single digits');
assert.equal(typedDay('2026/09/24'), '2026-09-24');
assert.equal(typedDay('2026-13-01'), null);
assert.equal(typedDay('hello'), null);

const isos = (q, at = now, loc = 'en') => dayChoices(q, at, loc).map((d) => d.iso);
assert.deepEqual(isos(''), ['2026-09-24', '2026-09-23', '2026-09-25'], 'today first');
assert.deepEqual(isos('yes'), ['2026-09-23'], 'the English name');
assert.deepEqual(isos('어제', now, 'ko'), ['2026-09-23'], "the reader's own language");
assert.deepEqual(isos('yes', now, 'ko'), ['2026-09-23'], 'the English name works in any language');
assert.deepEqual(isos('2026-09-25'), ['2026-09-25'], 'a day typed out that is also on the list, once');
assert.deepEqual(isos('2001-01-01'), ['2001-01-01'], 'a day typed out that is not');
assert.deepEqual(isos('zzz'), [], 'nothing matches, so the popup does not open');
assert.deepEqual(isos('a'), [], 'a name is not a day: the "a" inside "today" does not count');
assert.deepEqual(isos('day'), [], 'nor the end of one');
assert.deepEqual(isos('tom'), ['2026-09-25'], 'the start of a name does');
assert.deepEqual(isos('2026-09'), ['2026-09-24', '2026-09-23', '2026-09-25'], 'a date half typed out');
// a name typed in full is the day; only the start of one is not yet (Enter after "ask @Tom" is a new line)
const exact = (q, loc = 'en') => dayChoices(q, now, loc).filter((d) => d.exact).map((d) => d.iso);
assert.deepEqual(exact('today'), ['2026-09-24']);
assert.deepEqual(exact('Tomorrow'), ['2026-09-25']);
assert.deepEqual(exact('어제', 'ko'), ['2026-09-23']);
assert.deepEqual(exact('2026-09-25'), ['2026-09-25']);
assert.deepEqual(exact('2001-01-01'), ['2001-01-01']);
assert.deepEqual(exact('tom'), []);
assert.deepEqual(exact(''), []);

// --- the calendar grid ---

assert.equal(shiftDays('2026-09-24', 1), '2026-09-25');
assert.equal(shiftDays('2026-09-30', 1), '2026-10-01', 'over a month boundary');
assert.equal(shiftDays('2026-01-01', -1), '2025-12-31', 'over a year boundary');
assert.equal(shiftDays('2026-09-24', -7), '2026-09-17', 'a week up');

assert.equal(shiftMonths('2026-09-24', 1), '2026-10-24');
assert.equal(shiftMonths('2026-03-31', -1), '2026-02-28', 'clamped, not rolled into March');
assert.equal(shiftMonths('2024-03-31', -1), '2024-02-29', 'a leap February');
assert.equal(shiftMonths('2026-01-15', -1), '2025-12-15', 'back over a year boundary');

const grid = monthGrid('2026-09-24');
assert.equal(grid.length, 6, 'always six weeks, so the popup never changes height');
assert.ok(grid.every((w) => w.length === 7));
assert.ok(new Date(...grid[0][0].split('-').map((n, i) => (i === 1 ? +n - 1 : +n))).getDay() === 0, 'starts on a Sunday');
assert.ok(grid.flat().includes('2026-09-01') && grid.flat().includes('2026-09-30'), 'the whole month is in there');
assert.deepEqual(grid.flat(), [...new Set(grid.flat())], 'no day appears twice');
assert.deepEqual(
  grid.flat(),
  grid.flat().map((_, i) => shiftDays(grid[0][0], i)),
  'the days run consecutively with no gap',
);
// a month that starts on a Sunday still gets its own six weeks, not a row of the month before
const may = monthGrid('2026-02-15');
assert.equal(may.length, 6);
assert.ok(may.flat().includes('2026-02-01') && may.flat().includes('2026-02-28'));

assert.deepEqual(weekdayNames('en'), ['S', 'M', 'T', 'W', 'T', 'F', 'S']);
assert.deepEqual(weekdayNames('ko'), ['일', '월', '화', '수', '목', '금', '토']);

// the markdown rule, against a real markdown-it: what becomes a chip on the way back in
const md = new MarkdownIt();
dateMarkdown(md);
const html = (src) => md.render(src);

assert.match(html('마감 @2026-09-24 입니다'), /<span data-date="2026-09-24">/, 'a date mid-sentence');
assert.match(html('@2026-09-24'), /<span data-date="2026-09-24">/, 'a date on its own');
assert.match(html('(@2026-09-24)'), /<span data-date="2026-09-24">/, 'a date in brackets');

assert.match(html('**@2026-09-24**'), /<strong><span data-date="2026-09-24">/, 'a date in bold (it read back as text)');
assert.match(html('~~@2026-09-24 09:00 ⏰~~'), /<s><span data-date="2026-09-24"/, 'a reminder struck through');
assert.match(html('마감@2026-09-24'), /<span data-date="2026-09-24">/, 'a date right after a Korean word');
assert.doesNotMatch(html('write to compensation@toss.im'), /data-date/, 'an address is not a date');
assert.doesNotMatch(html('2026@2026-09-24'), /data-date/, 'an @ inside a word is not a date');
assert.doesNotMatch(html('@2026-13-01'), /data-date/, 'a month that does not exist');
assert.doesNotMatch(html('@2026-09-240'), /data-date/, 'a longer run of digits is not a date');
assert.doesNotMatch(html('@today'), /data-date/, 'only the stored form is a date; the word is not');

console.log('DATE_OK');

// when a note was last written, as the phone's list shows it
{
  const { editedLabel } = await import('./date.ts');
  const at = (d) => d.getTime();
  assert.equal(editedLabel(0, now, 'en'), '');
  assert.equal(editedLabel(at(new Date(2026, 8, 24, 23, 29, 40)), now, 'en'), 'now');
  assert.equal(editedLabel(at(new Date(2026, 8, 24, 23, 5)), now, 'en'), '25 min. ago');
  assert.equal(editedLabel(at(new Date(2026, 8, 24, 9, 0)), now, 'en'), '14 hr. ago');
  assert.equal(editedLabel(at(new Date(2026, 8, 23, 23, 50)), now, 'en'), 'yesterday');
  assert.equal(editedLabel(at(new Date(2026, 2, 3)), now, 'en'), 'Mar 3');
  assert.equal(editedLabel(at(new Date(2025, 2, 3)), now, 'en'), 'Mar 3, 2025');
}

// @remind: a reminder written as `@day HH:MM ⏰`, read back as one; the rings a note holds
{
  const md = new MarkdownIt();
  md.use(dateMarkdown);
  assert.match(md.renderInline('call @2026-09-25 09:00 ⏰ back'), /data-date="2026-09-25" data-time="09:00" data-remind=""/);
  // a time with no clock is a day and words, as before
  assert.match(md.renderInline('at @2026-09-25 09:00 sharp'), /<span data-date="2026-09-25">[^<]*<\/span> 09:00 sharp/);
  assert.match(md.renderInline('@2026-09-25 25:00 ⏰'), /<span data-date="2026-09-25">[^<]*<\/span> 25:00 ⏰/);

  const rs = remindersIn('# T\n\n- [ ] call Bo @2026-09-25 09:30 ⏰\n- [x] done @2026-09-25 10:00 ⏰\n```\n@2026-09-25 11:00 ⏰\n```\n> ## 회의 @2026-09-26 14:00 ⏰ 준비');
  assert.deepEqual(rs.map((r) => [r.day, r.time, r.line]), [['2026-09-25', '09:30', 'call Bo'], ['2026-09-26', '14:00', '회의 준비']]);
  assert.equal(rs[0].at, new Date(2026, 8, 25, 9, 30).getTime(), 'rung at the local time');
  for (const { body, reminders } of reminderCases) assert.deepEqual(remindersIn(body).map((r) => [r.day, r.time, r.line]), reminders, body);

  assert.equal(remindTime('2026-09-25', now), '09:00');
  assert.equal(remindTime('2026-09-24', new Date(2026, 8, 24, 14, 10)), '15:00', 'today: the next whole hour');
  assert.equal(remindTime('2026-09-24', now), '23:59', 'late tonight: still today');
  assert.equal(remindChoices('tom', now), null, 'only after "remind"');
  const c = remindChoices('remind', now);
  assert.equal(c[0].exact, true, 'a bare @remind: ↩ takes the first');
  assert.ok(c.every((d) => d.remind));
  assert.deepEqual(remindChoices('remind2026-10-01', now).map((d) => [d.iso, d.time]), [['2026-10-01', '09:00']]);
  assert.equal(chipLabel({ date: '2026-09-25', time: '09:00', remind: true }, now, 'en'), '⏰ tomorrow 09:00');
}
