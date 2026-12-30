import { latinKeys } from './hangul.ts';

export interface EmojiEntry {
  emoji: string; shortcodes?: string[]; annotation: string; tags?: string[]; order?: number; version?: number;
  group?: number; skins?: { emoji: string; tone: number | number[]; version?: number }[];
  code?: string;
}

export const EMOJI_QUERY = /^([a-z][a-z0-9_+-]|[+-]1)[a-z0-9_+-]*$/i;

export function searchEmoji(data: readonly EmojiEntry[], query: string, limit = 5, newest = Infinity): EmojiEntry[] {
  const q = latinKeys(query.toLowerCase());
  if (!EMOJI_QUERY.test(q)) return [];
  const ranked: { e: EmojiEntry; tier: number; len: number }[] = [];
  for (const e of data) {
    if ((e.version ?? 0) > newest) continue;
    const codes = e.shortcodes ?? [], tags = e.tags ?? [], words = e.annotation.toLowerCase().split(/[\s:,-]+/);
    const name = e.annotation.toLowerCase();
    const tier =
      codes.includes(q) ? 0
      : name === q || tags.includes(q) ? 1
      : codes.some((c) => c.startsWith(q)) ? 2
      : words.some((w) => w.startsWith(q)) ? 3
      : tags.some((t) => t.startsWith(q)) ? 4
      : -1;
    if (tier < 0) continue;
    const len = Math.min(...codes.filter((c) => c.startsWith(q)).map((c) => c.length), 99);
    ranked.push({ e, tier, len });
  }
  ranked.sort((a, b) => a.tier - b.tier || a.len - b.len || (a.e.order ?? 0) - (b.e.order ?? 0));
  return ranked.slice(0, limit).map(({ e }) => ({ ...e, code: e.shortcodes?.find((c) => c.startsWith(q)) ?? e.shortcodes?.[0] ?? e.annotation }));
}

let loading: Promise<EmojiEntry[]> | null = null;
let loaded: EmojiEntry[] | null = null;
export function loadEmoji(): Promise<EmojiEntry[]> {
  loading ??= import('emoji-picker-element-data/en/emojibase/data.json?url')
    .then((m) => fetch(m.default))
    .then((r) => r.json() as Promise<EmojiEntry[]>)
    .then((d) => (loaded = d))
    .catch((e) => { loading = null; throw e; });
  return loading;
}
export const loadedEmoji = (): EmojiEntry[] | null => loaded;

/**
 * The newest emoji version this system draws, found by drawing one emoji of each version: a version counts
 * when its emoji comes out in colour (a missing one is a grey box) and as one glyph (an unknown joined one
 * falls apart into two). Asked once per launch, a dozen tiny draws: not stored, because the webview's user
 * agent keeps an old macOS version and an OS update would not show in it. Infinity where nothing can be
 * drawn to ask (no canvas: tests, a server).
 */
const PROBES: [number, string][] = [
  [17, '🫪'], [16, '🫩'], [15.1, '🙂‍↔️'], [15, '🫨'], [14, '🫠'], [13.1, '❤️‍🔥'], [13, '🥲'], [12.1, '🧑‍🦰'], [12, '🥱'], [11, '🥰'], [5, '🤩'], [4, '🤣'],
];
let newest: number | undefined;
export function newestEmoji(): number {
  if (newest !== undefined) return newest;
  const ctx = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d', { willReadFrequently: true }) : null;
  if (!ctx) return (newest = Infinity);
  ctx.canvas.width = ctx.canvas.height = 32;
  ctx.font = '24px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
  ctx.textBaseline = 'top';
  const one = ctx.measureText('😀').width;
  const draws = (e: string) => {
    if (ctx.measureText(e).width > one * 1.5) return false;
    ctx.clearRect(0, 0, 32, 32);
    ctx.fillText(e, 0, 0);
    const px = ctx.getImageData(0, 0, 32, 32).data;
    for (let i = 0; i < px.length; i += 4) if (px[i + 3] && (Math.abs(px[i] - px[i + 1]) > 20 || Math.abs(px[i + 1] - px[i + 2]) > 20)) return true;
    return false;
  };
  return (newest = PROBES.find(([, e]) => draws(e))?.[0] ?? 1);
}
