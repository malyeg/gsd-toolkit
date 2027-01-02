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
  summaries: [{ path: '.planning/phases/11-x/11-01-SUMMARY.md', text: '---\nphase: x\nprovides:\n  - the table trips\naffects: [y]\ntech-stack:\n  added: [lib-x]\n  patterns:\n    - "a page is built once"\nkey-files:\n  created: [q.ts]\nkey-decisions:\n  - "one clock"\n---\n# S\n\n## Performance\n\nfast\n\n## Deviations from Plan\n\nA second index.\n\n## Issues Encountered\n\nnone\n\n## For later plans\n\n- Send each answer through heard().\n\n## Next Phase Readiness\n\nThe words are open.\n' }],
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
  assert.deepEqual(r.missing, ['src/gone.ts, which the plan says to read first', 'server/costs.ts:900 (the file had 8 lines)']);
  // a script that exports nothing offers its outer functions; line 0 is no line; a place in a file that is not there is told
  const s = codePart('<read_first>s/run.mjs</read_first> see s/run.mjs:0 and s/no.ts:4', (f) => (f === 's/run.mjs' ? 'function go() {\n  const x = 1;\n}\n' : null));
  assert.match(s.text, /^1: function go\(\) \{$/m);
  assert.doesNotMatch(s.text, /const x/);
  assert.deepEqual(s.missing, ['s/run.mjs:0 (the file had 3 lines)', 's/no.ts:4 (there is no such file)']);
});

test('sheetOf: all parts, what is left out with its headings, and what code could not find, also when there is nothing', () => {
  const s = sheetOf(input());
  const heads = [...s.text.matchAll(/^# (.*)$/gm)].map((m) => m[1]);
  assert.deepEqual(heads, ['Sheet of plan 11-10', '1. What the numbers in the plan say', '2. The screens', '3. The code', '4. What earlier plans left you', '5. What is not in this sheet', '6. Not found']);
  assert.match(s.text, /stands in for the files that the plan lists under <context>/);
  assert.match(s.text, /the table trips[\s\S]*one clock[\s\S]*A second index\./);
  assert.doesNotMatch(s.text, /fast|affects|lib-x|q\.ts/);
  // what it left for the plans after it, and by name what else its SUMMARY has
  assert.match(s.text, /patterns:\n[^\n]*"a page is built once"[\s\S]*### For later plans\n\n- Send each answer through heard\(\)\.[\s\S]*### Next Phase Readiness\n\nThe words are open\./);
  assert.match(s.text, /^- \S*11-01-SUMMARY\.md \(\d+ letters\): Performance, Issues Encountered$/m);
  assert.match(s.text, /11-SPEC\.md \(\d+ letters\): Examples/);
  assert.match(s.text, /11-UI-SPEC\.md \(\d+ letters\): Page: \/things, UI Considerations/);
  assert.deepEqual(s.missing, ['AC#9', 'EX-77', 'src/gone.ts, which the plan says to read first', 'server/costs.ts:900 (the file had 8 lines)']);
  assert.match(s.text, /Sheet: not found: AC#9; EX-77; src\/gone\.ts/);
  // a heading like that in another paper is named, it was not taken over
  assert.match(sheetOf(input({ papers: [{ path: 'x/11-CONTEXT.md', text: '## Next phase\n\nz\n' }] })).text, /^- x\/11-CONTEXT\.md \(\d+ letters\): Next phase$/m);
  assert.match(sheetOf(input({ then: () => `new\n${COSTS}`, text: 'see server/costs.ts:4' })).text, /^### server\/costs\.ts:4, now line 3$/m);
  const clean = sheetOf(input({ text: PLAN.replace('EX-77, AC#9', 'x').replace('src/gone.ts, ', '').replace('server/costs.ts:900', '') }));
  assert.deepEqual(clean.missing, []);
  // it says what was looked for: a place in a paper, or a file named without its folder, is not
  assert.match(clean.text, /# 6\. Not found\n\nNothing of what code looks for: [^\n]*Not looked for: places in papers/);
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
  assert.match(s.text, /it was too long: what these earlier plans left you\. Read in 11-01-SUMMARY\.md: provides, patterns[^\n]*"For later plans"/);
  assert.equal(s.text.length <= whole - 1000, true);
});

test('sheetOf: too long, first the deviations of the earlier plans go, from the first plan on, then whole plans; what they say to later plans stays longest', () => {
  const sum = (n: string): { path: string; text: string } => ({ path: `p/11-0${n}-SUMMARY.md`, text: `---\nprovides:\n  - made${n}\n---\n## Deviations from Plan\n\n${n.repeat(3000)}\n\n## For later plans\n\n${`later${n} `.repeat(200)}\n` });
  const all = [sum('1'), sum('2')], at = (less: number): string => sheetOf(input({ summaries: all, most: sheetOf(input({ summaries: all })).text.length - less })).text;
  const one = at(1000), two = at(4000), none = at(6500);
  assert.match(one, /left out, it was too long: "Deviations from Plan" of 11-01-SUMMARY\.md\./i);
  assert.match(one, /made1[\s\S]*later1[\s\S]*2222[\s\S]*later2/);
  assert.doesNotMatch(one, /1111/);
  assert.match(two, /"Deviations from Plan" of 11-01-SUMMARY\.md, 11-02-SUMMARY\.md\.[\s\S]*later1[\s\S]*later2/);
  assert.doesNotMatch(two, /2222|what these earlier plans left you/);
  assert.match(none, /what these earlier plans left you\. Read in 11-01-SUMMARY\.md: [\s\S]*"Deviations from Plan" of 11-02-SUMMARY\.md\.[\s\S]*later2/);
  assert.doesNotMatch(none, /later1/);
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

test('sheetOf: the patterns of an earlier plan, also when they stand in one line, and none when there are none', () => {
  const on = (stack: string): string => sheetOf(input({ summaries: [{ path: 'a/01-01-SUMMARY.md', text: `---\n${stack}\nkey-files: [q.ts]\n---\n` }] })).text;
  assert.match(on('tech-stack: {added: [lib-x], patterns: [one clock]}'), /### 01-01-SUMMARY\.md\npatterns: \[one clock\]\n/);
  assert.match(on('tech-stack:\n  patterns:\n  - one clock\n  added:\n  - lib-x'), /### 01-01-SUMMARY\.md\npatterns:\n  - one clock\n\n/);
  for (const x of ['tech-stack: {added: [lib-x], patterns: []}', 'tech-stack:\n  added: [lib-x]', 'x: y']) assert.match(on(x), /### 01-01-SUMMARY\.md\n\n/, x);
});

test('codePart: a place is the line that stood there when the plan was written, wherever it stands now', () => {
  const was = 'a\nconst limit = 5;\n}\nb\n}\nc\n', on = (now: string, place: string, then: string | null = was): { places: string; missing: string[] } => codePart(`see s/x.ts:${place}`, () => now, () => then);
  assert.match(on(was, '2').places, /^### s\/x\.ts:2\n1: a\n2: const limit = 5;\n3: \}\n4: b$/);
  // two lines came in front of it
  const moved = on(`n\nm\n${was}`, '2');
  assert.match(moved.places, /^### s\/x\.ts:2, now line 4\n2: m\n3: a\n4: const limit = 5;/);
  assert.deepEqual(moved.missing, []);
  assert.match(on(`n\n${was}`, '2-4').places, /^### s\/x\.ts:2-4, now lines 3-5\n1: n\n2: a\n3: const/);
  // a line that stands there twice is known by its neighbours
  assert.match(on(`n\n${was}`, '5').places, /^### s\/x\.ts:5, now line 6\n/);
  assert.deepEqual(on('x\n}\ny\n}\n', '5'), { text: '', places: '', missing: ['s/x.ts:5 (stands there 2 times now, and it is not clear which was meant: "}")'] });
  // the line above settles it, or the one below
  assert.match(on('n\np\n}\na\nb\nc\nq\n}\na\nb\nc\n', '7', 'p\n}\na\nb\nc\nq\n}\na\nb\nc\n').places, /now line 8\n/);
  assert.match(on('n\na\nb\nc\n}\np\na\nb\nc\n}\nq\n', '9', 'a\nb\nc\n}\np\na\nb\nc\n}\nq\n').places, /now line 10\n/);
  // of more lines each must still be there
  assert.match(on(was.replace('\nb\n', '\nB\n'), '2-4').missing[0] as string, /^s\/x\.ts:2-4 \(not there any more/);
  // changed, and never the line that has its number now
  assert.deepEqual(on(was.replace('5;', '6;'), '2'), { text: '', places: '', missing: ['s/x.ts:2 (not there any more; when the plan was written it said: "const limit = 5;")'] });
  assert.deepEqual(on(was, '2', null).missing, ['s/x.ts:2 (the file was not there when the plan was written)']);
  assert.deepEqual(on('a\n'.repeat(99), '90').missing, ['s/x.ts:90 (the file had 6 lines)']);
});
