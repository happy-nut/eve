import { freeOf, across, type Flowchart, type FlowNode, type Free, type Pinned, type Pt, type Spot } from './diagram';
import { chipOf, inColumns, labelSpots, paint, pinsOf, sized, type Placed, type Scene } from './lanes';
import { meet, ways, type Rect } from './routes';

/** a chart drawn by hand, everything on it in its place */
export interface Layout { boxes: Map<string, Rect>; scene: Scene; frame: Rect }

const MARGIN = 20; // around all that is drawn
const BESIDE = 60, APART = 26; // from the box a new one follows, and from any other

const ends = (r: Rect): Pt => [r.x + r.w, r.y + r.h];
export function around(rects: Rect[]): Rect {
  if (!rects.length) return { x: 0, y: 0, w: 0, h: 0 };
  const [x, y] = [Math.min(...rects.map((r) => r.x)), Math.min(...rects.map((r) => r.y))];
  const [x1, y1] = [Math.max(...rects.map((r) => ends(r)[0])), Math.max(...rects.map((r) => ends(r)[1]))];
  return { x, y, w: x1 - x, h: y1 - y };
}
/** the rectangle a run of points covers */
export const reachOf = (pts: Pt[]): Rect => around(pts.map(([x, y]) => ({ x, y, w: 0, h: 0 })));
const least = (s: Spot) => (s.w === undefined || s.h === undefined ? undefined : { w: s.w, h: s.h });
const rectAt = (n: FlowNode, s: Spot): Rect => { const { w, h } = sized(n, least(s)); return { x: s.x, y: s.y, w, h }; };

/** the nearest place to `want` for a box over none of `taken`: there, or at one of their edges (as far either
 *  way: right or below) */
export function clearOf(want: Rect, taken: Rect[]): Rect {
  const clear = (r: Rect) => !taken.some((t) => meet(r, t, APART - 1));
  if (clear(want)) return want;
  const xs = [want.x, ...taken.flatMap((t) => [t.x + t.w + APART, t.x - APART - want.w])], ys = [want.y, ...taken.flatMap((t) => [t.y + t.h + APART, t.y - APART - want.h])];
  const far = (r: Rect) => Math.hypot(r.x - want.x, r.y - want.y);
  return xs.flatMap((x) => ys.map((y) => ({ ...want, x, y }))).filter(clear).reduce((p, q) => (far(q) < far(p) ? q : p));
}

/** a place for every box of a chart drawn by hand: one without (added by +, or in the code) goes beside the box it
 *  follows, and the places of boxes that are gone are let go of */
function placed(d: Flowchart, free: Free): Free {
  const boxes: Free['boxes'] = {}, taken = new Map<string, Rect>();
  for (const n of d.nodes) { const s = free.boxes[n.id]; if (s) { boxes[n.id] = s; taken.set(n.id, rectAt(n, s)); } }
  const put = (n: FlowNode, want: Pt, hue?: number) => {
    const { w, h } = sized(n), r = clearOf({ x: want[0], y: want[1], w, h }, [...taken.values()]);
    taken.set(n.id, r);
    boxes[n.id] = { x: Math.round(r.x), y: Math.round(r.y), ...(hue === undefined ? {} : { hue }) };
  };
  const LR = across(d);
  for (let left = d.nodes.filter((n) => !taken.has(n.id)); left.length;) {
    const next = left.find((n) => d.edges.some((e) => e.to === n.id && taken.has(e.from)));
    const n = next ?? left[0];
    const from = next && d.edges.find((e) => e.to === n.id && taken.has(e.from))!.from;
    if (from) {
      const p = taken.get(from)!, { w, h } = sized(n), { hue } = boxes[from];
      put(n, LR ? [p.x + p.w + BESIDE, p.y + (p.h - h) / 2] : [p.x + (p.w - w) / 2, p.y + p.h + BESIDE], hue === undefined ? undefined : (hue + 1) % 12);
    } else if (taken.size) { const all = around([...taken.values()]); put(n, LR ? [all.x, ends(all)[1] + APART] : [ends(all)[0] + APART, all.y]); }
    else put(n, [0, 0]);
    left = left.filter((x) => x !== n);
  }
  return { boxes, ink: free.ink };
}

/** where each step stands now, as `Flowchart.at` keeps it: in columns, or where it was put */
export const settled = (d: Flowchart): Pinned | Free => { const free = freeOf(d); return free ? placed(d, free) : pinsOf(d); };

/** the chart to be drawn by hand from now on: every box where it is drawn, none moved */
export function freed(d: Flowchart): Flowchart & { at: Free } {
  const free = freeOf(d);
  if (free) return { ...d, at: placed(d, free) };
  const { steps, across: LR } = inColumns(d).scene;
  const spot = (b: Placed): Spot => { const [x, y] = LR ? [b.m, b.c] : [b.c, b.m]; return { x: Math.round(x - b.w / 2), y: Math.round(y - b.h / 2), hue: b.hue }; };
  return { ...d, at: { boxes: Object.fromEntries(steps.map((b) => [b.n.id, spot(b)])), ink: [] } };
}

/** The boxes back in columns, by Arrange. What the columns say nothing of, the pen's strokes and words no line touches,
 *  stays where it is, and the chart by hand with it; with none of those it is in columns again */
export function arranged(d: Flowchart): Pinned | Free {
  if (!freeOf(d)) return pinsOf(d, { tidy: true });
  const at = placed(d, freeOf(d)!);
  const loose = d.nodes.filter((n) => n.shape === 'text' && !d.edges.some((e) => e.from === n.id || e.to === n.id));
  const rest: Flowchart = { ...d, nodes: d.nodes.filter((n) => !loose.includes(n)), at: undefined };
  if (!at.ink.length && !loose.length) return pinsOf(rest);
  if (!rest.nodes.length) return at;
  const spots = freed(rest).at.boxes;
  const corner = (of: Free['boxes']) => around(rest.nodes.map((n) => rectAt(n, of[n.id])));
  const [was, now] = [corner(at.boxes), corner(spots)];
  for (const n of rest.nodes) { const s = spots[n.id]; at.boxes[n.id] = { ...s, x: s.x + was.x - now.x, y: s.y + was.y - now.y }; }
  return at;
}

/** where each box of a chart drawn by hand stands */
export const standing = (d: Flowchart & { at: Free }): Map<string, Rect> => new Map(d.nodes.map((n) => [n.id, rectAt(n, d.at.boxes[n.id])]));

export function freeLayout(d: Flowchart): Layout {
  const free = placed(d, freeOf(d) ?? { boxes: {}, ink: [] });
  const steps = d.nodes.map((n): Placed => {
    const s = free.boxes[n.id], { lines, w, h } = sized(n, least(s));
    return { n, lines, w, h, m: s.x + w / 2, c: s.y + h / 2, hue: s.hue ?? 0 };
  });
  const boxes = new Map(steps.map((b) => [b.n.id, { x: b.m - b.w / 2, y: b.c - b.h / 2, w: b.w, h: b.h }]));
  const edges = d.edges.filter((e) => boxes.has(e.from) && boxes.has(e.to));
  const chips = edges.map((e) => chipOf(e, true));
  const found = ways(boxes, edges.map((e, i) => ({ from: e.from, to: e.to, label: chips[i].lines.length ? { w: chips[i].m, h: chips[i].c } : { w: 0, h: 0 } })), across(d));
  const lines = found.map((w, i) => ({ ...w, e: edges[i], chip: chips[i] }));
  const everywhere = { m0: -Infinity, c0: -Infinity, m1: Infinity, c1: Infinity };
  const labels = labelSpots(steps, lines, true, everywhere, -Infinity);
  const drawn = around([
    ...boxes.values(),
    ...lines.map((l) => reachOf(l.pts)),
    ...labels.flatMap(([x, y], i) => (chips[i].lines.length ? [{ x: x - chips[i].m / 2, y: y - chips[i].c / 2, w: chips[i].m, h: chips[i].c }] : [])),
    ...free.ink.map((s) => reachOf(s.pts)),
  ]);
  const [x, y] = [Math.floor(drawn.x) - MARGIN, Math.floor(drawn.y) - MARGIN], [x1, y1] = ends(drawn).map((v) => Math.ceil(v) + MARGIN);
  return {
    boxes, frame: { x, y, w: x1 - x, h: y1 - y },
    scene: {
      name: 'Flowchart', across: true, head: 0, lanes: [], ink: free.ink, frame: { m0: x, c0: y, m1: x1, c1: y1 },
      // the largest first: a big box is the ground the ones on it stand on
      steps: steps.sort((p, q) => q.w * q.h - p.w * p.h),
      lines: lines.map((l, i) => ({ ...l, label: labels[i] })),
    },
  };
}

/** `frame`: the part of the drawing to show, all of it unless given */
export const freeSvg = ({ scene, frame }: Layout, minScale?: number, { x, y, w, h }: Rect = frame): string =>
  paint({ ...scene, frame: { m0: x, c0: y, m1: x + w, c1: y + h } }, minScale);
