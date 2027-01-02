// src/builder-count.ts: what a builder read, and whether its build was THIN at all (docs/thin-builder-test.md)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countBuild } from '../../src/builder-count.ts';

type Any = Record<string, unknown>;
let n = 0;
const at = (s: number): string => new Date(Date.UTC(2027, 0, 2, 10, 0, s)).toISOString();
const use = (name: string, input: Any, out: string, s = 0, usage: Any = {}): Any[] => { const id = `t${++n}`; return [
  { type: 'assistant', timestamp: at(s), message: { id: `m${n}`, model: 'claude-x', usage, content: [{ type: 'tool_use', id, name, input }] } },
  { type: 'user', timestamp: at(s + 1), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: n % 2 ? out : [{ type: 'text', text: out }] }] } }]; };
const order = (x: string): Any => ({ type: 'user', timestamp: at(0), message: { role: 'user', content: x } });
const P = '/w/.planning/phases/11-x/';
const SHEET = 'Sheet: /m/.git/worktrees/a/gsdt-sheets/11-10.md\n500 letters, in place of 1000 letters of papers\n';
const thin = (more: Any[] = []): Any[] => [order('Execute plan 10'.padEnd(5000)),
  ...use('Read', { file_path: `${P}11-10-PLAN.md` }, 'p'.repeat(300), 1, { input_tokens: 10, cache_read_input_tokens: 100, cache_creation_input_tokens: 40, output_tokens: 2 }),
  ...use('Bash', { command: 'gsdt-sheet 11-10' }, SHEET, 2), ...use('Read', { file_path: '/m/.git/worktrees/a/gsdt-sheets/11-10.md' }, 's'.repeat(500), 3),
  ...use('Read', { file_path: '/w/server/a.ts' }, 'c'.repeat(70), 4), ...more, ...use('Write', { file_path: '/w/server/b.ts' }, 'ok', 60), ...use('Read', { file_path: '/w/server/c.ts' }, 'd'.repeat(900), 61)];

test('a THIN build: our builder, a short order, and the sheet read before the first file', () => {
  const r = countBuild(thin(), 'gsdt-builder');
  assert.equal(r.thin, true, r.why);
  assert.deepEqual([r.order, r.before, r.papers, r.papersAfter, r.cut, r.cutBefore, r.minutesToFirst], [5000, 300 + SHEET.length + 500 + 70, 1000, 0, 0, 0, 1]);
  assert.equal(r.weighted, 10 + 10 + 50 + 10);
});

test('what is no THIN build, each with its reason', () => {
  const why = (ev: Any[], type = 'gsdt-builder'): string => { const r = countBuild(ev, type); assert.equal(r.thin, false); return r.why; };
  assert.match(why(thin(), 'gsd-executor'), /gsd-executor built it/);
  assert.match(why([order('x'.repeat(40_000)), ...thin().slice(1)]), /its order has 40000 letters/);
  assert.match(why(thin().filter((e) => !JSON.stringify(e).includes('gsdt-sheets'))), /never read the sheet/);
  // the sheet made but read only after the first file
  const late = thin(), read = late.splice(5, 2);
  assert.match(why([...late, ...read]), /never read the sheet before its first file/);
  assert.match(why([order('x')]), /wrote no file/);
});

test('papers and rules opened after the sheet are counted by letters and named, by Read and by the shell; the own plan and SUMMARY are none', () => {
  const r = countBuild(thin([...use('Read', { file_path: `${P}11-SPEC.md` }, 'x'.repeat(400), 5), ...use('Bash', { command: 'sed -n 1,9p .planning/phases/11-x/11-UI-SPEC.md' }, 'x'.repeat(50), 6),
    ...use('Read', { file_path: `${P}11-10-PLAN.md` }, 'x'.repeat(99), 7), ...use('Read', { file_path: `${P}11-10-SUMMARY.md` }, 'x'.repeat(99), 7), ...use('Read', { file_path: '/h/.claude/gsd-core/references/tdd.md' }, 'x'.repeat(30), 8)]), 'gsdt-builder');
  assert.equal(r.papersAfter, 450);
  const ev = thin(), early = countBuild([ev[0] as object, ...use('Read', { file_path: `${P}11-SPEC.md` }, 'x'.repeat(400), 1), ...ev.slice(1)], 'gsdt-builder');
  assert.equal(early.papersAfter, 0, 'read before the sheet: in "before", not in "after"');
  assert.equal(r.rulesAfter, 30);
  assert.deepEqual(r.opened, [{ path: '11-SPEC.md', letters: 400 }, { path: '11-UI-SPEC.md', letters: 50 }, { path: 'tdd.md', letters: 30 }]);
  assert.equal(r.half, false);
  assert.equal(countBuild(thin(use('Read', { file_path: `${P}11-SPEC.md` }, 'x'.repeat(501), 5)), 'gsdt-builder').half, true);
});

test('a session that was cut: how often, and how often before the first file; a file of .planning is no first file', () => {
  const cut = { type: 'system', subtype: 'compact_boundary', timestamp: at(9) };
  const r = countBuild([...thin([cut, ...use('Write', { file_path: `${P}deferred-items.md` }, 'ok', 10)]), cut], 'gsdt-builder');
  assert.deepEqual([r.cut, r.cutBefore], [2, 1]);
  assert.equal(r.minutesToFirst, 1);
  assert.equal(countBuild([order('x'), ...use('Edit', { file_path: '/w/a.ts' }, 'ok', 1)], 'gsd-executor').minutesToFirst, 0);
});

test('a file written by the shell is a first file too; what the shell only prints, saves for itself or compares is none', () => {
  const first = (command: string): boolean => countBuild([order('x'), ...use('Bash', { command }, 'ok', 6)], 'gsd-executor').minutesToFirst !== null;
  for (const c of ["cat > src/a.js <<'E'\nx\nE", 'mkdir -p src; printf "x" >> src/a.js', 'echo x | tee src/a.js', "sed -i '' 's/a/b/' src/a.js", "perl -0pi -e 's/a/b/' src/a.js"]) assert.equal(first(c), true, c);
  for (const c of ['npm test > /tmp/o.txt 2>&1', 'git rev-parse HEAD > "$L"', "echo '*' > .gsd/tdd-evidence/.gitignore", 'cat src/a.js 2>/dev/null', "node -e 'console.log(1 > 0)'", 'cat > .planning/x.md <<E\nE', 'echo x > /private/tmp/a']) assert.equal(first(c), false, c);
});

test('a row that stands twice in the record counts once', () => {
  const ev = thin(), twice = ev.flatMap((e) => [e, e]);
  const a = countBuild(ev, 'gsdt-builder'), b = countBuild([ev[0] as object, ...twice.slice(2), ...ev.slice(1)], 'gsdt-builder');
  assert.deepEqual(b, a);
});
