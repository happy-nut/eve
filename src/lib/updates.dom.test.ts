import { test, expect, vi } from 'vitest';

// the Mac app, with GitHub's answer counted rather than fetched
vi.mock('./platform', async (original) => ({ ...(await original<typeof import('./platform')>()), isTauri: true, isMobile: false }));
const asked = vi.fn(async () => ({ version: '9.9.9', url: 'u', sha256: 's' }));
vi.mock('./update', () => ({ findUpdate: asked }));
vi.mock('@tauri-apps/api/app', () => ({ getVersion: async () => '0.7.0' }));
vi.mock('./sync.svelte', () => ({ sync: { settings: { host: '', token: '' } } }));

const { updates, FRESH } = await import('./updates.svelte');

test('not "up to date" before it has asked; asked again once the answer is ten minutes old', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  expect(updates.checked).toBe(0); // Settings says "Not checked yet", not "✓ Up to date"
  await updates.check(true);
  expect(asked).toHaveBeenCalledTimes(1);
  expect(updates.available?.version).toBe('9.9.9');
  await updates.check(false, FRESH); // summoned a minute later: the answer is fresh enough
  expect(asked).toHaveBeenCalledTimes(1);
  vi.setSystemTime(Date.now() + FRESH + 1000); // summoned after a while: asked again
  await updates.check(false, FRESH);
  expect(asked).toHaveBeenCalledTimes(2);
  vi.useRealTimers();
});

test('an update that fails says so in a dialog, with the Homebrew command to copy', async () => {
  vi.doMock('@tauri-apps/api/core', () => ({ invoke: async () => { throw 'macOS did not let Eve replace itself (Operation not permitted).'; } }));
  const { ui } = await import('./ui.svelte');
  const { BY_HAND } = await import('./updates.svelte');
  await updates.install();
  expect(updates.state).toBe('error');
  expect(ui.pending?.message).toContain('Operation not permitted');
  expect(ui.pending?.command).toBe(BY_HAND);
  ui.done(null);
});

test('a check that cannot reach GitHub (a company network) still updates: Homebrew installs the latest Eve', async () => {
  updates.available = null;
  asked.mockRejectedValueOnce(new TypeError('Load failed'));
  await updates.check(true);
  expect([updates.failed, updates.available]).toEqual([true, null]);
  let finish = () => {};
  const invoke = vi.fn((_: string) => new Promise<void>((r) => { finish = r; }));
  vi.doMock('@tauri-apps/api/core', () => ({ invoke }));
  updates.state = '';
  const done = updates.withBrew();
  expect(updates.doing).toBe('Installing with Homebrew…');
  expect(updates.busy).toBe(true);
  await vi.waitFor(() => expect(invoke).toHaveBeenCalledWith('update_with_brew', {}));
  finish();
  await done;
  expect(updates.state).toBe('brew');
});

test("the phone's download reports the same { state, progress } the Mac sends", async () => {
  vi.resetModules();
  vi.doMock('./platform', async (original) => ({ ...(await original<typeof import('./platform')>()), isTauri: true, isMobile: true }));
  const { updates: phone } = await import('./updates.svelte');
  phone.start();
  window.dispatchEvent(new CustomEvent('eve-update', { detail: { state: 'downloading', progress: 40 } }));
  expect([phone.state, phone.progress]).toEqual(['downloading', 40]);
  window.dispatchEvent(new CustomEvent('eve-update', { detail: { state: 'installing', progress: null } }));
  expect([phone.state, phone.progress]).toEqual(['installing', -1]);
});
