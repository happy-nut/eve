// Steps and strokes copied and pasted in a flowchart: what comes out, and where it stands.
import { afterEach, beforeEach, describe, expect, it, test, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import './testEditor';
import { allowFocusLoss } from './focusWatch';
import { copied, pasted, wordsOf } from './diagramClip';
import { fromCode, toCode, type Flowchart, type Free } from './diagram';
import { settled, freed, standing } from './free';
import { drawer } from './charts';

(SVGElement.prototype as unknown as { getScreenCTM: () => null }).getScreenCTM ??= () => null;

const chart = (code: string) => { const d = fromCode(code) as Flowchart; d.at = settled(d); return d; };
const COLUMNS = 'flowchart LR\n  A(["Start"]) --> B{"Ready?"}\n  B -->|"yes"| C["Ship it"]\n  B --> D["Wait"]';
const HAND = 'flowchart LR\n  A["One"]\n  %% eve:box A 0,0\n  B["Two"]\n  %% eve:box B 200,40 120,60\n  A -.->|"then"| B\n  %% eve:pen 10,120 30,0';
const LANES = 'flowchart TD\n  subgraph L1["Customer"]\n    direction TD\n    n1(["Order"])\n  end\n  subgraph L2["Store"]\n    direction TD\n    n2("Pack")\n  end\n  n1 --> n2';
const apart = (d: Flowchart, was: number) => {
  const all = [...standing(d as Flowchart & { at: Free }).values()];
  return all.slice(was).every((a) => all.slice(0, was).every((b) => a.x >= b.x + b.w || b.x >= a.x + a.w || a.y >= b.y + b.h || b.y >= a.y + a.h));
};

describe('pasted where boxes go anywhere', () => {
  it('several steps and a stroke stand as they stood to one another, each its size, over nothing', () => {
    const d = chart(HAND), was = JSON.stringify(d);
    const out = pasted(d, copied(d, { nodes: ['A', 'B'], ink: [0] }, true), true), { boxes, ink } = out.chart.at as Free;
    const [a, b] = out.nodes.map((id) => boxes[id]);
    expect([b.x - a.x, b.y - a.y, b.w, b.h]).toEqual([200, 40, 120, 60]);
    expect(ink[1].pts).toEqual([[a.x + 10, a.y + 120], [a.x + 40, a.y + 120]]);
    expect(out.ink).toEqual([1]);
    expect(apart(out.chart, 2)).toBe(true);
    expect(b.y).toBeGreaterThan(100);
    expect(boxes.A).toMatchObject({ x: 0, y: 0 });
    expect(JSON.stringify(d)).toBe(was);
    expect(toCode(chart(toCode(out.chart)))).toBe(toCode(out.chart));
  });
  it('the lines between them come along, with their words and look; a line to a step not copied does not', () => {
    const d = chart(HAND), out = pasted(d, copied(d, { nodes: ['A', 'B'], ink: [] }, true), true);
    expect(out.chart.edges[1]).toMatchObject({ from: out.nodes[0], to: out.nodes[1], label: 'then', line: 'dotted' });
    const one = chart(COLUMNS);
    expect(pasted(one, copied(one, { nodes: ['B'], ink: [] }, true), true).chart.edges).toEqual(one.edges);
  });
  it('from columns none of the others moves, and pasted again it stands over neither', () => {
    const d = chart(COLUMNS), clip = copied(d, { nodes: ['B', 'C'], ink: [] }, true);
    let now: Flowchart = d;
    for (let i = 0; i < 3; i++) { const n = now.nodes.length; now = pasted(now, clip, true).chart; expect(apart(now, n)).toBe(true); }
    expect((now.at as Free).boxes).toMatchObject(freed(d).at.boxes);
    expect(new Set(now.nodes.map((n) => n.id)).size).toBe(10);
  });
  it('what was copied and then deleted comes back where it stood', () => {
    const d = chart(HAND), clip = copied(d, { nodes: ['B'], ink: [] }, true);
    const out = pasted({ ...d, nodes: d.nodes.slice(0, 1), edges: [] }, clip, true);
    expect((out.chart.at as Free).boxes[out.nodes[0]]).toMatchObject({ x: 200, y: 40 });
  });
  it('a look only mermaid draws does not take the drawing out of the hand', () => {
    const other = chart('flowchart LR\n  A>"Flag"]:::hot --o B["Two"]'), d = chart(HAND);
    expect(drawer(other)).toBe('mermaid');
    expect(drawer(pasted(d, copied(other, { nodes: ['A', 'B'], ink: [] }, false), true).chart)).toBe('free');
  });
});

describe('pasted in lanes', () => {
  it('each step stays in its lane', () => {
    const d = chart(LANES), out = pasted(d, copied(d, { nodes: ['n1', 'n2'], ink: [] }, false), false);
    expect(out.chart.nodes.slice(2).map((n) => [n.label, n.lane])).toEqual([['Order', 'L1'], ['Pack', 'L2']]);
    expect(out.chart.edges).toHaveLength(2);
  });
  it('a step from a chart without them goes in the first, and one out of them into none', () => {
    const lanes = chart(LANES), d = chart(HAND);
    expect(pasted(lanes, copied(d, { nodes: ['A'], ink: [0] }, true), false).chart.nodes.at(-1)!.lane).toBe('L1');
    expect(pasted(d, copied(lanes, { nodes: ['n2'], ink: [] }, false), true).chart.nodes.at(-1)).not.toHaveProperty('lane');
  });
});

test('elsewhere the copy is its words, a step a line', () => {
  const d = chart(COLUMNS);
  expect(wordsOf(copied(d, { nodes: ['A', 'C'], ink: [] }, true))).toBe('Start\nShip it');
});

describe('⌘C and ⌘V in an open drawing', () => {
  let clipboard = '', app: ReturnType<typeof mount> | null = null, target: HTMLElement;
  const settle = async () => { for (let i = 0; i < 8; i++) { await new Promise((r) => setTimeout(r, 0)); flushSync(); } };
  const key = (k: string) => { const e = new KeyboardEvent('keydown', { key: k, metaKey: true, bubbles: true, cancelable: true }); (document.activeElement ?? document.body).dispatchEvent(e); return e; };
  const names = () => [...target.querySelectorAll('g.node')].map((g) => g.textContent!.trim()).sort();
  beforeEach(async () => {
    allowFocusLoss();
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { readText: async () => clipboard, writeText: async (t: string) => { clipboard = t; } } });
    const { default: DiagramBlock } = await import('../DiagramBlock.svelte');
    target = document.body.appendChild(document.createElement('div'));
    const none = () => {};
    app = mount(DiagramBlock, { target, props: { code: HAND, start: true, codeShown: false, onCode: none, onCodeEdit: none, onCodeLeave: none, onError: none, onHistory: none, onLeave: none, onDelete: none } });
    await settle();
    [...target.querySelectorAll('g.node')].find((g) => g.textContent!.includes('One'))!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    await settle();
  });
  afterEach(() => { if (app) unmount(app); app = null; document.body.innerHTML = ''; });

  it('put the picked step in again, picked, with its words on the clipboard', async () => {
    expect(key('c').defaultPrevented).toBe(true);
    await settle();
    expect(clipboard).toBe('One');
    key('v');
    await settle();
    expect(names()).toEqual(['One', 'One', 'Two']);
    expect(target.querySelectorAll('.layer .ring')).toHaveLength(1);
  });
  it('type what was copied elsewhere since over the picked name instead', async () => {
    key('c');
    await settle();
    clipboard = 'from\na mail\n';
    const typed = vi.fn();
    document.execCommand = typed;
    key('v');
    await settle();
    expect(names()).toEqual(['One', 'Two']);
    expect(typed).toHaveBeenCalledWith('insertText', false, 'from a mail');
  });
});
