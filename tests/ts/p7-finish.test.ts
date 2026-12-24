// gsdt-finish: the TypeScript command behind bin/gsdt-finish on its own copy of a fixture project. Every step's
// stdout, stderr, exit code and the files/commits/branches/worktrees left behind are compared with
// the saved goldens in tests/golden/p7-finish/. Regenerate with UPDATE_GOLDEN=1 and review the diff.
// Run: node --test tests/ts/p7-finish.test.ts
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { test } from './golden.ts';
import {
  E,
  RACE_CONF,
  TRACKER_CONF,
  addTracker,
  commitAll,
  batch,
  fin,
  git,
  makeSide,
  noGhPath,
  onMain,
  phase,
  racer,
  runStep,
  scenario,
  sub,
  tools,
  write,
  type Side,
} from './p7-helpers.ts';

const T = (s: Side): void => tools(s);
const both = (...fs: Array<(s: Side) => void>) => (s: Side): void => fs.forEach((f) => f(s));
const P = both(T, (s) => void phase(s));
const wt = (s: Side, d = 'phase-1-catalog'): string => path.join(s.wtdir, d);
const tmpCwd = (): string => mkdtempSync(path.join(tmpdir(), 'gsd-p7-'));
const TK = '# Roadmap\n\n### Phase 1: catalog tk-ABC-1\n';

test('--help is the same text, wherever it sits', () => {
  scenario({}, null, [
    fin(['--help'], { rc: 0, out: /^gsdt-finish — finish a GSD phase: merge back, push, clean up\n/ }),
    fin(['-h'], { rc: 0 }),
    fin(['1', '--pr', '--help'], { rc: 0 }),
    fin(['--bogus', '--help'], { rc: 1 }), // the first problem wins
  ]);
});

test('usage errors', () => {
  scenario({}, P, [
    fin(['--bogus'], { rc: 1, err: /✖ unknown flag: --bogus \(see gsdt-finish --help\)\n/ }),
    fin(['--repo'], { rc: 1, err: /✖ --repo needs a value/ }),
    fin(['1', '2'], { rc: 1, err: /✖ unexpected argument: 2/ }),
    fin(['--repo', '/nonexistent/x', '1'], { rc: 1, err: /✖ --repo path not found: \/nonexistent\/x/ }),
    fin(['--pr', '--draft', '--bogus'], { rc: 1 }),
    fin([], { rc: 1, err: /✖ no phase given and current branch 'main' is not a phase-\* or batch-\* worktree\n✖ usage: gsdt-finish \[N \| phase-N-slug \| batch-…\] \[--repo <path>\]\n/ }),
    fin(['foo'], { rc: 1, err: /✖ finish requires a phase number, a phase-N-slug branch or a batch-\* branch/ }),
    fin(['phase-x'], { rc: 1 }),
    fin(['1.'], { rc: 1 }),
    fin([''], { rc: 1, err: /no phase given/ }),
  ]);
  scenario({}, null, [fin(['1'], { rc: 1, err: /✖ not inside a git repo — cd into the repo\/worktree or pass --repo <path>/, cwd: tmpCwd })]);
  scenario({}, both(T, (s) => {
    phase(s);
    git(s.R, 'branch', 'phase-1-catalog-pr', 'phase-1-catalog');
  }), [
    fin(['phase-1-catalog-pr'], { rc: 1, err: /✖ finish the phase branch, not a PR-helper branch/ }),
    fin(['9'], { rc: 1, err: /no 'phase-9-\*' branch found/ }),
  ]);
  // no base branch can be told (detached HEAD in a repo with neither develop nor main)
  scenario({ conf: null }, both(T, (s) => {
    git(s.R, 'branch', '-m', 'trunk');
    git(s.R, 'checkout', '-q', '--detach');
  }), [fin(['1'], { rc: 1, err: /✖ could not determine the base branch — set 'base = <branch>' in .*\/\.gsd\.conf/ })]);
});

test('--repo from outside the repo, by number and by branch', () => {
  scenario({}, P, [fin((s) => ['1', '--repo', s.R], { cwd: tmpCwd, rc: 0, out: /If your shell was inside the removed worktree: {2}cd .*shop\n$/ })]);
  scenario({}, P, [fin((s) => ['--repo', wt(s), 'phase-1-catalog'], { cwd: tmpCwd, rc: 0 })]);
});

test('no argument: the branch of the worktree it runs in', () => {
  scenario({}, P, [fin([], { cwd: (s) => wt(s), rc: 0, out: /▶ syncing local 'main'[^]*merged into 'main', pushed, and cleaned up\.\n\nIf your shell/ })]);
  scenario({ conf: 'install = none\ntest = none\nflow = strict\nui_gates = strict\n' }, both(T, (s) => void batch(s)), [fin([], { cwd: (s) => wt(s, 'batch-2026-11-09-fix'), rc: 0 })]);
  scenario({}, both(T, (s) => void batch(s)), [fin(['batch-2026-11-09-fix'], { rc: 0 })]);
  scenario({}, both(T, (s) => void batch(s, 'batch-2026-11-09-fix', { 'b.txt': 'x' })), [fin(['batch-nope'], { rc: 1, err: /branch 'batch-nope' not found/ })]);
  // a worktree on another kind of branch
  scenario({}, both(T, (s) => {
    git(s.R, 'worktree', 'add', '-q', '-b', 'feature-x', path.join(s.wtdir, 'feature-x'));
  }), [fin([], { cwd: (s) => wt(s, 'feature-x'), rc: 1, err: /current branch 'feature-x' is not a phase-\* or batch-\*/ })]);
});

test('the main checkout is switched back to the base branch when clean', () => {
  scenario({}, both(P, (s) => git(s.R, 'checkout', '-qb', 'parked')), [
    fin(['1'], { rc: 0, out: /▶ main checkout was on 'parked' — switching to 'main'…\n/ }),
  ]);
  scenario({}, both(P, (s) => {
    git(s.R, 'checkout', '-qb', 'parked');
    write(path.join(s.R, 'wip.txt'), 'wip');
  }), [
    fin(['1'], { rc: 1, err: /✖ main checkout is on 'parked' with uncommitted changes — clean it up, then re-run/ }),
  ]);
  // the base branch to switch to does not exist locally
  scenario({ conf: 'install = none\ntest = none\nbase = gone\n' }, P, [fin(['1'], { rc: 1, err: /pathspec 'gone' did not match/ })]);
});

test('the worker\'s verdict is the command\'s: no "cd" line when it fails', () => {
  scenario({ conf: 'install = none\ntest = false\n' }, P, [fin(['1'], { rc: 1, err: /tests failed \(before merge\)/, not: /If your shell/ })]);
  scenario({}, both(P, (s) => onMain(s, { 'f.txt': 'main\n' })), [
    fin(['1'], { rc: 1, err: /merge conflict/, not: /If your shell/ }),
  ]);
  // lands with the files the tests left in the worktree removed
  scenario({ conf: 'install = none\ntest = mkdir -p cov && echo a > cov/out\n' }, P, [fin(['1'], { rc: 0, out: /removing files the tests left/ })]);
  // a push that never works
  scenario({}, both(P, (s) => write(path.join(s.origin, 'hooks/pre-receive'), '#!/bin/sh\nexit 1\n', 0o755)), [fin(['1'], { rc: 1, err: /could not push/ })]);
  // a competing session
  scenario({ conf: RACE_CONF }, both(T, racer, (s) => void phase(s)), [fin(['1'], { rc: 0, out: /push rejected/ })]);
  scenario({ noOrigin: true }, P, [fin(['1'], { rc: 0, out: /skipping push/ })]);
  // a stale lock is reclaimed once (finish takes it; the worker is told it is held)
  scenario({}, both(P, (s) => {
    write(path.join(s.R, '.git/gsd-cmd.lock/pid'), '2999999\n');
  }), [fin(['1'], { rc: 0, out: /^▶ reclaimed stale gsd lock \(owner PID 2999999 no longer running\)\n/ })]);
});

test('an old repo (before 0.10.0) is refused', () => {
  scenario({ files: { 'scripts/gsd-new-worktree-feature.sh': '#!/bin/sh\n' } }, P, [
    fin(['1'], { rc: 1, err: /this repo uses the old gsd-\* names \(before 0\.10\.0\) — run: gsdt-migrate --apply\n {2}\(in .*shop; plain gsdt-migrate first shows what it changes\)\n/ }),
  ]);
});

test('an old tracker setup (before 0.23.0) is ignored: no tracker child after the merge or on --pr', () => {
  // the repo's tracker script logs every call to tracker.log: the file must never appear
  const old = { roadmap: TK, conf: TRACKER_CONF };
  scenario(old, both(P, addTracker), [fin(['1'], { rc: 0, out: /merged into 'main', pushed, and cleaned up\.\n\nIf your shell/, not: /ticket|tracker(?![/\w-])/ })]);
  scenario(old, both(P, addTracker), [fin(['1', '--pr'], { rc: 0, not: /ticket|tracker(?![/\w-])/ })]);
});

test('finish audits the phase before merge once, even on a push retry, without editing it', () => {
  const s = makeSide('new', { conf: RACE_CONF });
  tools(s);
  racer(s);
  const text = '[missing](lost.md)\n';
  phase(s, '1', 'catalog', { '.planning/PROJECT.md': text });
  const result = runStep(s, fin(['1']));
  assert.equal(result.rc, 0, result.err);
  assert.match(result.out, /gsdt-compact.*before finish[^]*Fix 1 broken link at \.planning\/PROJECT.md:1[^]*▶ merging[^]*push rejected/);
  assert.equal(result.out.match(/Fix 1 broken link/g)?.length, 1);
  assert.equal(readFileSync(path.join(s.R, '.planning/PROJECT.md'), 'utf8'), text);
});

test('finish moves the size advisory before merge and retains the configured size limit', () => {
  const s = makeSide('new', { conf: 'test = none\nplanning_max_kib = 1\n' });
  tools(s);
  phase(s, '1', 'catalog', { '.planning/PROJECT.md': 'x'.repeat(2048) });
  const result = runStep(s, fin(['1']));
  assert.equal(result.rc, 0, result.err);
  assert.match(result.out, /gsdt-compact[^]*PROJECT.md.*1 KiB[^]*▶ merging/);
  assert.doesNotMatch(result.out, /Large planning files after merge/);
});

test('batch finish retains the existing size warning without running a phase audit', () => {
  const s = makeSide('new', {});
  tools(s);
  batch(s, 'batch-one', { '.planning/PROJECT.md': 'x'.repeat(70 * 1024) });
  const result = runStep(s, fin(['batch-one']));
  assert.equal(result.rc, 0, result.err);
  assert.match(result.out, /Large planning files after merge/);
  assert.doesNotMatch(result.out, /gsdt-compact before finish/);
});

test('finish --pr audits phase content before push even without an attached worktree', () => {
  const s = makeSide('new', {});
  tools(s);
  const dir = phase(s, '1', 'catalog', { 'AGENTS.md': '[missing](lost.md)' });
  git(s.R, 'worktree', 'remove', dir);
  const result = runStep(s, fin(['1', '--pr']));
  assert.equal(result.rc, 0, result.err);
  assert.match(result.out, /Fix 1 broken link at AGENTS.md:1[^]*▶ pushing 'phase-1-catalog'/);
});

test('an unreadable Markdown target warns without blocking finish', () => {
  if (process.platform === 'win32') return;
  const s = makeSide('new', {});
  tools(s);
  const dir = phase(s, '1', 'catalog', { 'AGENTS.md': '[missing](loop.md)' });
  symlinkSync('loop.md', path.join(dir, 'loop.md'));
  commitAll(dir, 'circular symlink');
  const result = runStep(s, fin(['1']));
  assert.equal(result.rc, 0, result.err);
  assert.match(result.out, /gsdt-compact.*could not complete[^]*▶ merging/);
});

test('finish reports skipped and deferred UAT checks once after landing', () => {
  const s = makeSide('new', { conf: RACE_CONF });
  tools(s);
  racer(s);
  const uat = '.planning/phases/03-tip-calculator/03-UAT.md';
  phase(s, '3', 'tip-calculator', {
    'f.txt': 'feature\n',
    [uat]: [
      '---',
      'status: complete',
      '---',
      '',
      '## Tests',
      '',
      '### 1. First visit and immediate results',
      'result: pass',
      '',
      '### 2. Resume the split on a phone',
      'result: skipped',
      'reason: Owner requested a manual follow-up.',
      '',
      '### 3. Hear a correction and the settled share',
      'result: deferred',
      '',
      '### 4. Correct the number of people',
      'result: pending',
      '',
      '## Summary',
      '',
      'skipped: 1',
      '',
    ].join('\r\n'),
  });

  const result = runStep(s, fin(['3']));
  assert.equal(result.rc, 0);
  assert.match(result.out, /push rejected/);
  assert.match(result.out, /merged into 'main', pushed, and cleaned up/);
  assert.equal(result.err.match(/merged with skipped or deferred UAT checks/g)?.length, 1);
  assert.ok(result.err.includes(`  - Resume the split on a phone\n  - Hear a correction and the settled share\n  See ${uat} for follow-up.\n`));
  assert.doesNotMatch(result.err, /First visit|Correct the number of people/);
});

test('finish reports deferred UAT checks when the main checkout stays behind', () => {
  const s = makeSide('new');
  tools(s);
  const uat = '.planning/phases/03-tip-calculator/03-UAT.md';
  phase(s, '3', 'tip-calculator', { 'f.txt': 'feature\n', [uat]: '---\nstatus: complete\n---\n\n## Tests\n\n### 1. Resume on a phone\nresult: deferred\n' });
  writeFileSync(path.join(s.R, 'f.txt'), 'someone else is editing\n');
  const result = runStep(s, fin(['3']));
  assert.equal(result.rc, 0, result.err);
  assert.match(result.err, /the main checkout was not moved to the merge/);
  assert.ok(result.err.includes(`  - Resume on a phone\n  See ${uat} for follow-up.\n`), result.err);
});

test('roadmap bookkeeping: the doctor note, quiet when there is none', () => {
  const rows = '  ⚠ T021 phase 1: no checklist row in ROADMAP.md\n  ✓ other check\n  ⚠ T022 Progress table has no row for phase 1\n  tick me\n';
  scenario({}, P, [fin(['1'], { rc: 0, env: E({ DOCTOR_OUT: rows }), out: /⚠ roadmap bookkeeping needs a hand \(the merge itself is fine\):\n {2}⚠ T021[^]*tick me\n {2}full report: gsdt-doctor\n\nIf your shell/ })]);
  scenario({}, P, [fin(['1'], { rc: 0, env: E({ DOCTOR_OUT: '  ✓ all fine\n' }), not: /bookkeeping/ })]);
  scenario({}, P, [fin(['1'], { rc: 0, not: /bookkeeping/ })]);
  // no gsdt-doctor on PATH: skipped
  scenario({}, both(P, (s) => rmSync(path.join(s.stub, 'gsdt-doctor'))), [fin(['1'], { rc: 0, env: E({ DOCTOR_OUT: 'tick' }), not: /bookkeeping/ })]);
  // a doctor that fails is ignored
  scenario({}, both(P, (s) => write(path.join(s.stub, 'gsdt-doctor'), '#!/bin/sh\nexit 127\n', 0o755)), [fin(['1'], { rc: 0 })]);
});

test('--pr: push the branch and open a PR, change nothing else', () => {
  scenario({}, P, [
    fin(['1', '--pr'], { rc: 0, out: /▶ pushing 'phase-1-catalog'…\n▶ opening PR phase-1-catalog → main…\nhttps:\/\/github\.com\/x\/y\/pull\/1\n\nWorktree kept\. After the PR merges: {2}gsdt-finish phase-1-catalog\n$/ }),
    fin(['1', '--pr'], { rc: 0 }), // again: nothing new to push, the PR call repeats
  ]);
  scenario({}, P, [fin(['1', '--pr', '--draft'], { rc: 0, out: /pull\/1/ }), fin(['phase-1-catalog', '--draft', '--pr'], { rc: 0 })]);
  scenario({}, P, [fin(['--pr'], { cwd: (s) => wt(s), rc: 0, out: /opening PR phase-1-catalog → main/ })]);
  // the first gh call (with --fill-verbose, stderr hidden) fails: the second runs
  scenario({}, P, [fin(['1', '--pr'], { rc: 0, env: E({ GH_MODE: 'first' }), out: /pull\/2/ })]);
  // both fail
  scenario({}, P, [fin(['1', '--pr'], { rc: 1, env: E({ GH_MODE: 'fail' }), err: /✖ gh pr create failed \(is origin a GitHub repo and gh authenticated\?\)/ })]);
  // no gh on PATH
  scenario({}, both((s) => tools(s, { gh: false }), (s) => void phase(s)), [fin(['1', '--pr'], { rc: 1, env: E((s) => ({ PATH: `${s.stub}${path.delimiter}${noGhPath}` })), err: /✖ --pr needs the GitHub CLI \(gh\) on PATH/ })]);
  // the title is the ROADMAP heading
  scenario({ roadmap: '# Roadmap\n\n### Phase 1: Catalog rework\n' }, P, [fin(['1', '--pr'], { rc: 0 })]);
  // a -pr helper branch is what gets pushed
  scenario({}, both(P, (s) => git(s.R, 'branch', 'phase-1-catalog-pr', 'phase-1-catalog')), [fin(['1', '--pr'], { rc: 0, out: /pushing 'phase-1-catalog-pr'…\n▶ opening PR phase-1-catalog-pr → main/ })]);
  // no origin: nothing to merge with, nowhere to push
  scenario({ noOrigin: true }, P, [fin(['1', '--pr'], { rc: 1, err: /✖ --pr needs the newest 'main' from origin, and it could not be fetched/ })]);
  // refusals before the push
  scenario({}, P, [
    fin(['9', '--pr'], { rc: 1, err: /✖ no phase-9-\* branch found/ }),
    fin(['phase-9-nope', '--pr'], { rc: 1, err: /✖ branch 'phase-9-nope' not found/ }),
    fin(['batch-nope', '--pr'], { rc: 1, err: /✖ branch 'batch-nope' not found/ }),
  ]);
  // a batch
  scenario({ conf: 'install = none\ntest = none\nflow = strict\nui_gates = strict\n' }, both(T, (s) => void batch(s)), [fin(['batch-2026-11-09-fix', '--pr'], { rc: 0, out: /opening PR batch-2026-11-09-fix → main/ })]);
  // the main checkout parked elsewhere is switched back first
  scenario({}, both(P, (s) => git(s.R, 'checkout', '-qb', 'parked')), [fin(['1', '--pr'], { rc: 0, out: /switching to 'main'/ })]);
  // failing tests: nothing pushed, no PR
  scenario({ conf: 'install = none\ntest = false\n' }, P, [fin(['1', '--pr'], { rc: 1, err: /✖ the tests failed on the trial merge[^]*✖ nothing was pushed, no PR was opened\n$/ })]);
});

test('--pr: the gates, with the worktree and without it', () => {
  const ui = { conf: 'install = none\ntest = none\nui_gates = strict\n' };
  const withUi = both(T, (s) => void phase(s, '1', 'catalog', { 'f.txt': 'x\n', '.planning/phases/01-catalog/01-UI-SPEC.md': '' }));
  scenario(ui, withUi, [
    fin(['1', '--pr'], { rc: 1, err: /UI steps are open \(ui_gates = strict\)[^]*✖ no PR was opened\n/ }),
    fin(['1', '--pr'], { rc: 0, env: E({ GSD_SKIP_GUARD: '1' }), err: /finishing anyway/ }),
  ]);
  const strict = { conf: 'install = none\ntest = none\nflow = strict\n' };
  const audit = both(T, (s) => void phase(s, '1', 'catalog', { 'f.txt': 'x\n', '.planning/phases/01-catalog/.gitkeep': '' }));
  scenario(strict, audit, [
    fin(['1', '--pr'], { rc: 1, err: /has no test audit \(flow = strict\)[^]*✖ no PR was opened/ }),
    fin(['1'], { rc: 1, err: /Nothing was merged\. The phase worktree is kept\./ }),
    fin(['1', '--pr'], { rc: 0, env: E({ GSD_SKIP_GUARD: '1' }) }),
  ]);
  scenario(strict, both(audit, (s) => git(s.R, 'worktree', 'remove', wt(s))), [fin(['1', '--pr'], { rc: 1, err: /has no test audit/ })]);
});

test('--repo given twice: the last one wins (as before)', () => {
  scenario({}, P, [fin((s) => ['--repo', '/nonexistent', '--repo', s.R, '1'], { cwd: tmpCwd, rc: 0 })]);
});

test('--pr: origin has commits on the phase branch that this clone lacks: the push fails, with the way on', () => {
  // no golden: git's own hints differ between versions
  const s = makeSide('new');
  P(s);
  racer(s);
  const other = path.join(s.root, 'racer');
  git(other, 'checkout', '-qb', 'phase-1-catalog');
  write(path.join(other, 'o.txt'), 'o');
  commitAll(other, 'theirs');
  git(other, 'push', '-q', 'origin', 'phase-1-catalog');
  const r = runStep(s, fin(['1', '--pr']));
  assert.equal(r.rc, 1, r.out);
  assert.match(r.err, /✖ push of 'phase-1-catalog' failed — if origin has newer commits, run 'git pull --rebase origin phase-1-catalog'/);
});

// ── --pr tests what it brings (docs/plan-proof-before-merge.md, part 1) ─────
const remoteBranches = (s: Side): string => git(s.origin, 'for-each-ref', '--format=%(refname:short)', 'refs/heads').trim();
const trees = (s: Side): number => git(s.R, 'worktree', 'list').trim().split('\n').length;
/** refused: nothing pushed, no PR, no throwaway worktree left, the base and the user's worktree untouched */
function prRefused(s: Side, err: RegExp, args = ['1', '--pr'], env: Record<string, string> = {}): void {
  const state = (): unknown => [remoteBranches(s), git(s.origin, 'rev-parse', 'main'), git(s.R, 'rev-parse', 'main'), trees(s), git(s.R, 'status', '--porcelain')];
  const before = state();
  const r = runStep(s, fin(args, { env: E(env) }));
  assert.equal(r.rc, 1, r.out + r.err);
  assert.match(r.err, err);
  assert.match(r.err, /✖ nothing was pushed, no PR was opened\n$/);
  assert.deepEqual(state(), before);
  assert.ok(!existsSync(path.join(s.root, 'gh.log')), 'no PR call');
}

test('--pr: the tests run on a trial merge with the newest base, and both commits are named', () => {
  // passes only with the phase's file and a commit that origin got meanwhile, in a tree that is nobody's worktree
  const s = makeSide('new', { conf: 'install = echo i > installed\ntest = [ -f f.txt ] && [ -f o.txt ] && [ -f installed ] && pwd -P\n' });
  tools(s);
  racer(s);
  const dir = phase(s);
  prRefused(s, /✖ the tests failed on the trial merge/); // o.txt is not on the base yet
  const other = path.join(s.root, 'racer');
  write(path.join(other, 'o.txt'), 'o');
  commitAll(other, 'theirs');
  git(other, 'push', '-q', 'origin', 'main');
  const local = git(s.R, 'rev-parse', 'main');
  const r = runStep(s, fin(['1', '--pr']));
  assert.equal(r.rc, 0, r.err);
  const head = git(s.R, 'rev-parse', 'phase-1-catalog').trim();
  const base = git(s.origin, 'rev-parse', 'main').trim();
  assert.ok(r.out.includes(`'phase-1-catalog' ${head}`) && r.out.includes(`'main' ${base}`), r.out);
  assert.match(r.out, /▶ tests \([^]*▶ pushing/);
  assert.ok(!r.out.includes(`${dir}\n`), 'not in the phase worktree');
  assert.ok(!existsSync(path.join(dir, 'installed')));
  assert.equal(trees(s), 2);
  assert.equal(git(s.R, 'rev-parse', 'main'), local, 'the local base is not touched');
});

test('--pr: the pre-merge script checks the trial merge of the helper branch when that is what is pushed', () => {
  const s = makeSide('new', { conf: 'install = none\n' });
  tools(s);
  onMain(s, { 'scripts/gsdt-premerge-check.sh': '#!/bin/sh\necho "script $1 $2 $GSDT_VALIDATION_STAGE"\ntest "$(cd "$GSDT_VALIDATION_DIR" && pwd -P)" = "$(pwd -P)"\ntest ! -f extra.txt\n' }, { mode: 0o755 });
  phase(s);
  git(s.R, 'branch', 'phase-1-catalog-pr', 'phase-1-catalog');
  const r = runStep(s, fin(['1', '--pr']));
  assert.equal(r.rc, 0, r.err);
  assert.match(r.out, /'phase-1-catalog-pr' [0-9a-f]{40}[^]*script phase-1-catalog-pr main combined/);
  // the helper holds a change the phase was never checked with: only the trial merge sees it
  const other = makeSide('new', { conf: 'install = none\ntest = [ ! -f extra.txt ]\n' });
  tools(other);
  phase(other);
  const h = path.join(other.root, 'h');
  git(other.R, 'worktree', 'add', '-q', '-b', 'phase-1-catalog-pr', h, 'phase-1-catalog');
  write(path.join(h, 'extra.txt'), 'x');
  commitAll(h, 'extra');
  git(other.R, 'worktree', 'remove', h);
  prRefused(other, /✖ the tests failed on the trial merge/);
});

test('--pr: a conflict with the newest base is refused in plain words', () => {
  const s = makeSide('new');
  P(s);
  onMain(s, { 'f.txt': 'main version\n' });
  prRefused(s, /'phase-1-catalog' does not merge with the newest 'main'\. Conflicts: f\.txt[^]*bring 'main' into the branch first/);
});

test('--pr: the same rules for no tests, a wrong premerge path and no phase folder', () => {
  const s = makeSide('new', { conf: 'install = false\n' });
  P(s);
  batch(s);
  prRefused(s, /✗ no tests: /); // said before the install, which would fail here
  prRefused(s, /✗ no tests: /, ['1', '--pr'], { GSD_SKIP_GUARD: '1' });
  prRefused(s, /✗ no tests: /, ['batch-2026-11-09-fix', '--pr']);
  write(sub(s, '.gsd.conf'), 'install = false\ntest = true\n');
  git(s.R, 'commit', '-qam', 'conf');
  git(s.R, 'push', '-q', 'origin', 'main');
  prRefused(s, /✖ the install \(false\) failed in the trial copy/);
  write(sub(s, '.gsd.conf'), 'install = none\ntest = true\npremerge = custom/check.sh\n');
  git(s.R, 'commit', '-qam', 'conf');
  git(s.R, 'push', '-q', 'origin', 'main');
  prRefused(s, /✗ premerge = custom\/check\.sh in \.gsd\.conf, but there is no such file/);

  const none = makeSide('new');
  tools(none);
  phase(none, '1', 'catalog', undefined, undefined, false);
  const r = runStep(none, fin(['1', '--pr']));
  assert.equal(r.rc, 1);
  assert.match(r.err, /✗ phase 1 has no phase folder[^]*✖ no PR was opened\n$/);
  assert.equal(remoteBranches(none), 'main');
  // opened on the user's word: said, logged, pushed
  const open = runStep(none, fin(['1', '--pr'], { env: E({ GSD_SKIP_GUARD: '1' }) }));
  assert.equal(open.rc, 0, open.err);
  assert.match(open.err, /⚠ no tests ran for this finish: \.gsd\.conf says test = none/);
  assert.match(readFileSync(sub(none, '.git/gsdt-finish.log'), 'utf8'), /"gate":"phase-folder"/);
});

test('--pr: a branch that moves while its tests run is not pushed', () => {
  const s = makeSide('new', { conf: 'install = none\ntest = git -C "$PHASE_WT" commit -q --allow-empty -m late\n' });
  P(s);
  const before = remoteBranches(s);
  const r = runStep(s, fin(['1', '--pr'], { env: E({ PHASE_WT: wt(s) }) }));
  assert.equal(r.rc, 1, r.out);
  assert.match(r.err, /'phase-1-catalog' got new commits while it was tested/);
  assert.equal(remoteBranches(s), before);
});

const trialCopies = (s: Side): string[] =>
  git(s.R, 'worktree', 'list', '--porcelain').split('\n').filter((l) => /^worktree .*gsdt-pr-trial\./.test(l)).map((l) => l.slice(9));

test('--pr: a trial copy left by a killed run is removed by the next one', { skip: process.platform === 'win32' && 'kill -9 on the parent' }, () => {
  const s = makeSide('new', { conf: 'install = none\ntest = kill -9 $PPID\n' });
  P(s);
  runStep(s, fin(['1', '--pr']));
  const left = trialCopies(s);
  assert.equal(left.length, 1, 'the killed run left its copy');
  write(sub(s, '.gsd.conf'), 'install = none\ntest = true\n');
  git(s.R, 'commit', '-qam', 'conf');
  git(s.R, 'push', '-q', 'origin', 'main');
  assert.equal(runStep(s, fin(['1', '--pr'])).rc, 0);
  assert.ok(!existsSync(path.dirname(left[0] as string)));
  assert.deepEqual(trialCopies(s), []);
});

test('--pr: a worktree that only looks like a trial copy is left alone', () => {
  const s = makeSide('new');
  P(s);
  const make = (parent: string, marker?: string): string => {
    git(s.R, 'worktree', 'add', '-q', '--detach', path.join(parent, 'tree'), 'main');
    write(path.join(parent, 'mine.txt'), 'mine');
    if (marker !== undefined) write(path.join(parent, 'gsdt-trial.json'), marker);
    return parent;
  };
  const own = JSON.stringify({ repo: realpathSync(sub(s, '.git')).split(path.sep).join('/') });
  const inTemp = (): string => mkdtempSync(path.join(tmpdir(), 'gsdt-pr-trial.'));
  const kept = [
    make(inTemp()), // no marker
    make(inTemp(), 'not json'),
    make(inTemp(), JSON.stringify({ repo: '/some/other/.git' })),
    make(path.join(s.root, 'gsdt-pr-trial.mine'), own), // not directly in the temp folder
  ];
  assert.equal(runStep(s, fin(['1', '--pr'])).rc, 0);
  for (const k of kept) {
    assert.ok(existsSync(path.join(k, 'mine.txt')) && existsSync(path.join(k, 'tree/.gsd.conf')), k);
    rmSync(k, { recursive: true });
  }
});

test('--pr: a folder link in the branch does not send an env file out of the trial copy', { skip: process.platform === 'win32' && 'symlinks' }, () => {
  const s = makeSide('new', { conf: 'install = none\ntest = true\n', files: { '.gitignore': '.env\n' } });
  tools(s);
  write(sub(s, 'apps/api/.env'), 'SECRET=1\n');
  const outside = path.join(s.root, 'outside');
  mkdirSync(path.join(outside, 'api'), { recursive: true });
  const dir = phase(s);
  symlinkSync(outside, path.join(dir, 'apps'));
  commitAll(dir, 'link');
  const r = runStep(s, fin(['1', '--pr']));
  assert.equal(r.rc, 0, r.err);
  assert.ok(!existsSync(path.join(outside, 'api/.env')), r.out);
  assert.match(r.out, /not copied \(a symbolic link is in the way\): apps\/api\/\.env/);
});

/** another session lands files on origin's main; this clone does not know yet */
function landElsewhere(s: Side, files: Record<string, string>): void {
  racer(s);
  const other = path.join(s.root, 'racer');
  for (const [f, c] of Object.entries(files)) write(path.join(other, f), c, f.endsWith('.sh') ? 0o755 : undefined);
  commitAll(other, 'theirs');
  git(other, 'push', '-q', 'origin', 'main');
}

test('--pr: the settings are those of the newest base, not of a stale main checkout', () => {
  const s = makeSide('new'); // here: test = none
  P(s);
  landElsewhere(s, { '.gsd.conf': 'install = echo base-install\ntest = echo base-test; false\n' });
  prRefused(s, /✖ the tests failed on the trial merge[^]*echo base-install/);

  const pm = makeSide('new');
  P(pm);
  landElsewhere(pm, { '.gsd.conf': 'install = none\ntest = none\npremerge = custom/check.sh\n', 'custom/check.sh': '#!/bin/sh\necho base-script >&2\nexit 1\n' });
  prRefused(pm, /base-script[^]*✖ custom\/check\.sh failed on the trial merge/);

  // .gsd.conf not tracked on the base: the main checkout's own file counts
  const own = makeSide('new', { conf: null });
  P(own);
  write(sub(own, '.gsd.conf'), 'install = none\ntest = false\n');
  prRefused(own, /✖ the tests failed on the trial merge/);
});

test('--pr: a tracked .gsd.conf that origin deleted is not read from a stale main checkout', () => {
  const s = makeSide('new'); // here, committed: test = none
  P(s);
  racer(s);
  const other = path.join(s.root, 'racer');
  git(other, 'rm', '-q', '.gsd.conf');
  write(path.join(other, 'Makefile'), 'test:\n\t@echo found-test >&2; false\n');
  commitAll(other, 'no conf');
  git(other, 'push', '-q', 'origin', 'main');
  prRefused(s, /found-test[^]*✖ the tests failed on the trial merge/);
  // the deletion is here too, and a local file came back: git did track it once
  git(s.R, 'pull', '-q', 'origin', 'main');
  write(sub(s, '.gsd.conf'), 'install = none\ntest = none\n');
  prRefused(s, /found-test[^]*✖ the tests failed on the trial merge/);
});

test('--pr: a check script that wants a clean tree gets one when the branch changed or removed it', () => {
  const clean = '#!/bin/sh\ngit status --porcelain >&2\necho ran-%s >&2\ntest -z "$(git status --porcelain)"\n';
  for (const change of ['edit', 'remove']) {
    const s = makeSide('new');
    tools(s);
    onMain(s, { 'scripts/gsdt-premerge-check.sh': clean.replace('%s', 'base') }, { mode: 0o755 });
    const dir = phase(s);
    if (change === 'edit') write(path.join(dir, 'scripts/gsdt-premerge-check.sh'), clean.replace('%s', 'own'), 0o755);
    else git(dir, 'rm', '-q', 'scripts/gsdt-premerge-check.sh');
    commitAll(dir, change);
    const tip = git(dir, 'rev-parse', 'HEAD').trim();
    const r = runStep(s, fin(['1', '--pr']));
    assert.equal(r.rc, 0, r.out + r.err);
    assert.match(r.err, change === 'edit' ? /ran-base[^]*ran-own/ : /ran-base/);
    assert.equal(git(s.origin, 'rev-parse', 'phase-1-catalog').trim(), tip);
    assert.equal(git(dir, 'rev-parse', 'HEAD').trim(), tip);
  }
});

test('--pr: the branch cannot turn its own tests off', () => {
  const s = makeSide('new', { conf: 'install = none\ntest = false\n' });
  tools(s);
  phase(s, '1', 'catalog', { '.gsd.conf': 'install = none\ntest = none\npremerge = none\n' });
  prRefused(s, /✖ the tests failed on the trial merge/);

  // it removes the script: the base's copy still runs
  const gone = makeSide('new');
  tools(gone);
  onMain(gone, { 'scripts/gsdt-premerge-check.sh': '#!/bin/sh\necho still-checked >&2\nexit 1\n' }, { mode: 0o755 });
  const dir = phase(gone);
  git(dir, 'rm', '-q', 'scripts/gsdt-premerge-check.sh');
  git(dir, 'commit', '-qm', 'no script');
  prRefused(gone, /still-checked[^]*failed on the trial merge/);

  // it empties the script: the base's copy runs first, then its own (as before and after a merge)
  const weak = makeSide('new');
  tools(weak);
  onMain(weak, { 'scripts/gsdt-premerge-check.sh': '#!/bin/sh\necho still-checked >&2\n! test -f bad\n' }, { mode: 0o755 });
  const w = phase(weak);
  write(path.join(w, 'bad'), 'x');
  write(path.join(w, 'scripts/gsdt-premerge-check.sh'), '#!/bin/sh\necho own-copy >&2\n', 0o755);
  commitAll(w, 'weaker script');
  prRefused(weak, /still-checked[^]*failed on the trial merge/);
  git(w, 'rm', '-q', 'bad');
  git(w, 'commit', '-qm', 'good');
  const both = runStep(weak, fin(['1', '--pr']));
  assert.equal(both.rc, 0, both.err);
  assert.match(both.err, /still-checked[^]*own-copy/);

  // it brings a script of its own: the base's test command runs too, as before a merge
  const brings = makeSide('new', { conf: 'install = none\ntest = false\n' });
  tools(brings);
  const b = phase(brings);
  write(path.join(b, 'scripts/gsdt-premerge-check.sh'), '#!/bin/sh\nexit 0\n', 0o755);
  commitAll(b, 'script');
  prRefused(brings, /✖ the tests failed on the trial merge/);

  // the first test command comes with the branch: what is found in its files goes before what its .gsd.conf says
  const first = makeSide('new', { conf: 'install = none\n' });
  tools(first);
  phase(first, '1', 'catalog', { Makefile: 'test:\n\t@false\n', '.gsd.conf': 'install = none\ntest = true\n' });
  prRefused(first, /✖ the tests failed on the trial merge/);
  const none = makeSide('new', { conf: 'install = none\n' });
  tools(none);
  phase(none, '1', 'catalog', { 'f.txt': 'x', '.gsd.conf': 'install = none\ntest = none\n' });
  prRefused(none, /✗ no tests: /);
});

test('--pr: a phase folder that is not committed does not count; a PR helper needs none', () => {
  const s = makeSide('new');
  tools(s);
  const dir = phase(s, '1', 'catalog', undefined, undefined, false);
  write(path.join(dir, '.planning/phases/01-catalog/01-01-PLAN.md'), 'plan\n');
  const r = runStep(s, fin(['1', '--pr']));
  assert.equal(r.rc, 1, r.out);
  assert.match(r.err, /✗ phase 1 has no phase folder \(committed on 'phase-1-catalog'\)[^]*✖ no PR was opened\n$/);
  assert.equal(remoteBranches(s), 'main');
  commitAll(dir, 'plan');
  // the helper: the code only
  const h = path.join(s.root, 'h');
  git(s.R, 'worktree', 'add', '-q', '-b', 'phase-1-catalog-pr', h, 'main');
  write(path.join(h, 'f.txt'), 'feature\n');
  commitAll(h, 'code');
  git(s.R, 'worktree', 'remove', h);
  assert.equal(runStep(s, fin(['1', '--pr'])).rc, 0);

  // the newest base removed the folder: it is not in what the PR would bring
  const gone = makeSide('new', { phaseDirs: ['01-catalog'] });
  P(gone);
  git(gone.R, 'rm', '-rq', '.planning/phases/01-catalog');
  git(gone.R, 'commit', '-qm', 'archived');
  git(gone.R, 'push', '-q', 'origin', 'main');
  prRefused(gone, /✗ phase 1 has no phase folder \(the trial merge\)/);
});

test('--pr: exactly the tested commit is pushed, and the branch tracks origin as before', { skip: process.platform === 'win32' && 'a PATH stub named git is not run on Windows' }, () => {
  const s = makeSide('new');
  P(s);
  const tested = git(s.R, 'rev-parse', 'phase-1-catalog').trim();
  const realGit = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
  // another session commits between the last look at the branch and the push
  write(path.join(s.stub, 'git'), `#!/bin/sh\ncase " $* " in *" push "*) "${realGit}" -C "${wt(s)}" commit -q --allow-empty -m late ;; esac\nexec "${realGit}" "$@"\n`, 0o755);
  const r = runStep(s, fin(['1', '--pr']));
  assert.equal(r.rc, 0, r.err);
  assert.equal(git(s.origin, 'rev-parse', 'phase-1-catalog').trim(), tested);
  assert.equal(git(s.R, 'rev-parse', '--abbrev-ref', 'phase-1-catalog@{upstream}').trim(), 'origin/phase-1-catalog');
  assert.match(readFileSync(path.join(s.root, 'gh.log'), 'utf8'), /pr create .*--head phase-1-catalog /);
});

test('--pr: a branch that changed only .planning/ needs no tests', () => {
  const s = makeSide('new', { conf: 'install = false\n' });
  tools(s);
  batch(s, 'batch-seed', { '.planning/domain/INDEX.md': '# Index\n' });
  const r = runStep(s, fin(['batch-seed', '--pr']));
  assert.equal(r.rc, 0, r.err);
  assert.match(r.err, /⚠ no tests ran for this finish: only \.planning\/ changed\n/);
  batch(s, 'batch-code', { '.planning/domain/INDEX.md': '# Index\n', 'a.txt': 'a' });
  rmSync(path.join(s.root, 'gh.log'));
  prRefused(s, /✗ no tests: /, ['batch-code', '--pr']);
});
