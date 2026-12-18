// gsdt-list derives PLANS/STAGE/WORKTREE from the phase files and lays the table
// out without losing text. Read-only command, fixture repo.
// Port of tests/test-list.sh. Run: node --test tests/node/list.test.ts
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { count, git, gsdt, lines, tmp, touch, write } from './g1-helpers.ts';

const WORK = tmp('list');
const R = path.join(WORK, 'repo');
const P = path.join(R, '.planning', 'phases');

write(
  path.join(R, '.planning', 'ROADMAP.md'),
  [
    '# Roadmap',
    '- [x] **Phase 8: verified work**',
    '### Phase 1: nothing yet',
    '### Phase 2: spec only',
    '### Phase 3: discussed',
    '### Phase 4: has screens',
    '### Phase 5: half executed',
    '### Phase 6: finished work',
    '### Phase 7: in flight in its worktree with a very long description that must wrap across several lines',
    '### Phase 8: verified work',
    '### Phase 10: two digit',
    '### Phase 10.1: decimal hotfix',
    '',
  ].join('\n'),
);
for (const f of [
  '02-s/02-SPEC.md',
  '03-d/03-CONTEXT.md',
  '04-u/04-UI-SPEC.md',
  '05-h/05-01-PLAN.md',
  '05-h/05-02-PLAN.md',
  '05-h/05-01-SUMMARY.md',
  '06-f/06-01-PLAN.md',
  '06-f/06-01-SUMMARY.md',
  '08-v/08-01-PLAN.md',
  '08-v/08-01-SUMMARY.md',
  '10-t/10-CONTEXT.md',
  '10.1-h/10.1-01-PLAN.md',
]) {
  touch(path.join(P, f));
}
git(R, 'init', '-qb', 'main');
git(R, 'add', '-A');
git(R, 'commit', '-qm', 'roadmap');
// Phase 7's plan exists only on its branch (in its worktree), not in main.
const WT7 = path.join(WORK, 'wt7');
git(R, 'worktree', 'add', '-qb', 'phase-7-wt', WT7);
touch(path.join(WT7, '.planning', 'phases', '07-w', '07-01-PLAN.md'));
git(R, 'branch', 'phase-6-f-pr'); // no base branch, so -pr belongs to the slug

const compact = gsdt('list', ['--repo', R, '--compact'], { env: { COLUMNS: '70' } });
const OUT = compact.out;

/** One cell of the row for phase `n`; col 1=N 2=PHASE 3=PLANS 4=STAGE 5=WORKTREE. */
function cell(out: string, n: string, col: number): string {
  for (const l of lines(out)) {
    const parts = l.split('│');
    if ((parts[1] ?? '').trim() === n) return (parts[col] ?? '').trim();
  }
  return '';
}

test('gsdt-list --compact exits 0', () => {
  assert.equal(compact.status, 0, compact.out);
});

test('PLANS and STAGE come from the phase\'s artifact files', () => {
  assert.equal(cell(OUT, '1', 3), '—', 'no dir → no plans');
  assert.equal(cell(OUT, '1', 4), '—', 'no dir → no stage');
  assert.equal(cell(OUT, '2', 4), 'spec', 'SPEC.md → spec');
  assert.equal(cell(OUT, '3', 4), 'discuss', 'CONTEXT.md → discuss');
  assert.equal(cell(OUT, '4', 4), 'ui', 'UI-SPEC.md → ui (not spec)');
  assert.equal(cell(OUT, '5', 3), '1/2', '1 of 2 summaries → 1/2');
  assert.equal(cell(OUT, '5', 4), 'execute', '1 of 2 summaries → execute');
  assert.equal(cell(OUT, '6', 3), '✔', 'all summaries → ✔');
  assert.equal(cell(OUT, '6', 4), 'verify', 'all summaries, row not ticked → verify');
  assert.equal(cell(OUT, '8', 3), '✔', 'all summaries → ✔');
  assert.equal(cell(OUT, '8', 4), 'done', 'all summaries, row ticked → done');
  assert.equal(cell(OUT, '10', 4), 'discuss', '10 is not confused with 1');
  assert.equal(cell(OUT, '10.1', 3), '0/1', 'decimal phase 10.1 → its own dir');
});

test('WORKTREE and in-flight state', () => {
  assert.equal(cell(OUT, '7', 5), 'phase-7-wt ●', 'attached worktree is marked ●');
  assert.equal(cell(OUT, '7', 4), 'plan', 'worktree artifacts win over main');
  assert.equal(cell(OUT, '6', 5), 'phase-6-f-pr');
});

test('only summaries matching existing plans count as executed', () => {
  const repo = tmp('list-summary-coverage');
  const phases = path.join(repo, '.planning', 'phases');
  write(path.join(repo, '.planning', 'ROADMAP.md'), [
    '### Phase 1: partially executed',
    '### Phase 2: orphan summary',
    '### Phase 3: all executed',
    '',
  ].join('\n'));
  for (const f of [
    '01-partial/01-01-PLAN.md',
    '01-partial/01-01-SUMMARY.md',
    '01-partial/01-02-PLAN.md',
    '01-partial/01-03-SUMMARY.md',
    '02-orphan/02-01-PLAN.md',
    '02-orphan/02-02-SUMMARY.md',
    '03-executed/03-custom-plan.MD',
    '03-executed/03-CUSTOM-Summary.md',
    '03-executed/03-orphan-SUMMARY.md',
  ]) touch(path.join(phases, f));
  git(repo, 'init', '-qb', 'main');
  const result = gsdt('list', ['--repo', repo, '--compact']);
  assert.equal(result.status, 0, result.out);
  assert.equal(cell(result.out, '1', 3), '1/2');
  assert.equal(cell(result.out, '1', 4), 'execute');
  assert.equal(cell(result.out, '2', 3), '0/1');
  assert.equal(cell(result.out, '2', 4), 'plan');
  assert.equal(cell(result.out, '3', 3), '✔');
  assert.equal(cell(result.out, '3', 4), 'verify');
});

test('layout', () => {
  assert.equal(count(OUT, /^│/), 11, '--compact: one line per phase');
  const wide = gsdt('list', ['--repo', R], { env: { COLUMNS: '70' } }).out;
  // Phase 7's PHASE cell: its row plus the continuation rows below it, joined.
  let on = false;
  let acc = '';
  for (const l of lines(wide)) {
    const parts = l.split('│');
    const k = (parts[1] ?? '').trim();
    if (k === '7') on = true;
    if (on && k !== '' && k !== '7') break;
    if (on && l.startsWith('│')) acc += `${(parts[2] ?? '').trim()} `;
  }
  assert.equal(
    acc.replace(/ $/, ''),
    'in flight in its worktree with a very long description that must wrap across several lines',
    'default wraps long titles without truncating',
  );
  assert.ok(count(wide, /^│/) > 11, 'wrapped title spans several lines');
  const bare = gsdt('list', ['--repo', R], { input: '' });
  assert.ok(bare.out.length > 0, 'renders without a terminal or COLUMNS');
  const noRoadmap = gsdt('list', ['--repo', WORK]);
  assert.notEqual(noRoadmap.status, 0, 'a repo without ROADMAP.md is refused');
});

test('listing plans uses directory entries without a separate stat per artifact', async (t) => {
  const { listPhases } = await import('../../src/commands/list.ts');
  const { default: fs } = await import('node:fs');
  const { syncBuiltinESMExports } = await import('node:module');
  const root = tmp('list-entries');
  const phase = path.join(root, '01-first');
  touch(path.join(phase, '01-01-PLAN.md'));
  touch(path.join(phase, '01-01-SUMMARY.md'));
  fs.mkdirSync(path.join(phase, '01-02-PLAN.md'));
  fs.mkdirSync(path.join(phase, '01-02-SUMMARY.md'));
  const stat = t.mock.method(fs, 'statSync');
  syncBuiltinESMExports();
  t.after(() => { stat.mock.restore(); syncBuiltinESMExports(); });
  const input = { text: '### Phase 1: First', phasesRoot: root, wt: new Map(), branches: [] };
  assert.deepEqual(listPhases(input).phases[0]?.plans, { done: 1, total: 1 });
  const files = stat.mock.calls.filter(c => /-(PLAN|SUMMARY)\.md$/.test(String(c.arguments[0])));
  assert.equal(files.length, 0);
});

test('--brief keeps every JSON phase and its progress on one untruncated line', () => {
  const result = gsdt('list', ['--repo', R, '--brief'], { env: { COLUMNS: '20' } });
  assert.equal(result.status, 0, result.out);
  const { phases } = JSON.parse(gsdt('list', ['--repo', R, '--json']).stdout);
  assert.equal(phases.length, 10);
  const rows = lines(result.stdout).filter(l => /^\d/.test(l));
  assert.equal(rows.length, phases.length);
  for (const [i, p] of phases.entries()) {
    assert.equal(rows[i], `${p.n} ${p.plans.done}/${p.plans.total} ${p.stage} ${p.branch ?? '—'}${p.worktree ? ' ●' : ''} | ${p.title}`);
  }
  assert.ok(Buffer.byteLength(result.stdout) < Buffer.byteLength(OUT) / 2);
  assert.match(result.stdout, /in flight/);
});

test('--brief retains questions, next steps, other writers and warnings even without headings', async () => {
  const { renderBrief } = await import('../../src/commands/list.ts');
  const branch = 'phase-7-δοκιμή';
  const last = 'Do we need to keep the archived data from previous versions when migrating these accounts to the new service, including تاريخ المعاملات؟';
  const s = { state: 'asking', since: 1, updated: 1, title: 'Review', last, provider: 'codex' } as const;
  const side = 'side-worktree-with-a-long-name-that-must-survive';
  for (const text of ['### Phase 7: مرحبا', '']) {
    const out = renderBrief({
      text, roadmap: 'ROADMAP.md', phasesRoot: P, branches: [branch], wt: new Map([[branch, WT7]]),
      batches: ['batch-a'], disputed: ['billing.policy'], todos: { files: 1, boxes: 3 },
      flight: { now: 10, rows: [{ branch, next: 'execute', sessions: [s] }], others: [{ ...s, where: side, state: 'working' }] },
    });
    for (const part of [text ? 'مرحبا' : 'no phases found', branch, 'next: execute', last, side, 'working', 'codex', 'batch-a', 'billing.policy', '3 open checkboxes']) {
      assert.ok(out.includes(part), part);
    }
  }
});

test('--brief supports one archive and rejects conflicting formats explicitly', () => {
  const repo = tmp('brief-archive');
  git(repo, 'init', '-qb', 'main');
  write(path.join(repo, '.planning', 'milestones', 'v1.0-ROADMAP.md'), '### Phase 02.1: Archived\n');
  const result = gsdt('list', ['--repo', repo, '--milestone', '1.0', '--brief']);
  assert.equal(result.status, 0, result.out);
  assert.match(result.stdout, /^02\.1 0\/0 — — \| Archived$/m);
  assert.match(result.stdout, /milestone v1.0 \(archived\)/);
  assert.doesNotMatch(result.stdout, /new phase/);
  for (const flag of ['--json', '--attention', '--milestones', '--compact', '-c', '--full']) {
    const bad = gsdt('list', [flag, '--brief', '--repo', R]);
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /--brief cannot be combined/);
    assert.equal(bad.stdout, '');
  }
});

test('pre-claim instructions use the complete --brief inventory', async () => {
  const { RULES_BASE } = await import('../../src/rules-text.ts');
  const { PKG, read } = await import('./g1-helpers.ts');
  assert.ok(RULES_BASE.includes('Run `gsdt-list --brief` before claiming.'));
  for (const skill of ['gsdt-worktrees', 'gsdt-idea']) {
    assert.ok(read(path.join(PKG, 'skills', skill, 'SKILL.md')).includes('`gsdt-list --brief`'), skill);
  }
});

test('in-flight matching resolves each distinct checkout once across worktrees and notes', async t => {
  const { buildFlight } = await import('../../src/commands/list.ts');
  const { default: fs } = await import('node:fs');
  const { syncBuiltinESMExports } = await import('node:module');
  const side = tmp('side');
  const wt = new Map([['batch-a', WT7], ['batch-b', side]]);
  const notes = [WT7, R, side, WT7].map((top, i) => ({
    id: String(i), title: String(i), top, main: R, cwd: top, state: 'working' as const, since: 1, updated: 1,
    last: '', transcript: '', pid: 0, provider: 'codex' as const,
  }));
  const real = t.mock.method(fs, 'realpathSync');
  syncBuiltinESMExports();
  t.after(() => { real.mock.restore(); syncBuiltinESMExports(); });
  const flight = buildFlight(R, [], [...wt.keys()], wt, notes);
  assert.deepEqual(flight.rows.map(r => r.sessions.map(s => s.title)), [['0', '3'], ['2']]);
  assert.deepEqual(flight.others.map(s => s.where), ['main checkout']);
  assert.equal(real.mock.callCount(), 3);
});

test('brief sanitizes controls in titles, session names, questions and other checkouts', async () => {
  const { renderBrief } = await import('../../src/commands/list.ts');
  const branch = 'phase-7-feature';
  const s = { provider: 'claude', state: 'asking', since: 1, updated: 1, title: 'Name\x1b[2J', last: 'Keep\n2 0/1 forged\rtext?' } as const;
  const out = renderBrief({
    text: '### Phase 7: Title\u202e', roadmap: 'ROADMAP.md', phasesRoot: P, branches: [branch],
    wt: new Map([[branch, WT7]]), batches: [], disputed: ['test\x07'],
    flight: {now: 1, rows: [{branch, next: 'execute', sessions: [s]}], others: [{...s, where: 'x\x9by'}]},
  });
  assert.doesNotMatch(out, /[\x00-\x09\x0b-\x1f\x7f-\x9f\u202e]|^2 0\/1/m);
  assert.match(out, /Keep 2 0\/1 forged text\?/);
});

test('list, doctor and finish only count summaries matching actual plan files', async () => {
  const { verifyDebtGate } = await import('../../src/common.ts');
  const repo = tmp('unmatched');
  const dir = path.join(repo, '.planning/phases/01-cart');
  git(repo, 'init', '-qb', 'main');
  write(path.join(repo, '.gsd.conf'), 'base = main\n');
  write(path.join(repo, '.planning/ROADMAP.md'), '- [ ] **Phase 1: Cart**\n### Phase 1: Cart\n');
  for (const name of ['01-PLAN', '02-PLAN', '01-SUMMARY', '03-SUMMARY']) touch(path.join(dir, '01-' + name + '.md'));
  const reports = () => {
    const phase = JSON.parse(gsdt('list', ['--repo', repo, '--json']).stdout).phases[0];
    const doctor = gsdt('doctor', ['--json'], {cwd: repo});
    const warning = JSON.parse(doctor.stdout).warnings.some((w: {code: string}) => w.code === 'T027');
    return [phase.plans.done, warning, Boolean(verifyDebtGate(repo,'phase-1-cart').stderr)];
  };
  assert.deepEqual(reports(), [1, false, false]);
  const { mkdirSync, rmdirSync } = await import('node:fs');
  const fake = path.join(dir, '01-02-SUMMARY.md');
  mkdirSync(fake);
  assert.deepEqual(reports(), [1, false, false]);
  rmdirSync(fake);
  touch(path.join(dir, '01-02-summary.MD'));
  assert.deepEqual(reports(), [2, true, true]);
});

test('STATE repair ignores orphan summaries, even across phase folders', async () => {
  const { computeTruth } = await import('../../src/planning.ts');
  const dir = tmp('state-repair');
  write(path.join(dir, 'ROADMAP.md'), '### Phase 1: Cart\n### Phase 2: Shipping\n');
  touch(path.join(dir, 'phases/01-cart/01-01-PLAN.md'));
  touch(path.join(dir, 'phases/02-ship/01-01-SUMMARY.md'));
  assert.equal(computeTruth(dir)?.['progress.completed_plans'], 0);
  touch(path.join(dir, 'phases/01-cart/01-01-summary.MD'));
  assert.equal(computeTruth(dir)?.['progress.completed_plans'], 1);
});
