// "Mend it before group <N>": a finding of the design review about screens that a later group builds. The groups before it are
// built meanwhile; the named group waits for the mend, and a mend that is forgotten is never passed.
import assert from 'node:assert/strict';
import { readFileSync, rmSync } from 'node:fs';
import { test } from 'node:test';
import { gsdt, git, run, tmp, write } from './g1-helpers.ts';
import { carryHolds, inspectReview } from '../../src/design-review.ts';
import { uiFinishGate } from '../../src/ui.ts';
import { renderGroups, type Group } from '../../src/plan-groups.ts';

const read = (f: string): string => readFileSync(f, 'utf8');
/** the owner's word, as the record wants it: the group and its title */
const word = (state: string): string => { const nr = /\d+/.exec(state)?.[0] ?? '3'; return `owner: Mona: before group ${nr} "part ${nr}": the draft has to stay`; };
const row = (id: string, state: string, impact = 'asked: R1; lost draft', last = word(state)): string => `${id} | medium | /rooms | edit | shot 2 | ${impact} | warn | ${state} | ${last}`;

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
  git(repo, 'add', '-A');
  // older than the plans for sure, so the review counts as folded in, whatever second it is
  assert.equal(run('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'reviewed'], { env: { ...process.env, GIT_COMMITTER_DATE: '2020-01-01T00:00:00Z' } }).status, 0);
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
    [row('F1', 'before group 3', undefined, 'later'), /F1 waits for group 3: its last cell has to say owner: <who>: before group 3 "part 3": /],
    [row('F1', 'before group 3', undefined, 'owner: Mona: mend it'), /its last cell has to say/],
    [row('F1', 'before group 3', undefined, word('2')), /its last cell has to say/],
    [row('F1', 'before group 9'), /F1 .*there is no group 9/],
    [row('F1', 'fixed', undefined, word('3')), /F1 needs retest evidence/],
    [row('F1', 'accepted', undefined, word('3')), /F1: that is the owner’s word to mend it/],
    [row('F1', 'before group 1'), /F1 .*its turn is now/],
    [row('F1', 'before group'), /malformed/],
    [row('F1', 'before group 3').replace('/rooms', '/rooms | /cart'), /malformed/],
    [row('F1', 'before group 3', 'next door: old form; lost draft'), /F1 is next door/],
  ] as [string, RegExp][]) {
    p.found(bad);
    assert.match(p.look().problem, why, bad);
  }
  p.found(row('F1', 'Before group 3'));
  assert.equal(p.look().problem, '', 'capitals are fine');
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
  assert.match(p.guard('5 --wave 4').out, /F1.*its turn is now/);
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

test('a hold that nobody can read stops the build, also where the screen gates only warn', () => {
  const p = planned(undefined, 'warn'), good = row('F1', 'before group 3'), f = p.file('DESIGN-REVIEW');
  const stops = (what: string, why: RegExp): void => { const g = p.guard('5 --wave 1'); assert.notEqual(g.status, 0, what); assert.match(g.out, why, what); };
  p.found(good.replace('/rooms', '/rooms | /cart')); stops('a | in a cell', /F1: nobody can read before which group/);
  p.found(good.replace('before group 3 |', 'before grp 3 |')); stops('a typing mistake', /F1: nobody can read/);
  p.found(good);
  const text = read(f);
  write(f, text.replace('## Findings', '### Findings')); stops('a damaged heading', /no single ## Findings section/);
  write(f, `${text}\n## Findings\n`); stops('a doubled heading', /no single ## Findings section/);
  write(f, `${p.clean.replace('findings: none', `findings: listed\n\n${good}`)}`); stops('outside the list', /F1 waits for a group, but stands outside the list/);
  assert.match(p.next(), /^step=design-validate$[\s\S]*F1 waits for a group, but stands outside/m);
  p.found(good);
  assert.equal(p.guard('5 --wave 1').status, 0);
  p.found();
  write(f, p.clean);
  assert.equal(p.guard('5').status, 0, 'no hold, nothing to stop');
});

test('groups that are cut anew do not move the hold: the user is asked', () => {
  const p = planned(undefined, 'warn');
  p.found(row('F1', 'before group 3'));
  write(p.file('GROUPS'), read(p.file('GROUPS')).replace('Group 3: part 3', 'Group 3: the money page'));
  assert.match(p.look().problem, /F1 waits for group 3 "part 3", and group 3 is "the money page" now: ask the user/);
  assert.notEqual(p.guard('5 --wave 1').status, 0);
  assert.match(p.next(), /^step=design-validate$/m);
});

test('DESIGN.md changed by the build: the flow and the guard still say the same', () => {
  const p = planned();
  p.found(row('F1', 'before group 3'));
  p.done(1);
  write(`${p.repo}/.planning/design/DESIGN.md`, '# Style\n\nA new colour.\n');
  assert.equal(p.look().late, 'design');
  assert.match(p.next(), /^run=\/gsd-execute-phase 5 --wave 2$/m);
  assert.equal(p.guard('5 --wave 2').status, 0, p.guard('5 --wave 2').out);
  p.done(2, 3);
  assert.match(p.next(), /^step=design-validate$/m);
  assert.match(p.next(), /^then=.*--review-no/m);
  assert.equal(p.ui('agree', '--review-no').status, 0);
  assert.match(p.next(), /^step=gaps$/m);
  assert.equal(p.guard('5 --gaps', 'gsd-plan-phase').status, 0, p.guard('5 --gaps', 'gsd-plan-phase').out);
});

test('the finish refuses a forgotten mend, also where the screen gates only warn', () => {
  const p = planned(undefined, 'warn');
  const gate = () => uiFinishGate(p.repo, 'phase-5-shop', p.repo);
  p.found(row('F1', 'before group 3'));
  p.done(1, 2, 3, 4);
  assert.equal(gate().ok, false);
  assert.match(gate().stderr, /F1 was to be mended before group 3, and group 3 is being built already/);
  p.found(row('F1', 'fixed', undefined, 'tried again: the draft stays'));
  assert.equal(gate().ok, true, gate().stderr);
});

test('each hold has its own two rounds with the planner, and the owner can send it back once more', () => {
  const p = planned();
  const four = p.file('04-PLAN');
  const round = (id: string, ok = true): void => {
    const r = p.ui('agree', '--review-no');
    assert.equal(r.status === 0, ok, `${id}: ${r.out}`);
    write(four, `${read(four)}\nOnce more for ${id}.\n`);
    git(p.repo, 'add', '-A'); git(p.repo, 'commit', '-q', '-m', id);
  };
  const turn = (id: string): void => { p.found(row(id, 'before group 3')); git(p.repo, 'add', '-A'); git(p.repo, 'commit', '-q', '-m', 'found'); };
  p.done(1, 2, 3);
  turn('F1'); round('F1'); round('F1');
  turn('F2'); round('F2'); round('F2');
  round('F2', false);
  assert.match(p.next(), /^stop=the planner had F2 2 times.*gsdt-ui agree 5 --no/m);
  const again = p.ui('agree', '--no', 'Mona: no, the draft has to stay');
  assert.equal(again.status, 0, again.out);
  assert.match(read(p.file('UI-NO')), /by: Mona: no, the draft has to stay[\s\S]*F2, medium/);
  assert.match(p.next(), /^step=gaps$/m);
  write(four, `${read(four)}\nThe draft stays.\n`);
  git(p.repo, 'add', '-A'); git(p.repo, 'commit', '-q', '-m', 'planned');
  round('F2');
});

test('words that only look like a hold stop nothing, nor does a note under the list', () => {
  const p = planned(undefined, 'warn'), f = p.file('DESIGN-REVIEW'), free = (what: string): void => { const g = p.guard('5'); assert.equal(g.status, 0, `${what}: ${g.out}`); assert.equal(p.look().stopped, '', what); };
  const done = row('F1', 'fixed', undefined, 'tried again: the draft stays');
  p.found(done.replace('| edit |', '| before grouping the rows |')); free('a cell of a mended finding');
  p.found(done.replace('| warn |', '| Before group 3 |')); free('the words in another cell of a row that can be read');
  write(f, p.clean.replace('findings: none', 'round: 1 | Before grid loads | nothing lost\nfindings: listed') + `${done}\n`); free('a line of a round');
  p.found(done, '', 'A note: the list was read twice.', '', '## Notes', '', 'Asked | answered'); free('a note and a later part');
  rmSync(p.file('GROUPS'));
  p.found(done.replace('| edit |', '| before grouping the rows |')); free('a phase without groups');
});

test('in a phase with groups a state that nobody knows, or a broken row, stops the build', () => {
  const p = planned(undefined, 'warn');
  p.found(row('F1', 'bfore group 3'));
  assert.match(p.guard('5 --wave 1').out, /F1: nobody can read before which group/);
  p.found('F1 | medium | /rooms | edit');
  assert.match(p.guard('5 --wave 1').out, /F1: nobody can read before which group/);
});

test('a hold survives when the review goes back to the older one: --review-no and --no carry it along', () => {
  for (const how of [['--review-no'], ['--no', 'Mona: no way back']]) {
    const p = planned();
    // the plan of group 2 changes the agreed screens; one finding about that goes back now, the other one waits for group 3
    write(p.file('03-PLAN'), read(p.file('03-PLAN')).replace('wave: 3', `wave: 3\nui_deviation_from: ${/^spec: (\w+)/m.exec(read(p.file('UI-AGREED')))![1]}`));
    write(p.file('UI-SPEC'), 'Use a dialog\nSave waits\n');
    const spec = p.look().template.match(/^spec: .*$/m)![0];
    write(p.file('DESIGN-REVIEW'), `${p.clean.replace(/^spec: .*$/m, spec).replace('findings: none', 'findings: listed')}${row('F1', 'before group 3')}\n${row('F2', 'open', 'asked: R1; no way back', 'pending')}\n`);
    git(p.repo, 'add', '-A'); git(p.repo, 'commit', '-q', '-m', 'changed');
    const said = p.ui('agree', ...how);
    assert.equal(said.status, 0, said.out);
    const now = read(p.file('DESIGN-REVIEW'));
    assert.ok(!now.includes(spec), 'the older review is back');
    assert.ok(now.includes(row('F1', 'before group 3')), now.slice(-600));
    assert.match(now, /^findings: listed$/m);
    assert.deepEqual(p.look().held, { group: 3, ids: ['F1'], wave: 1 });
    assert.equal(p.look().problem, '');
  }
});

test('held rows in another version of the review: the same finding keeps its place, a number that is taken gives way, nothing is written twice', () => {
  const text = (...rows: string[]): string => `findings: ${rows.length === 0 ? 'none' : 'listed'}\n\n## Findings\n\n${rows.join('\n')}\n\n## Notes\n\nnone\n`;
  const hold = row('F1', 'before group 3'), open = row('F1', 'open', undefined, 'pending');
  assert.equal(carryHolds(text(hold), text(), false), text(hold));
  assert.equal(carryHolds(text(hold), text(hold), false), text(hold));
  assert.equal(carryHolds(text(open), text(), false), text(), 'only a hold is carried');
  assert.equal(carryHolds(text(hold), text(open), false), text(hold), 'the same finding, still open there');
  const other = row('F1', 'fixed', 'asked: R2; the name is cut off', 'tried again: it fits');
  assert.equal(carryHolds(text(hold), text(other), false), text(other, hold.replace('F1', 'F2')), 'the number is another finding there');
  // the older review said "fixed" before the owner's word; a newer one says it after it
  const fixed = row('F1', 'fixed', undefined, 'tried again: the draft stays');
  assert.equal(carryHolds(text(hold), text(fixed), false), text(hold));
  assert.equal(carryHolds(text(hold), text(fixed), true), text(fixed));
  // a new look in other words, under the same number and screen
  assert.equal(carryHolds(text(hold), text(row('F1', 'open', 'asked: R1; typed words are gone', 'pending')), true), text(row('F1', 'before group 3', 'asked: R1; typed words are gone')));
  assert.equal(carryHolds(text(hold), text().replace(/\n/g, '\r\n'), true), text(hold).replace(/\n/g, '\r\n'));
});

test('a hold never lands on a finding that the owner did not see, and never goes for one that only has its number', () => {
  const text = (...rows: string[]): string => `findings: listed\n\n## Findings\n\n${rows.join('\n')}\n`;
  const hold = row('D3', 'before group 3'), moved = (id: string): string => hold.replace('D3', id);
  const other = (severity: string, steps: string, state: string): string => `D3 | ${severity} | /rooms | ${steps} | shot 7 | asked: R2; a stranger sees the names | hide them | ${state} | ${state === 'fixed' ? 'tried again: hidden' : 'pending'}`;
  // made anew and numbered anew: D3 is another finding about the same screen
  for (const x of [other('critical', 'open as a stranger', 'open'), other('critical', 'edit', 'open'), other('medium', 'open as a stranger', 'open'), other('medium', 'open as a stranger', 'fixed')]) {
    assert.equal(carryHolds(text(hold), text(x), true), text(x, moved('D1')), x);
  }
  // the older review took the held row along as D5: it is found there, and the unrelated D3 stays as it is
  const back = text(other('medium', 'edit', 'open'), moved('D5'));
  assert.equal(carryHolds(text(hold), back, true), back);
  // fixed since: the older review still says it waits
  const fixed = row('D3', 'fixed', undefined, 'tried again: the draft stays');
  assert.equal(carryHolds(text(fixed), text(hold), false), text(fixed));
  assert.equal(carryHolds(text(row('D3', 'open', undefined, 'pending')), text(hold), false), text(hold), 'open is no mend');
});

test('two holds: a gap plan of the first mend, with wave 1, does not call the second one early', () => {
  const p = planned();
  p.found(row('F1', 'fixed', undefined, 'tried again: the draft stays'), row('F2', 'before group 3', 'asked: R1; no way back'));
  p.done(1, 2);
  write(p.file('05-PLAN'), '---\nphase: 5\nplan: "05"\nwave: 1\ngap_closure: true\n---\n# mend of F1\n');
  assert.equal(p.look().problem, '');
  assert.deepEqual(p.look().held, { group: 3, ids: ['F2'], wave: 1 });
  p.done(5);
  assert.equal(p.look().held?.wave, 3);
  p.done(3);
  assert.match(p.look().problem, /F2 .*before group 3.*its turn is now/);
  // a plan that no group names and that is no gap plan may be anything: it still belongs to the last group
  const q = planned();
  q.found(row('F2', 'before group 3'));
  write(q.file('05-PLAN'), '---\nphase: 5\nplan: "05"\nwave: 1\n---\n# what is it\n');
  assert.match(q.look().problem, /its turn is now/);
});
