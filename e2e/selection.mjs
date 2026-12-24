// Needs WebKit for Playwright: npx playwright-core install webkit.
import { webkit } from 'playwright-core';
import { PNG } from 'pngjs';
import { writeFileSync, mkdirSync } from 'node:fs';

const OUT = new URL('./out', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
const server = process.env.EVE_URL ? null : await (await import('vite')).createServer({ server: { port: 0 }, logLevel: 'error' }).then((v) => v.listen());
const URL_ = process.env.EVE_URL ?? server.resolvedUrls.local[0];
let page, DARK = false;
const MIN_LIT_INSIDE = 300, MAX_STRAY_OUTSIDE = 12, MIN_INK_PERCENT = 80;
const NOT_NOTE_TEXT = 'label, [contenteditable="false"]';

async function setup() {
  const IMG = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 240; c.height = 60; const x = c.getContext('2d'); x.fillStyle = '#f4a261'; x.fillRect(0, 0, 240, 60); return c.toDataURL(); });
  const note = [
    '# H1제목 첫 줄',
    '',
    'P1 aaaa 첫 문단은 꽤 긴 문장으로 오른쪽 끝까지 이어지지는 않습니다 P1z',
    '',
    'P2 bbbb 둘째 문단 P2z',
    '',
    'M1 ==형광 xxxx 칠한 글자 yyyy== M1z',
    '',
    '- B1 cccc 불릿 하나 꽤 긴 텍스트 B1z',
    '  - B1a dddd 하위 불릿 B1az',
    '- B2 eeee 불릿 둘 B2z',
    '',
    '- [ ] T1 ffff 할 일 하나 꽤 긴 텍스트 T1z',
    '  - [ ] T1a gggg 하위 할 일 T1az',
    '- [x] T2 hhhh 끝낸 할 일 T2z',
    '',
    '1. N1 iiii 번호 하나 N1z',
    '2. N2 jjjj 번호 둘 N2z',
    '',
    '> [!💡]',
    '> C1 kkkk 콜아웃 안 C1z',
    '',
    '<details open>',
    '<summary>G1 llll 토글 제목 G1z</summary>',
    '',
    'G2 mmmm 토글 안 G2z',
    '',
    '</details>',
    '',
    '> Q1 nnnn 인용 Q1z',
    '',
    '```',
    'K1 oooo code line K1z',
    'K2 pppp code K2z',
    '```',
    '',
    '| X1 qqqq | X2 rrrr |',
    '| --- | --- |',
    '| X3 ssss | X4 tttt |',
    '',
    'I0 before image I0z',
    '',
    `![](${IMG})`,
    '',
    'https://github.com',
    '',
    'I9 after card I9z',
    '',
    ' ',
    '',
    'E1 uuuu 빈 줄 뒤 E1z **굵게 vvvv** `코드 wwww` E1y',
  ].join('\n');
  await page.evaluate(async (md) => {
    const m = await import('/src/lib/editor.ts');
    const noop = () => {}; const ui = { visible: () => false, show: noop, hide: noop, update: noop, key: () => false, move: noop, select: () => false };
    const el = document.createElement('div'); document.body.append(el); el.className = 'editor'; el.id = 'seltest';
    Object.assign(el.style, { position: 'fixed', inset: '0', background: 'var(--bg)', zIndex: 30, padding: '20px 60px', overflow: 'hidden' });
    window.__ed = m.createEditor({ element: el, content: md, onUpdate: noop, onOpenNote: noop, targets: () => [], suggestionUI: ui, calendarUI: ui, emojiUI: ui });
    m.applyKeymap(window.__ed);
  }, note);
  await page.waitForTimeout(600);
}

const at = (token) => page.evaluate(([t, skip]) => {
  const w = document.createTreeWalker(document.querySelector('#seltest .tiptap'), NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode());) {
    if (n.parentElement.closest(skip)) continue;
    const i = n.data.indexOf(t);
    if (i < 0) continue;
    const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + t.length);
    const b = r.getBoundingClientRect();
    return { l: b.left, r: b.right, y: b.top + b.height / 2 };
  }
  throw new Error(`no ${t}`);
}, [token, NOT_NOTE_TEXT]);

const expected = () => page.evaluate((skip) => {
  const root = document.querySelector('#seltest .tiptap');
  const sel = getSelection(); if (!sel.rangeCount) return { rects: [], text: '' };
  const range = sel.getRangeAt(0); const rects = [];
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode());) {
    if (!range.intersectsNode(n) || !n.data.length || n.parentElement.closest(skip)) continue;
    const r = document.createRange();
    r.setStart(n, n === range.startContainer ? range.startOffset : 0);
    r.setEnd(n, n === range.endContainer ? range.endOffset : n.data.length);
    for (const b of r.getClientRects()) if (b.width > 0) rects.push([b.left, b.top, b.right, b.bottom]);
  }
  const atoms = [];
  for (const e of root.querySelectorAll('.in-sel, .pm-sel, .selectedCell')) { const b = e.getBoundingClientRect(); const r = [b.left - 4, b.top - 4, b.right + 4, b.bottom + 4]; rects.push(r); atoms.push(r); }
  const painted = [...root.querySelectorAll('.pm-sel')].map((e) => { const b = e.getBoundingClientRect(); const top = document.elementFromPoint(b.left + 3, b.top + b.height / 2); return e.textContent.slice(0, 12) + '@' + Math.round(b.left) + ',' + Math.round(b.top) + ' ' + Math.round(b.width) + 'x' + Math.round(b.height) + ' top=' + top?.tagName + '.' + (top?.className || '') + ' vis=' + getComputedStyle(e).visibility + ' op=' + getComputedStyle(e).opacity; });
  const wholeCodeChipRects = () => [...root.querySelectorAll('code')]
    .filter((c) => !c.closest('pre') && range.intersectsNode(c) && range.comparePoint(c, 0) >= 0 && range.comparePoint(c, c.childNodes.length) <= 0)
    .map((c) => { const b = c.getBoundingClientRect(); return [b.left - 2, b.top - 2, b.right + 2, b.bottom + 2]; });
  rects.push(...wholeCodeChipRects());
  const layer = document.querySelectorAll('#seltest .sel-layer > div').length;
  return { rects, atoms, layer, text: String(sel), pm: window.__ed.state.selection.from + '-' + window.__ed.state.selection.to, painted };
}, NOT_NOTE_TEXT);

let BASE = null;
async function pointerOffHover() { await page.mouse.move(5, 1090); await page.waitForTimeout(450); }
const selectionShape = () => page.evaluate(() => {
  const { state } = window.__ed; const s = state.selection; let table;
  state.doc.descendants((n, pos) => { if (n.type.name === 'table') table = [pos, pos + n.nodeSize]; return !table; });
  return { kind: '$anchorCell' in s ? 'cell' : s.constructor.name === 'TextSelection' ? 'text' : s.constructor.name, from: s.from, to: s.to, table };
});
async function screenshotUnselected() {
  await page.evaluate(() => { window.__ed.view.focus(); window.__ed.commands.setTextSelection(1); });
  await pointerOffHover();
  BASE = PNG.sync.read(await page.screenshot());
}
async function measure(name) {
  await pointerOffHover();
  const exp = await expected();
  const buf = await page.screenshot();
  writeFileSync(`${OUT}/${name}.png`, buf);
  const after = await page.evaluate(() => window.__ed.state.selection.from + '-' + window.__ed.state.selection.to);
  const sel = await selectionShape();
  const png = PNG.sync.read(buf);
  const S = 2, PAD = 2;
  const inRects = (x, y) => exp.rects.some(([l, t, r, b]) => x >= (l - PAD) * S && x <= (r + PAD) * S && y >= (t - PAD) * S && y <= (b + PAD) * S);
  const inAtoms = (x, y) => exp.atoms.some(([l, t, r, b]) => x >= l * S && x <= r * S && y >= t * S && y <= b * S);
  const dark = (d, i) => { const lum = 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]; return DARK ? lum > 170 : lum < 90; };
  let inside = 0, outside = 0, inkBefore = 0, inkAfter = 0; const stray = [];
  for (let y = 0; y < png.height; y++) for (let x = 0; x < png.width; x++) {
    const i = (y * png.width + x) * 4, a = png.data, b = BASE.data;
    const changed = Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 24;
    const inside_ = inRects(x, y);
    const underText = inside_ && !inAtoms(x, y);
    if (underText) { if (dark(b, i)) inkBefore++; if (dark(a, i)) inkAfter++; }
    if (!changed) continue;
    if (inside_) inside++; else { outside++; if (stray.length < 4) stray.push([Math.round(x / S), Math.round(y / S)]); }
  }
  return { name, sel, layer: exp.layer, pm: exp.pm === after ? exp.pm : exp.pm + '→' + after, text: exp.text.replace(/\s+/g, ' ').slice(0, 40), inside, outside, ink: inkBefore ? Math.round((100 * inkAfter) / inkBefore) : 100, stray };
}

async function drag(a, b, opts = {}) {
  const A = await at(a), B = await at(b);
  const ax = opts.fromEnd ? A.r - 1 : A.l + 1, bx = opts.before ? B.l - opts.before : opts.pastEnd ? B.r + (opts.pastEnd) : opts.toEnd ? B.r - 1 : B.l + 1;
  await page.mouse.move(ax, A.y); await page.mouse.down();
  await page.mouse.move(bx, B.y, { steps: 16 }); await page.mouse.up();
  await page.waitForTimeout(500);
}
async function keys(start, seq) {
  const A = await at(start);
  await page.mouse.click(A.l + 1, A.y);
  for (const k of seq) await page.keyboard.press(k);
  await page.waitForTimeout(500);
}

const CASES = [
  ['01-same-line', () => drag('aaaa', '오른쪽')],
  ['02-para-to-para', () => drag('aaaa', '둘째')],
  ['03-para-to-bullet', () => drag('bbbb', '불릿 하나')],
  ['04-bullet-to-bullet', () => drag('cccc', '불릿 둘')],
  ['05-nested-up', () => drag('B2z', 'dddd')],
  ['06-bullet-to-todo', () => drag('eeee', '할 일 하나')],
  ['07-todo-to-todo', () => drag('ffff', '끝낸')],
  ['08-subtodo-to-number', () => drag('gggg', '번호 둘')],
  ['09-heading-to-para', () => drag('제목', 'aaaa')],
  ['10-callout-out', () => drag('kkkk', '토글 제목')],
  ['11-toggle-in-out', () => drag('mmmm', '인용')],
  ['12-quote-to-code', () => drag('nnnn', 'line')],
  ['13-code-inside', () => drag('oooo', 'pppp')],
  ['14-table-cells', () => drag('qqqq', 'ssss'), tableCellsOnly],
  ['15-over-image-card', () => drag('tttt', '빈 줄 뒤'), textOutOfTableDown],
  ['16-drag-past-line-end', () => drag('cccc', 'B2z', { pastEnd: 300 })],
  ['17-into-line-end-todo', () => drag('ffff', 'T1az', { pastEnd: 260 })],
  ['18-reverse-long', () => drag('E1z', 'bbbb')],
  ['19-marks-inline', () => drag('uuuu', 'wwww')],
  ['20-shift-arrows', () => keys('cccc', ['Shift+ArrowDown', 'Shift+ArrowDown', 'Shift+ArrowDown', 'Shift+ArrowRight', 'Shift+ArrowRight'])],
  ['21-shift-arrows-up', () => keys('hhhh', ['Shift+ArrowUp', 'Shift+ArrowUp', 'Shift+ArrowLeft'])],
  ['22-select-all', () => keys('aaaa', ['ControlOrMeta+a'])],
  ['23-within-cell', () => drag('qqqq', 'qqqq', { toEnd: true })],
  ['24-across-image-card', () => drag('before', 'after')],
  ['25-heading-partial', () => drag('제목', '줄', { toEnd: true })],
  ['41-inside-highlight', () => drag('xxxx', 'yyyy', { toEnd: true })],
  ['26-callout-inside', () => drag('kkkk', '콜아웃 안', { toEnd: true })],
  ['27-across-empty-line', () => drag('after', '빈 줄')],
  ['28-table-down-out', () => drag('ssss', 'before'), textOutOfTableDown],
  ['29-table-up-out', () => drag('rrrr', '인용'), textOutOfTableUp],
  ['30-over-table', () => drag('인용', 'before'), textOverTable],
  ['31-table-across-cells', () => drag('rrrr', 'tttt'), tableCellsOnly],
  ['32-table-out-and-back', async () => {
    const A = await at('ssss'), B = await at('before'), C = await at('tttt');
    await page.mouse.move(A.l + 1, A.y); await page.mouse.down();
    await page.mouse.move(B.l + 1, B.y, { steps: 12 }); await page.mouse.move(C.l + 1, C.y, { steps: 12 }); await page.mouse.up();
    await page.waitForTimeout(500);
  }, tableCellsOnly],
  ['33-shift-down-out-of-table', () => keys('ssss', ['Shift+ArrowDown', 'Shift+ArrowDown']), textOutOfTableDown],
  ['34-shift-down-over-table', () => keys('pppp', ['Shift+ArrowDown', 'Shift+ArrowDown', 'Shift+ArrowDown', 'Shift+ArrowDown', 'Shift+ArrowDown']), textOverTable],
  ['35-shift-up-out-of-table', () => keys('qqqq', ['Shift+ArrowUp', 'Shift+ArrowUp']), textOutOfTableUp],
  ['36-shift-cells-then-out', () => keys('qqqq', ['Shift+ArrowDown', 'Shift+ArrowDown', 'Shift+ArrowDown']), textOutOfTableDown],
  ['37-table-to-line-start', () => drag('ssss', 'I0', { before: 30 }), textOutOfTableDown],
  ['38-up-over-image-card', () => drag('I9z', 'before')],
  ['39-up-out-of-callout', () => drag('C1z', 'jjjj')],
  ['40-up-out-of-todo', () => drag('T1az', 'cccc')],
];
function tableCellsOnly({ kind, from, to, table: [a, b] }) { return kind === 'cell' && from > a && to < b; }
function textOutOfTableDown({ kind, from, to, table: [a, b] }) { return kind === 'text' && from > a && from < b && to > b; }
function textOutOfTableUp({ kind, from, to, table: [a, b] }) { return kind === 'text' && from < a && to > a && to < b; }
function textOverTable({ kind, from, to, table: [a, b] }) { return kind === 'text' && from < a && to > b; }

const pictureNote = (above, caption) => page.evaluate(([above, caption]) => {
  const c = document.createElement('canvas'); c.width = 240; c.height = 60; c.getContext('2d').fillRect(0, 0, 240, 60);
  window.__ed.commands.focus();
  window.__ed.commands.setContent(`${above}\n\n![${caption}](${c.toDataURL()})\n\nCap9 below`);
}, [above, caption]);
const twoFrames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
function pixelsChanged(before, after) {
  let lit = 0;
  for (let i = 0; i < after.data.length; i += 4) if (Math.abs(after.data[i] - before.data[i]) + Math.abs(after.data[i + 1] - before.data[i + 1]) + Math.abs(after.data[i + 2] - before.data[i + 2]) > 24) lit++;
  return lit;
}
const caseResult = (name, ok, pm) => ({ name, inside: ok ? 1000 : 0, outside: 0, ink: 100, pm, sel: {} });

async function selectionFollowsGrowthAbove() {
  await screenshotUnselected();
  await drag('cccc', 'dddd');
  await page.evaluate(() => { const d = document.createElement('div'); d.style.height = '37px'; const t = document.querySelector('.tiptap'); t.parentElement.insertBefore(d, t); });
  await page.waitForTimeout(800);
  const off = await page.evaluate(() => {
    const box = document.querySelector('.sel-layer > div')?.getBoundingClientRect();
    const r = getSelection().getRangeAt(0).getClientRects()[0];
    return box && r ? Math.abs(box.top - r.top) : 999;
  });
  return caseResult('shift-above-selection', off <= 2, `off by ${Math.round(off)}px`);
}

async function captionDragPicksWords() {
  await pictureNote('Cap0 above', 'Caption words to drag over');
  const cap = await page.locator('#seltest .img-cap').boundingBox();
  const clip = { x: cap.x, y: cap.y, width: cap.width, height: cap.height };
  const before = PNG.sync.read(await page.screenshot({ clip }));
  await page.mouse.move(cap.x + 4, cap.y + cap.height / 2); await page.mouse.down();
  await page.mouse.move(cap.x + cap.width - 4, cap.y + cap.height / 2, { steps: 16 }); await page.mouse.up();
  await twoFrames();
  const lit = pixelsChanged(before, PNG.sync.read(await page.screenshot({ clip })));
  const got = await page.evaluate(() => ({ text: getSelection().toString(), kids: document.querySelector('#seltest .img-cap').childNodes.length }));
  const ok = got.text.length > 10 && 'Caption words to drag over'.includes(got.text) && got.kids === 1 && lit > 300;
  return caseResult('caption-drag', ok, `picked "${got.text}", ${got.kids} node(s) in the caption, ${lit} px lit`);
}

async function captionShiftArrowAtCodeEdge() {
  await pictureNote('Cap0 `code` above', 'Caption words to select');
  await page.evaluate(() => { window.__ed.commands.focus(); window.__ed.commands.setTextSelection(6); });
  const cap = await page.locator('#seltest .img-cap').boundingBox();
  const clip = { x: cap.x, y: cap.y, width: cap.width, height: cap.height };
  await page.mouse.click(cap.x + cap.width - 2, cap.y + cap.height / 2);
  const before = PNG.sync.read(await page.screenshot({ clip }));
  for (let i = 0; i < 6; i++) await page.keyboard.press('Shift+ArrowLeft');
  await twoFrames();
  const lit = pixelsChanged(before, PNG.sync.read(await page.screenshot({ clip })));
  const got = await page.evaluate(() => {
    const mark = document.querySelector('#seltest .code-caret');
    const drawn = mark && ['::before', '::after'].some((p) => { const s = getComputedStyle(mark, p); return s.display !== 'none' && s.content !== 'none'; });
    return { text: String(getSelection()), caret: getComputedStyle(document.activeElement).caretColor, noteCaret: !!drawn };
  });
  const ok = got.text === 'select' && got.caret !== 'rgba(0, 0, 0, 0)' && !got.noteCaret && lit > 100;
  return caseResult('caption-shift-arrow', ok, `picked "${got.text}", caret ${got.caret}, the note's caret ${got.noteCaret ? 'still drawn' : 'gone'}, ${lit} px lit`);
}

async function everyFieldShowsCaretAndSelection() {
  await page.evaluate(async () => {
    const { SAMPLES } = await import('/src/lib/schemaSamples.ts');
    window.__ed.commands.setContent('go `code` x\n\n' + Object.values(SAMPLES).join('\n\n'));
  });
  await page.locator('#seltest .db-title').first().waitFor();
  const hidden = await page.evaluate(() => {
    const root = document.querySelector('#seltest .tiptap');
    const fields = [...root.querySelectorAll('input:not([type=checkbox]):not([type=radio]), textarea, figcaption')].filter((e) => e.getClientRects().length);
    const wrong = [];
    for (const f of fields) {
      window.__ed.commands.focus(); window.__ed.commands.setTextSelection(4);
      if (f.tagName === 'FIGCAPTION') f.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      f.focus();
      const name = `${f.tagName.toLowerCase()}.${f.classList[0] ?? ''}`;
      if (document.activeElement !== f) { wrong.push(`${name} took no focus`); continue; }
      if (getComputedStyle(f).caretColor === 'rgba(0, 0, 0, 0)') wrong.push(`${name}: no caret`);
      const lit = getComputedStyle(f, '::selection').backgroundColor;
      if (lit === 'rgba(0, 0, 0, 0)' || lit === 'transparent') wrong.push(`${name}: selection not lit`);
    }
    return { fields: fields.length, wrong };
  });
  return caseResult('fields-caret-and-selection', hidden.fields > 0 && !hidden.wrong.length, `${hidden.fields} fields; ${hidden.wrong.join(', ') || 'all show both'}`);
}

const browser = await webkit.launch();
const results = [];
for (const dark of [false, true]) {
  DARK = dark;
  page = await browser.newPage({ viewport: { width: 1000, height: 1100 }, deviceScaleFactor: 2, colorScheme: dark ? 'dark' : 'light' });
  await page.goto(URL_);
  await page.waitForTimeout(1500);
  await setup();
  for (const [name, act, check] of CASES) {
    await screenshotUnselected();
    await act();
    const r = await measure((dark ? 'dark-' : '') + name);
    r.wrong = check && !check(r.sel);
    results.push(r);
  }
  if (!dark) results.push(await selectionFollowsGrowthAbove());
  results.push(await captionDragPicksWords(), await captionShiftArrowAtCodeEdge(), await everyFieldShowsCaretAndSelection());
  await page.close();
}
await browser.close();
await server?.close();

let failed = 0;
for (const r of results) {
  const collapsed = r.pm.includes('→');
  const ok = r.inside > MIN_LIT_INSIDE && r.outside <= MAX_STRAY_OUTSIDE && r.ink >= MIN_INK_PERCENT && !collapsed && !r.wrong;
  if (!ok) failed++;
  console.log(ok ? 'pass' : 'FAIL', r.name.padEnd(30), `inside ${r.inside}`.padEnd(15), `outside ${r.outside}`.padEnd(13), `ink ${r.ink}%`.padEnd(10), r.pm, collapsed ? '(collapsed after the drag)' : '', r.wrong ? `(wrong selection: ${r.sel.kind} ${r.sel.from}-${r.sel.to}, table ${r.sel.table})` : '');
}
console.log(`${results.length - failed}/${results.length} pass — screenshots in ${OUT}`);
process.exit(failed ? 1 : 0);
