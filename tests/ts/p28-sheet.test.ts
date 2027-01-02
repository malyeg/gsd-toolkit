// src/sheet.ts: the short sheet of a plan, made by code for its builder (docs/plan-thin-builder.md)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { codePart, plannedReads, sheetIds, sheetOf, uiPart, type SheetInput } from '../../src/sheet.ts';

const PLAN = `---
phase: 11-x
plan: "10"
depends_on: ["11-01"]
files_modified: [server/costs.ts, server/new.ts]
must_haves:
  truths:
    - "D-29: The words on trip pages are their own."
    - "UI#8: a slow answer"
---
<context>
@.planning/PROJECT.md
@.planning/phases/11-x/11-SPEC.md
@.planning/phases/11-x/11-UI-SPEC.md
Of 11-UI-SPEC.md read by heading: "## Shared" and every other part that is no page, and "## Page: /money". Before you change something on another page, read its heading too.
@.planning/phases/11-x/11-01-SUMMARY.md
</context>
<tasks>
<task>
  <read_first>server/costs.ts, src/gone.ts, server/new.ts, .planning/phases/11-x/11-UI-SPEC.md</read_first>
  <action>As server/costs.ts:3 does. Saved as UTF-8 (D-29, AC#2, EX-10, EX-77, AC#9). See server/costs.ts:900.</action>
</task>
</tasks>
| T-11-303 | a threat | AC#2 |
`;
const UI = '# UI\n\nintro\n\n## Shared\n\nall pages\n### Words\n\nsave\n\n## Page: /money\n\nthe part\n\n## Page: /things\n\nthe list\n\n## UI Considerations\n\n| a | b |\n';
const COSTS = "import x from 'y';\nconst A = 1;\nexport const MAX = 5;\n  const inner = 2;\nexport function addCost(a: number): number {\n  return a;\n}\nexport type Cost = { a: number };\n";
const input = (more: Partial<SheetInput> = {}): SheetInput => ({
  plan: '11-10', text: PLAN, most: 45_000,
  items: [{ id: 'AC#2', text: 'The cost is 120.00.' }, { id: 'AC#3', text: 'Nobody named this one.' }, { id: 'D-29', text: 'The words on trip pages are their own.' }, { id: 'UI#8', text: 'a slow answer' }],
  papers: [{ path: '.planning/PROJECT.md', text: '# P\n\n## Goal\n' }, { path: '.planning/phases/11-x/11-SPEC.md', text: '# S\n\n## Examples\n\n- EX-10: "Chalet" 3000.00 and "Boat" 100.00.\n- EX-100: another.\n' }, { path: '.planning/phases/11-x/11-UI-SPEC.md', text: UI }],
  summaries: [{ path: '.planning/phases/11-x/11-01-SUMMARY.md', text: '---\nphase: x\nprovides:\n  - the table trips\naffects: [y]\nkey-decisions:\n  - "one clock"\n---\n# S\n\n## Performance\n\nfast\n\n## Deviations from Plan\n\nA second index.\n\n## Issues Encountered\n\nnone\n' }],
  read: (f) => (f === 'server/costs.ts' ? COSTS : null), ...more,
});

test('sheetIds: the sentence of each number that the plan names and does not say itself; one that nobody knows is told', () => {
  const r = sheetIds(PLAN, input().items, input().papers);
  assert.deepEqual(r.said, [{ id: 'AC#2', text: 'The cost is 120.00.' }, { id: 'EX-10', text: '"Chalet" 3000.00 and "Boat" 100.00.' }]);
  // D-29, UI#8 and the threat stand in the plan with their sentence; UTF-8 is no number of these papers
  assert.deepEqual(r.missing, ['AC#9', 'EX-77']);
});

test('uiPart: what holds for all pages and the pages of this plan, whole; the other headings are named', () => {
  const r = uiPart(PLAN, UI);
  assert.equal(r.text, '## Shared\n\nall pages\n### Words\n\nsave\n\n## Page: /money\n\nthe part');
  assert.deepEqual(r.missing, []);
  assert.deepEqual(uiPart(PLAN.replace('/money', '/gone'), UI).missing, ['"## Page: /gone" in the UI-SPEC']);
  // a heading inside a code block is an example
  assert.equal(uiPart(PLAN, UI.replace('the part', '```\n## Page: /x\n```\nthe part')).text.includes('\n```\nthe part'), true);
  assert.equal(uiPart(PLAN.replace(/^Of 11.*$/m, ''), UI).text, '');
});

test('uiPart: a UI-SPEC without page headings is taken whole by a plan that names a row of it, and only then', () => {
  const flat = '# UI\n\nintro\n\n## States\n\nslow\n', none = PLAN.replace(/^Of 11.*$/m, '');
  assert.deepEqual(uiPart(none, flat), { text: '# UI\n\nintro\n\n## States\n\nslow', taken: ['States'], missing: [] });
  assert.equal(uiPart(none.replace('UI#8', 'x'), flat).text, '');
});

test('plannedReads: the code files of all tasks, each once, and never a paper', () => {
  assert.deepEqual(plannedReads(PLAN), ['server/costs.ts', 'src/gone.ts', 'server/new.ts']);
  assert.deepEqual(plannedReads('<read_first>a/b.ts,\n- `c/d.ts`,, @a/b.ts</read_first>'), ['a/b.ts', 'c/d.ts']);
});

test('codePart: exports with their lines, the lines around each place, what is to be made, and what is not there', () => {
  const r = codePart(PLAN, input().read);
  assert.match(r.text, /^### server\/costs\.ts — 8 lines, \d+ letters$/m);
  assert.match(r.text, /^3: export const MAX = 5;$/m);
  assert.match(r.text, /^5: export function addCost\(a: number\): number \{$/m);
  assert.match(r.text, /^8: export type Cost/m);
  assert.doesNotMatch(r.text, /inner/);
  assert.match(r.text, /server\/new\.ts: this plan makes it/);
  assert.match(r.places, /server\/costs\.ts:3\n1: import x[\s\S]*5: export function/);
  assert.deepEqual(r.missing, ['src/gone.ts, which the plan says to read first', 'server/costs.ts:900 (the file has 8 lines)']);
  // a script that exports nothing offers its outer functions; line 0 is no line; a place in a file that is not there is told
  const s = codePart('<read_first>s/run.mjs</read_first> see s/run.mjs:0 and s/no.ts:4', (f) => (f === 's/run.mjs' ? 'function go() {\n  const x = 1;\n}\n' : null));
  assert.match(s.text, /^1: function go\(\) \{$/m);
  assert.doesNotMatch(s.text, /const x/);
  assert.deepEqual(s.missing, ['s/run.mjs:0 (the file has 3 lines)', 's/no.ts:4 (there is no such file)']);
});

test('sheetOf: all parts, what is left out with its headings, and what code could not find, also when there is nothing', () => {
  const s = sheetOf(input());
  const heads = [...s.text.matchAll(/^# (.*)$/gm)].map((m) => m[1]);
  assert.deepEqual(heads, ['Sheet of plan 11-10', '1. What the numbers in the plan say', '2. The screens', '3. The code', '4. What earlier plans left you', '5. What is not in this sheet', '6. Not found']);
  assert.match(s.text, /stands in for the files that the plan lists under <context>/);
  assert.match(s.text, /the table trips[\s\S]*one clock[\s\S]*A second index\./);
  assert.doesNotMatch(s.text, /fast|affects/);
  assert.match(s.text, /11-SPEC\.md \(\d+ letters\): Examples/);
  assert.match(s.text, /11-UI-SPEC\.md \(\d+ letters\): Page: \/things, UI Considerations/);
  assert.deepEqual(s.missing, ['AC#9', 'EX-77', 'src/gone.ts, which the plan says to read first', 'server/costs.ts:900 (the file has 8 lines)']);
  assert.match(s.text, /Sheet: not found: AC#9; EX-77; src\/gone\.ts/);
  const clean = sheetOf(input({ text: PLAN.replace('EX-77, AC#9', 'x').replace('src/gone.ts, ', '').replace('server/costs.ts:900', '') }));
  assert.deepEqual(clean.missing, []);
  assert.match(clean.text, /# 6\. Not found\n\nNothing: every number and every place was found\./);
});

test('sheetOf: a listed file that is not there is told; a style file of a sketch is code, not a paper', () => {
  const s = sheetOf(input({ gone: ['.planning/phases/11-x/11-02-SUMMARY.md'], text: PLAN.replace('src/gone.ts', '.planning/sketches/005/layout.css'), read: (f) => (f.endsWith('.css') ? '.a {}\n' : COSTS) }));
  assert.equal(s.missing.includes('.planning/phases/11-x/11-02-SUMMARY.md, which the plan lists under <context>'), true);
  assert.match(s.text, /^### \.planning\/sketches\/005\/layout\.css — 1 lines/m);
  assert.match(sheetOf(input({ summaries: [{ path: 'a/01-01-SUMMARY.md', text: '---\nx: y\n---\n\n## Decisions and deviations from plan\n\nother way\n' }] })).text, /other way/);
});

test('sheetOf: rules of gsd-core that changed since our builder was written are named; none = no such part', () => {
  const s = sheetOf(input({ rules: ['agents/gsd-executor.md, from "<x>" to "</x>"'], most: 10 })).text;
  assert.match(s, /^# 7\. Rules of gsd-core that changed$[\s\S]*Read each of them[\s\S]*^- agents\/gsd-executor\.md, from "<x>" to "<\/x>"$/m);
  assert.doesNotMatch(sheetOf(input({ rules: [] })).text, /# 7\./);
});

test('sheetOf: too long, it drops the earlier plans from the first on, one by one, and names them', () => {
  const sum = (n: string): { path: string; text: string } => ({ path: `p/11-0${n}-SUMMARY.md`, text: `---\nprovides:\n  - ${n.repeat(3000)}\n---\n` });
  const all = [sum('1'), sum('2'), sum('3')], whole = sheetOf(input({ summaries: all })).text.length, s = sheetOf(input({ summaries: all, most: whole - 1000 }));
  assert.doesNotMatch(s.text, /1111/);
  assert.match(s.text, /2222[\s\S]*3333/);
  assert.match(s.text, /it was too long: what these earlier plans left you\. Read in 11-01-SUMMARY\.md: provides/);
  assert.equal(s.text.length <= whole - 1000, true);
});

test('sheetOf: too long, it drops the earlier plans, then the lines around places, never a number, a screen or what was not found', () => {
  const long = { path: '.planning/phases/11-x/11-01-SUMMARY.md', text: `---\nprovides:\n  - ${'z'.repeat(3000)}\n---\n` };
  const whole = sheetOf(input({ summaries: [long] })).text.length, a = sheetOf(input({ summaries: [long], most: whole - 1 }));
  assert.doesNotMatch(a.text, /zzz/);
  assert.match(a.text, /^1: import x/m);
  assert.match(a.text, /it was too long: what these earlier plans left you\. Read in 11-01-SUMMARY\.md/);
  assert.match(sheetOf(input({ summaries: [long], most: whole })).text, /zzz/);
  const b = sheetOf(input({ summaries: [long], most: 10 }));
  assert.doesNotMatch(b.text, /zzz|^1: import x/m);
  assert.match(b.text, /The cost is 120\.00\.[\s\S]*the part[\s\S]*export const MAX[\s\S]*AC#9/);
  assert.equal(b.over, true);
  assert.equal(a.over, false);
});
