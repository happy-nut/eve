import type { Pt } from './diagram';
import type { Way } from './lanes';

export interface Rect { x: number; y: number; w: number; h: number }
/** a line to be found: the boxes it joins, and its label's size (0 by 0 without one) */
export interface Joint { from: string; to: string; label: { w: number; h: number } }

export const AIR = 14; // how far a line stands off a box it goes round
const LEVEL = 12; // two boxes less than this out of line are joined by a straight line, not one with a tiny jog
const INSET = 10; // … which leaves neither of them nearer than this to its corner
const TURN = 60; // a turn is as long as this much more line
const LOOP = 20; // how far a line back into its own box stands out from it

const RIGHT = 0, LEFT = 1, DOWN = 2, UP = 3; // (each beside the one across from it: side ^ 1)
type Side = 0 | 1 | 2 | 3;
const SIDES: Side[] = [RIGHT, LEFT, DOWN, UP];
const facing = (s: Side) => (s ^ 1) as Side;
type Seg = [x0: number, y0: number, x1: number, y1: number];
type Leg = Way & { out: Side; into: Side };

export const meet = (a: Rect, b: Rect, apart = 0) => a.x < b.x + b.w + apart && b.x < a.x + a.w + apart && a.y < b.y + b.h + apart && b.y < a.y + a.h + apart;
const segs = (pts: Pt[]) => pts.slice(1).map((q, k): Seg => [...pts[k], ...q]);
const through = ([x0, y0, x1, y1]: Seg, r: Rect) =>
  Math.min(x0, x1) < r.x + r.w - 1 && Math.max(x0, x1) > r.x + 1 && Math.min(y0, y1) < r.y + r.h - 1 && Math.max(y0, y1) > r.y + 1;
/** one drawn along the other for more than a corner's worth */
const along = (a: Seg, b: Seg) => {
  const flat = a[1] === a[3];
  if (flat !== (b[1] === b[3]) || Math.abs(flat ? a[1] - b[1] : a[0] - b[0]) >= 2) return false;
  const [p, q] = flat ? [0, 2] : [1, 3];
  return Math.min(Math.max(a[p], a[q]), Math.max(b[p], b[q])) - Math.max(Math.min(a[p], a[q]), Math.min(b[p], b[q])) > 2;
};

const ports = (r: Rect): Pt[] => [[r.x + r.w, r.y + r.h / 2], [r.x, r.y + r.h / 2], [r.x + r.w / 2, r.y + r.h], [r.x + r.w / 2, r.y]];
const OUT: Pt[] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

const leg = (pts: Pt[], out: Side, into: Side): Leg => {
  const long = segs(pts).reduce((p, q) => (Math.hypot(q[2] - q[0], q[3] - q[1]) > Math.hypot(p[2] - p[0], p[3] - p[1]) + 0.01 ? q : p));
  return { pts, at: [(long[0] + long[2]) / 2, (long[1] + long[3]) / 2], out, into };
};

/** the plain ways between the sides of two boxes that face each other: straight or with two turns, along the chart
 *  first (`across`), then with one */
function plain(a: Rect, b: Rect, across: boolean): Leg[] {
  const [ar, al, ad, au] = ports(a), [br, bl, bd, bu] = ports(b);
  const [ax, ay, bx, by] = [ad[0], ar[1], bd[0], br[1]];
  const right = bx > ax, down = by > ay;
  const [s, t] = right ? [ar, bl] : [al, br], [p, q] = down ? [ad, bu] : [au, bd];
  const h0: Side = right ? RIGHT : LEFT, v0: Side = down ? DOWN : UP, h1 = facing(h0), v1 = facing(v0);
  const gapX = (t[0] - s[0]) * (right ? 1 : -1), gapY = (q[1] - p[1]) * (down ? 1 : -1);
  const level = (u: number, v: number, lo: number, hi: number) => (Math.abs(u - v) < LEVEL && lo <= hi ? Math.min(hi, Math.max(lo, (u + v) / 2)) : null);
  const flat: Leg[] = [], upright: Leg[] = [], bent: Leg[] = [];
  if (gapX >= AIR * 2) {
    const y = level(ay, by, Math.max(a.y, b.y) + INSET, Math.min(a.y + a.h, b.y + b.h) - INSET), mid = (s[0] + t[0]) / 2;
    flat.push(leg(y === null ? [s, [mid, ay], [mid, by], t] : [[s[0], y], [t[0], y]], h0, h1));
  }
  if (gapY >= AIR * 2) {
    const x = level(ax, bx, Math.max(a.x, b.x) + INSET, Math.min(a.x + a.w, b.x + b.w) - INSET), mid = (p[1] + q[1]) / 2;
    upright.push(leg(x === null ? [p, [ax, mid], [bx, mid], q] : [[x, p[1]], [x, q[1]]], v0, v1));
  }
  if ((bx - s[0]) * (right ? 1 : -1) >= AIR && (q[1] - ay) * (down ? 1 : -1) >= AIR) bent.push(leg([s, [bx, ay], q], h0, v1));
  if ((by - p[1]) * (down ? 1 : -1) >= AIR && (t[0] - ax) * (right ? 1 : -1) >= AIR) bent.push(leg([p, [ax, by], t], v0, h1));
  return [...(across ? [...flat, ...upright] : [...upright, ...flat]), ...bent];
}

const below = (xs: number[], v: number) => { let lo = 0, hi = xs.length; while (lo < hi) { const m = (lo + hi) >> 1; if (xs[m] < v) lo = m + 1; else hi = m; } return lo; };
const sorted = (xs: number[]) => Float64Array.from(new Set(xs)).sort() as unknown as number[];

/** the lines a way may run along: just off each box's edges and through its middles. `right` and `down`: the way on
 *  from a crossing is shut, by a box of `solid`. `cost` and `from` are a search's own, left as it found them */
interface Grid { X: number[]; Y: number[]; right: Uint8Array; down: Uint8Array; cost: Float64Array; from: Int32Array }
function gridOf(all: Rect[], solid: Rect[]): Grid {
  const X = sorted(all.flatMap((r) => [r.x - AIR, r.x + r.w / 2, r.x + r.w + AIR])), Y = sorted(all.flatMap((r) => [r.y - AIR, r.y + r.h / 2, r.y + r.h + AIR]));
  const W = X.length, right = new Uint8Array(W * Y.length), down = new Uint8Array(W * Y.length);
  for (const r of solid) {
    const [i0, i1, j0, j1] = [below(X, r.x + 1), below(X, r.x + r.w - 1), below(Y, r.y + 1), below(Y, r.y + r.h - 1)];
    for (let j = j0; j < j1; j++) if (Y[j] > r.y + 1) for (let i = Math.max(0, i0 - 1); i < i1; i++) right[j * W + i] = 1;
    for (let i = i0; i < i1; i++) if (X[i] > r.x + 1) for (let j = Math.max(0, j0 - 1); j < j1; j++) down[j * W + i] = 1;
  }
  return { X, Y, right, down, cost: new Float64Array(W * Y.length * 4).fill(Infinity), from: new Int32Array(W * Y.length * 4) };
}
function without(drawn: Seg[], g: Grid): Grid {
  const { X, Y } = g, W = X.length, [right, down] = [g.right.slice(), g.down.slice()];
  for (const d of drawn) for (let j = 0; j < Y.length; j++) for (let i = 0; i < W; i++) {
    if (i + 1 < W && along(d, [X[i], Y[j], X[i + 1], Y[j]])) right[j * W + i] = 1;
    if (j + 1 < Y.length && along(d, [X[i], Y[j], X[i], Y[j + 1]])) down[j * W + i] = 1;
  }
  return { ...g, right, down };
}

/** the fewest turns left to a place `dx`, `dy` away, going `side` now and `end` there */
function turnsTo(dx: number, dy: number, side: Side, end: Side): number {
  if (side === end) return ahead(dx, dy, side) && !(side === RIGHT || side === LEFT ? dy : dx) ? 0 : 2;
  return side === facing(end) ? 2 : ahead(dx, dy, side) && ahead(dx, dy, end) ? 1 : 3;
}
const ahead = (dx: number, dy: number, s: Side) => (s === RIGHT ? dx >= 0 : s === LEFT ? dx <= 0 : s === DOWN ? dy >= 0 : dy <= 0);

/** the shortest way from `a` to `b` through the grid, a turn counted as `TURN` more, out of and into a side not in
 *  `usedA` / `usedB` */
function search({ X, Y, right, down, cost, from }: Grid, a: Rect, b: Rect, usedA: Set<Side>, usedB: Set<Side>): Leg | null {
  const W = X.length, H = Y.length;
  const seen: number[] = [], done = new Set<number>();
  const keys: number[] = [], heap: number[] = [];
  const push = (k: number, s: number) => {
    let i = heap.length;
    for (; i; ) { const p = (i - 1) >> 1; if (keys[p] <= k) break; keys[i] = keys[p]; heap[i] = heap[p]; i = p; }
    keys[i] = k; heap[i] = s;
  };
  const pop = () => {
    const top = heap[0], k = keys.pop()!, s = heap.pop()!, n = heap.length;
    if (n) {
      let i = 0;
      for (;;) { let c = i * 2 + 1; if (c >= n) break; if (c + 1 < n && keys[c + 1] < keys[c]) c++; if (keys[c] >= k) break; keys[i] = keys[c]; heap[i] = heap[c]; i = c; }
      keys[i] = k; heap[i] = s;
    }
    return top;
  };
  const cell = ([x, y]: Pt, side: Side) => below(Y, y + OUT[side][1] * AIR) * W + below(X, x + OUT[side][0] * AIR);
  const goals = new Map<number, Side>(), starts = new Map<number, Side>();
  for (const side of SIDES) if (!usedB.has(side)) goals.set(cell(ports(b)[side], side), side);
  const ends = [...goals].map(([c, side]) => ({ x: X[c % W], y: Y[(c / W) | 0], going: facing(side) }));
  const left = (i: number, j: number, side: Side) => {
    let least = Infinity;
    for (let k = 0; k < ends.length; k++) {
      const dx = ends[k].x - X[i], dy = ends[k].y - Y[j], far = Math.abs(dx) + Math.abs(dy);
      if (far < least) least = Math.min(least, far + TURN * turnsTo(dx, dy, side, ends[k].going));
    }
    return least;
  };
  const reach = (c: number, side: Side, i: number, j: number, v: number, by: number) => {
    const m = c * 4 + side;
    if (cost[m] === Infinity) seen.push(m);
    if (v < cost[m] - 1e-9) { cost[m] = v; from[m] = by; push(v + left(i, j, side), m); }
  };
  for (const side of SIDES) {
    if (usedA.has(side)) continue;
    const c = cell(ports(a)[side], side);
    starts.set(c * 4 + side, side);
    reach(c, side, c % W, (c / W) | 0, 0, -1);
  }
  const STEP = [1, -1, W, -W];
  let found: Leg | null = null;
  while (heap.length) {
    const n = pop(), side = (n & 3) as Side, c = n >> 2, i = c % W, j = (c / W) | 0;
    if (done.has(n)) continue;
    done.add(n);
    const into = goals.get(c);
    if (into !== undefined && side === facing(into)) {
      const pts: Pt[] = [ports(b)[into]];
      let first = n;
      for (let m = n; m >= 0; m = from[m]) { if (m >> 2 !== first >> 2 || m === n) pts.push([X[(m >> 2) % W], Y[((m >> 2) / W) | 0]]); first = m; }
      const out = starts.get(first)!;
      pts.push(ports(a)[out]);
      pts.reverse();
      found = leg(pts.filter((q, k) => !k || k === pts.length - 1 || !((pts[k - 1][0] === q[0] && q[0] === pts[k + 1][0]) || (pts[k - 1][1] === q[1] && q[1] === pts[k + 1][1]))), out, into);
      break;
    }
    if (into !== undefined && side !== into) reach(c, facing(into), i, j, cost[n] + TURN, n);
    for (const to of SIDES) {
      if (facing(to) === side) continue;
      const ni = i + OUT[to][0], nj = j + OUT[to][1];
      if (ni < 0 || nj < 0 || ni >= W || nj >= H) continue;
      if (to === RIGHT ? right[c] : to === LEFT ? right[c - 1] : to === DOWN ? down[c] : down[c - W]) continue;
      reach(c + STEP[to], to, ni, nj, cost[n] + Math.abs(X[ni] - X[i]) + Math.abs(Y[nj] - Y[j]) + (to === side ? 0 : TURN), n);
    }
  }
  for (const m of seen) cost[m] = Infinity;
  return found;
}

/** a line back into its own box: out of a side no other line uses (`met`), or no other such line (`looped`), and in
 *  again beside it, its label on the loop where there is room for that */
function loop(a: Rect, label: { w: number; h: number }, met: Set<Side>, looped: Set<Side>, others: Rect[]): Way {
  const [x1, y1] = [a.x + a.w, a.y + a.h], [l, r, t, b] = [a.x + a.w / 4, x1 - a.w / 4, a.y + a.h / 4, y1 - a.h / 4];
  const round = (side: Side, out: number): Leg => {
    const x = side === RIGHT ? x1 : a.x, y = side === DOWN ? y1 : a.y, dx = OUT[side][0] * out, dy = OUT[side][1] * out;
    return side === UP || side === DOWN
      ? { pts: [[r, y], [r, y + dy], [l, y + dy], [l, y]], at: [(l + r) / 2, y + dy], out: side, into: side }
      : { pts: [[x, t], [x + dx, t], [x + dx, b], [x, b]], at: [x + dx, (t + b) / 2], out: side, into: side };
  };
  const sides = ([UP, DOWN, RIGHT, LEFT] as Side[]).filter((s) => !looped.has(s)).sort((p, q) => +met.has(p) - +met.has(q));
  const roomy = sides.map((s) => round(s, Math.max(LOOP, (s === UP || s === DOWN ? label.h : label.w) / 2 + 7)));
  const way = [...roomy, ...sides.map((s) => round(s, LOOP))].find((w) => !cut(w, others)) ?? roomy[0] ?? round(UP, LOOP * 2);
  looped.add(way.out);
  return way;
}

const cut = (w: Way, boxes: Rect[]) => segs(w.pts).some((s) => boxes.some((r) => through(s, r)));

/** The lines of a chart drawn by hand, where the boxes stand anywhere: each by the first of the plain ways that goes
 *  through no other box, or else the shortest way round them. A box standing over either end is in no line's way: a
 *  step put on a big box must get out of it. A second line between the same two boxes leaves and enters by other sides
 *  than the first, and never runs along it: there and back read as two lines. */
export function ways(boxes: Map<string, Rect>, joints: Joint[], across: boolean): Way[] {
  const between = new Map<string, { sides: Map<string, Set<Side>>; drawn: Seg[] }>(), met = new Map([...boxes.keys()].map((id) => [id, new Set<Side>()]));
  let whole: Grid | null = null;
  const othersOf = ({ from, to }: Joint) => [...boxes].filter(([id, r]) => id !== from && id !== to && !meet(r, boxes.get(from)!) && !meet(r, boxes.get(to)!)).map(([, r]) => r);
  const join = (joint: Joint): Way => {
    const { from, to } = joint, a = boxes.get(from)!, b = boxes.get(to)!;
    const others = othersOf(joint), pair = [from, to].sort().join(' ');
    const { sides, drawn } = between.get(pair) ?? between.set(pair, { sides: new Map([[from, new Set()], [to, new Set()]]), drawn: [] }).get(pair)!;
    const [usedA, usedB] = [sides.get(from)!, sides.get(to)!];
    const direct = plain(a, b, across);
    const free = direct.filter((w) => !usedA.has(w.out) && !usedB.has(w.into) && !segs(w.pts).some((s) => drawn.some((d) => along(s, d))));
    const grid = () => {
      const solid = meet(a, b) ? others : [a, b, ...others], all = solid.length === boxes.size;
      const g = all ? (whole ??= gridOf(solid, solid)) : gridOf([a, b, ...others], solid);
      return drawn.length ? without(drawn, g) : g;
    };
    const round = (sidesA: Set<Side>, sidesB: Set<Side>) => search(grid(), a, b, sidesA, sidesB);
    const way = free.find((w) => !cut(w, others)) ?? round(usedA, usedB) ?? (usedA.size ? round(new Set(), new Set()) : null)
      ?? free[0] ?? direct[0] ?? leg([ports(a)[0], [ports(a)[0][0], ports(b)[0][1]], ports(b)[0]], RIGHT, RIGHT);
    usedA.add(way.out); usedB.add(way.into); drawn.push(...segs(way.pts));
    met.get(from)!.add(way.out); met.get(to)!.add(way.into);
    return way;
  };
  const found = joints.map((j) => (j.from === j.to ? null : join(j))), loops = new Map<string, Set<Side>>();
  return joints.map((j, i) => found[i] ?? loop(boxes.get(j.from)!, j.label, met.get(j.from)!, loops.get(j.from) ?? loops.set(j.from, new Set()).get(j.from)!, othersOf(j)));
}
