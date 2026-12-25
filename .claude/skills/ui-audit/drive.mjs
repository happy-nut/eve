// Drives Eve in WebKit the way a person would, and screenshots each step.
//   node .claude/skills/ui-audit/drive.mjs <note.md> <steps.mjs> <out-dir> [--phone]
// <note.md> is the body of the one open note (markdown); or a folder of notes, each <id>.md (a body, or a whole saved note
// with its own --- front matter, for a parent: or an icon:), the first by name opened. <steps.mjs> default-exports `async (t) => {...}`;
// one that needs real touches also exports `engine = 'chromium'` (the phone app's WebView; WebKit's fingers can only tap).
// t.page (Playwright page), t.shot(label, locator?), t.click(selector), t.spot(key) (a diagram part by data-spot),
// t.type(text), t.key(name), t.mod ('Meta' on a Mac host, else 'Control'), t.wait(ms), t.markdown() (the note as it would be saved),
// t.ok(id, cond, what): a sub-feature's check, `cond` a value or a function waited on for up to 5 s; prints PASS/FAIL <id>, a FAIL stops the run.
// EVE_TODAY=YYYY-MM-DD runs it as if it were that day.
// Prints the saved markdown, page errors and console errors at the end, and screenshots where a step threw.
import { offset, shift } from './today.mjs';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync, statSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [noteFile, stepsFile, outDir] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const PHONE = process.argv.includes('--phone');
if (!noteFile || !stepsFile || !outDir) { console.error('usage: drive.mjs <note.md> <steps.mjs> <out-dir> [--phone]'); process.exit(2); }
const REPO = resolve(import.meta.dirname, '../../..');
const req = createRequire(`${REPO}/package.json`);
const playwright = req('playwright-core');
const { createServer } = await import(pathToFileURL(req.resolve('vite')).href);
const seed = (statSync(noteFile).isDirectory() ? readdirSync(noteFile).filter((f) => f.endsWith('.md')).sort().map((f) => [f.slice(0, -3), readFileSync(`${noteFile}/${f}`, 'utf8')]) : [['a', readFileSync(noteFile, 'utf8')]])
  .map(([id, text], order) => [id, text.startsWith('---\n') ? text : `---\nid: ${id}\nupdated: ${Date.now()}\ndeleted: false\norder: ${order}\n---\n${text}`]);
const { default: steps, engine = 'webkit' } = await import(pathToFileURL(resolve(stepsFile)).href);
mkdirSync(outDir, { recursive: true });

process.chdir(REPO);
const server = await createServer({ root: REPO, server: { port: 0 }, logLevel: 'error' }).then((s) => s.listen());
const browser = await playwright[engine].launch(engine === 'chromium' && process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
// the same words and days on every machine (CI runs in en-US and UTC): the app says 내일 / 지금 and dates by the locale and clock
const place = { locale: process.env.EVE_LOCALE ?? 'ko-KR', timezoneId: process.env.TZ };
const ctx = await browser.newContext(PHONE
  ? { ...place, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36' }
  : { ...place, viewport: { width: 1200, height: 900 } });
const page = await ctx.newPage();
if (offset) await page.addInitScript(`(${shift})(${offset})`);
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
// seeded once, so a reload in the steps keeps what was typed; the note opens on start (the phone's list too)
await page.addInitScript((notes) => {
  if (sessionStorage.getItem('seeded')) return;
  sessionStorage.setItem('seeded', '1');
  localStorage.clear();
  for (const [id, text] of notes) localStorage.setItem(`eve.notes.${id}`, text);
  localStorage.setItem('eve.lastNote', notes[0][0]);
}, seed);
await page.goto(server.resolvedUrls.local[0]);
const appShown = () => page.waitForSelector('.tiptap', { timeout: 60000 }); // several runs at once compile slowly
await appShown().catch(async () => { await page.reload(); await appShown(); });
await page.waitForTimeout(1000);

/** in the page: where an element is once it has been there for 60 ms (a popup slides in), or after 2 s if it moves without
 *  end; null when it is taken away before that */
const standing = (el) => new Promise((done) => {
  let was = null, since = 0, began = 0;
  const look = (now) => {
    const { x, y, width, height } = el.getBoundingClientRect();
    if (!el.isConnected || !(width || height)) return done(null);
    began ||= now;
    if (!was || x !== was.x || y !== was.y || width !== was.width || height !== was.height) { was = { x, y, width, height }; since = now; }
    if (now - since >= 60 || now - began >= 2000) return done(was);
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
});

let n = 0;
const t = {
  page,
  mod: process.platform === 'darwin' ? 'Meta' : 'Control', // WebKit takes the host's keys, a phone window too
  wait: (ms = 300) => page.waitForTimeout(ms),
  shot: async (label, locator) => {
    await page.waitForTimeout(300);
    const path = `${outDir}/${PHONE ? 'phone' : 'mac'}-${String(++n).padStart(2, '0')}-${label}.png`;
    await (locator ? page.locator(locator).first().screenshot({ path }) : page.screenshot({ path }));
    console.log('shot', path);
  },
  // by mouse at the element's centre: Playwright's own click misplaces SVG text and arcs. The element is waited for, and
  // looked for again when what it is drawn in was replaced meanwhile
  click: async (selector) => {
    const el = page.locator(selector).first(), until = Date.now() + 30_000;
    let box = null;
    while (!box) {
      if (Date.now() > until) throw new Error(`replaced again and again: ${selector}`);
      await el.waitFor();
      box = await el.evaluate(standing);
    }
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(300);
  },
  spot: async (key) => {
    const at = await page.evaluate((k) => {
      const all = [...document.querySelectorAll(`.tiptap [data-spot="${k}"]`)];
      const el = all.find((e) => e.textContent.trim()) ?? all[0];
      if (!el) return null;
      el.scrollIntoView({ block: 'center', inline: 'center' });
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }, key);
    if (!at) throw new Error(`no spot ${key}`);
    await page.mouse.click(at.x, at.y);
    await page.waitForTimeout(400);
  },
  type: (text) => page.keyboard.type(text),
  key: (name) => page.keyboard.press(name),
  markdown: () => page.evaluate(() => window.__editor?.storage.markdown?.getMarkdown() ?? '(no note open)'),
  ok: async (id, cond, what) => {
    let held = typeof cond === 'function' ? false : !!cond;
    for (const until = Date.now() + 5000; typeof cond === 'function'; await page.waitForTimeout(150)) {
      held = !!(await cond().catch(() => false));
      if (held || Date.now() > until) break;
    }
    console.log(`${held ? 'PASS' : 'FAIL'} ${id} ${what}`);
    if (!held) throw new Error(`${id}: ${what}`);
  },
};

let failed = false;
try { await steps(t); } catch (e) {
  failed = true;
  console.log('STOPPED', e.message.split('\n').slice(0, 4).join(' | '));
  await page.screenshot({ path: `${outDir}/${PHONE ? 'phone' : 'mac'}-99-stopped.png` });
}
console.log(`--- saved markdown ---\n${await t.markdown()}\n--- errors: ${errors.length} ---\n${errors.join('\n')}`);
await browser.close();
await server.close();
process.exit(failed ? 1 : 0);
