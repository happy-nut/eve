import type { Flowchart, FlowEdge, FlowNode, Free, Pt, Stroke } from './diagram';
import { freshId } from './diagram';
import { around, clearOf, freed, reachOf, standing } from './free';
import type { Rect } from './routes';

/** steps and strokes copied from a flowchart, with the lines between those steps. `placed`: where they stood, from a
 *  chart whose boxes can be put anywhere */
export interface Clip { nodes: FlowNode[]; edges: FlowEdge[]; placed?: { boxes: Free['boxes']; ink: Stroke[]; reach: Rect } }

/** `loose`: the chart's boxes can be put anywhere */
export function copied(d: Flowchart, { nodes, ink }: { nodes: string[]; ink: number[] }, loose: boolean): Clip {
  const clip: Clip = { nodes: d.nodes.filter((n) => nodes.includes(n.id)), edges: d.edges.filter((e) => nodes.includes(e.from) && nodes.includes(e.to)) };
  if (loose) {
    const f = freed(d), at = standing(f), strokes = f.at.ink.filter((_, i) => ink.includes(i));
    const boxes = Object.fromEntries(clip.nodes.map((n) => [n.id, f.at.boxes[n.id]]));
    clip.placed = { boxes, ink: strokes, reach: around([...clip.nodes.map((n) => at.get(n.id)!), ...strokes.map((s) => reachOf(s.pts))]) };
  }
  return structuredClone(clip);
}

/** the copied things as text for anywhere else: the words in them, a step a line */
export const wordsOf = (clip: Clip) => clip.nodes.map((n) => n.label).join('\n');

/** the chart with the copied things in it once more, under ids of their own, and which they are. Where boxes can be put
 *  anywhere they stand as they stood to one another, all together in the nearest room to where they were copied */
export function pasted(d: Flowchart, clip: Clip, loose: boolean): { chart: Flowchart; nodes: string[]; ink: number[] } {
  const { nodes, edges, placed } = structuredClone(clip), ids = new Map<string, string>(), all = [...d.nodes];
  for (const n of nodes) {
    const id = freshId('n', all), lane = d.lanes?.length ? (d.lanes.find((l) => l.id === n.lane) ?? d.lanes[0]).id : undefined;
    ids.set(n.id, id);
    const { lane: _, ...step } = n;
    if (loose) { delete step.raw; delete step.mermaidClass; } // looks only mermaid draws would hand it the whole chart
    all.push({ ...step, id, ...(lane ? { lane } : {}) });
  }
  const lines = edges.map((e) => ({ ...e, from: ids.get(e.from)!, to: ids.get(e.to)! }));
  if (loose) for (const e of lines) delete e.writtenArrow;
  const whole = { ...d, nodes: all, edges: [...d.edges, ...lines] }, added = [...ids.values()];
  if (!loose || !placed) return { chart: whole, nodes: added, ink: [] };
  const f = freed(d), { reach } = placed;
  const room = clearOf(reach, [...standing(f).values(), ...f.at.ink.map((s) => reachOf(s.pts))]);
  const [x, y] = [Math.round(room.x - reach.x), Math.round(room.y - reach.y)];
  const boxes = Object.fromEntries(Object.entries(placed.boxes).map(([id, s]) => [ids.get(id)!, { ...s, x: s.x + x, y: s.y + y }]));
  const ink = placed.ink.map((s) => ({ ...s, pts: s.pts.map(([a, b]): Pt => [a + x, b + y]) }));
  return {
    chart: { ...whole, at: { boxes: { ...f.at.boxes, ...boxes }, ink: [...f.at.ink, ...ink] } },
    nodes: added, ink: ink.map((_, i) => f.at.ink.length + i),
  };
}
