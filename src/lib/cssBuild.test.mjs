// app.css as the built app gets it keeps light-dark(): lowered to var(--lightningcss-light, …) var(--lightningcss-dark, …),
// a token on :root (--fg) took the page's theme there for good, and a code block set dark on a light page drew its
// brackets and plain words in the light page's dark grey on its dark ground. The dev server never lowers it.
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'eve-css-'));
try {
  const entry = join(dir, 'entry.js');
  writeFileSync(entry, `import ${JSON.stringify(join(ROOT, 'src/app.css'))};`);
  const out = await build({ configFile: join(ROOT, 'vite.config.ts'), root: ROOT, logLevel: 'silent', build: { write: false, rollupOptions: { input: entry } } });
  const css = [out].flat().flatMap((o) => o.output).filter((f) => f.fileName.endsWith('.css')).map((f) => f.source).join('');
  assert.match(css, /--fg:\s*light-dark\(/, 'the built --fg is light-dark() as written');
  assert.doesNotMatch(css, /--lightningcss-(light|dark)/, 'light-dark() lowered in the built CSS (vite.config.ts build.cssTarget)');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
