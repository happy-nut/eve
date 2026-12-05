const pad = (n) => String(n).padStart(2, '0');
const todayKey = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

export default async (t) => {
  await t.page.tap('button[aria-label="Back"]:visible');
  await t.page.tap('aside button[aria-label="Settings"]');
  await t.page.locator(':has(> .label:has-text("Daily notes")) input.switch').first().tap();
  await t.page.tap('button[aria-label="Close"]:visible');
  await t.page.tap('aside [data-row]:has-text("Daily")');
  await t.ok('calendar-phone', () => t.page.evaluate(() => {
    const cal = document.querySelector('.calendar')?.getBoundingClientRect();
    const list = [...document.querySelectorAll('aside')].some((a) => { const r = a.getBoundingClientRect(); return r.width > 0 && r.right > 0 && r.left < innerWidth && getComputedStyle(a).visibility !== 'hidden'; });
    return cal && cal.width > innerWidth - 2 && !list && document.querySelector('.calendar .day.today');
  }), 'the Daily notes row opens the calendar across the whole phone screen, the list gone');
  await t.shot('calendar');

  await t.page.tap('.calendar button.add-event');
  await t.page.waitForSelector('.event-sheet .eday', { timeout: 3000 });
  const days = await t.page.$$eval('.event-sheet .eday:not(.out)', (ds) => ds.map((d) => d.dataset.day));
  const [first, last] = [days[3], days[16]];
  await t.page.tap(`.event-sheet .eday[data-day="${first}"]`);
  await t.page.tap(`.event-sheet .eday[data-day="${last}"]`);
  await t.ok('calendar-event-sheet', () => t.page.evaluate((want) => {
    const r = document.querySelector('.event-sheet').getBoundingClientRect();
    return Math.abs(r.bottom - innerHeight) < 2 && r.width > innerWidth - 2
      && [...document.querySelectorAll('.event-sheet .eday.on')].map((d) => d.dataset.day).join() === want;
  }, days.slice(3, 17).join()), '+ Event on a phone opens the sheet from the bottom; a tap on the 4th and one on the 17th pick the 4th to the 17th');
  await t.ok('calendar-event-sheet', () => t.page.evaluate(() => {
    const on = [...document.querySelectorAll('.event-sheet .eday.on')], st = (d) => getComputedStyle(d);
    const mid = on.filter((d) => d.classList.contains('joinl') && d.classList.contains('joinr') && d.parentElement.children.length);
    const inner = mid.filter((d) => d.getBoundingClientRect().left > on[0].parentElement.getBoundingClientRect().left + 5 && d.getBoundingClientRect().right < on[0].parentElement.getBoundingClientRect().right - 5);
    const a = inner[0].getBoundingClientRect(), b = inner[0].nextElementSibling.getBoundingClientRect();
    return inner.length > 0 && inner.every((d) => st(d).borderTopLeftRadius === '0px' && st(d).borderTopRightRadius === '0px') && Math.abs(b.left - a.right) < 1
      && st(on[0]).borderTopLeftRadius !== '0px' && st(on.at(-1)).borderTopRightRadius !== '0px';
  }), 'the days picked are drawn as one long band, round only at its ends and at the ends of a week');
  await t.shot('event-sheet');
  await t.page.tap('.event-sheet .actions button:has-text("Cancel")');

  await t.page.tap('.calendar .views button:has-text("Week")');
  await t.page.evaluate(() => { const h = document.querySelector('.wk .hours'); h.scrollTop = h.scrollHeight * (9 / 24); });
  await t.shot('week-grid');
  const col = await t.page.evaluate((k) => { const r = document.querySelector(`.wk .col[data-day="${k}"]`).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y, h: r.height }; }, todayKey());
  await t.page.touchscreen.tap(col.x, col.y + col.h * (10.2 / 24));
  await t.page.waitForSelector('.event-sheet .ename', { timeout: 3000 });
  await t.ok('calendar-week', () => t.page.evaluate(() => document.querySelector('.event-sheet input[aria-label="Starts"]')?.value === '10:00'
    && document.querySelector('.event-sheet input[aria-label="Ends"]')?.value === '11:00'), 'on a phone, Week fits seven days, and a tap at 10:00 on today opens the sheet from 10:00 to 11:00');
  await t.shot('week');
  await t.page.tap('.event-sheet .actions button:has-text("Cancel")');
  await t.page.tap('.calendar .views button:has-text("Month")');

  await t.page.tap('.calendar .day.today');
  await t.ok('calendar-phone', () => t.page.evaluate((k) => {
    const card = document.querySelector('.card-page');
    if (!card) return false;
    const r = card.getBoundingClientRect();
    return Math.abs(r.bottom - innerHeight) < 2 && r.top > 0 && card.querySelector('.tiptap')?.textContent.startsWith(k)
      && card.innerHTML.includes('Start writing');
  }, todayKey()), "today tapped opens its note as a sheet from the bottom, titled with today's date, Start writing… in it");
  await t.shot('day-sheet');
};
