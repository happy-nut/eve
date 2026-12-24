#!/usr/bin/env node
// Is this checkout fit to drive? Reads only: the installed browsers, vite, the build it would serve. Exit 1 if not.
import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { resolve } from 'node:path';

const REPO = resolve(import.meta.dirname, '../../..');
const req = createRequire(`${REPO}/package.json`);
const bad = [];
const say = (ok, what) => { console.log(`${ok ? 'ok  ' : 'BAD '} ${what}`); if (!ok) bad.push(what); };
say(existsSync(`${REPO}/node_modules`), 'node_modules installed (else: npm ci)');
for (const [engine, name] of [['webkit', 'WebKit'], ['chromium', 'Chromium (real touches)']]) {
  let at = '';
  try { at = (engine === 'chromium' && process.env.CHROMIUM_PATH) || req('playwright-core')[engine].executablePath(); } catch {}
  say(!!at && existsSync(at), `${name} for Playwright at ${at || '?'} (else: npx playwright-core install ${engine})`);
}
try { req.resolve('vite'); say(true, 'vite resolvable'); } catch { say(false, 'vite resolvable'); }
say(existsSync(`${REPO}/.claude/skills/ui-audit/drive.mjs`), 'drive.mjs present');
const v = JSON.parse(readFileSync(`${REPO}/src-tauri/tauri.conf.json`, 'utf8')).version;
console.log(`info Eve ${v} at ${execSync('git rev-parse --short HEAD', { cwd: REPO }).toString().trim()}${execSync('git status --porcelain -- src', { cwd: REPO }).toString().trim() ? ' (src/ has uncommitted changes)' : ''}`);
process.exit(bad.length ? 1 : 0);
