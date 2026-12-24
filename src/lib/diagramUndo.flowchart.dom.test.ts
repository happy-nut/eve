// The ↶ and ↷ walks (diagramUndo.harness.ts) for a flowchart: its boxes and lines, and lanes made from the dock.
import { vi } from 'vitest';
import { undoWalks } from './diagramUndo.harness';
import { toCode, type Flowchart } from './diagram';

const drawn = vi.hoisted(() => ({ code: '' }));
vi.mock('./mermaid', async (orig) => {
  const real = await orig<typeof import('./mermaid')>();
  return { ...real, renderMermaid: (code: string) => { drawn.code = code; return real.renderMermaid(code); } };
});
// a chart by hand is drawn at once, by no `renderMermaid`
vi.mock('./free', async (orig) => {
  const real = await orig<typeof import('./free')>();
  return { ...real, freeLayout: (d: Flowchart) => { drawn.code = toCode({ ...d, at: real.settled(d) }); return real.freeLayout(d); } };
});

undoWalks('flowchart', {
  'a flowchart': 'flowchart LR\n  n1("Start") --> n2("Ready?")\n  n2 --> n3("Done")',
  'one drawn freely': `flowchart LR
  n1("Start")
  %% eve:box n1 c0 40,60 96,42
  n2{"Ready?"}
  %% eve:box n2 c1 220,40 128,68
  n3("Done")
  %% eve:box n3 460,60
  n1 --> n2
  n2 -->|"yes"| n3
  %% eve:pen 40,160 20,10 20,-12`,
}, drawn);
