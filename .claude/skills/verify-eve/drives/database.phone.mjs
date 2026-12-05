import { notes as mac } from './database.mjs';

export const notes = { p: mac.p, r1: mac.r1, r2: mac.r2, r3: mac.r3 };

const titles = (t, sel) => t.page.locator(sel).evaluateAll((els) => els.map((e) => e.value ?? e.textContent));

export default async (t) => {
  await t.page.waitForSelector('.db');
  await t.ok('db-phone', async () => JSON.stringify(await t.page.locator('.db .views button[role="tab"]').allTextContents()) === JSON.stringify(['Table', 'Board', 'Calendar', 'Timeline', 'Gallery'])
    && (await titles(t, '.db tbody input[aria-label="Title"]')).length === 3, 'on a phone the database has the same Table, Board, Calendar, Timeline, Gallery tabs and its three rows');
  await t.shot('db-phone-table');

  await t.click('.db .views button[role="tab"]:has-text("Board")');
  const add = '.db .col[aria-label="Not started"] button.new';
  await t.page.locator(add).scrollIntoViewIfNeeded();
  await t.click(add);
  await t.ok('db-phone', () => t.page.evaluate(() => document.querySelector('.box p')?.textContent === 'Name' && document.activeElement === document.querySelector('.box input')),
    '+ New on the board asks Name in a sheet with the keyboard in it');
  await t.type('Write docs');
  await t.shot('db-phone-name');
  await t.click('.box button.primary');
  await t.ok('db-phone', async () => (await titles(t, '.db .col[aria-label="Not started"] .card-title')).includes('Write docs'), 'Write docs is a card in Not started');
  await t.shot('db-phone-board');

  await t.click('.db .views button[role="tab"]:has-text("Timeline")');
  await t.page.waitForSelector('.db .tline .line[data-task="Write docs"]');
  const spot = await t.page.evaluate(() => {
    const name = document.querySelector('.db .tline .name').getBoundingClientRect().right;
    const cell = [...document.querySelectorAll('.db .tline .dnum[data-day]')].find((d) => d.getBoundingClientRect().left > name + 30);
    const row = document.querySelector('.db .tline .line[data-task="Write docs"]').getBoundingClientRect();
    const r = cell.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: row.top + row.height / 2, day: cell.dataset.day };
  });
  await t.page.touchscreen.tap(spot.x, spot.y);
  await t.ok('db-phone', () => t.page.evaluate((day) => {
    const bar = document.querySelector('.db .tline .line[data-task="Write docs"] .bar');
    return !!bar && bar.getAttribute('aria-label') === `Write docs, ${day}`;
  }, spot.day), 'on a phone the Timeline lays the rows out, names at the left; a tap on Write docs\'s empty row puts it on that day');
  await t.shot('db-phone-timeline');
  await t.click('.db .views button[role="tab"]:has-text("Board")');

  const card = '.db button.card:has-text("Write docs")';
  await t.page.locator(card).scrollIntoViewIfNeeded();
  await t.click(card);
  await t.ok('db-phone', () => t.page.evaluate(() => !document.querySelector('.db') && document.querySelector('.tiptap')?.firstElementChild?.textContent.trim() === 'Write docs'),
    'tapping the card opens the Write docs page');
  await t.shot('db-phone-row');
};
