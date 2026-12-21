// Read-only triage across real, isolated repositories.
import { writeFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { gsdt, gitOk, tmp, write } from './g2-helpers.ts';
import type { RepoStatus, FlightSession } from '../../src/commands/list.ts';

const home = tmp('attention-');
const env = { HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: path.join(home, '.config') };
const main = path.join(home, "owner's shop");
const broken = path.join(home, 'broken');
for (const dir of [main, broken]) gitOk(home, ['init', '-q', '-b', 'main', dir]);
write(path.join(env.XDG_CONFIG_HOME, 'gsd/repos'), main + '\n' + broken + '\n');
write(path.join(main, '.planning/ROADMAP.md'), [
  '### Phase 1: Future', '### Phase 2.1: Interrupted', '### Phase 3: Needs verification',
  '- [x] **Phase 4: Landed**', '### Phase 4: Landed',
].join('\n'));
for (const name of ['02.1-p/02.1-01-PLAN.md', '03-q/03-01-PLAN.md', '03-q/03-01-SUMMARY.md']) {
  write(path.join(main, '.planning/phases', name), 'x');
}
write(path.join(main, '.planning/todos/pending/first.md'), '- [ ] item\n');
gitOk(main, ['add', '.']);
gitOk(main, ['commit', '-qm', 'plan']);

test('list --attention gives just actionable work with the repo and fractional phase in the command', () => {
  const run = gsdt('list', ['--attention', '--repo', main], { env });
  assert.equal(run.status, 0, run.out);
  assert.match(run.stdout, /Needs verification[\s\S]*Interrupted[\s\S]*gsdt-start -p 2\.1 --repo .*shop/);
  assert.match(run.stdout, /gsd-capture --list/);
  assert.doesNotMatch(run.stdout, /Future|Landed/);
  const json = gsdt('list', ['--attention', '--repo', main, '--json'], { env });
  assert.deepEqual(JSON.parse(json.stdout).map((x: {kind: string}) => x.kind), ['verify', 'resume', 'todos']);
  for (const flag of [['--milestone', 'v1'], ['--milestones']]) {
    assert.match(gsdt('list', ['--repo', main, '--attention', ...flag], { env }).stderr, /--attention.*current/);
  }
  assert.equal(gitOk(main, ['status', '--porcelain']), '');
});

test('board --attention ranks across repos, keeps read failures and handles an empty registry', () => {
  const run = gsdt('board', ['--attention', '--json'], { env });
  assert.equal(run.status, 0, run.out);
  const rows = JSON.parse(run.stdout);
  assert.deepEqual(rows.map((x: {kind: string}) => x.kind), ['error', 'verify', 'resume', 'todos']);
  assert.match(rows[0].detail, /ROADMAP/);
  assert.equal(rows[1].phase, '3');
  assert.equal(rows[1].repo, "owner's shop");
  assert.match(gsdt('board', ['--attention'], { env: { ...env, XDG_CONFIG_HOME: tmp() } }).stdout, /Nothing needs attention/);
});

test('questions for every checkout come first, oldest first, with no competing launch suggested', async () => {
  const { attention, renderAttention } = await import('../../src/attention.ts');
  const session = (state: FlightSession['state'], since = 50): FlightSession => ({
    state, provider: 'codex', since, updated: since, title: 'Checkout', last: 'Proceed?'
  });
  const phase = (n: string, next: string, ...sessions: FlightSession[]) => ({
    n, next, sessions, title: 'Build ' + n, stage: 'plan', branch: 'phase-' + n + '-build', worktree: '/w/' + n, plans: { total: 1, done: 0 }
  });
  const repo: RepoStatus = {
    repo: 'shop', path: '/tmp/a $(echo hi)', at: 100, todos: { files: 0, boxes: 0 }, disputed: ['tax'],
    phases: [
      phase('1', 'done', session('working')), phase('2', 'plan', session('asking', 20), session('waiting', 40)),
      phase('3', 'execute', session('background')), phase('4', 'review', session('idle')),
      phase('5', 'plan', session('unknown')), phase('6', 'done'), phase('7', 'discuss')
    ],
    batches: [{ branch: 'batch-a', worktree: '/b', sessions: [session('waiting', 10)] }],
    otherSessions: [{ ...session('asking', 30), where: 'main checkout' }],
  };
  const items = attention([repo]);
  assert.deepEqual(items.slice(0, 4).map(i => i.session?.since), [10, 20, 30, 40]);
  assert.deepEqual(items.filter(i => i.command).map(i => i.phase), ['7']);
  assert.deepEqual(items.filter(i => i.phase && ['1', '3'].includes(i.phase)), []);
  assert.match(items.find(i => i.kind === 'disputed')!.detail, /tax/);
  assert.equal(items.find(i => i.kind === 'ready')?.worktree, '/w/6');
  assert.match(items.find(i => i.phase === '4')!.detail, /review/);
  assert.match(items.find(i => i.phase === '5')!.detail, /unconfirmed/);
  const human = renderAttention(items);
  assert.match(human, /Proceed\?/);
  assert.match(human, /Codex/);
  assert.doesNotMatch(human, /gsdt-finish/);
  assert.doesNotMatch(renderAttention(attention([{ ...repo, repo: 'bad\x1b[2J\nname' }])), /\x1b|bad.*\nname/);
});

test('a worktree missing from the current roadmap still surfaces its question exactly once', () => {
  const top = path.join(home, 'archived');
  gitOk(main, ['worktree', 'add', '-qb', 'phase-9-archived', top]);
  const now = Date.now();
  write(path.join(env.XDG_CONFIG_HOME, 'gsd/sessions/archived.json'), JSON.stringify({
    main, top, id: 'archived', title: 'Archive review', since: now, updated: now, state: 'asking', last: 'Keep both?',
  }));
  const status = gsdt('list', ['--repo', main, '--json'], { env });
  assert.equal(status.status, 0, status.out);
  assert.deepEqual(JSON.parse(status.stdout).otherSessions.map((s: {where: string}) => s.where), ['phase-9-archived']);
  const queue = gsdt('list', ['--repo', main, '--attention', '--json'], { env });
  const questions = JSON.parse(queue.stdout).filter((i: { kind: string }) => i.kind === 'question');
  assert.equal(questions.length, 1);
  assert.equal(questions[0].detail, 'Keep both?');
});

test('unconfirmed activity is flagged in batches and other checkouts without suggesting another writer', async () => {
  const { attention } = await import('../../src/attention.ts');
  const session: FlightSession = { state: 'unknown', provider: 'codex', title: 'Interrupted', since: 10, updated: 20, last: '' };
  const rows = attention([{
    repo: 'shop', path: '/shop', at: 100, todos: { files: 0, boxes: 0 }, phases: [],
    batches: [{ branch: 'batch-fix', worktree: '/batch', sessions: [session] }],
    otherSessions: [{ ...session, where: 'phase-9-archived' }, { ...session, state: 'idle', where: 'main checkout' }],
  }]);
  assert.deepEqual(rows.map(i => [i.kind, i.where]), [['check', 'batch-fix'], ['check', 'phase-9-archived']]);
  assert.ok(rows.every(i => !i.command && i.session?.state === 'unknown'));
});

test('PowerShell resume commands quote apostrophes and omit paths with ambiguous quote characters', async () => {
  const { resumeCommand } = await import('../../src/attention.ts');
  assert.equal(resumeCommand("C:/owner's shop", '2.1', true), "gsdt-start -p 2.1 --repo 'C:/owner''s shop'");
  for (const c of ['‘', '’', '‚', '‛', '\n', '\r', '\u202e']) {
    assert.equal(resumeCommand('C:/owner' + c + 's shop', '2', true), undefined);
  }
  assert.equal(resumeCommand('/shop', '2; extra', false), undefined);
});

function interrupted() {
  const home = tmp('recover-');
  const env = { HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: path.join(home, '.config'), GSD_SESSION_PROVIDER: 'claude' };
  const main = path.join(home, 'main');
  const top = path.join(home, 'work');
  gitOk(home, ['init', '-qb', 'main', main]);
  write(path.join(main, '.planning/ROADMAP.md'), '### Phase 2.1: Interrupted\n### Phase 3: Missing\n');
  write(path.join(main, '.gsd.conf'), 'base = main\nui_gates = off\nstudy = off\n');
  gitOk(main, ['add', '.']);
  gitOk(main, ['commit', '-qm', 'start']);
  gitOk(main, ['worktree', 'add', '-qb', 'phase-2.1-test', top]);
  const dir = path.join(top, '.planning/phases/02.1-test');
  for (const name of ['01-PLAN', '01-SUMMARY', '02-PLAN', '03-SUMMARY']) write(path.join(dir, '02.1-' + name + '.md'), 'x');
  gitOk(top, ['add', '.']);
  gitOk(top, ['commit', '-qm', 'checkpoint one']);
  const list = (...flags: string[]) => gsdt('list', ['--repo', main, ...flags], { env });
  const recover = (n = '2.1') => {
    const r = list('--recover', n, '--json');
    assert.equal(r.status, 0, r.out);
    return JSON.parse(r.stdout);
  };
  const note = (id: string, state: string, age = 0) => {
    const now = Date.now() - age;
    write(path.join(env.XDG_CONFIG_HOME, 'gsd/sessions', id + '.json'), JSON.stringify({
      id, main, top, since: now, updated: now, state, title: 'Session ' + id, last: 'Use option B?',
    }));
  };
  return { main, top, list, recover, note, env };
}

test('recovery reads the actual guarded checkpoint, protects local edits, and performs no writes', () => {
  const { top, list, recover, env } = interrupted();
  const expected = gsdt('flow-next', ['2.1', '--checkpoint', '--json'], { cwd: top, env });
  assert.equal(expected.status, 0, expected.out);
  const flow = JSON.parse(expected.stdout);
  const result = recover();
  assert.equal(result.status, 'resume');
  assert.equal(result.step, flow.step);
  assert.equal(result.stop, flow.stop);
  assert.deepEqual(result.checkpoint, flow.checkpoint);
  assert.equal(result.checkpoint.summaries, 1);
  assert.equal(result.checkpoint.plans, 2);
  assert.match(result.checkpoint.lastPhaseCommit, /checkpoint one/);
  assert.match(result.command, /gsdt-start -p 2\.1 --repo/);
  write(path.join(top, 'unfinished.txt'), 'keep');
  const before = gitOk(top, ['status', '--porcelain']);
  const dirty = recover();
  assert.equal(dirty.status, 'inspect');
  assert.equal(dirty.command, undefined);
  const text = list('--recover', '2.1');
  assert.match(text.stdout, /1\/2/);
  assert.match(text.stdout, /uncommitted/i);
  assert.equal(gitOk(top, ['status', '--porcelain']), before);
});

test('recovery isolates active, waiting, stale and idle sessions without inviting a second writer', () => {
  const { recover, note } = interrupted();
  note('a', 'idle');
  assert.equal(recover().status, 'continue');
  note('b', 'background', 16 * 60 * 1000);
  assert.equal(recover().status, 'inspect');
  note('c', 'working');
  assert.equal(recover().status, 'busy');
  note('d', 'asking');
  const result = recover();
  assert.equal(result.status, 'reply');
  assert.equal(result.sessions.length, 4);
  assert.equal(result.command, undefined);
  assert.match(result.detail, /Use option B/);
});

test('an inaccessible phase or failed gate never advertises a new writer', () => {
  const { main, top, recover, list } = interrupted();
  gitOk(main, ['worktree', 'add', '-qb', 'phase-3-empty', top + '-3']);
  // a new phase with no folder yet is not a failure: it can start
  const read3 = (): { kind: string; command?: string } => JSON.parse(list('--attention', '--json').stdout).find((x: {phase: string}) => x.phase === '3');
  assert.equal(read3().kind, 'resume');
  // the phase is not in its own worktree's ROADMAP: the gate fails
  writeFileSync(path.join(top + '-3', '.planning/ROADMAP.md'), '# Roadmap\n');
  const item = read3();
  assert.equal(item.kind, 'worktree');
  assert.equal(item.command, undefined);
  const blocked = recover('3');
  assert.equal(blocked.status, 'blocked');
  assert.match(blocked.detail, /phase 3 is not in .*ROADMAP\.md/);
  assert.equal(blocked.command, undefined);
  gitOk(main, ['branch', 'phase-2.1-other']);
  assert.equal(recover().status, 'blocked');
  for (const args of [['--recover'], ['--recover','1x'], ['--recover','77'], ['--recover','2.1','--brief'], ['--attention','--recover','3']]) {
    assert.notEqual(list(...args).status, 0);
  }
});

test('a padded branch remains claimed and mismatched roadmap spelling prevents a broken command', () => {
  const { top, recover, list } = interrupted();
  gitOk(top, ['branch', '-m', 'phase-02.1-test']);
  assert.match(list('--brief').stdout, /phase-02\.1-test ●/);
  const result = recover();
  assert.equal(result.status, 'inspect');
  assert.equal(result.command, undefined);
  assert.match(result.detail, /padding/);
});

test('a lone -pr slug keeps its writer visible across all inventory and recovery views', () => {
  const { top, main, note, list, recover } = interrupted();
  gitOk(top, ['branch', '-m', 'phase-2.1-open-pr']);
  gitOk(main, ['branch', 'phase-2.1-open-pr-pr']);
  note('active', 'working');
  const row = JSON.parse(list('--json').stdout).phases[0];
  assert.equal(row.branch, 'phase-2.1-open-pr');
  assert.equal(row.sessions[0].state, 'working');
  assert.match(list('--brief').stdout, /phase-2\.1-open-pr ●/);
  assert.doesNotMatch(list('--brief').stdout, /open-pr-pr/);
  assert.equal(recover().status, 'busy');
  assert.deepEqual(JSON.parse(list('--attention','--json').stdout), []);
});

test('attention directs dirty or ambiguous worktrees to read-only recovery, never a second launch', () => {
  const { top, main, list, recover } = interrupted();
  write(path.join(top, 'uncommitted.txt'), 'preserve this');
  assert.equal(recover().status, 'inspect');
  const check = () => {
    const result = list('--attention', '--json');
    assert.equal(result.status, 0, result.out);
    assert.doesNotMatch(result.stdout, /gsdt-start/);
    assert.match(JSON.parse(result.stdout)[0].command, /gsdt-list --recover 2\.1 --repo/);
  };
  check();
  gitOk(main, ['branch', 'phase-2.1-z']);
  assert.equal(recover().status, 'blocked');
  check();
});

test('attention rejects conflicting table switches in either order', () => {
  for (const flags of [['--attention','--full'], ['-c','--attention'], ['--compact','--attention','--json']]) {
    const r = gsdt('list', ['--repo', main, ...flags], { env });
    assert.equal(r.status, 1, r.out);
    assert.equal(r.stdout, '');
    assert.match(r.stderr, /--attention/);
  }
});

test('recovery offers reattachment only for a single verified branch without a checkout', () => {
  const { main, list, recover } = interrupted();
  assert.equal(recover('3').command, undefined);
  gitOk(main, ['branch', 'phase-3-search']);
  const before = gitOk(main, ['worktree', 'list', '--porcelain']);
  const item = JSON.parse(list('--attention', '--json').stdout).find((x: {phase: string}) => x.phase === '3');
  assert.match(item.command, /gsdt-list --recover 3 --repo/);
  const result = recover('3');
  assert.equal(result.status, 'resume');
  assert.match(result.command, /gsdt-start -p 3 --repo/);
  assert.equal(result.checkpoint, undefined);
  assert.equal(gitOk(main, ['worktree', 'list', '--porcelain']), before);
  gitOk(main, ['branch', 'phase-3-other']);
  assert.equal(recover('3').command, undefined);
});

test('flow checkpoints use the actual summary filename regardless of filesystem case rules', async t => {
  const { top, env } = interrupted();
  write(path.join(top, '.planning/phases/02.1-test/02.1-02-summary.MD'), 'done');
  // Simulate case-sensitive lookup on macOS as well.
  const { default: fs } = await import('node:fs');
  const { syncBuiltinESMExports } = await import('node:module');
  const { flowNext } = await import('../../src/commands/flow-next.ts');
  const original = fs.statSync;
  const stat = t.mock.method(fs, 'statSync', (file: string, ...opts: []) => {
    if (String(file).endsWith('02.1-02-SUMMARY.md')) throw new Error('wrong case');
    return original(file, ...opts);
  });
  syncBuiltinESMExports();
  t.after(() => { stat.mock.restore(); syncBuiltinESMExports(); });
  const result = flowNext(['2.1', '--checkpoint', '--json'], {...process.env, ...env, PWD: top}, top);
  assert.equal(result.rc, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).checkpoint.summaries, 2);
});

test('a same-named tag never hides the claimed phase or produces an ambiguous attach', () => {
  const { main, note, list, recover } = interrupted();
  gitOk(main, ['tag', 'phase-2.1-test']);
  note('active', 'working');
  const row = JSON.parse(list('--json').stdout).phases[0];
  assert.equal(row.branch, 'phase-2.1-test');
  assert.equal(row.sessions[0].state, 'working');
  assert.equal(recover().command, undefined);
  gitOk(main, ['branch', 'phase-3-test']);
  gitOk(main, ['tag', 'phase-3-test']);
  assert.equal(recover('3').command, undefined);
});
