// A link copied is its address in another app, and the link it was, words and all, wherever it is pasted in Eve.
import { test, expect, vi, afterEach, describe } from 'vitest';
import { editorWith, md, paste, posOf } from './testEditor';
import { noteMenu } from './noteMenu';
import { ui } from './ui.svelte';

vi.stubGlobal('ClipboardEvent', class extends Event { clipboardData = null; }); // jsdom has none, ProseMirror makes one to paste

const URL = 'https://example.com/a?b=1&c=2';
const LINK = `[the docs](${URL})`;
afterEach(() => ui.closeMenu());

function copy(note: string, from?: string, to = from) {
  const ed = editorWith(note);
  if (from) ed.commands.setTextSelection({ from: posOf(ed, from), to: posOf(ed, to!, true) });
  else ed.commands.selectAll();
  const { dom, text } = ed.view.serializeForClipboard(ed.state.selection.content());
  return { html: dom.innerHTML, text: text.trim() };
}

describe('for another app', () => {
  test.each([
    ['the whole link', `see ${LINK} now`, 'the docs'],
    ['a few of its words', `see ${LINK} now`, 'docs'],
    ['the only thing in the note', LINK, undefined],
    ['a list item of its own', `- ${LINK}`, undefined],
    ['bold words among it', `[the **big** docs](${URL})`, undefined],
    ['a cell of a table', `| a | b |\n| --- | --- |\n| ${LINK} | x |`, 'the docs'],
  ])('%s: its address alone', (_n, note, words) => expect(copy(note, words).text).toBe(URL));

  test('an address with a space in it is the address', () => {
    expect(copy('[x](<https://example.com/a b>)').text).toMatch(/^https:\/\/example\.com\/a(%20| )b$/);
  });
  test('a mail link is the address to write to', () => expect(copy('[me](mailto:me@example.com)').text).toBe('me@example.com'));
  test('among other words, or beside another link, it is markdown as before', () => {
    expect(copy(`see ${LINK} now`).text).toBe(`see ${LINK} now`);
    expect(copy(`${LINK} [x](https://e.com)`).text).toBe(`${LINK} [x](https://e.com)`);
    expect(copy(`| a | b |\n| --- | --- |\n| ${LINK} | x |`).text).toContain(`| ${LINK} | x |`);
    expect(copy(`${LINK}\n\n${LINK}`).text).toBe(`${LINK}\n${LINK}`);
  });
});

describe('pasted in Eve', () => {
  const { html, text } = copy(`see ${LINK} now`, 'the docs');
  test.each([
    ['in a line', 'go ', LINK],
    ['on an empty line', '', LINK],
    ['in an empty bullet', '- a\n- ', LINK],
    ['in a cell', '| a |\n| --- |\n| z |', LINK],
  ])('%s: the link and its words', (_n, note, want) => {
    const ed = editorWith(note);
    ed.commands.focus('end');
    paste(ed, text, html);
    expect(md(ed)).toContain(want);
  });
  test('over chosen words, it takes their place', () => {
    const ed = editorWith('see this here');
    ed.commands.setTextSelection({ from: posOf(ed, 'this'), to: posOf(ed, 'this', true) });
    paste(ed, text, html);
    expect(md(ed)).toBe(`see ${LINK} here`);
  });
  test("a video's link stays the link it was, no player", () => {
    const video = copy('see [the talk](https://youtu.be/aqz-KE-bpKQ) now', 'the talk'), ed = editorWith('');
    paste(ed, video.text, video.html);
    expect(md(ed).trim()).toBe('[the talk](https://youtu.be/aqz-KE-bpKQ)');
  });
  test('a bare address, copied here or in a browser, still links the words chosen', () => {
    const bare = copy('see <https://example.com/x> now', 'https://example.com/x');
    for (const h of [bare.html, '']) {
      const ed = editorWith('see this here');
      ed.commands.setTextSelection({ from: posOf(ed, 'this'), to: posOf(ed, 'this', true) });
      paste(ed, bare.text, h);
      expect(md(ed)).toBe('see [this](https://example.com/x) here');
    }
  });
});

describe("the menu's Paste, which has only the clipboard's text", () => {
  async function menuPaste(note: string, clipboard: string) {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { readText: async () => clipboard } });
    const ed = editorWith(note);
    ed.commands.focus('end');
    noteMenu(ed, null);
    ui.menu!.items.find((i) => i.label === 'Paste')!.run!();
    await vi.waitFor(() => expect(md(ed)).not.toBe(note));
    return md(ed).trim();
  }
  test('the link copied last comes back with its words', async () => {
    const { text } = copy(`see ${LINK} now`, 'the docs');
    expect(await menuPaste('go', text)).toBe(`go${LINK}`);
  });
  test('another address copied since is that address', async () => {
    copy(`see ${LINK} now`, 'the docs');
    expect(await menuPaste('go', 'https://e.com/z')).toBe('go<https://e.com/z>');
  });
  test('the address copied since on its own is only the address', async () => {
    copy(`see ${LINK} now`, 'the docs');
    const bare = copy('see <https://example.com/a?b=1&c=2> now', URL);
    expect(await menuPaste('go', bare.text)).toBe(`go<${URL}>`);
  });
});
