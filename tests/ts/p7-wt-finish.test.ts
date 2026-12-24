// gsdt-wt-finish: the TypeScript command behind bin/gsdt-wt-finish on its own copy of a fixture project. Every step's
// stdout, stderr, exit code and the files/commits/branches/worktrees left behind are compared with
// the saved goldens in tests/golden/p7-wt-finish/. Regenerate with UPDATE_GOLDEN=1 and review the diff.
// Run: node --test tests/ts/p7-wt-finish.test.ts
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { npmHasTest, planningOnly } from '../../src/common.ts';
import { test, goldenSkip } from './golden.ts';
import {
  E,
  RACE_CONF,
  ROADMAP_RICH,
  batch,
  commitAll,
  git,
  makeSide,
  onMain,
  phase,
  racer,
  runStep,
  scenario,
  sub,
  tools,
  wf,
  write,
  type Side,
} from './p7-helpers.ts';

const T = (s: Side): void => tools(s);
const wt = (s: Side, d = 'phase-1-catalog'): string => path.join(s.wtdir, d);
const both = (...fs: Array<(s: Side) => void>) => (s: Side): void => fs.forEach((f) => f(s));
const P = both(T, (s) => void phase(s));

test('usage and refusals', () => {
  scenario({}, both(T, (s) => {
    phase(s);
    git(s.R, 'branch', 'phase-1-catalog-pr', 'phase-1-catalog');
  }), [
    wf([], { rc: 1, err: /usage: gsdt-wt-finish/ }),
    wf([''], { rc: 1, err: /usage: gsdt-wt-finish/ }),
    wf(['--help'], { rc: 1, err: /finish requires a phase number/ }),
    wf(['foo'], { rc: 1, err: /finish requires/ }),
    wf(['phase-x'], { rc: 1 }),
    wf(['1.x'], { rc: 1 }),
    wf(['9'], { rc: 1, err: /no 'phase-9-\*' branch found/ }),
    wf(['phase-9-nope'], { rc: 1, err: /branch 'phase-9-nope' not found/ }),
    wf(['batch-nope'], { rc: 1, err: /branch 'batch-nope' not found/ }),
    wf(['phase-1-catalog-pr'], { rc: 1, err: /PR-helper branch/ }),
    wf(['phase-1-catalog-pr', 'main'], { rc: 1 }),
  ]);
});

test('not inside a git repository (NOT parity: the bash exited 128 in silence — its failed `git worktree list` pipeline hit set -e)', () => {
  const s = makeSide('new');
  const r = runStep(s, wf(['1'], { cwd: () => mkdtempSync(path.join(tmpdir(), 'gsd-p7-')) }));
  assert.equal(r.rc, 1);
  assert.equal(r.err, 'error: not inside a git repository\n');
});

test('uncommitted changes, main on another branch, an explicit base', () => {
  scenario({}, both(T, (s) => void phase(s), (s) => write(path.join(wt(s), 'dirty.txt'), 'x')), [
    wf(['1'], { rc: 1, err: /has uncommitted changes — commit them in the worktree first/ }),
    wf(['phase-1-catalog'], { rc: 1, err: /has uncommitted changes/ }),
  ]);
  scenario({}, both(T, (s) => void phase(s), (s) => git(s.R, 'checkout', '-qb', 'other')), [
    wf(['1'], { rc: 1, err: /main checkout is on 'other', not 'main'/ }),
    wf(['1', 'nobase'], { rc: 1, err: /main checkout is on 'other', not 'nobase'/ }),
    wf(['1', 'other'], { rc: 1, err: /origin has no 'other' branch/ }),
    wf(['1', 'main'], { rc: 1, err: /main checkout is on 'other', not 'main'/ }),
  ]);
});

test('lands: by number, by branch, padded and decimal numbers, an explicit base, an empty base', () => {
  scenario({}, P, [wf(['1'], { rc: 0, out: /merged into 'main', pushed, and cleaned up/ })]);
  scenario({}, P, [wf(['phase-1-catalog', 'main'], { rc: 0 })]);
  scenario({}, P, [wf(['1', ''], { rc: 0 })]);
  scenario({}, both(T, (s) => void phase(s, '02.1', 'hot')), [wf(['02.1'], { rc: 0 })]);
  scenario({}, both(T, (s) => void phase(s, '02.1', 'hot')), [wf(['phase-02.1-hot'], { rc: 0 })]);
  scenario({}, both(T, (s) => void phase(s, '2', 'two')), [wf(['2'], { rc: 0 })]);
  // the lock is held by the caller
  scenario({}, P, [wf(['1'], { rc: 0, env: E({ GSD_LOCK_HELD: '1' }) })]);
  // a worktree outside the conventional dir
  scenario({}, both(T, (s) => void phase(s, '1', 'catalog', undefined, path.join(s.root, 'elsewhere', 'wt'))), [wf(['1'], { rc: 0 })]);
  // a stale lock is reclaimed
  scenario({}, both(P, (s) => {
    mkdirSync(sub(s, '.git/gsd-cmd.lock'));
    writeFileSync(sub(s, '.git/gsd-cmd.lock/pid'), '2999999\n');
  }), [wf(['1'], { rc: 0, out: /reclaimed stale gsd lock/ })]);
});

test('no origin: no sync, no push', () => {
  scenario({ noOrigin: true }, P, [wf(['1'], { rc: 0, out: /no 'origin' remote — skipping push/ })]);
});

test('a batch worktree lands without the per-phase gates', () => {
  scenario({ conf: 'install = none\ntest = none\nflow = strict\nui_gates = strict\n' }, both(T, (s) => void batch(s)), [
    wf(['batch-2026-11-09-fix'], { rc: 0, out: /'batch-2026-11-09-fix' merged into 'main'/ }),
  ]);
  scenario({ conf: 'install = false\ntest = false\n' }, both(T, (s) => void batch(s)), [
    wf(['batch-2026-11-09-fix'], { rc: 1, err: /tests failed \(before merge\) — not pushing or removing the batch worktree/ }),
  ]);
});

test('the sync with origin', () => {
  // origin has no base branch
  scenario({}, both(P, (s) => git(s.origin, 'update-ref', '-d', 'refs/heads/main')), [wf(['1'], { rc: 1, err: /origin has no 'main' branch — push it first/ })]);
  // origin unreachable
  scenario({}, both(P, (s) => git(s.R, 'remote', 'set-url', 'origin', path.join(s.root, 'gone.git'))), [wf(['1'], { rc: 1, err: /could not synchronize 'main'/ })]);
  // diverged
  scenario({}, both(P, racer, (s) => {
    write(path.join(s.root, 'racer', 'o.txt'), 'o');
    commitAll(path.join(s.root, 'racer'), 'theirs');
    git(path.join(s.root, 'racer'), 'push', '-q', 'origin', 'main');
    onMain(s, { 'mine.txt': 'm' }, { push: false });
  }), [wf(['1'], { rc: 1, err: /could not synchronize 'main'; resolve remote connectivity or divergence/ })]);
  // origin ahead: fast-forwarded first
  scenario({}, both(P, racer, (s) => {
    write(path.join(s.root, 'racer', 'o.txt'), 'o');
    commitAll(path.join(s.root, 'racer'), 'theirs');
    git(path.join(s.root, 'racer'), 'push', '-q', 'origin', 'main');
  }), [wf(['1'], { rc: 0, out: /Fast-forward/ })]);
});

test('the gates: UI steps, test audit', () => {
  const ui = { conf: 'install = none\ntest = none\nui_gates = strict\n' };
  const withUi = both(T, (s) => void phase(s, '1', 'catalog', { 'f.txt': 'x\n', '.planning/phases/01-catalog/01-UI-SPEC.md': '' }));
  scenario(ui, withUi, [
    wf(['1'], { rc: 1, err: /UI steps are open \(ui_gates = strict\)/ }),
    wf(['1'], { rc: 1, err: /Nothing was merged\. The phase worktree is kept\./, env: E({ GSD_SKIP_GUARD: undefined }) }),
    wf(['1'], { rc: 0, env: E({ GSD_SKIP_GUARD: '1' }), err: /finishing anyway/ }),
  ]);
  scenario({ conf: 'install = none\ntest = none\n' }, withUi, [wf(['1'], { rc: 0, err: /UI steps are open/ })]); // warn (default)
  const strict = { conf: 'install = none\ntest = none\nflow = strict\n' };
  const audit = both(T, (s) => void phase(s, '1', 'catalog', { 'f.txt': 'x\n', '.planning/phases/01-catalog/.gitkeep': '' }));
  scenario(strict, audit, [
    wf(['1'], { rc: 1, err: /has no test audit \(flow = strict\)/ }),
    wf(['1'], { rc: 0, env: E({ GSD_SKIP_GUARD: '1' }) }),
  ]);
  // the audit is there
  scenario(strict, both(T, (s) => void phase(s, '1', 'catalog', { 'f.txt': 'x\n', '.planning/phases/01-catalog/01-VALIDATION.md': '---\nnyquist_compliant: true\n---\n' })), [wf(['1'], { rc: 0 })]);
  // the worktree is gone: the gates read the branch
  scenario(strict, both(audit, (s) => git(s.R, 'worktree', 'remove', wt(s))), [
    wf(['1'], { rc: 1, err: /has no test audit/ }),
    wf(['1'], { rc: 0, env: E({ GSD_SKIP_GUARD: '1' }), out: /worktree already removed/ }),
  ]);
});

test('the pre-merge script: passes, fails, not executable, none, absolute path', () => {
  const hook = (body: string, mode = 0o755) => both(P, (s) => onMain(s, { 'scripts/gsdt-premerge-check.sh': body }, { mode }));
  scenario({}, hook('#!/bin/sh\necho "check $1 $2 in $(pwd -P | sed "s|.*/||")"\n'), [wf(['1'], { rc: 0, out: /pre-merge check \(scripts\/gsdt-premerge-check\.sh\)…\ncheck phase-1-catalog main in shop/ })]);
  scenario({}, hook('#!/bin/sh\necho no >&2\nexit 3\n'), [wf(['1'], { rc: 1, err: /validation failed \(before merge\) — not pushing or removing the phase worktree/ })]);
  // Windows has no exec bit: Git's sh runs the script whatever its mode
  if (process.platform === 'win32') goldenSkip();
  else scenario({}, hook('#!/bin/sh\nexit 0\n', 0o644), [wf(['1'], { rc: 1, err: /scripts\/gsdt-premerge-check\.sh exists but is not executable/ })]);
  scenario({ conf: 'install = none\ntest = none\npremerge = none\n' }, hook('#!/bin/sh\nexit 3\n'), [wf(['1'], { rc: 0 })]);
  scenario({ conf: 'install = none\ntest = false\npremerge = none\n' }, hook('#!/bin/sh\nexit 0\n', 0o644), [wf(['1'], { rc: 1, err: /skip with 'test = none' in \.gsd\.conf, or provide none/ })]);
  scenario({ conf: 'install = none\ntest = false\n' }, hook('#!/bin/sh\nexit 0\n'), [wf(['1'], { rc: 0 })]); // the script wins over tests
  scenario({ conf: 'install = none\npremerge = custom/check.sh\n' }, both(P, (s) => onMain(s, { 'custom/check.sh': '#!/bin/sh\necho custom $1\n' }, { mode: 0o755 })), [wf(['1'], { rc: 0, out: /custom phase-1-catalog/ })]);
  scenario({}, both(P, (s) => {
    write(path.join(s.root, 'abs.sh'), '#!/bin/sh\necho abs ok\n', 0o755);
    write(sub(s, '.gsd.conf'), `install = none\npremerge = ${path.join(s.root, 'abs.sh')}\n`);
    commitAll(s.R, 'conf');
    git(s.R, 'push', '-q', 'origin', 'main');
  }), [wf(['1'], { rc: 0, out: /abs ok/ })]);
});

test('the test command: passes, fails, in which dir, after the merge, a missing dir', () => {
  scenario({ conf: 'install = none\ntest = echo ran-here; pwd -P | sed "s|.*/||"\n' }, P, [wf(['1'], { rc: 0, out: /tests \(echo ran-here.*in .*phase-1-catalog; before merge\)…\nran-here\nphase-1-catalog\n.*combined tree after phase merge/s })]);
  scenario({ conf: 'install = none\ntest = echo boom >&2; exit 3\n' }, P, [wf(['1'], { rc: 1, err: /boom\n✗ tests failed \(before merge\) — not pushing or removing the phase worktree\. Nothing was pushed\.\n {2}\(skip with 'test = none' in \.gsd\.conf, or provide scripts\/gsdt-premerge-check\.sh\)/ })]);
  // passes on the branch, fails on the merge (a detached HEAD): nothing pushed, the worktree back on its branch
  scenario({ conf: 'install = none\ntest = git symbolic-ref -q HEAD >/dev/null\n' }, P, [wf(['1'], { rc: 1, err: /tests failed \(combined tree after phase merge\)/ })]);
  // the merged tree is tested in the phase worktree (a .git file), never in the main checkout (a .git dir)
  scenario({ conf: 'install = none\ntest = [ -f .git ]\n' }, P, [wf(['1'], { rc: 0 })]);
  // tests that change tracked files on the branch: nothing merged
  scenario({ conf: 'install = none\ntest = echo more >> f.txt\n' }, P, [wf(['1'], { rc: 1, err: /the tests changed tracked files in .*phase-1-catalog — nothing was merged:\n M f\.txt\n/ })]);
  // the worktree dir is gone by hand and tests exist: cd fails (bash's own wording differs; checked on the new side below)
  scenario({ conf: 'install = none\ntest = none\n' }, both(P, (s) => rmSync(wt(s), { recursive: true })), [wf(['1'], { rc: 0, out: /worktree already removed/ })]);
});

test('NOT parity: tests in a worktree dir that is gone fail with our own cd message', () => {
  const s = makeSide('new', { conf: 'install = none\ntest = true\n' });
  tools(s);
  phase(s);
  rmSync(wt(s), { recursive: true });
  const r = runStep(s, wf(['1']));
  assert.equal(r.rc, 1);
  assert.match(r.err, /cd: .*phase-1-catalog: No such file or directory\n✗ tests failed \(before merge\)/);
});

test('a conflicting merge is aborted and the base left clean', () => {
  scenario({}, both(P, (s) => onMain(s, { 'f.txt': 'main version\n' })), [
    wf(['1'], { rc: 1, err: /merge conflict with 'main' — aborted, 'main' left clean\. Conflicts: f\.txt \n {2}Resolve in the worktree: git -C .*phase-1-catalog merge main/ }),
    wf(['1'], { rc: 1 }), // again: same state
  ]);
  // two conflicting files
  scenario({}, both(T, (s) => void phase(s, '1', 'catalog', { 'a.txt': '1\n', 'b.txt': '1\n' }), (s) => onMain(s, { 'a.txt': '2\n', 'b.txt': '2\n' })), [wf(['1'], { rc: 1, err: /Conflicts: a\.txt b\.txt \n/ })]);
});

test('.planning: the driver reconciles a conflicting ROADMAP; the repair runs after the merge', () => {
  const rm = ROADMAP_RICH;
  const mk = both(T, (s) => {
    write(sub(s, '.gitattributes'), '.planning/ROADMAP.md merge=gsd-planning\n.planning/STATE.md merge=gsd-planning\n');
    commitAll(s.R, 'attrs');
    git(s.R, 'push', '-q', 'origin', 'main');
    const d = phase(s, '1', 'catalog', { 'f.txt': 'x\n' });
    write(path.join(d, '.planning/ROADMAP.md'), rm.replace('| 1. Catalog | 1/1 | Complete |', '| 1. Catalog | 1/1 | In Progress |'));
    commitAll(d, 'roadmap');
    onMain(s, { '.planning/ROADMAP.md': rm.replace('| 1. Catalog | 1/1 | Complete |', '| 1. Catalog | 0/1 | Planned |') });
  });
  scenario({ roadmap: rm }, mk, [wf(['1'], { out: /reconciling \.planning after the phase merge/ })]);
  // a plain tick on the branch: merged, repaired
  scenario({ roadmap: rm.replace('- [x]', '- [ ]') }, both(T, (s) => {
    const d = phase(s, '1', 'catalog', { 'f.txt': 'x\n' });
    write(path.join(d, '.planning/ROADMAP.md'), rm);
    commitAll(d, 'tick');
  }), [wf(['1'], { rc: 0 })]);
  scenario({ roadmap: rm }, P, [wf(['1'], { rc: 1, env: E({ REPAIR_MODE: 'badcheck' }), err: /STILL self-contradictory after the repair — not pushing\.\nstub: ROADMAP is self-contradictory\nstub check failed\n {2}Nothing was pushed\. Fix \.planning in the phase branch/ })]);
  scenario({ roadmap: rm }, P, [wf(['1'], { rc: 0, env: E({ REPAIR_MODE: 'failcommit' }), err: /stub repair broke\n⚠ \.planning reconcile exited nonzero — verifying before we go on/ })]);
  scenario({ roadmap: rm }, P, [wf(['1'], { rc: 1, env: E({ REPAIR_MODE: 'dirty' }), err: /the \.planning repair was not committed — not pushing\.\n M \.planning\/ROADMAP\.md\n {2}Nothing was pushed\. Re-run finish\./ })]);
  // no repair tool on PATH: the package's own copy runs it; the finish is never pushed unrepaired
  scenario({ roadmap: rm }, both((s) => tools(s, { repair: false }), (s) => void phase(s)), [wf(['1'], { rc: 0, out: /gsdt-planning-repair is not on PATH — running it from the toolkit package\n▶ reconciling \.planning after the phase merge/ })]);
  // no ROADMAP at all: nothing to reconcile
  scenario({}, both(P, (s) => {
    git(s.R, 'rm', '-q', '-f', '.planning/ROADMAP.md');
    commitAll(s.R, 'no roadmap');
    git(s.R, 'push', '-q', 'origin', 'main');
  }), [wf(['1'], { rc: 0 })]);
});

test('push: a competing session moved the base (retry), conflicts, a push that never works', () => {
  const rc = { conf: RACE_CONF };
  scenario(rc, both(T, racer, (s) => void phase(s)), [wf(['1'], { rc: 0, out: /push rejected \(parallel session moved 'main'\) — merging origin\/main and retrying…/ })]);
  scenario(rc, both(T, racer, (s) => void phase(s)), [wf(['1'], { rc: 0, env: E({ RACE_MODE: 'conflict' }) })].map((st) => ({ ...st, rc: 1, err: /conflict syncing with origin\/main — aborted, 'main' left clean\. Conflicts: f\.txt \n {2}Resolve: git -C .*phase-1-catalog merge origin\/main, fix conflicts/ })));
  scenario({ conf: RACE_CONF, roadmap: ROADMAP_RICH }, both(T, racer, (s) => void phase(s)), [wf(['1'], { rc: 0, env: E({ RACE_MODE: 'roadmap' }) })]);
  // the race and the repair tool breaking: not pushed
  scenario(rc, both(T, racer, (s) => void phase(s)), [wf(['1'], { rc: 1, env: E({ REPAIR_MODE: 'badcheck' }), err: /not pushing/ })]);
  // origin refuses every push: three attempts
  scenario({}, both(P, (s) => write(path.join(s.origin, 'hooks/pre-receive'), '#!/bin/sh\necho "no pushes today" >&2\nexit 1\n', 0o755)), [
    wf(['1'], { rc: 1, out: /(push rejected[^]*){3}/, err: /could not push 'main' after 3 attempts — nothing was pushed; re-run finish later\./ }),
  ]);
  // the tests run again after the retry
  scenario({ conf: 'install = none\ntest = bash "$RACE_SH"; echo validated\n' }, both(T, racer, (s) => void phase(s)), [wf(['1'], { rc: 0, out: /validated\n[^]*after remote retry/ })]);
});

test('cleanup: files the tests left go, other changes keep the worktree (exit 0)', () => {
  scenario({ conf: 'install = none\ntest = mkdir -p cov && echo a > cov/out; echo b > leftover.txt\n' }, P, [
    wf(['1'], { rc: 0, out: /• removing files the tests left in the worktree:\n {4}cov\/\n {4}leftover\.txt\n/ }),
  ]);
  scenario({ conf: 'install = none\ntest = git symbolic-ref -q HEAD >/dev/null || echo more >> f.txt; true\n' }, P, [
    wf(['1'], { rc: 0, err: /has changes made while the finish ran — kept it and 'phase-1-catalog':\n M f\.txt\n {2}The phase IS merged and pushed\. Once you have looked at them:\n {4}git worktree remove --force ".*" && git branch -D phase-1-catalog\n/ }),
  ]);
  // untracked + modified: kept, with both listed
  scenario({ conf: 'install = none\ntest = git symbolic-ref -q HEAD >/dev/null || { echo more >> f.txt; echo n > new.txt; }; true\n' }, P, [wf(['1'], { rc: 0, err: /\?\? new\.txt/ })]);
  // gitignored files are not "left"
  scenario({ conf: 'install = none\ntest = echo i > ignored.log\n' }, both(T, (s) => void phase(s, '1', 'catalog', { 'f.txt': 'x\n', '.gitignore': '*.log\n' })), [wf(['1'], { rc: 0 })]);
});

// Seen live: `git worktree remove --force` → "Directory not empty" (a dev server kept writing into the worktree), and the
// finish stopped with the folder and the branch left. A stub git fails that call once, the way git does: the folder and
// the registration stay, plus a file written "late". The finish deletes the folder itself, prunes, deletes the branch.
test('cleanup: git cannot delete the worktree folder — the finish deletes it and the branch', { skip: process.platform === 'win32' && 'a PATH stub named git is not run on Windows' }, () => {
  const realGit = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
  const stubGit = (s: Side): void =>
    write(
      path.join(s.stub, 'git'),
      `#!/bin/sh
for a in "$@"; do last="$a"; done
case " $* " in
  *" worktree remove "*)
    if [ ! -e "${s.root}/rm-failed" ]; then
      : > "${s.root}/rm-failed"
      echo late > "$last/late.log"
      echo "error: failed to delete '$last': Directory not empty" >&2
      exit 255
    fi ;;
esac
exec "${realGit}" "$@"
`,
      0o755,
    );
  scenario({}, both(P, stubGit), [
    wf(['1'], { rc: 0, out: /• git could not delete the worktree folder — deleting it again…\n[^]*merged into 'main', pushed, and cleaned up/, err: /Directory not empty/ }),
  ]);
});

// The reason the merge left the main checkout: other sessions' uncommitted edits there blocked every finish.
test('the main checkout has uncommitted edits: the finish lands anyway and leaves them alone', () => {
  // edits to a file the merge changes: merged and pushed, the main checkout stays behind with its edits
  scenario({}, both(P, (s) => onMain(s, { 'f.txt': 'base\n' }, {}), (s) => {
    git(wt(s), 'merge', '-q', 'main');
    write(path.join(wt(s), 'f.txt'), 'feature\n');
    commitAll(wt(s), 'resolve');
    write(sub(s, 'f.txt'), 'someone else is editing\n');
  }), [
    wf(['1'], { rc: 0, out: /merged into 'main', pushed, and cleaned up/, err: /⚠ the main checkout was not moved to the merge: it has uncommitted changes in the way\. 'phase-1-catalog' IS merged and pushed\./ }),
  ]);
  // origin moved and the edits block the catch-up: the merge starts from origin's base
  scenario({}, both(P, racer, (s) => {
    write(path.join(s.root, 'racer', 'o.txt'), 'o');
    commitAll(path.join(s.root, 'racer'), 'theirs');
    git(path.join(s.root, 'racer'), 'push', '-q', 'origin', 'main');
    write(sub(s, 'o.txt'), 'mine, unsaved\n');
  }), [wf(['1'], { rc: 0, err: /⚠ the main checkout has uncommitted changes in the way — it stays behind origin\/main/ })]);
  // edits the merge does not touch: the main checkout moves, the edits stay
  scenario({}, both(P, (s) => onMain(s, { 'notes.txt': 'a\n' }), (s) => write(sub(s, 'notes.txt'), 'edited\n')), [wf(['1'], { rc: 0, out: /cleaned up/ })]);
  // no origin: the merge would live only in the main checkout, so the edits in the way stop it
  scenario({ noOrigin: true }, both(P, (s) => write(sub(s, 'f.txt'), 'someone else is editing\n')), [
    wf(['1'], { rc: 1, err: /the main checkout has uncommitted changes in the way — commit or stash them, then re-run finish/ }),
  ]);
});

// A finish killed half-way (Ctrl-C during the tests) leaves the phase worktree detached on the merge.
test('the phase folder is not on its branch: refused, nothing merged or removed', () => {
  const s = makeSide('new');
  P(s);
  git(wt(s), 'checkout', '-q', '--detach', 'main');
  const before = git(s.R, 'rev-parse', 'main');
  const r = runStep(s, wf(['1']));
  assert.equal(r.rc, 1, r.out);
  assert.match(r.err, /phase-1-catalog is not on 'phase-1-catalog'.*\n.*git -C ".*phase-1-catalog" checkout phase-1-catalog/);
  assert.equal(git(s.R, 'rev-parse', 'main'), before);
  git(wt(s), 'checkout', '-q', 'phase-1-catalog'); // the folder is still there, and the advice works
  assert.equal(runStep(s, wf(['1'])).rc, 0);
});

test('worktree already removed: only the branch is cleaned up', () => {
  scenario({}, both(P, (s) => rmSync(wt(s), { recursive: true })), [wf(['1'], { rc: 0, out: /worktree already removed — cleaning up the branch only/ })]);
  scenario({}, both(P, (s) => git(s.R, 'worktree', 'remove', wt(s))), [wf(['1'], { rc: 0, out: /worktree already removed/ })]);
});

test('--help on the worker is an id (parity: the bash had no --help)', () => {
  const s = makeSide('new');
  tools(s);
  const r = runStep(s, wf(['--help']));
  assert.equal(r.rc, 1);
  assert.match(r.err, /finish requires a phase number/);
});

// ── no proof, no merge, part 1 (docs/plan-proof-before-merge.md): the holes a finish passed over in silence ──
const originMain = (s: Side): string => git(s.origin, 'rev-parse', 'main').trim();
const finishLog = (s: Side): Array<Record<string, string>> => {
  const f = sub(s, '.git/gsdt-finish.log');
  return existsSync(f) ? readFileSync(f, 'utf8').trimEnd().split('\n').map((l) => JSON.parse(l) as Record<string, string>) : [];
};
/** refused before the merge: nothing moved, the worktree kept on its branch */
function refused(s: Side, args: string[], err: RegExp, branch = 'phase-1-catalog', env: Record<string, string> = {}): void {
  const before = [git(s.R, 'rev-parse', 'main'), originMain(s)];
  const r = runStep(s, wf(args, { env: E(env) }));
  assert.equal(r.rc, 1, r.out + r.err);
  assert.match(r.err, err);
  assert.doesNotMatch(r.out, /▶ merging/);
  assert.deepEqual([git(s.R, 'rev-parse', 'main'), originMain(s)], before);
  assert.equal(git(wt(s, branch), 'branch', '--show-current').trim(), branch);
}
const NO_TESTS = /✗ no tests: .*scripts\/gsdt-premerge-check\.sh.*\n.*test = <command>.*test = none.*\n {2}Nothing was merged/;

test('no script, no test command, `test` not set: refused before the merge, a phase and a batch', () => {
  const s = makeSide('new', { conf: 'install = none\n' });
  P(s);
  batch(s);
  refused(s, ['1'], NO_TESTS);
  refused(s, ['1'], NO_TESTS, 'phase-1-catalog', { GSD_SKIP_GUARD: '1' }); // the variable never skipped the tests
  refused(s, ['batch-2026-11-09-fix'], NO_TESTS, 'batch-2026-11-09-fix');
  // `premerge = none` leaves the tests, and there are none
  write(sub(s, '.gsd.conf'), 'install = none\npremerge = none\n');
  refused(s, ['1'], /✗ no tests: /);
});

test('test = none with no script: lands, and says once that no tests ran', () => {
  const s = makeSide('new', { conf: 'install = none\ntest = none\n' });
  P(s);
  batch(s);
  for (const id of ['1', 'batch-2026-11-09-fix']) {
    const r = runStep(s, wf([id]));
    assert.equal(r.rc, 0, r.err);
    assert.equal(r.err.match(/⚠ no tests ran for this finish: \.gsd\.conf says test = none\n/g)?.length, 1, r.err);
  }
});

test('the first test command or script comes with the phase itself: it is used, not refused', () => {
  const make = makeSide('new', { conf: 'install = none\n' });
  tools(make);
  phase(make, '1', 'catalog', { Makefile: 'test:\n\t@echo made-tests\n' });
  let r = runStep(make, wf(['1']));
  assert.equal(r.rc, 0, r.err);
  assert.match(r.out, /tests \(make test[^]*made-tests[^]*combined tree[^]*made-tests/);

  const script = makeSide('new', { conf: 'install = none\n' });
  tools(script);
  const dir = phase(script);
  write(path.join(dir, 'scripts/gsdt-premerge-check.sh'), '#!/bin/sh\necho "script $GSDT_VALIDATION_STAGE"\n', 0o755);
  commitAll(dir, 'script');
  r = runStep(script, wf(['1']));
  assert.equal(r.rc, 0, r.err);
  assert.match(r.out, /comes with 'phase-1-catalog'[^]*▶ merging[^]*script combined/);
  assert.doesNotMatch(r.err, /no tests/);
});

test('a phase branch with no phase folder is refused; GSD_SKIP_GUARD opens it and leaves a line in the log', () => {
  const s = makeSide('new');
  tools(s);
  phase(s, '1', 'catalog', undefined, undefined, false);
  const none = /✗ phase 1 has no phase folder: looked for \.planning\/phases\/01-\*\/ or \.planning\/phases\/1-\*\/[^]*Nothing was merged/;
  refused(s, ['1'], none);
  assert.deepEqual(finishLog(s), []);
  const commit = git(s.R, 'rev-parse', 'phase-1-catalog').trim();
  const r = runStep(s, wf(['1'], { env: E({ GSD_SKIP_GUARD: '1' }) }));
  assert.equal(r.rc, 0, r.err);
  assert.match(r.err, /⚠ phase 1 has no phase folder[^]*GSD_SKIP_GUARD=1 — finishing anyway/);
  const log = finishLog(s);
  assert.equal(log.length, 1, 'once for a finish, though the merged tree is checked too');
  assert.deepEqual({ ...log[0], time: '' }, { time: '', branch: 'phase-1-catalog', commit, gate: 'phase-folder', why: 'no phase folder' });
  assert.ok(!Number.isNaN(Date.parse(log[0]?.time ?? '')));
});

test('the phase folder is gone from the merged tree: refused before the push', () => {
  const s = makeSide('new', { phaseDirs: ['01-catalog'] });
  tools(s);
  phase(s);
  git(s.R, 'rm', '-rq', '.planning/phases/01-catalog');
  git(s.R, 'commit', '-qm', 'archived');
  git(s.R, 'push', '-q', 'origin', 'main');
  const before = originMain(s);
  const r = runStep(s, wf(['1']));
  assert.equal(r.rc, 1, r.out);
  assert.match(r.err, /✗ phase 1 has no phase folder \(combined tree after phase merge\)[^]*Nothing was pushed/);
  assert.equal(originMain(s), before);
});

test('GSD_SKIP_GUARD: each gate it opened is a line in the log, with the reason', () => {
  const s = makeSide('new', { conf: 'install = none\ntest = none\nflow = strict\nui_gates = strict\n' });
  tools(s);
  phase(s, '1', 'catalog', { '.planning/phases/01-catalog/01-UI-SPEC.md': '' });
  assert.equal(runStep(s, wf(['1'])).rc, 1);
  const r = runStep(s, wf(['1'], { env: E({ GSD_SKIP_GUARD: '1' }) }));
  assert.equal(r.rc, 0, r.err);
  const log = finishLog(s);
  assert.ok(log.some((l) => l.gate === 'ui' && l.why !== ''), JSON.stringify(log));
  assert.ok(log.some((l) => l.gate === 'test-audit' && /VALIDATION/.test(l.why ?? '')), JSON.stringify(log));
  assert.equal(new Set(log.map((l) => l.gate)).size, log.length, 'one line for each gate');
  // the variable set, but nothing to open: no line
  const clean = makeSide('new');
  P(clean);
  assert.equal(runStep(clean, wf(['1'], { env: E({ GSD_SKIP_GUARD: '1' }) })).rc, 0);
  assert.deepEqual(finishLog(clean), []);
});

test('premerge set to a file that is not there: refused, naming it; the tests do not stand in for it', () => {
  const s = makeSide('new', { conf: 'install = none\ntest = true\npremerge = custom/check.sh\n' });
  P(s);
  batch(s);
  const gone = /✗ premerge = custom\/check\.sh in \.gsd\.conf, but there is no such file[^]*Nothing was merged/;
  refused(s, ['1'], gone);
  refused(s, ['1'], gone, 'phase-1-catalog', { GSD_SKIP_GUARD: '1' });
  refused(s, ['batch-2026-11-09-fix'], gone, 'batch-2026-11-09-fix');
  const abs = path.join(s.root, 'nowhere.sh');
  write(sub(s, '.gsd.conf'), `install = none\ntest = true\npremerge = ${abs}\n`);
  assert.ok(runStep(s, wf(['1'])).err.includes(`premerge = ${abs} in .gsd.conf, but there is no such file`));
  // the script comes with the phase: the tests run before the merge, the script on the merged tree
  write(sub(s, '.gsd.conf'), 'install = none\ntest = true\npremerge = custom/check.sh\n');
  write(path.join(wt(s), 'custom/check.sh'), '#!/bin/sh\necho custom $GSDT_VALIDATION_STAGE\n', 0o755);
  commitAll(wt(s), 'script');
  const r = runStep(s, wf(['1']));
  assert.equal(r.rc, 0, r.err);
  assert.match(r.out, /tests \(true[^]*▶ merging[^]*custom combined/);
});

test('no tests, but the branch changed only .planning/: lands, and says so', () => {
  const s = makeSide('new', { conf: 'install = none\n', files: { 'notes.md': 'a long enough note to be seen as the same file\n' } });
  tools(s);
  batch(s, 'batch-seed', { '.planning/domain/INDEX.md': '# Index\n' });
  onMain(s, { 'code.txt': 'the base moved: not the branch\'s change\n' });
  const line = /⚠ no tests ran for this finish: only \.planning\/ changed\n/g;
  let r = runStep(s, wf(['batch-seed']));
  assert.equal(r.rc, 0, r.err);
  assert.equal(r.err.match(line)?.length, 1, r.err);
  phase(s, '1', 'catalog', { '.planning/phases/01-catalog/01-01-PLAN.md': 'plan\n' });
  assert.equal(runStep(s, wf(['1'])).rc, 0);

  // one file outside, a file moved in, a file moved out: code changed
  batch(s, 'batch-code', { '.planning/a.md': 'a', 'a.txt': 'a' });
  refused(s, ['batch-code'], NO_TESTS, 'batch-code');
  const moved = batch(s, 'batch-moved', { '.planning/a.md': 'a' });
  git(moved, 'mv', 'notes.md', '.planning/notes.md');
  commitAll(moved, 'move in');
  refused(s, ['batch-moved'], NO_TESTS, 'batch-moved');
  const back = batch(s, 'batch-out', { '.planning/a.md': 'a' });
  git(back, 'mv', '.planning/ROADMAP.md', 'ROADMAP.md');
  commitAll(back, 'move out');
  refused(s, ['batch-out'], NO_TESTS, 'batch-out');

  // a script or a test command still runs, and a wrong premerge path is still refused
  batch(s, 'batch-more', { '.planning/b.md': 'b' });
  write(sub(s, '.gsd.conf'), 'install = none\npremerge = custom/check.sh\n');
  refused(s, ['batch-more'], /✗ premerge = custom\/check\.sh/, 'batch-more');
  write(sub(s, '.gsd.conf'), 'install = none\ntest = false\n');
  refused(s, ['batch-more'], /tests failed \(before merge\)/, 'batch-more');
});

test('only .planning/ changed: judged by everything the push would bring', () => {
  const only = /⚠ no tests ran for this finish: only \.planning\/ changed\n/;
  const s = makeSide('new', { conf: 'install = none\n' });
  tools(s);
  onMain(s, { '.planning/note.md': 'n' }, { push: false }); // not pushed, but no code either
  batch(s, 'batch-a', { '.planning/a.md': 'a' });
  let r = runStep(s, wf(['batch-a']));
  assert.equal(r.rc, 0, r.err);
  assert.match(r.err, only);
  onMain(s, { 'code.txt': 'code' }, { push: false });
  batch(s, 'batch-b', { '.planning/b.md': 'b' });
  refused(s, ['batch-b'], NO_TESTS, 'batch-b');
  git(s.R, 'push', '-q', 'origin', 'main');
  assert.equal(runStep(s, wf(['batch-b'])).rc, 0);

  // no remote: the branch against the base, there is no push
  git(s.R, 'remote', 'remove', 'origin');
  onMain(s, { 'more.txt': 'code' }, { push: false });
  batch(s, 'batch-c', { '.planning/c.md': 'c' });
  r = runStep(s, wf(['batch-c']));
  assert.equal(r.rc, 0, r.err);
  assert.match(r.err, only);
});

test('only .planning/ changed: code another session pushed meanwhile is not ours', { skip: process.platform === 'win32' && 'a PATH stub named git is not run on Windows' }, () => {
  const s = makeSide('new', { conf: 'install = none\n' });
  tools(s);
  racer(s);
  batch(s, 'batch-a', { '.planning/a.md': 'a' });
  const real = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
  write(path.join(s.stub, 'git'), `#!/bin/sh\ncase " $* " in *" push origin HEAD:"*) [ -e "$RACE_CLONE.done" ] || sh "$RACE_SH" ;; esac\nexec "${real}" "$@"\n`, 0o755);
  const r = runStep(s, wf(['batch-a'], { env: E({ RACE_MODE: 'other' }) }));
  assert.equal(r.rc, 0, r.err);
  assert.match(r.out, /push rejected/);
  assert.equal(git(s.origin, 'show', 'main:other.txt'), 'x\n');
});

test('planningOnly: no git setting hides a path', () => {
  const s = makeSide('new');
  const base = git(s.R, 'rev-parse', 'HEAD').trim();
  const commit = (msg: string): string => {
    git(s.R, 'commit', '-qm', msg);
    return git(s.R, 'rev-parse', 'HEAD').trim();
  };
  git(s.R, 'update-index', '--add', '--cacheinfo', `160000,${base},lib`);
  const module = commit('submodule');
  git(s.R, 'mv', '.planning/ROADMAP.md', 'ROADMAP.md');
  const moved = commit('move out');
  write(sub(s, 'é "x".txt'), 'x');
  git(s.R, 'add', 'é "x".txt');
  const odd = commit('odd name');
  write(sub(s, '.planning/é "x".md'), 'x');
  git(s.R, 'add', '.planning');
  const plan = commit('planning');
  const hidden: string[] = [];
  const settings: Array<[string, string]> = [['', ''], ['diff.ignoreSubmodules', 'all'], ['submodule.lib.ignore', 'all'], ['diff.renames', 'copies'], ['diff.external', 'true'], ['diff.trustExitCode', 'true'], ['core.quotePath', 'true'], ['diff.relative', 'true'], ['diff.submodule', 'log'], ['diff.noprefix', 'true']];
  for (const [k, v] of settings) {
    if (k !== '') git(s.R, 'config', k, v); // they add up
    for (const [name, from, to] of [['module', base, module], ['moved', module, moved], ['odd', moved, odd]] as const) if (planningOnly(s.R, from, to)) hidden.push(`${name}: ${k}`);
    assert.equal(planningOnly(s.R, odd, plan), true, k);
  }
  assert.deepEqual(hidden, []);
});

test('npmHasTest reads package.json as JSON', () => {
  const s = makeSide('new');
  const f = sub(s, 'package.json');
  const has = (text: string): boolean => {
    write(f, text);
    return npmHasTest(f);
  };
  assert.equal(has('{"scripts":{"format":"prettier src/*.{js,ts}","test":"node --test"}}'), true);
  assert.equal(has('{"scripts":{"test":"echo \\"Error: no test specified\\" && exit 1"}}'), true, 'npm\'s placeholder, as before');
  assert.equal(has('\uFEFF{"scripts":{"test":"x"}}'), true, 'a BOM, as npm reads it');
  assert.equal(has('{"scripts":{"build":"x"},"config":{"test":"y"}}'), false);
  assert.equal(has('{"scripts":{"build":"say \\"test\\": now"}}'), false);
  for (const broken of ['', '{"scripts":{"test":"x"', 'null', '[]', '{"scripts":null}', '{"scripts":{"test":1}}']) assert.equal(has(broken), false, broken);
  assert.equal(npmHasTest(sub(s, 'nope.json')), false);
});
