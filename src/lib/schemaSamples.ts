// One sample of every kind of thing a note can hold, written as the app writes it, and the containers a block can be
// nested in. The guards hold every one of them to their rule: schemaGuard (saved, read back, copied), caretSync (the
// caret kept by its text when the note comes in changed).
export const SAMPLES: Record<string, string> = {
  // lines of text one after the other, and an empty line between them (which the file holds as a non-breaking space)
  'lines of text': 'a line\n\nthe next, at $5\n\n\u00a0\n\nafter an empty line',
  'marks and inline nodes': '# T\n\nplain **bold** *it* ~~s~~ <u>u</u> `code` ==hi== [l](https://x.y) [[Page]] [[Page|alias]] @2026-10-18 $x^2$ a\\\nb',
  'reminder': 'call @2026-10-26 09:00 ⏰ back, and a day @2026-10-27 alone',
  'database of every kind': "```database\n{\n  \"title\": \"People\",\n  \"props\": [\n    {\n      \"name\": \"Team\",\n      \"type\": \"relation\",\n      \"target\": \"abc\"\n    },\n    {\n      \"name\": \"Hours\",\n      \"type\": \"rollup\",\n      \"relation\": \"Team\",\n      \"of\": \"Hours\",\n      \"fn\": \"sum\"\n    },\n    {\n      \"name\": \"Pay\",\n      \"type\": \"formula\",\n      \"expr\": \"prop(\\\"Hours\\\") * 2\"\n    },\n    {\n      \"name\": \"Done\",\n      \"type\": \"checkbox\"\n    },\n    {\n      \"name\": \"When\",\n      \"type\": \"date\"\n    }\n  ],\n  \"view\": \"calendar\",\n  \"dateBy\": \"When\"\n}\n```",
  'text colour': 'a <span style="color: #c4302b">red</span> word',
  'footnote': 'Claim[^1] and another[^note].\n\n[^1]: The source.\n\n[^note]: More.',
  'inline html': 'x <span style="color: red">y</span> z <input type="checkbox"> w',
  'coloured highlight': 'plain ==yellow== and <mark style="background-color: #c9f2d4">mint</mark> and **<mark style="background-color: #e5d8ff">lilac bold</mark>**',
  'code': '```js\nlet a = 1\n```',
  'flowchart with its steps pinned': '```mermaid\nflowchart TD\n  A[Start] --> B[Done]\n  %% eve:at TD free A=0,56,41 B=1,56,123\n```',
  'flowchart drawn freely': '```mermaid\nflowchart LR\n  n1(["Start"])\n  %% eve:box n1 c0 40,72 96,42\n  n2{"Ready?"}\n  %% eve:box n2 c1 -220,60 128,68\n  n4(" ")\n  %% eve:box n4 196,190 180,96\n  n5["ask Mina first"]:::text\n  %% eve:box n5 470,20\n  n1 --> n2\n  n2 -.->|"no"| n4\n  classDef text fill:none,stroke:none\n  %% eve:pen c4 452,236 6,-7 11,-3 9,5\n```',
  'ink alone': '```mermaid\nflowchart LR\n  %% eve:pen 10,10 6,-7 11,-3\n```',
  'lists': '- a\n- b\n\n1. one\n2. two\n\n- [ ] todo\n- [x] done',
  'quote': '> quote',
  'toggle': '<details open>\n<summary>T</summary>\n\nbody\n\n</details>',
  'callout': '> [!note] Title\n> body',
  'untitled callout': '> [!tip]\n> body',
  'formula': '$$\nx+1\n$$',
  'table': '| a | b |\n| --- | --- |\n| 1 | 2 |\n',
  // columns dragged wider or narrower: their widths in a comment under the table, which other apps do not show
  'sized table': '| a | b | c |\n| --- | --- | --- |\n| 1 | 2 | 3 |\n\n<!-- eve:widths 120 - 240 -->',
  'database': '```database\n{\n  "title": "Tasks",\n  "props": [\n    {\n      "name": "Status",\n      "type": "select",\n      "options": [\n        "Todo",\n        "Done"\n      ]\n    }\n  ],\n  "view": "table"\n}\n```',
  'divider': 'a\n\n---\n\nb',
  'picture': '![cap](assets/a.png)',
  'pdf': '[notes.pdf](assets/notes.pdf)',
  'video': '[clip.mp4](assets/clip.mp4)',
  'link card': 'https://example.com/',
  'board': '```kanban\n{\n  "columns": [\n    {\n      "title": "To do",\n      "cards": [\n        {\n          "title": "A",\n          "body": ""\n        }\n      ]\n    }\n  ]\n}\n```',
  'html around markdown': '<div align="center">\n\n**inside**\n\n</div>',
  'comments': '<!-- a comment -->\n\ntext <!-- c --> more',
  'raw html': '<iframe src="https://x.com"></iframe>',
};

// Each block inside each container a note can nest it in, written as the app writes the container.
export const INSIDE: Record<string, (body: string) => string> = {
  'a quote': (b) => b.split('\n').map((l) => (l ? `> ${l}` : '>')).join('\n'),
  'a callout': (b) => '> [!note] Box\n' + b.split('\n').map((l) => (l ? `> ${l}` : '>')).join('\n'),
  'a toggle': (b) => `<details open>\n<summary>T</summary>\n\n${b}\n\n</details>`,
  'a list item': (b) => '- item\n\n' + b.split('\n').map((l) => (l ? `  ${l}` : '')).join('\n'),
};
export const BLOCKS = ['lines of text', 'code', 'lists', 'quote', 'toggle', 'callout', 'formula', 'table', 'sized table', 'divider', 'picture', 'board'];
