// real fingers: Chromium takes them from its own protocol, and the phone app is Android's WebView
export const engine = 'chromium';

const box = (name) => `.tiptap .mermaid-view g.node:has-text("${name}")`;
const tap = (t, selector) => t.page.locator(selector).first().tap();
const dock = (t, label) => tap(t, `.tiptap .dblock.active .dock button[aria-label="${label}"]`);
const rect = (t, selector) => t.page.locator(selector).first().evaluate((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, mx: r.x + r.width / 2, my: r.y + r.height / 2 }; });
const count = (t, selector) => t.page.locator(selector).count();
const near = (a, b, by = 2) => Math.abs(a - b) <= by;
const code = async (t) => { const m = await t.markdown(); return m.slice(m.indexOf('```mermaid')); };
const pick = async (t, name) => { const b = await rect(t, box(name)); await t.page.touchscreen.tap(b.mx, b.my); await t.page.waitForSelector('.layer .ring.hold'); };

export default async (t) => {
  const cdp = await t.page.context().newCDPSession(t.page);
  const touch = (type, ...pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  const press = async ([x0, y0], [x1, y1]) => {
    await touch('touchStart', [x0, y0]);
    for (let i = 1; i <= 10; i++) await touch('touchMove', [x0 + ((x1 - x0) * i) / 10, y0 + ((y1 - y0) * i) / 10]);
  };
  const swipe = async (from, to) => { await press(from, to); await touch('touchEnd'); };
  const scrolled = () => t.page.evaluate(() => { let y = window.scrollY; for (let e = document.querySelector('.tiptap .dblock'); e; e = e.parentElement) y += e.scrollTop; return y; });

  await t.page.locator('.tiptap p').last().tap();
  await t.key('End');
  await t.key('Enter');
  await t.type('/flowchart');
  await t.page.waitForSelector('.suggest li');
  await t.key('Enter');
  await t.page.waitForSelector(box('Ready?'));
  await t.wait(900);

  const top = await scrolled();
  await pick(t, 'Ready?');
  const ready = await rect(t, box('Ready?'));
  await press([ready.mx, ready.my], [ready.mx - 10, ready.my + 90]);
  await t.ok('diagram-move', async () => near((await rect(t, box('Ready?'))).my, ready.my + 90, 8), 'the picked box goes with the finger');
  await t.shot('moving');
  await touch('touchEnd');
  await t.ok('diagram-move', async () => /%% eve:box n2 /.test(await code(t)) && await scrolled() === top, 'let go, it is saved where it stands; the note has not scrolled');

  await pick(t, 'Start');
  const small = await rect(t, box('Start')), corner = await rect(t, '.layer .corner.se');
  await swipe([corner.mx, corner.my], [corner.mx + 30, corner.my + 34]);
  await t.ok('diagram-resize', async () => { const now = await rect(t, box('Start')); return near(now.w, small.w + 30, 3) && near(now.h, small.h + 34, 3) && /%% eve:box n1 (c\d )?-?\d+,-?\d+ \d+,\d+\n/.test(await code(t)); },
    'its corner dragged by a finger makes the picked box larger, saved with its size');
  await t.shot('resized');
  await dock(t, 'Add');
  await tap(t, '[role="menu"] [role="menuitem"]:has-text("Text")');
  await t.page.waitForSelector('.layer input.rename');
  await t.type('ask Mina');
  await t.key('Enter');
  await t.ok('diagram-text', async () => (await code(t)).includes('n4["ask Mina"]:::text'), '+ → Text puts words on the drawing');
  await t.shot('text');

  await dock(t, 'Draw');
  await t.page.waitForSelector('.layer .sheet');
  const paper = await rect(t, '.layer .sheet');
  await swipe([paper.x + 24, paper.y + 90], [paper.x + 90, paper.y + paper.h - 24]);
  await t.ok('diagram-pen', async () => /%% eve:pen /.test(await code(t)) && await scrolled() === top, 'a finger draws with the pen; the note stays under it');
  await swipe([paper.x + 150, paper.y + paper.h - 30], [paper.x + 230, paper.y + paper.h - 60]);
  await t.ok('diagram-pen', async () => await count(t, '.tiptap path.sl-ink') === 2, 'and again');
  await t.shot('drawn');
  await dock(t, 'Eraser');
  await press([paper.x + 190, paper.y + paper.h - 70], [paper.x + 190, paper.y + paper.h - 20]);
  await t.ok('diagram-erase', async () => await count(t, '.tiptap path.sl-ink.going') === 1, 'the stroke under the finger fades');
  await t.shot('erasing');
  await touch('touchEnd');
  await t.ok('diagram-erase', async () => ((await code(t)).match(/eve:pen/g) ?? []).length === 1, 'let go, it is gone');
  await dock(t, 'Done drawing');

  await pick(t, 'Start');
  await tap(t, '.layer .bar button[aria-label="Pick several"]');
  const other = await rect(t, box('Ready?'));
  await t.page.touchscreen.tap(other.mx, other.my);
  await t.ok('diagram-several', async () => await count(t, '.layer .ring.hold') === 2, 'Pick several in the bar, then another box tapped: both are picked');
  const [a, b] = [await rect(t, box('Start')), await rect(t, box('Ready?'))];
  await press([a.mx, a.my], [a.mx + 20, a.my + 40]);
  await t.ok('diagram-several', async () => { const [c, d] = [await rect(t, box('Start')), await rect(t, box('Ready?'))]; return c.my - a.my > 25 && near(c.mx - a.mx, d.mx - b.mx) && near(c.my - a.my, d.my - b.my); }, 'and go together with the finger');
  await t.shot('several');
  const held = await code(t);
  await touch('touchEnd');
  await t.ok('diagram-several', async () => await code(t) !== held, 'let go, where they stand is saved');
  const strewn = await code(t);
  await dock(t, 'Arrange');
  await t.ok('diagram-free-arrange', async () => { const [s, r] = [await rect(t, box('Start')), await rect(t, box('Ready?'))]; return near(s.my, r.my) && s.mx < r.mx && (await code(t)).includes('eve:pen'); }, 'Arrange puts the boxes in a row again, the stroke kept');
  await t.wait(500);
  await t.shot('arranged');
  await dock(t, 'Undo');
  await t.ok('diagram-free-arrange', async () => await code(t) === strewn, 'one undo takes it back');
};
