// src/builder-count.ts: what a builder read, and whether its build was THIN at all (docs/thin-builder-test.md)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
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
  assert.deepEqual([r.order, r.before, r.papers, r.papersRead, r.cut, r.cutBefore, r.minutesToFirst], [5000, 300 + SHEET.length + 500 + 70, 1000, 0, 0, 0, 1]);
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

const PART5 = '# Sheet of plan 11-10\n\n- .planning/phases/11-x/11-SPEC.md (400 letters): A, B\n- .planning/phases/11-x/11-UI-SPEC.md (500 letters): C\n- .planning/phases/11-x/11-01-SUMMARY.md (100 letters): D\n';
const real = (before: Any[], after: Any[]): Any[] => [order('Execute plan 10. Read .planning/phases/11-x/11-10-PLAN.md'), ...before, ...use('Bash', { command: 'gsdt-sheet 11-10' }, SHEET, 2),
  ...use('Read', { file_path: '/m/.git/worktrees/a/gsdt-sheets/11-10.md' }, PART5.split('\n').map((l, i) => `${i + 1}\t${l}`).join('\n'), 3), ...after, ...use('Write', { file_path: '/w/server/b.ts' }, 'ok', 60)];
const of = (before: Any[], after: Any[] = []): ReturnType<typeof countBuild> => countBuild(real(before, after), 'gsdt-builder');
const sh = (command: string, letters: number): Any[] => use('Bash', { command }, 'x'.repeat(letters), 5);

test('papers are counted over the whole session, against the very list that the sheet stands in for', () => {
  // before the sheet too, and SUMMARYs: they are in the number that gsdt-sheet says
  const r = of(use('Read', { file_path: `${P}11-SPEC.md` }, 'x'.repeat(400), 1), use('Read', { file_path: `${P}11-01-SUMMARY.md` }, 'x'.repeat(100), 5));
  assert.deepEqual([r.papers, r.papersRead, r.half], [1000, 500, false]);
  assert.deepEqual(r.opened, [{ path: '11-SPEC.md', letters: 400 }, { path: '11-01-SUMMARY.md', letters: 100 }]);
  assert.equal(of([], [...sh('cat .planning/phases/11-x/11-UI-SPEC.md', 500), ...sh('sed -n 1,2p .planning/phases/11-x/11-SPEC.md', 1)]).half, true);
  // the own plan and SUMMARY are none of them; a paper that the plan does not list is told apart
  const o = of([], [...use('Read', { file_path: `${P}11-10-PLAN.md` }, 'x'.repeat(99)), ...use('Read', { file_path: `${P}11-10-SUMMARY.md` }, 'x'.repeat(98)), ...use('Read', { file_path: '/w/.planning/ROADMAP.md' }, 'x'.repeat(97))]);
  assert.deepEqual([o.papersRead, o.others, o.opened], [0, 97, [{ path: 'ROADMAP.md', letters: 97 }]]);
  const others = (c: string): number => of([], sh(c, 50)).others;
  for (const c of ['cd .planning && cat ROADMAP.md', 'cat .planning/research/notes.md', 'cat .planning/phases/10-y/10-SPEC.md']) assert.equal(others(c), 50, c);
  for (const c of ['cat CLAUDE.md', 'cat .planning/phases/11-x/11-BUILD-NOTES.md', 'cat .planning/phases/11-x/deferred-items.md', 'cat docs/how-to.md']) assert.equal(others(c), 0, c);
});

test('a paper is found wherever its name stands in a command: after cd, as the second file, in a loop, in braces, by a star, in a search', () => {
  const read = (c: string, n: number): number => of([], sh(c, n)).papersRead;
  assert.equal(read('cd /w/.planning/phases/11-x && cat 11-SPEC.md', 400), 400);
  // the plan and two papers in one answer: no more than these two have
  assert.equal(read('cat .planning/phases/11-x/11-10-PLAN.md .planning/phases/11-x/11-SPEC.md .planning/phases/11-x/11-UI-SPEC.md', 5000), 900);
  assert.equal(read('cd .planning/phases/11-x; for f in 11-SPEC 11-UI-SPEC; do cat $f.md; done', 900), 900);
  assert.equal(read('cat .planning/phases/11-x/11-{SPEC,UI-SPEC}.md', 900), 900);
  assert.equal(read('cat .planning/phases/11-x/*-SUMMARY.md', 100), 100);
  assert.equal(read('cat .planning/phases/11-x/*.md', 1000), 1000);
  assert.equal(read('grep -rn "price" .planning/phases/11-x', 70), 70);
  assert.equal(of([], use('Grep', { pattern: 'price', path: '/w/.planning' }, 'x'.repeat(70))).papersRead, 70);
  assert.equal(of([], use('Grep', { pattern: 'x', path: '/w/.planning/phases/11-x', glob: '11-SPEC.md' }, 'x'.repeat(60))).opened[0]?.path, '11-SPEC.md');
  // these read none
  for (const c of ['npm test', 'git log --oneline -- .planning', 'ls .planning/phases/11-x', 'cat server/a.ts', 'grep -rn "price" server', 'cat 11-SPEC.mdx']) assert.equal(read(c, 300), 0, c);
});

test('a sheet that is printed by the same command that makes it is read too', () => {
  const r = countBuild([order('x'), ...use('Bash', { command: 'f=$(gsdt-sheet 11-10 | sed -n "s/^Sheet: //p"); cat "$f"; gsdt-sheet 11-10' }, PART5 + SHEET), ...sh('cat 11-SPEC.md', 400), ...use('Write', { file_path: '/w/server/b.ts' }, 'ok', 60)], 'gsdt-builder');
  assert.deepEqual([r.thin, r.papersRead], [true, 400], r.why);
});

test('rules of gsd-core: counted over the whole session; a few are fine, the long files are no THIN build', () => {
  const few = of(use('Read', { file_path: '/h/.claude/gsd-core/references/tdd.md' }, 'x'.repeat(20_000), 1), sh("sed -n '/<a>/,/<.a>/p' ~/.claude/agents/gsd-executor.md", 10_000));
  assert.deepEqual([few.rulesRead, few.thin], [30_000, true], few.why);
  const many = of(sh('cd ~/.claude/gsd-core && cat workflows/execute-plan.md', 30_001));
  assert.equal(many.thin, false);
  assert.match(many.why, /it read 30001 letters of gsd-core's rules/);
  // a rule and a paper in one answer
  const both = of([], sh('cat ~/.claude/gsd-core/templates/summary.md .planning/phases/11-x/11-SPEC.md', 1400));
  assert.deepEqual([both.papersRead, both.rulesRead], [400, 1000]);
  assert.equal(of([], sh('cat ~/.claude/gsd-core/references/git-integration.md', 40)).rulesRead, 40);
  assert.equal(of([], sh('node ~/.claude/gsd-core/bin/gsd-tools.cjs query x', 500)).rulesRead, 0);
});

test('a file that the order points to is part of the order; a long one is a pasted order, for FULL too', () => {
  const run = (n: number, type = 'gsdt-builder'): ReturnType<typeof countBuild> => { const ev = real(use('Read', { file_path: '/tmp/x/brief-02.md' }, 'x'.repeat(n), 1), []); (ev[0] as { message: Any }).message.content = 'Plan 10. First read /tmp/x/brief-02.md and follow it. Read .planning/phases/11-x/11-10-PLAN.md, CLAUDE.md.'; return countBuild(ev, type); };
  const r = run(40_000);
  assert.deepEqual([r.thin, r.pasted, r.brief], [false, true, 40_000]);
  assert.match(r.why, /its order has \d+ letters, 40000 of them in a file that it points to/);
  assert.deepEqual([run(500).thin, run(500).pasted], [true, false]);
  assert.equal(run(40_000, 'gsd-executor').pasted, true);
  const own = real(use('Read', { file_path: '/w/CLAUDE.md' }, 'x'.repeat(40_000), 1), []);
  (own[0] as { message: Any }).message.content = 'Plan 10. Read CLAUDE.md and .planning/phases/11-x/11-10-PLAN.md';
  assert.equal(countBuild(own, 'gsdt-builder').brief, 0);
  assert.equal(of(use('Read', { file_path: '/w/CLAUDE.md' }, 'x'.repeat(40_000), 1)).brief, 0);
});

test('tools/builder-count.ts: names the builder and its model, and says when a build is void', () => {
  const d = mkdtempSync(path.join(os.tmpdir(), 'count-')), put = (name: string, type: string, ev: Any[]): void => {
    writeFileSync(path.join(d, `agent-${name}.jsonl`), ev.map((e) => JSON.stringify(e)).join('\n'));
    writeFileSync(path.join(d, `agent-${name}.meta.json`), JSON.stringify({ agentType: type, description: name, model: 'sonnet' }));
  };
  put('one', 'gsdt-builder', real([], []));
  put('two', 'gsd-executor', [order('x'.repeat(40_000)), ...use('Write', { file_path: '/w/a.ts' }, 'ok', 9)]);
  put('reader', 'gsd-verifier', [order('x')]);
  const out = spawnSync(process.execPath, [fileURLToPath(new URL('../../tools/builder-count.ts', import.meta.url)), d], { encoding: 'utf8' }).stdout;
  assert.match(out, /^one \(gsdt-builder, sonnet = claude-x\): THIN$/m);
  assert.match(out, /^two \(gsd-executor, sonnet = claude-x\): not THIN: gsd-executor built it$/m);
  assert.equal(out.match(/PASTED ORDER/g)?.length, 1);
  assert.doesNotMatch(out, /reader/);
  rmSync(d, { recursive: true, force: true });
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

test('a file written by a python or node script is a first file too; a script that reads, or writes its own notes, is none', () => {
  const first = (command: string): boolean => countBuild([order('x'), ...use('Bash', { command }, 'ok', 6)], 'gsd-executor').minutesToFirst !== null;
  const py = (body: string, run = 'python3 -'): string => `cd /w && ${run} <<'EOF'\n${body}\nEOF\nnpm test`;
  for (const c of [
    py("p='src/a.ts'\ns=open(p).read()\nopen(p,'w').write(s.replace('a','b'))"), py("open('src/a.ts', 'w').write('x')"), py("open('src/a.ts', mode='a').write('x')"),
    py("import pathlib\ndef sub(path, a, b):\n    p = pathlib.Path(path)\n    p.write_text(p.read_text().replace(a, b))\nsub('src/a.ts', 'a', 'b')"), py("from pathlib import Path\nPath('a.json').write_bytes(b'x')", 'python -'),
    py("def edit(p, pairs):\n    open(p,'w').write('x')\nedit('server/db.ts', [])", 'bash "$TMPDIR/pin.sh" && python3 -'),
    // it reads its text out of its own notes, and writes the project
    py("p='scripts/a.mjs'\nnew=open('.gsd/x/walks.js').read()\nopen(p,'w').write(new)"),
    "cat > \"$TMPDIR/e.mjs\" <<'EOF'\nimport { writeFileSync } from 'node:fs'\nconst file = 'scripts/a.mjs'\nwriteFileSync(file, code)\nEOF\nnode \"$TMPDIR/e.mjs\"",
    "node -e \"require('fs').appendFileSync('src/a.ts', 'x')\"", "python3 -c \"open('src/a.ts','w').write('x')\"",
  ]) assert.equal(first(c), true, c);
  for (const c of [
    py("print(open('src/a.ts').read())"), py("s=open('src/a.ts', 'r').read()\nprint(s.count('write('))"), py("open('.gsd/tdd-evidence/a.json','w').write('x')"), py("open('/tmp/a.json','w').write('x')"),
    py("out='.gsd/a.json'\ns=open('src/a.ts').read()\nopen(out,'w').write(s)"), py("import pathlib\no = pathlib.Path('.planning/a.md')\no.write_text(open('src/a.ts').read())"),
    py("s=open('src/a.ts').read()\nopen('.gsd/a.json','w').write(s)"), "cat > .gsd/notes.md <<'E'\nopen('src/a.ts','w')\nE",
    "cat .gsd/x.json | node -e 'console.log(1)'", "grep -n \"writeFileSync('src/a.ts'\" src/b.ts; node --check src/b.ts",
  ]) assert.equal(first(c), false, c);
});

test('whatever wrote it: the first commit with a file of the project is the latest that its first file can be', () => {
  const r = (...cs: string[]): number | null => countBuild([order('x'), ...cs.flatMap((command, i) => use('Bash', { command }, 'ok', 60 * (i + 1)))], 'gsd-executor').minutesToFirst;
  assert.equal(r('/tmp/edit.sh', 'git add src/a.ts && git commit -q -m "x"'), 2);
  assert.equal(r('git add .planning/a.md', 'git add src/a.ts', 'npm test', "git commit -m 'x'"), 4, 'added before, in another command');
  for (const c of ['git add -A && git commit -m x', 'git add . && git commit -m x', 'git commit -qam "x"', 'git commit -a -m x', 'git commit --all -m x', 'git -C /w add src/a.ts && git -C /w commit -m x', 'git commit -m x -- src/a.ts', 'git add "src/a b.ts" \\\n  src/c.ts && git commit -F - <<E\nx\nE']) assert.equal(r(c), 1, c);
  for (const c of ['git add .planning/a.md .gsd/b.json && git commit -m "src/a.ts is done"', 'git add -A .planning && git commit -m x', 'git add .planning/a.md \\\n  .gsd/b.json && git commit -m x', 'git add src/a.ts', 'git log --grep "git commit"', 'git commit --help', 'git commit -m x']) assert.equal(r(c), null, c);
  // what an earlier commit took is not in the next one
  assert.equal(r('git add .planning/a.md && git commit -m x', 'git add .planning/b.md && git commit -m y'), null);
  // the cut between the script and the commit counts as before the first file only when nothing was seen earlier
  const cut = { type: 'system', subtype: 'compact_boundary', timestamp: at(90) };
  const late = countBuild([order('x'), ...use('Bash', { command: "python3 - <<E\nopen('src/a.ts','w').write('x')\nE" }, 'ok', 60), cut, ...use('Bash', { command: 'git add src/a.ts && git commit -m x' }, 'ok', 120)], 'gsd-executor');
  assert.deepEqual([late.minutesToFirst, late.cutBefore, late.cut], [1, 0, 1]);
});

test('a row that stands twice in the record counts once', () => {
  const ev = thin(), twice = ev.flatMap((e) => [e, e]);
  const a = countBuild(ev, 'gsdt-builder'), b = countBuild([ev[0] as object, ...twice.slice(2), ...ev.slice(1)], 'gsdt-builder');
  assert.deepEqual(b, a);
});
