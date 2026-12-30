// "Mend it before group <N>": a finding of the design review about screens that a later group builds. The groups before it are
// built meanwhile; the named group waits for the mend, and a mend that is forgotten is never passed.
import assert from 'node:assert/strict';
import { readFileSync, rmSync } from 'node:fs';
import { test } from 'node:test';
import { gsdt, git, tmp, write } from './g1-helpers.ts';
import { inspectReview } from '../../src/design-review.ts';
import { renderGroups, type Group } from '../../src/plan-groups.ts';

const read = (f: string): string => readFileSync(f, 'utf8');
const OWNER = 'owner: Mona: mend it before those screens are built';
const row = (id: string, state: string, impact = 'asked: R1; lost draft', last = OWNER): string => `${id} | medium | /rooms | edit | shot 2 | ${impact} | warn | ${state} | ${last}`;

/** Phase 5 in groups: group 1 = plans 1 and 2, group 2 = plan 3, group 3 = plan 4; one wave each unless `waves` says otherwise. */
function planned(waves = [1, 2, 3, 4], gates = 'strict') {
  const repo = tmp('before-group'), dir = `${repo}/.planning/phases/05-shop`;
  const file = (name: string): string => `${dir}/05-${name}.md`;
  git(repo, 'init', '-q', '-b', 'develop');
  git(repo, 'commit', '-q', '--allow-empty', '-m', 'init');
  git(repo, 'checkout', '-q', '-b', 'phase-5-shop');
  write(`${repo}/.planning/design/DESIGN.md`, '# Style\n');
  write(`${repo}/.planning/config.json`, '{"workflow":{"tdd_mode":true}}');
  write(`${repo}/.gsd.conf`, `ui_gates = ${gates}\nreview_provider = codex\n`);
  write(file('CONTEXT'), '# Decisions\n');
  write(file('SPEC'), 'Edit rooms\n');
  write(file('UI-SPEC'), 'Use a dialog\n');
  write(file('LAYOUT'), 'design-review: required\nuser: staff\nsketch: skip owner agreed\npages: /, /cart\ntasks: none owner agreed\n');
  const plan = (i: number): string => `0${i}-PLAN`;
  waves.forEach((w, i) => write(file(plan(i + 1)), `---\nphase: 5\nplan: "0${i + 1}"\nwave: ${w}\n---\n# plan ${i + 1}\n`));
  const group = (nr: number, ...plans: number[]): Group => ({ nr, title: `part ${nr}`, delivers: 'a page', uses: [], creates: [], pages: [], ids: [`R${nr}`], plans: plans.map((i) => `05-${plan(i)}.md`) });
  write(file('GROUPS'), renderGroups('05', 'Shop', [group(1, 1, 2), group(2, 3), group(3, 4)]));
  const ui = (sub: string, ...args: string[]) => gsdt('ui', [sub, '5', '--repo', repo, ...args]);
  ui('validate');
  const now = inspectReview(repo, dir, '05', 'validate').template.match(/^spec: .*$/m)![0];
  const clean = read(file('DESIGN-REVIEW')).replace(/^spec: .*$/m, now).replace('comparison: pending', 'comparison: the dialog of the design is kept')
    .replace(/^(reviewer|patterns|scale|recovery|visual|context|access): *$/gm, '$1: tried it with real data and saw it work').replace(/^findings: *$/m, 'findings: none');
  write(file('DESIGN-REVIEW'), clean);
  assert.equal(ui('agree', '--by', 'owner: yes').status, 0);
  git(repo, 'add', '-A'); git(repo, 'commit', '-q', '-m', 'planned');
  // the review of each group and of the seams, under the headings that the flow asks for
  const asked = gsdt('flow-next', ['5', '--repo', repo]).out;
  write(file('REVIEWS'), `---\nphase: 5\nreviewers: [codex]\n---\n\n${[...asked.matchAll(/under "(## [^"]+)", first line "([^"]+)"/g)]
    .map((m) => `${m[1]}\n\n${m[2]}\n\n- **LOW**: a word\n\n${'The review reads the code and says what it found there. '.repeat(6)}\n`).join('\n')}`);
  git(repo, 'add', '-A'); git(repo, 'commit', '-q', '-m', 'reviewed');
  return {
    repo, dir, file, ui, clean,
    look: () => inspectReview(repo, dir, '05', 'validate'),
    found: (...rows: string[]): void => write(file('DESIGN-REVIEW'), `${clean.replace('findings: none', 'findings: listed')}${rows.join('\n')}\n`),
    done: (...plans: number[]): void => plans.forEach((i) => write(file(`0${i}-SUMMARY`), '# done\n')),
    next: (...args: string[]): string => gsdt('flow-next', ['5', '--repo', repo, ...args]).out,
    guard: (args: string, skill = 'gsd-execute-phase') => gsdt('worktree-guard', [], { env: { CLAUDE_PROJECT_DIR: repo }, input: JSON.stringify({ tool_input: { skill, args } }) }),
  };
}

test('a finding put off to a later group does not block the groups before it, and code names the hold', () => {
  const p = planned();
  p.found(row('F1', 'before group 3'));
  assert.equal(p.look().problem, '');
  assert.equal(p.look().finding, false);
  assert.deepEqual(p.look().held, { group: 3, ids: ['F1'], wave: 1 });
  p.done(1, 2);
  assert.equal(p.look().problem, '');
  assert.equal(p.look().held?.wave, 3);
  assert.equal(p.ui('validate').status, 0);
});

test('the turn of the held group: the finding is open again until it is mended', () => {
  const p = planned();
  p.found(row('F1', 'before group 3'));
  p.done(1, 2, 3);
  assert.match(p.look().problem, /F1 .*before group 3.*its turn is now/);
  assert.equal(p.look().finding, true);
  assert.equal(p.look().held, null);
  assert.equal(p.ui('validate').status, 1);
  p.found(row('F1', 'fixed', undefined, 'tried again: the draft stays'));
  assert.equal(p.look().problem, '');
});

test('a mend that was forgotten is never passed, also when everything is built', () => {
  const p = planned();
  p.found(row('F1', 'before group 2'));
  p.done(1, 2, 3);
  assert.match(p.look().problem, /F1 .*group 2 is being built already/);
  p.done(4);
  assert.match(p.look().problem, /F1 .*group 2 is being built already/);
  // a later group that was built out of turn counts too
  const q = planned();
  q.found(row('F1', 'before group 2'));
  q.done(4);
  assert.match(q.look().problem, /F1 .*being built already/);
});

test('it needs the owner\'s word, a group that is there, and a finding this phase caused', () => {
  const p = planned();
  for (const [bad, why] of [
    [row('F1', 'before group 3', undefined, 'later'), /F1 needs owner: name: /],
    [row('F1', 'before group 9'), /F1 .*there is no group 9/],
    [row('F1', 'before group 1'), /F1 .*its turn is now/],
    [row('F1', 'before group'), /malformed/],
    [row('F1', 'before group 3', 'next door: old form; lost draft'), /F1 is next door/],
  ] as [string, RegExp][]) {
    p.found(bad);
    assert.match(p.look().problem, why, bad);
  }
  p.found(row('F1', 'before group 3'));
  rmSync(p.file('GROUPS'));
  assert.match(p.look().problem, /F1 .*not planned in groups/);
});

test('two holds: the lowest group decides, and one that is due names itself', () => {
  const p = planned();
  p.found(row('F1', 'before group 3'), row('F2', 'before group 2'));
  assert.deepEqual(p.look().held, { group: 2, ids: ['F2'], wave: 1 });
  p.done(1, 2);
  assert.match(p.look().problem, /F2 .*its turn is now/);
  assert.doesNotMatch(p.look().problem, /F1/);
});

test('a wave that also holds a plan of the waiting group is not built', () => {
  const p = planned([1, 1, 2, 2]);
  p.found(row('F1', 'before group 3'));
  assert.equal(p.look().held?.wave, 1);
  p.done(1, 2);
  assert.match(p.look().problem, /its turn is now/);
});

test('the flow names one wave at a time, and the guard lets only those through', () => {
  const p = planned();
  p.found(row('F1', 'before group 3'));
  p.done(1);
  assert.match(p.next('--all'), /^step=execute$[\s\S]*?^run=\/gsd-execute-phase 5 --wave 2$/m);
  assert.match(p.next('--all'), /^note=.*group 3 waits for F1/m);
  assert.equal(p.guard('5 --wave 2').status, 0, p.guard('5 --wave 2').out);
  for (const args of ['5', '5 --wave 3', '5 --wave 4', '5 --wave=2', '5 --wave x', '5 --wave 4 --wave 2', '5 --gaps-only']) {
    const g = p.guard(args);
    assert.notEqual(g.status, 0, args);
    assert.match(g.out, /F1.*group 3/, args);
  }
  p.found(row('F1', 'fixed', undefined, 'tried again: the draft stays'));
  assert.match(p.next('--all'), /^run=\/gsd-execute-phase 5$/m);
  assert.equal(p.guard('5').status, 0);
});

test('the guard holds the group also where the screen gates only warn: it is the owner\'s word', () => {
  const p = planned(undefined, 'warn');
  assert.equal(p.guard('5').status, 0);
  p.found(row('F1', 'before group 3'));
  assert.notEqual(p.guard('5').status, 0);
  assert.equal(p.guard('5 --wave 1').status, 0);
  p.done(1, 2, 3);
  assert.match(p.guard('5 --wave 4').out, /F1.*its turn is now or past/);
  // another problem of the review does not open the door
  const q = planned(undefined, 'warn');
  q.found(row('F1', 'before group 3'));
  write(q.file('SPEC'), 'Edit rooms and beds\n');
  assert.match(q.look().problem, /stale/);
  assert.notEqual(q.guard('5').status, 0);
});

test('when its turn comes the finding goes to the planner, once, and then a retest closes it', () => {
  const p = planned();
  p.found(row('F1', 'before group 3'));
  p.done(1, 2, 3);
  git(p.repo, 'add', '-A'); git(p.repo, 'commit', '-q', '-m', 'built');
  assert.match(p.next(), /^step=design-validate$/m);
  assert.match(p.next(), /^then=.*gsdt-ui agree 5 --review-no/m);
  assert.notEqual(p.guard('5 --gaps', 'gsd-plan-phase').status, 0, 'the planner does not have it yet');
  const said = p.ui('agree', '--review-no');
  assert.equal(said.status, 0, said.out);
  assert.match(read(p.file('UI-NO')), /^- F201: F1, medium, .*lost draft/m);
  assert.match(p.next(), /^step=gaps$/m);
  assert.match(p.next(), /F201: F1, medium/);
  assert.notEqual(p.guard('5').status, 0);
  assert.equal(p.guard('5 --gaps', 'gsd-plan-phase').status, 0, p.guard('5 --gaps', 'gsd-plan-phase').out);
  // the planner changed the plan that is not built yet: now the review looks again
  write(p.file('04-PLAN'), `${read(p.file('04-PLAN'))}\nThe draft stays.\n`);
  assert.match(p.next(), /^step=design-validate$/m);
  assert.match(p.next(), /retest/i);
  p.found(row('F1', 'fixed', undefined, 'tried again: the draft stays'));
  assert.doesNotMatch(p.next(), /^step=design-validate$/m);
});
