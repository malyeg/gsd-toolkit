// A brand-new phase: gsdt-flow-next with no phase folder yet, gsdt-start / gsdt-wt-new from the newest
// base (origin's when the main checkout could not catch up), the offer to fast-forward an untouched phase
// branch, and gsdt-doctor's T036 for a base far behind origin.
// Run: node --test tests/ts/p20-fresh-phase.test.ts
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { NOPTY, PKG, commitAll, envFor, git, makeSide, runStep, sub, write, type Project, type R, type Side, type Step } from './p6-helpers.ts';
import { roadmapPhaseTitle } from '../../src/roadmap.ts';
import { flowNext } from '../../src/commands/flow-next.ts';

const NL = '--no-launch';
const STATE = '# State\n\nold\n';
const start = (s: Side, args: string[], o: Partial<Step> = {}): R => runStep(s, { cmd: 'start', args, ...o });
const cmd = (s: Side, name: string, args: string[], cwd: string): R => {
  const r = spawnSync(path.join(PKG, 'bin', `gsdt-${name}`), args, { cwd, env: envFor(s), encoding: 'utf8' });
  return { out: r.stdout, err: r.stderr, rc: r.status ?? -1 };
};
const head = (dir: string, ref = 'HEAD'): string => git(dir, 'rev-parse', ref).trim();
/** the exit code, not the output: --is-ancestor prints nothing either way */
const contains = (dir: string, commit: string): boolean => spawnSync('git', ['-C', dir, 'merge-base', '--is-ancestor', commit, 'HEAD']).status === 0;
const wtOf = (s: Side, name = 'phase-1-catalog'): string => path.join(s.wtdir, name);

/** another clone pushes n commits to origin/main; the last one also rewrites STATE.md (and what `files` says) */
function landElsewhere(s: Side, n = 1, files: Record<string, string> = {}): string {
  const other = path.join(s.root, `other-${readdirSync(s.root).length}`);
  git(s.root, 'clone', '-q', s.origin, other);
  for (let i = 1; i < n; i++) git(other, 'commit', '-q', '--allow-empty', '-m', `landed ${i}`);
  write(path.join(other, 'landed.txt'), 'the finished phase\n');
  write(path.join(other, '.planning/STATE.md'), '# State\n\nnew\n');
  for (const [f, c] of Object.entries(files)) write(path.join(other, f), c);
  commitAll(other, 'landed');
  git(other, 'push', '-q', 'origin', 'main');
  return head(other);
}
const side = (p: Project = {}): Side => makeSide('new', { state: STATE, ...p });
/** an automatic note in STATE.md, not committed: it blocks a fast-forward that changes the same file */
const NOTE = `${STATE}\nStopped at: context exhaustion at 80%\n`;
const block = (s: Side): void => write(sub(s, '.planning/STATE.md'), NOTE);

// ── problem 1: no phase folder yet ──────────────────────────────────────────

test('roadmapPhaseTitle: padded or not, decimals, only that phase', () => {
  const text = '# Roadmap\n\n- [ ] **Phase 5: listed only**\n\n### Phase 4: Four things\n\n### Phase 02.1: padded\r\n\n### Phase 40: forty\n';
  assert.equal(roadmapPhaseTitle(text, '4'), 'Four things');
  assert.equal(roadmapPhaseTitle(text, '04'), 'Four things');
  assert.equal(roadmapPhaseTitle(text, '2.1'), 'padded');
  assert.equal(roadmapPhaseTitle(text, '40'), 'forty');
  assert.equal(roadmapPhaseTitle(text, '2'), null);
  assert.equal(roadmapPhaseTitle(text, '5'), null);
});

test('gsdt-flow-next: a phase in the ROADMAP with no folder goes to its first step; the plain call makes the folder', () => {
  const s = side({ roadmap: '# Roadmap\n\n### Phase 4: Who sees what\n' });
  assert.equal(start(s, ['-p', '4', NL]).rc, 0);
  const wt = wtOf(s, 'phase-4-who-sees-what');
  const dir = path.join(wt, '.planning/phases/04-who-sees-what');
  assert.equal(existsSync(path.join(wt, '.planning/phases')), false, 'git kept no empty folder');

  for (const args of [['4', '--checkpoint'], ['4', '--all']]) {
    const r = cmd(s, 'flow-next', args, wt);
    assert.equal(r.rc, 0, r.err);
    assert.match(r.out, /^step=discuss$/m);
  }
  // the in-process readers (gsdt-list, --recover) never write
  assert.match(flowNext(['4', '--repo', wt], envFor(s), wt).stdout, /^step=discuss$/m);
  assert.equal(existsSync(dir), false, 'a preview writes nothing');

  const r = cmd(s, 'flow-next', ['4'], wt);
  assert.equal(r.rc, 0, r.err);
  assert.match(r.out, /^step=discuss$/m);
  assert.equal(existsSync(dir), true, 'the plain call made the folder');
  assert.equal(git(wt, 'status', '--porcelain', '--', '.planning/phases').trim(), '');
  assert.equal(cmd(s, 'flow-next', ['4'], wt).out, r.out, 'the same answer with the folder there');
});

test('gsdt-flow-next: a repo with a knowledge base starts a new phase at study', () => {
  const s = side({ files: { '.planning/domain/INDEX.md': '# Domain\n' } });
  assert.equal(start(s, ['-p', '1', NL]).rc, 0);
  const r = cmd(s, 'flow-next', ['1'], wtOf(s));
  assert.equal(r.rc, 0, r.err);
  assert.match(r.out, /^step=study$/m);
  assert.match(r.out, /\.planning\/phases\/01-catalog\/01-BRIEFING\.md/);
});

test('gsdt-flow-next: a decimal phase gets the padded folder', () => {
  const s = side({ roadmap: '# Roadmap\n\n### Phase 2.1: Hot fix\n' });
  assert.equal(start(s, ['-p', '2.1', NL]).rc, 0);
  const wt = wtOf(s, 'phase-2.1-hot-fix');
  assert.equal(cmd(s, 'flow-next', ['2.1'], wt).rc, 0);
  assert.deepEqual(readdirSync(path.join(wt, '.planning/phases')), ['02.1-hot-fix']);
});

test('gsdt-flow-next: a phase that is not in the ROADMAP still fails, and says what to do', () => {
  const s = side();
  git(s.R, 'worktree', 'add', '-qb', 'phase-9-nope', wtOf(s, 'phase-9-nope'));
  for (const args of [['9'], ['9', '--checkpoint']]) {
    const r = cmd(s, 'flow-next', args, wtOf(s, 'phase-9-nope'));
    assert.equal(r.rc, 1);
    assert.equal(r.out, '');
    assert.match(r.err, /phase 9 is not in .*\.planning\/ROADMAP\.md/);
    assert.match(r.err, /gsdt-list/);
  }
  assert.equal(existsSync(path.join(wtOf(s, 'phase-9-nope'), '.planning/phases')), false);
});

test('gsdt-flow-next: a review action on a phase with no folder says there is no plan', () => {
  const s = side();
  assert.equal(start(s, ['-p', '1', NL]).rc, 0);
  const r = cmd(s, 'flow-next', ['1', '--review-run-dir'], wtOf(s));
  assert.equal(r.rc, 1);
  assert.match(r.err, /phase 1 has no folder yet, so no plan to review/);
});

// ── problem 2: the base of a new phase ──────────────────────────────────────

test('gsdt-start -p: a clean main checkout behind origin is fast-forwarded first', () => {
  const s = side();
  const tip = landElsewhere(s, 3);
  const r = start(s, ['-p', '1', NL]);
  assert.equal(r.rc, 0, r.err);
  assert.equal(head(s.R), tip);
  assert.equal(contains(wtOf(s), tip), true, 'the newest code is in the worktree');
});

test("gsdt-start -p: uncommitted changes in the way: the phase starts from origin's code, the changes stay", () => {
  const s = side();
  block(s);
  const old = head(s.R);
  const tip = landElsewhere(s, 3);
  const r = start(s, ['-p', '1', NL]);
  assert.equal(r.rc, 0, r.err);
  assert.equal(existsSync(path.join(wtOf(s), 'landed.txt')), true, 'the finished phase is there');
  assert.equal(contains(wtOf(s), tip), true, 'the newest code is in the worktree');
  assert.match(r.out, /off origin\/main/);
  assert.match(r.err, /'main' in the main checkout stays 3 commit\(s\) behind origin\/main/);
  assert.match(r.err, /\.planning\/STATE\.md/);
  assert.match(r.err, /merge --ff-only origin\/main/);
  assert.equal(head(s.R), old);
  assert.equal(readFileSync(sub(s, '.planning/STATE.md'), 'utf8'), NOTE);
  // the phase branch must not track (and so never push to) the base
  assert.equal(git(s.R, 'for-each-ref', '--format=%(upstream)', 'refs/heads/phase-1-catalog').trim(), '');
});

test("gsdt-start -p: a phase that only origin's ROADMAP has, with the main checkout stuck", () => {
  const s = side();
  block(s);
  landElsewhere(s, 1, { '.planning/ROADMAP.md': '# Roadmap\n\n### Phase 1: catalog\n\n### Phase 2: claimed elsewhere\n' });
  const r = start(s, ['-p', '2', NL]);
  assert.equal(r.rc, 0, r.err);
  assert.match(r.out, /attaching to existing phase 2: claimed elsewhere/);
  assert.equal(existsSync(path.join(wtOf(s, 'phase-2-claimed-elsewhere'), 'landed.txt')), true);
});

test('gsdt-start -p: the main checkout on another branch: still the newest code', () => {
  const s = side();
  git(s.R, 'checkout', '-qb', 'side');
  const tip = landElsewhere(s, 2);
  const r = start(s, ['-p', '1', NL]);
  assert.equal(r.rc, 0, r.err);
  assert.equal(contains(wtOf(s), tip), true, 'the newest code is in the worktree');
  assert.match(r.err, /'main' in the main checkout stays 2 commit\(s\) behind origin\/main/);
  assert.equal(git(s.R, 'branch', '--show-current').trim(), 'side');
});

test('gsdt-start -p: local main has its own commits and lacks origin\'s: refused, nothing made, nothing lost', () => {
  const s = side();
  git(s.R, 'commit', '-q', '--allow-empty', '-m', 'mine');
  const mine = head(s.R);
  landElsewhere(s, 2);
  const r = start(s, ['-p', '1', NL]);
  assert.equal(r.rc, 1);
  assert.match(r.err, /local 'main' has 1 commit\(s\) of its own and lacks 2 of origin\/main/);
  assert.match(r.err, /merge origin\/main/);
  assert.match(r.err, /--no-push/);
  assert.equal(existsSync(s.wtdir), false);
  assert.equal(git(s.R, 'branch', '--list', 'phase-*').trim(), '');
  assert.equal(head(s.R), mine);
  // asked for by name: it goes on, and says what is missing
  const np = start(s, ['-p', '1', NL, '--no-push']);
  assert.equal(np.rc, 0, np.err);
  assert.match(np.err, /lacks 2 commit\(s\) of origin\/main/);
});

test('gsdt-start -p offline: a new phase is refused with the way on; --no-push uses the newest code known here', () => {
  const s = side();
  block(s);
  const tip = landElsewhere(s, 2);
  git(s.R, 'fetch', '-q', 'origin');
  git(s.R, 'remote', 'set-url', 'origin', path.join(s.root, 'nowhere.git'));
  const r = start(s, ['-p', '1', NL]);
  assert.equal(r.rc, 1);
  assert.match(r.err, /could not fetch 'main' from origin/);
  assert.match(r.err, /gsdt-start -p 1 --no-push/);
  assert.equal(existsSync(s.wtdir), false);
  const np = start(s, ['-p', '1', NL, '--no-push']);
  assert.equal(np.rc, 0, np.err);
  assert.equal(contains(wtOf(s), tip), true, 'the newest code is in the worktree');
  // a phase that already has its branch still opens offline, with the warning
  const again = start(s, ['-p', '1', NL]);
  assert.equal(again.rc, 0, again.err);
  assert.match(again.err, /could not fetch 'main' from origin/);
});

test('gsdt-start -p: a clone that does not track the base still gets the newest code', () => {
  const s = side();
  git(s.R, 'config', 'remote.origin.fetch', '+refs/heads/other:refs/remotes/origin/other');
  git(s.R, 'update-ref', '-d', 'refs/remotes/origin/main');
  block(s);
  const tip = landElsewhere(s, 2);
  const r = start(s, ['-p', '1', NL]);
  assert.equal(r.rc, 0, r.err);
  assert.equal(contains(wtOf(s), tip), true, 'the newest code is in the worktree');
});

test('gsdt-start -p: origin has no such branch yet: the local one is all there is', () => {
  const s = side();
  const empty = path.join(s.root, 'empty.git');
  git(s.root, 'init', '-q', '--bare', empty);
  git(s.R, 'remote', 'set-url', 'origin', empty);
  const r = start(s, ['-p', '1', NL]);
  assert.equal(r.rc, 0, r.err);
  assert.match(r.err, /origin has no 'main' branch/);
});

test('gsdt-start -n --no-push on a base known to be behind says what the new phase lacks', () => {
  const s = side();
  landElsewhere(s, 2);
  git(s.R, 'fetch', '-q', 'origin');
  const r = start(s, ['-n', 'cart', NL, '--no-push']);
  assert.equal(r.rc, 0, r.err);
  assert.match(r.err, /lacks 2 commit\(s\) of origin\/main/);
});

test('gsdt-wt-new on its own takes the newest base known here', () => {
  const s = side();
  const tip = landElsewhere(s, 2);
  git(s.R, 'fetch', '-q', 'origin');
  const r = runStep(s, { cmd: 'wt-new', args: ['--phase', '1', '--no-install'] });
  assert.equal(r.rc, 0, r.err);
  assert.match(r.out, /off origin\/main/);
  assert.equal(head(wtOf(s)), tip);
});

// ── an existing phase branch that is behind ─────────────────────────────────

const oldBranch = (p: Project = {}): Side => {
  const s = side({ config: '{"workflow":{"tdd_mode":true,"deep_verify":true,"ui_interaction_capture":true}}\n', ...p });
  git(s.R, 'worktree', 'add', '-qb', 'phase-1-catalog', wtOf(s));
  return s;
};

test('an untouched phase branch behind the base, no terminal: the command is printed, nothing moves', () => {
  const s = oldBranch();
  const old = head(wtOf(s));
  landElsewhere(s, 3);
  const r = start(s, ['-p', '1', NL]);
  assert.equal(r.rc, 0, r.err);
  assert.match(r.err, /'phase-1-catalog' has no commits of its own and is 3 commit\(s\) behind main/);
  assert.match(r.err, /git -C .*phase-1-catalog"? merge --no-edit main/);
  assert.equal(head(wtOf(s)), old);
});

test('an untouched phase branch behind the base, in a terminal: yes moves it, no leaves it', { skip: NOPTY }, () => {
  const s = oldBranch();
  block(s); // the main checkout is stuck: the target is origin/main
  const old = head(wtOf(s));
  const tip = landElsewhere(s, 3);
  const no = start(s, ['-p', '1', NL], { tty: true, input: 'n\n' });
  assert.equal(no.rc, 0, no.out);
  assert.match(no.out, /Fast-forward it to origin\/main now\? \[Y\/n\]/);
  assert.equal(head(wtOf(s)), old);
  const yes = start(s, ['-p', '1', NL], { tty: true, input: 'y\n' });
  assert.equal(yes.rc, 0, yes.out);
  assert.equal(head(wtOf(s)), tip);
  assert.equal(readFileSync(sub(s, '.planning/STATE.md'), 'utf8'), NOTE);
  assert.doesNotMatch(start(s, ['-p', '1', NL], { tty: true, input: 'y\n' }).out, /Fast-forward it/);
});

test('yes, but uncommitted work in the phase worktree is in the way: it stops and keeps the work', { skip: NOPTY }, () => {
  const s = oldBranch();
  const old = head(wtOf(s));
  write(path.join(wtOf(s), '.planning/STATE.md'), 'my work\n');
  landElsewhere(s, 3);
  const r = start(s, ['-p', '1', NL], { tty: true, input: 'y\n' });
  assert.equal(r.rc, 1, r.out);
  assert.match(r.out, /could not fast-forward 'phase-1-catalog'.*\.planning\/STATE\.md/);
  assert.equal(head(wtOf(s)), old);
  assert.equal(readFileSync(path.join(wtOf(s), '.planning/STATE.md'), 'utf8'), 'my work\n');
});

test('a phase branch with its own commits is never offered the fast-forward', () => {
  const s = oldBranch();
  git(wtOf(s), 'commit', '-q', '--allow-empty', '-m', 'phase work');
  landElsewhere(s, 3);
  const r = start(s, ['-p', '1', NL]);
  assert.equal(r.rc, 0, r.err);
  assert.doesNotMatch(r.err, /no commits of its own/);
});

// ── gsdt-doctor ─────────────────────────────────────────────────────────────

type Finding = { code: string; message: string; fix: string };
const doctor = (s: Side): { findings: Finding[]; notes: string[] } => JSON.parse(cmd(s, 'doctor', ['--json', '--repo', s.R], s.R).out) as { findings: Finding[]; notes: string[] };
const t036 = (s: Side): Finding | undefined => doctor(s).findings.find((f) => f.code === 'T036');

test('gsdt-doctor: a base far behind origin is a finding with its command; a few commits stay a note', () => {
  const s = side();
  landElsewhere(s, 19);
  git(s.R, 'fetch', '-q', 'origin');
  assert.equal(t036(s), undefined);
  assert.ok(doctor(s).notes.some((n) => /'main' is 19 commit\(s\) behind origin/.test(n)));
  landElsewhere(s, 1, { 'x.txt': 'x\n' });
  git(s.R, 'fetch', '-q', 'origin');
  const f = t036(s);
  assert.match(f?.message ?? '', /'main' is 20 commit\(s\) behind origin/);
  assert.equal(f?.fix, 'git pull --ff-only origin main');
  // the printed command does fix it
  git(s.R, 'pull', '--ff-only', '-q', 'origin', 'main');
  assert.equal(t036(s), undefined);
});

test('gsdt-doctor: T036 names the uncommitted files in the way, own commits, and another branch checked out', () => {
  const s = side();
  landElsewhere(s, 25);
  git(s.R, 'fetch', '-q', 'origin');
  block(s);
  assert.match(t036(s)?.fix ?? '', /^commit or stash \.planning\/STATE\.md first, then: git pull --ff-only origin main$/);
  git(s.R, 'checkout', '-q', '--', '.planning/STATE.md');
  git(s.R, 'checkout', '-qb', 'side');
  assert.equal(t036(s)?.fix, 'git fetch origin main:main');
  git(s.R, 'checkout', '-q', 'main');
  git(s.R, 'commit', '-q', '--allow-empty', '-m', 'mine');
  const f = t036(s);
  assert.match(f?.message ?? '', /and has 1 commit\(s\) of its own/);
  assert.equal(f?.fix, 'git merge origin/main');
});
