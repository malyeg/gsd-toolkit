// Read-only triage across real, isolated repositories.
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
