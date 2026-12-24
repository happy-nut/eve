// The guard for diagrams, as storeFuzz is for the notes store: most of the diagram fixes so far were one chart drawn
// wrong (a label cut at the edge, a line through a box, a loop off the drawing) or one sequence of turns that left a
// part hidden (a line without its head, a box never back). Here seeded random charts are drawn and walked, and the
// rules checked on each; a new kind of line or a new motion is added to `chart` / `turns`, a new rule to `wrong`.
import { describe, expect, it, vi } from 'vitest';
import { freeOf, fromCode, toCode, type Flowchart, type FlowNode, type Free, type Pt } from './diagram';
import { laneSvg } from './lanes';
import { freed, freeLayout, freeSvg, settled } from './free';
import { after, CORNERS, type Gesture } from './hand';
import { DRAWING, drawIn, stepper } from './diagramMotion';
import { chartHtml } from './charts';

function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const SHAPES: FlowNode['shape'][] = ['round', 'box', 'pill', 'diamond', 'circle', 'db'];
const WORDS = ['Order', '결제', 'Check the stock', 'Ship it to the customer today', '포장', 'Done', 'a', '다시 확인하고 알려 주기'];
const LABELS = ['', '', 'yes', 'no', '쿠폰이면 건너뜀', 'when the order is paid and packed'];

/** a random chart in lanes: forward lines, lines back, to itself, past a step, beside one; some boxes in no lane */
function chart(r: () => number): Flowchart {
  const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)];
  const lanes = Array.from({ length: 1 + Math.floor(r() * 3) }, (_, i) => ({ id: `L${i}`, label: pick(['Customer', '가게', 'Service team', '']) }));
  const nodes: FlowNode[] = Array.from({ length: 2 + Math.floor(r() * 7) }, (_, i) => ({
    id: `n${i}`, label: pick(WORDS), shape: pick(SHAPES), lane: r() < 0.9 ? pick(lanes).id : undefined,
  }));
  const edges: Flowchart['edges'] = [];
  for (let i = 1; i < nodes.length; i++) if (r() < 0.8) edges.push({ from: nodes[Math.floor(r() * i)].id, to: nodes[i].id, label: pick(LABELS), line: pick(['solid', 'dotted', 'thick']) });
  for (let k = Math.floor(r() * 3); k > 0; k--) edges.push({ from: pick(nodes).id, to: pick(nodes).id, label: pick(LABELS), line: 'solid' });
  return { kind: 'flowchart', dir: r() < 0.5 ? 'LR' : 'TD', lanes, nodes, edges };
}
/** the same, without lanes: a plain flowchart, drawn by Eve too */
function plainChart(r: () => number): Flowchart {
  const d = chart(r);
  delete d.lanes;
  for (const n of d.nodes) delete n.lane;
  return d;
}

/** one drawn by hand: boxes of any size anywhere, words without a box, strokes; in one of three they stand on others */
function freeChart(r: () => number): Flowchart {
  const d = plainChart(r), pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)];
  for (let k = Math.floor(r() * 8); k > 0; k--) d.nodes.push({ id: `m${k}`, label: r() < 0.2 ? '' : pick(WORDS), shape: r() < 0.2 ? 'text' : pick(SHAPES) });
  for (let k = Math.floor(r() * 5); k > 0; k--) d.edges.push({ from: pick(d.nodes).id, to: pick(d.nodes).id, label: pick(LABELS), line: 'solid' });
  const side = Math.sqrt(d.nodes.length) * 260, apart = r() < 0.33 ? -Infinity : 30, free: Free = { boxes: {}, ink: [] };
  for (const n of d.nodes) for (let tries = 0; tries < 400; tries++) {
    free.boxes[n.id] = { x: Math.floor(r() * side) - 200, y: Math.floor(r() * side) - 200, ...(r() < 0.5 ? { w: 60 + Math.floor(r() * 160), h: 40 + Math.floor(r() * 90) } : {}) };
    const { boxes } = freeLayout({ ...d, nodes: d.nodes.filter((x) => free.boxes[x.id]), edges: [], at: free }), a = boxes.get(n.id)!;
    if ([...boxes].every(([id, b]) => id === n.id || a.x + a.w + apart <= b.x || b.x + b.w + apart <= a.x || a.y + a.h + apart <= b.y || b.y + b.h + apart <= a.y)) break;
  }
  for (let k = Math.floor(r() * 3); k > 0; k--) free.ink.push({ pts: Array.from({ length: 1 + Math.floor(r() * 6) }, (): Pt => [Math.floor(r() * side * 1.4) - 300, Math.floor(r() * side * 1.4) - 300]) });
  return { ...d, at: free };
}

const svgOf = (html: string) => {
  const d = document.createElement('div');
  d.innerHTML = html;
  return d.firstElementChild as SVGSVGElement;
};
type Rect = { x0: number; y0: number; x1: number; y1: number };
const num = (el: Element, a: string) => +(el.getAttribute(a) ?? NaN);
/** a box's outline as drawn (its shape's own numbers: jsdom lays nothing out) */
function boxRect(g: Element): Rect {
  const s = g.querySelector('.sl-shape')!;
  if (s.tagName === 'rect') return { x0: num(s, 'x'), y0: num(s, 'y'), x1: num(s, 'x') + num(s, 'width'), y1: num(s, 'y') + num(s, 'height') };
  if (s.tagName === 'circle') { const [cx, cy, rr] = [num(s, 'cx'), num(s, 'cy'), num(s, 'r')]; return { x0: cx - rr, y0: cy - rr, x1: cx + rr, y1: cy + rr }; }
  // a diamond's corners, or a cylinder's moves from its top-left: the numbers of its path are enough for its extent
  const d = s.getAttribute('d')!;
  if (s.classList.contains('sl-shape') && /^M[-\d.]+,[-\d.]+ L/.test(d)) {
    const p = [...d.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map((m) => [+m[1], +m[2]]);
    return { x0: Math.min(...p.map((q) => q[0])), y0: Math.min(...p.map((q) => q[1])), x1: Math.max(...p.map((q) => q[0])), y1: Math.max(...p.map((q) => q[1])) };
  }
  const [, l, t] = /^M(-?[\d.]+),(-?[\d.]+)/.exec(d)!.map(Number);
  const w = +/a([\d.]+),6/.exec(d)![1] * 2, h = +/v([\d.]+)/.exec(d)![1] + 12;
  return { x0: l, y0: t - 6, x1: l + w, y1: t - 6 + h };
}
/** a line's corners (the rounding's control points stand at them) */
const corners = (p: Element) => [...(p.getAttribute('d') ?? '').matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map((m) => [+m[1], +m[2]] as [number, number]);
const shrink = (r: Rect, k: number): Rect => ({ x0: r.x0 + k, y0: r.y0 + k, x1: r.x1 - k, y1: r.y1 - k });
const crosses = ([x0, y0]: [number, number], [x1, y1]: [number, number], r: Rect) =>
  Math.min(x0, x1) < r.x1 && Math.max(x0, x1) > r.x0 && Math.min(y0, y1) < r.y1 && Math.max(y0, y1) > r.y0;
const overlap = (a: Rect, b: Rect) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));

/** what is wrong with a drawing of `d` */
function wrong(d: Flowchart, svg: SVGSVGElement): string[] {
  const out: string[] = [];
  if (/NaN|undefined/.test(svg.outerHTML)) out.push('NaN or undefined in the drawing');
  const [X, Y, W, H] = svg.getAttribute('viewBox')!.split(' ').map(Number);
  const inside = (x: number, y: number) => x >= X - 0.5 && y >= Y - 0.5 && x <= X + W + 0.5 && y <= Y + H + 0.5;
  const boxes = new Map<string, Rect>();
  for (const g of svg.querySelectorAll('g.node')) boxes.set(/-flowchart-(.+)-0$/.exec(g.id)![1], boxRect(g));
  if (boxes.size !== d.nodes.length) out.push(`${boxes.size} boxes drawn of ${d.nodes.length}`);
  for (const [id, b] of boxes) if (!inside(b.x0, b.y0) || !inside(b.x1, b.y1)) out.push(`box ${id} past the edge`);
  const lines = [...svg.querySelectorAll('path.flowchart-link')];
  if (lines.length !== d.edges.length) out.push(`${lines.length} lines drawn of ${d.edges.length}`);
  lines.forEach((p, i) => {
    const e = d.edges[i];
    if (p.getAttribute('data-id') !== `L_${e.from}_${e.to}_${i}`) out.push(`line ${i} named ${p.getAttribute('data-id')}`);
    const pts = corners(p);
    for (const [x, y] of pts) if (!inside(x, y)) { out.push(`line ${e.from}→${e.to} at ${x},${y} past the edge`); break; }
    // through no box but its own two (its own it may leave and enter, and a loop sits on its one)
    for (const [id, b] of boxes) {
      if (id === e.from || id === e.to || overlap(b, boxes.get(e.from)!) || overlap(b, boxes.get(e.to)!)) continue;
      for (let k = 1; k < pts.length; k++) if (crosses(pts[k - 1], pts[k], shrink(b, 1))) { out.push(`line ${e.from}→${e.to} through box ${id}`); break; }
    }
  });
  for (const c of svg.querySelectorAll('.sl-chip')) {
    const r = { x0: num(c, 'x'), y0: num(c, 'y'), x1: num(c, 'x') + num(c, 'width'), y1: num(c, 'y') + num(c, 'height') };
    const name = c.parentElement!.textContent;
    if (!inside(r.x0, r.y0) || !inside(r.x1, r.y1)) out.push(`label "${name}" past the edge`);
    for (const [id, b] of boxes) if (overlap(r, shrink(b, 1)) > 0) out.push(`label "${name}" over box ${id}`);
  }
  return out;
}

describe('every chart in lanes is drawn whole', () => {
  it('random charts, across and down: inside the drawing, no line through another step, no label over one', () => {
    const fails: string[] = [];
    for (let seed = 1; seed <= 400; seed++) {
      const d = chart(rng(seed));
      const bad = wrong(d, svgOf(laneSvg(d)));
      if (bad.length) fails.push(`seed ${seed} (${d.dir}): ${bad.join('; ')}`);
    }
    expect(fails.slice(0, 15)).toEqual([]);
  });
});

describe('a flowchart without lanes is drawn whole, and a line drawn in moves only what it must', () => {
  it('random charts, across and down: inside the drawing, no line through another step, no label over one', () => {
    const fails: string[] = [];
    for (let seed = 1; seed <= 400; seed++) {
      const d = plainChart(rng(seed));
      const bad = wrong(d, svgOf(laneSvg(d)));
      if (bad.length) fails.push(`seed ${seed} (${d.dir}): ${bad.join('; ')}`);
    }
    expect(fails.slice(0, 15)).toEqual([]);
  });

  const at = (d: Flowchart) => {
    const o: Record<string, string> = {};
    for (const g of svgOf(laneSvg(d)).querySelectorAll('g.node')) { const b = boxRect(g); o[/-flowchart-(.+)-0$/.exec(g.id)![1]] = `${b.x0},${b.y0}`; }
    return o;
  };
  // moved against the rest: the whole drawing shifted (room made at its start) is no step moved
  const moved = (a: Record<string, string>, b: Record<string, string>) => {
    const by = (k: string) => { const [p, q] = [a[k].split(',').map(Number), b[k].split(',').map(Number)]; return `${q[0] - p[0]},${q[1] - p[1]}`; };
    const n = new Map<string, number>();
    for (const k of Object.keys(a)) n.set(by(k), (n.get(by(k)) ?? 0) + 1);
    const most = [...n.entries()].sort((x, y) => y[1] - x[1] || (x[0] === '0,0' ? -1 : 1))[0][0];
    return Object.keys(a).filter((k) => by(k) !== most).sort();
  };

  it('a line between two steps already in their order (or back up the chart) moves no step (mermaid moved all of them)', () => {
    const fails: string[] = [];
    for (let seed = 1; seed <= 300; seed++) {
      const r = rng(seed);
      const d = plainChart(r);
      const before = at(d);
      const ids = d.nodes.map((n) => n.id);
      // a line from a step to one later in the chart's order of steps, which each step's lines in already lead to it
      // from before: it pushes none down; or one back
      // (a line back into its own step stands out from it: room is made for it there)
      const a = ids[Math.floor(r() * ids.length)], b = ids.filter((x) => x !== a)[Math.floor(r() * (ids.length - 1))];
      const after = { ...d, edges: [...d.edges, { from: a, to: b, label: '', line: 'solid' as const }] };
      const svg = svgOf(laneSvg(after));
      const col = (id: string) => { const g = [...svg.querySelectorAll('g.node')].find((x) => x.id.endsWith(`-flowchart-${id}-0`))!; const q = boxRect(g); return d.dir === 'LR' ? q.x0 : q.y0; };
      const colBefore = (id: string) => { const q = before[id].split(',').map(Number); return d.dir === 'LR' ? q[0] : q[1]; };
      if (col(b) !== colBefore(b)) continue; // it pushed its step on: the next case's
      const m = moved(before, at(after));
      if (m.length) fails.push(`seed ${seed} (${d.dir}) ${a}→${b}: ${m.join(', ')} moved`);
    }
    expect(fails.slice(0, 10)).toEqual([]);
  });

  it('a line that puts a step after another moves that step and what follows it, nothing before them', () => {
    const d: Flowchart = { kind: 'flowchart', dir: 'TD', nodes: ['A', 'B', 'C', 'D', 'E', 'F'].map((id) => ({ id, label: id, shape: 'round' as const })),
      edges: [['A', 'B'], ['B', 'C'], ['A', 'D'], ['D', 'E'], ['C', 'F']].map(([from, to]) => ({ from, to, label: '', line: 'solid' as const })) };
    const before = at(d);
    const line = (from: string, to: string) => ({ ...d, edges: [...d.edges, { from, to, label: '', line: 'solid' as const }] });
    expect(moved(before, at(line('E', 'C')))).toEqual(['C', 'F']);
    // B pushed down below E keeps its side: D and E stay beside where it was, not taken into the middle under A
    // (they were, and the line from A to B went round them, the chart's main way now off to one side)
    expect(moved(before, at(line('E', 'B')))).toEqual(['B', 'C', 'F']);
    const pushed = at(line('E', 'B'));
    expect(pushed.B.split(',')[0]).toBe(before.B.split(',')[0]);
    expect(moved(before, at(line('F', 'A')))).toEqual([]);
    expect(moved(before, at(line('B', 'E')))).toEqual([]);
  });

  it('a plain flowchart is drawn by Eve; one with what only mermaid draws (a style, an arrow of its own, a shape) is left to it', () => {
    expect(chartHtml('flowchart TD\n  A[Start] --> B[End]')).toContain('-flowchart-A-0');
    expect(chartHtml('flowchart LR\n  A[Start] --> B[End]')).toContain('-flowchart-B-0');
    expect(chartHtml('flowchart TD\n  A[Start] --> B[End]\n  style A fill:#f9f')).toBeNull();
    expect(chartHtml('flowchart TD\n  A[Start] --o B[End]')).toBeNull();
    expect(chartHtml('flowchart TD\n  A[/Start/] --> B[End]')).toBeNull();
    expect(chartHtml('flowchart RL\n  A[Start] --> B[End]')).toBeNull();
  });
});

/** how much of one line runs along the other (28: they leave and enter their boxes at one spot) */
function alongside(a: [number, number][], b: [number, number][]): number {
  let n = 0;
  for (let i = 1; i < a.length; i++) for (let j = 1; j < b.length; j++) for (const [u, v] of [[0, 1], [1, 0]]) {
    if (Math.abs(a[i][v] - a[i - 1][v]) > 0.01 || Math.abs(b[j][v] - b[j - 1][v]) > 0.01 || Math.abs(a[i][v] - b[j][v]) > 1) continue;
    n += Math.max(0, Math.min(Math.max(a[i][u], a[i - 1][u]), Math.max(b[j][u], b[j - 1][u])) - Math.max(Math.min(a[i][u], a[i - 1][u]), Math.min(b[j][u], b[j - 1][u])));
  }
  return n;
}
describe('a chart drawn by hand is drawn whole', () => {
  it('random charts, boxes anywhere: inside the drawing, no line through another box, no label over one, there and back two lines', () => {
    const fails: string[] = [];
    for (let seed = 1; seed <= 400; seed++) {
      const d = freeChart(rng(seed)), svg = svgOf(freeSvg(freeLayout(d))), bad = wrong(d, svg);
      const [X, Y, W, H] = svg.getAttribute('viewBox')!.split(' ').map(Number);
      const ink = [...svg.querySelectorAll('.sl-ink')];
      if (ink.length !== (d.at as Free).ink.length) bad.push(`${ink.length} strokes drawn`);
      for (const p of ink) for (const [x, y] of corners(p)) if (!p.getAttribute('d')!.includes('l0,0') && (x < X || y < Y || x > X + W || y > Y + H)) bad.push(`a stroke at ${x},${y} past the edge`);
      const lines = [...svg.querySelectorAll('path.flowchart-link')].map(corners);
      d.edges.forEach((e, i) => d.edges.slice(0, i).forEach((f, j) => {
        if ([e.from, e.to].sort().join() === [f.from, f.to].sort().join() && alongside(lines[i], lines[j]) > 28) bad.push(`${e.from}→${e.to} along ${f.from}→${f.to} for ${alongside(lines[i], lines[j])}`);
      }));
      if (bad.length) fails.push(`seed ${seed} (${d.dir}): ${bad.join('; ')}`);
    }
    expect(fails.slice(0, 15)).toEqual([]);
  });
  it('a box moved or resized, a stroke drawn or rubbed out, frame by frame: drawn at each as the note draws it once it is let go, and no other box moved', () => {
    const fails: string[] = [], drawn = (d: Flowchart) => freeSvg(freeLayout(d)).replaceAll(/\bsl\d+(?=["-])/g, 'sl');
    for (let seed = 1; seed <= 60 && !fails.length; seed++) {
      const r = rng(seed), n = (v: number) => Math.floor(r() * v);
      let d = r() < 0.5 ? freeChart(r) : plainChart(r);
      for (let hand = 0; hand < 6; hand++) {
        const id = d.nodes[n(d.nodes.length)].id, was = freeLayout(freed(d)).boxes, to: Pt = [n(500) - 250, n(400) - 200], ink = freeOf(d)?.ink.length ?? 0;
        const by = (k: number): Pt => [to[0] * k, to[1] * k], corner = CORNERS[n(4)], from: Pt = [n(400), n(300)];
        const at: ((k: number) => Gesture)[] = [
          (k) => ({ on: 'move', boxes: [id], ink: ink ? [ink - 1] : [], by: by(k) }),
          (k) => ({ on: 'size', id, corner, by: by(k), keep: seed % 2 > 0 }),
          (k) => ({ on: 'pen', pts: [from, [from[0] + 9.4, from[1] - 3.2], [from[0] + by(k)[0], from[1] + by(k)[1]]], straight: false }),
          (k) => ({ on: 'erase', ink: k < 1 || !ink ? [] : [0] }),
        ];
        const gesture = at[n(at.length)];
        for (const k of [0.4, 0.8, 1]) {
          const now = after(d, gesture(k)), read = fromCode(toCode({ ...now, at: settled(now) })) as Flowchart, told = `seed ${seed}, ${gesture(k).on} ${hand} at ${k}`;
          if (freeOf(now) && drawn(now) !== drawn(read)) fails.push(`${told}: drawn otherwise once written`);
          for (const [other, b] of freeLayout(freed(now)).boxes) if (other !== id && JSON.stringify(b) !== JSON.stringify(was.get(other))) fails.push(`${told}: ${other} moved`);
          if (k === 1) d = now;
        }
      }
    }
    expect(fails).toEqual([]);
  });
});

describe('a diagram walked and drawn in any way ends as it was drawn', () => {
  it('drawn in, stepped → and ←, copied mid-way, put away at any moment: every part shown again, every line with its head', () => {
    vi.useFakeTimers();
    let watching: ((e: { isIntersecting: boolean }[]) => void)[] = [];
    vi.stubGlobal('IntersectionObserver', class { constructor(f: (e: { isIntersecting: boolean }[]) => void) { watching.push(f); } observe() {} disconnect() {} });
    try {
      const fails: string[] = [];
      for (let seed = 1; seed <= 60; seed++) {
        const r = rng(seed);
        // its heads as mermaid's (an attribute) or set on it (a style), as both are met
        const html = laneSvg(chart(r)).replace(/marker-end="([^"]+)"/g, (m, u) => (r() < 0.5 ? m : `style="marker-end: ${u}"`));
        const ready = (svg: SVGSVGElement) => {
          for (const el of svg.querySelectorAll('path, g')) Object.assign(el, { animate: () => {
            const a = Object.assign(new EventTarget(), { finished: new Promise(() => {}), cancel: () => a.dispatchEvent(new Event('cancel')) });
            return a;
          } });
          for (const p of svg.querySelectorAll('path.flowchart-link')) Object.assign(p, { getTotalLength: () => 100 });
          return svg;
        };
        const at = (svg: SVGSVGElement) => [...svg.querySelectorAll<SVGElement>('g.node, g.edgeLabel, path.flowchart-link')]
          .map((el) => `${el.style.opacity}|${el.style.markerEnd}|${el.getAttribute('marker-end') ?? ''}|${el.classList.contains(DRAWING) ? 'headless' : ''}`);
        let svg = ready(svgOf(html));
        const start = at(svg);
        let walk = stepper(svg), stop = () => {};
        const turns: string[] = [];
        for (let k = 0; k < 12; k++) {
          const t = r();
          if (t < 0.15) { watching = []; stop = drawIn(svg); for (const f of watching) f([{ isIntersecting: true }]); turns.push('draw in'); }
          else if (t < 0.25) { stop(); turns.push('put away'); }
          else if (t < 0.35) { svg = ready(svg.cloneNode(true) as SVGSVGElement); walk = stepper(svg); turns.push('copied'); }
          else if (t < 0.55) { const ms = Math.floor(r() * 900); vi.advanceTimersByTime(ms); turns.push(`${ms}ms`); }
          else if (walk.count) { const s = Math.floor(r() * walk.count); walk.show(s); turns.push(`show ${s}`); }
        }
        // the end of the walk, then time for all of it to land
        if (walk.count) walk.show(walk.count - 1);
        stop();
        vi.advanceTimersByTime(5000);
        const end = at(svg);
        const off = end.map((s, i) => (s === start[i] ? '' : `${i}: ${start[i]} → ${s}`)).filter(Boolean);
        if (off.length) fails.push(`seed ${seed} [${turns.join(', ')}]: ${off.slice(0, 3).join('; ')}`);
      }
      expect(fails.slice(0, 10)).toEqual([]);
    } finally { vi.useRealTimers(); vi.unstubAllGlobals(); }
  });
});
