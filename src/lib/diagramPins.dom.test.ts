// A flowchart keeps its steps where they were drawn: a step or a line added moves none of the others (each was laid out
// anew from its lines, and one more line moved half the chart), and Arrange moves them only as far as it takes for
// none to stand over another, each in its column and its order there.
import { test, expect } from 'vitest';
import { fromCode, toCode, type Flowchart, type Free, type Pinned } from './diagram';
import { laneSvg, pinsOf } from './lanes';
import { arranged, freed, freeLayout, freeSvg, settled } from './free';

type Rect = { x: number; y: number; w: number; h: number };
const rectOf = (r: Element): Rect => ({ x: +r.getAttribute('x')!, y: +r.getAttribute('y')!, w: +r.getAttribute('width')!, h: +r.getAttribute('height')! });
/** each step's box as drawn, by its id; `inLane`: from its lane's corner (a lane grows to hold a step added to it, and
 *  the lanes after it go along) */
function boxes(d: Flowchart, inLane = false): Record<string, Rect> {
  const svg = new DOMParser().parseFromString(laneSvg(d), 'image/svg+xml');
  return Object.fromEntries([...svg.querySelectorAll('g.node')].map((g) => {
    const r = rectOf(g.querySelector('rect')!), id = /-flowchart-(.+)-0$/.exec(g.id)![1];
    const lane = d.nodes.find((n) => n.id === id)?.lane;
    const band = inLane && lane ? rectOf(svg.querySelector(`g.lane[data-lane="${lane}"] rect.lane-bg`)!) : { x: 0, y: 0 };
    return [id, { ...r, x: r.x - band.x, y: r.y - band.y }];
  }));
}
const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
function overlapping(d: Flowchart) {
  const bs = Object.entries(boxes(d));
  return bs.flatMap(([p, a], i) => bs.slice(i + 1).filter(([, b]) => overlaps(a, b)).map(([q]) => `${p}×${q}`));
}
/** the chart pinned where it is drawn now, as the drawing keeps it before an edit */
const pinned = (code: string) => { const d = fromCode(code) as Flowchart & { at: Pinned }; d.at = pinsOf(d); return d; };
/** the steps drawn elsewhere (by more than the half point a column's middle is kept to) */
const moved = (before: Record<string, Rect>, after: Record<string, Rect>) =>
  Object.keys(before).filter((id) => after[id] && (Math.abs(after[id].x - before[id].x) > 0.51 || Math.abs(after[id].y - before[id].y) > 0.51));
/** relative to the first step: the card centres a drawing, so a chart grown wider may sit elsewhere as a whole */
const fromFirst = (bs: Record<string, Rect>, first: string) => Object.fromEntries(Object.entries(bs).map(([id, r]) => [id, { ...r, x: r.x - bs[first].x, y: r.y - bs[first].y }]));

const CHARTS = {
  down: 'flowchart TD\n  A[Start] --> B[Check]\n  B --> C[Done]\n  B --> D[Retry]\n  D --> E[Wait]',
  across: 'flowchart LR\n  A[Start] --> B[Check]\n  B --> C[Done]\n  B --> D[Retry]',
  lanes: 'flowchart LR\n  subgraph L1[Team]\n    direction LR\n    A[Ask]\n    B[Answer]\n  end\n  subgraph L2[Bot]\n    direction LR\n    C[Look up]\n  end\n  A --> C\n  C --> B',
};

for (const [name, code] of Object.entries(CHARTS)) {
  test(`${name}: pinned where it is drawn, it draws the same, and reads back the same`, () => {
    const d = pinned(code);
    expect(moved(boxes(fromCode(code) as Flowchart), boxes(d))).toEqual([]);
    const back = fromCode(toCode(d)) as Flowchart;
    expect(back.at).toEqual(d.at);
    expect(pinsOf(back)).toEqual(d.at);
  });

  test(`${name}: a line drawn in moves no step`, () => {
    const d = pinned(code), before = boxes(d, true);
    const [a, b] = [d.nodes[d.nodes.length - 1].id, d.nodes[1].id];
    d.edges.push({ from: d.nodes[0].id, to: a, label: 'a long label on a new line', line: 'solid' }, { from: a, to: b, label: '', line: 'solid' });
    expect(moved(fromFirst(before, 'A'), fromFirst(boxes(d, true), 'A'))).toEqual([]);
  });

  test(`${name}: a step added moves no other, and stands over none`, () => {
    const d = pinned(code), before = boxes(d, true);
    for (const [k, from] of [[1, 'A'], [2, 'B'], [3, 'B']] as const) {
      d.nodes.push({ id: `N${k}`, label: `New step ${k}`, shape: 'box', lane: d.nodes.find((n) => n.id === from)!.lane });
      d.edges.push({ from, to: `N${k}`, label: '', line: 'solid' });
    }
    expect(moved(fromFirst(before, 'A'), fromFirst(boxes(d, true), 'A'))).toEqual([]);
    expect(overlapping(d)).toEqual([]);
  });

  test(`${name}: Arrange leaves a chart with nothing over anything as it is`, () => {
    const d = pinned(code);
    expect(pinsOf(d, { tidy: true })).toEqual(d.at);
  });
}

test('Arrange pulls apart steps pinned over one another, the least it can, keeping their columns and order', () => {
  const d = pinned(CHARTS.down);
  const { pins } = d.at!;
  pins.D = [pins.C[0], pins.C[1] + 10, pins.C[2]];
  expect(overlapping(d)).toEqual(['C×D']);
  const tidy: Flowchart = { ...d, at: pinsOf(d, { tidy: true }) };
  expect(overlapping(tidy)).toEqual([]);
  const was = boxes(d), now = boxes(tidy);
  expect(now.C.x).toBeLessThan(now.D.x);
  expect([now.C.y, now.D.y]).toEqual([was.C.y, was.D.y]);
  const shift = (id: string) => now[id].x - now.A.x - (was[id].x - was.A.x);
  expect(Math.abs(shift('C') + shift('D'))).toBeLessThan(2);
  expect(pinsOf(tidy, { tidy: true })).toEqual(tidy.at);
});

test('Arrange closes up a column left empty and a lane slot left empty', () => {
  const d = pinned(CHARTS.lanes);
  d.at!.pins.B = [d.at!.pins.B[0] + 2, d.at!.pins.B[1] + 2, d.at!.pins.B[2] + 400];
  const tidy = pinsOf(d, { tidy: true });
  expect(tidy).toEqual(pinsOf(fromCode(CHARTS.lanes) as Flowchart));
});

test('pins kept for another direction or for no lanes are let go of', () => {
  const d = pinned(CHARTS.across);
  const down: Flowchart = { ...d, dir: 'TD' };
  expect(moved(boxes({ ...down, at: undefined }), boxes(down))).toEqual([]);
});

test('Arrange moves a step a line leads to after the step it comes from, and leaves a line back round a loop as it is', () => {
  const d = pinned(CHARTS.down);
  d.edges.push({ from: 'E', to: 'C', label: '', line: 'solid' });
  const before = boxes(d);
  expect(before.C.y).toBeLessThan(before.E.y);
  const tidy: Flowchart = { ...d, at: pinsOf(d, { tidy: true }) };
  const now = boxes(tidy);
  expect(now.C.y).toBeGreaterThan(now.E.y);
  expect(moved(fromFirst(before, 'A'), fromFirst(now, 'A'))).toEqual(['C']);
  expect(overlapping(tidy)).toEqual([]);

  const loop = pinned(CHARTS.down);
  loop.edges.push({ from: 'E', to: 'B', label: '', line: 'solid' });
  expect(moved(boxes(loop), boxes({ ...loop, at: pinsOf(loop, { tidy: true }) }))).toEqual([]);
});

test('the places first kept are kept again the same: a change is written once, for one ↶', () => {
  const half = fromCode('flowchart LR\n  A(["Order"])\n  B("Check the stock")\n  C{"In stock?"}\n  A --> B') as Flowchart;
  const at = pinsOf(half);
  expect(pinsOf({ ...half, at })).toEqual(at);
});

// ---- drawn by hand: each box where it was put ----
const handBoxes = (d: Flowchart) => Object.fromEntries(freeLayout(d).boxes);
const touching = (bs: Record<string, Rect>) => Object.entries(bs).flatMap(([p, a], i, all) => all.slice(i + 1).filter(([, b]) => overlaps(a, b)).map(([q]) => `${p}×${q}`));

for (const [name, code] of Object.entries(CHARTS).filter(([k]) => k !== 'lanes')) {
  test(`${name}: taken out of its columns, no step moves, changes size or changes its tint`, () => {
    const d = pinned(code), hand = freed(d);
    expect(moved(boxes(d), handBoxes(hand))).toEqual([]);
    const sizes = (bs: Record<string, Rect>) => Object.fromEntries(Object.entries(bs).map(([id, r]) => [id, [r.w, r.h]]));
    expect(sizes(handBoxes(hand))).toEqual(sizes(boxes(d)));
    const tints = (svg: string) => [...svg.matchAll(/class="node sl-\w+ (c\d+)" id="sl\d+(-flowchart-\w+)/g)].map((m) => m[1] + m[2]).sort();
    expect(tints(freeSvg(freeLayout(hand)))).toEqual(tints(laneSvg(d)));
    const back = fromCode(toCode(hand)) as Flowchart;
    expect(back.at).toEqual(hand.at);
    expect(settled(back)).toEqual(hand.at);
  });

  test(`${name}: by hand, steps and lines added move no other and stand over none`, () => {
    const d = freed(pinned(code)), before = handBoxes(d);
    for (const [k, from] of [[1, 'A'], [2, 'B'], [3, 'B'], [4, 'B']] as const) {
      d.nodes = [...d.nodes, { id: `N${k}`, label: `New step ${k}`, shape: 'box' }];
      d.edges = [...d.edges, { from, to: `N${k}`, label: k === 2 ? 'a long label on a new line' : '', line: 'solid' }];
      d.at = settled(d) as Free;
    }
    d.nodes = [...d.nodes, { id: 'loose', label: 'Alone', shape: 'round' }];
    d.at = settled(d) as Free;
    expect(moved(before, handBoxes(d))).toEqual([]);
    expect(touching(handBoxes(d))).toEqual([]);
    expect(Object.keys(d.at.boxes)).toHaveLength(d.nodes.length);
    d.nodes = d.nodes.filter((n) => n.id !== 'N1');
    expect(Object.keys((settled(d) as Free).boxes)).not.toContain('N1');
  });

  test(`${name}: Arrange takes it back to its columns`, () => {
    const d = pinned(code), hand = freed(d);
    hand.at.boxes.B = { ...hand.at.boxes.B, x: 700, y: -300 };
    expect(arranged(hand)).toEqual(d.at);
  });

  test(`${name}: Arrange leaves the pen's strokes and words no line touches where they are, the chart by hand with them`, () => {
    const d = freed(pinned(code)), ink = [{ pts: [[5, 5], [90, 40]] as [number, number][] }];
    d.nodes = [...d.nodes, { id: 'T', label: 'by the way', shape: 'text' }];
    d.at = { boxes: { ...d.at.boxes, C: { ...d.at.boxes.C, x: 900 }, T: { x: 400, y: 300 } }, ink };
    const at = arranged(d) as Free;
    expect(at.ink).toEqual(ink);
    expect(at.boxes.T).toEqual({ x: 400, y: 300 });
    expect(moved(fromFirst(boxes(pinned(code)), 'A'), fromFirst(handBoxes({ ...d, at }), 'A'))).toEqual([]);
    expect(arranged({ ...d, at })).toEqual(at);
  });
}
