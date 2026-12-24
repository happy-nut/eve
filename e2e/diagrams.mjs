// Diagrams edited in the note itself (DiagramBlock.svelte): `/flowchart` puts one in and opens it; a box is typed in
// where it is drawn, its + adds a step or, dragged onto another box, joins them; a box dragged is moved, its corner resizes
// it, words, a pen and an eraser draw on it, by a mouse and by fingers; a line's bar styles it; a click
// elsewhere is done, and the note keeps mermaid code; ⌘Z undoes into the drawing. A pie's parts are rows under it.
// A diagram written by hand with more than these show opens as its code. ⤢ puts the block on the whole screen, where
// it zooms, pans and is edited as in the note.
// Chromium: CHROMIUM_PATH=/path/to/chromium, else Playwright's own. It starts its own dev server, or uses EVE_URL.
// Run: npm run e2e:diagrams
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';

const server = process.env.EVE_URL ? null : await (await import('vite')).createServer({ server: { port: 0 }, logLevel: 'error' }).then((v) => v.listen());
const URL_ = process.env.EVE_URL ?? server.resolvedUrls.local[0];
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const errors = [];

async function open(body) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript((body) => { localStorage.clear(); localStorage.setItem('eve.notes.a', `---\nid: a\nupdated: 1\ndeleted: false\norder: 0\n---\n${body}`); }, body);
  await page.goto(URL_);
  await page.waitForSelector('.tiptap p');
  return page;
}
const md = (page) => page.evaluate(() => window.__editor.storage.markdown.getMarkdown());
const settle = (page) => page.waitForTimeout(700); // drawn, and written into the note
const noted = (page, re) => page.waitForFunction(([source, flags]) => new RegExp(source, flags).test(window.__editor.storage.markdown.getMarkdown()), [re.source, re.flags]);
async function slash(page, item) {
  await page.locator('.tiptap > p').last().click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('/' + item);
  await page.waitForTimeout(300);
  await page.keyboard.press('Enter');
}
// the dock over a diagram's top-right corner: + adds, ⋯ holds its layout, its rows and its code; done is Esc or a click away
const dockMenu = async (page, which, item) => {
  await page.locator(`.tiptap .dblock.active .dock button[aria-label="${which}"]`).click();
  await page.locator('[role="menu"] [role="menuitem"]', { hasText: item }).first().click(); // a popup, or a phone's sheet
};
const leaveIt = async (page) => { for (let i = 0; i < 4 && await page.locator('.tiptap .dblock.active').count(); i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(100); } };
const boxAt = async (page, label) => {
  const b = await page.locator('.tiptap .mermaid-view g.node', { hasText: label }).first().boundingBox();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

try {
  // ---- a flowchart, drawn by hand in the note ----
  let page = await open('# Plan\n\nHow a note gets out.\n');
  await slash(page, 'flowchart');
  await page.waitForSelector('.tiptap .dblock.active .mermaid-view svg');
  assert.equal(await page.locator('.builder').count(), 0, 'no panel: it opens in the note');
  let at = await boxAt(page, 'Start');
  await page.mouse.click(at.x, at.y);
  assert.equal(await page.locator('.tiptap input.rename').count(), 0, 'a click picks the box: no typing yet');
  await page.locator('.layer .bar button[aria-label="Edit the text"]').click(); // ✎ Text in its bar: typed in
  await page.waitForSelector('.tiptap input.rename');
  await page.keyboard.type('Draft');
  await settle(page);
  assert.equal(await page.locator('.tiptap .mermaid-view g.node', { hasText: 'Draft' }).count(), 1, 'the box shows the text as it is typed');
  await page.keyboard.press('Enter');
  // the diagram takes its own keys once the box is named: the keyboard is let go of on purpose, not lost with the field
  assert.deepEqual(await page.evaluate(() => window.__focusLosses.splice(0)), [], 'naming a box loses no focus');
  await page.locator('.layer .plus').first().click();
  await page.waitForSelector('.tiptap input.rename');
  await page.keyboard.type('Write');
  await page.keyboard.press('Enter');
  await settle(page);
  // one + at a time: pointed at another box, the + is that box's alone, not the picked one's beside it as well
  {
    const other = await boxAt(page, 'Draft');
    await page.mouse.move(other.x, other.y);
    await page.waitForTimeout(150);
    assert.equal(await page.locator('.layer .plus').count(), 1, 'one + while another box is pointed at');
    const p = await page.locator('.layer .plus').boundingBox();
    assert.ok(Math.abs(p.y + p.height / 2 - other.y) < 40, 'and it is the box pointed at');
    // on the way from the box to its +, over the gap between them, the + stays (it went to the picked box, and the
    // click meant for it picked the line under it)
    await page.mouse.move(p.x + p.width / 2, p.y - 2);
    await page.waitForTimeout(150);
    const q = await page.locator('.layer .plus').boundingBox();
    assert.ok(q && Math.abs(q.y - p.y) < 2 && Math.abs(q.x - p.x) < 2, 'the + stays while the pointer goes over to it');
  }
  at = await boxAt(page, 'Write');
  await page.mouse.move(at.x, at.y);
  const plus = await page.locator('.layer .plus').last().boundingBox();
  const done = await boxAt(page, 'Done');
  await page.mouse.move(plus.x + plus.width / 2, plus.y + plus.height / 2);
  await page.mouse.down();
  await page.mouse.move(done.x, done.y, { steps: 8 });
  await page.mouse.up();
  await page.waitForSelector('.layer .bar .edge-label');
  await page.locator('.layer .bar button[aria-label="Dotted"]').click();
  // a line's label of two lines: ⇧↩ breaks it, ↩ is done (the field held one line, two words)
  await page.locator('.layer .bar .edge-label').click();
  await page.keyboard.type('later');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('maybe');
  const field = await page.locator('.layer .bar .edge-label').boundingBox();
  assert.ok(field.width >= 140 && field.height >= 34, `the label's field has room for words and its second line (${Math.round(field.width)}×${Math.round(field.height)})`);
  await page.keyboard.press('Enter');
  await settle(page);
  // the box itself dragged moves it, its lines with it as it goes; dropped on another it only stands there
  {
    const lines = () => page.locator('.tiptap .mermaid-view path.flowchart-link').count();
    const from = await boxAt(page, 'Draft'), others = [await boxAt(page, 'Done'), await boxAt(page, 'Write')], before = await lines();
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 30, from.y + 90, { steps: 10 });
    await page.waitForFunction((y) => { const r = [...document.querySelectorAll('.tiptap .mermaid-view g.node')].find((g) => g.textContent === 'Draft').getBoundingClientRect(); return r.top + r.height / 2 > y + 70; }, from.y);
    assert.equal(await page.locator('.layer svg.wire').count(), 0, 'no line is drawn from it');
    const text = await md(page);
    await page.mouse.up();
    await page.waitForSelector('.layer .bar');
    await settle(page);
    assert.doesNotMatch(text, /eve:box/, 'the note hears of it once it is let go');
    assert.match(await md(page), /%% eve:box n1 c\d+ -?\d+,-?\d+/, 'where it was put is in the note');
    assert.equal(await lines(), before, 'and nothing is joined to anything');
    const now = [await boxAt(page, 'Done'), await boxAt(page, 'Write')];
    assert.ok(Math.abs((now[1].x - now[0].x) - (others[1].x - others[0].x)) < 2 && Math.abs((now[1].y - now[0].y) - (others[1].y - others[0].y)) < 2, 'no other box moved');
    assert.equal(await page.locator('.tiptap input.rename').count(), 0, 'letting go types in nothing');
  }
  // its + dragged onto another box joins them
  {
    const from = await boxAt(page, 'Draft'), to = await boxAt(page, 'Done');
    const plus = await page.locator('.layer .plus').first().boundingBox(); // Draft's, still picked
    assert.ok(Math.hypot(plus.x + plus.width / 2 - from.x, plus.y + plus.height / 2 - from.y) < 80, 'the + is by the box moved');
    await page.mouse.move(plus.x + plus.width / 2, plus.y + plus.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 10 });
    assert.equal(await page.locator('.layer svg.wire').count(), 1, 'a line follows the pointer');
    await page.mouse.up();
    await page.waitForSelector('.layer .bar .edge-label');
    await settle(page);
    assert.match(await md(page), /n1 --> n3\n/, 'the + dragged onto Done joins the two');
  }
  at = await boxAt(page, 'Write');
  await page.mouse.click(at.x, at.y);
  await page.locator('.layer .bar button[aria-label="Database"]').click();
  await page.keyboard.press('Enter');
  await page.locator('.tiptap h1').click(); // elsewhere in the note: done
  await settle(page);
  assert.equal(await page.locator('.tiptap .dblock.active').count(), 0, 'a click elsewhere is done with it');
  let text = await md(page);
  assert.match(text, /n1\(\["Draft"\]\)/, 'the box typed in');
  assert.match(text, /n4\[\("Write"\)\]/, 'the new step, as a database');
  assert.match(text, /n1 --> n4\n/, 'joined after the box whose + made it');
  assert.match(text, /n4 -\.->\|"later<br>maybe"\| n3/, 'the line dragged onto Done, dotted, labelled');
  console.log('ok   flowchart: typed in its boxes, + and drag, the bars; the note keeps the code');

  await page.locator('.tiptap p').first().click();
  await page.keyboard.press('ControlOrMeta+z');
  await settle(page);
  assert.ok((await md(page)) !== text, 'undo reaches the diagram');
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await settle(page);
  console.log('ok   undo: into the drawing');

  // ⤢: the block itself on the whole screen, zoomed, panned and edited there
  await page.locator('.tiptap .dblock .pic').hover();
  await page.locator('.tiptap .mermaid-expand').click();
  await page.waitForSelector('.dblock.full .mermaid-view svg');
  const fullBox = await page.locator('.dblock.full').boundingBox();
  assert.ok(fullBox.width >= 1190 && fullBox.height >= 890, 'it fills the window');
  const svgW = () => page.locator('.dblock.full .mermaid-view svg').evaluate((s) => s.getBoundingClientRect().width);
  const w0 = await svgW();
  await page.locator('.zoombar button[aria-label="Zoom in"]').click();
  assert.ok((await svgW()) > w0 * 1.2, 'zoom in draws it larger');
  await page.keyboard.press('-');
  assert.ok(Math.abs((await svgW()) - w0) < 2, '− zooms back out');
  at = await boxAt(page, 'Write');
  await page.mouse.click(at.x, at.y); // opens the editor on the whole screen, the box picked
  await page.waitForSelector('.dblock.full.active');
  await page.locator('.layer .bar button[aria-label="Edit the text"]').click();
  await page.waitForSelector('.tiptap input.rename');
  await page.keyboard.press('Meta+a');
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('Big edit');
  await page.keyboard.press('Enter');
  await settle(page);
  assert.ok((await md(page)).includes('Big edit'), 'an edit on the whole screen is written into the note');
  // zoomed out with the box picked: its ring follows the box (it stayed where the box had been)
  at = await boxAt(page, 'Big edit');
  await page.mouse.click(at.x, at.y); // picked again
  await page.waitForSelector('.dblock.full .layer .ring');
  await page.locator('.zoombar button[aria-label="Zoom out"]').click();
  await page.waitForTimeout(200);
  const off = await page.evaluate(() => {
    const ring = document.querySelector('.dblock.full .layer .ring')?.getBoundingClientRect();
    const node = [...document.querySelectorAll('.dblock.full g.node')].find((g) => g.textContent.includes('Big edit'))?.getBoundingClientRect();
    return ring && node ? Math.abs(ring.x + ring.width / 2 - (node.x + node.width / 2)) + Math.abs(ring.width - node.width - 8) : -1;
  });
  assert.ok(off >= 0 && off < 3, `the picked box's ring stays on it after a zoom (off by ${off})`);
  // ⌘Z on the whole screen is the note's undo
  const beforeUndo = await md(page);
  await page.keyboard.press('ControlOrMeta+z');
  await settle(page);
  assert.notEqual(await md(page), beforeUndo, '⌘Z undoes on the whole screen');
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await settle(page);
  assert.ok((await md(page)).includes('Big edit'), '⇧⌘Z redoes it');
  await page.keyboard.press('Escape'); // lets go of the box
  await page.keyboard.press('Escape'); // done editing
  await page.waitForSelector('.dblock.full:not(.active)');
  // a drag on the empty canvas pans it (zoomed in, so there is somewhere to go)
  for (let i = 0; i < 4; i++) await page.keyboard.press('+');
  const canvasBox = await page.locator('.dblock.full .mermaid-view').boundingBox();
  const scrolled = () => page.locator('.dblock.full .mermaid-view').evaluate((c) => c.scrollLeft + c.scrollTop);
  const s0 = await scrolled();
  await page.mouse.move(canvasBox.x + 30, canvasBox.y + canvasBox.height - 80);
  await page.mouse.down();
  await page.mouse.move(canvasBox.x + 230, canvasBox.y + canvasBox.height - 280, { steps: 8 });
  await page.mouse.up();
  assert.ok((await scrolled()) !== s0, 'dragging the empty canvas pans it');
  assert.equal(await page.locator('.dblock.full.active').count(), 0, 'the drag that panned did not open the editor');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('.dblock.full'));
  assert.ok(await page.evaluate(() => !!document.activeElement?.closest('.tiptap')), 'the keyboard is back in the note');
  const back = await page.locator('.tiptap .mermaid-view svg').evaluate((s) => s.getBoundingClientRect().width);
  assert.ok(back < 1200, 'back in the note at its own size');
  console.log('ok   full screen: zoom, pan, edit');
  await page.close();

  // ---- keys and clicks meant for something else (found in the bug hunt) ----
  page = await open('# Keys\n\nAbove.\n\n```mermaid\nflowchart LR\n  n1("One")\n  n2("Two")\n  n1 --> n2\n```\n\n- [ ] a task below\n');
  await page.waitForSelector('.tiptap .mermaid-view svg');
  const one = '```mermaid\nflowchart LR\n  n1("One")\n  n2("Two")\n  n1 --> n2\n```';
  // Esc right after opening it (the keyboard still in the note's text) lets go of it
  await page.locator('.tiptap .mermaid-view').click();
  await page.waitForSelector('.tiptap .dblock.active');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.tiptap .dblock.active').count(), 0, 'Esc lets go of the diagram');
  // a box selected, then keys typed in the list's search: the box is not deleted
  await page.locator('.tiptap .mermaid-view').click();
  at = await boxAt(page, 'One');
  await page.mouse.click(at.x, at.y);
  await page.locator('aside input').first().focus();
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Tab');
  await settle(page);
  assert.ok((await md(page)).includes(one), 'keys typed elsewhere leave the diagram alone');
  // ⌘Z with the keyboard on nothing (after a box is deleted) undoes into the diagram
  const canvas = await page.locator('.tiptap .mermaid-view').boundingBox();
  await page.mouse.click(canvas.x + 8, canvas.y + 8); // empty space: nothing picked
  at = await boxAt(page, 'One');
  await page.mouse.click(at.x, at.y);
  await page.keyboard.press('Backspace');
  await settle(page);
  assert.ok(!(await md(page)).includes('One'), 'the box deleted');
  await page.keyboard.press('ControlOrMeta+z');
  await settle(page);
  assert.ok((await md(page)).includes('"One"'), 'undo brings it back');
  // with it open, a click on the task under it toggles the task (the tools folding away moved it from under the press)
  // (opened by its corner: its middle is a box's + now, the drawing a strip lower for the dock)
  await page.locator('.tiptap .mermaid-view').click({ position: { x: 4, y: 4 } });
  await page.waitForSelector('.tiptap .dblock.active');
  await page.locator('.tiptap ul[data-type="taskList"] input[type="checkbox"]').click();
  await settle(page);
  assert.match(await md(page), /- \[x\] a task below/, 'the click lands on the task');
  // a change waiting to be written is dropped when the note changes it first (a sync)
  await page.locator('.tiptap .mermaid-view').click();
  at = await boxAt(page, 'Two');
  await page.mouse.click(at.x, at.y);
  await page.mouse.click(at.x, at.y); // a second click: typed in
  await page.keyboard.type('Z');
  await page.evaluate(() => { const e = window.__editor; e.commands.setContent(e.storage.markdown.getMarkdown().replace('"One"', '"Remote"')); });
  await settle(page);
  assert.ok((await md(page)).includes('"Remote"'), 'what came from elsewhere is not written over');
  console.log('ok   keys and clicks elsewhere, Esc, ⌘Z, a sync meanwhile');

  // ---- empty space dragged across: the boxes it covers picked together, ⌫ (or the bar's Delete) deletes them all ----
  page = await open('# Many\n\n```mermaid\nflowchart LR\n  n1("One")\n  n2("Two")\n  n3("Three")\n  n4("Four")\n  n1 --> n2\n  n2 --> n3\n  n3 --> n4\n```\n\nText after.\n');
  await page.waitForSelector('.tiptap .mermaid-view svg');
  await page.locator('.tiptap .mermaid-view').click();
  await page.waitForSelector('.tiptap .dblock.active');
  {
    const two = await page.locator('.tiptap .mermaid-view g.node', { hasText: 'Two' }).boundingBox();
    const three = await page.locator('.tiptap .mermaid-view g.node', { hasText: 'Three' }).boundingBox();
    await page.mouse.move(two.x - 6, two.y - 14);
    await page.mouse.down();
    await page.mouse.move(three.x + three.width / 2, three.y + three.height + 10, { steps: 8 });
    assert.equal(await page.locator('.layer .marquee').count(), 1, 'a box drawn as it is dragged');
    await page.mouse.up();
    assert.equal(await page.locator('.layer .ring').count(), 2, 'the two boxes it touched are picked');
    await page.keyboard.press('Backspace');
    await settle(page);
    const left = await md(page);
    assert.doesNotMatch(left, /Two|Three/, 'both deleted at once');
    assert.match(left, /n1\("One"\)[\s\S]*n4\("Four"\)/, 'the others stay');
    assert.match(left, /Text after\./, '⌫ was the drawing\'s, not the note\'s');
    await page.locator('.tiptap p').last().click();
    await page.keyboard.press('ControlOrMeta+z');
    await settle(page);
    assert.match(await md(page), /"Two"[\s\S]*"Three"/, 'one ⌘Z brings both back');
    // the bar's Delete does it too
    await page.locator('.tiptap .mermaid-view').click({ position: { x: 4, y: 4 } });
    await page.waitForSelector('.tiptap .dblock.active');
    const one = await page.locator('.tiptap .mermaid-view g.node', { hasText: 'One' }).boundingBox();
    const four = await page.locator('.tiptap .mermaid-view g.node', { hasText: 'Four' }).boundingBox();
    await page.mouse.move(one.x - 6, one.y - 14);
    await page.mouse.down();
    await page.mouse.move(four.x + four.width + 6, four.y + four.height + 10, { steps: 8 });
    await page.mouse.up();
    assert.equal(await page.locator('.layer .ring').count(), 4, 'all four picked');
    await page.locator('.layer .bar button[aria-label="Delete the 4 steps"]').click();
    await settle(page);
    assert.doesNotMatch(await md(page), /"One"|"Four"/, 'the bar deletes them all');
  }
  console.log('ok   flowchart: boxes picked by dragging across them, deleted together, one ⌘Z');

  // ---- Tab while naming a step in the middle of a line: the next step goes into that line, not off to one side ----
  page = await open('# Mid\n\n```mermaid\nflowchart TD\n  a("Pick") -->|"yes"| b("Ship")\n  b --> c("Done")\n  b --> d("Bill")\n```\n');
  await page.waitForSelector('.tiptap .mermaid-view svg');
  await page.locator('.tiptap .mermaid-view').click({ position: { x: 4, y: 4 } });
  await page.waitForSelector('.tiptap .dblock.active');
  {
    let at = await boxAt(page, 'Pick');
    await page.mouse.click(at.x, at.y);
    await page.keyboard.type('Pick');
    await page.keyboard.press('Tab');
    await page.keyboard.type('Check');
    await page.keyboard.press('Enter');
    await settle(page);
    const code = await md(page);
    assert.match(code, /a -->\|"yes"\| (n\d+)\n[\s\S]*\1 --> b/, `Pick → Check → Ship, the line's label kept on its first part:\n${code}`);
    assert.doesNotMatch(code, /a -->\|"yes"\| b|a --> b/, 'no line left from Pick straight to Ship');
    // a step with two ways out (Ship): Tab adds a third way, as + does — which line it would go into is not plain
    at = await boxAt(page, 'Ship');
    await page.mouse.click(at.x, at.y);
    await page.keyboard.type('Ship');
    await page.keyboard.press('Tab');
    await page.keyboard.type('Track');
    await page.keyboard.press('Enter');
    await settle(page);
    const two = await md(page);
    assert.match(two, /b --> c/);
    assert.match(two, /b --> d/);
    assert.match(two, /b --> n\d+/);
  }
  console.log('ok   flowchart: Tab in the middle of a line puts the next step into it');

  // ---- fewer steps: a box picked and typed over at once; a line's Tab tries its next look, a key types its label;
  // ---- boxes picked together moved to a lane; a lane picked and typed over ----
  page = await open('# Fast\n\n```mermaid\nflowchart LR\n  subgraph A["Front"]\n    direction LR\n    n1("One")\n    n2("Two")\n  end\n  subgraph B["Back"]\n    direction LR\n    n3("Three")\n  end\n  n1 --> n2\n  n2 --> n3\n```\n\nText after.\n');
  await page.waitForSelector('.tiptap .mermaid-view svg');
  await page.locator('.tiptap .mermaid-view').click({ position: { x: 4, y: 4 } });
  await page.waitForSelector('.tiptap .dblock.active');
  {
    const laneNode = (t) => page.locator('.tiptap svg.lanes g.node', { hasText: t }).first().boundingBox();
    let b = await laneNode('One');
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    assert.equal(await page.locator('.tiptap input.rename').count(), 0, 'picked, not yet typed in');
    await page.keyboard.type('Uno');
    await page.waitForSelector('.tiptap input.rename');
    await page.keyboard.press('Enter');
    await settle(page);
    assert.match(await md(page), /n1\("Uno"\)/, 'the first key typed over its name, no Enter or second click first');
    assert.match(await md(page), /Text after\./);
    // a line: Tab, its next look; a key, its label (the box let go first: its bar sat over the line)
    await page.keyboard.press('Escape');
    const mid = await page.evaluate(() => {
      const p = document.querySelector('.tiptap .dblock.active path.hit');
      const m = p.getPointAtLength(p.getTotalLength() * 0.75), c = p.getScreenCTM(); // past the + by the box hovered
      return { x: m.x * c.a + m.y * c.c + c.e, y: m.x * c.b + m.y * c.d + c.f };
    });
    await page.mouse.click(mid.x, mid.y);
    await page.keyboard.press('Tab');
    await settle(page);
    assert.match(await md(page), /n1 -\.-> n2/, 'Tab: dotted');
    await page.keyboard.press('Tab');
    await settle(page);
    assert.match(await md(page), /n1 ==> n2/, 'Tab again: bold');
    await page.keyboard.press('Tab');
    await page.keyboard.type('next');
    await page.keyboard.press('Enter');
    await settle(page);
    assert.match(await md(page), /n1 -->\|"next"\| n2/, 'round to the arrow, and a key typed its label');
    // two boxes picked together, into the other lane at once
    const one = await laneNode('Uno'), two = await laneNode('Two');
    await page.mouse.move(one.x - 4, one.y - 10);
    await page.mouse.down();
    await page.mouse.move(two.x + two.width + 4, two.y + two.height + 6, { steps: 8 });
    await page.mouse.up();
    assert.equal(await page.locator('.layer .ring').count(), 2, 'both picked');
    await page.locator('.layer .bar button[aria-label="Lane"]').click();
    await page.locator('.menu button[role="menuitem"]', { hasText: 'Back' }).click();
    await settle(page);
    assert.match(await md(page), /subgraph B\["Back"\][^]*n1\("Uno"\)[^]*n2\("Two"\)[^]*end/, 'both moved to Back');
    // a lane's name typed over once it is picked
    const head = await page.locator('.tiptap svg.lanes g.lane-head').first().boundingBox();
    await page.mouse.click(head.x + head.width / 2, head.y + head.height / 2);
    await page.keyboard.type('Ops');
    await page.keyboard.press('Enter');
    await settle(page);
    assert.match(await md(page), /\["Ops"\]/, 'the lane typed over');
    // a picked box: ⌫ still deletes it, not its name
    b = await laneNode('Three');
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    await page.keyboard.press('Backspace');
    await settle(page);
    assert.doesNotMatch(await md(page), /Three/, '⌫ deletes the box picked');
  }
  console.log('ok   flowchart: typed over at once, Tab a line\'s look, lanes for many, a lane typed over');

  // ---- a line: picked and deleted with ⌫ (not the note's text); a step put in it; that step deleted, rejoined ----
  page = await open('# Line\n\n```mermaid\nflowchart LR\n  n1("One")\n  n2("Two")\n  n1 --> n2\n```\n\nText after.\n');
  await page.waitForSelector('.tiptap .mermaid-view svg');
  await page.locator('.tiptap .mermaid-view').click();
  await page.waitForSelector('.tiptap .dblock.active');
  const mid = () => page.evaluate(() => {
    const p = document.querySelector('.tiptap .mermaid-view path.hit');
    const m = p.getPointAtLength(p.getTotalLength() / 2), c = p.getScreenCTM();
    return { x: m.x * c.a + m.y * c.c + c.e, y: m.x * c.b + m.y * c.d + c.f };
  });
  let m = await mid();
  await page.mouse.click(m.x, m.y);
  await page.waitForSelector('.layer .bar button[aria-label="Put a step in this line"]');
  await page.keyboard.press('Backspace');
  await settle(page);
  text = await md(page);
  assert.ok(!text.includes('n1 --> n2') && text.includes('Text after.') && text.includes('# Line'), 'the line gone, the note untouched: ' + text);
  await page.keyboard.press('ControlOrMeta+z');
  await settle(page);
  assert.ok((await md(page)).includes('n1 --> n2'), 'undo brings the line back');
  // Moving in its bar: its dashes run (mermaid's animate), the note says so; pressed again, still
  m = await mid();
  await page.mouse.click(m.x, m.y);
  await page.locator('.layer .bar button[aria-label="Moving"]').click();
  await settle(page);
  assert.match(await md(page), /n1 e1@--> n2[\s\S]*e1@\{ animate: true \}/, 'the note keeps it moving');
  assert.equal(await page.locator('.tiptap .mermaid-view path.flowchart-link:is([class*="edge-animation"], .moving)').count(), 1, 'drawn moving'); // mermaid's, or Eve's (lanes.ts)
  await page.locator('.layer .bar button[aria-label="Moving"]').click();
  await settle(page);
  assert.doesNotMatch(await md(page), /@/, 'still again');
  await page.keyboard.press('Escape');
  m = await mid();
  await page.mouse.click(m.x, m.y);
  await page.locator('.layer .bar button[aria-label="Put a step in this line"]').click();
  await page.waitForSelector('.tiptap input.rename');
  await page.keyboard.type('Middle');
  await page.keyboard.press('Enter');
  await settle(page);
  text = await md(page);
  const id = text.match(/\n  (\w+)\("Middle"\)/)?.[1];
  assert.ok(id && text.includes(`n1 --> ${id}`) && text.includes(`${id} --> n2`), 'a step in the middle of the line: ' + text);
  const cv = await page.locator('.tiptap .mermaid-view').boundingBox();
  await page.mouse.click(cv.x + 8, cv.y + 8); // nothing picked
  at = await boxAt(page, 'Middle');
  await page.mouse.click(at.x, at.y);
  await page.keyboard.press('Backspace');
  await settle(page);
  text = await md(page);
  assert.ok(!text.includes('Middle') && text.includes('n1 --> n2'), 'the step deleted, its two lines one again: ' + text);
  console.log('ok   a line: ⌫ deletes it, not the note; a step put in it; deleted, the line rejoins');
  await page.close();
  await page.close();

  // ---- drawn on freely: a corner dragged, words put in (in 한글, by an input method), a pen, an eraser, several moved ----
  {
    const FREE = '# Free\n\nAbove.\n\n```mermaid\nflowchart LR\n  n1("One") --> n2("Two")\n```\n';
    page = await open(FREE);
    await page.waitForSelector('.tiptap svg.lanes');
    const box = async (sel) => { const b = await page.locator(sel).first().boundingBox(); return { ...b, mx: b.x + b.width / 2, my: b.y + b.height / 2 }; };
    const drag = async (from, ...way) => { await page.mouse.move(...from); await page.mouse.down(); for (const p of way) await page.mouse.move(...p, { steps: 6 }); await page.mouse.up(); };
    const tool = (label) => page.locator(`.tiptap .dblock.active .dock button[aria-label="${label}"]`).click();
    const code = () => md(page).then((t) => t.slice(t.indexOf('```mermaid')));
    at = await boxAt(page, 'Two');
    await page.mouse.click(at.x, at.y);
    await page.waitForSelector('.layer .corner.se');

    const [one, two] = [await box('.tiptap g.node:has-text("One")'), await box('.tiptap g.node:has-text("Two")')], se = await box('.layer .corner.se');
    await drag([se.mx, se.my], [se.mx + 60, se.my + 40]);
    await noted(page, /%% eve:box n2 c1 \d+,\d+ \d+,\d+/);
    const [beside, wide] = [await box('.tiptap g.node:has-text("One")'), await box('.tiptap g.node:has-text("Two")')];
    assert.ok(Math.abs(wide.x - beside.x - (two.x - one.x)) < 1.5 && Math.abs(wide.y - beside.y - (two.y - one.y)) < 1.5, 'the corner across from it stays');
    assert.ok(Math.abs(wide.width - two.width - 60) < 2 && Math.abs(wide.height - two.height - 40) < 2, 'and the box is larger by as much as it was dragged');

    await dockMenu(page, 'Add', 'Text');
    await page.waitForSelector('.layer input.rename');
    const before = await code();
    const ime = await page.context().newCDPSession(page);
    for (const text of ['ㅎ', '하', '한']) await ime.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
    await ime.send('Input.insertText', { text: '한' });
    for (const text of ['ㄱ', '그', '글']) await ime.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
    await ime.send('Input.insertText', { text: '글' });
    assert.equal(await page.locator('.layer input.rename').inputValue(), '한글', 'the syllables come in whole');
    await page.keyboard.press('Enter');
    await noted(page, /n3\["한글"\]:::text/);
    await tool('Undo');
    await page.waitForFunction((was) => window.__editor.storage.markdown.getMarkdown().endsWith(was), before);
    await tool('Redo');
    await noted(page, /n3\["한글"\]:::text/);

    await tool('Draw');
    const sheet = await box('.layer .sheet');
    const stroke = [[sheet.x + 30, sheet.y + sheet.height - 60], [sheet.x + 60, sheet.y + sheet.height - 20], [sheet.x + 120, sheet.y + sheet.height - 70]];
    await page.mouse.move(...stroke[0]);
    await page.mouse.down();
    for (const p of stroke.slice(1)) await page.mouse.move(...p, { steps: 6 });
    await page.waitForSelector('.tiptap path.sl-ink');
    assert.doesNotMatch(await code(), /eve:pen/, 'a stroke is in the note once the pen is lifted');
    await page.mouse.up();
    await noted(page, /%% eve:pen -?\d+,-?\d+ 30,40 60,-50\n/);
    const ink = await box('.tiptap path.sl-ink');
    assert.ok(Math.abs(ink.x - stroke[0][0]) < 3 && Math.abs(ink.y - stroke[2][1]) < 3, 'the stroke stays where it was drawn');

    await tool('Eraser');
    await page.mouse.move(stroke[1][0], stroke[1][1] - 20);
    await page.mouse.down();
    await page.mouse.move(stroke[1][0], stroke[1][1] + 10, { steps: 4 });
    await page.waitForSelector('.tiptap path.sl-ink.going');
    await page.mouse.up();
    await page.waitForFunction(() => !/eve:pen/.test(window.__editor.storage.markdown.getMarkdown()));
    await tool('Undo');
    await noted(page, /%% eve:pen/);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('.layer .sheet') && !!document.querySelector('.dblock.active'));

    await page.keyboard.press('ControlOrMeta+a');
    await page.waitForFunction(() => document.querySelectorAll('.layer .ring.hold').length === 4);
    const was = await Promise.all(['One', 'Two', '한글'].map((n) => boxAt(page, n))), wrote = await code();
    await drag([was[0].x, was[0].y], [was[0].x + 25, was[0].y + 30]);
    await page.waitForFunction((t) => !window.__editor.storage.markdown.getMarkdown().endsWith(t), wrote);
    const places = (t) => [...t.matchAll(/%% eve:(?:box \w+(?: c\d+)?|pen) (-?\d+),(-?\d+)/g)].map((m) => [+m[1], +m[2]]);
    const [p0, p1] = [places(wrote), places(await code())], by = [p1[0][0] - p0[0][0], p1[0][1] - p0[0][1]];
    assert.equal(p1.length, 4);
    assert.ok(by[0] || by[1]);
    p1.forEach((p, i) => assert.deepEqual([p[0] - p0[i][0], p[1] - p0[i][1]], by, 'all of it moved as far'));

    // on the whole screen, the sheet drawn on lets a trackpad through: a pinch zooms, two fingers scroll
    await page.keyboard.press('Escape');
    await page.locator('.tiptap .mermaid-expand').click();
    await page.waitForSelector('.dblock.full');
    await tool('Draw');
    const full = await box('.dblock.full .layer .sheet'), pct = () => page.locator('.zoombar .pct').textContent().then(parseFloat), z0 = await pct();
    await page.mouse.move(full.mx, full.my);
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, -100);
    await page.keyboard.up('Control');
    await page.waitForFunction((z) => parseFloat(document.querySelector('.zoombar .pct').textContent) > z * 1.5, z0);
    const left = await page.locator('.dblock.full .mermaid-view').evaluate((c) => c.scrollLeft);
    await page.mouse.wheel(120, 0);
    await page.waitForFunction((x) => document.querySelector('.dblock.full .mermaid-view').scrollLeft > x + 50, left);

    // what is written is mermaid: another app's mermaid draws its boxes and lines, in its own places
    await page.addScriptTag({ path: 'node_modules/mermaid/dist/mermaid.min.js' });
    const theirs = await page.evaluate(async (text) => {
      const src = text.replace(/^[^\n]*\n/, '').replace(/\n```[\s\S]*$/, '');
      const { svg } = await window.mermaid.render('theirs', src);
      const d = new DOMParser().parseFromString(svg, 'text/html');
      return { boxes: [...d.querySelectorAll('g.node')].map((g) => g.textContent.trim()).sort(), lines: d.querySelectorAll('path.flowchart-link').length };
    }, await code());
    assert.deepEqual(theirs, { boxes: ['One', 'Two', '한글'].sort(), lines: 1 }, 'mermaid itself draws the block');
    console.log('ok   drawn on freely: a corner, words, the pen, the eraser, several moved; mermaid itself draws the block');
    await page.close();
  }

  // ---- a phone, by fingers: the picked box moved and resized, the pen, a second finger, two fingers on the whole screen ----
  {
    const ctx = await browser.newContext({ viewport: { width: 400, height: 860 }, hasTouch: true, isMobile: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36' });
    page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(() => { localStorage.clear(); localStorage.setItem('eve.notes.a', `---\nid: a\nupdated: 1\ndeleted: false\norder: 0\n---\n# F\n\n${'\`\`\`'}mermaid\nflowchart TD\n  n1("Start") --> n2("Middle")\n${'\`\`\`'}\n\n${'a line\n\n'.repeat(40)}`); localStorage.setItem('eve.lastNote', 'a'); });
    await page.goto(URL_);
    await page.waitForSelector('.tiptap svg.lanes');
    const cdp = await ctx.newCDPSession(page);
    const touch = (type, ...pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
    const way = async ([x0, y0], [x1, y1]) => { for (let i = 1; i <= 8; i++) await touch('touchMove', [x0 + ((x1 - x0) * i) / 8, y0 + ((y1 - y0) * i) / 8]); };
    const swipe = async (a, b) => { await touch('touchStart', a); await way(a, b); await touch('touchEnd'); };
    const mid = async (sel) => { const b = await page.locator(sel).first().boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
    const scrolled = () => page.evaluate(() => { let y = window.scrollY; for (let e = document.querySelector('.tiptap .dblock'); e; e = e.parentElement) y += e.scrollTop; return y; });
    const strokes = () => md(page).then((t) => (t.match(/%% eve:pen/g) ?? []).length);
    await page.locator('.tiptap .mermaid-view').tap();
    await page.waitForSelector('.tiptap .dblock.active');
    const top = await scrolled();
    const start = await mid('.tiptap g.node:has-text("Start")');
    await page.touchscreen.tap(...start);
    await page.waitForSelector('.layer .ring.hold');
    await swipe(start, [start[0] + 70, start[1] + 10]);
    await noted(page, /%% eve:box n1 c0 \d+,\d+\n/);
    assert.ok((await mid('.tiptap g.node:has-text("Start")'))[0] > start[0] + 20, 'the box went with the finger');
    const corner = await mid('.layer .corner.se');
    await swipe(corner, [corner[0] + 30, corner[1] + 24]);
    await noted(page, /%% eve:box n1 c0 -?\d+,-?\d+ \d+,\d+\n/);

    await page.locator('.dock button[aria-label="Draw"]').tap();
    await page.waitForSelector('.layer .sheet');
    const s = await page.locator('.layer .sheet').boundingBox();
    const a = [s.x + 20, s.y + 90], b = [s.x + 60, s.y + s.height - 20];
    await touch('touchStart', a);
    await way(a, b);
    await touch('touchStart', b, [s.x + 200, s.y + 100]); // another finger comes down, and goes again
    await touch('touchMove', b, [s.x + 260, s.y + 160]);
    await touch('touchEnd', b);
    await touch('touchEnd');
    await noted(page, /%% eve:pen/);
    assert.equal(await strokes(), 1, 'one stroke, the other finger let be');
    assert.equal(await scrolled(), top, 'the note does not scroll under a finger that draws');
    await page.locator('.dock button[aria-label="Done drawing"]').tap();

    await page.locator('.mermaid-expand').tap();
    await page.waitForSelector('.dblock.full');
    await page.locator('.dock button[aria-label="Draw"]').tap();
    await page.waitForSelector('.dblock.full .layer .sheet');
    const pct = () => page.locator('.zoombar .pct').textContent().then(parseFloat), z0 = await pct();
    await touch('touchStart', [180, 500]);
    await touch('touchStart', [180, 500], [220, 500]);
    for (let i = 1; i <= 8; i++) await touch('touchMove', [180 - i * 5, 500], [220 + i * 5, 500]);
    await touch('touchEnd');
    await page.waitForFunction((z) => parseFloat(document.querySelector('.zoombar .pct').textContent) > z * 1.5, z0);
    await swipe([100, 300], [160, 340]);
    await page.waitForFunction(() => (window.__editor.storage.markdown.getMarkdown().match(/%% eve:pen/g) ?? []).length === 2);
    assert.equal(await page.locator('.dblock.full path.sl-ink').count(), 2, 'two fingers zoom and leave no stroke; one draws');
    console.log('ok   phone, by fingers: a box moved and resized, the pen, a second finger let be, two zooming the whole screen');
    await ctx.close();
  }

  // ---- a phone: two boxes joined by taps (Connect, then the other box), and by dragging the + with a finger ----
  {
    const ctx = await browser.newContext({ viewport: { width: 400, height: 860 }, hasTouch: true, isMobile: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36' });
    page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(() => { localStorage.clear(); localStorage.setItem('eve.notes.a', '---\nid: a\nupdated: 1\ndeleted: false\norder: 0\n---\n# F\n\n```mermaid\nflowchart TD\n  n1(["Start"])\n  n2("Middle")\n  n3(["Done"])\n  n1 --> n2\n```\n'); localStorage.setItem('eve.lastNote', 'a'); });
    await page.goto(URL_);
    await page.waitForSelector('.tiptap .mermaid-view svg');
    const mid = async (sel, text) => { const b = await page.locator(sel, text ? { hasText: text } : {}).first().boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
    await page.locator('.tiptap .mermaid-view').tap();
    await page.waitForSelector('.tiptap .dblock.active');
    let c = await mid('.tiptap .mermaid-view g.node', 'Middle');
    await page.touchscreen.tap(c.x, c.y);
    await page.waitForTimeout(300);
    assert.equal(await page.locator('.tiptap input.rename').count(), 0, 'a tap picks the box: no keyboard');
    await page.touchscreen.tap(c.x, c.y); // a second tap: typed in
    await page.waitForSelector('.tiptap input.rename');
    assert.equal(await page.locator('.layer .plus').count(), 1, 'the box being typed in has its + too');
    await page.locator('.layer .bar button[aria-label="Connect to another box"]').tap();
    await page.waitForSelector('.layer .pickhint');
    c = await mid('.tiptap .mermaid-view g.node', 'Done');
    await page.touchscreen.tap(c.x, c.y);
    await settle(page);
    assert.match(await md(page), /n2 --> n3/, 'joined by taps');
    // Start, at the top: its bar opens under it, below its + (it sat over the +, and a press there changed the shape)
    c = await mid('.tiptap .mermaid-view g.node', 'Start');
    await page.touchscreen.tap(c.x, c.y);
    await page.waitForSelector('.layer .plus');
    const plus = await mid('.layer .plus');
    const to = await mid('.tiptap .mermaid-view g.node', 'Done');
    const cdp = await ctx.newCDPSession(page);
    const pt = (x, y) => [{ x, y, id: 1 }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(plus.x, plus.y) });
    for (let i = 1; i <= 10; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(plus.x + ((to.x - plus.x) * i) / 10, plus.y + ((to.y - plus.y) * i) / 10) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await settle(page);
    const text = await md(page);
    assert.match(text, /n1 --> n3/, 'joined by dragging the + with a finger');
    assert.match(text, /n1\(\["Start"\]\)/, 'its shape untouched');
    console.log('ok   phone: joined by Connect and a tap, and by dragging the +');
    await ctx.close();
  }

  // ---- a phone, swimlanes: the picked box dragged by a finger onto another lane; one not picked scrolls instead ----
  {
    const ctx = await browser.newContext({ viewport: { width: 400, height: 860 }, hasTouch: true, isMobile: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36' });
    page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(() => { localStorage.clear(); localStorage.setItem('eve.notes.a', '---\nid: a\nupdated: 1\ndeleted: false\norder: 0\n---\n# L\n\n```mermaid\nflowchart TD\n  subgraph L1["Customer"]\n    direction TD\n    a("Order")\n  end\n  subgraph L2["Store"]\n    direction TD\n    b("Pack")\n  end\n  a --> b\n```\n'); localStorage.setItem('eve.lastNote', 'a'); });
    await page.goto(URL_);
    await page.waitForSelector('.tiptap svg.lanes');
    await page.locator('.tiptap .mermaid-view').tap();
    await page.waitForSelector('.tiptap .dblock.active');
    const mid = async (sel, text) => { const b = await page.locator(sel, text ? { hasText: text } : {}).first().boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
    const cdp = await ctx.newCDPSession(page);
    const pt = (x, y) => [{ x, y, id: 1 }];
    const swipe = async (a, b) => {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(a.x, a.y) });
      for (let i = 1; i <= 12; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(a.x + ((b.x - a.x) * i) / 12, a.y + ((b.y - a.y) * i) / 12) });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await settle(page);
    };
    const store = await page.locator('.tiptap svg.lanes g.lane[data-lane="L2"] rect.lane-bg').boundingBox();
    const into = { x: store.x + store.width / 2, y: store.y + store.height - 16 };
    let c = await mid('.tiptap svg.lanes g.node', 'Order');
    await swipe(c, into); // not picked: no move
    assert.match(await md(page), /subgraph L1\["Customer"\]\n {4}direction TD\n {4}a\("Order"\)/, 'a box not picked stays in its lane');
    c = await mid('.tiptap svg.lanes g.node', 'Order');
    await page.touchscreen.tap(c.x, c.y);
    await page.waitForSelector('.layer .bar');
    await swipe(c, into);
    assert.match(await md(page), /subgraph L2\["Store"\]\n {4}direction TD\n {4}a\("Order"\)\n {4}b\("Pack"\)/, 'the picked box dragged into Store');
    assert.equal(await page.locator('.tiptap input.rename').count(), 0, 'no typing started by the drag');
    console.log('ok   phone: the picked box dragged by a finger onto another lane');
    await ctx.close();
  }

  // ---- swimlanes: drawn as lanes, a box moved to another lane, a lane renamed, one added, a step added in it ----
  page = await open('# Process\n\nx\n');
  await slash(page, 'swimlanes');
  await page.waitForSelector('.tiptap .dblock.active svg.lanes');
  assert.equal(await page.locator('.tiptap svg.lanes g.lane').count(), 3, 'three lanes');
  const laneBox = async (label) => { const b = await page.locator('.tiptap svg.lanes g.node', { hasText: label }).first().boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  at = await laneBox('Pack');
  await page.mouse.click(at.x, at.y);
  await page.locator('.layer .bar button[aria-label="Lane"]').click();
  await page.locator('.menu button[role="menuitem"]', { hasText: 'Delivery' }).click();
  await settle(page);
  assert.match(await md(page), /subgraph L3\["Delivery"\]\n {4}direction TD\n {4}n4\("Pack"\)\n {4}n5\("Ship"\)\n {2}end/, 'Pack moved to Delivery');
  const head = await page.locator('.tiptap svg.lanes g.lane-head').nth(1).boundingBox();
  await page.mouse.click(head.x + head.width / 2, head.y + head.height / 2);
  await page.locator('.layer .bar button[aria-label="Rename the lane"]').click();
  await page.keyboard.type('Warehouse');
  await page.keyboard.press('Enter');
  await dockMenu(page, 'Add', 'Lane');
  await page.waitForSelector('.layer input.lane-name');
  await page.keyboard.type('Billing');
  await page.keyboard.press('Enter');
  await settle(page);
  // the new lane is still picked: its bar is up
  await page.locator('.layer .bar button[aria-label="Add a step in this lane"]').click();
  await page.waitForSelector('.tiptap input.rename');
  await page.keyboard.type('Invoice');
  await page.keyboard.press('Enter');
  await settle(page);
  text = await md(page);
  assert.match(text, /subgraph L2\["Warehouse"\]/, 'the lane renamed');
  assert.match(text, /subgraph L4\["Billing"\]\n {4}direction TD\n {4}n7\("Invoice"\)\n {2}end/, 'a lane added, a step in it');
  assert.equal(await page.locator('.tiptap svg.lanes g.lane').count(), 4);
  console.log('ok   swimlanes: lanes drawn; a box moved, a lane renamed, added, a step in it');

  // a box dragged onto another lane goes into it; the arrows go from box to box
  at = await laneBox('Invoice');
  const lane1 = await page.locator('.tiptap svg.lanes g.lane[data-lane="L1"] rect.lane-bg').boundingBox();
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x + 20, at.y + 10, { steps: 3 });
  // over a box in it the box would be joined to that one (below): let go on the lane's empty side
  await page.mouse.move(lane1.x + 14, lane1.y + lane1.height / 2, { steps: 8 });
  assert.equal(await page.locator('.layer .lane-drop').count(), 1, 'the lane under it shown');
  await page.mouse.up();
  await settle(page);
  const laneOf = (t, id) => t.match(new RegExp(`subgraph ${id}\\[[^\\n]*\\n([\\s\\S]*?)\\n  end`))?.[1] ?? '';
  text = await md(page);
  assert.match(laneOf(text, 'L1'), /n7\("Invoice"\)/, 'Invoice dragged into Customer');
  assert.doesNotMatch(laneOf(text, 'L4'), /n7/, 'and out of Billing');
  assert.equal(await page.locator('.layer .ring').count(), 1, 'it stays picked');
  const picked = async () => page.evaluate(() => { const r = document.querySelector('.layer .ring').getBoundingClientRect(); const g = [...document.querySelectorAll('.tiptap svg.lanes g.node')].find((n) => { const b = n.getBoundingClientRect(); return Math.abs(b.left - r.left - 4) < 3 && Math.abs(b.top - r.top - 4) < 3; }); return g?.textContent.trim(); });
  const was = await picked();
  await page.keyboard.press('ArrowDown');
  const now = await picked();
  assert.ok(now && now !== was, `↓ picks another box (${was} → ${now})`);
  // let go on another box, it is joined to it and stays in its lane
  {
    const a = await laneBox('Pack'), b = await laneBox('Order');
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(a.x + 20, a.y + 10, { steps: 3 });
    await page.mouse.move(b.x, b.y, { steps: 8 });
    assert.equal(await page.locator('.layer .lane-drop').count(), 0, 'over a box, no lane lit');
    assert.equal(await page.locator('.layer .ring.target').count(), 1, 'the box it goes to is ringed');
    await page.mouse.up();
    await settle(page);
    text = await md(page);
    assert.match(text, /n4 --> n1\n/, 'Pack dragged onto Order: joined');
    assert.match(laneOf(text, 'L3'), /n4\("Pack"\)/, 'and still in Delivery');
  }
  console.log('ok   swimlanes: a box dragged onto another lane, or onto a box to join them; the arrows go from box to box');
  await page.close();

  // ---- a pie: its parts as rows under it, in the note ----
  page = await open('# Week\n\nx\n');
  await slash(page, 'pie');
  await dockMenu(page, 'More', 'List'); // every part as a row
  await page.waitForSelector('.tiptap .dblock.active .p-slice');
  await page.locator('.tiptap .p-slice input.label').first().fill('Writing <b>&');
  await page.locator('.tiptap .p-slice input.num').first().fill('70');
  await settle(page);
  assert.equal(await page.locator('.tiptap .chart-pie .lbl').first().textContent(), 'Writing <b>&', 'a label is text, not markup');
  assert.match(await md(page), /pie\n {2}"Writing <b>&" : 70\n/);
  // Enter: the next row's field, then, in the last, a row more; a value as the note keeps it
  await page.locator('.tiptap .p-slice input.label').first().press('Enter');
  assert.equal(await page.evaluate(() => document.activeElement === document.querySelectorAll('.tiptap .p-slice input.label')[1]), true, 'Enter: on to the next part');
  const parts = await page.locator('.tiptap .p-slice').count();
  await page.locator('.tiptap .p-slice input.label').last().press('Enter');
  assert.equal(await page.locator('.tiptap .p-slice').count(), parts + 1, 'Enter in the last: a part more');
  await page.locator('.tiptap .p-slice input.num').first().fill('-30');
  await page.locator('.tiptap .p-slice input.label').first().click();
  assert.equal(await page.locator('.tiptap .p-slice input.num').first().inputValue(), '0', 'the field shows what the note keeps');
  console.log('ok   pie: its rows in the note; Enter goes on, a row more; a value as the note keeps it');
  await page.close();

  // ---- a Gantt chart's date emptied: the last one stays ----
  page = await open('# G\n\nx\n');
  await slash(page, 'gantt');
  await dockMenu(page, 'More', 'List'); // every part as a row
  await page.waitForSelector('.tiptap .dblock.active .g-task');
  await page.locator('.tiptap .g-task input.date').first().fill('');
  await page.locator('.tiptap .g-phase .add').first().click();
  await settle(page);
  assert.doesNotMatch(await md(page), /: , |NaN/, 'no task without a date');
  console.log('ok   gantt: an emptied date keeps the last one');
  await page.close();

  // ---- written by hand, readable: left exactly as written until it is changed ----
  page = await open('# Plan\n\n```mermaid\nflowchart LR\n  A --> B\n```\n');
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.waitForSelector('.tiptap .mermaid-view svg');
  await page.waitForTimeout(1200);
  assert.match(await md(page), /```mermaid\nflowchart LR\n {2}A --> B\n```/, 'opening the note changes nothing');
  await page.locator('.tiptap .mermaid-view').click();
  await page.waitForSelector('.tiptap .dblock.active');
  await leaveIt(page);
  await settle(page);
  assert.match(await md(page), /```mermaid\nflowchart LR\n {2}A --> B\n```/, 'nor opening it for editing and closing it');
  console.log('ok   hand-written, readable: untouched until changed');
  await page.close();

  // ---- written by hand: opens as its code ----
  page = await open('# Plan\n\n```mermaid\nmindmap\n  root((R))\n    A\n    ::icon(fa fa-book)\n```\n');
  await page.waitForSelector('.tiptap .mermaid-view svg');
  await page.locator('.tiptap .mermaid-view').click();
  await page.waitForSelector('.tiptap .code-block.editing');
  assert.equal(await page.locator('.tiptap .dblock.active').count(), 0);
  assert.match(await page.locator('.tiptap .why').textContent(), /::icon\(fa fa-book\).*can't show/s, 'it says why: the line it cannot show');
  await page.locator('.tiptap h1').click(); // the caret out of it: no Done to press
  await page.waitForFunction(() => !document.querySelector('.tiptap .code-block.editing'));
  console.log('ok   hand-written: opens as code, saying why; the caret out of it leaves it');
  await page.close();

  // ---- a flowchart pasted in as code (another app's ways: a style, a chain, an open line): edited in the drawing, what
  // it cannot show kept; its line labels off one another ----
  page = await open('# Plan\n\n```mermaid\ngraph TD\n  A[Order] -->|paid by card| B{Check}\n  B -->|in stock, ship today| C[Pack]\n  B -->|out of stock| D[Wait]\n  B -->|address wrong| E[Ask]\n  D -.->|stock arrived| B\n  E -.->|fixed| B\n  C --- F([End])\n  style A fill:#9f9\n```\n');
  await page.waitForSelector('.tiptap .mermaid-view svg');
  await page.waitForTimeout(600);
  const overlaps = await page.evaluate(() => {
    const chips = [...document.querySelectorAll('.tiptap .mermaid-view svg .edgeLabel .labelBkg')].filter((e) => e.textContent.trim()).map((e) => e.getBoundingClientRect());
    let n = 0;
    for (let i = 0; i < chips.length; i++) for (let j = i + 1; j < chips.length; j++) { const a = chips[i], b = chips[j]; if (a.left - 5 < b.right + 5 && b.left - 5 < a.right + 5 && a.top - 5 < b.bottom + 5 && b.top - 5 < a.bottom + 5) n++; }
    return n;
  });
  assert.equal(overlaps, 0, 'no line label drawn over another');
  await page.locator('.tiptap .mermaid-view').click();
  await page.waitForSelector('.tiptap .dblock.active');
  at = await boxAt(page, 'Pack');
  await page.mouse.dblclick(at.x, at.y);
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('Pack it');
  await page.keyboard.press('Enter');
  await page.locator('.tiptap h1').click();
  await settle(page);
  text = await md(page);
  assert.match(text, /C\["Pack it"\]/, 'a box of the pasted chart renamed in the drawing');
  assert.match(text, /style A fill:#9f9/, 'its style kept');
  assert.match(text, /C --- F/, 'its open line kept');
  console.log('ok   a flowchart pasted as code: edited in the drawing, its style and lines kept, its labels apart');
  await page.close();

  // ---- readable, its code shown: back to the drawing by a button or ⌘↵ ----
  page = await open('# Plan\n\nAbove\n\n```mermaid\nflowchart LR\n  A --> B\n```\n');
  await page.waitForSelector('.tiptap .mermaid-view svg');
  await page.locator('.tiptap .mermaid-view').click();
  await dockMenu(page, 'More', 'Edit code');
  await page.waitForSelector('.tiptap .code-block.editing');
  await page.locator('.tiptap .dock button[aria-label="Edit as drawing"]').click();
  await page.waitForSelector('.tiptap .dblock.active');
  assert.equal(await page.locator('.tiptap .code-block.editing').count(), 0, 'the code gone, the drawing open');
  await page.keyboard.press('Escape');
  // the caret into "Above": a click straight after Esc can land as the note puts its caret back where it was, and is
  // undone by that, so it is clicked until the caret is there
  const inAbove = () => page.evaluate(() => window.__editor.state.selection.$from.parent.textContent === 'Above');
  for (let i = 0; i < 5 && !(await inAbove()); i++) { await page.locator('.tiptap p', { hasText: 'Above' }).click(); await page.waitForTimeout(150); }
  assert.ok(await inAbove(), 'the caret in the line above the diagram');
  await page.keyboard.press('End');
  await page.keyboard.press('ArrowDown'); // onto the drawing, by the keyboard: it is picked whole, as a picture is
  await page.waitForFunction(() => window.__editor.state.selection.node?.type.name === 'codeBlock');
  await page.keyboard.press('Enter'); // and ↵ opens it
  await page.waitForSelector('.tiptap .dblock.active');
  await dockMenu(page, 'More', 'Edit code');
  await page.waitForSelector('.tiptap .code-block.editing');
  await page.keyboard.press('ControlOrMeta+Enter');
  await page.waitForSelector('.tiptap .dblock.active');
  console.log('ok   its code shown: "Edit as drawing" or ⌘↵ opens the drawing; ↓ onto it picks it, ↵ opens it');
  await page.close();

  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server?.close();
}
