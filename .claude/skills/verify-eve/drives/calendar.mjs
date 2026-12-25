const pad = (n) => String(n).padStart(2, '0');
const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const plus = (days, months = 0) => { const t = new Date(); return new Date(t.getFullYear(), t.getMonth() + months, t.getDate() + days); };
const seededDay = () => { const t = new Date(); return new Date(t.getFullYear(), t.getMonth(), t.getDate() <= 14 ? 27 : 3); };

export const notes = {
  a: '# Plan\n\nFirst line.\n',
  b: `---\nid: b\nupdated: ${Date.now() - 3600_000}\ndeleted: false\norder: 1\nparent: a\n---\n# Groceries\n\nmilk\n`,
  c: '# Reading list\n\nA book.\n',
  [`daily-${key(seededDay())}`]: `# ${key(seededDay())}\n\nDentist booked.\n`,
};

const cursor = (t) => t.page.evaluate(() => document.querySelector('.calendar .day.cursor .num')?.textContent);
const monthShown = (t) => t.page.evaluate(() => document.querySelector('.calendar .month')?.textContent);
const monthOf = (t, d) => t.page.evaluate(([y, m]) => new Date(y, m, 1).toLocaleDateString(undefined, { year: 'numeric', month: 'long' }), [d.getFullYear(), d.getMonth()]);
const at = async (t, d) => (await cursor(t)) === String(d.getDate()) && (await monthShown(t)) === (await monthOf(t, d));
const lineOf = (t, d) => t.page.evaluate((n) => {
  const day = [...document.querySelectorAll('.calendar .day:not(.out)')].find((c) => c.querySelector('.num').textContent === n);
  return day?.querySelector('.line')?.textContent ?? '';
}, String(d.getDate()));
const dialog = (t) => t.page.evaluate(() => document.querySelector('.box[role="dialog"]')?.textContent ?? '');

export default async (t) => {
  const today = plus(0), tomorrow = plus(1);
  const nextMonth = new Date(today.getFullYear(), today.getMonth() + 1, 1);

  await t.key(`${t.mod}+Comma`);
  await t.page.locator(':has(> .label:has-text("Daily notes")) input.switch').first().click();
  await t.shot('settings-switch');
  await t.key('Escape');
  await t.ok('daily-on', () => t.page.evaluate(() => (() => { const r = document.querySelector('aside [data-row]'); return r && ((r) => ((r.querySelector('.ico-slot') ? '' : r.closest('.note-row')?.querySelector('.ico-slot')?.textContent ?? '') + r.textContent).replace(/\s+/g, ' ').trim())(r); })() === '🗓️ Daily notes'),
    'the sidebar list starts with a 🗓️ Daily notes row');
  await t.shot('daily-row', 'aside');

  await t.click('aside [data-row]:has-text("Daily")');
  await t.ok('calendar-open', () => t.page.evaluate(() => !!document.querySelector('.calendar .day.today.cursor')
    && document.activeElement?.matches('aside [data-row].active') && !document.querySelector('.tiptap')),
  "a click on the row shows the month in the note's place with today ringed, the keyboard staying on the row");
  await t.key('Enter');
  await t.ok('calendar-open', async () => (await t.page.evaluate(() => {
    const c = document.querySelector('.calendar .day.today.cursor');
    return !!c && document.activeElement === c;
  })) && at(t, today), 'Enter on the row puts the keyboard on today');
  await t.shot('calendar-open');

  const grid = () => t.page.evaluate(() => ({ month: document.querySelector('.calendar .month')?.textContent, days: [...document.querySelectorAll('.calendar .day')].map((d) => d.dataset.day), cursor: document.querySelector('.calendar .day.cursor')?.dataset.day }));
  // a day already shown, greyed, leaves the month where it is: only one off the grid turns it
  const arrow = async (name, d, what) => {
    const was = await grid();
    const month = was.days.includes(key(d)) ? was.month : await monthOf(t, d);
    await t.key(name);
    await t.ok('calendar-keys', async () => { const g = await grid(); return g.cursor === key(d) && g.month === month; }, what);
  };
  await arrow('ArrowRight', plus(1), '→ moves the cursor one day on');
  await arrow('ArrowDown', plus(8), '↓ moves the cursor a week on');
  await arrow('ArrowLeft', plus(7), '← moves the cursor one day back');
  await arrow('ArrowUp', plus(0), '↑ moves the cursor a week back');
  // the arrows can leave the cursor on a greyed day, and ⌘→ goes on from the month shown
  await t.click('.calendar button.today-btn');
  await t.key(`${t.mod}+ArrowRight`);
  await t.ok('calendar-keys', async () => (await monthShown(t)) === (await monthOf(t, nextMonth)), '⌘→ shows the next month');
  await t.shot('next-month');
  await t.click('.calendar button.today-btn');
  await t.ok('calendar-keys', async () => (await at(t, today)) && t.page.evaluate(() => document.activeElement?.matches('.day.today.cursor')),
    'Today comes back to this month with the keyboard on today');

  const first = await grid(), firstOfNext = key(nextMonth);
  while ((await grid()).cursor !== firstOfNext) await t.key('ArrowRight');
  await t.ok('calendar-steady', async () => { const g = await grid(); return g.month === first.month && g.days.join() === first.days.join(); },
    "→ from this month's last day onto the 1st of the next, already shown greyed in the last row, leaves the month where it is");
  await t.shot('next-first-steady');
  for (let g = await grid(); first.days.includes(g.cursor); g = await grid()) await t.key('ArrowRight');
  await t.ok('calendar-steady', async () => (await grid()).month === (await monthOf(t, nextMonth)), 'only a step past the shown days turns to the next month');
  await t.click('.calendar button.today-btn');

  const on = (n) => key(new Date(today.getFullYear(), today.getMonth(), n));
  const planned = (title) => t.page.evaluate((title) => {
    const bars = [...document.querySelectorAll('.calendar .ev')].filter((b) => b.textContent.trim() === title).map((b) => b.getBoundingClientRect());
    return [...document.querySelectorAll('.calendar .day[data-day]')].filter((d) => {
      const r = d.getBoundingClientRect(), mid = r.left + r.width / 2;
      return bars.some((b) => b.left < mid && mid < b.right && b.top >= r.top && b.bottom <= r.bottom);
    }).map((d) => d.dataset.day);
  }, title);
  const fileOf = (title) => t.page.evaluate((title) => {
    for (let i = 0; i < localStorage.length; i++) { const v = localStorage.getItem(localStorage.key(i)); if (new RegExp(`^# ${title}$`, 'm').test(v)) return v; }
    return '';
  }, title);
  await t.page.hover(`.calendar .day[data-day="${on(10)}"]`);
  await t.click(`.calendar .day-add[aria-label="New event on ${on(10)}"]`);
  await t.page.waitForSelector('.event-sheet .ename', { timeout: 3000 }).catch(() => {});
  await t.type('Dentist');
  await t.key('Enter');
  await t.ok('calendar-event', async () => (await planned('Dentist')).join() === on(10) && new RegExp(`^Due: ${on(10)}$`, 'm').test(await fileOf('Dentist'))
    && /```database/.test(await fileOf('Schedule')) && !(await t.page.$('.card-page')),
  "a day's + and a name put Dentist on the 10th, a row of a new Schedule database, the calendar staying open");
  const mid = async (n) => { const b = await t.page.locator(`.calendar .day[data-day="${on(n)}"]`).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  const a = await mid(11), b = await mid(12);
  await t.page.mouse.move(a.x, a.y); await t.page.mouse.down();
  await t.page.mouse.move((a.x + b.x) / 2, a.y, { steps: 4 }); await t.page.mouse.move(b.x, b.y, { steps: 4 });
  await t.page.mouse.up();
  await t.page.waitForSelector('.event-sheet .ename', { timeout: 3000 }).catch(() => {});
  await t.type('Trip');
  await t.key('Enter');
  await t.ok('calendar-event', async () => (await planned('Trip')).join() === `${on(11)},${on(12)}` && new RegExp(`^Due: ${on(11)}/${on(12)}$`, 'm').test(await fileOf('Trip'))
    && !(await t.page.$('.card-page')), 'days 11 to 12 dragged across, then a name, put Trip over both, no day opened');
  await t.page.mouse.move(5, 5);
  await t.shot('calendar-events');
  await t.ok('calendar-event', () => t.page.evaluate(() => {
    const rows = [...document.querySelectorAll('aside [data-row]')].map((r) => r.textContent.trim());
    return rows.length > 0 && !rows.some((r) => r.includes('Schedule') || r.includes('Trip') || r.includes('Dentist'));
  }), 'the Schedule and its events are the calendar\'s own: neither is a page in the sidebar');
  await t.click('.calendar .ev:has-text("Trip")');
  await t.page.waitForSelector('.card-page .tiptap');
  await t.ok('calendar-event', () => t.page.evaluate(() => document.querySelector('.card-page .tiptap h1')?.textContent === 'Trip' && !!document.querySelector('.calendar')),
    "a click on Trip's bar opens it in a card over the calendar");
  await t.page.locator('.card-page .tiptap').press('ControlOrMeta+ArrowDown');
  await t.type('Pack the tent');
  await t.shot('calendar-event-card');
  await t.key('Escape');
  await t.ok('calendar-event', async () => !(await t.page.$('.card-page')) && !!(await t.page.$('.calendar')) && /Pack the tent/.test(await fileOf('Trip')),
    'what is written in the card is in Trip, and Esc puts the card away, the calendar where it was');
  await t.click('.calendar button.today-btn');

  const [p1, p2, p3] = today.getDate() < 12 ? [15, 17, 20] : [3, 5, 8];
  await t.click('.calendar button.add-event');
  await t.page.waitForSelector('.event-sheet .ename', { timeout: 3000 });
  await t.type('Standup');
  const sheetDay = async (n) => { const b = await t.page.locator(`.event-sheet .eday[data-day="${on(n)}"]`).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  const selected = () => t.page.evaluate(() => [...document.querySelectorAll('.event-sheet .eday.on')].map((d) => d.dataset.day).join());
  const how = () => t.page.evaluate(() => document.querySelector('.event-sheet .how')?.textContent);
  await t.ok('calendar-event-sheet', async () => (await selected()) === key(today) && (await how()) === 'Tap the first day, then the last',
    'Event opens a sheet on the day the cursor is on, saying to tap the first day, then the last');
  await t.click(`.event-sheet .eday[data-day="${on(p1)}"]`);
  await t.ok('calendar-event-sheet', async () => (await selected()) === on(p1) && (await how()) === 'Now tap the last day', 'a tap on a first day picks it alone and asks for the last');
  await t.click(`.event-sheet .eday[data-day="${on(p3)}"]`);
  await t.ok('calendar-event-sheet', async () => (await selected()).split(',').length === p3 - p1 + 1 && (await selected()).startsWith(on(p1)) && (await selected()).endsWith(on(p3))
    && (await t.page.evaluate(() => document.querySelector('.event-sheet .actions .primary')?.textContent)) === 'Add',
  'a tap on the last day picks every day from the first to it, one event');
  const s1 = await sheetDay(p1), s2 = await sheetDay(p2);
  await t.page.mouse.move(s1.x, s1.y); await t.page.mouse.down();
  await t.page.mouse.move(s2.x, s2.y, { steps: 5 }); await t.page.mouse.up();
  await t.page.click(`.event-sheet .eday[data-day="${on(p3)}"]`, { modifiers: ['Meta'] });
  await t.ok('calendar-event-sheet', async () => (await selected()) === [on(p1), on(p1 + 1), on(p2), on(p3)].join(),
    'a drag across three days picks them instead, and a ⌘-click puts a fourth day in on its own');
  await t.click('.event-sheet input.switch');
  await t.page.fill('.event-sheet input[aria-label="Starts"]', '09:30');
  await t.page.fill('.event-sheet input[aria-label="Ends"]', '10:00');
  await t.click('.event-sheet button[aria-label="Remind"]');
  await t.click('[role="option"]:has-text("10 minutes before")');
  await t.shot('event-sheet');
  await t.ok('calendar-event-sheet', () => t.page.evaluate(() => document.querySelector('.event-sheet .actions .primary')?.textContent === 'Add 2 events'),
    'two runs of days read Add 2 events');
  await t.click('.event-sheet .actions .primary');
  const standups = () => t.page.evaluate(() => {
    const out = [];
    for (let i = 0; i < localStorage.length; i++) { const v = localStorage.getItem(localStorage.key(i)); if (/^# Standup$/m.test(v)) out.push(v); }
    return out.map((v) => `${/^Due: (.*)$/m.exec(v)?.[1]} ${/@\S+ \S+ ⏰/.exec(v)?.[0] ?? ''}`).sort();
  });
  await t.ok('calendar-event-sheet', async () => (await standups()).join('|') === `${on(p1)}T09:30/${on(p2)}T10:00 @${on(p1)} 09:20 ⏰|${on(p3)}T09:30/${on(p3)}T10:00 @${on(p3)} 09:20 ⏰`
    && !(await t.page.$('.event-sheet')),
  'Add made one Standup over three days and one on a fourth, 9:30 to 10:00, each with a reminder at 9:20 in its page');
  // an event's time is said where it starts: a piece carried into the next week has its name only
  const shown = (await grid()).days, week = (n) => Math.floor(shown.indexOf(on(n)) / 7);
  const carried = [p1 + 1, p2].filter((n) => week(n) !== week(p1)).map(on);
  await t.ok('calendar-event-sheet', async () => (await planned('09:30Standup')).join() === [p1, p1 + 1, p2, p3].map(on).filter((d) => !carried.includes(d)).join()
    && (await planned('Standup')).join() === carried.join(),
    'the bars read 09:30 Standup over those days');
  await t.shot('event-hours');

  await t.click('.calendar button.shown');
  await t.click('.menu button[role="menuitem"]:has-text("Schedule")');
  await t.ok('calendar-shown', async () => (await t.page.$$('.calendar .ev')).length === 0,
    'Schedule unticked under Schedules shown here takes its bars off the calendar');
  await t.click('.calendar button.shown');
  await t.click('.menu button[role="menuitem"]:has-text("Schedule")');
  await t.ok('calendar-shown', async () => (await planned('Dentist')).join() === on(10), 'ticked again, they are back');

  await t.click('.calendar .views button:has-text("Week")');
  const day = await t.page.evaluate(() => document.querySelector('.wk .wday.cursor')?.dataset.day);
  await t.ok('calendar-week', async () => (await t.page.$$('.wk .wday')).length === 7 && !!day && (await t.page.$$('.wk .col')).length === 7,
    'Week shows seven days by the hour, the cursor on one of them');
  await t.page.evaluate(() => { const h = document.querySelector('.wk .hours'); h.scrollTop = h.scrollHeight * (12 / 24); });
  const col = await t.page.evaluate((d) => { const r = document.querySelector(`.wk .col[data-day="${d}"]`).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y, h: r.height }; }, day);
  await t.page.mouse.move(col.x, col.y + col.h * (14 / 24) + 4);
  await t.page.mouse.down();
  await t.page.mouse.move(col.x, col.y + col.h * (14.75 / 24), { steps: 5 });
  await t.page.mouse.up();
  await t.page.locator('.event-sheet .ename').waitFor();
  await t.ok('calendar-week', () => t.page.evaluate((d) => document.querySelector('.event-sheet input[aria-label="Starts"]')?.value === '14:00'
    && document.querySelector('.event-sheet input[aria-label="Ends"]')?.value === '15:00' && !document.querySelector('.event-sheet input.switch').checked
    && document.querySelector('.event-sheet .eday.on')?.dataset.day === d, day),
  'a drag down a day from 14:00 to 15:00 opens the New event sheet on that day at those hours');
  await t.type('Focus');
  await t.key('Enter');
  await t.page.locator('.wk .block:has-text("Focus")').waitFor();
  await t.ok('calendar-week', () => t.page.evaluate((d) => {
    const b = document.querySelector(`.wk .col[data-day="${d}"] .block`), col = b?.parentElement.getBoundingClientRect(), r = b?.getBoundingClientRect();
    return b?.textContent === '14:00Focus' && Math.abs((r.top - col.top) / col.height * 24 - 14) < 0.1;
  }, day), 'Focus stands in that day at 14:00, as tall as its hour');
  await t.shot('week');
  await t.click('.wk .block:has-text("Focus")');
  await t.page.waitForSelector('.card-page .tiptap');
  await t.ok('calendar-week', () => t.page.evaluate(() => document.querySelector('.card-page .tiptap h1')?.textContent === 'Focus' && !!document.querySelector('.wk')), 'a click on it opens it in a card over the week');
  await t.key('Escape');
  await t.click('aside [data-row]:has-text("Daily")');
  await t.ok('calendar-week', async () => !!(await t.page.$('.wk')), 'the calendar opens again by the week');
  await t.click('.calendar .views button:has-text("Month")');

  await t.key('ArrowRight');
  await t.key('Enter');
  await t.ok('calendar-day', () => t.page.evaluate((k) => document.querySelector('.card-page .tiptap')?.textContent.startsWith(k), key(tomorrow)),
    "Enter on a day opens its note over the calendar, titled with that day's date");
  await t.type('Walked the dog');
  await t.shot('day-open');
  await t.key('Escape');
  await t.ok('calendar-day', async () => !(await t.page.$('.card-page')) && (await t.page.evaluate(() => document.querySelector('.calendar .day.cursor .line')?.textContent)) === 'Walked the dog'
    && (await t.page.evaluate((k) => localStorage.getItem(`eve.notes.daily-${k}`) ?? '', key(tomorrow))).includes('Walked the dog'),
  "after Esc the day's cell reads what was written, saved as that day's daily note");
  await t.shot('day-written');

  await t.click('.calendar button.tpl');
  await t.ok('calendar-template', () => t.page.evaluate(() => document.querySelector('.card-page')?.textContent.includes('{{date}} {{weekday}}')),
    'Template opens a page titled {{date}} {{weekday}}');
  await t.type('Mood: ');
  await t.shot('template');
  await t.key('Escape');

  await t.click('button[aria-label="New"]');
  await t.click('.menu button[role="menuitem"]:has-text("Today\'s daily note")');
  await t.ok('calendar-today', async () => !(await t.page.$('.calendar')) && !(await t.page.$('.card-page')) && (await t.markdown()).split('\n')[0] === `# ${key(today)} ${await t.page.evaluate(() => new Date().toLocaleDateString(undefined, { weekday: 'long' }))}`,
    "Today's daily note from the + menu opens today's note in the editor itself");
  await t.ok('calendar-template', async () => /\nMood:/.test(await t.markdown()), "today's new note starts with the template's line Mood:");
  await t.type('good');
  await t.shot('today-from-template');
  await t.wait(800);
  await t.click('aside [data-row]:has-text("Daily")');
  await t.click('.calendar button.today-btn');
  await t.ok('calendar-today', async () => (await lineOf(t, today)) === 'Mood:good', "back on the calendar, today's cell reads Mood:good");

  await t.page.click(`.calendar .day:not(.out):has(.num:text-is("${seededDay().getDate()}"))`, { button: 'right' });
  await t.click('.menu button[role="menuitem"]:has-text("Delete")');
  const when = await t.page.evaluate(([y, m, d]) => new Date(y, m, d).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }),
    [seededDay().getFullYear(), seededDay().getMonth(), seededDay().getDate()]);
  await t.ok('calendar-delete', async () => (await dialog(t)).includes(`Delete the note for ${when}?`), `a day's Delete asks "Delete the note for ${when}?"`);
  await t.shot('delete-question');
  await t.key('Enter');
  await t.ok('calendar-delete', async () => !(await t.page.$('.box[role="dialog"]')) && (await lineOf(t, seededDay())) === '', 'Delete takes the day\'s line away');
  await t.click('.calendar button.today-btn');
  await t.key('Backspace');
  const todayWhen = await t.page.evaluate(() => new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }));
  await t.ok('calendar-delete', async () => (await dialog(t)).includes(`Delete the note for ${todayWhen}?`), '⌫ on a day with a note asks the same question');
  await t.shot('backspace-question');
  await t.key('Escape');
  await t.ok('calendar-delete', async () => !(await t.page.$('.box[role="dialog"]')) && (await lineOf(t, today)) === 'Mood:good', 'Esc on the question keeps the day');

  await t.page.fill('.calendar input.name', 'Journal');
  await t.key('Enter');
  await t.ok('calendar-rename', () => t.page.evaluate(() => (() => { const r = document.querySelector('aside [data-row]'); return r && ((r) => ((r.querySelector('.ico-slot') ? '' : r.closest('.note-row')?.querySelector('.ico-slot')?.textContent ?? '') + r.textContent).replace(/\s+/g, ' ').trim())(r); })() === '🗓️ Journal'),
    'the name typed in the calendar head renames its sidebar row to 🗓️ Journal');
  await t.wait(800);
  await t.page.reload();
  await t.page.waitForSelector('.calendar', { timeout: 20000 });
  await t.ok('calendar-rename', async () => (await t.page.inputValue('.calendar input.name')) === 'Journal' && (await lineOf(t, today)) === 'Mood:good',
    'after a reload the calendar is still Journal, today still reads Mood:good');
  await t.shot('after-reload');

  await t.click('aside [data-row]:has-text("Plan")');
  await t.click('.tiptap p');
  await t.key('End');
  await t.key('Enter');
  await t.type('Call mum @tom');
  await t.ok('date-at', () => t.page.evaluate(([n, k]) => {
    const on = document.querySelector('.cal .cal-day.on');
    return on?.textContent.trim() === n && document.querySelector('.cal .cal-foot')?.textContent.includes(k);
  }, [String(tomorrow.getDate()), '내일']), '@tom shows a month with tomorrow chosen and 내일 under it');
  await t.shot('at-tomorrow');
  await t.key('ArrowRight');
  await t.ok('date-at', () => t.page.evaluate((n) => document.querySelector('.cal .cal-day.on')?.textContent.trim() === n, String(plus(2).getDate())), '→ chooses the day after');
  await t.key('Enter');
  const chipText = await t.page.evaluate(([y, m, d]) => `${y}.${m}.${d}`, [plus(2).getFullYear(), pad(plus(2).getMonth() + 1), pad(plus(2).getDate())]);
  await t.ok('date-at', async () => (await t.markdown()).includes(`Call mum @${key(plus(2))} `)
    && t.page.evaluate((c) => [...document.querySelectorAll('.tiptap .datechip')].some((e) => e.textContent.includes(c)), chipText),
  `Enter puts in a chip ${chipText}, saved as @${key(plus(2))}`);
  await t.shot('chip');

  await t.type('then Dentist @');
  await t.page.waitForSelector('.cal');
  const next = await t.page.locator('.cal .cal-step[aria-label="Next month"]').boundingBox();
  await t.page.mouse.click(next.x + next.width / 2, next.y + next.height / 2);
  await t.wait(300);
  await t.click('.cal .cal-day:not(.out) >> text="5"');
  const fifth = new Date(today.getFullYear(), today.getMonth() + 1, 5);
  await t.ok('date-at', async () => (await t.markdown()).includes(`Dentist @${key(fifth)}`), `a bare @, Next month and a click on 5 put in @${key(fifth)}`);
  await t.shot('picked-by-mouse');

  await t.click('.tiptap .datechip');
  await t.ok('date-chip', () => t.page.evaluate(() => [...document.querySelectorAll('.menu button[role="menuitem"]')].map((b) => b.textContent.trim()).includes('Remind me…')),
    'a click on a date chip opens a menu with Remind me…');
  await t.shot('chip-menu');
  await t.click('.menu button[role="menuitem"]:has-text("Remind me")');
  await t.page.waitForSelector('.box[role="dialog"] input');
  await t.page.fill('.box[role="dialog"] input', '09:30');
  await t.key('Enter');
  await t.ok('date-chip', async () => (await t.markdown()).includes(`@${key(plus(2))} 09:30 ⏰`), 'a time given to Remind me… makes the chip a reminder, saved with 09:30 ⏰');
  await t.click('.tiptap .datechip');
  await t.ok('date-chip', () => t.page.evaluate(() => {
    const items = [...document.querySelectorAll('.menu button[role="menuitem"]')].map((b) => b.textContent.trim());
    return items.includes('Remind at 09:30…') && items.includes('Stop reminding');
  }), "a reminder's chip offers its time, Remind at 09:30…, and Stop reminding");
  await t.shot('reminder-menu');
  await t.click('.menu button[role="menuitem"]:has-text("Stop reminding")');
  await t.ok('date-chip', async () => { const md = await t.markdown(); return md.includes(`@${key(plus(2))}`) && !md.includes('⏰'); }, 'Stop reminding leaves a plain date');
};
