import type { Node as PMNode, Slice } from '@tiptap/pm/model';
import type { EditorView } from '@tiptap/pm/view';
import { clipboardText } from './platform';

/** the address a copy is of: one link, the whole of it or some of its words, and nothing beside it */
function addressOf(slice: Slice): string | null {
  const hrefs = new Set<string | null>();
  let lines = 0;
  slice.content.descendants((node: PMNode) => {
    if (node.isTextblock && node.childCount) lines++;
    if (node.type.name === 'tableRow' && node.childCount > 1) hrefs.add(null);
    if (node.isLeaf && !node.isTextblock) hrefs.add((node.isText && node.marks.find((m) => m.type.name === 'link')?.attrs.href) || null);
  });
  const [href] = hrefs;
  return lines === 1 && hrefs.size === 1 && href ? href.replace(/^mailto:/, '').replace(/\s/g, encodeURIComponent) : null;
}

let last: { address: string; slice: Slice } | null = null;

/** what another app is given for a link copied: its address. Eve pastes the link itself, from the copy's HTML */
export function copiedLink(slice: Slice): string | null {
  const address = addressOf(slice);
  last = address ? { address, slice } : null;
  return address;
}

/** Eve's own link with words of its own, though its text on the clipboard is a bare address */
export function isNamedLink(slice: Slice, text: string, html: string): boolean {
  const words = slice.content.textBetween(0, slice.content.size).trim();
  return html.includes('data-pm-slice') && !!words && words !== text;
}

/** the menu's Paste: only the clipboard's text can be read there, so a link copied in Eve is known by its address */
export async function pasteClipboard(view: EditorView) {
  const text = await clipboardText();
  if (!text) return;
  if (last?.address === text.trim() && !view.state.selection.$from.parent.type.spec.code) view.pasteHTML(view.serializeForClipboard(last.slice).dom.innerHTML);
  else view.pasteText(text);
}
