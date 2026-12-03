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
  const others = days.filter((d) => d !== todayKey()).slice(0, 2);
  for (const d of others) await t.page.tap(`.event-sheet .eday[data-day="${d}"]`);
  await t.ok('calendar-event-sheet', () => t.page.evaluate((want) => {
    const r = document.querySelector('.event-sheet').getBoundingClientRect();
    return Math.abs(r.bottom - innerHeight) < 2 && r.width > innerWidth - 2
      && [...document.querySelectorAll('.event-sheet .eday.on')].map((d) => d.dataset.day).join() === want;
  }, [todayKey(), ...others].sort().join()), '+ Event on a phone opens the sheet from the bottom on today, and a tap puts a day in');
  await t.shot('event-sheet');
  await t.page.tap('.event-sheet .actions button:has-text("Cancel")');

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
