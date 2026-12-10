// A code block whose line is wider than the block scrolls sideways in it, and the caret is followed there: back to the
// start of a long line (⌘←, Home, a click), the block scrolls back with it. The webview moves the caret itself for those
// keys and scrolled only the page, not the block, so the caret was left out of sight at the block's left.
// A selection from the code's first line back to its start (⌘⇧←, ⌘⇧↑) and deleted leaves the caret in the code.
// Inline code deleted letter by letter leaves no code behind for the next keys.
// The caret on a line with inline code is as tall as on one without (WebKit drew it as tall as the code's padded box).
// WebKit (the Mac app's engine) when installed (npx playwright-core install webkit), else Chromium (CHROMIUM_PATH).
// It starts its own dev server, or uses EVE_URL. Run: npm run e2e:code
import { webkit, chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { PNG } from 'pngjs';

const server = process.env.EVE_URL ? null : await (await import('vite')).createServer({ server: { port: 0 }, logLevel: 'error' }).then((v) => v.listen());
const URL_ = process.env.EVE_URL ?? server.resolvedUrls.local[0];
const browser = process.env.CHROMIUM_PATH ? await chromium.launch({ executablePath: process.env.CHROMIUM_PATH }) : await webkit.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  const long = 'const x = ' + Array.from({ length: 40 }, (_, i) => `item${i}`).join(' + ') + ';';
  await page.addInitScript((long) => { localStorage.clear(); localStorage.setItem('eve.notes.a', `---\nid: a\nupdated: 1\ndeleted: false\norder: 0\n---\n# Code\n\n\`\`\`js\n${long}\nshort\n\`\`\`\n`); }, long);
  await page.goto(URL_);
  await page.waitForSelector('.tiptap pre');
  const pre = page.locator('.tiptap pre').first();
  const scrolled = () => pre.evaluate((p) => p.scrollLeft);
  /** the caret put at `where` in the long line by itself, as the webview's own keys put it (no scrolling asked for) */
  const caretAt = (where) => page.evaluate((where) => {
    const ed = window.__editor;
    let start = 0, len = 0;
    ed.state.doc.descendants((n, p) => { if (n.type.name === 'codeBlock') { start = p + 1; len = n.textContent.indexOf('\n'); } });
    ed.commands.focus();
    ed.view.dispatch(ed.state.tr.setSelection(ed.state.selection.constructor.create(ed.state.doc, where === 'end' ? start + len : start)));
  }, where);

  await caretAt('end');
  await page.waitForTimeout(100);
  assert.ok((await scrolled()) > 0, 'the end of a long line: the block scrolls to it');
  await caretAt('start');
  await page.waitForTimeout(100);
  assert.equal(await scrolled(), 0, 'back to the line start: the block scrolls back to its left');
  await page.keyboard.press('End');
  await page.waitForTimeout(100);
  await page.keyboard.press('Home');
  await page.waitForTimeout(100);
  assert.equal(await scrolled(), 0, 'Home: the line start in sight, not cut off at the edge');
  console.log('ok   a long code line: the block follows the caret to either end');

  // ⌘⇧← / ⌘⇧↑ (the webview extending the selection to the line's or the note's start) from the code's first line,
  // then deleted: the caret stays in the code and takes the next keys (in WebKit it was left in the language chip
  // ahead of the code, out of sight, and the keys went nowhere)
  for (const unit of ['lineboundary', 'documentboundary', 'line']) {
    await page.evaluate((unit) => {
      const ed = window.__editor;
      let start = 0;
      ed.state.doc.descendants((n, p) => { if (n.type.name === 'codeBlock') start = p + 1; });
      ed.commands.focus();
      ed.commands.setTextSelection(start + 5);
      getSelection().modify('extend', 'backward', unit);
    }, unit);
    await page.waitForTimeout(100);
    const at = await page.evaluate(() => { const n = getSelection().focusNode; return (n?.nodeType === 1 ? n : n?.parentElement)?.closest('.code-lang') ? 'the language chip' : 'text'; });
    assert.equal(at, 'text', `selection extended by ${unit}: its end is not in the language chip`);
    await page.keyboard.press('Backspace');
    await page.keyboard.type('Q');
    await page.waitForTimeout(100);
    assert.ok(await page.evaluate(() => window.__editor.storage.markdown.getMarkdown().includes('Q')), `after deleting a selection extended by ${unit}, the next key is typed`);
    await page.evaluate(() => window.__editor.commands.undo());
    await page.evaluate(() => window.__editor.commands.undo());
  }
  console.log('ok   a selection from the code\'s first line to its start, deleted: the caret stays in the code');

  // inline code backspaced away letter by letter, then typing: plain text, not code again (the webview's own
  // deletions left the deleted code's mark for the next keys, with nothing on screen to show it)
  await page.evaluate(() => {
    const ed = window.__editor;
    ed.commands.setContent('<h1>Code</h1><p>x <code>abc</code></p>');
    ed.commands.focus('end');
  });
  for (let i = 0; i < 3; i++) await page.keyboard.press('Backspace');
  await page.keyboard.type('new');
  await page.waitForTimeout(100);
  assert.equal((await page.evaluate(() => window.__editor.storage.markdown.getMarkdown())).trim(), '# Code\n\nx new', 'typed after the code was all deleted: plain text');
  console.log('ok   inline code all deleted: what is typed next is not code');

  // the caret as painted (drawn magenta, found in a screenshot; it blinks, so a few tries), on a plain line and on a
  // line with inline code, the same font: the same height
  await page.addStyleTag({ content: '.tiptap, .tiptap * { caret-color: #ff00ff !important; }' });
  const caretHeight = async () => {
    let best = 0;
    for (let i = 0; i < 16; i++) {
      const png = PNG.sync.read(await page.screenshot({ caret: 'initial' }));
      let y0 = 1e9, y1 = -1;
      for (let k = 0; k < png.data.length; k += 4) {
        if (png.data[k] > 200 && png.data[k + 1] < 80 && png.data[k + 2] > 200) { const y = Math.floor(k / 4 / png.width); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      }
      best = Math.max(best, y1 - y0 + 1);
      await page.waitForTimeout(60);
    }
    return best;
  };
  await page.evaluate(() => { const ed = window.__editor; ed.commands.setContent('<h1>Code</h1><p>plain words here</p><p>run <code>npm install</code> then go</p>'); });
  await page.evaluate(() => { const ed = window.__editor; let p = 0; ed.state.doc.descendants((n, q) => { if (!p && n.isText && n.text.includes('words')) p = q + 5; }); ed.commands.focus(); ed.commands.setTextSelection(p); });
  await page.waitForTimeout(300);
  const plain = await caretHeight();
  await page.evaluate(() => { const ed = window.__editor; let p = 0; ed.state.doc.descendants((n, q) => { if (!p && n.isText && n.text.includes('then')) p = q + 3; }); ed.commands.setTextSelection(p); });
  await page.waitForTimeout(300);
  const withCode = await caretHeight();
  assert.ok(plain > 0 && Math.abs(withCode - plain) <= 1, `caret on a line with inline code ${withCode}px, on a plain line ${plain}px`);
  console.log(`ok   the caret on a line with inline code is as tall as on a plain one (${withCode}px / ${plain}px)`);
  // A diagram on the whole screen (⤢) is the whole window, whatever the note around it is (a block that breaks out
  // past the text, a pane that is a size container); zoomed in, it scrolls under the trackpad. Put back, the note is
  // where it was and scrolls as before (it was left at the note's end, the caret's place).
  const tall = Array.from({ length: 24 }, (_, i) => `  N${i}[Step ${i}] --> N${i + 1}[Step ${i + 1}]`).join('\n');
  const lines = (w) => Array.from({ length: 30 }, (_, i) => `${w} ${i}`).join('\n\n');
  await page.evaluate(([tall, a, b]) => { const ed = window.__editor; ed.commands.setContent(ed.storage.markdown.parser.parse(`# D\n\n${a}\n\n\`\`\`mermaid\nflowchart TD\n${tall}\n\`\`\`\n\n${b}\n`)); ed.commands.focus('end'); }, [tall, lines('before'), lines('after')]);
  await page.waitForSelector('.dblock svg', { timeout: 15000 });
  const pane = () => page.evaluate(() => { let e = document.querySelector('.tiptap'); while (e && !(e.scrollHeight > e.clientHeight && /auto|scroll/.test(getComputedStyle(e).overflowY))) e = e.parentElement; return e ? e.scrollTop : -1; });
  await page.locator('.dblock').evaluate((d) => d.scrollIntoView({ block: 'center' }));
  await page.locator('.dblock').hover();
  await page.locator('.dblock button[aria-label="Full screen"]').scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  const at = await pane();
  await page.locator('.dblock button[aria-label="Full screen"]').click();
  await page.waitForTimeout(600);
  const box = await page.locator('.dblock.full').evaluate((d) => { const r = d.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round); });
  assert.deepEqual(box, [0, 0, 1000, 700], 'the whole screen is the window');
  for (let i = 0; i < 4; i++) await page.locator('.dblock.full button[aria-label="Zoom in"]').click();
  await page.waitForTimeout(300);
  const canvasTop = () => page.locator('.dblock.full .diagram-canvas').evaluate((c) => c.scrollTop);
  const top0 = await canvasTop();
  await page.mouse.move(500, 400);
  await page.mouse.wheel(0, 300);
  await page.waitForTimeout(400);
  assert.ok((await canvasTop()) > top0, `zoomed in, the trackpad scrolls the diagram (${top0} → ${await canvasTop()})`);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  assert.ok(Math.abs((await pane()) - at) <= 2, `put back, the note is where it was (${at} → ${await pane()})`);
  await page.mouse.move(500, 400);
  await page.mouse.wheel(0, -300);
  await page.waitForTimeout(400);
  assert.ok((await pane()) < at, 'and it scrolls');
  console.log('ok   a diagram on the whole screen fills the window, scrolls zoomed in, and gives the note back where it was');
  // a diagram's right-click menu copies it as a picture (in the note's colours, its labels drawn, at twice its size)
  // and as the markdown the note keeps; a chart Eve draws as HTML (a pie) comes out as a picture too
  const clipPage = await browser.newPage({ viewport: { width: 1000, height: 800 } });
  await clipPage.addInitScript(() => {
    localStorage.clear();
    localStorage.setItem('eve.notes.c', '---\nid: c\nupdated: 1\ndeleted: false\norder: 0\n---\n# Copy\n\n```mermaid\nflowchart TD\n  A[Write the plan] --> B[Ship it]\n```\n\n```mermaid\npie title Time\n  "Work" : 60\n  "Rest" : 40\n```\n');
    window.__clip = [];
    navigator.clipboard.write = async (items) => { for (const it of items) window.__clip.push({ type: 'image', bytes: [...new Uint8Array(await (await it.getType('image/png')).arrayBuffer())] }); };
    navigator.clipboard.writeText = async (text) => void window.__clip.push({ type: 'text', text });
  });
  await clipPage.goto(URL_);
  await clipPage.waitForSelector('.tiptap .mermaid-view svg g.node');
  await clipPage.waitForSelector('.tiptap .mermaid-view .chart');
  const copyFrom = async (i, label) => {
    await clipPage.evaluate(() => (window.__clip = []));
    await clipPage.locator('.tiptap .mermaid-view').nth(i).click({ button: 'right' });
    await clipPage.locator('[role=menuitem]', { hasText: label }).click();
    await clipPage.waitForFunction(() => window.__clip.length > 0, null, { timeout: 10000 });
    return clipPage.evaluate(() => window.__clip[0]);
  };
  for (const [i, what, w] of [[0, 'flowchart', 'svg'], [1, 'pie', '.chart']]) {
    const got = await copyFrom(i, 'Copy image');
    assert.equal(got.type, 'image', `${what}: a picture on the clipboard`);
    const png = PNG.sync.read(Buffer.from(got.bytes));
    const drawn = await clipPage.locator('.tiptap .mermaid-view').nth(i).locator(w).first().evaluate((el) => el instanceof SVGSVGElement && el.viewBox.baseVal.width ? el.viewBox.baseVal.width : el.scrollWidth);
    assert.ok(Math.abs(png.width - 2 * (drawn + 32)) <= 4, `${what}: at twice its size, in a margin (${png.width} for ${drawn})`);
    // its words are there: the text's dark ink, not only the boxes' and the lines' light greys
    let ink = 0;
    for (let p = 0; p < png.data.length; p += 4) if (png.data[p] + png.data[p + 1] + png.data[p + 2] < 300 && png.data[p + 3] > 200) ink++;
    assert.ok(ink > 200, `${what}: its labels are drawn in the picture (${ink} dark pixels)`);
  }
  const text = await copyFrom(0, 'Copy Markdown');
  assert.deepEqual(text, { type: 'text', text: '```mermaid\nflowchart TD\n  A[Write the plan] --> B[Ship it]\n```' });
  console.log('ok   a diagram copies from its menu as a picture, labels and all, and as its markdown');
  // "// 주석" typed into code with a Korean input method: every key, even a "/", comes through the input method, and
  // the line went uncoloured as it became a comment; in WebKit the block's colours stayed wrong even once the comment
  // was deleted. Drawn again as each word goes in, the comment is coloured, and deleted, the code is as it was.
  const imePage = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  await imePage.addInitScript(() => { localStorage.clear(); localStorage.setItem('eve.notes.i', '---\nid: i\nupdated: 1\ndeleted: false\norder: 0\n---\n# Code\n\n```typescript\nconst a: number = 1;\n```\n'); });
  await imePage.goto(URL_);
  await imePage.waitForSelector('.tiptap pre .hljs-keyword');
  const colours = () => imePage.evaluate(() => [...document.querySelectorAll('.tiptap pre [class^=hljs]')].map((e) => `${e.className}:${e.textContent}`).join(' | '));
  const plainColours = await colours();
  // the caret at the code's start (Home is no such key in WebKit on a Mac: it left the caret where the click put it)
  await imePage.evaluate(() => {
    const ed = window.__editor;
    let at = 0;
    ed.state.doc.descendants((n, p) => { if (n.type.name === 'codeBlock') at = p + 1; });
    ed.commands.focus();
    ed.commands.setTextSelection(at);
  });
  // each key a composition of its own, as a Korean input method sends even a "/"
  await imePage.evaluate(async () => {
    const el = document.querySelector('.tiptap');
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    for (const ch of ['/', '/', ' ', '주']) {
      el.dispatchEvent(new CompositionEvent('compositionstart', { data: '' }));
      el.dispatchEvent(new CompositionEvent('compositionupdate', { data: ch }));
      document.execCommand('insertText', false, ch);
      await wait(30);
      el.dispatchEvent(new CompositionEvent('compositionend', { data: ch }));
      await wait(120);
    }
  });
  await imePage.waitForTimeout(300);
  assert.equal(await colours(), 'hljs-comment:// 주const a: number = 1;', 'the line typed into a comment is coloured as one');
  for (let i = 0; i < 4; i++) await imePage.keyboard.press('Backspace');
  await imePage.waitForTimeout(300);
  assert.equal(await colours(), plainColours, 'the comment deleted, the code is coloured as it was');
  console.log('ok   a comment typed through an input method is coloured, and deleted, the code is again');

  // a key just after a 한글 syllable is that key: WebKit's ProseMirror dropped the first one within 0.5s of a
  // composition (meant for a Japanese IME's confirming ↩), so Tab did not indent and ↩ in code made no line
  const afterHangul = async (md, at, key) => {
    await imePage.evaluate(([md, at]) => {
      const ed = window.__editor;
      ed.commands.setContent(ed.storage.markdown.parser.parse(md), true);
      let pos = 0;
      ed.state.doc.descendants((n, p) => { if (!pos && n.isTextblock && n.textContent.includes(at)) pos = p + 1 + n.content.size; });
      ed.commands.focus(); ed.commands.setTextSelection(pos);
    }, [md, at]);
    await imePage.evaluate(async () => {
      const el = document.querySelector('.tiptap'), wait = (ms) => new Promise((r) => setTimeout(r, ms));
      el.dispatchEvent(new CompositionEvent('compositionstart', { data: '' }));
      el.dispatchEvent(new CompositionEvent('compositionupdate', { data: '글' }));
      document.execCommand('insertText', false, '글');
      el.dispatchEvent(new CompositionEvent('compositionend', { data: '글' }));
      await wait(100);
    });
    await imePage.keyboard.press(key);
    await imePage.waitForTimeout(200);
    return imePage.evaluate(() => window.__editor.storage.markdown.getMarkdown());
  };
  assert.equal(await afterHangul('- one\n- two', 'two', 'Tab'), '- one\n  - two글', 'Tab just after 한글 indents the item');
  assert.equal(await afterHangul('```\nlet a\n```', 'let a', 'Enter'), '```\nlet a글\n\n```', '↩ just after 한글 in code makes a line in it');
  console.log('ok   Tab and ↩ just after a 한글 syllable do what they do');

  // ← → at an edge of inline code step across it first, in place, with the webview's own arrows: after `ab` → once and
  // what is typed is plain, the caret drawn outside the code's box; → again goes on. Typed through an input method too
  const atEdge = async (keys, text, ime = false) => {
    await imePage.evaluate(() => {
      const ed = window.__editor;
      ed.commands.setContent(ed.storage.markdown.parser.parse('# T\n\nw `ab`cd'), true);
      let pos = 0;
      ed.state.doc.descendants((n, p) => { if (!pos && n.isText && n.text === 'ab') pos = p + 2; });
      ed.commands.focus(); ed.commands.setTextSelection(pos);
    });
    for (const k of keys) await imePage.keyboard.press(k);
    await imePage.waitForTimeout(50);
    const drawn = await imePage.evaluate(() => {
      const c = document.querySelector('.tiptap .code-caret'), code = document.querySelector('.tiptap p code');
      if (!c) return null;
      const after = c.classList.contains('code-caret-after'), box = c.getBoundingClientRect();
      const x = (after ? box.right : box.left) + parseFloat(getComputedStyle(c, after ? '::after' : '::before').marginLeft);
      return { inCode: !c.classList.contains('out'), x: Math.round(x), right: Math.round(code.getBoundingClientRect().right) };
    });
    if (ime) await imePage.evaluate(async (t) => {
      const el = document.querySelector('.tiptap'), wait = (ms) => new Promise((r) => setTimeout(r, ms));
      el.dispatchEvent(new CompositionEvent('compositionstart', { data: '' }));
      el.dispatchEvent(new CompositionEvent('compositionupdate', { data: t }));
      document.execCommand('insertText', false, t);
      el.dispatchEvent(new CompositionEvent('compositionend', { data: t }));
      await wait(100);
    }, text);
    else await imePage.keyboard.type(text);
    await imePage.waitForTimeout(150);
    return { line: (await imePage.evaluate(() => window.__editor.storage.markdown.getMarkdown())).split('\n\n')[1].trimEnd(), drawn };
  };
  let r = await atEdge([], 'z');
  assert.equal(r.line, 'w `abz`cd', 'after the code, typed on, the letter is code');
  assert.ok(r.drawn?.inCode, `the caret is drawn in the code (${JSON.stringify(r.drawn)})`);
  r = await atEdge(['ArrowRight'], 'z');
  assert.equal(r.line, 'w `ab`zcd', '→ once after the code: what is typed is plain, beside it');
  assert.ok(r.drawn && !r.drawn.inCode && r.drawn.x >= r.drawn.right, `…and the caret is drawn outside the code's box (${JSON.stringify(r.drawn)})`);
  assert.equal((await atEdge(['ArrowRight', 'ArrowRight'], 'z')).line, 'w `ab`czd', '→ twice goes on past the next letter');
  assert.equal((await atEdge(['ArrowRight', 'ArrowRight', 'ArrowLeft'], 'z')).line, 'w `ab`zcd', 'back with ←: outside the code first');
  assert.equal((await atEdge(['ArrowRight', 'ArrowRight', 'ArrowLeft', 'ArrowLeft'], 'z')).line, 'w `abz`cd', '← again: into it, in place');
  assert.equal((await atEdge(['ArrowRight'], '글', true)).line, 'w `ab`글cd', 'a 한글 syllable typed outside the code is plain');
  assert.equal((await atEdge([], '글', true)).line, 'w `ab글`cd', '…and inside it, code');
  console.log('ok   ← → at an edge of inline code step across it in place; the caret is drawn on its side');

  // a diagram draws itself in once it is seen (diagramMotion.ts): not again when it is changed; a box pointed at, the way through it lit
  {
    const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
    const body = '# M\n\n```mermaid\nflowchart LR\n  A[Write] -->|save| B{Synced?}\n  B --> C[Done]\n```\n';
    await page.addInitScript((body) => { localStorage.clear(); localStorage.setItem('eve.notes.a', `---\nid: a\nupdated: 1\ndeleted: false\norder: 0\n---\n${body}`); }, body);
    // each animation started in the drawing, counted as it starts: one drawn at once (by Eve) draws itself in quicker
    // than a slow machine looks, and what is running by then is nothing to go by
    await page.addInitScript(() => {
      const log = (window.__motion = []), anim = Element.prototype.animate;
      Element.prototype.animate = function (...a) { if (this.closest?.('.mermaid-view')) log.push(1); return anim.apply(this, a); };
    });
    await page.goto(URL_);
    await page.waitForSelector('.tiptap .mermaid-view svg');
    const started = () => page.evaluate(() => window.__motion.length);
    assert.ok(await page.waitForFunction(() => window.__motion.length >= 5, null, { timeout: 5000 }).then(() => true, () => false), 'its boxes, lines and label are drawn in');
    // drawn in: no animation left that ends (the light along its lines runs on for good)
    await page.waitForFunction(() => document.querySelector('.tiptap .mermaid-view svg').getAnimations({ subtree: true }).every((a) => a.effect?.getTiming().iterations === Infinity), null, { timeout: 5000 });
    assert.equal(await page.locator('.tiptap .mermaid-view .eve-flow').count(), 2, 'then light flows along each line');
    // a box pointed at lights the way through it; the pointer gone, the whole chart again
    const b = await page.locator('.tiptap .mermaid-view g.node[id$="-flowchart-B-0"]').boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.waitForTimeout(200);
    assert.ok(await page.locator('.tiptap .mermaid-view svg.eve-focus g.node.eve-here').count() === 1, 'pointed at: its way through lit');
    await page.mouse.move(2, 2);
    assert.equal(await page.locator('.tiptap .mermaid-view svg.eve-focus').count(), 0, 'and none once the pointer leaves');
    const was = await page.evaluate(() => document.querySelector('.tiptap .mermaid-view svg').id);
    const before = await started();
    await page.evaluate(() => { const ed = window.__editor; let at = -1, node; ed.state.doc.descendants((n, p) => { if (at < 0 && n.type.name === 'codeBlock') { at = p; node = n; } }); ed.view.dispatch(ed.state.tr.insertText('\n  C --> D[Shipped]', at + 1 + node.textContent.length)); });
    await page.waitForFunction((was) => document.querySelector('.tiptap .mermaid-view svg')?.id !== was, was);
    await page.waitForTimeout(300);
    assert.equal(await started(), before, 'drawn again after a change: no intro this time');
    await page.close();
    console.log('ok   a diagram draws itself in once, light flows along its lines; a box pointed at lights its way');
  }
  // text dragged over in code is lit when Code background is Light or Dark: the code's own ground sits under the
  // selection, which is drawn beneath the text (selectionLayer.ts); the ground had covered it
  {
    const page = await browser.newPage({ viewport: { width: 1000, height: 600 } });
    await page.addInitScript(() => { localStorage.clear(); localStorage.setItem('eve.notes.a', `---\nid: a\nupdated: 1\ndeleted: false\norder: 0\n---\n# Code\n\n\`\`\`js\nconst alpha = 1;\nconst beta = 2;\n\`\`\`\n`); });
    await page.goto(URL_);
    await page.waitForSelector('.tiptap pre');
    for (const shade of ['light', 'dark']) {
      await page.evaluate((s) => { document.documentElement.dataset.code = s; window.getSelection()?.removeAllRanges(); }, shade);
      const r = await page.locator('.tiptap pre').first().boundingBox();
      const spot = { x: Math.round(r.x + 60), y: Math.round(r.y + 22) };
      const colourAt = async () => { const png = PNG.sync.read(await page.screenshot({ clip: { ...spot, width: 1, height: 1 } })); return [...png.data.slice(0, 3)].join(); };
      await page.mouse.click(r.x + r.width - 20, r.y + r.height - 14);
      await page.waitForFunction(() => window.getSelection()?.isCollapsed);
      const unlit = await colourAt();
      await page.mouse.move(r.x + 20, r.y + 20);
      await page.mouse.down();
      await page.mouse.move(r.x + 200, r.y + 46, { steps: 8 });
      await page.mouse.up();
      await page.waitForFunction(() => window.getSelection()?.toString().includes('beta'));
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      assert.notEqual(await colourAt(), unlit, `Code background ${shade}: the text dragged over is lit`);
    }
    await page.close();
    console.log('ok   text dragged over in code is lit on a Light or Dark code background');
  }
} finally {
  await browser.close();
  await server?.close();
}
