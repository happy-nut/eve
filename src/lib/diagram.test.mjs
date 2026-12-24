import assert from 'node:assert/strict';
import { KINDS, starter, toCode, fromCode, swimlaneStarter, whyCode, isEmpty, ganttDates } from './diagram.ts';
import { laneSvg } from './lanes.ts';

// every kind's starter: written, read back the same, written again the same
for (const { kind } of KINDS) {
  const d = starter(kind, '2026-10-08');
  const code = toCode(d);
  assert.deepEqual(fromCode(code), d, kind);
  assert.equal(toCode(fromCode(code)), code, kind);
}

// labels holding what the code uses for itself come back as they were
const tricky = 'a "quote" : colon; semi # hash (paren) [br] {c}';
const flow = { kind: 'flowchart', dir: 'TD', nodes: [{ id: 'n1', label: tricky, shape: 'round' }, { id: 'n2', label: 'b', shape: 'db' }],
  edges: [{ from: 'n1', to: 'n2', label: tricky, line: 'thick' }] };
assert.deepEqual(fromCode(toCode(flow)), flow);
const seq = { kind: 'sequence', numbered: true, people: [{ id: 'p1', name: 'Ann Lee; #1', actor: true }, { id: 'p2', name: 'B', actor: false }],
  steps: [{ from: 'p1', to: 'p2', text: tricky, reply: false }] };
assert.deepEqual(fromCode(toCode(seq)), seq);
const pie = { kind: 'pie', title: 'T', showData: true, slices: [{ label: tricky, value: 1.5 }] };
assert.deepEqual(fromCode(toCode(pie)), pie);
const time = { kind: 'timeline', title: 'x: y', periods: [{ label: '10:30', events: ['a: b', 'c'] }] };
assert.deepEqual(fromCode(toCode(time)), time);
const mind = { kind: 'mindmap', root: 'R (x)', items: [{ text: 'f(x) = [1]', depth: 1 }, { text: 'g', depth: 2 }, { text: 'h', depth: 2 }, { text: 'i', depth: 1 }] };
assert.deepEqual(fromCode(toCode(mind)), mind);
const gantt = { kind: 'gantt', title: 'G', sections: [{ name: 'S', tasks: [{ name: 'a: b', start: '2026-01-02', days: 3 }] }] };
assert.deepEqual(fromCode(toCode(gantt)), gantt);

// mind map: a branch two steps deeper than the one above is written one step deeper
assert.match(toCode({ kind: 'mindmap', root: 'R', items: [{ text: 'a', depth: 1 }, { text: 'b', depth: 3 }] }), /\n    a\n      b$/);

// hand-written flowcharts the builder can show
const hand = fromCode('flowchart LR\n  A[Start] --> B{Choice}\n  B -->|yes| C[Done]\n  B -.-> A');
assert.deepEqual(hand.nodes.map((n) => [n.id, n.label, n.shape]), [['A', 'Start', 'box'], ['B', 'Choice', 'diamond'], ['C', 'Done', 'box']]);
assert.deepEqual(hand.edges.map((e) => [e.from, e.to, e.label, e.line]), [['A', 'B', '', 'solid'], ['B', 'C', 'yes', 'solid'], ['B', 'A', '', 'dotted']]);
assert.equal(fromCode('graph TD\n  A --> B').dir, 'TD');

// what it cannot show is left to the code
for (const code of [
  'sequenceDiagram\n  box Aqua Team\n  participant A\n  end\n  A->>B: x',
  'journey\n  title Day',
  'mindmap\n  root((R))\n    A[Square]\n    ::icon(fa fa-book)',
  'gantt\n  dateFormat DD-MM-YYYY\n  a : 01-02-2026, 3d',
]) assert.equal(fromCode(code), null, code);

console.log('diagram ok');

// a mind map's shapes and a timeline's sections are the rows' own now
{
  const m = fromCode('mindmap\n  root)Big(\n    A[Square]\n      b((Round))\n    {{Hex}}\n    plain');
  assert.equal(m.rootShape, 'cloud');
  assert.deepEqual(m.items.map((b) => [b.text, b.depth, b.shape ?? 'plain']), [['Square', 1, 'square'], ['Round', 2, 'circle'], ['Hex', 1, 'hexagon'], ['plain', 1, 'plain']]);
  assert.deepEqual(fromCode(toCode(m)), m);
  const t = fromCode('timeline\n  title T\n  section 창업기\n    2020 : 시작\n    2021 : 첫 고객\n  section 성장기\n    2023 : 상장');
  assert.deepEqual(t.periods.map((p) => [p.section ?? '', p.label]), [['창업기', '2020'], ['', '2021'], ['성장기', '2023']]);
  assert.deepEqual(fromCode(toCode(t)), t);
  console.log('shapes and sections ok');
}

// ---- found in the bug hunt ----
// a task or a period named like a setting ("title …", "Section …") is not taken for one
{
  const g = { kind: 'gantt', title: '', sections: [{ name: 'S', tasks: [{ name: 'title search', start: '2024-01-01', days: 3 }, { name: 'Section review', start: '2024-01-04', days: 2 }] }] };
  assert.deepEqual(fromCode(toCode(g)), g);
  const t = { kind: 'timeline', title: '', periods: [{ label: 'title deed', events: ['signed'] }, { label: 'section x', events: [] }] };
  assert.deepEqual(fromCode(toCode(t)), t);
}
// a colon inside an event (a time, a URL) is not where it ends
assert.deepEqual(fromCode('timeline\n  2020 : meeting at 10:30 : see https://x.com').periods[0].events, ['meeting at 10:30', 'see https://x.com']);
// named entities read as mermaid reads them; one the forms do not know leaves the code alone
assert.equal(fromCode('flowchart LR\n  A["Tom #amp; Jerry"] --> B').nodes[0].label, 'Tom & Jerry');
assert.equal(fromCode('pie\n  "R#amp;D" : 1').slices[0].label, 'R&D');
assert.equal(fromCode('flowchart LR\n  A["#copy; 2026"] --> B'), null);
// parallelograms and trapezoids are shapes the chart cannot keep
assert.equal(fromCode('flowchart LR\n  A["/path/"] --> B').nodes[0].label, '/path/');
// a mind map's class or icon line is not a branch
assert.equal(fromCode('mindmap\n  root((x))\n    A\n    :::urgent large'), null);
// days that are not days, and spans past a century
assert.equal(fromCode('gantt\n  section A\n    T : 2024-13-01, 2d'), null);
assert.equal(fromCode('gantt\n  section A\n    T : 2024-02-30, 2d'), null);
assert.equal(fromCode('gantt\n  section A\n    T : 2024-01-01, 100000000d'), null);
// a pie value that is not a number
assert.equal(fromCode('pie\n  "x" : 1.2.3'), null);
assert.equal(fromCode('pie\n  "x" : .'), null);
assert.match(toCode({ kind: 'pie', title: '', showData: false, slices: [{ label: 'x', value: 1e29 }] }), /: 1000000000000000$/);
// a pie's title is read like every other
assert.equal(fromCode('pie title A #35; B\n  "x" : 1').title, 'A # B');
assert.deepEqual(fromCode(toCode({ kind: 'pie', title: 'A # B; C', showData: false, slices: [{ label: 'x', value: 1 }] })).title, 'A # B; C');

console.log('diagram hunt ok');

// ---- swimlanes: subgraphs as lanes ----
{
  const d = swimlaneStarter();
  const code = toCode(d);
  assert.deepEqual(fromCode(code), d, 'the swimlane starter reads back as written');
  assert.equal(toCode(fromCode(code)), code);
  assert.match(code, /subgraph L1\["Customer"\]\n {4}direction TD\n {4}n1\(\["Order"\]\)\n {4}n6\(\["Receive"\]\)\n {2}end/);
  // written by hand: a lane named by its id, by [Text] or ["Text"]; a box first named outside, then inside a lane
  const hand = fromCode('flowchart LR\n  a --> b\n  subgraph ops[Operations]\n    b\n    c\n  end\n  subgraph qa\n    direction TB\n    d\n  end\n  c --> d');
  assert.deepEqual(hand.lanes, [{ id: 'ops', label: 'Operations' }, { id: 'qa', label: 'qa' }]);
  assert.deepEqual(hand.nodes.map((n) => [n.id, n.lane]), [['a', undefined], ['b', 'ops'], ['c', 'ops'], ['d', 'qa']]);
  // more than lanes: kept as code
  assert.equal(fromCode('flowchart LR\n  subgraph a\n    subgraph b\n      x\n    end\n  end'), null, 'a lane in a lane');
  assert.equal(fromCode('flowchart LR\n  subgraph a\n    x'), null, 'a lane never closed');
  // a line from one lane to another is mermaid's to draw: read as lanes it was two boxes named after them
  assert.equal(fromCode('flowchart TB\n  subgraph Lane1["A"]\n    x --> y\n  end\n  subgraph Lane2["B"]\n    z\n  end\n  Lane1 -.->|meta| Lane2'), null, 'a line between lanes');
  assert.equal(fromCode('flowchart TB\n  subgraph Lane1["A"]\n    x\n  end\n  x --> Lane1'), null, 'a line into a lane');
  assert.equal(fromCode('flowchart LR\n  x\n  end'), null, 'an end with no lane');
  assert.equal(fromCode('flowchart LR\n  direction TB\n  x'), null, 'a direction outside a lane');
  // drawn: a lane per subgraph (and one for the boxes in none), every box, every line, in the chart's order
  const svg = laneSvg(hand);
  assert.equal((svg.match(/<g class="lane /g) ?? []).length, 3);
  assert.deepEqual([...svg.matchAll(/-flowchart-([a-z]+)-0"/g)].map((m) => m[1]).sort(), ['a', 'b', 'c', 'd']);
  assert.equal((svg.match(/class="flowchart-link/g) ?? []).length, hand.edges.length);
  // a loop, a line to itself and a lane with nothing in it draw without trouble
  const odd = laneSvg({ kind: 'flowchart', dir: 'TD', lanes: [{ id: 'A', label: 'A <&> "B"' }, { id: 'E', label: '' }], nodes: [{ id: 'x', label: 'x', shape: 'circle', lane: 'A' }, { id: 'y', label: 'y', shape: 'db', lane: 'A' }], edges: [{ from: 'x', to: 'y', label: '', line: 'solid' }, { from: 'y', to: 'x', label: 'again', line: 'dotted' }, { from: 'y', to: 'y', label: '', line: 'thick' }] });
  assert.ok(!/NaN|undefined/.test(odd), 'no NaN in the drawing');
  assert.match(odd, /A &#60;&#38;&#62; &#34;B&#34;/, 'a lane name is text, not markup');
  // every line of words set on its middle by its own dy: WebKit took no dominant-baseline for a tspan with a y of its
  // own, and drew a step's words half a line high in its box
  assert.ok(!/dominant-baseline/.test(svg), 'no dominant-baseline for WebKit to drop');
  assert.equal((svg.match(/<tspan /g) ?? []).length, (svg.match(/<tspan dy="0\.35em"/g) ?? []).length, 'each line on its middle');
}
// a line back up the chart runs round the boxes, and its label stands on it there: inside the drawing, not cut off at its
// edge (down the page a two-line label stood half outside the right edge, its middle words gone)
for (const dir of ['LR', 'TD']) {
  const long = '10. 위반 보고 (+오탐 제보 채널) and a little more said about it';
  const svg = laneSvg({ kind: 'flowchart', dir, lanes: [{ id: 'S', label: 'Service' }, { id: 'D', label: 'Defense' }],
    nodes: [{ id: 'a', label: 'DTO', shape: 'rect', lane: 'S' }, { id: 'b', label: 'Weave', shape: 'rect', lane: 'S' }, { id: 'c', label: 'SonarQube static analysis', shape: 'rect', lane: 'D' }],
    edges: [{ from: 'a', to: 'b', label: '', line: 'solid' }, { from: 'b', to: 'c', label: 'scan', line: 'solid' }, { from: 'c', to: 'a', label: long, line: 'solid' }, { from: 'c', to: 'b', label: long, line: 'dotted' }] });
  const [, , W, H] = /viewBox="([\d. ]+)"/.exec(svg)[1].split(' ').map(Number);
  for (const [, x, y, w, h] of svg.matchAll(/class="sl-chip" x="([-\d.]+)" y="([-\d.]+)" width="([\d.]+)" height="([\d.]+)"/g))
    assert.ok(+x >= 0 && +y >= 0 && +x + +w <= W && +y + +h <= H, `${dir}: a label at ${x},${y} ${w}×${h} inside the ${W}×${H} drawing`);
}
// a line back into its own step, in the first lane, loops inside the drawing with its label whole (it went 16 past the
// top edge, its label cut off); and a line past the next step goes round it, not through it
for (const dir of ['LR', 'TD']) {
  const svg = laneSvg({ kind: 'flowchart', dir, lanes: [{ id: 'A', label: 'A' }, { id: 'B', label: 'B' }],
    nodes: [{ id: 'a', label: 'Start', shape: 'rect', lane: 'A' }, { id: 'b', label: 'Middle', shape: 'rect', lane: 'A' }, { id: 'c', label: 'End', shape: 'rect', lane: 'A' }, { id: 'z', label: 'Other', shape: 'rect', lane: 'B' }],
    edges: [{ from: 'a', to: 'a', label: 'retry', line: 'solid' }, { from: 'a', to: 'b', label: '', line: 'solid' }, { from: 'b', to: 'c', label: '', line: 'solid' }, { from: 'a', to: 'c', label: 'skip', line: 'dotted' }, { from: 'c', to: 'z', label: '', line: 'solid' }] });
  const [, , W, H] = /viewBox="([\d. ]+)"/.exec(svg)[1].split(' ').map(Number);
  const pts = (id) => [...new RegExp(`data-id="L_${id}" d="([^"]+)"`).exec(svg)[1].matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map((m) => [+m[1], +m[2]]);
  for (const [x, y] of pts('a_a_0')) assert.ok(x >= 0 && y >= 0 && x <= W && y <= H, `${dir}: the loop at ${x},${y} inside the ${W}×${H} drawing`);
  for (const [, x, y, w, h] of svg.matchAll(/class="sl-chip" x="([-\d.]+)" y="([-\d.]+)" width="([\d.]+)" height="([\d.]+)"/g))
    assert.ok(+x >= 0 && +y >= 0 && +x + +w <= W && +y + +h <= H, `${dir}: a label at ${x},${y} inside the drawing`);
  const [, bx, by, bw, bh] = /-flowchart-b-0"><rect class="sl-shape" x="([-\d.]+)" y="([-\d.]+)" width="([\d.]+)" height="([\d.]+)"/.exec(svg).map(Number);
  const p = pts('a_c_3');
  for (let k = 1; k < p.length; k++) {
    const [[x0, y0], [x1, y1]] = [p[k - 1], p[k]];
    const cuts = Math.min(x0, x1) < bx + bw && Math.max(x0, x1) > bx && Math.min(y0, y1) < by + bh && Math.max(y0, y1) > by;
    assert.ok(!cuts, `${dir}: the line past Middle runs through it (${x0},${y0} → ${x1},${y1})`);
  }
}
console.log('swimlanes ok');

// why a diagram opens as its code: the line the editor cannot show, or the kind it has no form for
assert.equal(whyCode('flowchart LR\n  A --> B'), null);
assert.equal(whyCode('sequenceDiagram\n  A->>B: hi\n  Note over A: n'), null);
assert.deepEqual(whyCode('mindmap\n  root((R))\n    A\n    B[Square]\n    ::icon(fa fa-book)'), { line: '::icon(fa fa-book)' });
assert.deepEqual(whyCode('journey\n  title Day'), { kind: 'journey' });
console.log('why code ok');

// a chart with its last part deleted is empty (Done takes the block away); no starter is
for (const { kind } of KINDS) assert.equal(isEmpty(starter(kind, '2026-10-08')), false, kind);
assert.equal(isEmpty({ kind: 'flowchart', dir: 'LR', nodes: [], edges: [] }), true);
assert.equal(isEmpty({ kind: 'gantt', title: '', sections: [{ name: 'A', tasks: [] }] }), true);
assert.equal(isEmpty(fromCode('flowchart LR')), true);
console.log('empty ok');

// a line's label (and a box's) over two lines: written as mermaid's <br>, read back as the break it was
{
  const d = starter('flowchart');
  d.edges[1].label = 'when the order\nis paid';
  d.nodes[0].label = 'Start\nhere';
  const code = toCode(d);
  assert.match(code, /\|"when the order<br>is paid"\|/);
  assert.match(code, /"Start<br>here"/);
  const back = fromCode(code);
  assert.equal(back.edges[1].label, 'when the order\nis paid');
  assert.equal(back.nodes[0].label, 'Start\nhere');
  assert.equal(toCode(back), code);
}

// ---- a flowchart pasted in, as other apps (Notion, GitHub, a chat) write it: drawn and edited as any other ----
{
  const code = [
    '%%{init: {"theme": "neutral"}}%%',
    'graph LR',
    '  %% where it starts',
    '  시작([주문]) --> 결제{결제됐나?}',
    '  결제 -- 예 --> 포장[[포장]] --> 배송[/배송/]',
    '  결제 -.->|아니오| 시작',
    '  A & B --> C:::hot; C --- D',
    '  D --o E',
    '  E <--> F',
    '  subgraph 물류 팀',
    '    포장',
    '  end',
    '  classDef hot fill:#f96',
    '  style A fill:#9f9',
    '  linkStyle 0 stroke:#f00',
    '  click A "https://example.com"',
  ].join('\n');
  const d = fromCode(code);
  assert.ok(d, 'read');
  assert.equal(d.dir, 'LR');
  assert.deepEqual(d.edges.map((e) => [e.from, e.to, e.label, e.line, e.writtenArrow ?? '']), [
    ['시작', '결제', '', 'solid', ''], ['결제', '포장', '예', 'solid', ''], ['포장', '배송', '', 'solid', ''], ['결제', '시작', '아니오', 'dotted', ''],
    ['A', 'C', '', 'solid', ''], ['B', 'C', '', 'solid', ''], ['C', 'D', '', 'solid', '---'], ['D', 'E', '', 'solid', '--o'], ['E', 'F', '', 'solid', '<-->'],
  ]);
  assert.deepEqual(d.nodes.find((n) => n.id === '포장').raw, { open: '[[', close: ']]', as: 'box' });
  assert.deepEqual(d.nodes.find((n) => n.id === '배송').raw, { open: '[/', close: '/]', as: 'box' });
  assert.equal(d.nodes.find((n) => n.id === 'C').mermaidClass, 'hot');
  assert.equal(d.lanes[0].label, '물류 팀');
  // written back: what it showed as it was, what it could not show kept, and read again the same
  const out = toCode(d);
  for (const kept of ['%%{init: {"theme": "neutral"}}%%', '%% where it starts', 'classDef hot fill:#f96', 'style A fill:#9f9', 'linkStyle 0 stroke:#f00', 'click A "https://example.com"', 'C --- D', 'D --o E', 'E <--> F', '포장[["포장"]]', '배송[/"배송"/]', ':::hot']) assert.ok(out.includes(kept), `${kept} kept in\n${out}`);
  assert.equal(toCode(fromCode(out)), out, 'written once, it reads and writes the same');
  // a line's style changed in the editor: written as the forms write it
  d.edges[6].line = 'dotted';
  assert.match(toCode(d), /C -\.-> D/);
  console.log('pasted flowchart ok');
}

// ---- pasted in as other apps write them, read into the forms; what they cannot show kept where it was ----
/** read, written, read again the same, and every line it had still in it (written in the forms' spelling) */
function settles(code, kind) {
  const d = fromCode(code);
  assert.ok(d, `${kind} reads`);
  assert.equal(d.kind, kind);
  // written once in the forms' spelling (a state with a line of its own first), it reads and writes the same from then on
  const out = toCode(d), again = fromCode(out);
  assert.equal(toCode(again), out, `${kind}: written, it reads and writes the same\n${out}`);
  assert.deepEqual(fromCode(toCode(again)), again, kind);
  // the same parts, if not in the same order (one written with a line of its own comes first; a state diagram's lines
  // inside a state of states, in it)
  const parts = (x) => ({ ...x, ...Object.fromEntries(['states', 'tables', 'classes'].filter((k) => x[k]).map((k) => [k, [...x[k]].sort((a, b) => a.id.localeCompare(b.id))])),
    ...(x.kind === 'state' ? { links: [...x.links].map((l) => JSON.stringify(l)).sort() } : {}) });
  assert.deepEqual(parts(again), parts(d), `${kind}: nothing lost`);
  return [d, out];
}
{
  const [d, out] = settles([
    'sequenceDiagram',
    '  %% a comment',
    '  autonumber',
    '  actor 사용자',
    '  participant 앱 as 모바일 앱',
    '  사용자->>+앱: 로그인',
    '  loop 세 번까지',
    '    앱->>서버: 확인',
    '    서버--x앱: 실패',
    '  end',
    '  alt 성공',
    '    앱-->>-사용자: 토큰',
    '  else 실패',
    '    앱-)사용자: 알림',
    '  end',
    '  Note over 앱,서버: 암호화',
    '  Note right of 사용자: 기다림',
    '  activate 서버',
    '  rect rgb(240, 240, 255)',
    '    앱->사용자: 끝',
    '  end',
  ].join('\n'), 'sequence');
  assert.deepEqual(d.people.map((p) => [p.id, p.name, p.actor]), [['사용자', '사용자', true], ['앱', '모바일 앱', false], ['서버', '서버', false]]);
  assert.deepEqual(d.steps[0], { raw: '%% a comment' });
  assert.deepEqual(d.steps[1], { from: '사용자', to: '앱', text: '로그인', reply: false, activation: 'start' });
  assert.deepEqual(d.steps[2], { block: 'loop', text: '세 번까지' });
  assert.deepEqual(d.steps[4], { from: '서버', to: '앱', text: '실패', reply: true, writtenArrow: '--x' });
  assert.deepEqual(d.steps.find((m) => m.note === 'over'), { note: 'over', who: ['앱', '서버'], text: '암호화' });
  assert.deepEqual(d.steps.find((m) => m.raw === 'activate 서버'), { raw: 'activate 서버' });
  for (const kept of ['  %% a comment', '사용자->>+앱: 로그인', '  loop 세 번까지\n    앱->>서버: 확인', '서버--x앱: 실패', '  else 실패\n    앱-)사용자: 알림', 'Note over 앱,서버: 암호화', 'Note right of 사용자: 기다림', 'activate 서버', 'rect rgb(240, 240, 255)', '앱->사용자: 끝']) assert.ok(out.includes(kept), `${kept} in\n${out}`);
  // an arrow of its own turned into a reply: the forms' reply arrow
  d.steps[4].reply = false;
  assert.match(toCode(d), /서버->>앱: 실패/);
  console.log('pasted sequence ok');
}
{
  const [d, out] = settles([
    'gantt',
    '  title 출시',
    '  dateFormat YYYY-MM-DD',
    '  excludes weekends',
    '  section 개발',
    '    설계 :done, a1, 2026-01-05, 3d',
    '    구현 :crit, active, a2, after a1, 2w',
    '    리뷰 : 2d',
    '    마감 :milestone, m1, after a2, 0d',
    '  section 끝',
    '    배포 : 2026-02-01, 2026-02-04',
  ].join('\n'), 'gantt');
  const tasks = d.sections.flatMap((s) => s.tasks);
  assert.deepEqual(tasks[0], { name: '설계', start: '2026-01-05', days: 3, id: 'a1', tags: ['done'] });
  assert.deepEqual(tasks[1], { name: '구현', start: '', days: 14, id: 'a2', tags: ['crit', 'active'], after: { ids: ['a1'] } });
  assert.deepEqual(tasks[2], { name: '리뷰', start: '', days: 2, after: { prev: true } });
  assert.equal(tasks[4].days, 3, 'an end date is a length');
  assert.equal(d.skipWeekends, true); assert.equal(d.keptLines, undefined); // a box to tick, not a kept line too
  assert.ok(out.includes('excludes weekends'), out);
  assert.ok(out.includes('구현 : crit, active, a2, after a1, 14d'), out);
  assert.ok(out.includes('리뷰 : 2d'), out);
  // drawn where mermaid puts them: after a task when it ends, after the one before when that ends; weekends skipped, a
  // task's days are weekdays (two weeks from Thursday the 8th are 14 weekdays, to the 27th)
  const at = [...ganttDates(d).values()].map((x) => x.start);
  assert.deepEqual(at.slice(0, 4), ['2026-01-05', '2026-01-08', '2026-01-28', '2026-01-28']);
  console.log('pasted gantt ok');
}
{
  const [d, out] = settles([
    'classDiagram',
    '  direction LR',
    '  class 동물 {',
    '    <<abstract>>',
    '    +String 이름',
    '    +먹다() void',
    '  }',
    '  class 개',
    '  class Cat["고양이"]',
    '  Cat : +야옹()',
    '  동물 <|-- 개',
    '  동물 <|-- Cat',
    '  주인 "1" --> "*" 개 : 산책시킨다',
    '  List~int~ o-- 개',
    '  note for 개 "충성스럽다"',
    '  namespace 집 {',
    '    class 방',
    '  }',
    '  classDef hot fill:#f96',
  ].join('\n'), 'class');
  assert.equal(d.dir, 'LR');
  assert.deepEqual(d.classes.map((c) => [c.id, c.name, c.members.length]), [['동물', '동물', 3], ['개', '개', 0], ['Cat', '고양이', 1], ['주인', '주인', 0], ['List~int~', 'List~int~', 0]]);
  assert.deepEqual(d.links[2], { from: '주인', to: '개', arrow: '-->', label: '산책시킨다', fromCard: '1', toCard: '*' });
  assert.deepEqual(d.keptLines, ['note for 개 "충성스럽다"', 'namespace 집 {\n  class 방\n}', 'classDef hot fill:#f96']);
  for (const kept of ['class 개\n', 'class Cat["고양이"]', 'Cat : +야옹()', '주인 "1" --> "*" 개 : 산책시킨다', 'note for 개', 'classDef hot']) assert.ok(out.includes(kept), `${kept} in\n${out}`);
  console.log('pasted class ok');
}
{
  const [d, out] = settles([
    'stateDiagram-v2',
    '  [*] --> 대기',
    '  state "처리 중" as 처리',
    '  대기 --> 처리 : 요청',
    '  처리 : 서버가 일한다',
    '  state 검토 {',
    '    [*] --> 1차',
    '    1차 --> [*]',
    '  }',
    '  처리 --> 검토',
    '  검토 --> [*]',
    '  note right of 처리',
    '    오래 걸릴 수 있다',
    '  end note',
    '  state 분기 <<choice>>',
  ].join('\n'), 'state');
  // a state of states, a choice: rows of their own; a note over lines of its own kept as written
  assert.deepEqual(d.states.map((s) => [s.id, s.name, s.desc, s.parent ?? '', s.kind ?? '']), [['대기', '대기', '', '', ''], ['처리', '처리 중', '서버가 일한다', '', ''], ['검토', '검토', '', '', ''], ['1차', '1차', '', '검토', ''], ['분기', '분기', '', '', 'choice']]);
  assert.deepEqual(d.links.map((l) => [l.from, l.to, l.label]), [['[*]', '대기', ''], ['대기', '처리', '요청'], ['[*]', '1차', ''], ['1차', '[*]', ''], ['처리', '검토', ''], ['검토', '[*]', '']]);
  assert.equal(d.keptLines.length, 1);
  for (const kept of ['state "처리 중" as 처리', '처리 : 서버가 일한다', '  state 검토 {\n    [*] --> 1차', 'end note', 'state 분기 <<choice>>']) assert.ok(out.includes(kept), `${kept} in\n${out}`);
  console.log('pasted state ok');
}
{
  // states inside states inside states, a fork and a join, a note on a line: each a row, written back in place
  const [d, out] = settles([
    'stateDiagram-v2',
    '  [*] --> 주문',
    '  state 주문 {',
    '    [*] --> 결제',
    '    state 결제 {',
    '      [*] --> 카드',
    '    }',
    '    결제 --> [*]',
    '  }',
    '  state 갈래 <<fork>>',
    '  state 모임 <<join>>',
    '  주문 --> 갈래',
    '  note left of 주문 : 고객이 시작',
  ].join('\n'), 'state');
  assert.deepEqual(d.states.map((s) => [s.id, s.parent ?? '', s.kind ?? '']), [['주문', '', ''], ['결제', '주문', ''], ['카드', '결제', ''], ['갈래', '', 'fork'], ['모임', '', 'join']]);
  assert.deepEqual(d.states[0].note, { side: 'left', text: '고객이 시작' });
  assert.equal(d.keptLines, undefined);
  assert.match(out, /state 주문 \{\n {4}state 결제 \{\n {6}\[\*\] --> 카드\n {4}\}\n {4}\[\*\] --> 결제\n {4}결제 --> \[\*\]\n {2}\}/);
  // a state moved out of the one it was in: its lines go with it
  d.states[2].parent = undefined;
  assert.match(toCode(d), /\n {2}\[\*\] --> 카드/);
  // a state put inside itself, through another: drawn at the top, not lost
  d.states[0].parent = '결제';
  assert.deepEqual(fromCode(toCode(d)).states.map((s) => s.id).sort(), ['갈래', '결제', '모임', '주문', '카드'].sort());
  // a description drawn with the state's name, not in its place
  assert.match(toCode({ kind: 'state', v2: true, states: [{ id: '대기', name: '대기', desc: '결제 전' }], links: [] }), /state "대기" as 대기\n {2}대기 : 결제 전/);
  console.log('nested state ok');
}
{
  const [d, out] = settles([
    'erDiagram',
    '  CUSTOMER ||--o{ ORDER : places',
    '  ORDER ||--|{ LINE-ITEM : "contains many"',
    '  CUSTOMER }|..|{ DELIVERY-ADDRESS : uses',
    '  CUSTOMER {',
    '    string name "고객 이름"',
    '    string email UK',
    '    int id PK, FK',
    '  }',
    '  p["사람"] {',
    '    string 이름',
    '  }',
    '  ODD {',
    '    string[] tags',
    '    weird',
    '  }',
  ].join('\n'), 'er');
  assert.deepEqual(d.links.map((l) => [l.from, l.left, l.dashed, l.right, l.to, l.label]), [
    ['CUSTOMER', '||', false, 'o{', 'ORDER', 'places'], ['ORDER', '||', false, '|{', 'LINE-ITEM', 'contains many'], ['CUSTOMER', '}|', true, '|{', 'DELIVERY-ADDRESS', 'uses'],
  ]);
  assert.deepEqual(d.tables[0].columns, [{ type: 'string', name: 'name', keys: '', comment: '고객 이름' }, { type: 'string', name: 'email', keys: 'UK', comment: '' }, { type: 'int', name: 'id', keys: 'PK, FK', comment: '' }]);
  assert.equal(d.tables.find((t) => t.id === 'p').name, '사람');
  assert.deepEqual(d.keptLines, ['ODD {\n  string[] tags\n  weird\n}'], 'a table the form cannot show is kept as written');
  for (const kept of ['ORDER ||--|{ LINE-ITEM : "contains many"', 'CUSTOMER }|..|{ DELIVERY-ADDRESS : uses', 'string name "고객 이름"', 'int id PK, FK', 'p["사람"] {', 'weird']) assert.ok(out.includes(kept), `${kept} in\n${out}`);
  console.log('pasted er ok');
}

// a class or a state just added (no members, no label, no line yet) is written, so it is drawn and kept
{
  const c = fromCode('classDiagram\n  class Animal {\n    +eat()\n  }');
  c.classes.push({ id: 'Class2', name: 'Class2', members: [] });
  assert.ok(fromCode(toCode(c)).classes.some((x) => x.id === 'Class2'), toCode(c));
  const s = fromCode('stateDiagram-v2\n  [*] --> Idle');
  s.states.push({ id: 'State2', name: 'State2', desc: '' });
  assert.ok(fromCode(toCode(s)).states.some((x) => x.id === 'State2'), toCode(s));
  // one on a line is written by the line alone, as before
  assert.equal(toCode(fromCode('stateDiagram-v2\n  [*] --> Idle')), 'stateDiagram-v2\n  [*] --> Idle');
}

// a participant named as its id is written without an alias saying it again
assert.equal(toCode(fromCode('sequenceDiagram\n  actor Ann\n  participant Web\n  Ann->>Web: Hi')), 'sequenceDiagram\n  actor Ann\n  participant Web\n  Ann->>Web: Hi');

// a state on no line is written as its id alone, which mermaid draws (`state X` with nothing after it is left out)
{
  const s = fromCode('stateDiagram-v2\n  [*] --> Idle');
  s.states.push({ id: 'Paused', name: 'Paused', desc: '' });
  assert.equal(toCode(s), 'stateDiagram-v2\n  Paused\n  [*] --> Idle');
  assert.deepEqual(fromCode(toCode(s)).states.map((x) => x.id), ['Paused', 'Idle']);
}
// a task after one listed below it starts when that one ends, not on the chart's first day
{
  const g = fromCode('gantt\n  dateFormat YYYY-MM-DD\n  section S\n  Code :b1, after t3, 10d\n  Ship :t3, 2026-01-26, 1d');
  assert.equal(ganttDates(g).get(g.sections[0].tasks[0]).start, '2026-01-27');
}
console.log('round 2 ok');

// a line that moves (mermaid's `e1@-->` and `e1@{ animate: true }`): read, written back the same, the others still
{
  const code = ['flowchart LR', '  A("a")', '  B("b")', '  C("c")', '  A e1@-->|"go"| B', '  B --> C', '  e1@{ animate: true }'].join('\n');
  const d = fromCode(code);
  assert.ok(d, 'read');
  assert.deepEqual(d.edges.map((e) => !!e.animate), [true, false]);
  assert.equal(d.edges[0].label, 'go');
  assert.equal(toCode(d), code, 'written back the same');
  d.edges[1].animate = true;
  assert.deepEqual(fromCode(toCode(d)).edges.map((e) => !!e.animate), [true, true], 'one more made to move');
  d.edges[0].animate = false;
  assert.doesNotMatch(toCode({ ...d, edges: [d.edges[0]] }), /@/, 'still again: no id left on it');
  // an id that names no line, or a setting the forms do not show: edited as code
  assert.equal(fromCode('flowchart LR\n  A --> B\n  e9@{ animate: true }'), null);
  assert.equal(fromCode('flowchart LR\n  A e1@--> B\n  e1@{ curve: linear }'), null);
  // an edge id that is also a box's: another one written
  const clash = { kind: 'flowchart', dir: 'LR', nodes: [{ id: 'e1', label: 'x', shape: 'round' }, { id: 'n2', label: 'y', shape: 'round' }], edges: [{ from: 'e1', to: 'n2', label: '', line: 'solid', animate: true }] };
  assert.deepEqual(fromCode(toCode(clash)), clash);
}

// a moving line in swimlanes (drawn by lanes.ts, not mermaid): moving there too
assert.match(laneSvg({ kind: 'flowchart', dir: 'LR', lanes: [{ id: 'A', label: 'A' }], nodes: [{ id: 'x', label: 'x', shape: 'round', lane: 'A' }, { id: 'y', label: 'y', shape: 'round', lane: 'A' }], edges: [{ from: 'x', to: 'y', label: '', line: 'solid', animate: true }] }), /sl-edge solid moving/);

// a box's order in a presentation (`class A,C step2`): read onto the boxes, written back the same; one for a box
// there is not, or a second for the same box, kept as written
{
  const code = 'flowchart TD\n  A["a"]\n  B["b"]\n  C["c"]\n  A --> B\n  B --> C\n  class B step1\n  class A,C step2';
  const d = fromCode(code);
  assert.deepEqual(d.nodes.map((n) => n.presentStep), [2, 1, 2]);
  assert.equal(d.keptLines, undefined);
  assert.equal(toCode(d), code);
  delete d.nodes[1].presentStep;
  assert.equal(toCode(d), 'flowchart TD\n  A["a"]\n  B["b"]\n  C["c"]\n  A --> B\n  B --> C\n  class A,C step2');
  const odd = fromCode('flowchart TD\n  A --> B\n  class Z step1\n  class A step1\n  class A step3');
  assert.deepEqual(odd.nodes.map((n) => n.presentStep), [1, undefined]);
  assert.deepEqual(odd.keptLines, ['class Z step1', 'class A step3']);
}

// a step after a `;` is read as one (mermaid draws it); a class of that name the chart styles itself is its colour
{
  const semi = fromCode('flowchart TD\n  A --> B; class A step2');
  assert.equal(semi.nodes[0].presentStep, 2);
  assert.equal(semi.keptLines, undefined);
  const styled = fromCode('flowchart TD\n  A --> B\n  classDef step1 fill:#f96\n  class A step1');
  assert.equal(styled.nodes[0].presentStep, undefined);
  assert.match(toCode(styled), /class A step1/);
}

// a flowchart drawn by hand: where each box stands is a line of its own just after the box, the pen's strokes at the end
{
  const code = [
    'flowchart LR',
    '  n1(["Start"])', '  %% eve:box n1 c0 40,72 96,42',
    '  n2{"Ready?"}', '  %% eve:box n2 c1 -220,-60 128,68',
    '  n4(" ")', '  %% eve:box n4 196,190 180,96',
    '  n5["ask Mina first"]:::text', '  %% eve:box n5 470,20',
    '  n1 --> n2', '  n2 -.->|"no"| n4',
    '  classDef text fill:none,stroke:none',
    '  %% eve:pen c4 452,236 6,-7 -11,3',
    '  %% eve:pen -10,-20 5,5',
  ].join('\n');
  const d = fromCode(code);
  assert.deepEqual(d.at, {
    boxes: { n1: { hue: 0, x: 40, y: 72, w: 96, h: 42 }, n2: { hue: 1, x: -220, y: -60, w: 128, h: 68 }, n4: { x: 196, y: 190, w: 180, h: 96 }, n5: { x: 470, y: 20 } },
    ink: [{ hue: 4, pts: [[452, 236], [458, 229], [447, 232]] }, { pts: [[-10, -20], [-5, -15]] }],
  });
  assert.deepEqual(d.nodes.map((n) => [n.shape, n.label]), [['pill', 'Start'], ['diamond', 'Ready?'], ['round', ''], ['text', 'ask Mina first']]);
  assert.equal(d.keptLines, undefined);
  assert.equal(toCode(d), code, 'written back the same');

  const twice = fromCode(code.replace('  %% eve:box n1 c0 40,72 96,42', '$&\n  %% eve:box n1 c0 300,9 96,42'));
  assert.deepEqual(twice.at.boxes.n1, { hue: 0, x: 300, y: 9, w: 96, h: 42 }, 'two places for one box (two devices): the last');
  assert.equal(toCode(twice), code.replace('40,72', '300,9'), '… and only that is written');

  const broken = fromCode('flowchart LR\n  a["a"]\n  %% eve:box a 1,2\n  %% eve:box a here\n  %% eve:pen c1\n  %% eve:arrow i1 a 4,5');
  assert.deepEqual(broken.at, { boxes: { a: { x: 1, y: 2 } }, ink: [] });
  assert.deepEqual(broken.keptLines, ['%% eve:box a here', '%% eve:pen c1', '%% eve:arrow i1 a 4,5'], 'a line that does not read is kept as written');

  const inLanes = 'flowchart LR\n  %% eve:box a 1,2\n  %% eve:pen 1,2 3,4\n  subgraph L1["Team"]\n    direction LR\n    a["a"]\n  end';
  assert.equal(fromCode(inLanes).at, undefined, 'lanes have no places');
  assert.deepEqual(fromCode(inLanes).keptLines, ['%% eve:box a 1,2', '%% eve:pen 1,2 3,4']);

  const both = fromCode('flowchart LR\n  a["a"]\n  %% eve:box a 1,2\n  %% eve:at LR free a=0,1,2');
  assert.deepEqual(both.at, { boxes: { a: { x: 1, y: 2 } }, ink: [] }, 'in columns and free at once: free');

  const ink = 'flowchart LR\n  %% eve:pen 0,0 3,4';
  assert.equal(toCode(fromCode(ink)), ink, 'strokes alone');
  assert.equal(isEmpty(fromCode(ink)), false);
  assert.equal(isEmpty({ kind: 'flowchart', dir: 'LR', nodes: [], edges: [], at: { boxes: {}, ink: [] } }), true);

  const gone = { ...d, nodes: d.nodes.slice(1), edges: d.edges.slice(1) };
  assert.doesNotMatch(toCode(gone), /n1/, 'a box deleted takes its place along');
}

// words without a box are a box with Eve's class, read so only by the very line Eve writes for it
{
  const own = 'flowchart LR\n  a["a"]:::text\n  classDef text fill:#f96';
  assert.deepEqual(fromCode(own).nodes, [{ id: 'a', label: 'a', shape: 'box', mermaidClass: 'text' }], "someone's own class of that name stays theirs");
  assert.equal(toCode(fromCode(own)), own);
  const two = fromCode('flowchart LR\n  a["a"]:::text\n  classDef text fill:none,stroke:none\n  classDef text fill:none,stroke:none');
  assert.equal(two.nodes[0].shape, 'text');
  assert.equal(toCode(two), 'flowchart LR\n  a["a"]:::text\n  classDef text fill:none,stroke:none', 'the line once, however many devices wrote it');
  const listed = 'flowchart LR\n  a["a"]:::text\n  b["b"]\n  classDef text fill:none,stroke:none\n  class b text';
  assert.match(toCode(fromCode(listed)), /class b text/);
  assert.equal(toCode(fromCode(listed)).match(/classDef text/g).length, 1, 'a class still used is still said');
  two.nodes[0].shape = 'box';
  assert.doesNotMatch(toCode(two), /text/, 'words given a box again: no class left');
}

// a box without words: `n("")` is an error in mermaid, and the whole drawing with it
{
  const blank = { kind: 'flowchart', dir: 'LR', nodes: [{ id: 'n1', label: '', shape: 'round' }], edges: [] };
  assert.equal(toCode(blank), 'flowchart LR\n  n1(" ")');
  assert.deepEqual(fromCode(toCode(blank)), blank);
}
console.log('drawn by hand ok');
