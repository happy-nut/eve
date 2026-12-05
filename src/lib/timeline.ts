import { daysBetween, type Span } from './database';
import { shiftDays } from './date';

export interface Line<T> {
  readonly row: T;
  readonly depth: number;
  readonly kids: number;
  readonly span: Span | null;
  /** the days its sub-tasks run over, all of them, folded or not */
  readonly under: Span | null;
}

const join = (a: Span | null, b: Span | null): Span | null =>
  !a ? b : !b ? a : { start: a.start < b.start ? a.start : b.start, end: a.end > b.end ? a.end : b.end };

/** rows as a work breakdown: each under its parent (a row of the same list), in the order given; a loop of parents is cut where it closes */
export function outline<T>(
  rows: readonly T[], idOf: (r: T) => string, parentOf: (r: T) => string | null, spanOf: (r: T) => Span | null, folded: ReadonlySet<string> = new Set(),
): Line<T>[] {
  const ids = new Set(rows.map(idOf));
  const kids = new Map<string, T[]>();
  const roots: T[] = [];
  for (const r of rows) {
    const p = parentOf(r);
    if (p && p !== idOf(r) && ids.has(p)) kids.set(p, [...(kids.get(p) ?? []), r]);
    else roots.push(r);
  }
  const seen = new Set<string>();
  const below = new Map<string, Span | null>();
  const spanUnder = (r: T, path: Set<string>): Span | null => {
    const id = idOf(r);
    if (below.has(id)) return below.get(id)!;
    let s: Span | null = null;
    for (const k of kids.get(id) ?? []) if (!path.has(idOf(k))) s = join(s, join(spanOf(k), spanUnder(k, new Set([...path, idOf(k)]))));
    below.set(id, s);
    return s;
  };
  const out: Line<T>[] = [];
  const walk = (r: T, depth: number) => {
    const id = idOf(r);
    if (seen.has(id)) return;
    seen.add(id);
    const mine = (kids.get(id) ?? []).filter((k) => !seen.has(idOf(k)));
    out.push({ row: r, depth, kids: mine.length, span: spanOf(r), under: mine.length ? spanUnder(r, new Set([id])) : null });
    if (!folded.has(id)) for (const k of mine) walk(k, depth + 1);
    else for (const k of mine) markSeen(k);
  };
  const markSeen = (r: T) => { if (seen.has(idOf(r))) return; seen.add(idOf(r)); for (const k of kids.get(idOf(r)) ?? []) markSeen(k); };
  for (const r of roots) walk(r, 0);
  for (const r of rows) if (!seen.has(idOf(r))) walk(r, 0);
  return out;
}

/** the days a timeline lays out: every span on it and today, with room before and after to drag into */
export function timelineDays(spans: readonly (Span | null)[], today: string, before = 7, after = 35): string[] {
  let first = today, last = today;
  for (const s of spans) if (s) { if (s.start < first) first = s.start; if (s.end > last) last = s.end; }
  const from = shiftDays(first, -before), n = Math.min(daysBetween(from, shiftDays(last, after)) + 1, 3 * 366);
  return Array.from({ length: n }, (_, i) => shiftDays(from, i));
}

/** the months a run of days crosses, each with the first day it starts at and how many of the days are in it */
export function monthsOver(days: readonly string[]): { month: string; at: number; days: number }[] {
  const out: { month: string; at: number; days: number }[] = [];
  days.forEach((d, i) => {
    const m = d.slice(0, 7);
    if (out.at(-1)?.month === m) out.at(-1)!.days++;
    else out.push({ month: m, at: i, days: 1 });
  });
  return out;
}
