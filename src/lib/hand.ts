import type { Flowchart, FlowNode, Pt, Spot } from './diagram';
import { freed } from './free';
import { sized } from './lanes';
import type { Rect } from './routes';

/** what a hand is doing to a chart and has not let go of: the chart is changed once it does, by `after`, which draws it
 *  until then. Points and distances are the drawing's own */
export type Gesture =
  | { on: 'move'; boxes: string[]; by: Pt }
  | { on: 'put'; node: FlowNode; at: Pt; from?: string }
  | { on: 'across'; from: Pt; to: Pt };

/** a gesture going on, and the part of the drawing shown since it began */
export interface Held { gesture: Gesture; frame: Rect }

const shifted = (s: Spot, [x, y]: Pt): Spot => ({ ...s, x: s.x + x, y: s.y + y });

/** the chart as `g` leaves it, by hand from then on when the gesture gives something a place */
export function after(d: Flowchart, g: Gesture): Flowchart {
  switch (g.on) {
    case 'across': return d;
    case 'move': {
      const by = g.by.map(Math.round) as Pt;
      if (!by[0] && !by[1]) return d;
      const f = freed(d), { boxes } = f.at;
      return { ...f, at: { ...f.at, boxes: Object.fromEntries(Object.entries(boxes).map(([id, s]) => [id, g.boxes.includes(id) ? shifted(s, by) : s])) } };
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
