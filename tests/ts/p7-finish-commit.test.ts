// gsdt-finish <branch> --commit <sha> --into <base>: the finish of one agreed commit (docs/plan-foreman-part3.md, B).
// It only refuses more and deletes less, never merges twice, and once the commit is in the base it only tidies.
import { existsSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { isSha } from '../../src/commands/wt-finish.ts';
import { survivors } from '../../src/foreman-finish.ts';
import type { PsRow } from '../../src/ai-run.ts';
import test, { type TestContext } from 'node:test';
import { fin, git, makeSide, onMain, phase, runStep, tools, write, type Side } from './p7-helpers.ts';

const BR = 'phase-1-catalog';
type F = { s: Side; w: string; sha: string; base: string; run: (...more: string[]) => { rc: number | null; out: string; err: string }; origin: () => string; merges: () => number; has: (ref: string) => boolean };
/** `test` = the project's test command: a script beside the repository, so that it is not a change in it */
function side(t: TestContext, script = 'exit 0'): F {
  const s = makeSide('new', { conf: 'base = main\ninstall = none\ntest = sh "$STEP_SH"\n' });
  t.after(() => rmSync(s.root, { recursive: true, force: true }));
  tools(s);
  const w = phase(s), sha = git(w, 'rev-parse', 'HEAD').trim(), step = path.join(s.root, 'step.sh');
  write(step, `echo "$PWD" >> "${s.root}/tests-ran"\n${script}\n`);
  const env = (): Record<string, string> => ({ STEP_SH: step, WT: w, ORIGIN: s.origin, SIDE: s.root, MAIN_R: s.R });
  const has = (ref: string): boolean => git(s.R, 'for-each-ref', '--format=%(refname)', ref).trim() !== '';
  const origin = (): string => git(s.R, 'ls-remote', 'origin', 'refs/heads/main').split('\t')[0] as string;
  const base = origin();
  return {
    s, w, sha, base, origin, has,
    run: (...more) => runStep(s, fin([BR, ...(more.length > 0 ? more : ['--commit', sha, '--into', 'main'])], { env: () => env() })),
    merges: () => { git(s.R, 'fetch', '-q', 'origin'); return git(s.R, 'rev-list', '--merges', `${base}..origin/main`).trim().split('\n').filter((x) => x !== '').length; },
  };
}
const ran = (f: F): boolean => existsSync(path.join(f.s.root, 'tests-ran'));
/** what a finish that was killed right after its push leaves: the merge is on origin, the worktree stands on it */
function pushedAndDied(f: F): void {
  git(f.w, 'checkout', '-q', '--detach', 'main');
  git(f.w, 'merge', '-q', '--no-ff', BR, '-m', `Merge ${BR} into main`);
  git(f.w, 'push', '-q', 'origin', 'HEAD:refs/heads/main');
}

test('the agreed commit lands like in every finish', (t) => {
  const f = side(t), r = f.run();
  assert.equal(r.rc, 0, r.out + r.err);
  assert.equal(f.merges(), 1);
  assert.ok(!existsSync(f.w) && !f.has(`refs/heads/${BR}`));
});

test('both flags or none, a whole commit, not with --pr; another base or another commit: nothing happens', (t) => {
  const f = side(t), other = git(f.s.R, 'rev-parse', 'main').trim();
  for (const [args, why] of [[['--commit', f.sha], /--commit and --into/], [['--into', 'main'], /--commit and --into/], [['--commit', f.sha.slice(0, 8), '--into', 'main'], /whole commit/],
    [['--pr', '--commit', f.sha, '--into', 'main'], /--pr/], [['--commit', f.sha, '--into', 'develop'], /the base is 'main'[\s\S]*'develop'/], [['--commit', other, '--into', 'main'], /was agreed/]] as [string[], RegExp][]) {
    const r = f.run(...args);
    assert.equal(r.rc, 1, args.join(' ') + r.out);
    assert.match(r.err, why);
  }
  assert.equal(f.origin(), f.base);
  assert.ok(existsSync(f.w) && !ran(f));
});

test('the branch moves while the tests run: nothing is merged', (t) => {
  const f = side(t, `[ -e "$SIDE/once" ] || { : > "$SIDE/once"; git -C "$WT" -c user.name=t -c user.email=t@example.invalid commit -q --allow-empty -m later; }`), r = f.run();
  assert.equal(r.rc, 1, r.out);
  assert.match(r.err, /was agreed/);
  assert.equal(f.origin(), f.base);
});

test('commits of the local base that origin lacks are not pushed along', (t) => {
  const f = side(t);
  onMain(f.s, { 'mine.txt': 'not pushed\n' }, { push: false });
  const r = f.run();
  assert.equal(r.rc, 1, r.out);
  assert.match(r.err, /1 commit[\s\S]*origin does not have/);
  assert.equal(f.origin(), f.base);
});

test('tests that make a commit on the merged tree: nothing is pushed', (t) => {
  const f = side(t, 'git symbolic-ref -q HEAD > /dev/null || git -c user.name=t -c user.email=t@example.invalid commit -q --allow-empty -m sneaky'), r = f.run();
  assert.equal(r.rc, 1, r.out);
  assert.match(r.err, /the tests moved/);
  assert.equal(f.origin(), f.base);
  assert.equal(git(f.w, 'branch', '--show-current').trim(), BR);
});

test('the push of an earlier, killed try arrives during this one: one merge, not two', (t) => {
  // the earlier try's merge is made beside the repository and arrives when the tests of the merged tree run
  const f = side(t, `git symbolic-ref -q HEAD > /dev/null || [ -e "$SIDE/once" ] || { : > "$SIDE/once"; git clone -q "$ORIGIN" "$SIDE/first"; cd "$SIDE/first"; git fetch -q "$MAIN_R" ${BR}; git -c user.name=t -c user.email=t@example.invalid merge -q --no-ff FETCH_HEAD -m first; git push -q origin HEAD:main; }`);
  const r = f.run();
  assert.equal(r.rc, 0, r.out + r.err);
  assert.equal(f.merges(), 1);
  assert.equal(git(f.s.R, 'log', '-1', '--format=%s', 'origin/main').trim(), 'first');
  assert.ok(!existsSync(f.w) && !f.has(`refs/heads/${BR}`));
});

test('landed already, the worktree still on the merge: only the tidying, no tests, no push', (t) => {
  const f = side(t, 'exit 1');
  pushedAndDied(f);
  const at = f.origin(), r = f.run();
  assert.equal(r.rc, 0, r.out + r.err);
  assert.match(r.out, /only the tidying/);
  assert.ok(!ran(f) && !existsSync(f.w) && !f.has(`refs/heads/${BR}`));
  assert.equal(f.origin(), at);
  assert.equal(git(f.s.R, 'rev-parse', 'main').trim(), at);
});

test('landed already, and the worktree is gone: the branch goes too', (t) => {
  const f = side(t, 'exit 1');
  pushedAndDied(f);
  git(f.s.R, 'worktree', 'remove', '--force', f.w);
  const r = f.run();
  assert.equal(r.rc, 0, r.out + r.err);
  assert.ok(!f.has(`refs/heads/${BR}`));
});

test('landed already, and somebody made a commit on the merge in the worktree: it is kept under a name', (t) => {
  const f = side(t, 'exit 1');
  pushedAndDied(f);
  write(path.join(f.w, 'only-copy.txt'), 'x\n');
  git(f.w, 'add', '.');
  git(f.w, 'commit', '-q', '-m', 'only copy');
  const x = git(f.w, 'rev-parse', 'HEAD').trim(), r = f.run();
  assert.equal(r.rc, 0, r.out + r.err);
  assert.match(git(f.s.R, 'for-each-ref', '--format=%(objectname)', 'refs/gsdt/interrupted'), new RegExp(x));
  assert.match(r.err, /refs\/gsdt\/interrupted/);
});

test('an empty answer of git never becomes a push', () => {
  for (const x of ['', 'main', 'abc', '0'.repeat(39)]) assert.ok(!isSha(x));
  assert.ok(isSha('a'.repeat(40)));
});

test('what still runs of a finish: its group and what was left, never a program that has the number now', () => {
  const row = (pid: number, pgid: number, start = 's'): PsRow => ({ pid, pgid, ppid: 1, start });
  assert.deepEqual(survivors([{ pid: 41, start: 's' }], [], [row(42, 41)]), [42]);
  assert.deepEqual(survivors([{ pid: 41, start: 's' }], [], [row(41, 41, 'later'), row(42, 41, 'later')]), []);
  assert.deepEqual(survivors([], [{ pid: 50, start: 's' }], [row(50, 50)]), [50]);
  assert.equal(survivors([], [], null), null);
});

test('not landed, and the worktree is gone while another folder has its name: nothing runs there', (t) => {
  const f = side(t);
  git(f.s.R, 'worktree', 'remove', '--force', f.w);
  write(path.join(f.w, 'mine.txt'), 'mine\n');
  const r = f.run();
  assert.equal(r.rc, 1, r.out);
  assert.match(r.err, /no worktree that git knows/);
  assert.ok(!ran(f));
  assert.equal(f.origin(), f.base);
});

test('the proof page is changed after its tests: nothing is pushed', (t) => {
  const f = side(t);
  write(path.join(f.s.R, '.git/hooks/post-commit'), '#!/bin/sh\n[ -e "$SIDE/once" ] && exit 0\ngit log -1 --format=%s | grep -q "the proof of" || exit 0\n: > "$SIDE/once"\necho x > sneaky.txt; git add -f sneaky.txt; git commit -q --amend --no-edit\n', 0o755);
  const r = f.run();
  assert.equal(r.rc, 1, r.out);
  assert.match(r.err, /after its tests/);
  assert.equal(f.origin(), f.base);
});

test('--tidy-only merges nothing when the commit is not in the base', (t) => {
  const f = side(t), r = f.run('--commit', f.sha, '--into', 'main', '--tidy-only');
  assert.equal(r.rc, 1, r.out);
  assert.match(r.err, /only to tidy up/);
  assert.equal(f.origin(), f.base);
  assert.ok(existsSync(f.w));
});

test('landed already, and a folder of somebody else has the usual name of the worktree: it is not touched', (t) => {
  const f = side(t, 'exit 1');
  pushedAndDied(f);
  git(f.s.R, 'worktree', 'remove', '--force', f.w);
  write(path.join(f.w, 'mine.txt'), 'mine\n');
  const r = f.run();
  assert.equal(r.rc, 0, r.out + r.err);
  assert.equal(readFileSync(path.join(f.w, 'mine.txt'), 'utf8'), 'mine\n');
});

test('new files that git status is told to hide are seen all the same', (t) => {
  const f = side(t, 'echo mine > "$WT/new-note.txt"');
  git(f.s.R, 'config', 'status.showUntrackedFiles', 'no');
  const r = f.run();
  assert.equal(f.merges(), 1, r.err);
  assert.ok(existsSync(path.join(f.w, 'new-note.txt')));
});

test('without origin, the main checkout goes to another branch while the tests run: nothing is merged there, nothing is removed', (t) => {
  const f = side(t, 'git -C "$MAIN_R" checkout -q -B elsewhere');
  git(f.s.R, 'remote', 'remove', 'origin');
  const r = f.run();
  assert.equal(r.rc, 1, r.out);
  assert.equal(git(f.s.R, 'rev-parse', 'elsewhere'), git(f.s.R, 'rev-parse', 'main'));
  assert.ok(existsSync(f.w) && f.has(`refs/heads/${BR}`));
});

test('landed already, with commits that only the local base has: the knowledge base does not push them along', (t) => {
  const f = side(t, 'exit 1');
  pushedAndDied(f);
  git(f.s.R, 'pull', '-q', '--ff-only', 'origin', 'main');
  onMain(f.s, { 'mine.txt': 'not pushed\n' }, { push: false });
  const at = f.origin(), r = f.run();
  assert.equal(r.rc, 0, r.out + r.err);
  assert.match(r.err, /the knowledge base is not folded/);
  assert.equal(f.origin(), at);
});

test('a new file in the worktree while the finish ran: landed, and the worktree is kept; a plain finish removes it as before', (t) => {
  const note = 'echo mine > "$WT/new-note.txt"', f = side(t, note), r = f.run();
  assert.equal(r.rc, 0, r.out + r.err);
  assert.equal(f.merges(), 1);
  assert.equal(readFileSync(path.join(f.w, 'new-note.txt'), 'utf8'), 'mine\n');
  assert.match(r.err, /new-note\.txt/);
  assert.ok(f.has(`refs/heads/${BR}`));
  const g = side(t, note);
  assert.equal(runStep(g.s, fin([BR], { env: () => ({ STEP_SH: path.join(g.s.root, 'step.sh'), WT: g.w, SIDE: g.s.root }) })).rc, 0);
  assert.ok(!existsSync(g.w));
});
