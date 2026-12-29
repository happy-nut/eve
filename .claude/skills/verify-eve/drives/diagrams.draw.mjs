const box = (name) => `.tiptap .mermaid-view g.node:has-text("${name}")`;
const dock = (t, label) => t.click(`.tiptap .dblock.active .dock button[aria-label="${label}"]`);
const rect = (t, selector) => t.page.locator(selector).first().evaluate((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, mx: r.x + r.width / 2, my: r.y + r.height / 2 }; });
const count = (t, selector) => t.page.locator(selector).count();
const near = (a, b, by = 2) => Math.abs(a - b) <= by;
const code = async (t) => { const m = await t.markdown(); return m.slice(m.indexOf('```mermaid')); };
const press = async (t, from, ...way) => {
  await t.page.mouse.move(...from);
  await t.page.mouse.down();
  for (const p of way) await t.page.mouse.move(...p, { steps: 8 });
};
const drag = async (t, ...pts) => { await press(t, ...pts); await t.page.mouse.up(); };
/** where each box and stroke stands, from one of the boxes */
const places = (t, origin = 'Start') => t.page.evaluate((origin) => {
  const all = [...document.querySelectorAll('.tiptap .dblock svg g.node'), ...document.querySelectorAll('.tiptap .dblock svg path.sl-ink')]
    .map((e, i) => { const r = e.getBoundingClientRect(); return [e.textContent.trim() || `stroke ${i}`, r.x, r.y]; });
  const [, x0, y0] = all.find(([name]) => name === origin);
  return Object.fromEntries(all.map(([name, x, y]) => [name, [Math.round(x - x0), Math.round(y - y0)]]));
}, origin);
const same = (a, b, names) => names.every((n) => near(a[n][0], b[n][0]) && near(a[n][1], b[n][1]));

export default async (t) => {
  await t.click('.tiptap > p >> nth=-1');
  await t.key('End');
  await t.key('Enter');
  await t.type('/flowchart');
  await t.page.waitForSelector('.suggest li');
  await t.key('Enter');
  await t.page.waitForSelector(box('Ready?'));
  await t.wait(900);
  const drawn = await places(t);

  const ready = await rect(t, box('Ready?'));
  await press(t, [ready.mx, ready.my], [ready.mx + 30, ready.my + 100]);
  const held = await rect(t, box('Ready?'));
  await t.ok('diagram-move', near(held.mx, ready.mx + 30, 8) && near(held.my, ready.my + 100, 8) && !(await code(t)).includes('eve:box'),
    'a box dragged is drawn under the pointer before it is let go, the note not written yet');
  await t.shot('moving', '.tiptap .dblock.active');
  await t.page.mouse.up();
  await t.ok('diagram-move', async () => /%% eve:box n2 (c\d )?\d+,\d+\n/.test(await code(t)), 'let go, where it stands is saved as an eve:box line');
  const moved = await places(t);
  await t.ok('diagram-move', same(moved, drawn, ['Done']) && near(moved['Ready?'][1] - drawn['Ready?'][1], 100, 8), 'Start and Done stay where they were');
  await t.shot('moved', '.tiptap .dblock.active');
  await dock(t, 'Undo');
  await t.ok('diagram-move', async () => !(await code(t)).includes('eve:box') && same(await places(t), drawn, ['Ready?', 'Done']), 'one undo puts it back');
  await dock(t, 'Redo');
  await t.ok('diagram-move', async () => same(await places(t), moved, ['Ready?', 'Done']), 'and a redo moves it again');

  await t.click(box('Done'));
  const small = await rect(t, box('Done')), corner = await rect(t, '.layer .corner.se');
  await drag(t, [corner.mx, corner.my], [corner.mx + 60, corner.my + 40]);
  await t.ok('diagram-resize', async () => { const now = await rect(t, box('Done')); return near(now.w, small.w + 60, 3) && near(now.h, small.h + 40, 3); },
    'the picked Done, its corner dragged 60 right and 40 down, is that much larger');
  await t.ok('diagram-resize', async () => /%% eve:box n3 (c\d )?\d+,\d+ \d+,\d+\n/.test(await code(t)), 'its size is saved in its eve:box line');
  await t.shot('resized', '.tiptap .dblock.active');
  await t.key('Escape');

  await dock(t, 'Add');
  await t.click('[role="menu"] [role="menuitem"]:has-text("Text")');
  await t.page.waitForSelector('.layer input.rename');
  await t.type('ask Mina first');
  await t.key('Enter');
  await t.ok('diagram-text', async () => (await code(t)).includes('n4["ask Mina first"]:::text') && await count(t, box('ask Mina first')) === 1,
    '+ → Text puts words on the drawing without a box, saved as a step of class text');
  await t.shot('text', '.tiptap .dblock.active');
  await t.key('Escape');

  await dock(t, 'Draw');
  await t.page.waitForSelector('.layer .sheet');
  const paper = await rect(t, '.layer .sheet'), at = [paper.x + 60, paper.y + paper.h - 70];
  const loop = Array.from({ length: 30 }, (_, i) => [at[0] + 40 - 40 * Math.cos(i / 4), at[1] + 30 * Math.sin(i / 4)]);
  await t.page.mouse.move(...loop[0]);
  await t.page.mouse.down();
  for (const p of loop) await t.page.mouse.move(...p);
  await t.ok('diagram-pen', async () => await count(t, '.tiptap path.sl-ink') === 1 && !(await code(t)).includes('eve:pen'), 'a stroke is drawn as the pen goes');
  await t.page.mouse.up();
  await t.ok('diagram-pen', async () => /%% eve:pen -?\d+,-?\d+ -?\d+,-?\d+/.test(await code(t)), 'let go, it is saved as an eve:pen line');
  const ink = await rect(t, '.tiptap path.sl-ink');
  await t.ok('diagram-pen', near(ink.x, at[0], 4) && near(ink.w, 80, 6), 'and stays where it was drawn');
  await drag(t, [paper.x + 200, at[1] + 20], [paper.x + 280, at[1] - 20]);
  await t.ok('diagram-pen', async () => await count(t, '.tiptap path.sl-ink') === 2, 'the pen stays in hand for another');
  await t.shot('drawn', '.tiptap .dblock.active');

  await dock(t, 'Eraser');
  await press(t, [paper.x + 240, at[1] - 30], [paper.x + 240, at[1] + 30]);
  await t.ok('diagram-erase', async () => await count(t, '.tiptap path.sl-ink.going') === 1, 'the stroke the eraser passes over fades');
  await t.shot('erasing', '.tiptap .dblock.active');
  await t.page.mouse.up();
  await t.ok('diagram-erase', async () => await count(t, '.tiptap path.sl-ink') === 1 && ((await code(t)).match(/eve:pen/g) ?? []).length === 1, 'let go, it is gone, the other stays');
  await dock(t, 'Undo');
  await t.ok('diagram-erase', async () => await count(t, '.tiptap path.sl-ink') === 2, 'one undo brings it back');
  await dock(t, 'Done drawing');
  await t.ok('diagram-erase', async () => await count(t, '.layer .sheet') === 0, 'Done puts the pen and the eraser away');

  const before = await places(t, 'Done'), text = await rect(t, box('ask Mina first')), start = await rect(t, box('Start'));
  await drag(t, [text.x + text.w + 12, text.y - 12], [start.x - 12, start.y + start.h + 6]);
  await t.ok('diagram-several', async () => await count(t, '.layer .ring.hold') === 2, 'a box dragged out from empty space picks what it goes over: Start and the words');
  await t.page.keyboard.down('Shift');
  const line = await t.page.evaluate(() => { const p = document.querySelectorAll('.tiptap path.sl-ink')[1], m = p.getPointAtLength(p.getTotalLength() / 2).matrixTransform(p.getScreenCTM()); return [m.x, m.y]; });
  await t.page.mouse.click(...line);
  await t.page.keyboard.up('Shift');
  await t.ok('diagram-several', async () => await count(t, '.layer .ring.hold') === 3, 'and a stroke shift-clicked');
  const from = await rect(t, box('Start'));
  await drag(t, [from.mx, from.my], [from.mx - 24, from.my + 36]);
  await t.ok('diagram-several', async () => {
    const now = await places(t, 'Done'), by = ['Start', 'ask Mina first', 'stroke 5'].map((n) => [now[n][0] - before[n][0], now[n][1] - before[n][1]]);
    return Math.hypot(...by[0]) > 20 && by.every((b) => near(b[0], by[0][0]) && near(b[1], by[0][1])) && same(now, before, ['Ready?', 'stroke 4']);
  }, 'dragged by one of them the three move as far, the rest stay');
  await t.shot('several', '.tiptap .dblock.active');
  await t.key('Escape');

  const alone = await places(t, 'Done'), inks = await count(t, '.tiptap path.sl-ink');
  await t.click(box('Start'));
  await t.key(`${t.mod}+c`);
  await t.key(`${t.mod}+v`);
  await t.ok('diagram-copy', async () => await count(t, box('Start')) === 2 && await count(t, '.layer .ring.hold') === 1, 'the picked Start copied and pasted is there twice, the new one picked');
  const twins = await t.page.locator(box('Start')).evaluateAll((all) => all.map((g) => { const r = g.getBoundingClientRect(); return [r.x, r.y, r.right, r.bottom]; }));
  await t.ok('diagram-copy', twins[0][0] >= twins[1][2] || twins[1][0] >= twins[0][2] || twins[0][1] >= twins[1][3] || twins[1][1] >= twins[0][3], 'beside the first, not over it');
  await t.shot('copied-one', '.tiptap .dblock.active');
  await dock(t, 'Undo');
  await t.ok('diagram-copy', async () => await count(t, box('Start')) === 1 && same(await places(t, 'Done'), alone, ['Start', 'Ready?', 'ask Mina first']), 'one undo takes it back');
  await t.key(`${t.mod}+a`);
  await t.key(`${t.mod}+c`);
  await t.key(`${t.mod}+v`);
  await t.ok('diagram-copy', async () => await count(t, box('')) === 8 && await count(t, '.tiptap path.sl-ink') === 2 * inks && ((await code(t)).match(/-->/g) ?? []).length === 4,
    'everything picked, copied and pasted: each box, stroke and line between them once more');
  await t.ok('diagram-copy', async () => await count(t, '.layer .ring.hold') === 4 + inks, 'what was put in is picked, to be dragged where it goes');
  await t.shot('copied-all', '.tiptap .dblock.active');
  await dock(t, 'Undo');
  await t.ok('diagram-copy', async () => await count(t, box('')) === 4 && await count(t, '.tiptap path.sl-ink') === inks, 'and one undo takes all of it back');

  const strewn = await places(t);
  await dock(t, 'Arrange');
  await t.ok('diagram-free-arrange', async () => { const now = await rect(t, box('Ready?')), [a, b] = [await rect(t, box('Start')), await rect(t, box('Done'))]; return near(a.my, now.my) && near(b.my, now.my) && a.mx < now.mx && now.mx < b.mx; },
    'Arrange puts Start, Ready? and Done in a row again');
  await t.ok('diagram-free-arrange', async () => await count(t, '.tiptap path.sl-ink') === 2 && (await code(t)).includes('"ask Mina first"'), 'the strokes and the words are kept');
  await t.wait(500);
  await t.shot('arranged', '.tiptap .dblock.active');
  await dock(t, 'Undo');
  await t.ok('diagram-free-arrange', async () => same(await places(t), strewn, ['Ready?', 'Done', 'ask Mina first']), 'one undo puts them where they were dragged');

  const kept = await places(t);
  await t.page.reload();
  await t.page.waitForSelector(box('Ready?'));
  await t.ok('diagram-kept', async () => same(await places(t), kept, ['Ready?', 'Done', 'ask Mina first']) && await count(t, '.tiptap path.sl-ink') === 2, 'after a reload the drawing is as it was left');
  const shown = () => t.page.evaluate(() => [...document.querySelectorAll('.tiptap .dblock svg g.node')].every((g) => getComputedStyle(g).opacity === '1'));
  await t.ok('diagram-kept', shown, 'every box has come up');
  await t.shot('reloaded');
};
