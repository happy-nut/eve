import { test, expect, vi } from 'vitest';
import { allowFocusLoss } from './focusWatch';

Element.prototype.animate ??= function () { return { finished: Promise.resolve(), cancel() {}, finish() {}, onfinish: null } as unknown as Animation; };

test('Shortcuts: found by a word of its name, or by pressing its keys', async () => {
  const { mount, unmount, flushSync } = await import('svelte');
  const { default: Settings } = await import('../Settings.svelte');
  const isMac = /Mac/.test(navigator.platform);
  const { ui } = await import('./ui.svelte');
  allowFocusLoss();
  let closed = 0;
  const off = ui.openedSettings(() => {});
  const app = mount(Settings, { target: document.body, props: { onClose: () => closed++, hotkeyError: null } });
  flushSync();
  [...document.querySelectorAll<HTMLButtonElement>('button[role="tab"]')].find((b) => b.textContent === 'Shortcuts')!.click();
  flushSync();
  const field = document.querySelector<HTMLInputElement>('input[aria-label="Search shortcuts"]')!;
  const shown = () => [...document.querySelectorAll('.panel .row .label')].map((l) => l.textContent?.trim());
  const heads = () => [...document.querySelectorAll('.panel h3')].map((h) => h.textContent?.trim());
  const all = shown().length;

  field.focus();
  field.value = 'search no';
  field.dispatchEvent(new Event('input', { bubbles: true }));
  flushSync();
  expect(shown()).toEqual(['Search notes', 'Link (with no words chosen: search notes)']);
  expect(heads()).toHaveLength(2);

  document.querySelector<HTMLButtonElement>('button[aria-label="Find by keys"]')!.click();
  flushSync();
  expect(document.activeElement).toBe(field);
  const press = (key: string, code: string, mod = true) => {
    field.dispatchEvent(new KeyboardEvent('keydown', { key, code, metaKey: mod && isMac, ctrlKey: mod && !isMac, bubbles: true, cancelable: true }));
    flushSync();
  };
  press('p', 'KeyP');
  expect(shown()).toEqual(['Search notes']);
  expect(field.value).toBe(isMac ? '⌘P' : 'Ctrl+P');
  press('b', 'KeyB');
  expect(shown()).toEqual(['Bold']);
  press('j', 'KeyJ');
  expect(shown()).toEqual([]);
  expect(document.querySelector('.panel .none')?.textContent).toMatch(/No shortcut uses/);

  press('Escape', 'Escape', false);
  expect(closed).toBe(0);
  expect(document.querySelector('button[aria-label="Find by keys"]')!.getAttribute('aria-pressed')).toBe('false');
  expect(field.value).toBe('');
  expect(shown()).toHaveLength(all);
  press('Escape', 'Escape', false);
  expect(closed).toBe(1);
  off();
  unmount(app);
  document.body.innerHTML = '';
}, 30_000);
