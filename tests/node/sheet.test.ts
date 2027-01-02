// gsdt-sheet, black box: the short sheet of a plan for its builder (docs/plan-thin-builder.md). The sheet itself: tests/ts/p28-sheet.test.ts.
// Run: node --test tests/node/sheet.test.ts
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { it } from 'node:test';
import { gsdt, git, lf, tmp, write } from './g1-helpers.ts';

const D = '.planning/phases/02-catalog';
function project(name: string, plan = ''): string {
  const d = tmp(name);
  git(d, 'init', '-q', '-b', 'develop');
  write(path.join(d, '.planning/ROADMAP.md'), '# Roadmap\n\n### Phase 2: Catalog\n**Goal:** g\n');
  write(path.join(d, `${D}/02-SPEC.md`), '# S\n\n## Acceptance Criteria\n\n- [ ] The list shows the price 12.00.\n- [ ] Another one.\n\n## Examples\n\n- EX-1: a tea for 3.00.\n');
  write(path.join(d, `${D}/02-01-SUMMARY.md`), '---\nprovides:\n  - the table goods\n---\n# S\n');
  write(path.join(d, 'src/list.ts'), 'export const list = 1;\n');
  write(path.join(d, `${D}/02-02-PLAN.md`), plan || `---\nphase: 02-catalog\nplan: "02"\ndepends_on: ["02-01"]\nfiles_modified: [src/list.ts]\n---\n<context>\n@${D}/02-SPEC.md\n@${D}/02-01-SUMMARY.md\n@${D}/02-GONE.md\n</context>\n<task>\n<read_first>src/list.ts</read_first>\n<action>Show it (AC#1, EX-1, AC#7).</action>\n</task>\n`);
  git(d, 'add', '-A');
  git(d, 'commit', '-q', '-m', 'c');
  return d;
}

it('makes the sheet outside the work tree and says where it is, how long, and what it did not find', () => {
  const d = project('sheet'), r = gsdt('sheet', ['02-02'], { cwd: path.join(d, 'src') });
  assert.equal(r.status, 0, r.out);
  const f = /^Sheet: (.*)$/m.exec(lf(r.out))?.[1] ?? '', s = lf(readFileSync(f, 'utf8'));
  assert.match(f, /\.git[\\/]gsdt-sheets[\\/]02-02\.md$/);
  assert.match(s, /^# Sheet of plan 02-02$/m);
  assert.match(s, /AC#1: The list shows the price 12\.00\./);
  assert.match(s, /EX-1: a tea for 3\.00\./);
  assert.match(s, /1: export const list = 1;/);
  assert.match(s, /the table goods/);
  assert.match(lf(r.out), new RegExp(`^${s.length} letters, in place of \\d+ letters of papers$`, 'm'));
  assert.match(r.out, /Not found: AC#7; \.planning\/phases\/02-catalog\/02-GONE\.md, which the plan lists under <context>/);
  // the test's home has no gsd-core: that is said, never taken for "no rule changed"
  assert.match(s, /^- gsd-core was not found, so nobody knows if its rules changed$/m);
  assert.equal(git(d, 'status', '--porcelain').stdout.trim(), '');
});

it('a place of the plan is looked up as it was when the plan was last changed; the line that names the builder is no change', () => {
  const d = project('sheet-moved'), f = path.join(d, `${D}/02-02-PLAN.md`), code = path.join(d, 'src/list.ts'), commit = (m: string): void => { git(d, 'commit', '-qam', m); };
  const sheet = (): string => { const r = gsdt('sheet', ['02-02'], { cwd: d }); assert.equal(r.status, 0, r.out); return lf(readFileSync(path.join(d, '.git/gsdt-sheets/02-02.md'), 'utf8')); };
  write(f, lf(readFileSync(f, 'utf8')).replace('EX-1,', 'EX-1, src/list.ts:1,'));
  // not committed yet: it speaks of the code as it is
  write(path.join(d, 'src/new.ts'), 'const fresh = 1;\n');
  write(f, lf(readFileSync(f, 'utf8')).replace('EX-1,', 'EX-1, src/new.ts:1,'));
  assert.match(sheet(), /^### src\/list\.ts:1\n1: export const list = 1;$/m);
  assert.match(sheet(), /^### src\/new\.ts:1\n1: const fresh = 1;$/m);
  commit('plan');
  write(code, `// new\n${lf(readFileSync(code, 'utf8'))}`);
  commit('another plan');
  assert.match(sheet(), /^### src\/list\.ts:1, now line 2\n/m);
  write(f, lf(readFileSync(f, 'utf8')).replace('phase: 02-catalog\n', 'phase: 02-catalog\nagent_hint: gsdt-builder\n'));
  assert.match(sheet(), /^### src\/list\.ts:1, now line 2\n/m, 'the hint not committed');
  commit('the same plan');
  assert.match(sheet(), /^### src\/list\.ts:1, now line 2\n/m, 'the hint committed');
  write(f, lf(readFileSync(f, 'utf8')).replace('Show it', 'Show them'));
  commit('replan');
  assert.match(sheet(), /^### src\/list\.ts:1\n1: \/\/ new/m, 'a new plan speaks of the code of its own day');
});

it('takes the path of a plan too, and a linked work tree keeps its own sheet', () => {
  const d = project('sheet-wt'), wt = `${d}-wt`;
  git(d, 'worktree', 'add', '-q', wt, '-b', 'worktree-agent-1');
  const r = gsdt('sheet', [`${D}/02-02-PLAN.md`], { cwd: wt });
  assert.equal(r.status, 0, r.out);
  assert.equal(existsSync(path.join(d, '.git/gsdt-sheets/02-02.md')), false);
  assert.match(r.out, /worktrees[\\/][^\\/]+[\\/]gsdt-sheets[\\/]02-02\.md/);
});

it('a sheet that cannot be made is no sheet: an older one goes, and the builder is told to read the papers', () => {
  const d = project('sheet-old');
  gsdt('sheet', ['02-02'], { cwd: d });
  git(d, 'rm', '-q', `${D}/02-02-PLAN.md`);
  const r = gsdt('sheet', ['02-02'], { cwd: d });
  assert.equal(r.status, 1);
  assert.match(r.out, /no plan 02-02 .*Read the files that the plan lists/s);
  assert.equal(existsSync(path.join(d, '.git/gsdt-sheets/02-02.md')), false);
});

it('refuses what is no plan, and has a help text', () => {
  const d = project('sheet-bad');
  for (const a of [[], ['2'], ['../x'], ['02-02', '02-03'], ['--what']]) assert.equal(gsdt('sheet', a, { cwd: d }).status, 64, a.join(' '));
  assert.equal(gsdt('sheet', ['--help'], { cwd: d }).status, 0);
});

it('earlier plans stand in the order they were built, by the wave of their plan: the last ones are the nearest', () => {
  const plan = `---\nphase: 02-catalog\nplan: "09"\n---\n<context>\n@.planning/phases/01-first/01-05-SUMMARY.md\n@${D}/02-01-SUMMARY.md\n@${D}/02-02-SUMMARY.md\n@${D}/02-03-SUMMARY.md\n@${D}/02-10-SUMMARY.md\n</context>\n<task>\n<action>x</action>\n</task>\n`;
  const d = project('sheet-wave'), wave = (k: string, w: string): void => write(path.join(d, `${D}/02-${k}-PLAN.md`), `---\nphase: 02-catalog\nplan: "${k}"\n${w}---\nwave: 1\n`);
  const order = (): string[] => { const r = gsdt('sheet', ['02-09'], { cwd: d }); assert.equal(r.status, 0, r.out); return [...lf(readFileSync(path.join(d, '.git/gsdt-sheets/02-09.md'), 'utf8')).matchAll(/^### (\d\d-\d\d)-SUMMARY\.md$/gm)].map((m) => m[1] as string); };
  write(path.join(d, `${D}/02-09-PLAN.md`), plan);
  for (const f of ['.planning/phases/01-first/01-05', `${D}/02-02`, `${D}/02-03`, `${D}/02-10`]) write(path.join(d, `${f}-SUMMARY.md`), '---\nprovides:\n  - x\n---\n');
  write(path.join(d, '.planning/phases/01-first/01-05-PLAN.md'), '---\nwave: 7\n---\n');
  wave('01', 'wave: 10\n'); wave('02', 'wave: 2\n'); wave('03', 'wave: 1\n'); wave('10', 'wave: 2\n');
  // an earlier phase first, whatever its wave; then by wave as a number; one wave as listed
  assert.deepEqual(order(), ['01-05', '02-03', '02-02', '02-10', '02-01']);
  // an earlier phase without waves changes nothing in this one
  write(path.join(d, '.planning/phases/01-first/01-05-PLAN.md'), '---\n---\n');
  assert.deepEqual(order(), ['01-05', '02-03', '02-02', '02-10', '02-01']);
  // one of them says no wave: nobody knows the order, so it is the listed one
  wave('03', '');
  assert.deepEqual(order(), ['01-05', '02-01', '02-02', '02-03', '02-10']);
});
