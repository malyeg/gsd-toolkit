// A change that no picture shows is said in words (src/ui-changes.ts; docs/plan-late-screens.md, piece 3).
import assert from 'node:assert/strict';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { uiApprovalState, uiCodeState, uiGate, uiNewSinceYes } from '../../src/ui.ts';
import { phaseProof } from '../../src/proof.ts';
import { gsdt, git, tmp, WIN, write } from './g1-helpers.ts';
import { uiFixAll, uiFixCheck } from './ui-fixture.ts';

const read = (f: string): string => readFileSync(f, 'utf8');
function approved() {
  const repo = tmp('changes'), dir = `${repo}/.planning/phases/05-shop`, file = (n: string): string => `${dir}/05-${n}.md`;
  const ui = (...a: string[]) => gsdt('ui', [a[0]!, '5', '--repo', repo, ...a.slice(1)]);
  git(repo, 'init', '-q', '-b', 'develop');
  write(`${repo}/.gsd.conf`, 'base = develop\nui_gates = strict\n');
  write(`${repo}/src/app.js`, '1\n');
  git(repo, 'add', '-A'); git(repo, 'commit', '-qm', 'init'); git(repo, 'checkout', '-q', '-b', 'phase-5-shop');
  write(file('LAYOUT'), 'user: staff\nsketch: skip x\npages: /, /cart\ntasks: none owner agreed\n');
  uiFixAll(dir, '05');
  /** the check again, with the same pictures */
  const check = (): void => uiFixCheck(dir, '05', 'passed', 'cap1', uiCodeState(repo));
  check();
  write(file('UI-REVIEW'), '---\ncapture: cap1\n---\nfine\n');
  const yes = (): void => { assert.equal(ui('sheet').status, 0); const r = ui('approve'); assert.equal(r.status, 0, r.out); git(repo, 'add', '-A'); git(repo, 'commit', '-qm', 'evidence', '--allow-empty'); };
  yes();
  const save = (f: string, t: string): void => { write(`${repo}/${f}`, t); git(repo, 'add', '-A'); git(repo, 'commit', '-qm', f); check(); };
  const answer = (said: string, by = 'checked by a fresh helper: it reads the total anew'): void => write(file('UI-CHANGES'), read(file('UI-CHANGES')).replace(/ \|  \| $/gm, ` | ${said} | ${by}`));
  return { repo, dir, file, ui, yes, save, check, answer, gate: () => uiGate(repo, dir, '05') };
}

test('a product file changed and no picture shows it: no yes holds until a line says what changed', () => {
  const p = approved();
  assert.equal(p.gate(), '');
  p.save('tests/app.test.js', '1\n');
  assert.equal(p.gate(), '', 'a test needs no line');
  p.save('src/app.js', '2\n');
  assert.match(p.gate(), /^ui-look\|changes\|1 file\(s\) changed .*src\/app\.js \(no line\)/);
  assert.notEqual(p.ui('approve').status, 0);
  assert.equal(p.ui('look').status, 0);
  assert.match(read(p.file('UI-CHANGES')), /^- src\/app\.js@[0-9a-f]{12} \| {2}\| $/m);
  assert.match(p.gate(), /no answer/);
  p.answer('nothing visible: only a name in the code', '');
  assert.match(p.gate(), /not checked by a fresh reviewer/);
});

test('nothing visible keeps the yes; a change that a user sees goes to the owner; the next yes starts anew', () => {
  const p = approved();
  p.save('src/app.js', '2\n'); p.ui('look');
  p.answer('nothing visible: only a name in the code');
  assert.equal(p.gate(), '');
  assert.ok(phaseProof({ main: p.repo, checkout: p.repo, phase: { pd: p.dir, p: '05', n: '5' } as never }).notTested.some((x) => x.includes('called invisible: src/app.js: only a name in the code')));
  p.save('src/app.js', '3\n');
  assert.match(p.gate(), /no line/, 'another state of the file is another change');
  p.ui('look');
  p.answer('no picture: the error at a lost line says Try again');
  assert.deepEqual(uiNewSinceYes(p.dir, '05'), ['in no picture: src/app.js: the error at a lost line says Try again']);
  assert.match(p.gate(), /^ui-approve\|stale\|/);
  assert.match(p.ui('sheet').out, /in no picture — tell the user[\s\S]*Try again \(src\/app\.js\)/);
  const sheet = (): string => read(`${p.dir}/05-SHOTS/index.html`);
  assert.match(sheet(), /<b>in no picture<\/b>: the error at a lost line says Try again/);
  p.ui('sheet');
  assert.equal(sheet().split('Changed since your last yes').length, 2, 'once');
  assert.ok(phaseProof({ main: p.repo, checkout: p.repo, phase: { pd: p.dir, p: '05', n: '5' } as never }).notTested.every((x) => !x.includes('Try again')));
  p.yes();
  assert.equal(p.gate(), '');
  assert.equal(uiApprovalState(p.dir, '05'), 'ok');
  p.save('src/app.js', '2\n');
  assert.match(p.gate(), /no line/, 'the line from before this yes is about another change');
});

test('a picture that did not change shows nothing, and only pictures of the check count', () => {
  const p = approved();
  p.save('src/app.js', '2\n'); p.ui('look');
  p.answer('shown: home-375-aaaaaa.png, the button is green');
  assert.match(p.gate(), /did not change, so it does not show this/);
  write(p.file('UI-CHANGES'), read(p.file('UI-CHANGES')).replace('home-375-aaaaaa', 'other'));
  assert.match(p.gate(), /names no picture/);
});

test('a yes from before, and a yes whose commit is gone', () => {
  const p = approved(), yes = read(p.file('UI-APPROVAL'));
  assert.match(yes, /^built: [0-9a-f]{40}$/m);
  write(p.file('UI-APPROVAL'), yes.replace(/^built:.*\n/m, ''));
  p.save('src/app.js', '2\n');
  assert.equal(p.gate(), '');
  assert.ok(!existsSync(p.file('UI-CHANGES')));
  write(p.file('UI-APPROVAL'), yes.replace(/^built:.*$/m, `built: ${'a'.repeat(40)}`));
  assert.match(p.gate(), /^ui-approve\|stale\|git cannot tell/, 'a new yes is the way out, so that is the step');
  assert.equal(uiGate(p.repo, p.dir, '05', 'landed'), '', 'a phase that landed is not asked');
  p.yes();
  assert.equal(p.gate(), '');
});

test('what was not committed at the yes was seen by it', () => {
  const p = approved();
  write(`${p.repo}/src/app.js`, '5\n'); write(`${p.repo}/src/new.js`, '1\n'); p.check(); p.ui('sheet');
  p.ui('look'); p.answer('nothing visible: only a name in the code'); p.yes();
  assert.match(read(p.file('UI-APPROVAL')), /^loose: \[.*src\/app\.js@.*src\/new\.js@/m);
  p.check();
  assert.equal(p.gate(), '');
  write(`${p.repo}/src/later.js`, '1\n'); p.check();
  assert.match(p.gate(), /src\/later\.js \(no line\)/, 'a new file that nobody committed');
  rmSync(`${p.repo}/src/later.js`); p.check();
  assert.equal(p.gate(), '');
  p.save('src/new.js', '2\n');
  assert.match(p.gate(), /src\/new\.js \(no line\)/);
});

test('shown: does not help when the pictures of the yes are gone: the yes itself is old then', () => {
  const p = approved();
  p.save('src/app.js', '2\n'); p.ui('look');
  p.answer('shown: home-375-aaaaaa.png, the button is green');
  rmSync(path.join(p.repo, '.git/gsdt-galleries'), { recursive: true });
  assert.match(p.gate(), /^ui-approve\|stale\|/);
});

test('not asked: a phase that landed, a yes that was waived, and what the base branch changed', () => {
  const p = approved();
  p.save('src/app.js', '2\n');
  assert.match(p.gate(), /^ui-look\|changes/);
  assert.equal(uiGate(p.repo, p.dir, '05', 'landed'), '');
  git(p.repo, 'add', '-A'); git(p.repo, 'commit', '-qm', 'check');
  git(p.repo, 'checkout', '-q', 'develop'); write(`${p.repo}/src/base.js`, '1\n'); git(p.repo, 'add', 'src'); git(p.repo, 'commit', '-qm', 'base');
  git(p.repo, 'checkout', '-q', 'phase-5-shop'); git(p.repo, 'merge', '-q', '--no-edit', 'develop');
  p.check();
  assert.match(p.gate(), /^ui-look\|changes\|1 file/, 'src/base.js is not of this phase');
  const waived = p.ui('approve', '--waive', 'the owner said so');
  assert.equal(waived.status, 0, waived.out);
  p.save('src/app.js', '3\n');
  assert.doesNotMatch(p.gate(), /changes/);
});

test('the yes holds over the pictures for comparing, and the archive keeps both', () => {
  const p = approved(), shots = `${p.dir}/05-SHOTS`, twin = `${shots}/compare/home-375-aaaaaa.png`;
  write(twin, 'home with ####\n');
  p.yes();
  assert.equal(uiApprovalState(p.dir, '05'), 'ok');
  write(`${shots}/home-375-aaaaaa.png`, 'home at another time\n');
  assert.equal(uiApprovalState(p.dir, '05'), 'ok', 'only the clock is another one');
  write(twin, 'home with #### and another price\n');
  assert.equal(uiApprovalState(p.dir, '05'), 'stale');
});

test('a test is known by the end of its name, not by a word in it', () => {
  const p = approved();
  for (const f of ['src/a.test.ts', 'src/b.spec.jsx', 'pkg/c_test.go']) p.save(f, '1\n');
  assert.equal(p.gate(), '');
  for (const f of ['src/components/product-specs.tsx', 'src/speed-test.html', 'src/latest.js', 'src/my.test.data.json']) p.save(f, '1\n');
  assert.match(p.gate(), /4 file\(s\) changed/);
});

test('.gsd.conf: a line that says nothing about the app needs no answer, one that does needs it', () => {
  const p = approved(), conf = 'base = develop\nui_gates = strict\n';
  p.save('.gsd.conf', `${conf}planner = gsdt\n`);
  assert.equal(p.gate(), '');
  p.save('.gsd.conf', `${conf}ui_url = http://localhost:4000\n`);
  assert.match(p.gate(), /\.gsd\.conf \(no line\)/);
});

test('a change that was taken back asks nobody', () => {
  const p = approved();
  p.save('src/app.js', '2\n'); p.ui('look');
  p.answer('no picture: the error says Try again');
  assert.match(p.gate(), /^ui-approve\|stale\|/);
  p.save('src/app.js', '1\n');
  assert.equal(p.gate(), '');
});

test('moved and oddly named files: the old name counts too, and each one can be answered', () => {
  const p = approved();
  git(p.repo, 'mv', 'src/app.js', 'src/app2.js'); p.check(); p.ui('look');
  assert.match(read(p.file('UI-CHANGES')), /^- src\/app\.js@gone/m);
  assert.match(read(p.file('UI-CHANGES')), /^- src\/app2\.js@[0-9a-f]{12}/m);
  p.answer('nothing visible: only another name');
  assert.equal(p.gate(), '');
  const odd = ['src/a b.js', 'src/größe.js', 'src/a|b.js', 'src/x@2x.js', '-x.js', ...(WIN ? [] : ['src/two\nlines.js', '"quoted".js'])].filter((f) => !WIN || !/[|]/.test(f));
  for (const f of odd) write(`${p.repo}/${f}`, '1\n');
  p.check(); p.ui('look');
  assert.match(p.gate(), new RegExp(`${odd.length} file\\(s\\)`));
  p.answer('nothing visible: only a name in the code');
  assert.equal(p.gate(), '');
});

test('git is asked once for all files, not once for each', () => {
  const p = approved(), log = path.join(p.repo, '..', 'git.log');
  const starts = (): number => { rmSync(log, { force: true }); process.env.GIT_TRACE2_EVENT = log; try { p.gate(); } finally { delete process.env.GIT_TRACE2_EVENT; } return read(log).split('\n').filter((l) => l.includes('"event":"start"')).length; };
  p.save('src/app.js', '2\n');
  const one = starts();
  for (let i = 0; i < 60; i++) write(`${p.repo}/gen/${i}.js`, `${i}\n`);
  p.save('src/app.js', '3\n');
  assert.match(p.gate(), /61 file/);
  assert.equal(starts(), one);
});
