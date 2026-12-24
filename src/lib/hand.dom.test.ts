import { describe, expect, it, test } from 'vitest';
import { freeOf, fromCode, toCode, type Flowchart, type Free, type Shape } from './diagram';
import { freed, freeLayout, settled, standing } from './free';
import { after, CORNERS, levelled, snapped, type Corner, type Gesture } from './hand';

const chart = (code: string) => { const d = fromCode(code) as Flowchart; d.at = settled(d); return d; };
const COLUMNS = 'flowchart LR\n  A(["Start"]) --> B{"Ready?"}\n  B -->|"yes"| C["Ship it"]\n  B --> D["Wait"]';
const HAND = 'flowchart LR\n  A["One"]\n  %% eve:box A 0,0\n  B["Two"]\n  %% eve:box B 200,40 120,60\n  A --> B\n  %% eve:pen 10,120 30,0';
const boxes = (d: Flowchart) => Object.fromEntries(freeLayout(d).boxes);
const spots = (d: Flowchart) => (d.at as Free).boxes;

const GESTURES: Record<string, Gesture> = {
  move: { on: 'move', boxes: ['A'], by: [30, -12] },
  'move both': { on: 'move', boxes: ['A', 'B'], by: [-300, 4.4] },
  put: { on: 'put', node: { id: 'n9', label: 'New', shape: 'round' }, at: [400, 300] },
  'put after': { on: 'put', node: { id: 'n9', label: 'New', shape: 'round' }, at: [400, 300], from: 'A' },
  size: { on: 'size', id: 'B', corner: 'nw', by: [-20, 14], keep: false },
  across: { on: 'across', from: [0, 0], to: [90, 90] },
};

for (const [name, g] of Object.entries(GESTURES)) for (const [kind, code] of Object.entries({ COLUMNS, HAND })) {
  test(`${name}, a chart ${kind === 'HAND' ? 'by hand' : 'in columns'}: the chart it is made from is left as it was`, () => {
    const d = chart(code), was = JSON.stringify(d);
    after(d, g);
    expect(JSON.stringify(d)).toBe(was);
  });
}

describe('a box moved', () => {
  it('goes by as much, and no other with it, out of the columns or by hand', () => {
    for (const code of [COLUMNS, HAND]) {
      const d = chart(code), was = boxes(freed(d)), now = boxes(after(d, GESTURES.move));
      expect(now).toEqual({ ...was, A: { ...was.A, x: was.A.x + 30, y: was.A.y - 12 } });
    }
  });
  it('and put back where it was leaves the chart as it was, in its columns', () => {
    const d = chart(COLUMNS);
    expect(after(d, { on: 'move', boxes: ['A'], by: [0.3, -0.2] })).toBe(d);
  });
  it('that is gone meanwhile moves nothing', () => {
    const d = chart(HAND);
    expect(spots(after(d, { on: 'move', boxes: ['gone'], by: [9, 9] }))).toEqual(spots(d));
  });
  it('is written in whole numbers', () => {
    expect(toCode(after(chart(HAND), { on: 'move', boxes: ['A'], by: [10.4, 3.6] }))).toContain('%% eve:box A 10,4');
  });
});

describe('a box put at a point', () => {
  it('stands with its middle there, joined to the one it was drawn from, and moves none', () => {
    const d = chart(COLUMNS), was = boxes(freed(d)), next = after(d, GESTURES['put after']), now = boxes(next);
    const { n9, ...rest } = now;
    expect(rest).toEqual(was);
    expect([n9.x + n9.w / 2, n9.y + n9.h / 2].map(Math.round)).toEqual([400, 300]);
    expect(next.edges.at(-1)).toMatchObject({ from: 'A', to: 'n9' });
    expect(after(d, GESTURES.put).edges).toHaveLength(d.edges.length);
  });
});

describe('a box resized by a corner', () => {
  const SHAPES: Shape[] = ['round', 'box', 'pill', 'diamond', 'circle', 'db', 'text'];
  const one = (shape: Shape): Flowchart => ({ kind: 'flowchart', dir: 'LR', nodes: [{ id: 'A', label: 'Ship it to the customer today', shape }, { id: 'B', label: 'Done', shape: 'box' }], edges: [], at: { boxes: { A: { x: 10, y: 20, w: 200, h: 200 }, B: { x: 400, y: 0 } }, ink: [] } });
  const at = (d: Flowchart) => standing(freed(d));
  const opposite: Record<Corner, (r: { x: number; y: number; w: number; h: number }) => number[]> = {
    nw: (r) => [r.x + r.w, r.y + r.h], ne: (r) => [r.x, r.y + r.h], sw: (r) => [r.x + r.w, r.y], se: (r) => [r.x, r.y],
  };
  it('keeps the corner across from it where it is, holds its words, and moves no other', () => {
    for (const shape of SHAPES) for (const corner of CORNERS) for (const by of [[30, 40], [-170, -190], [-400, 25], [12.4, -500]] as const) for (const keep of [false, true]) {
      const d = one(shape), was = at(d), now = at(after(d, { on: 'size', id: 'A', corner, by: [...by], keep })), told = `${shape} ${corner} ${by} ${keep}`;
      expect(opposite[corner](now.get('A')!), told).toEqual(opposite[corner](was.get('A')!));
      expect(now.get('B'), told).toEqual(was.get('B'));
      expect(now.get('A')!.w, told).toBeGreaterThanOrEqual(24);
      expect(now.get('A')!.h, told).toBeGreaterThanOrEqual(24);
      if (shape === 'circle') expect(now.get('A')!.w, told).toBe(now.get('A')!.h);
    }
  });
  it('goes with the pointer where its words leave it room, and keeps its proportions when told to', () => {
    const size = (g: Partial<Extract<Gesture, { on: 'size' }>>) => { const r = at(after(one('box'), { on: 'size', id: 'A', corner: 'se', by: [60, 20], keep: false, ...g })).get('A')!; return [r.w, r.h]; };
    expect(size({})).toEqual([260, 220]);
    expect(size({ corner: 'nw' })).toEqual([200 - 60, 180]);
    expect(size({ keep: true })).toEqual([260, 260]);
  });
  it('wraps its words to the width it is given', () => {
    const d = one('text'), lines = (x: Flowchart) => freeLayout(x).scene.steps.find((b) => b.n.id === 'A')!.lines.length;
    expect(lines(d)).toBeLessThan(lines(after(d, { on: 'size', id: 'A', corner: 'se', by: [-110, 0], keep: false })));
  });
});

test('a box dragged across empty space picks, and changes nothing', () => {
  const d = chart(COLUMNS);
  expect(after(d, GESTURES.across)).toBe(d);
  expect(freeOf(d)).toBeUndefined();
});

describe('a box moved near another', () => {
  const box = (x: number, y: number, w = 100, h = 40) => ({ x, y, w, h });
  it('takes its middle or its edge, the nearest, each way on its own', () => {
    expect(snapped(box(0, 0), [box(300, 100, 60, 60)], [276, 113], 6)).toEqual([280, 110]);
    expect(snapped(box(0, 0), [box(300, 100, 60, 60)], [297, 50], 6)).toEqual([300, 50]);
  });
  it('goes where it is put with none within reach', () => {
    expect(snapped(box(0, 0), [box(300, 100, 60, 60)], [240, 41], 6)).toEqual([240, 41]);
  });
  it('kept level or upright, whichever way it goes the more', () => {
    expect([levelled([30, -9]), levelled([-3, 9])]).toEqual([[30, 0], [0, 9]]);
  });
});
