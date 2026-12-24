// A box dragged across a flowchart of 30 boxes drawn by hand, in WebKit (the Mac app's engine): in a Mac window with the
// mouse, in a phone's with a finger, in the note and on the whole screen. Each move of the pointer is made as a frame
// begins, and timed to
//   drawn    the chart drawn anew, its lines found, and laid out (the tools round it with it)
//   painted  that frame painted
// (Not from one frame to the next: a WebKit without a window shows 30 a second, busy or idle.)
// Run: npm run e2e:drag   (its own dev server, or EVE_URL: a built app, `npx vite preview`, is the one to judge by)
// With DRAG_MAX_MS set, fails when the median painted of any drag is over it. DRAG_BOXES: another number of boxes.
import { webkit } from 'playwright-core';

const server = process.env.EVE_URL ? null : await (await import('vite')).createServer({ server: { port: 0 }, logLevel: 'error' }).then((v) => v.listen());
const URL_ = process.env.EVE_URL ?? server.resolvedUrls.local[0];
const BOXES = Number(process.env.DRAG_BOXES ?? 30), MOVES = 90, SEEDS = [1, 2, 3];

const rng = (seed) => { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
/** boxes at least 30 apart, 1.3 lines a box between any two of them: more of a tangle than a person draws */
function chart(seed) {
  const r = rng(seed), side = Math.sqrt(BOXES) * 230, boxes = [];
  for (let k = 0; boxes.length < BOXES && k < 5000; k++) {
    const b = { x: Math.floor(r() * side), y: Math.floor(r() * side), w: 90 + Math.floor(r() * 60) * 2, h: 42 + Math.floor(r() * 40) * 2 };
    if (boxes.every((c) => b.x + b.w + 30 <= c.x || c.x + c.w + 30 <= b.x || b.y + b.h + 30 <= c.y || c.y + c.h + 30 <= b.y)) boxes.push(b);
  }
  const any = () => `n${1 + Math.floor(r() * boxes.length)}`;
  const lines = Array.from({ length: Math.round(boxes.length * 1.3) }, () => `  ${any()} -->${r() < 0.3 ? '|"yes"|' : ''} ${any()}`);
  return `flowchart LR\n${boxes.map((b, i) => `  n${i + 1}["Step ${i + 1}"]\n  %% eve:box n${i + 1} c${i % 12} ${b.x},${b.y} ${b.w},${b.h}`).join('\n')}\n${lines.join('\n')}`;
}

const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
const fmt = (a) => `median ${median(a).toFixed(1)} ms, worst ${Math.max(...a).toFixed(1)} ms`;

const browser = await webkit.launch();
let over = false;
for (const [name, options] of Object.entries({
  mac: { viewport: { width: 1280, height: 860 } },
  phone: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36' },
})) for (const whole of [false, true]) {
  const drawn = [], painted = [];
  for (const seed of SEEDS) {
    const ctx = await browser.newContext(options), page = await ctx.newPage();
    await page.addInitScript((body) => { localStorage.clear(); localStorage.setItem('eve.notes.a', `---\nid: a\nupdated: 1\ndeleted: false\norder: 0\n---\n# Drag\n\n\`\`\`mermaid\n${body}\n\`\`\`\n`); localStorage.setItem('eve.lastNote', 'a'); }, chart(seed));
    await page.goto(URL_);
    await page.waitForSelector('.tiptap .mermaid-view svg.lanes g.node');
    if (whole) await page.evaluate(() => document.querySelector('.mermaid-expand').click());
    // the box nearest the middle, picked by a click (what a tap makes)
    const id = await page.evaluate(() => {
      const click = (el) => { const r = el.getBoundingClientRect(); el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 })); };
      const far = (g) => { const r = g.getBoundingClientRect(); return Math.hypot(r.left + r.width / 2 - innerWidth / 2, r.top + r.height / 2 - innerHeight / 2); };
      const g = [...document.querySelectorAll('.mermaid-view g.node')].sort((a, b) => far(a) - far(b))[0];
      click(g.querySelector('.sl-shape'));
      return /flowchart-(.+)-0$/.exec(g.id)[1];
    });
    await page.waitForSelector('.dblock.active .layer .ring');
    const took = await page.evaluate(async ({ id, moves, finger }) => {
      const box = () => document.querySelector(`.mermaid-view g.node[id$="-flowchart-${id}-0"]`);
      const r = box().getBoundingClientRect(), x0 = r.left + r.width / 2, y0 = r.top + r.height / 2;
      const on = finger ? document.querySelector('.layer .hold') : box().querySelector('.sl-shape');
      const fire = (el, type, x, y) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, pointerId: 1, pointerType: finger ? 'touch' : 'mouse', clientX: x, clientY: y }));
      const frame = () => new Promise((done) => requestAnimationFrame(done));
      const message = () => new Promise((done) => { const c = new MessageChannel(); c.port1.onmessage = done; c.port2.postMessage(0); });
      fire(on, 'pointerdown', x0, y0);
      const drawn = [], painted = [];
      let anew = false;
      const swapped = new MutationObserver(() => { anew = true; });
      swapped.observe(document.querySelector('.mermaid-view'), { childList: true });
      for (let k = 1; k <= moves; k++) {
        const a = (k / moves) * 2 * Math.PI, reach = Math.min(k, 40) / 40;
        await frame();
        const t0 = performance.now();
        fire(window, 'pointermove', x0 + Math.sin(a) * 110 * reach, y0 + (1 - Math.cos(a)) * 60 * reach);
        for (let i = 0; i < 20; i++) await null; // what the move set off, all of it promised
        box().getBoundingClientRect();
        const t1 = performance.now();
        await message();
        const t2 = performance.now();
        if (anew) { drawn.push(t1 - t0); painted.push(t2 - t0); }
        anew = false;
      }
      fire(window, 'pointerup', x0, y0);
      if (drawn.length < moves * 0.9) throw new Error(`only ${drawn.length} of ${moves} moves drew the chart anew`);
      return { drawn: drawn.slice(5), painted: painted.slice(5) }; // the first few warm the code up
    }, { id, moves: MOVES, finger: name === 'phone' });
    drawn.push(...took.drawn);
    painted.push(...took.painted);
    await ctx.close();
  }
  over ||= median(painted) > Number(process.env.DRAG_MAX_MS || Infinity);
  console.log(`${name.padEnd(5)} ${(whole ? 'whole screen' : 'in the note').padEnd(12)} ${BOXES} boxes, ${drawn.length} moves   drawn ${fmt(drawn)}   painted ${fmt(painted)}`);
}
await browser.close();
await server?.close();
if (over) { console.error(`a move of a dragged box takes over ${process.env.DRAG_MAX_MS} ms`); process.exit(1); }
