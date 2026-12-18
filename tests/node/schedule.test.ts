import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { git, gsdt, tmp, write } from './g1-helpers.ts';

function fixture(text: string) {
  const main = tmp('schedule');
  git(main, 'init', '-qb', 'main');
  write(path.join(main, '.planning/ROADMAP.md'), text);
  git(main, 'add', '.');
  git(main, 'commit', '-qm', 'roadmap');
  const list = (...flags: string[]) => gsdt('list', ['--repo', main, '--schedule', ...flags]);
  const schedule = () => {
    const r = list('--json');
    assert.equal(r.status, 0, r.out);
    return JSON.parse(r.stdout);
  };
  return { main, list, schedule };
}

test('schedule groups independent phases, showing only the first wave as ready without executing', () => {
  const { main, list, schedule } = fixture(`- [x] **Phase 1: Start**
### Phase 01: Start
### Phase 2: Cart
**Depends on**: Phase 01
### Phase 2.1: Catalog
**Depends on:** Nothing (parallel with Phase 2)
### Phase 3: Checkout
**Depends on**: Phases 2, 2.1
### Phase 4: Receipts
Depends on: Phase 3 and Phase 1
### Phase 5: Accounts
**Depends on:** Phase 2 (parallel with Phase 3)
`);
  const before = git(main, 'worktree', 'list', '--porcelain').stdout;
  const plan = schedule();
  assert.deepEqual(plan.waves, [['2', '2.1'], ['3', '5'], ['4']]);
  assert.deepEqual(plan.phases.map((p: any) => p.status), ['done', 'ready', 'ready', 'later', 'later', 'later']);
  assert.deepEqual(plan.phases[3].dependsOn, ['2', '2.1']);
  const text = list().stdout;
  assert.match(text, /Ready[\s\S]*2 Cart[\s\S]*2\.1 Catalog[\s\S]*Later[\s\S]*3 Checkout/);
  assert.equal(git(main, 'worktree', 'list', '--porcelain').stdout, before);
  assert.equal(git(main, 'status', '--porcelain').stdout, '');
});

test('schedule holds cycles, downstream work, missing and ambiguous evidence and backlog', () => {
  const { schedule } = fixture(`### Phase 1: A
**Depends on**: Phase 2
### Phase 2: B
**Depends on**: Phase 1
### Phase 3: C
**Depends on**: Phase 2
### Phase 4: D
**Depends on**: Phase 67
### Phase 5: No evidence
\x60\x60\x60md
**Depends on**: None
\x60\x60\x60
### Phase 6: Unclear
**Depends on**: Phase 7 or 8
### Phase 7: Dup
**Depends on**: None
### Phase 07: Dup
**Depends on**: None
### Phase 8: Two fields
**Depends on**: Nothing
**Depends on**: Phase 1
### Phase 999.1: Later
**Depends on**: None
### Phase 9: Loop
**Depends on**: Phase 9
### Phase 10: Unrelated
**Depends on**: None
`);
  const plan = schedule();
  assert.deepEqual(plan.waves, [['10']]);
  const reasons = plan.phases.map((p: any) => p.reason);
  for (const i of [0, 1, 10]) assert.match(reasons[i], /cycle/i);
  assert.match(reasons[2], /blocked.*2/i);
  assert.match(reasons[3], /missing.*67/i);
  assert.match(reasons[4], /missing/i);
  assert.match(reasons[5], /unclear/i);
  assert.match(reasons[6], /duplicate/i);
  assert.match(reasons[7], /duplicate/i);
  assert.match(reasons[8], /multiple/i);
  assert.match(reasons[9], /backlog/i);
});

test('a claimed phase, an attached writer, and an unticked verification never unlock their dependents', () => {
  const { main, list, schedule } = fixture(`- [x] **Phase 2: Still attached**
### Phase 1: Claimed
**Depends on**: None
### Phase 2: Still attached
**Depends on**: None
### Phase 3: In review
**Depends on**: None
### Phase 4: Downstream
**Depends on**: Phase 2
### Phase 5: Independent
**Depends on**: None
`);
  git(main, 'branch', 'phase-01-claimed');
  git(main, 'worktree', 'add', '-qb', 'phase-2-live', tmp('live'));
  for (const kind of ['PLAN', 'SUMMARY']) write(path.join(main, '.planning/phases/03-review/03-01-' + kind + '.md'), 'work');
  const result = schedule();
  assert.deepEqual(result.waves, [['5']]);
  assert.match(result.phases[0].reason, /branch/);
  assert.match(result.phases[1].reason, /worktree/);
  assert.match(result.phases[2].reason, /verif/i);
  assert.match(result.phases[3].reason, /blocked.*2/i);
  for (const flags of [['--brief'], ['--attention'], ['--recover','2'], ['--compact'], ['--milestones'], ['--milestone','1']]) {
    assert.notEqual(list(...flags).status, 0);
  }
});

test('examples and ambiguous parallel notes cannot make a dependency ready', () => {
  const { schedule } = fixture([
    '~~~markdown', '- [x] **Phase 1: Finished example**', '### Phase 8: Sample', '**Depends on**: None', '~~~',
    '### Phase 1: First', '**Depends on**: None',
    '### Phase 2: Later', '**Depends on**: Phase 1',
    '### Phase 3: Conditional', '**Depends on**: None (parallel with Phase 2, requires Phase 1)',
  ].join('\n'));
  const result = schedule();
  assert.deepEqual(result.waves, [['1'], ['2']]);
  assert.equal(result.phases.length, 3);
  assert.match(result.phases[2].reason, /unclear/i);
});

test('a real feature branch whose slug ends in -pr is still a claim', () => {
  const { main, schedule } = fixture('### Phase 6: Open PR\n**Depends on**: None\n');
  assert.equal(git(main, 'branch', 'phase-6-open-pr').status, 0);
  const plan = schedule();
  assert.deepEqual(plan.waves, []);
  assert.match(plan.phases[0].reason, /branch/);
});
