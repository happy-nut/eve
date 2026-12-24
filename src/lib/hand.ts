import type { Flowchart, FlowNode, Pt, Spot, Stroke } from './diagram';
import { freed, standing } from './free';
import { sized } from './lanes';
import type { Rect } from './routes';

export const CORNERS = ['nw', 'ne', 'sw', 'se'] as const;
export type Corner = (typeof CORNERS)[number];
/** what a hand is doing to a chart and has not let go of: the chart is changed once it does, by `after`, which draws it
 *  until then. Points and distances are the drawing's own */
export type Gesture =
  | { on: 'move'; boxes: string[]; ink: number[]; by: Pt }
  | { on: 'size'; id: string; corner: Corner; by: Pt; keep: boolean }
  | { on: 'put'; node: FlowNode; at: Pt; from?: string }
  | { on: 'pen'; pts: Pt[]; straight: boolean }
  | { on: 'erase'; ink: number[] }
  | { on: 'across'; from: Pt; to: Pt };

/** what a press does while Draw is on */
export type Tool = 'pen' | 'eraser';

/** a gesture going on, and the part of the drawing shown since it began */
export interface Held { gesture: Gesture; frame: Rect }

const LEAST = 24; // a side of a box, however far its corner is dragged in
const shifted = (s: Spot, [x, y]: Pt): Spot => ({ ...s, x: s.x + x, y: s.y + y });

/** the chart as `g` leaves it, by hand from then on when the gesture gives something a place */
export function after(d: Flowchart, g: Gesture): Flowchart {
  switch (g.on) {
    case 'across': return d;
    case 'move': {
      const by = g.by.map(Math.round) as Pt;
      if (!by[0] && !by[1]) return d;
      const f = freed(d), { boxes, ink } = f.at;
      return { ...f, at: {
        boxes: Object.fromEntries(Object.entries(boxes).map(([id, s]) => [id, g.boxes.includes(id) ? shifted(s, by) : s])),
        ink: ink.map((s, i) => (g.ink.includes(i) ? { ...s, pts: s.pts.map(([x, y]): Pt => [x + by[0], y + by[1]]) } : s)),
      } };
    }
    case 'pen': {
      const f = freed(d), pts = strokeThrough(g.straight ? [g.pts[0], g.pts[g.pts.length - 1]] : g.pts);
      return { ...f, at: { ...f.at, ink: [...f.at.ink, { pts }] } };
    }
    case 'erase': {
      if (!g.ink.length) return d;
      const f = freed(d);
      return { ...f, at: { ...f.at, ink: f.at.ink.filter((_, i) => !g.ink.includes(i)) } };
    }
    case 'size': {
      const f = freed(d), n = f.nodes.find((x) => x.id === g.id), r = n && standing(f).get(n.id);
      if (!n || !r || !g.by.some(Math.round)) return d;
      const west = g.corner.endsWith('w'), north = g.corner.startsWith('n');
      const want = { w: Math.max(LEAST, r.w + (west ? -g.by[0] : g.by[0])), h: Math.max(LEAST, r.h + (north ? -g.by[1] : g.by[1])) };
      const k = Math.max(want.w / r.w, want.h / r.h), kept = g.keep || n.shape === 'circle' ? { w: r.w * k, h: r.h * k } : want;
      const { w, h } = sized(n, { w: Math.round(kept.w), h: Math.round(kept.h) });
      const spot = { ...f.at.boxes[n.id], x: west ? r.x + r.w - w : r.x, y: north ? r.y + r.h - h : r.y, w, h };
      return { ...f, at: { ...f.at, boxes: { ...f.at.boxes, [n.id]: spot } } };
    }
    case 'put': {
      const f = freed(d), { w, h } = sized(g.node), hue = g.from ? f.at.boxes[g.from]?.hue : undefined;
      const spot: Spot = { x: Math.round(g.at[0] - w / 2), y: Math.round(g.at[1] - h / 2), ...(hue === undefined ? {} : { hue: (hue + 1) % 12 }) };
      return {
        ...f, nodes: [...f.nodes, g.node], at: { ...f.at, boxes: { ...f.at.boxes, [g.node.id]: spot } },
        edges: g.from ? [...f.edges, { from: g.from, to: g.node.id, label: '', line: 'solid' }] : f.edges,
      };
    }
  }
}

const toSegment = ([x, y]: Pt, [x0, y0]: Pt, [x1, y1]: Pt) => {
  const [dx, dy] = [x1 - x0, y1 - y0], t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - x0 - t * dx, y - y0 - t * dy);
};
const OFF = 0.75; // from where the pointer went to the stroke kept: a point in whole numbers is up to 0.71 from its own
/** the fewest whole-number points a way can be kept by (Ramer, Douglas and Peucker's) */
function strokeThrough(way: Pt[]): Pt[] {
  const at = way.map((p) => p.map(Math.round) as Pt), kept = new Set([0, way.length - 1]), spans: Pt[] = [[0, way.length - 1]];
  for (let span = spans.pop(); span; span = spans.pop()) {
    const [a, b] = span;
    let far = OFF, k = -1;
    for (let i = a + 1; i < b; i++) { const off = toSegment(way[i], at[a], at[b]); if (off > far) { far = off; k = i; } }
    if (k > 0) { kept.add(k); spans.push([a, k], [k, b]); }
  }
  const pts = [...kept].sort((p, q) => p - q).map((i) => at[i]);
  return pts.filter(([x, y], i) => !i || x !== pts[i - 1][0] || y !== pts[i - 1][1]);
}

const crosses = (a: Pt, b: Pt, c: Pt, d: Pt) => {
  const side = (p: Pt, q: Pt, r: Pt) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
};
/** the strokes something going from `from` to `to` passes over, or within `reach` of */
export const touched = (ink: Stroke[], from: Pt, to: Pt, reach: number): number[] => ink.flatMap(({ pts }, i) => {
  const near = pts.some((p, k) => { const q = pts[k + 1] ?? p; return crosses(from, to, p, q) || Math.min(toSegment(from, p, q), toSegment(to, p, q), toSegment(p, from, to), toSegment(q, from, to)) <= reach; });
  return near ? [i] : [];
});

/** a way gone kept level or upright, whichever it is more */
export const levelled = ([x, y]: Pt): Pt => (Math.abs(x) >= Math.abs(y) ? [x, 0] : [0, y]);

const edgesAndMiddle = (at: number, long: number) => [at, at + long / 2, at + long];
function nearest(at: number, long: number, others: [at: number, long: number][], by: number, near: number): number {
  let off = Infinity;
  for (const mine of edgesAndMiddle(at + by, long)) for (const [o, l] of others) for (const theirs of edgesAndMiddle(o, l)) if (Math.abs(theirs - mine) < Math.abs(off)) off = theirs - mine;
  return Math.abs(off) <= near ? by + off : by;
}
/** how far `r` goes when moved `by`: to the edge or the middle of another within `near` of its own, across and down each */
export const snapped = (r: Rect, others: Rect[], [x, y]: Pt, near: number): Pt =>
  [nearest(r.x, r.w, others.map((o) => [o.x, o.w]), x, near), nearest(r.y, r.h, others.map((o) => [o.y, o.h]), y, near)];
