// Every kind of thing a note can hold, saved, read back and copied: one sample of each, written as the app writes it.
// A node or mark added to the editor without a sample here fails the first test, so a new block can't ship without
// its file and clipboard round trip being checked (a callout's copy once lost its title to its icon this way).
import { test, expect, afterEach } from 'vitest';
import type { Editor } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { editorWith as make, md } from './testEditor';
import { SAMPLES, INSIDE, BLOCKS } from './schemaSamples';

// hundreds of editors: each one destroyed after its test (left alive, they made the file run for minutes)
const made: { destroy(): void }[] = [];
const editorWith = (s: string) => { const ed = make(s); made.push(ed); return ed; };
afterEach(() => { for (const ed of made.splice(0)) ed.destroy(); document.body.innerHTML = ''; });


const known = new Map<string, Set<string>>();
const kinds = (s: string) => {
  if (known.has(s)) return known.get(s)!;
  const seen = new Set<string>();
  known.set(s, seen);
  editorWith(s).state.doc.descendants((n) => { seen.add(n.type.name); n.marks.forEach((m) => seen.add('mark:' + m.type.name)); });
  return seen;
};

test('every node and mark the editor knows has a sample here', () => {
  const schema = editorWith('').schema;
  const all = [...Object.keys(schema.nodes).filter((n) => n !== 'doc' && n !== 'text'), ...Object.keys(schema.marks).map((m) => 'mark:' + m)];
  const covered = new Set(Object.values(SAMPLES).flatMap((s) => [...kinds(s)]));
  expect(all.filter((k) => !covered.has(k))).toEqual([]);
}, 30_000); // the file's first editor, which pays for loading the editor: past 5 s on a busy machine (the whole suite at once)

test.each(Object.entries(SAMPLES))('%s: saved as it was read, and again', (_k, note) => {
  const once = md(editorWith(note));
  expect(once).toBe(note);
  expect(md(editorWith(once))).toBe(once);
});

/** the note copied whole (⌘A ⌘C) and pasted into an empty one, through the clipboard's HTML as a webview passes it */
function copyPaste(note: string): string {
  const from = editorWith(note);
  from.commands.selectAll();
  const { dom, text } = from.view.serializeForClipboard(from.state.selection.content());
  const to = editorWith('');
  const data: Record<string, string> = { 'text/html': dom.innerHTML, 'text/plain': text };
  const e = new Event('paste', { bubbles: true, cancelable: true });
  Object.defineProperty(e, 'clipboardData', { value: { getData: (t: string) => data[t] ?? '', files: [], types: Object.keys(data) } });
  to.view.dom.dispatchEvent(e);
  return md(to);
}

test.each(Object.entries(SAMPLES))('%s: copied and pasted into another note, unchanged', (_k, note) => {
  expect(copyPaste(note)).toBe(note);
});

// Copied out to another app (a chat, a mail, a terminal, another markdown editor), a note is its markdown with only
// what the file alone needs taken out, so that it shows what the note shows:
//  - nothing the note does not show: no <> around an address, no <!-- eve:… --> (a table's widths), no non-breaking
//    space holding an empty line;
//  - lines of text one after the other a line apart, as in the note, in a callout, a quote, a toggle or a list as
//    anywhere (Slack and a chat drew markdown's blank line between them as an empty line after every Enter); a
//    heading, a list, code, a table keep the blank line around them;
//  - every word as the note shows it (`wordsAsShown`).
function plainText(ed: Editor): string {
  ed.commands.selectAll();
  return ed.view.serializeForClipboard(ed.state.selection.content()).text;
}
const forOtherApps = (saved: string) => saved
  .replace(/\n[> ]*\n[> ]*<!-- eve:[^>]*-->(?=\n|$)/g, '')
  .replace(/\n[> ]*[ \t]*%% eve:\w+ .*(?=\n|$)/g, '')
  .replace(/<((?:https?:\/\/|mailto:)[^\s<>]+)>/g, '$1')
  .replace(/^([> ]*)\u00a0$/gm, (_, prefix: string) => prefix.trimEnd());
const isBlank = (line: string) => /^[> \t]*$/.test(line);
const linesOf = (s: string) => s.replace(/\n+$/, '').split('\n');
/** two paragraphs one after the other, a blank line apart in the file (a callout's title and its first line are not) */
function linesJoined(doc: PMNode): number {
  let n = 0;
  const count = (box: PMNode) => {
    box.forEach((p, _o, i) => { if (i && p.type.name === 'paragraph' && box.child(i - 1).type.name === 'paragraph' && !(box.type.name === 'callout' && box.attrs.titled && i === 1)) n++; });
  };
  count(doc);
  doc.descendants(count);
  return n;
}
function copiedAsTheNoteShows(ed: Editor) {
  const text = plainText(ed), want = forOtherApps(md(ed));
  expect(linesOf(text).filter((l) => !isBlank(l))).toEqual(linesOf(want).filter((l) => !isBlank(l)));
  expect(linesOf(text).filter(isBlank).length, text).toBe(linesOf(want).filter(isBlank).length - linesJoined(ed.state.doc));
}

// Every word as the note shows it, whatever it holds: the note again with spaces opening each line and PROBE after each
// run of its text, saved and read back (what the file cannot hold is gone), then copied. Each run of text is in the
// copy as it is, in order: < > & and spaces, never the &lt; &gt; &amp; &#32; the file keeps them as (another app
// showed those as written). Only a backslash markdown puts before a character it would read as formatting (\* \[ \_)
// may stand among its letters, so that a markdown editor still reads the copy as the note; code is as it is.
const PROBE = ' 1 < 2 & 3 > 0 &lt; AT&T';
function probed(note: string): Editor {
  const ed = editorWith(note), tr = ed.state.tr, at: [number, string][] = [];
  ed.state.doc.descendants((n, pos) => {
    if (n.isTextblock && n.firstChild?.isText) at.push([pos + 1, '  ']);
    if (n.isText) at.push([pos + n.nodeSize, PROBE]);
  });
  for (const [pos, s] of at.sort((a, b) => b[0] - a[0])) tr.insertText(s, pos);
  ed.view.dispatch(tr);
  return editorWith(md(ed));
}
const PUNCTUATION = /[!-/:-@[-`{-~]/;
function wordsAsShown(ed: Editor) {
  const text = plainText(ed), lost: string[] = [];
  let from = 0;
  ed.state.doc.descendants((n, _p, parent) => {
    if (!n.isText) return;
    const code = !!parent?.type.spec.code || n.marks.some((m) => m.type.name === 'code');
    const letter = (c: string) => (c === '\n' ? '\\n[> \\t]*' : (!code && PUNCTUATION.test(c) ? '\\\\?' : '') + c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const run = new RegExp([...forOtherApps(n.text!)].map(letter).join(''), 'g');
    run.lastIndex = from;
    const found = run.exec(text);
    if (found) from = found.index + found[0].length;
    else lost.push(n.text!);
  });
  expect(lost, text).toEqual([]);
}

test.each(Object.entries(SAMPLES))('%s: copied as plain text, it shows what the note shows', (_k, note) => {
  copiedAsTheNoteShows(editorWith(note));
  wordsAsShown(probed(note));
});

for (const [where, wrap] of Object.entries(INSIDE)) {
  test.each(BLOCKS)(`%s inside ${where}: saved as it was read, and copied unchanged`, (k) => {
    const note = wrap(SAMPLES[k]).replace(/\n+$/, '');
    const once = md(editorWith(note));
    expect(md(editorWith(once))).toBe(once); // stable, whatever spelling it settles on
    expect(kinds(once)).toEqual(kinds(note)); // and nothing turned into something else
    expect(copyPaste(once)).toBe(once);
    copiedAsTheNoteShows(editorWith(once));
    wordsAsShown(probed(once));
  });
}

// any two blocks one after the other: neither runs into the other (a list swallowing the line after it, a table its
// next paragraph), and the pair saves the same twice
const PAIRS = [...BLOCKS, 'marks and inline nodes', 'html around markdown', 'comments', 'link card'];
test.each(PAIRS.flatMap((a) => PAIRS.map((b) => [a, b])))('%s then %s: both kept', (a, b) => {
  const note = `${SAMPLES[a].replace(/\n+$/, '')}\n\n${SAMPLES[b].replace(/\n+$/, '')}`;
  const first = editorWith(note), once = md(first), again = editorWith(once);
  expect(md(again)).toBe(once);
  expect(again.state.doc.childCount).toBe(first.state.doc.childCount);
  expect(kinds(once)).toEqual(kinds(note));
  copiedAsTheNoteShows(again);
});

// one block picked out of the middle of a note (a drag over it, from the line above's end to the line below's start)
// and pasted on an empty line: that block, nothing of its neighbours
test.each(BLOCKS)('%s, copied from between two lines, pasted alone', (k) => {
  const note = `above\n\n${SAMPLES[k].replace(/\n+$/, '')}\n\nbelow`;
  const from = editorWith(note);
  const doc = from.state.doc, first = doc.child(0), last = doc.child(doc.childCount - 1);
  from.commands.setTextSelection({ from: first.nodeSize - 1, to: doc.content.size - last.nodeSize + 1 });
  const { dom, text } = from.view.serializeForClipboard(from.state.selection.content());
  const to = editorWith('');
  const data: Record<string, string> = { 'text/html': dom.innerHTML, 'text/plain': text };
  const e = new Event('paste', { bubbles: true, cancelable: true });
  Object.defineProperty(e, 'clipboardData', { value: { getData: (t: string) => data[t] ?? '', files: [], types: Object.keys(data) } });
  to.view.dom.dispatchEvent(e);
  // an empty line left around it (the slice's open ends, the line kept after a block) is no part of it
  const got = md(to).split('\n\n').filter((b) => b.trim() && b.trim() !== '&nbsp;').join('\n\n');
  expect(kinds(got)).toEqual(kinds(SAMPLES[k]));
});

// Read back, the same document, not only the same file: what sync puts into an open note is the note read back, and
// any difference there (a blank line read back holding a non-breaking space, as one inside a callout was) is taken for
// an edit from the other device — the stretch put back grew, and the caret was moved with it.
const READS: [string, string][] = [
  ...Object.entries(SAMPLES),
  ...Object.entries(INSIDE).flatMap(([where, wrap]) => BLOCKS.map((k) => [`${k} inside ${where}`, wrap(SAMPLES[k])] as [string, string])),
];
// (a board's column and card ids are the editor's, made new each time it is read; takeBody matches boards by their text)
const noIds = (json: unknown): unknown => JSON.parse(JSON.stringify(json, (k, v) => (k === 'id' ? undefined : v)));
test.each(READS)('%s: read back, the same document as the one open', (_k, note) => {
  const open = editorWith(note);
  expect(noIds(editorWith(md(open)).state.doc.toJSON())).toEqual(noIds(open.state.doc.toJSON()));
});
