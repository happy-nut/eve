import type { FlowEdge, Flowchart, FlowNode, Pinned, Pt, Shape, Stroke } from './diagram';

export const FONT = "-apple-system, BlinkMacSystemFont, 'SF Pro Text', Inter, system-ui, sans-serif";
let ctx: CanvasRenderingContext2D | null | undefined;
export function textW(s: string, size: number, weight = 400): number {
  if (ctx === undefined) {
    try { ctx = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null; } catch { ctx = null; }
  }
  if (ctx) { ctx.font = `${weight} ${size}px ${FONT}`; return ctx.measureText(s).width; }
  let w = 0;
  for (const ch of s) w += /[ᄀ-ᇿ⺀-鿿가-힯＀-￯]/.test(ch) ? size : size * 0.56;
  return w;
}
export function wrap(s: string, max: number, size: number, weight = 400): string[] {
  const words = s.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [''];
  const out: string[] = [];
  let line = '';
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (line && textW(next, size, weight) > max) { out.push(line); line = w; } else line = next;
  }
  out.push(line);
  return out;
}
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export const mermaidBoxId = (svgId: string, box: string) => `${svgId}-flowchart-${box}-0`;
export const mermaidBoxOf = (g: Element) => /-flowchart-(.+)-\d+$/.exec(g.id)?.[1] ?? null;
export const mermaidLineId = (from: string, to: string, n: number) => `L_${from}_${to}_${n}`;

const SIZE = 14, LINE = 19;
const GAP = 40; // between steps, along the flow (wider where a line's label stands in it)
const LABEL_MAX = 150, LABEL_LINE = 15, LABEL_AIR = 8; // a line's label: its width before it wraps, and room around it
const PAD = 20; // before the first step and after the last
const SLOT_GAP = 26; // between two steps side by side in a lane
const LANE_PAD = 14;
const LOOP = 20; // how far a line back into its own step stands out from it (its label's middle, clear of the box)
let uid = 0;

/** a line's label, wrapped, and its size along the flow (m) and across it (c) */
export interface Chip { lines: string[]; m: number; c: number }
/** a step where it goes: its middle, along the flow (m) and across it (c) */
export interface Placed { n: FlowNode; lines: string[]; w: number; h: number; m: number; c: number; hue: number }
export interface Way { pts: Pt[]; at: Pt }
/** a chart with everything in its place, as `paint` takes it: m runs along the flow and c across it, which is x and y
 *  in a chart drawn across (`across`), y and x in one down the page */
export interface Scene {
  name: string;
  across: boolean;
  frame: { m0: number; c0: number; m1: number; c1: number };
  steps: Placed[];
  /** `label`: the middle of its chip */
  lines: (Way & { e: FlowEdge; chip: Chip; label: Pt })[];
  lanes: { id: string; name: string[]; c: number; span: number }[];
  head: number;
  ink: Stroke[];
}

interface Box extends Placed { rank: number; lane: number; slot: number }

/** how wide a shape's words run before they wrap, the room around them, and the least it is drawn */
const BOX_ROOM = { wrap: 120, side: 28, top: 22, w: 72, h: 42 };
const ROOM: Partial<Record<Shape, typeof BOX_ROOM>> = {
  db: { ...BOX_ROOM, top: 32, h: 52 }, circle: { ...BOX_ROOM, w: 64, h: 64 },
  diamond: { wrap: 96, side: 64, top: 40, w: 0, h: 64 }, text: { wrap: 240, side: 12, top: 8, w: 24, h: 27 },
};
/** a step's words wrapped, and how big it is around them; `least`: a size it was given, which its words wrap to and may
 *  only grow */
export function sized(n: FlowNode, least?: { w: number; h: number }): { lines: string[]; w: number; h: number } {
  const room = ROOM[n.shape] ?? BOX_ROOM, circle = n.shape === 'circle';
  const lines = wrap(n.label, least ? least.w - room.side : room.wrap, SIZE);
  const across = Math.ceil(Math.max(...lines.map((l) => textW(l, SIZE)))) + room.side, down = lines.length * LINE + room.top;
  const w = Math.max((least ?? room).w, across), h = Math.max((least ?? room).h, down);
  if (!circle) return { lines, w, h };
  const d = least ? Math.max(w, h) : w;
  return { lines, w: d, h: d };
}

export function chipOf(e: FlowEdge, across: boolean): Chip {
  const lines = e.label.trim() ? wrap(e.label, LABEL_MAX, 12) : [];
  const w = lines.length ? Math.ceil(Math.max(...lines.map((l) => textW(l, 12)))) + 14 : 0, h = 22 + (lines.length - 1) * LABEL_LINE;
  return { lines, m: across ? w : h, c: across ? h : w };
}

/** a path through `pts`, its corners rounded */
function rounded(pts: Pt[], r = 10): string {
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 1; i < pts.length; i++) {
    const [x, y] = pts[i];
    if (i === pts.length - 1) { d += ` L${x},${y}`; break; }
    const [px, py] = pts[i - 1], [nx, ny] = pts[i + 1];
    const a = Math.min(r, Math.hypot(x - px, y - py) / 2), b = Math.min(r, Math.hypot(nx - x, ny - y) / 2);
    const ux = Math.sign(x - px), uy = Math.sign(y - py), vx = Math.sign(nx - x), vy = Math.sign(ny - y);
    d += ` L${x - ux * a},${y - uy * a} Q${x},${y} ${x + vx * b},${y + vy * b}`;
  }
  return d;
}

const ROUNDED_OFF = 0.8; // how far a turn drawn round passes from its point
/** a stroke through its points, its turns rounded */
export function inkPath(pts: Pt[]): string {
  let d = `M${pts[0][0]},${pts[0][1]}`;
  if (pts.length === 1) return `${d} l0,0`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [[px, py], [x, y], [nx, ny]] = [pts[i - 1], pts[i], pts[i + 1]];
    const a = Math.hypot(x - px, y - py), b = Math.hypot(nx - x, ny - y);
    const turn = Math.sqrt(Math.max(0, 1 - ((x - px) * (nx - x) + (y - py) * (ny - y)) / (a * b || 1)) / 2); // the sine of half of it
    const r = Math.min(a / 2, b / 2, turn ? (2 * ROUNDED_OFF) / turn : Infinity);
    if (!r) continue;
    const at = (qx: number, qy: number, len: number) => `${+(x + ((qx - x) * r) / len).toFixed(1)},${+(y + ((qy - y) * r) / len).toFixed(1)}`;
    d += ` L${at(px, py, a)} Q${x},${y} ${at(nx, ny, b)}`;
  }
  const [x, y] = pts[pts.length - 1];
  return `${d} L${x},${y}`;
}

/** what a chart's pins are kept for: drawn in another direction, or with lanes where it had none, they are let go of */
export const pinsAs = (d: Pick<Flowchart, 'dir' | 'lanes'>) => `${d.dir} ${d.lanes?.length ? 'lanes' : 'free'}`;

/** where each step is drawn now, as `Flowchart.at` keeps it */
export function pinsOf(d: Flowchart, how: { tidy?: boolean } = {}): Pinned {
  const as = pinsAs(d), pins = inColumns(d, how).pins;
  // whole numbers, a middle at a half among them: where a chart pinned there is drawn, not a point beside it
  return { as, pins: inColumns({ ...d, at: { as, pins } }).pins };
}

export const laneSvg = (d: Flowchart, minScale?: number): string => paint(inColumns(d).scene, minScale);

/** Steps pinned (`d.at`) stay where they are and a step without a pin goes beside the one it follows, clear of the
 *  others; `tidy` keeps each in its column and its order there and moves them only as far as it takes for none to stand
 *  over another, and for a step a line leads to to come after the step it leaves (a line back round a loop is not one) */
export function inColumns(d: Flowchart, how: { tidy?: boolean } = {}): { scene: Scene; pins: Pinned['pins'] } {
  const LR = d.dir === 'LR' || d.dir === 'RL'; // (across, as diagram.ts's: a value import here would not load in node's tests)
  // a flowchart without lanes (charts.ts draws one here when mermaid would draw it no differently): one band, unseen
  const plain = !d.lanes?.length;
  const lanes = [...(d.lanes ?? [])];
  const laneIx = new Map(lanes.map((l, i) => [l.id, i]));
  if (d.nodes.some((n) => !laneIx.has(n.lane ?? ''))) lanes.push({ id: '', label: '' }); // the boxes in no lane
  const laneOf = (n: FlowNode) => laneIx.get(n.lane ?? '') ?? lanes.length - 1;

  // ---- each box's size ----
  const boxes = new Map<string, Box>();
  for (const n of d.nodes) boxes.set(n.id, { n, ...sized(n), rank: 0, lane: laneOf(n), slot: 0, m: 0, c: 0, hue: 0 });
  const edges = d.edges.filter((e) => boxes.has(e.from) && boxes.has(e.to));
  const pinned = d.at && 'pins' in d.at && d.at.as === pinsAs(d) ? d.at.pins : {};
  const pin = (b: Box): [number, number, number] | undefined => pinned[b.n.id];
  for (const b of boxes.values()) { const p = pin(b); if (p) b.rank = Math.max(0, p[0]); }

  // ---- the order of the steps: each one after what leads to it (lines that loop back are left out of this) ----
  const out = new Map<string, string[]>();
  for (const e of edges) if (e.from !== e.to) (out.get(e.from) ?? out.set(e.from, []).get(e.from)!).push(e.to);
  const back = new Set<string>(); // "from>to" of the lines that go back to a step already on the way
  const state = new Map<string, 1 | 2>();
  const visit = (v: string) => {
    state.set(v, 1);
    for (const t of out.get(v) ?? []) {
      if (state.get(t) === 1) back.add(`${v}>${t}`);
      else if (!state.has(t)) visit(t);
    }
    state.set(v, 2);
  };
  for (const n of d.nodes) if (!state.has(n.id)) visit(n.id);
  const fwd = edges.filter((e) => e.from !== e.to && !back.has(`${e.from}>${e.to}`));
  for (let pass = 0; pass < d.nodes.length; pass++) {
    let moved = false;
    for (const e of fwd) {
      const a = boxes.get(e.from)!, b = boxes.get(e.to)!;
      // a step in another lane at the same moment would sit beside it; one in the same lane goes after it
      if ((how.tidy || !pin(b)) && b.rank < a.rank + 1) { b.rank = a.rank + 1; moved = true; }
    }
    if (!moved) break;
  }
  if (how.tidy) {
    const used = [...new Set([...boxes.values()].map((b) => b.rank))].sort((p, q) => p - q);
    for (const b of boxes.values()) b.rank = used.indexOf(b.rank);
  }
  const ranks = Math.max(0, ...[...boxes.values()].map((b) => b.rank)) + 1;

  // ---- where each step goes: its column (rank) and its slot in its lane ----
  const cells = new Map<string, Set<number>>();
  const cellOf = (b: Box) => { const k = `${b.lane}:${b.rank}`; return cells.get(k) ?? cells.set(k, new Set()).get(k)!; };
  const slotPin = (b: Box) => (plain ? undefined : pin(b)?.[1]);
  const inOrder = [...boxes.values()].sort((p, q) => (slotPin(p) ?? Infinity) - (slotPin(q) ?? Infinity));
  for (const b of inOrder) {
    const cell = cellOf(b);
    let k = how.tidy ? 0 : Math.max(0, slotPin(b) ?? 0);
    while (cell.has(k)) k++;
    cell.add((b.slot = k));
  }
  const main = (b: Box) => (LR ? b.w : b.h), cross = (b: Box) => (LR ? b.h : b.w);
  const colM = Array.from({ length: ranks }, (_, r) => Math.max(40, ...[...boxes.values()].filter((b) => b.rank === r).map(main)));
  const laneSlots = lanes.map((_, i) => Math.max(1, ...[...cells.entries()].filter(([k]) => +k.split(':')[0] === i).map(([, v]) => Math.max(...v) + 1)));
  const chips = edges.map((e) => chipOf(e, LR));
  // a labelled line between two steps of one column stands its label between them: room for it there, between two
  // in a lane and between two lanes side by side (with 26 there, the label lay over both steps)
  const room = (i: number) => chips[i].c + 8;
  const beside = lanes.map(() => 0), pre = lanes.map(() => 0), stacked = new Map<string, number>();
  const loopsOn = new Map<Box, number>(), loopOff: number[] = [];
  // a line back into its own step loops out before it, its label on the loop: room for both before the step, in its
  // lane or after the step before it in the lane (it went past the drawing's edge, into the lane before, or through
  // the step beside it). Down the page the label lies along the lane: the loop stands out by half of it
  const loopOut = (i: number) => (chips[i].lines.length ? Math.max(LOOP, chips[i].c / 2 + 7) : LOOP);
  edges.forEach((e, i) => {
    const a = boxes.get(e.from)!, b = boxes.get(e.to)!;
    if (a === b) {
      // (a second loop on one step stands out past the first and its label: drawn on it, the two were one)
      const off = loopsOn.get(a) ?? 0;
      loopOff[i] = off;
      const need = off + loopOut(i) + (chips[i].lines.length ? chips[i].c / 2 + 3 : 2);
      loopsOn.set(a, need + 4);
      if (a.slot) beside[a.lane] = Math.max(beside[a.lane], need - SLOT_GAP);
      else pre[a.lane] = Math.max(pre[a.lane], need - LANE_PAD);
      return;
    }
    if (a.rank !== b.rank || !chips[i].lines.length) return;
    // (two lines there, both labelled: room for both, one after the other)
    const k = `${Math.min(a.lane, b.lane)}:${Math.max(a.lane, b.lane)}:${a.rank}`;
    stacked.set(k, (stacked.get(k) ?? 0) + room(i));
    if (a.lane === b.lane) beside[a.lane] = Math.max(beside[a.lane], stacked.get(k)! - SLOT_GAP);
    else if (Math.abs(a.lane - b.lane) === 1) { const l = Math.max(a.lane, b.lane); pre[l] = Math.max(pre[l], stacked.get(k)! - LANE_PAD * 2); }
  });
  const slotC = lanes.map((_, i) => Math.max(LR ? 44 : 96, ...[...boxes.values()].filter((b) => b.lane === i).map(cross)) + SLOT_GAP + beside[i]);
  // down the page, each name wrapped to its column; the head as tall as the longest (a fixed 40 cut a long name's lines)
  const HEAD = plain ? 0 : LR
    ? Math.max(84, Math.min(140, Math.ceil(Math.max(...lanes.map((l) => textW(l.label, 13, 600)))) + 28))
    : 40;
  const laneC = lanes.map((_, i) => pre[i] + laneSlots[i] * slotC[i] + LANE_PAD * 2 - SLOT_GAP - beside[i]);
  const names = lanes.map((l, i) => wrap(l.label, LR ? HEAD - 20 : laneC[i] - 20, 13, 600));
  const HEAD_M = plain ? 0 : LR ? HEAD : Math.max(40, Math.max(...names.map((n) => n.length)) * 17 + 22);
  const laneAt = lanes.map((_, i) => laneC.slice(0, i).reduce((a, b) => a + b, 0));
  for (const b of boxes.values()) b.c = laneAt[b.lane] + pre[b.lane] + LANE_PAD + b.slot * slotC[b.lane] + (slotC[b.lane] - SLOT_GAP - beside[b.lane]) / 2;
  if (plain) laneC[0] = place();

  /** Without lanes, each step stands across from the one its first line in comes from (a first step at the start), the
   *  steps of a column side by side in that order, each as near its place as there is room. So a line drawn in later
   *  moves only what it must: the step it leads to, if it now comes later, and what follows that. (Mermaid weighed
   *  every line in every step's place, and one more line moved all of them.) Returns how wide the drawing is across. */
  function place(): number {
    const first = new Map<Box, Box>();
    for (const e of fwd) { const b = boxes.get(e.to)!; if (!first.has(b)) first.set(b, boxes.get(e.from)!); }
    const order = [...boxes.values()];
    // room before a step for the loops on it (they stand out on that side), and between two side by side for a
    // labelled line between them
    const loopRoom = (b: Box) => (loopsOn.get(b) ?? 0);
    // the steps a step leads to first, each where it would stand beside the others under it, whichever column it lands
    // in: one pushed further down by a line drawn in later keeps its side, and the others stay where they were (they
    // went to the middle under it, and the chart's main way went round them)
    const side = new Map<Box, number>();
    for (const p of order) {
      const kids = order.filter((b) => first.get(b) === p);
      const off = kids.map((_, k) => kids.slice(0, k + 1).reduce((s, b, j) => s + (j ? cross(kids[j - 1]) / 2 + SLOT_GAP + cross(b) / 2 : 0), 0));
      const mid = off.reduce((s, x) => s + x, 0) / (off.length || 1);
      kids.forEach((b, k) => side.set(b, off[k] - mid));
    }
    const at = (b: Box) => pin(b)?.[1];
    for (const b of order) { const c = at(b); if (c !== undefined) b.c = c; }
    for (let r = 0; r < ranks; r++) {
      const col = order.filter((b) => b.rank === r);
      const want = (b: Box) => (how.tidy ? at(b) : undefined) ?? (first.get(b)?.c ?? 0) + (side.get(b) ?? 0);
      if (!how.tidy && col.some((b) => at(b) !== undefined)) {
        const taken = col.filter((b) => at(b) !== undefined).map((b) => [b.c - cross(b) / 2, b.c + cross(b) / 2]);
        for (const b of col.filter((x) => at(x) === undefined).sort((p, q) => want(p) - want(q))) {
          const half = cross(b) / 2 + SLOT_GAP, w = want(b);
          const fits = (c: number) => taken.every(([c0, c1]) => c + half <= c0 + 0.01 || c - half >= c1 - 0.01);
          const spots = [w, ...taken.flatMap(([c0, c1]) => [c0 - half, c1 + half])].filter(fits);
          b.c = spots.reduce((p, q) => (Math.abs(q - w) < Math.abs(p - w) ? q : p));
          taken.push([b.c - cross(b) / 2, b.c + cross(b) / 2]);
        }
        continue;
      }
      col.sort((p, q) => want(p) - want(q) || order.indexOf(p) - order.indexOf(q));
      // where each would stand packed from 0, then as near its place as the ones before and after it let it: the
      // packed run cut where it may move apart, each part centred on the places its steps want (pool adjacent violators)
      const off: number[] = [];
      col.forEach((b, k) => {
        if (!k) { off.push(0); return; }
        const a = col[k - 1];
        const label = edges.reduce((n, e, i) => {
          const [x, y] = [boxes.get(e.from), boxes.get(e.to)];
          return n + ((x === a && y === b) || (x === b && y === a) ? (chips[i].lines.length ? room(i) : 0) : 0);
        }, 0);
        off.push(off[k - 1] + cross(a) / 2 + SLOT_GAP + Math.max(label, loopRoom(b)) + cross(b) / 2);
      });
      const pools: { sum: number; n: number }[] = [];
      col.forEach((b, k) => {
        pools.push({ sum: want(b) - off[k], n: 1 });
        while (pools.length > 1 && pools[pools.length - 2].sum / pools[pools.length - 2].n > pools[pools.length - 1].sum / pools[pools.length - 1].n) {
          const t = pools.pop()!;
          pools[pools.length - 1].sum += t.sum; pools[pools.length - 1].n += t.n;
        }
      });
      let k = 0;
      for (const pl of pools) for (let j = 0; j < pl.n; j++, k++) col[k].c = pl.sum / pl.n + off[k];
    }
    // all of it moved to start just after the edge, a loop's room before the first steps too
    // (by whole points, and not for less than one: a pinned chart read back draws the same, its pins the same)
    const start = Math.min(...order.map((b) => b.c - cross(b) / 2 - loopRoom(b)));
    const by = Math.abs(LANE_PAD - start) < 1 ? 0 : Math.round(LANE_PAD - start);
    for (const b of order) b.c += by;
    return Math.max(...order.map((b) => b.c + cross(b) / 2)) + LANE_PAD;
  }
  // a line to a later step turns (and its label stands) in the gap just after the step it leaves. Labels that would
  // stand at the same height there go side by side, each line turning in a track of its own, the gap as wide as its
  // tracks. At 40 wide, one track, the labels of a busy chart stood on one another and over the boxes either side
  const gapW = Array.from({ length: Math.max(0, ranks - 1) }, () => GAP);
  const track = new Map<number, { k: number }>(), tracksW: number[][] = gapW.map(() => []);
  for (let r = 0; r < gapW.length; r++) {
    const here = edges.map((e, i) => ({ e, i, a: boxes.get(e.from)!, b: boxes.get(e.to)! })).filter((x) => x.b.rank > x.a.rank && x.a.rank === r && chips[x.i].lines.length)
      .map((x) => { const c = (x.a.c + x.b.c) / 2; return { ...x, c0: c - chips[x.i].c / 2 - LABEL_AIR, c1: c + chips[x.i].c / 2 + LABEL_AIR }; })
      .sort((p, q) => p.c0 - q.c0);
    const ends: number[] = [];
    for (const x of here) {
      let k = ends.findIndex((end) => end <= x.c0);
      if (k < 0) k = ends.push(-Infinity) - 1;
      ends[k] = x.c1;
      track.set(x.i, { k });
      tracksW[r][k] = Math.max(tracksW[r][k] ?? 0, chips[x.i].m + LABEL_AIR * 2);
    }
    gapW[r] = Math.max(GAP, tracksW[r].reduce((a, b) => a + b, 0));
  }
  const midPin = new Map<number, number>();
  if (!how.tidy) for (const b of boxes.values()) { const p = pin(b); if (p && !midPin.has(b.rank)) midPin.set(b.rank, p[2]); }
  const colAt: number[] = [];
  for (let r = 0; r < ranks; r++) colAt[r] = midPin.has(r) ? midPin.get(r)! - colM[r] / 2 : r ? colAt[r - 1] + colM[r - 1] + gapW[r - 1] : HEAD_M + PAD;
  const head = HEAD_M + PAD - colAt[0];
  if (Math.abs(head) >= 1) for (let r = 0; r < ranks; r++) colAt[r] += Math.round(head);
  for (let r = 0; r < ranks - 1; r++) gapW[r] = colAt[r + 1] - colAt[r] - colM[r];
  for (const b of boxes.values()) b.m = colAt[b.rank] + colM[b.rank] / 2;
  for (const b of boxes.values()) b.hue = plain ? b.rank : b.lane;
  const pins: Pinned['pins'] = Object.fromEntries([...boxes.values()].map((b) => [b.n.id, [b.rank, plain ? Math.round(b.c) : b.slot, Math.round(b.m)]]));
  const M = colAt[ranks - 1] + colM[ranks - 1] + PAD;
  // ---- each line's way: out of a step's far side into the next one's near side, turning in the gap between them.
  // Each kind of line has its ways, tried in turn against the steps they pass; the first through none is taken, or
  // the one through fewest (a line back up the chart, or one past a step, ran straight through the steps between) ----
  const near = (r: number) => colAt[r] - (r ? gapW[r - 1] : PAD) / 2; // the middle of the gap before a column
  const far = (r: number) => colAt[r] + colM[r] + (r < ranks - 1 ? gapW[r] : PAD) / 2; // and after it
  const bottom = (x: Box) => x.c + cross(x) / 2;
  const cuts = (w: Way, a: Box, b: Box) => [...boxes.values()].filter((x) => x !== a && x !== b && w.pts.slice(1).some((q, k) => {
    const p = w.pts[k];
    return Math.min(p[0], q[0]) < x.m + main(x) / 2 - 1 && Math.max(p[0], q[0]) > x.m - main(x) / 2 + 1
      && Math.min(p[1], q[1]) < x.c + cross(x) / 2 - 1 && Math.max(p[1], q[1]) > x.c - cross(x) / 2 + 1;
  })).length;
  const ways: Way[] = edges.map((e, i) => {
    const a = boxes.get(e.from)!, b = boxes.get(e.to)!;
    const tries: Way[] = [];
    if (a === b) {
      const s0 = a.m + main(a) / 4, top = a.c - cross(a) / 2, o = loopOff[i] + loopOut(i);
      return { pts: [[s0, top], [s0, top - o], [a.m - main(a) / 4, top - o], [a.m - main(a) / 4, top]], at: [a.m, top - o] };
    }
    if (b.rank > a.rank) {
      const s: Pt = [a.m + main(a) / 2, a.c], t: Pt = [b.m - main(b) / 2, b.c];
      const start = colAt[a.rank] + colM[a.rank], t0 = track.get(i);
      const mid = t0 ? start + tracksW[a.rank].slice(0, t0.k).reduce((p, q) => p + q, 0) + tracksW[a.rank][t0.k] / 2 : start + gapW[a.rank] / 2;
      tries.push(s[1] === t[1] ? { pts: [s, t], at: [mid, s[1]] } : { pts: [s, [mid, s[1]], [mid, t[1]], t], at: [mid, (s[1] + t[1]) / 2] });
      // past a step on its way: round the steps between by their edge, back in just before the end
      const between = [...boxes.values()].filter((x) => x.rank > a.rank && x.rank < b.rank);
      const hit = (c: number) => between.find((x) => Math.abs(x.c - c) < cross(x) / 2 + 6);
      let up = t[1], dn = t[1];
      for (let h = hit(up); h; h = hit(up)) up = h.c - cross(h) / 2 - 7;
      for (let h = hit(dn); h; h = hit(dn)) dn = h.c + cross(h) / 2 + 7;
      const half = (s[1] + t[1]) / 2;
      for (const run of Math.abs(up - half) <= Math.abs(dn - half) ? [up, dn] : [dn, up])
        tries.push({ pts: [s, [mid, s[1]], [mid, run], [near(b.rank), run], [near(b.rank), t[1]], t], at: [mid, run] });
    } else if (b.rank === a.rank) {
      const down = b.c > a.c ? 1 : -1;
      const [c0, c1] = [a.c + (down * cross(a)) / 2, b.c - (down * cross(b)) / 2];
      tries.push({ pts: [[a.m, c0], [b.m, c1]], at: [a.m, (c0 + c1) / 2] });
      // a step between them in the column: round it through the gap after them
      const g = far(a.rank);
      tries.push({ pts: [[a.m + main(a) / 2, a.c], [g, a.c], [g, b.c], [b.m + main(b) / 2, b.c]], at: [g, (a.c + b.c) / 2] });
    } else {
      // back to an earlier step: under (or beside) both, then up into it
      // (its label, standing on the run, clear of them too)
      const clear = 14 + (chips[i].lines.length ? chips[i].c / 2 + 4 : 0);
      const low = Math.max(bottom(a), bottom(b)) + clear;
      tries.push({ pts: [[a.m, bottom(a)], [a.m, low], [b.m, low], [b.m, bottom(b)]], at: [(a.m + b.m) / 2, low] });
      // steps under them or between: out through the gap after it, under every step on the way, into it from before
      const under = Math.max(...[...boxes.values()].filter((x) => x.rank >= b.rank && x.rank <= a.rank).map(bottom)) + clear;
      const [g0, g1] = [far(a.rank), near(b.rank)];
      tries.push({ pts: [[a.m + main(a) / 2, a.c], [g0, a.c], [g0, under], [g1, under], [g1, b.c], [b.m - main(b) / 2, b.c]], at: [(g0 + g1) / 2, under] });
    }
    let best = tries[0], fewest = Infinity;
    for (const w of tries) { const n = cuts(w, a, b); if (n < fewest) { fewest = n; best = w; } if (!n) break; }
    return best;
  });
  // room for every line, and for its label standing anywhere on it (half of one as wide as 150, down the page, fell
  // past the edge)
  let C = Math.max(1, laneC.reduce((a, b) => a + b, 0), ...chips.map((ch) => ch.c + 8));
  ways.forEach((w, i) => { for (const [, c] of w.pts) C = Math.max(C, c + (chips[i].lines.length ? chips[i].c / 2 + 4 : 4)); });
  const frame = { m0: 0, c0: 0, m1: M, c1: C }, steps = [...boxes.values()];
  const lines = ways.map((w, i) => ({ ...w, e: edges[i], chip: chips[i] }));
  const labels = labelSpots(steps, lines, LR, frame, HEAD_M);
  return {
    pins,
    scene: {
      name: plain ? 'Flowchart' : 'Swimlanes', across: LR, frame, head: HEAD_M, steps, ink: [],
      lines: lines.map((l, i) => ({ ...l, label: labels[i] })),
      lanes: lanes.map((l, i) => ({ id: l.id, name: names[i], c: laneAt[i], span: i === lanes.length - 1 ? C - laneAt[i] : laneC[i] })),
    },
  };
}

type R = { m0: number; m1: number; c0: number; c1: number };
/** where each line's label stands, each clear of the ones before it: on its line, inside the frame, past the lanes'
 *  heads (`head`), off the steps and the other lines */
export function labelSpots(steps: Placed[], lines: (Way & { chip: Chip })[], across: boolean, frame: R, head: number): Pt[] {
  const main = (b: Placed) => (across ? b.w : b.h), cross = (b: Placed) => (across ? b.h : b.w);
  const taken: R[] = steps.map((b) => ({ m0: b.m - main(b) / 2 - 4, m1: b.m + main(b) / 2 + 4, c0: b.c - cross(b) / 2 - 4, c1: b.c + cross(b) / 2 + 4 }));
  taken.push({ m0: -Infinity, m1: head + 4, c0: -Infinity, c1: Infinity });
  const fixed = taken.length;
  const over = (a: R, b: R) => Math.max(0, Math.min(a.m1, b.m1) - Math.max(a.m0, b.m0)) * Math.max(0, Math.min(a.c1, b.c1) - Math.max(a.c0, b.c0));
  const ALONG = [0.5, 0.35, 0.65, 0.2, 0.8, 0.08, 0.92];
  const strips = lines.map((w) => w.pts.slice(1).map((q, k) => {
    const p = w.pts[k];
    return { m0: Math.min(p[0], q[0]) - 1, m1: Math.max(p[0], q[0]) + 1, c0: Math.min(p[1], q[1]) - 1, c1: Math.max(p[1], q[1]) + 1 };
  }));
  return lines.map(({ pts, at, chip }, own) => {
    if (!chip.lines.length) return at;
    const rect = ([m, c]: Pt): R => ({ m0: m - chip.m / 2 - 3, m1: m + chip.m / 2 + 3, c0: c - chip.c / 2 - 3, c1: c + chip.c / 2 + 3 });
    const segs = pts.slice(1).map((q, k) => [pts[k], q] as const);
    const home = segs.findIndex(([p, q]) => Math.min(p[0], q[0]) - 0.5 <= at[0] && at[0] <= Math.max(p[0], q[0]) + 0.5 && Math.min(p[1], q[1]) - 0.5 <= at[1] && at[1] <= Math.max(p[1], q[1]) + 0.5);
    const order = home < 0 ? segs : [segs[home], ...segs.filter((_, k) => k !== home)];
    const spots: Pt[] = [at];
    for (const [p, q] of order) for (const f of ALONG) spots.push([p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f]);
    const holdM = (m: number) => Math.min(Math.max(m, frame.m0 + chip.m / 2 + 3), frame.m1 - chip.m / 2 - 3);
    const holdC = (c: number) => Math.min(Math.max(c, frame.c0 + chip.c / 2 + 3), frame.c1 - chip.c / 2 - 3);
    for (const sp of spots) { sp[0] = holdM(sp[0]); sp[1] = holdC(sp[1]); }
    let best = spots[0], least = Infinity, crossed = Infinity;
    for (const s of spots) {
      const r = rect(s);
      const cover = taken.reduce((n, t) => n + over(r, t), 0);
      const onLines = strips.reduce((n, st, j) => (j === own ? n : n + st.reduce((m, t) => m + over(r, t), 0)), 0);
      if (cover < least || (cover === least && onLines < crossed)) { least = cover; crossed = onLines; best = s; }
      if (!cover && !onLines) break;
    }
    const from = best, solid = taken.length > fixed ? [taken.slice(0, fixed)] : [];
    for (const among of [taken, ...solid]) {
      for (let k = 1; least > 0 && k <= 40; k++) {
        for (const [dm, dc] of [[0, -1], [0, 1], [-1, 0], [1, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]]) {
          const s: Pt = [holdM(from[0] + dm * k * 6), holdC(from[1] + dc * k * 6)];
          if (!among.reduce((n, t) => n + over(rect(s), t), 0)) { least = 0; best = s; break; }
        }
      }
    }
    taken.push(rect(best));
    return best;
  });
}

/** `minScale`: how far it may shrink to the note's width before it scrolls sideways in its card */
export function paint(scene: Scene, minScale = 0.8): string {
  const { across: LR, head: HEAD_M, frame, steps, lines } = scene;
  const id = `sl${++uid}`;
  const xy = (m: number, c: number): Pt => (LR ? [m, c] : [c, m]);
  const [X, Y] = xy(frame.m0, frame.c0);
  const [W, H] = xy(frame.m1 - frame.m0, frame.c1 - frame.c0).map(Math.ceil);
  const main = (b: Placed) => (LR ? b.w : b.h), cross = (b: Placed) => (LR ? b.h : b.w);

  let svg = `<svg class="lanes" id="${id}" aria-roledescription="flowchart-v2" xmlns="http://www.w3.org/2000/svg" viewBox="${X} ${Y} ${W} ${H}" width="100%" style="max-width: ${W}px; min-width: ${Math.round(W * minScale)}px;" role="img" aria-label="${scene.name}">`;
  svg += `<defs><marker id="${id}-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path class="sl-head" d="M0,1.5 L9,5 L0,8.5 z"/></marker>`
    + `<linearGradient id="${id}-lit" x1="0" y1="0" x2="0" y2="1"><stop class="sl-lit0" offset="0"/><stop class="sl-lit1" offset="1"/></linearGradient></defs>`;
  const drawLanes = () => scene.lanes.map((l, i) => {
    const { name, span } = l;
    const [x, y] = xy(0, l.c);
    const [w, h] = LR ? [W, span] : [span, H];
    const [hw, hh] = LR ? [HEAD_M, span] : [span, HEAD_M];
    const [cx, cy] = [x + hw / 2, y + hh / 2];
    const tspans = name.map((t, k) => `<tspan dy="0.35em" x="${cx}" y="${cy + (k - (name.length - 1) / 2) * 17}">${esc(t)}</tspan>`).join('');
    return `<g class="lane c${i % 12}${l.id ? '' : ' none'}" data-lane="${esc(l.id)}">`
      + `<rect class="lane-bg" x="${x}" y="${y}" width="${w}" height="${h}"/>`
      + `<g class="lane-head" data-lane="${esc(l.id)}"><rect x="${x}" y="${y}" width="${hw}" height="${hh}"/>`
      + `<text class="lane-name" text-anchor="middle">${tspans}</text></g>`
      + (i ? `<line class="lane-rule" x1="${x}" y1="${y}" x2="${LR ? W : x}" y2="${LR ? y : H}"/>` : '')
      + `</g>`;
  }).join('');

  const drawLines = () => {
    let paths = '';
    const labels: string[] = [];
    lines.forEach(({ e, pts, chip, label }, i) => {
      const p = pts.map(([m, c]) => xy(m, c));
      paths += `<path class="flowchart-link sl-edge ${e.line}${e.animate ? ' moving' : ''}" data-id="${esc(mermaidLineId(e.from, e.to, i))}" d="${rounded(p)}" marker-end="url(#${id}-arrow)"/>`;
      if (chip.lines.length) {
        const [x, y] = xy(...label), [w, h] = LR ? [chip.m, chip.c] : [chip.c, chip.m];
        const tspans = chip.lines.map((l, k) => `<tspan dy="0.35em" x="${x}" y="${y + (k - (chip.lines.length - 1) / 2) * LABEL_LINE}">${esc(l)}</tspan>`).join('');
        labels.push(`<g class="edgeLabel"><g class="label" data-id="${esc(mermaidLineId(e.from, e.to, i))}"><rect class="sl-chip" x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="11"/>`
          + `<text text-anchor="middle">${tspans}</text></g></g>`);
      }
    });
    return paths + labels.join('');
  };

  const drawSteps = () => steps.map((b) => {
    const [x, y] = xy(b.m, b.c);
    const l = x - b.w / 2, t = y - b.h / 2;
    let shape: string;
    switch (b.n.shape) {
      case 'diamond': shape = `<path class="sl-shape" d="M${x},${t} L${l + b.w},${y} L${x},${t + b.h} L${l},${y} Z"/>`; break;
      case 'circle': shape = `<circle class="sl-shape" cx="${x}" cy="${y}" r="${b.w / 2}" fill="url(#${id}-lit)"/>`; break;
      case 'pill': shape = `<rect class="sl-shape pill" x="${l}" y="${t}" width="${b.w}" height="${b.h}" rx="${Math.min(b.h / 2, 22)}" fill="url(#${id}-lit)"/>`; break;
      case 'box': shape = `<rect class="sl-shape" x="${l}" y="${t}" width="${b.w}" height="${b.h}" rx="7"/>`; break;
      case 'db': shape = `<path class="sl-shape" d="M${l},${t + 6} a${b.w / 2},6 0 0,0 ${b.w},0 a${b.w / 2},6 0 0,0 ${-b.w},0 v${b.h - 12} a${b.w / 2},6 0 0,0 ${b.w},0 v${-(b.h - 12)}"/>`; break;
      case 'text': shape = `<rect class="sl-shape" x="${l}" y="${t}" width="${b.w}" height="${b.h}" rx="4"/>`; break;
      default: shape = `<rect class="sl-shape" x="${l}" y="${t}" width="${b.w}" height="${b.h}" rx="12"/>`;
    }
    const words = b.lines.map((s, k) => `<tspan dy="0.35em" x="${x}" y="${y + (b.n.shape === 'db' ? 4 : 0) + (k - (b.lines.length - 1) / 2) * LINE}">${esc(s)}</tspan>`).join('');
    return `<g class="node sl-${b.n.shape === 'text' ? 'words' : b.n.shape} c${b.hue % 12}${b.n.presentStep ? ` step${b.n.presentStep}` : ''}" id="${mermaidBoxId(id, esc(b.n.id))}">${shape}<text class="sl-text" text-anchor="middle">${words}</text></g>`;
  }).join('');

  const drawInk = () => scene.ink.map(({ pts, hue }, i) => `<path class="sl-ink${hue === undefined ? '' : ` c${hue % 12}`}" data-ink="${i}" d="${inkPath(pts)}"/>`).join('');

  return svg + drawLanes() + drawLines() + drawSteps() + drawInk() + '</svg>';
}
