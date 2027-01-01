// gsdt-plan for a phase planned in groups, and `gsdt-plan --last-look`: the second half of
// p21-planner.test.ts, in a file of its own so that the two run side by side.
// Run: node --test tests/ts/p21-groups.test.ts
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { PKG, sh, tmp, write } from './helpers.ts';
import { leftList, changedFor, findingsMost, firstMinutes, planNamed, plansTogether, groupsAhead, phaseItemsOn, arrange, mergePlan, renderPlans, reviewFindings, reviewRead } from '../../src/planner.ts';
import type { Item, PlanData } from '../../src/planner.ts';
import { plansHash } from '../../src/common.ts';
import { lastLookText } from '../../src/last-look.ts';
import type { Left } from '../../src/last-look.ts';
import { bigGroups, groupsPrompt, openId, madeWhere, readGroups, renderGroups, goneHits, goneNames } from '../../src/plan-groups.ts';
import { PLAN_OPEN } from '../../src/common.ts';
import { leftText } from '../../src/foreman-open.ts';
import { groupReview, readRounds, roundMark, roundsRead } from '../../src/group-review.ts';
import { unanswered } from '../../src/findings.ts';
import { exampleCoverage } from '../../src/domain.ts';
import { guardArgv } from '../../src/guard.ts';
import { cli as gsdCli, planOpen, reviewsProblem, wordCount } from '../../src/common.ts';
import { ROADMAP, FILES, task, plan, good, items, problems, one, META, UI_IDS, proof, screen, stored, uiTask, uiGood, uiProblems, rev, world, clean, head, noFinding, KINDS, found, change, agreedScreens, agreedPlan, smallFix, AFTER_NO, LATER, reviewedTwo, mend, AT, lastSays, grp, EXAMPLES, wide, FIRST, cut, FOUR, split4, partOf, many, reviewedGroups, sections, reviewIt, none, allGood, commit, report, ONE, TWO, rest, FITS, clash, mended, seamWorld, text, two, seam, still, looked, broke, reviewedScreens, refuses } from './p21-helpers.ts';
import type { Any, World } from './p21-helpers.ts';

const plansOf = (w: World): string[] => readdirSync(w.pd).filter((f) => f.endsWith('-PLAN.md')).sort();
const groupsText = (w: World): string => readFileSync(path.join(w.pd, '02-GROUPS.md'), 'utf8');
const gitDir = (w: World, f: string): string => path.resolve(w.wt, sh(w.wt, 'git', ['rev-parse', '--git-common-dir']).trim(), 'gsdt-plan', f);

test('gsdt-plan --groups: 100 promises in four groups, planned to the end; only then they are plans', () => {
  const w = wide(), h = head(w);
  const r = w.run(['2', '--groups'], [split4(), partOf(1), partOf(2), partOf(3), partOf(4)]);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(clean(w), '');
  assert.deepEqual(plansOf(w), [1, 2, 3, 4].map((k) => `02-0${k}-PLAN.md`));
  assert.match(w.flow(), /^step=review$/m);
  // the split is saved by itself, the plans of all groups in one commit
  assert.deepEqual(sh(w.wt, 'git', ['log', '--format=%s', `${h.trim()}..HEAD`]).trim().split('\n'), ['docs(02): create phase plan', 'docs(02): split the phase into groups']);
  assert.deepEqual(readGroups(groupsText(w)).groups, FOUR.map((g, i) => ({ ...g, plans: [`02-0${i + 1}-PLAN.md`] })));
  // the split sees all ids and no plan is asked for; each group sees its own ids and what stands before it
  const [first, ...each] = r.calls.map((c) => c.stdin as string);
  assert.ok(first!.includes('EX-93') && first!.includes('NOT#1'));
  assert.equal(each.length, 4);
  each.forEach((p, i) => {
    const asked = new Set([...p.matchAll(/^([A-Z][A-Z0-9#-]*\d)(?::| \(|$)/gm)].map((m) => m[1]!));
    assert.deepEqual([...asked].sort(), cut(i + 1).sort(), `group ${i + 1} is asked for its own ids and no other`);
    assert.match(p, new RegExp(`from ${i + 1} on`));
    if (i > 0) assert.match(p, new RegExp(`NOT in the code yet[\\s\\S]*create app/g${i}\\.py[\\s\\S]*makes: g${i}\\(cents\\)`));
    assert.equal(r.calls[i + 1].argv.includes('--resume'), false, 'a session of its own');
  });
  for (const k of KINDS) assert.equal(r.readers[k].length, 4);
  assert.match(r.readers.promises[2].stdin, /group 3 only/);
  // the files: waves run on, threats have numbers of their own, only the first task of the phase is the thin slice
  const files = plansOf(w).map((f) => readFileSync(path.join(w.pd, f), 'utf8'));
  assert.deepEqual(files.map((t) => /^wave: (\d+)$/m.exec(t)?.[1]), ['1', '2', '3', '4']);
  assert.deepEqual(files.map((t) => /T-02-\d+/.exec(t)?.[0]), ['T-02-01', 'T-02-201', 'T-02-301', 'T-02-401']);
  const ex = exampleCoverage(w.wt, w.pd, '02');
  assert.deepEqual([ex.examples.length, ex.noPlan, ex.planMismatches], [93, [], []]);
  assert.deepEqual(r.record.groups.map((g: Any) => g.plans), plansOf(w).map((f) => [f]));
  assert.deepEqual(r.record.runs.map((x: Any) => x.group ?? 0), [0, ...[1, 2, 3, 4].flatMap((k) => [k, k, k, k])]);
  assert.equal(existsSync(gitDir(w, '02-groups.json')), false, 'nothing half done is left');
});

test('gsdt-plan --groups: the check of all groups together sees the files as they are then: the split this run saved, and one that went away', () => {
  const risk = (k: number, where: string): Any => partOf(k, { risks: [{ ...partOf(k).out.risks[0], where }] });
  const w = wide(), r = w.run(['2', '--groups'], [split4(), risk(1, '.planning/phases/02-discounts/02-GROUPS.md:3'), partOf(2), partOf(3), partOf(4)]);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.calls.length, 5, 'nothing went back');
  // a file that is not there is still a fault: here it goes away after the last group was checked
  const x = wide(), nothing = { session: 'rules-1', cost: 0.1, out: { findings: [] } };
  write(path.join(x.wt, 'notes.txt'), 'one\n');
  const q = x.run(['2', '--groups'], [split4(), risk(1, 'notes.txt:1'), { readers: { rules: [nothing, nothing, nothing, { ...nothing, remove: 'notes.txt' }] } }, partOf(2), partOf(3), partOf(4)]);
  assert.equal(q.rc, 1, q.err + q.out);
  assert.match(q.err, /the groups do not fit together:\n  - risk R101: where names notes\.txt:1: there is no file notes\.txt/);
  assert.deepEqual(plansOf(x), []);
});

test('gsdt-plan --groups: an id in two groups or in none goes back; still wrong: nothing is changed', () => {
  const two = [grp(1, cut(1)), grp(2, [...cut(2), 'EX-3']), FOUR[2], FOUR[3]], none = [FOUR[0], FOUR[1], FOUR[2], grp(4, cut(4).slice(1))];
  const w = wide(), h = head(w);
  const r = w.run(['2', '--groups'], [split4(two), split4(none), split4(), partOf(1), partOf(2), partOf(3), partOf(4)]);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(r.calls[1].stdin, /EX-3 is in 2 places \(group 1, 2\)/);
  assert.match(r.calls[2].stdin, new RegExp(`${cut(4)[0]} is in no group`));
  assert.equal(r.calls[1].argv[r.calls[1].argv.indexOf('--resume') + 1], 'groups-1');
  const x = wide(), q = x.run(['2', '--groups'], [split4(two), split4(two), split4(two)]);
  assert.equal(q.rc, 1);
  assert.match(q.err, /no plan for phase 2: the groups still fail the checks/);
  assert.equal(clean(x), '');
  assert.equal(existsSync(path.join(x.pd, '02-GROUPS.md')), false);
  assert.notEqual(h, '');
});

test('gsdt-plan in groups: killed after group 2: the finished ones stay, nothing looks planned, and it goes on with group 3', { skip: process.platform === 'win32' }, async () => {
  const w = wide();
  const { child, code } = w.start(['2', '--groups'], [split4(), partOf(1), partOf(2), { sleep: 60_000 }]);
  for (let i = 0; i < 600 && !existsSync(path.join(w.stub, 'call-planner-4.json')); i++) await new Promise((ok) => setTimeout(ok, 50));
  child.kill('SIGTERM');
  assert.equal(await code, 130);
  assert.match(JSON.parse(readFileSync(w.rec, 'utf8')).reason, /02-GROUPS\.md stays; kept: group 1, 2 of 4/);
  assert.deepEqual(plansOf(w), []);
  assert.equal(clean(w), '');
  assert.match(w.flow(), /^step=plan$/m, 'the flow does not take it as planned');
  const r = w.run(['2'], [partOf(3), partOf(4)]);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.calls.length, 2, 'the file means groups, and no group is paid twice');
  assert.match(r.calls[0].stdin, /You plan group 3 only/);
  assert.equal(plansOf(w).length, 4);
  assert.match(w.flow(), /^step=review$/m);
});

test('gsdt-plan in groups: one group fails: said in words that do not send the phase to gsd-core; a changed group is planned again', () => {
  const w = wide(), bad = partOf(2, {}, { done: [] });
  const r = w.run(['2', '--groups'], [split4(), partOf(1), bad, bad, bad]);
  assert.equal(r.rc, 1);
  assert.doesNotMatch(r.err, /no plan for phase/);
  assert.match(r.err, /phase 2 is not planned to the end \(02-GROUPS\.md stays; kept: group 1 of 4\)[\s\S]*gsdt-plan 2 goes on from there/);
  assert.deepEqual(plansOf(w), []);
  // a person changes group 1: what was planned for it no longer counts
  write(path.join(w.pd, '02-GROUPS.md'), groupsText(w).replace('A clerk can do part 1.', 'A clerk can do more in part 1.'));
  sh(w.wt, 'git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qam', 'groups']);
  const again = w.run(['2'], [partOf(1), partOf(2), partOf(3), partOf(4)]);
  assert.equal(again.rc, 0, again.err + again.out);
  assert.equal(again.calls.length, 4);
});

test('gsdt-plan in groups: a hand-changed GROUPS.md is checked before any Claude; the flags', () => {
  const w = wide(), file = path.join(w.pd, '02-GROUPS.md');
  const save = (t: string): void => { write(file, t); sh(w.wt, 'git', ['add', '-A']); sh(w.wt, 'git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'groups']); };
  save(renderGroups('02', 'Discounts', FOUR).replace('EX-20, ', ''));
  const r = w.run(['2'], []);
  assert.equal(r.rc, 1);
  assert.match(r.err, /02-GROUPS\.md does not fit the phase[\s\S]*EX-20 is in no group/);
  assert.equal(r.calls.length, 0);
  assert.match(w.run(['2', '--no-groups'], []).err, /02-GROUPS\.md is there[\s\S]*delete it/);
  assert.equal(w.run(['2', '--groups', '--replan'], []).rc, 64);
  write(file, renderGroups('02', 'Discounts', FOUR));
  assert.match(w.run(['2'], []).err, /02-GROUPS\.md/, 'not committed');
});

test('gsdt-plan in groups: a later group cannot take an id, a file or a number of an earlier one', () => {
  const w = wide(), r = w.run(['2', '--groups'], [split4(), partOf(1),
    partOf(2, {}, { files: [{ path: 'app/g1.py', change: 'create', what: 'again' }, { path: 'tests/test_g2.py', change: 'create', what: 'x' }], proves: [{ ids: [...cut(2), 'EX-3', 'EX-93'], by: 'test_g2', start: 'a price of 5000 cents', expect: '4500' }] }),
    { out: { ...good({ plans: [{ ...partOf(2).out.plans[0], id: '1' }], risks: [], threats: [] }), tasks: [], drop_plans: ['2'], drop_tasks: [] } },
    { out: { ...partOf(2).out, tasks: [], drop_plans: ['1'], drop_tasks: [] } }, partOf(3), partOf(4)]);
  assert.equal(r.rc, 0, r.err + r.out);
  const p = r.calls[2 + 1].stdin as string;
  assert.match(p, /EX-3, which belongs to group 1/);
  assert.match(p, /EX-93, which belongs to group 4/);
  assert.match(p, /app\/g1\.py is created (twice|by task)|app\/g1\.py.*already/);
  assert.match(r.calls[4].stdin, /plan 01: another group has this number/);
});

test('checkPlan: two groups that create one new file without knowing of each other', () => {
  // in one wave the order is set by code and the later one is told to modify; here nothing orders them
  const p2 = plan({ id: '2', tasks: [task({ id: '2.1', files: [{ path: 'app/report.py', change: 'modify', what: 'x' }] })] });
  one(good({ plans: [plan(), p2, plan({ id: '3', depends_on: ['2'], tasks: [task({ id: '3.1', files: [{ path: 'tests/test_discount.py', change: 'create', what: 'x' }] })] })] }), /tests\/test_discount\.py is created by task 01\.1 and by task 03\.1/, { group: { nr: 0, groups: [], parts: [] } });
});

test('checkPlan: a group answers the hard cases of its own pages itself, also when another group has the page too', () => {
  const two = uiGood({ plans: [plan({ tasks: [uiTask()] }), plan({ id: '2', depends_on: ['1'], tasks: [task({ id: '2.1', files: [{ path: 'app/report.py', change: 'modify', what: 'x' }] })] })] });
  const [p1, p2] = arrange(two).data.plans, part = (p: Any): Any => ({ ...arrange(two).data, plans: [p], risks: [], threats: [] });
  const group = (pages: string[]): Any => ({ group: { nr: 2, groups: [grp(1, [], { pages: ['/prices'] }), grp(2, [], { pages })], parts: [part(p1), part(p2)] } });
  assert.doesNotMatch(uiProblems(two, group([])), /page \/prices/);
  assert.match(uiProblems(two, group(['/prices'])), /page \/prices of the layout is in no screen entry of hard in this group/);
});

test('gsdt-plan: 149 ids are one run with the same ask as ever, 150 are groups; a flag goes the other way', () => {
  const one = wide(many(149)), a = one.run(['2'], [{ out: good() }], AT());
  assert.match(a.out, /149 ids to prove/);
  assert.doesNotMatch(a.out, /groups/, 'nothing new is said');
  assert.match(a.calls[0].stdin, /^Plan phase 2/m);
  assert.equal(one.run(['2', '--no-groups'], [{ out: good() }], AT()).calls[0].stdin, a.calls[0].stdin, 'byte for byte');
  assert.doesNotMatch(a.calls[0].stdin, /in groups|other groups/);
  assert.match(one.run(['2', '--groups'], [{ out: { groups: [] } }], AT()).calls[0].stdin, /too big to be planned in one go/);
  const two = wide(many(150)), b = two.run(['2'], [{ out: { groups: [] } }], AT());
  assert.match(b.out, /splits the phase into groups/);
  assert.match(b.calls[0].stdin, /too big to be planned in one go/);
  // more time for one run does not move the start: who asks beforehand (the foreman) knows no --timeout
  assert.match(two.run(['2', '--timeout', '60'], [{ out: { groups: [] } }], AT()).out, /splits the phase into groups/);
  assert.doesNotMatch(two.run(['2', '--no-groups', '--timeout', '60'], [{ out: good() }], AT()).out, /splits the phase/);
});

test('gsdt-plan: a first plan that runs out of time names --groups; a group that does names its own way on', () => {
  const w = world(), r = w.run(['2', '--timeout', '0.05'], [{ sleep: 60_000 }]);
  assert.equal(r.rc, 1);
  assert.match(r.err, /no plan for phase 2[^\n]*gsdt-plan 2 --groups plans it in parts, or --timeout <min>/);
  const x = wide(), q = x.run(['2', '--groups', '--timeout', '0.1'], [split4(), { sleep: 60_000 }]);
  assert.equal(q.rc, 1);
  assert.doesNotMatch(q.err, /--groups/);
  assert.match(q.err, /split group 1 in 02-GROUPS\.md, or --timeout <min>/);
});

test('groupsAhead: from what is on disk, will gsdt-plan plan this phase in groups? The same answer as gsdt-plan gives', () => {
  const ask = (w: World): Any => groupsAhead(w.wt, w.pd, '02', '2');
  const small = wide(many(149)), big = wide(many(150));
  assert.deepEqual(ask(small), { groups: false, ids: 149, from: 150 });
  assert.deepEqual(ask(big), { groups: true, ids: 150, from: 150 });
  // files as Windows saves them give the same ids
  const spec = path.join(big.pd, '02-SPEC.md'), was = readFileSync(spec, 'utf8'), ids = (): string[] => phaseItemsOn(big.wt, big.pd, '02', '2').map((i) => `${i.id} ${i.text}`), lines = ids();
  writeFileSync(spec, was.replace(/\n/g, '\r\n'));
  assert.deepEqual(ids(), lines);
  writeFileSync(spec, was);
  // a phase that has its plans is what they are
  const made = (w: World, f: string, t: string): World => (write(path.join(w.pd, f), t), w);
  assert.equal(ask(made(big, '02-01-PLAN.md', '# a plan of gsd-core\n')).groups, false, 'planned in one run');
  // a groups file means groups, whatever the number; one that names no plan beside plans is not what they came from
  const file = (plans: string[]): string => renderGroups('02', 'Discounts', [grp(1, ['DISC-01'], { plans }), grp(2, ['EX-1'])], '');
  assert.equal(ask(made(small, '02-GROUPS.md', file([]))).groups, true, 'split, not planned yet');
  assert.equal(ask(made(small, '02-01-PLAN.md', '# a plan\n')).groups, false);
  assert.equal(ask(made(small, '02-GROUPS.md', file(['02-01-PLAN.md']))).groups, true);
  // nothing to read: no guess, and no crash
  assert.deepEqual(groupsAhead(small.wt, path.join(small.pd, 'none'), '02', '2').groups, false);
});

test('a review of a phase in groups counts only when every group and the seams are in it', () => {
  const w = reviewedGroups({ 'group 1': '- **HIGH**: zero is not tested', 'group 2': none, 'group 4': none });
  const flow = w.flow();
  assert.match(flow, /^step=review$/m);
  assert.match(flow, /group 3.*seams|seams.*group 3/);
  reviewIt(w, { 'group 1': '- **HIGH**: zero is not tested', 'group 2': none, 'group 3': none, 'group 4': none, seams: none });
  assert.match(w.flow(), /^step=replan$/m);
});

const states = (w: World): string => groupReview(w.pd, '02')!.rounds.map((r) => `${r.part} ${r.state}`).join(', ');
const onlyPlan = (w: World, k: number): string => path.join(w.pd, `02-0${k}-PLAN.md`);

test('a review by group: a summary that belongs to no plan of the phase does not end it; one of a plan does', () => {
  const w = reviewedGroups({ 'group 1': none });
  write(path.join(w.pd, '02-99-SUMMARY.md'), '# old\n');
  write(path.join(w.pd, '01-01-SUMMARY.md'), '# of another phase\n');
  commit(w, '2030-01-01T00:00:01Z');
  assert.match(w.flow(), /^step=review$/m);
  assert.match(reviewsProblem(path.join(w.pd, '02-REVIEWS.md'), 'codex') ?? '', /^group 2, group 3, group 4, seams: not reviewed yet$/);
  assert.equal(w.run(['2', '--replan'], []).rc, 1);
  write(path.join(w.pd, '02-01-summary.md'), '# built\n');
  assert.equal(reviewsProblem(path.join(w.pd, '02-REVIEWS.md'), 'codex'), null, 'nobody is sent back once a plan ran');
  assert.equal(groupReview(w.pd, '02')?.begun, true);
  assert.match(states(w), /group 1 good, group 2 missing/);
  const listed = spawnSync('node', [path.join(PKG, 'src/launch.mjs'), 'list', '2'], { cwd: w.wt, encoding: 'utf8', env: { ...process.env, HOME: path.dirname(w.wt), USERPROFILE: path.dirname(w.wt) } }).stdout;
  assert.match(listed, /plan review — missing[^\n]*group 2, group 3, group 4, seams: not reviewed yet$/m, 'the proof of the phase still says it, and names no step');
});

test('a review by group: a round with the words of a failure is none, however long it is; without groups the answer is as before', () => {
  const fail = `codex review failed or returned empty output. stderr:\n${Array.from({ length: 9 }, (_x, i) => `retry ${i + 1} after an error`).join('\n')}\nERROR: You've hit your usage limit.`;
  const w = reviewedGroups({ ...allGood, 'group 1': fail }), file = path.join(w.pd, '02-REVIEWS.md');
  assert.equal(reviewsProblem(file, 'codex'), 'Codex Review (group 1) — usage limit hit');
  assert.match(w.flow(), /^step=review$/m);
  // behind a line and a heading of its own it is still the same round
  reviewIt(w, { ...allGood, seams: `${none}\n\n---\n\n## Overall Review\n\nreviewer returned empty content` });
  assert.equal(reviewsProblem(file, 'codex'), 'Codex Review (seams) — reviewer failed');
  reviewIt(w, { ...allGood, 'group 2': '' });
  writeFileSync(file, readFileSync(file, 'utf8').replace(/(## Codex Review \(group 2\)\n)[\s\S]*?(?=## Codex)/, '$1\n'));
  assert.equal(reviewsProblem(file, 'codex'), 'Codex Review (group 2) is empty');
  // a failed copy beside a good one: not sure, so it does not count
  reviewIt(w, allGood);
  appendFileSync(file, `\n## Codex Review (group 3)\n\n${fail}\n`);
  assert.match(reviewsProblem(file, 'codex') ?? '', /group 3\) — usage limit hit/);
  const lone = path.join(tmp(), '02-REVIEWS.md');
  write(lone, `## Codex Review\n\n${fail}\n`);
  assert.equal(reviewsProblem(lone, 'codex'), null);
});

test('a review by group: the owner leaves an open fault as it is, and the round stays good; with any other change beside it the round is old', () => {
  const open = `\n${PLAN_OPEN}\n\n- F7: zero is not tested\n`, words = new Map([['F7', 'fine "so"']]);
  for (const more of ['', '\nby hand\n']) {
    const w = reviewedGroups({}), f = onlyPlan(w, 2), was = `${readFileSync(f, 'utf8').trimEnd()}\n${open}`;
    writeFileSync(f, was);
    commit(w, '2030-01-01T00:00:01Z');
    reviewIt(w, allGood);
    assert.match(states(w), /^group 1 good, group 2 good, group 3 good, group 4 good, seams good$/);
    writeFileSync(f, `${leftText(was, words)}${more}`);
    commit(w, '2030-01-01T00:00:03Z');
    assert.match(readFileSync(f, 'utf8'), /- F7: zero is not tested — owner: "fine 'so'"/);
    assert.match(states(w), more === '' ? /group 2 good, .*seams good/ : /group 2 old, .*seams old/);
  }
});

test('the flow of a phase in groups: the last look comes right before the build, once', () => {
  const w = reviewedGroups({ ...allGood, 'group 2': '- **HIGH**: zero is not tested' });
  assert.match(w.flow(), /^step=replan$/m, 'the review comes first');
  const r = w.run(['2', '--replan'], [{ out: rev({ answers: [{ finding: 'F1', real: true, how: 'zero is tested', task: '2.1' }], changes: [{ task: '2.1', edits: [], done: ['zero stays zero'] }] }) }], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(w.flow(), /^step=last-look$/m);
  assert.match(w.flow(), /^run=gsdt-plan 2 --last-look$/m);
  assert.match(w.flow(), /minutes/, 'what it costs in time');
  const put = (left: Left[]): void => write(path.join(w.pd, '02-LAST-LOOK.md'), lastLookText('02', 'done', plansHash(w.pd, '02'), left));
  const hole = (id: string, owner = ''): Left => ({ id, plan: '2', task: '', what: `${id}: a failed save closes the form`, test: '', hand: '', screen: { lost: 'the text they wrote', change: 'the form stays open', owner } });
  put([hole('L1'), hole('L2'), hole('L3', 'as it is: "rare"')]);
  const asks = w.flow();
  assert.match(asks, /^step=last-look$/m);
  assert.doesNotMatch(asks, /^run=/m, 'nothing is looked at again');
  assert.match(asks, /L1[^\n]*the text they wrote[^\n]*the form stays open[^\n]*L2/, 'both in one question, with the loss and the smallest change');
  assert.doesNotMatch(asks, /L3/, 'that one is answered');
  assert.match(asks, /--add "L1: [^\n]*--as-is "L1: /);
  put([]);
  assert.match(w.flow(), /^step=execute$/m);
});

test('a review by group: a round is old when its plans were changed after it by hand; a replan that folds it in is no such change', () => {
  const w = reviewedGroups({ ...allGood, 'group 2': '- **HIGH**: zero is not tested' });
  assert.equal(states(w), 'group 1 good, group 2 good, group 3 good, group 4 good, seams good');
  // the normal way: the review, the replan, the build
  const test0 = { out: rev({ answers: [{ finding: 'F1', real: true, how: 'zero is tested', task: '2.1' }], changes: [{ task: '2.1', edits: [], done: ['zero stays zero'] }] }) };
  const r = w.run(['2', '--replan'], [test0], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(readFileSync(onlyPlan(w, 2), 'utf8'), /zero stays zero/);
  assert.equal(states(w), 'group 1 good, group 2 good, group 3 good, group 4 good, seams good');
  assert.match(w.flow(), /^step=last-look$/m);
  // the same history with other commit names, as after a rebase
  sh(w.wt, 'git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'rebase', '-q', '--force-rebase', '--committer-date-is-author-date', '--root']);
  assert.match(states(w), /^(?!.*old)/);
  // somebody changes a plan: its round and the seams saw another one, also before it is committed
  const file = onlyPlan(w, 3), was = readFileSync(file, 'utf8');
  write(file, was.replace('g3(5000) is 4500', 'g3(5000) is 4400'));
  assert.equal(states(w), 'group 1 good, group 2 good, group 3 old, group 4 good, seams old');
  commit(w, '2030-01-03T00:00:00Z');
  assert.equal(states(w), 'group 1 good, group 2 good, group 3 old, group 4 good, seams old');
  const flow = w.flow();
  assert.match(flow, /^step=review$/m);
  assert.match(flow, /group 3, seams: the plans changed after the review, and not by gsdt-plan --replan/);
  // reviewed again: these two take the place of the old ones
  const again = readFileSync(path.join(w.pd, '02-REVIEWS.md'), 'utf8').replace(/## Codex Review \(group 3\)[\s\S]*?(?=## Codex Review)/, '').replace(/## Codex Review \(seams\)[\s\S]*$/, '');
  write(path.join(w.pd, '02-REVIEWS.md'), `${again}\n## Codex Review (group 3)\n\nReviewed again.\n\n${none}\n\n## Codex Review (seams)\n\nReviewed again.\n\n${none}\n`);
  commit(w, '2030-01-04T00:00:00Z');
  assert.equal(states(w), 'group 1 good, group 2 good, group 3 good, group 4 good, seams good');
  // what a group is asked for changed in the groups file
  write(path.join(w.pd, '02-GROUPS.md'), groupsText(w).replace('A clerk can do part 4.', 'A clerk can do more in part 4.'));
  assert.equal(states(w), 'group 1 good, group 2 good, group 3 good, group 4 old, seams old');
});

test('a review by group: a round that only quotes the words of a failure is a review; one that ends with them is none', () => {
  const pd = path.join(tmp(), '.planning/phases/02-x'), state = (text: string): string => { write(path.join(pd, '02-REVIEWS.md'), `## Codex Review (group 1)\n\n${text}\n\n## Codex Review (group 2)\n\n${none}\n\n## Codex Review (seams)\n\n${none}\n`); return groupReview(pd, '02')!.rounds[0]!.state; };
  for (const k of [1, 2]) write(path.join(pd, `02-0${k}-PLAN.md`), '# x\n');
  write(path.join(pd, '02-GROUPS.md'), renderGroups('02', 'x', [grp(1, ['A'], { plans: ['02-01-PLAN.md'] }), grp(2, ['B'], { plans: ['02-02-PLAN.md'] })]));
  const more = '\n- **LOW**: the names are long', limit = "You've hit your usage limit. Upgrade to Pro or try again at 5pm.";
  for (const text of [
    `- **HIGH**: nobody says what a clerk sees after "usage limit reached"`, '- **HIGH**: `usage limit reached` is never tested', "- **HIGH**: the words 'usage limit reached' are never tested",
    'The plan shows the words “usage limit reached” to the clerk.\n\nNo findings.', `### HIGH: the words\n\nThe page never says \`usage limit reached\`.\n\n### LOW: the names are long\n\nMake them short.`, `| Finding | Severity |\n|---|---|\n| the text "failed or returned empty" is lost | HIGH |`,
  ]) assert.equal(state(text), 'good', text);
  for (const text of [
    // the failure of finding 2 of the review of this code, and shorter ones
    `codex review failed or returned empty output. stderr:\nretry 1\nretry 2\nretry 3\nretry 4\nretry 5\nERROR: ${limit}`, limit, `ERROR: ${limit}\nexit code 1`,
    // cut off half way
    `- **HIGH**: zero is not tested\n\n${limit}`, `- **HIGH**: zero is not tested\n  ${limit}`, `- **HIGH**: the plan does not ${limit}`, `### Concerns\n\n- **HIGH**: zero is not tested\n\nstream error: usage limit reached\nexit status 1`,
    `- **HIGH**: nobody says "usage limit reached"\n\n${limit}`,
    `- **HIGH**: the plan does not ${limit}\n\n### Diagnosis\n\ncodex ran at effort=high`,
    // nobody can tell: it costs one more round
    `- **HIGH**: usage limit reached is never tested${more}`, 'The plan shows the words usage limit reached to the clerk.\n\nNo findings.', `- **MEDIUM**: the job says it failed or returned empty, both at once${more}`,
    '- **HIGH**: nobody handles usage limit reached', `${limit}\n\n- **HIGH**: zero is not tested`, `2026-12-27 ERROR request failed: usage limit reached\n\n### Concerns\n\nNone.`,
  ]) assert.equal(state(text), 'failed', text);
});

test('a review by group: the line that says which plans it read counts, also when the new words are the old ones', () => {
  const w = reviewedGroups(allGood), file = path.join(w.pd, '02-REVIEWS.md');
  const mark = (part: string): string => new RegExp(`Review \\(${part}\\)", first line "(Plans read: [0-9a-f]{12})"`).exec(w.flow())?.[1] ?? '';
  const put = (part: string, line: string): void => { const t = readFileSync(file, 'utf8'), h = `## Codex Review (${part})\n\n`; assert.ok(t.includes(h)); write(file, t.replace(new RegExp(`(## Codex Review \\(${part}\\)\\n\\n)(Plans read:[^\\n]*\\n\\n)?`), `$1${line}\n\n`)); };
  const plan3 = onlyPlan(w, 3), was = readFileSync(plan3, 'utf8');
  write(plan3, was.replace('g3(5000) is 4500', 'g3(5000) is 4400'));
  commit(w, '2030-01-02T00:00:00Z');
  assert.equal(states(w), 'group 1 good, group 2 good, group 3 old, group 4 good, seams old');
  // reviewed again, and it says the same: only the line is another one
  const old3 = mark('group 3'), old0 = mark('seams');
  assert.notEqual(old3, '');
  assert.notEqual(old3, old0);
  put('group 3', old3);
  put('seams', old0);
  assert.equal(states(w), 'group 1 good, group 2 good, group 3 good, group 4 good, seams good');
  commit(w, '2030-01-03T00:00:00Z');
  assert.equal(states(w), 'group 1 good, group 2 good, group 3 good, group 4 good, seams good');
  assert.equal(readRounds(readFileSync(file, 'utf8')).flatMap((r) => [...r.findings, ...r.dark]).length, 0, 'the line is no word of the reviewer');
  // the plans change once more, by hand: the line names the ones before, committed or not
  write(plan3, was.replace('g3(5000) is 4500', 'g3(5000) is 4300'));
  assert.match(states(w), /group 3 old.*seams old/);
  commit(w, '2030-01-04T00:00:00Z');
  assert.match(states(w), /group 3 old.*seams old/);
  // a wrong line, and one that is no such line, change nothing: git tells, and the words are the old ones
  for (const line of ['Plans read: 0123456789ab', 'Plans read: all of them', `Plans read: ${mark('group 4').slice(12)}`]) { put('group 3', line); assert.match(states(w), /group 3 old/, line); }
  commit(w, '2030-01-05T00:00:00Z');
  assert.match(states(w), /group 3 old/, 'nor when it is committed');
  // a new round that nobody committed, about plans that are nowhere: not sure
  write(file, readFileSync(file, 'utf8').replace(/(## Codex Review \(group 3\)\n\n)[^\n]*\n\n[^\n]*/, '$1Plans read: 0123456789ab\n\nSound. No findings.\n\nNo findings.'));
  assert.match(states(w), /group 3 old/);
  // only the line, and nothing under it
  write(file, readFileSync(file, 'utf8').replace(/(## Codex Review \(group 4\)\n)[\s\S]*?(?=## Codex)/, `$1\n${mark('group 4')}\n\n`));
  assert.match(reviewsProblem(file, 'codex') ?? '', /group 4\) is empty/);
});

test('a review by group: with its line a round stays good through the replan that folds it in, also one that adds a plan', () => {
  const w = wide();
  assert.equal(w.run(['2', '--groups'], [split4(), partOf(1), partOf(2), partOf(3), partOf(4)]).rc, 0);
  const flow = w.flow(), by = Object.fromEntries(Object.keys(allGood).map((k) => [k, `${new RegExp(`\\(${k}\\)", first line "([^"]+)"`).exec(flow)![1]}\n\n${k === 'group 4' ? '- **HIGH**: zero is not tested' : none}`]));
  reviewIt(w, by);
  assert.match(w.flow(), /^step=replan$/m);
  const five = { ...partOf(4).out.plans[0], id: '5', title: 'Zero', depends_on: ['4'], links: [], tasks: [{ ...partOf(4).out.plans[0].tasks[0], id: '5.1', name: 'Zero', files: [{ path: 'tests/test_zero.py', change: 'create', what: 'zero' }], read_first: ['app/g4.py'], proves: [{ ids: cut(4).slice(0, 1), by: 'test_zero', start: 'a price of 0 cents', expect: 'g4() returns 0' }], checks: [{ command: 'python -m pytest tests/test_zero.py', fails_when: 'non-zero exit' }] }] };
  const r = w.run(['2', '--replan'], [{ out: rev({ answers: [{ finding: 'F1', real: true, how: 'a plan of its own', task: '5.1' }], plans: [five] }) }], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(plansOf(w).length, 5);
  assert.doesNotMatch(states(w), /old|missing|failed/);
  assert.match(w.flow(), /^step=last-look$/m);
});

test('a review by group: a group whose plans nobody knows any more is not reviewed', () => {
  const w = reviewedGroups(allGood), file = path.join(w.pd, '02-GROUPS.md'), was = groupsText(w), why = (): string => reviewsProblem(path.join(w.pd, '02-REVIEWS.md'), 'codex') ?? '';
  write(file, was.replace('plans: 02-03-PLAN.md', 'plans: none yet'));
  assert.match(why(), /group 3 names no plans; 02-GROUPS\.md: 02-03-PLAN\.md is not in the plans: line of exactly one group/);
  write(file, was);
  write(path.join(w.pd, '02-05-PLAN.md'), readFileSync(onlyPlan(w, 4), 'utf8'));
  assert.match(why(), /02-05-PLAN\.md is not in the plans: line/);
  // a plan that closes a gap is made after the build began: no group has it, and the proof does not hold it against the review
  const gap = path.join(w.pd, '02-06-PLAN.md'), odd = (): string => groupReview(w.pd, '02')!.odd.join();
  write(gap, '---\nphase: 02\ngap_closure: true # Flag for tracking\n---\n');
  assert.match(odd(), /02-05[\s\S]*02-06/, 'before the build it is one plan too many');
  write(path.join(w.pd, '02-01-SUMMARY.md'), '# done\n');
  assert.match(odd(), /02-05/);
  assert.doesNotMatch(odd(), /02-06/);
});

test('a phase in groups goes back to gsdt-plan for its replan, also where the project plans with gsd-core', () => {
  const w = reviewedGroups({ ...allGood, 'group 1': '- **HIGH**: zero is not tested' }), flow = w.flow();
  assert.match(flow, /^step=replan$/m);
  assert.match(flow, /^run=gsdt-plan 2 --replan/m);
  assert.doesNotMatch(flow, /^run=\/gsd-plan-phase/m);
});

/**
 * What one round of gsd-core's review leaves in its folder: from its real lane with a fake codex where gsd-core is here,
 * else the same two files as it wrote them on 2026-12-27. A failed one
 * says ok all the same, with stubbed; one that never started ('') says not ok, and is not stubbed.
 */
function lane(w: World, dir: string, said: string | null): void {
  if (said === '') return write(path.join(dir, 'gsd-review-lane-result-codex.json'), JSON.stringify({ slug: 'codex', stubbed: false, ok: false, reason: 'cli_missing', detail: 'codex not found' }));
  const bin = path.join(path.dirname(w.wt), 'reviewer'), md = path.join(dir, 'gsd-review-codex.md');
  if (gsdCli() === null || process.platform === 'win32') {
    write(md, said ?? "codex review failed or returned empty output. stderr:\nERROR: You've hit your usage limit.\n\nDiagnosis: codex ran at effort=high and exited with status 1.\n");
    write(path.join(dir, 'gsd-review-lane-result-codex.json'), JSON.stringify({ slug: 'codex', ok: true, stubbed: said === null, reviewPath: md }));
    return;
  }
  write(path.join(bin, 'codex'), `#!/usr/bin/env node\nconst a = process.argv.slice(2), said = ${JSON.stringify(said)};\nif (a.includes('--version')) console.log('codex-cli 0.99.0');\nelse if (said === null) { process.stderr.write("ERROR: You've hit your usage limit."); process.exit(1); }\nelse require('fs').writeFileSync(a[a.indexOf('-o') + 1], said);\n`, 0o755);
  const home = path.dirname(w.wt);
  const r = spawnSync(gsdCli() as string, ['query', 'review-lane', 'invoke', '--slug', 'codex', '--run-dir', dir, '--repo-root', w.wt, '--explicit', '--json'], { cwd: w.wt, encoding: 'utf8', env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, HOME: home, CODEX_HOME: path.join(home, '.codex') } });
  write(path.join(dir, 'gsd-review-lane-result-codex.json'), r.stdout);
}
const row1 = (...x: string[]): string => `| # | Finding | Severity | Verdict |\n|---|---|---|---|\n${x.map((t, i) => `| ${i + 1} | ${t} | HIGH | real |\n`).join('')}`;

/** what the planner of a group is asked, and the step after the replan */
const askedOf = (w: World): string[] => w.run(['2', '--findings'], []).out.trim().split('\n').filter((l) => /^F\d/.test(l));

/** every word of the reviewer that a planner of this group is asked about */
const toldTo = (w: World, k: number, calls: Any[]): string => calls.filter((c) => c.stdin.includes(`You plan group ${k} only`)).map((c) => c.stdin).join('\n');
/** an answer of a group that has nothing to mend */
const notMine = (...ids: string[]): Any => ({ out: rev({ answers: ids.map((finding) => ({ finding, real: false, how: 'the plans of this group cover it already', task: '' })) }) });

test('a review by group: each part is read by itself, by the reader of any review; all but a clear "nothing found" goes on word for word', () => {
  const lost = 'A refund\n   can be charged twice.', of = (text: string): string[] => readRounds(text).map((r) => `${r.part}: ${r.findings.map((f) => f.id).join()} | ${r.dark.map((f) => `${f.id}${f.text.includes(lost) ? ' refund' : ''}`).join()}`);
  // nothing found, in the shapes of ordinary reviewers
  for (const text of [none, '### Summary\n\nSound.\n\n### Strengths\n\n- Good names.\n\n### Concerns\n\nNone.\n\n### Risk Assessment\n\nLOW. The work is small.', '## 02-01\n\n**Summary.** It covers all.\n\n### Concerns\n\nNo concerns found.\n\n**Risk:** LOW']) assert.deepEqual([of(`# Cross-AI Plan Review — Phase 2\n\n<!-- gsd:x:begin -->\n## Plan-Revision Conflicts\n\n<!-- gsd:x:end -->\n\n## Codex Review (group 1)\n\n${text}\n`), roundsRead(`## Codex Review (group 1)\n\n${text}\n`).state], [[':  | ', 'group 1:  | '], 'nothing'], text);
  // all else: the findings with a number, and the whole part when more stands there
  for (const [text, want] of [
    ['- **HIGH**: zero is lost', 'F1 | '], [`- **HIGH**: zero is lost\n\n${lost}`, 'F1 | F2 refund'], [lost, ' | F1 refund'], [`${none}\n\n## Overall Review\n\n${lost}`, ' | F1 refund'], [`${row1('zero is lost')}\n${lost}`, 'F1 | F2 refund'],
    [`- **HIGH**: zero is lost\n\n## Consensus Summary\n\n${lost}`, 'F1 | F2 refund'], [`### HIGH: ${'long '.repeat(700)}\n\n${lost}`, 'F1 | F2 refund'], [`${'The plan goes on. '.repeat(400)}${lost}`, ' | F1 refund'],
  ] as const) assert.deepEqual(of(`## Codex Review (group 1)\n\n${text}\n`), [`group 1: ${want}`], text);
  assert.deepEqual(of(`## Findings checked against the plans\n\n${row1('Plan 3 skips the refund check')}\n${sections({ 'group 1': none })}`), [': F1 | F2', 'group 1:  | '], 'a table before the first round');
  // one part says nothing about another one, and the numbers go on through the text
  assert.deepEqual(of(`${lost}\n\n${sections({ 'group 1': row1('zero is lost'), 'group 2': none, 'group 3': `- **HIGH**: ten is lost\n- **LOW**: one is lost`, seams: none })}\n## Checked findings\n\n${row1('Plan 1: zero is lost')}\n## Overall Review\n\n- **HIGH**: two is lost\n`), [':  | F5 refund', 'group 1: F1 | F6', 'group 2:  | ', 'group 3: F2,F3 | ', 'seams:  | ', ': F4 | F7']);
});

test('a review by group: a severity in a form that nobody knows is never "nothing found": the whole part reaches the planner', () => {
  const forms = ['- **Severity: HIGH** — the column is dropped before it is copied', '- **Severity:** high — the column is dropped before it is copied', '- **Concern — HIGH.** The column is dropped before it is copied', '- Severity: _Medium_, the column is dropped before it is copied', '- Two Blockers: the column is dropped before it is copied'];
  for (const f of forms) {
    const mixed = `## 02-01\n\nNo findings.\n\n## 02-02\n\n${f}`, parts = readRounds(`# Review\n\nNo findings.\n\n${f}\n\n${sections({ 'group 1': mixed, 'group 2': none, seams: mixed })}\n## Findings checked\n\nNo findings.\n\n${f}\n`);
    assert.deepEqual(parts.map((r) => `${r.part}: ${r.dark.map((d) => d.text.includes(f)).join()}`), [': true', 'group 1: true', 'group 2: ', 'seams: true', ': true'], f);
    assert.equal(roundsRead(sections({ 'group 1': mixed })).state, 'unread', f);
  }
  // a low risk, and the same words in a sentence, are none
  assert.equal(roundsRead(sections({ 'group 1': '### Strengths\n\n- A critical path has a high share of tests.\n\n### Concerns\n\nNone.\n\n### Risk Assessment\n\nLOW.' })).state, 'nothing');
  const w = reviewedGroups({ ...allGood, 'group 2': `## 02-01\n\nNo findings.\n\n## 02-02\n\n${forms[0]}` });
  const r = w.run(['2', '--replan'], [notMine('F1')], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.deepEqual(r.calls.map((c: Any) => /You plan group (\d) only/.exec(c.stdin)?.[1]), ['2']);
  assert.ok(toldTo(w, 2, r.calls).includes(forms[0]!));
  assert.ok(!existsSync(path.join(w.pd, '02-FINDINGS.md')), 'only a word of the owner gives a whole part its line');
});

test('a review by group: a failure after the table at the end is one of the last round', () => {
  const pd = path.join(tmp(), '.planning/phases/02-x'), file = path.join(pd, '02-REVIEWS.md'), limit = "ERROR: You've hit your usage limit.\n";
  for (const k of [1, 2, 3, 4]) write(path.join(pd, `02-0${k}-PLAN.md`), '# x\n');
  write(path.join(pd, '02-GROUPS.md'), renderGroups('02', 'x', [1, 2, 3, 4].map((k) => grp(k, [], { plans: [`02-0${k}-PLAN.md`] }))));
  const table = `${sections(allGood)}\n## Checked findings\n\n${row1('plan 2 has no refund')}\n`;
  write(file, `${table}\n## Overall Review\n\n- **HIGH**: plan 1 takes expired cards\n`);
  assert.equal(reviewsProblem(file, 'codex'), null);
  for (const tail of [`\n## Overall Review\n\n- **HIGH**: plan 1 takes expired cards\n\n${limit}`, limit, `\n## Overall Review\n\n${limit}`]) { write(file, table + tail); assert.equal(reviewsProblem(file, 'codex'), 'Codex Review (seams) — usage limit hit', tail); }
});

test('gsdt-plan --replan in groups: the seams go whole to every group; who has nothing to mend keeps its files, its round stays good, and the build comes next', () => {
  const seams = '- **HIGH**: plan 02-02 gives what plan 02-04 does not take\n\nThe name of the\n   last field differs too.', w = reviewedGroups({ ...allGood, seams });
  assert.match(w.flow(), /^step=replan$/m);
  assert.doesNotMatch(w.flow(), /--group/);
  const list = w.run(['2', '--findings'], []).out;
  assert.match(list, /^F1 \(HIGH\): plan 02-02 gives[^\n]*\nF2: [^\n]*seams[^\n]*\n+- \*\*HIGH\*\*: plan 02-02[\s\S]*The name of the\n {3}last field differs too\.$/m);
  assert.equal(w.run(['2', '--replan', '--group', 'F1=2'], []).rc, 64);
  const files = (): Record<string, string> => Object.fromEntries(plansOf(w).map((f) => [f, readFileSync(path.join(w.pd, f), 'utf8')])), before = files();
  const two = { out: rev({ answers: [{ finding: 'F1', real: true, how: 'it gives cents', task: '2.1' }, { finding: 'F2', real: true, how: 'one name now', task: '2.1' }], changes: [{ task: '2.1', edits: [], done: ['whole cents come out'] }] }) };
  // group 3 leaves one out: it counts only when each group has answered it
  const r = w.run(['2', '--replan'], [notMine('F1', 'F2'), two, notMine('F1'), notMine('F1', 'F2'), notMine('F1', 'F2')], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.deepEqual(r.calls.map((c: Any) => /You plan group (\d) only/.exec(c.stdin)?.[1] ?? 'fix'), ['1', '2', '3', 'fix', '4']);
  assert.match(r.calls[3].stdin, /finding F2 has no answer/);
  for (const k of [1, 2, 3, 4]) assert.ok(toldTo(w, k, r.calls).includes(seams), `group ${k} gets it word for word`);
  // the cheap form, over the plan that is kept: small changes, never the whole plan again
  for (const c of r.calls) assert.ok('changes' in JSON.parse(c.argv[c.argv.indexOf('--json-schema') + 1]).properties);
  for (const k of [1, 2, 3, 4]) assert.match(toldTo(w, k, r.calls), /The plan as it is now:\n\{"plans"/);
  const now = files();
  for (const k of [1, 3, 4]) assert.equal(now[`02-0${k}-PLAN.md`], before[`02-0${k}-PLAN.md`], `group ${k}, byte for byte`);
  assert.match(now['02-02-PLAN.md']!, /whole cents come out/);
  const said = readFileSync(path.join(w.pd, '02-FINDINGS.md'), 'utf8');
  assert.match(said, /plan F1: fixed — task 02\.1: group 1: the plans of this group cover it already; group 2: it gives cents; group 3: the plans of this group cover it already; group 4: /);
  assert.match(readFileSync(path.join(w.pd, '02-PLAN-LEDGER.md'), 'utf8'), /## 02-04-PLAN\.md\n\n### Round 1 — [0-9a-f]{7,}\n[\s\S]*the plans of this group cover it already/);
  assert.doesNotMatch(states(w), /old|missing|failed/);
  assert.match(w.flow(), /^step=last-look$/m);
});

test('gsdt-plan --replan in groups: every group says "not mine", or the review found nothing: no plan changes, and it does not come back', () => {
  const w = reviewedGroups({ ...allGood, seams: '- **LOW**: the names are long' }), files = (): string[] => plansOf(w).map((f) => readFileSync(path.join(w.pd, f), 'utf8')), before = files();
  const r = w.run(['2', '--replan'], [1, 2, 3, 4].map(() => notMine('F1')), LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.calls.length, 4);
  assert.deepEqual(files(), before);
  assert.match(w.flow(), /^step=last-look$/m);
  // a new review asks for a new replan, also before it is committed; one with nothing in it costs no Claude
  write(path.join(w.pd, '02-REVIEWS.md'), `# Cross-AI Plan Review — Phase 2\n\n${sections(allGood)}`);
  assert.match(w.flow(), /^step=(replan|review)$/m);
  commit(w, '2031-01-01T00:00:00Z');
  assert.match(w.flow(), /^step=replan$/m);
  const q = w.run(['2', '--replan'], [], { GIT_COMMITTER_DATE: '2031-01-02T00:00:00Z' });
  assert.deepEqual([q.rc, q.calls.length], [0, 0], q.err + q.out);
  assert.deepEqual(files(), before);
  assert.match(w.flow(), /^step=last-look$/m);
  // and the one after it, with a finding for one group: the others are still as they were
  reviewIt(w, { ...allGood, 'group 2': '- **HIGH**: zero is not tested' });
  spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--amend', '--no-edit'], { cwd: w.wt, env: { ...process.env, GIT_COMMITTER_DATE: '2032-01-01T00:00:00Z' } });
  assert.equal(w.run(['2', '--replan'], [{ out: rev({ answers: [{ finding: 'F1', real: true, how: 'zero is tested', task: '2.1' }], changes: [{ task: '2.1', edits: [], done: ['zero stays zero'] }] }) }], { GIT_COMMITTER_DATE: '2032-01-02T00:00:00Z' }).rc, 0);
  assert.deepEqual(files().map((x, i) => x === before[i]), [true, false, true, true]);
  assert.match(w.flow(), /^step=last-look$/m);
});

test('gsdt-plan --replan in groups: what stands outside the rounds goes to every group, and the owner\'s no holds for each', () => {
  const w = reviewedGroups(allGood), file = path.join(w.pd, '02-REVIEWS.md');
  appendFileSync(file, `\n## Checked findings\n\n${row1('Plan 1: Missing check for expired cards')}`);
  commit(w, '2030-01-01T00:00:01Z');
  const no = (f: string): Any => ({ finding: f, real: false, how: 'the owner says no', task: '' });
  const r = w.run(['2', '--replan', '--decline', 'F1: cards never expire here', '--decline', 'F2: no'], [1, 2, 3, 4].map(() => ({ out: rev({ answers: [no('F1'), no('F2')] }) })), LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  for (const k of [1, 2, 3, 4]) assert.match(toldTo(w, k, r.calls), /Missing check for expired cards[\s\S]*F1: no, leave it out\. "cards never expire here"/);
  assert.match(readFileSync(path.join(w.pd, '02-FINDINGS.md'), 'utf8'), /plan F1: declined — owner: "cards never expire here"\n- plan F2: declined — owner: "no"/);
  assert.equal(unanswered(w.wt, w.pd, '02'), '', 'the line of a whole part answers something the review has');
  assert.match(w.flow(), /^step=last-look$/m);
});

test('gsdt-plan --replan in groups: what the foreman settled and the owner\'s general words go to every group that gets the finding', () => {
  const w = reviewedGroups({ ...allGood, seams: '- **HIGH**: the names differ' });
  const r = w.run(['2', '--replan', '--foreman-wrong', 'F1: one name is meant', '--said', 'keep it short'], [1, 2, 3, 4].map(() => notMine('F1')), LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  for (const k of [1, 2, 3, 4]) assert.match(toldTo(w, k, r.calls), /"keep it short"[\s\S]*The foreman, a program[\s\S]*F1: leave it out[^\n]*one name is meant/);
  const said = readFileSync(path.join(w.pd, '02-FINDINGS.md'), 'utf8');
  assert.match(said, /^- plan F1: wrong — foreman, brave: one name is meant$/m);
  assert.doesNotMatch(said, /owner:/i);
});

test('a review by group: a failure in a consensus or in the words of a finding is one; only words in quotes inside a sentence are none', () => {
  const pd = path.join(tmp(), '.planning/phases/02-x');
  for (const k of [1, 2]) write(path.join(pd, `02-0${k}-PLAN.md`), '# x\n');
  write(path.join(pd, '02-GROUPS.md'), renderGroups('02', 'x', [grp(1, ['A'], { plans: ['02-01-PLAN.md'] }), grp(2, ['B'], { plans: ['02-02-PLAN.md'] })]));
  const state = (text: string): string => { write(path.join(pd, '02-REVIEWS.md'), `## Codex Review (group 1)\n\n${text}\n\n## Codex Review (group 2)\n\n${none}\n\n## Codex Review (seams)\n\n${none}\n`); return groupReview(pd, '02')!.rounds[0]!.state; };
  for (const text of [`${none}\n\n## Consensus\n\nERROR: You've hit your usage limit.`, `## 02-01\n\n- **HIGH**: codex review failed or returned empty output. stderr:\n\n## 02-02\n\n${none}`, '## Consensus\n\nSound.', `"You've hit your usage limit."`, `{"type": "error", "message": "usage limit reached"}`, `stream error: "usage limit reached" after 5 tries of codex`]) assert.equal(state(text), 'failed', text);
  assert.equal(state(`${none}\n\n## Consensus\n\nThe page says "usage limit reached" to the clerk.`), 'good');
});

test('a review by group: a line in the ledger is a replan only when it names the review and came in with the plans', () => {
  const w = reviewedGroups({ ...allGood, 'group 2': '- **HIGH**: zero is not tested' }), ledger = path.join(w.pd, '02-PLAN-LEDGER.md'), sha = sh(w.wt, 'git', ['log', '-1', '--format=%h', '--', path.join(w.pd, '02-REVIEWS.md')]).trim();
  const r = w.run(['2', '--replan'], [{ out: rev({ answers: [{ finding: 'F1', real: true, how: 'zero is tested', task: '2.1' }], changes: [{ task: '2.1', edits: [], done: ['zero stays zero'] }] }) }], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.doesNotMatch(states(w), /old/);
  const four = onlyPlan(w, 4), was = readFileSync(four, 'utf8'), book = readFileSync(ledger, 'utf8'), old = 'group 1 good, group 2 good, group 3 good, group 4 old, seams old';
  write(four, was.replace('g4(5000) is 4500', 'g4(5000) is 4400'));
  assert.notEqual(readFileSync(four, 'utf8'), was);
  for (const line of ['### Round 2 — 0123456', `### Round 2 — ${sha}`]) { write(ledger, `${book}\n${line}\n`); assert.equal(states(w), old, `${line}, not committed`); }
  // committed with the plans, but it names no review
  write(ledger, `${book}\n### Round 2 — 0123456\n`);
  commit(w, '2030-01-05T00:00:00Z');
  assert.equal(states(w), old);
  // the right line, a commit later
  write(ledger, `${book}\n### Round 2 — ${sha}\n`);
  commit(w, '2030-01-06T00:00:00Z');
  assert.equal(states(w), old);
});

test('gsdt-plan --replan in groups: a review that is not in git stops it before Claude is asked: nobody could tell later what was folded in', () => {
  const w = reviewedGroups({ ...allGood, 'group 2': '- **HIGH**: zero is not tested' }), file = path.join(w.pd, '02-REVIEWS.md');
  appendFileSync(file, '\n');
  const r = w.run(['2', '--replan'], []);
  assert.deepEqual([r.rc, r.calls.length], [1, 0], r.err);
  assert.match(r.err, /02-REVIEWS\.md changed and is not committed: commit it first/);
  sh(w.wt, 'git', ['rm', '-q', '--cached', file]);
  write(path.join(w.wt, '.gitignore'), '*-REVIEWS.md\n');
  commit(w, '2030-01-02T00:00:00Z');
  const q = w.run(['2', '--replan'], []);
  assert.deepEqual([q.rc, q.calls.length], [1, 0], q.err);
  assert.match(q.err, /git ignores \S*02-REVIEWS\.md[\s\S]*take the rule out of \.gitignore/);
});

/** three groups: the first one of 50 promises, over the 40 from which on a group is read twice; the others of 40 and 10 */
const BIG = [[...FIRST, ...EXAMPLES.slice(0, 41)], EXAMPLES.slice(41, 81), EXAMPLES.slice(81)];
function bigReviewed(by: Record<string, string>): World {
  const w = wide(), t = (k: number): Any => ({ proves: [{ ids: BIG[k - 1], by: `test_g${k}`, start: 'a price of 5000 cents', expect: `g${k}() returns 4500` }] });
  const r = w.run(['2', '--groups'], [split4([1, 2, 3].map((k) => grp(k, BIG[k - 1]!))), partOf(1, {}, t(1)), partOf(2, {}, t(2)), partOf(3, {}, t(3))]);
  assert.equal(r.rc, 0, r.err + r.out);
  reviewIt(w, by);
  return w;
}
const said2 = (w: World): string | null => reviewsProblem(path.join(w.pd, '02-REVIEWS.md'), 'codex');

test('a review by group: a group over 40 promises wants two first rounds; one of 40 wants one', () => {
  const w = bigReviewed({ 'group 3': none });
  assert.equal(said2(w), 'group 1, group 2, seams: not reviewed yet');
  const note = /^note=(.*)$/m.exec(w.flow())?.[1] ?? '';
  assert.match(note, /group 1 \(02-01-PLAN\.md\), read twice at the same time, each time by a fresh reviewer that does not see the other round, under "## Codex Review \(group 1, round 1 of 2\)" and "## Codex Review \(group 1, round 2 of 2\)", first line of both "Plans read: [0-9a-f]{12}"; group 2 \(02-02-PLAN\.md\) under "## Codex Review \(group 2\)", first line "/);
  assert.match(note, /seams \(where the groups meet\) under "## Codex Review \(seams\)"/);
  reviewIt(w, { [ONE]: '- **HIGH**: zero is not said', ...rest });
  assert.equal(said2(w), 'group 1: second round missing (round 2 of 2)');
  const flow = w.flow();
  assert.match(flow, /^step=review$/m);
  assert.match(flow, /not complete \(group 1: second round missing \(round 2 of 2\)\)/);
  // only what is missing is asked for
  assert.match(flow, /group 1 \(02-01-PLAN\.md\), by a fresh reviewer that does not see the other round \(that one stands in the file: take it out before and put it back after, as the step text of review says\), under "## Codex Review \(group 1, round 2 of 2\)", first line "/);
  assert.doesNotMatch(flow, /\(group 1, round 1 of 2\)|\(group 2\)|\(seams\)/);
  const no = w.run(['2', '--replan'], []);
  assert.equal(no.rc, 1);
  assert.match(no.err + no.out, /says step=review, not step=replan/);
  const listed = spawnSync('node', [path.join(PKG, 'src/launch.mjs'), 'list', '2'], { cwd: w.wt, encoding: 'utf8', env: { ...process.env, HOME: path.dirname(w.wt), USERPROFILE: path.dirname(w.wt) } }).stdout;
  assert.match(listed, /plan review — missing[^\n]*group 1: second round missing/);
  for (const d of [w.wt, path.join(path.dirname(w.wt), 'main')]) appendFileSync(path.join(d, '.gsd.conf'), 'flow = strict\n');
  const g = guardArgv(['--command', 'gsd-execute-phase', '--args', '2', '--repo', w.wt], { env: { ...process.env, GSD_SKIP_GUARD: '' }, cwd: w.wt, reads: true });
  assert.match(g.stderr, /second round missing/);
  sh(w.wt, 'git', ['checkout', '-q', '--', '.']);
  // a round that failed or was cut short is none of the two
  reviewIt(w, { [ONE]: none, [TWO]: "ERROR: You've hit your usage limit.", ...rest });
  assert.match(said2(w) ?? '', /^Codex Review \(group 1, round 2 of 2\) — usage limit hit$/);
  // one answer put in under both headings is one round
  const long = `- **HIGH**: zero is not said\n\n${'The plan says nothing of it. '.repeat(20)}`;
  reviewIt(w, { [ONE]: long, [TWO]: long, ...rest });
  assert.equal(said2(w), 'group 1: second round missing (round 2 of 2 has the same words as the other one)');
  reviewIt(w, { [ONE]: '- **HIGH**: zero is not said', ...rest, [TWO]: '- **HIGH**: ten is not said' });
  assert.equal(said2(w), null);
  assert.match(w.flow(), /^step=replan$/m);
  // the plans changed between the two: only the first one is old
  const mark = (): string => roundMark(w.pd, '02', 'group 1'), was = mark();
  appendFileSync(onlyPlan(w, 1), '\nA line by hand.\n');
  commit(w, '2030-01-01T00:00:02Z');
  reviewIt(w, { [ONE]: `${was}\n\n- **HIGH**: zero is not said`, ...rest, seams: `${roundMark(w.pd, '02', 'seams')}\n\nNo findings.`, [TWO]: `${mark()}\n\n- **HIGH**: ten is not said` });
  assert.match(said2(w) ?? '', /^group 1 \(round 1 of 2\): the plans changed after the review/);
  // once a plan ran nobody is sent back
  reviewIt(w, { [ONE]: none, ...rest });
  write(path.join(w.pd, '02-01-SUMMARY.md'), '# built\n');
  assert.equal(said2(w), null);
});

test('the second round is made alone: the first one is out of the file meanwhile, and a stop in between does not lose it', () => {
  const home = (w: World): string => path.dirname(w.wt), w = bigReviewed({});
  const folder = (): string => {
    const r = spawnSync('node', [path.join(PKG, 'src/launch.mjs'), 'flow-next', '2', '--fresh-review-run-dir'], { cwd: w.wt, encoding: 'utf8', env: { ...process.env, HOME: home(w), USERPROFILE: home(w), GSD_CLI: path.join(home(w), 'bin/gsd_run'), STUB_DIR: w.stub, GSDT_FLOW_FRESH: '0' } });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  const first = folder(), answer = '- **HIGH**: zero is not said';
  lane(w, first, answer);
  // gsd-core may put a line of its own above the answer
  const kept = readFileSync(path.join(first, 'gsd-review-codex.md'), 'utf8');
  assert.ok(kept.includes(answer), kept);
  reviewIt(w, { [ONE]: answer, ...rest });
  assert.match(w.flow(), /that one stands in the file: take it out before/);
  // its part is taken out and committed; here the session is stopped
  reviewIt(w, rest);
  assert.match(w.flow(), /under "## Codex Review \(group 1, round 1 of 2\)" and "## Codex Review \(group 1, round 2 of 2\)"/);
  // the step text sends the next session to the folders beside its new one: the answer waits there
  const beside = path.dirname(folder());
  assert.equal(beside, path.dirname(first));
  assert.equal(readFileSync(path.join(beside, path.basename(first), 'gsd-review-codex.md'), 'utf8'), kept);
  // the first one goes back word for word beside the second
  reviewIt(w, { [ONE]: answer, [TWO]: '- **HIGH**: ten is not said', ...rest });
  assert.equal(said2(w), null);
  // a folder of other plans is not among them
  appendFileSync(onlyPlan(w, 1), '\nA line by hand.\n');
  commit(w, '2030-01-01T00:00:02Z');
  assert.notEqual(path.dirname(folder()), beside);
});

test('a review by group: one round from before the two rounds is enough where an older version planned the phase', () => {
  const w = bigReviewed({ 'group 1': none, ...rest }), f = path.join(w.pd, '02-GROUPS.md');
  // planned by this version, the plain heading is a slip: it is the first round, and the second one is asked for
  assert.equal(said2(w), 'group 1: second round missing (round 2 of 2)');
  reviewIt(w, { 'group 1': none, ...rest, [TWO]: none });
  assert.equal(said2(w), null);
  // the head may be wrapped anew, and the number may be another one some day
  const text = readFileSync(f, 'utf8'), old = text.replace(/<!-- gsdt:[^>]*-->\n/, '');
  assert.notEqual(old, text);
  writeFileSync(f, text.replace(/A group over 40 ids is read twice/, 'A group over 45 ids\nis read twice').replace(/<!-- gsdt: *(.*?) *-->/, '<!--\n gsdt:  $1\n-->'));
  reviewIt(w, { 'group 1': none, ...rest });
  assert.equal(said2(w), 'group 1: second round missing (round 2 of 2)');
  const mark = roundMark(w.pd, '02', 'group 1');
  writeFileSync(f, old);
  assert.equal(roundMark(w.pd, '02', 'group 1'), mark, 'the sentence makes no round old');
  reviewIt(w, { 'group 1': none, ...rest });
  assert.equal(said2(w), null, 'reviewed before: stays reviewed');
  assert.match(w.flow(), /^step=replan$/m);
  // half reviewed: the good round of group 1 is not asked for again
  reviewIt(w, { 'group 1': none, 'group 3': none, seams: none });
  assert.match(w.flow(), /under "## Codex Review \(group 2\)"/);
  assert.doesNotMatch(w.flow(), /round \d of 2|\(group 1\)|read twice/);
  // a failed one beside it has to go, and nothing is made again
  reviewIt(w, { 'group 1': none, ...rest, [TWO]: "ERROR: You've hit your usage limit." });
  assert.match(w.flow(), /round 2 of 2\) — usage limit hit.*No round has to be made: take the named part out\./);
  assert.doesNotMatch(w.flow(), /under "## Codex/);
  // not reviewed yet: it gets the two rounds too, and half of them is not enough
  reviewIt(w, { ...rest });
  assert.match(w.flow(), /round 1 of 2.*round 2 of 2/);
  reviewIt(w, { [ONE]: none, ...rest });
  assert.equal(said2(w), 'group 1: second round missing (round 2 of 2)');
});

test('gsdt-plan --replan in groups: both first rounds go into one replan, and after it no pair is asked for', () => {
  const w = bigReviewed({ [ONE]: '- **HIGH**: zero is not said', 'group 2': '- **HIGH**: the name is long', 'group 3': none, seams: none, [TWO]: '- **HIGH**: nobody says what zero gives' });
  assert.match(w.run(['2', '--findings'], []).out, /^F1 \(HIGH\): zero is not said\nF2 \(HIGH\): the name is long\nF3 \(HIGH\): nobody says what zero gives$/m);
  const a = (finding: string, how: string, real = true): Any => ({ finding, real, how, task: real ? '1.1' : '' }), both = (...answers: Any[]): Any => ({ out: rev({ answers, changes: [{ task: '1.1', edits: [], done: ['zero gives zero'] }] }) });
  const r = w.run(['2', '--replan'], [both(a('F1', 'it says zero'), a('F3', 'the same as F9')), both(a('F1', 'it says zero'), a('F3', 'the same as F1')), notMine('F2')], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.calls.filter((c: Any) => c.stdin.includes('You plan group 1 only')).length, 1, 'one replan');
  assert.match(toldTo(w, 1, r.calls), /zero is not said[\s\S]*nobody says what zero gives/);
  assert.match(toldTo(w, 1, r.calls), /read this group twice[\s\S]*the same as F/);
  assert.doesNotMatch(toldTo(w, 2, r.calls), /read this group twice/);
  assert.match(r.calls[1].stdin, /finding F3 points to F9, which is no finding/);
  const said = readFileSync(path.join(w.pd, '02-FINDINGS.md'), 'utf8');
  assert.match(said, /plan F1: fixed[^\n]*it says zero/);
  assert.match(said, /plan F3: fixed[^\n]*the same as F1/);
  assert.doesNotMatch(states(w), /old|missing|failed/);
  assert.match(w.flow(), /^step=last-look$/m);
  // somebody changes a plan by hand after the replan: one round, as before
  appendFileSync(onlyPlan(w, 1), '\nA line by hand.\n');
  commit(w, '2030-01-03T00:00:00Z');
  const flow = w.flow();
  assert.match(flow, /^step=review$/m);
  assert.match(flow, /group 1 \(02-01-PLAN\.md\) under "## Codex Review \(group 1\)", first line/);
  assert.doesNotMatch(flow, /Review \(group 1, round/);
  // the heading asked for is another one than those that are there: both are named
  assert.match(flow, /group 1 \(round 1 of 2 and round 2 of 2\), seams: the plans changed after the review/);
  reviewIt(w, { ...rest, 'group 1': `${roundMark(w.pd, '02', 'group 1')}\n\nNo findings.`, seams: `${roundMark(w.pd, '02', 'seams')}\n\nNo findings.` });
  assert.equal(said2(w), null);
});

test('a review by group: a phase that is planned again from the start wants two rounds again, also beside the ledger of the old plans', () => {
  const w = bigReviewed({ [ONE]: '- **HIGH**: zero is not said', ...rest, [TWO]: none }), t = (k: number): Any => ({ proves: [{ ids: BIG[k - 1], by: `test_g${k}`, start: 'a price of 5000 cents', expect: `g${k}() returns 4500` }] });
  const mend = { out: rev({ answers: [{ finding: 'F1', real: true, how: 'it says zero', task: '1.1' }], changes: [{ task: '1.1', edits: [], done: ['zero gives zero'] }] }) };
  const q = w.run(['2', '--replan'], [mend], LATER);
  assert.equal(q.rc, 0, q.err + q.out);
  reviewIt(w, { [ONE]: none, ...rest });
  assert.doesNotMatch(said2(w) ?? '', /second round/, 'after a replan');
  for (const f of plansOf(w)) rmSync(path.join(w.pd, f));
  rmSync(path.join(w.pd, '02-REVIEWS.md'));
  commit(w, '2030-01-04T00:00:00Z');
  const r = w.run(['2'], [partOf(1, {}, t(1)), partOf(2, {}, t(2)), partOf(3, {}, t(3))], { GIT_COMMITTER_DATE: '2030-01-05T00:00:00Z' });
  assert.equal(r.rc, 0, r.err + r.out);
  assert.ok(existsSync(path.join(w.pd, '02-PLAN-LEDGER.md')), 'the old answers stay');
  assert.match(w.flow(), /round 1 of 2.*round 2 of 2/);
  reviewIt(w, { [ONE]: '- **HIGH**: ten is not said', ...rest });
  assert.equal(said2(w), 'group 1: second round missing (round 2 of 2)');
  // and its own replan ends that, as the first one did
  reviewIt(w, { [ONE]: '- **HIGH**: ten is not said', ...rest, [TWO]: none });
  appendFileSync(path.join(w.pd, '02-REVIEWS.md'), '\n');
  commit(w, '2030-01-05T12:00:00Z');
  const z = w.run(['2', '--replan'], [mend], { GIT_COMMITTER_DATE: '2030-01-06T00:00:00Z' });
  assert.equal(z.rc, 0, z.err + z.out);
  reviewIt(w, { [ONE]: none, ...rest });
  assert.doesNotMatch(said2(w) ?? '', /second round/);
});

test('planProblems: "the same as" a finding that weighs less is no reason to drop one that weighs more', () => {
  const said = (from: string, to: string, how: string, real = false): string => problems(good({ answers: [{ finding: 'F1', real, how: 'the code does it already', task: real ? '1.1' : '' }, { finding: 'F2', real, how, task: real ? '1.1' : '' }] }), { ask: ['F1', 'F2'], severity: { F1: to, F2: from } }).join('\n');
  for (const [from, to] of [['high', 'low'], ['blocker', 'high'], ['', 'medium']] as const) assert.match(said(from, to, 'the same as F1'), /F2 points to F1, which weighs less/);
  assert.match(said('high', 'low', 'the same as F1.  '), /weighs less/);
  assert.doesNotMatch(said('high', 'low', 'the same as F1: the form refuses it before that'), /F2/);
  for (const [from, to] of [['low', 'high'], ['high', 'high']] as const) assert.doesNotMatch(said(from, to, 'the same as F1'), /F2/);
  // what is real is mended once, whatever each reader called it
  assert.doesNotMatch(said('high', 'low', 'the same as F1', true), /F2/);
});

test('planProblems: an answer that is "the same as" another one points to an answer that says something, and says the same', () => {
  const said = (answers: Any[]): string => problems(good({ answers }), { ask: answers.map((x) => x.finding) }).join('\n');
  const a = (finding: string, how: string, real = true): Any => ({ finding, real, how, task: real ? '1.1' : '' });
  assert.doesNotMatch(said([a('F1', 'zero is said'), a('F2', 'The same as F1: zero is said')]), /F2/);
  assert.doesNotMatch(said([a('F1', 'zero is said'), a('F2', 'the same as f1')]), /F2/);
  assert.match(said([a('F1', 'zero is said'), a('F2', 'the same as F7')]), /F2 points to F7, which is no finding/);
  assert.match(said([a('F1', 'the code does it already', false), a('F2', 'the same as F1')]), /F2 points to F1, but one is real and the other is not/);
  assert.match(said([a('F1', 'the same as F2'), a('F2', 'the same as F1')]), /F2 points to F1, which points on: say there what was done/);
});

test('the headings of a review by group mean nothing where the phase has no groups', () => {
  const pd = path.join(tmp(), '02-x'), text = `## Codex Review (group 1)\n\n${none}\n\n## Overall Review\n\nA refund can be charged twice.\n`;
  assert.deepEqual([reviewRead(text).state, reviewFindings(text).map((f) => f.text)], ['unread', ['## Codex Review (group 1) No findings. ## Overall Review A refund can be charged twice.']]);
});

test('the review of a phase in groups, walked by the words of the flow: every round, one that fails and is run again', () => {
  const w = wide(), go = (...a: string[]): Any => spawnSync('node', [path.join(PKG, 'src/launch.mjs'), 'flow-next', '2', ...a], { cwd: w.wt, encoding: 'utf8', env: { ...process.env, HOME: path.dirname(w.wt), USERPROFILE: path.dirname(w.wt), GSD_CLI: path.join(path.dirname(w.wt), 'bin/gsd_run'), STUB_DIR: w.stub, GSDT_FLOW_FRESH: '0' } });
  assert.equal(w.run(['2', '--groups'], [split4(), partOf(1), partOf(2), partOf(3), partOf(4)]).rc, 0);
  const line = (k: string, out: string): string => new RegExp(`^${k}=(.*)$`, 'm').exec(out)?.[1] ?? '';
  // the step text names the parts of gsd-core's review that are followed, and the two that are not
  const steps = readFileSync(path.join(PKG, 'skills/gsdt-flow/steps.md'), 'utf8').split(/^## /m).find((x) => x.startsWith('`review`'))!;
  for (const s of ['--fresh-review-run-dir', 'gather_context', 'build_prompt', 'invoke_reviewers', 'write_reviews', 'present_results', 'both `"ok": true` and `"stubbed": false`', 'gsd-review-<slug>.md', '# Cross-AI Plan Review — Phase <N>', 'round 1 of 2', 'take out both', 'Do not open or look for another review of this phase', 'start both at the same time', 'add neither to the file before both are good', 'ls "$RUN_DIR/.."', '.plans-manifest.md']) assert.ok(steps.includes(s), s);
  const flow = go().stdout as string, note = line('note', flow);
  assert.equal(line('step', flow), 'review');
  assert.doesNotMatch(line('run', flow), /^\/gsd-review/, 'run as it is, it writes over the parts that are there');
  // the rounds as the note names them: the files of each, and the heading word for word
  const rounds = [...note.matchAll(/(group \d+|seams) \(([^)]*)\) under "(## [^"]+)", first line "(Plans read: [0-9a-f]{12})"/g)].map((m) => ({ files: m[2]!.match(/02-\d\d-PLAN\.md/g) ?? [], head: m[3]!, line: m[4]! }));
  assert.equal(new Set(rounds.map((r) => r.line)).size, 5);
  assert.deepEqual(rounds.map(({ files, head }) => ({ files, head })), [...[1, 2, 3, 4].map((k) => ({ files: [`02-0${k}-PLAN.md`], head: `## Codex Review (group ${k})` })), { files: [], head: '## Codex Review (seams)' }]);
  const file = path.join(w.pd, '02-REVIEWS.md'), folders: string[] = [];
  /** the four points of the step text, done as they stand there */
  const round = (r: { files: string[]; head: string; line: string }, said: string | null): void => {
    const dir = go('--fresh-review-run-dir').stdout.trim() as string;
    folders.push(dir);
    write(path.join(dir, 'gsd-review-prompt.md'), `# Cross-AI Plan Review Request\n\n### Plans to Review\n\n${r.files.map((f) => `#### .planning/phases/02-discounts/${f}\n${readFileSync(path.join(w.pd, f), 'utf8')}`).join('\n')}\n${groupsText(w)}`);
    lane(w, dir, said);
    const result = JSON.parse(readFileSync(path.join(dir, 'gsd-review-lane-result-codex.json'), 'utf8')) as Any;
    if (result.ok !== true || result.stubbed !== false) return;
    if (!existsSync(file)) write(file, '# Cross-AI Plan Review — Phase 2\n');
    appendFileSync(file, `\n${r.head}\n\n${r.line}\n\n${readFileSync(path.join(dir, 'gsd-review-codex.md'), 'utf8')}`);
    sh(w.wt, 'git', ['add', '-A']);
    spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'review'], { cwd: w.wt, env: { ...process.env, GIT_COMMITTER_DATE: '2030-01-01T00:00:00Z' } });
  };
  const what = ['- **HIGH**: zero is not tested', 'None.', '- **HIGH**: ten is not tested', 'None.', '- **HIGH**: plan 02-04 calls g3 with a price'];
  const plansIn = (r: { files: string[] }): string[] => (r.files.length > 0 ? r.files.map((f) => f.replace('-PLAN.md', '')) : ['Where the groups meet']);
  rounds.forEach((r, i) => round(r, i === 1 ? null : i === 2 ? '' : report(plansIn(r), what[i]!)));
  assert.equal(new Set(folders).size, 5, 'a folder for each round');
  const then = go().stdout as string;
  assert.equal(line('step', then), 'review');
  assert.match(line('note', then), /02-REVIEWS\.md is not complete \(group 2, group 3: not reviewed yet\)/);
  assert.doesNotMatch(then, /--recover-review/);
  for (const i of [1, 2]) round(rounds[i]!, report(plansIn(rounds[i]!), what[i]!));
  assert.equal(reviewsProblem(file, 'codex'), null);
  assert.equal(line('step', go().stdout), 'replan');
  // no part was lost, and each finding is of its own round, also one under a heading of the reviewer's own
  assert.deepEqual([...readFileSync(file, 'utf8').matchAll(/^## Codex Review \((.*)\)$/gm)].map((m) => m[1]), ['group 1', 'group 4', 'seams', 'group 2', 'group 3']);
  assert.deepEqual(readRounds(readFileSync(file, 'utf8')).flatMap((r) => r.findings.map((f) => `${r.part}: ${f.text}`)), ['group 1: zero is not tested', 'group 1: the names are long', 'group 4: the names are long', 'seams: plan 02-04 calls g3 with a price', 'seams: the names are long', 'group 2: the names are long', 'group 3: ten is not tested', 'group 3: the names are long']);
  // nobody is told to run what writes over the good parts, or to delete them
  writeFileSync(file, readFileSync(file, 'utf8').replace('(seams)', '(later)'));
  const listed = spawnSync('node', [path.join(PKG, 'src/launch.mjs'), 'list', '2'], { cwd: w.wt, encoding: 'utf8', env: { ...process.env, HOME: path.dirname(w.wt), USERPROFILE: path.dirname(w.wt) } }).stdout;
  assert.match(listed, /plan review — missing[^\n]*seams: not reviewed yet → gsdt-flow-next 2$/m);
  for (const d of [w.wt, path.join(path.dirname(w.wt), 'main')]) appendFileSync(path.join(d, '.gsd.conf'), 'flow = strict\n');
  const g = guardArgv(['--command', 'gsd-execute-phase', '--args', '2', '--repo', w.wt], { env: { ...process.env, GSD_SKIP_GUARD: '' }, cwd: w.wt, reads: true });
  assert.match(g.stderr, /seams: not reviewed yet[\s\S]*Keep the parts that are good[\s\S]*gsdt-flow-next 2/);
  assert.doesNotMatch(g.stderr, /\/gsd-review|delete/);
  sh(w.wt, 'git', ['checkout', '-q', '--', '.']);
  // a failed part that somebody put in all the same: said by name, and the good ones stay
  writeFileSync(file, readFileSync(file, 'utf8').replace(/(## Codex Review \(group 3\)\n\n)[\s\S]*?(?=\n## Codex Review|$(?![\s\S]))/, "$1codex review failed or returned empty output. stderr:\nERROR: You've hit your usage limit.\n"));
  assert.match(line('note', go().stdout), /not complete \(Codex Review \(group 3\)[^)]*usage limit hit[\s\S]*keep the good parts/);
});

test('gsdt-plan --replan in groups: only the group with a finding is asked; one that uses what changed is asked too, the others are not', () => {
  const all = { 'group 1': none, 'group 3': none, 'group 4': none, seams: none };
  const w = reviewedGroups({ ...all, 'group 2': '- **HIGH**: zero is not tested' });
  const before = Object.fromEntries(plansOf(w).map((f) => [f, readFileSync(path.join(w.pd, f), 'utf8')]));
  const test0 = { out: rev({ answers: [{ finding: 'F1', real: true, how: 'zero is tested', task: '2.1' }], changes: [{ task: '2.1', edits: [], done: ['zero stays zero'] }] }) };
  const r = w.run(['2', '--replan'], [test0], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.calls.length, 1, 'only a test changed: group 3, which calls g2, has nothing to look at');
  assert.match(r.calls[0].stdin, /You plan group 2 only/);
  const now = (f: string): string => readFileSync(path.join(w.pd, f), 'utf8');
  assert.match(now('02-02-PLAN.md'), /zero stays zero/);
  for (const f of ['02-01-PLAN.md', '02-03-PLAN.md', '02-04-PLAN.md']) assert.equal(now(f), before[f], f);
  assert.match(now('02-FINDINGS.md'), /plan F1: fixed/);
  assert.doesNotMatch(w.flow(), /^step=(review|replan|plan)$/m);
  // the next review: what group 2 makes changes, so group 3 is asked whether it still fits; group 4 is not
  reviewIt(w, { ...all, 'group 2': '- **HIGH**: the name says nothing' });
  spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--amend', '--no-edit'], { cwd: w.wt, env: { ...process.env, GIT_COMMITTER_DATE: '2031-01-01T00:00:00Z' } });
  const shape = { out: rev({ answers: [{ finding: 'F1', real: true, how: 'it is named net', task: '2.1' }], changes: [{ task: '2.1', edits: [{ field: 'action', old: 'never returns less than 0', new: 'gives 0 for 0' }] }] }) };
  const fits = { out: rev({ answers: [{ finding: 'F350', real: false, how: 'g2 keeps its name and its result', task: '' }] }) };
  const q = w.run(['2', '--replan'], [shape, fits], { GIT_COMMITTER_DATE: '2031-01-02T00:00:00Z' });
  assert.equal(q.rc, 0, q.err + q.out);
  assert.equal(q.calls.length, 2);
  assert.match(q.calls[1].stdin, /You plan group 3 only/);
  assert.match(q.calls[1].stdin, /F350[^\n]*earlier group changed[\s\S]*gives 0 for 0/);
  assert.doesNotMatch(now('02-FINDINGS.md'), /F350/, 'a question of the program is no finding of the review');
  assert.match(q.out, /Group 4 of 4: Part 4 — nothing to change/);
});

test('gsdt-plan in groups: a serious fault left in one group stands in its plan, and the replan asks that group alone', () => {
  const w = wide();
  const say = (finding: string, x: string): Any => ({ out: { ...good({ plans: [], risks: [], threats: [], answers: [{ finding, real: true, how: 'done', task: '1.1' }] }), tasks: [{ ...partOf(1).out.plans[0].tasks[0], done: [`${x} counts`] }], drop_plans: [], drop_tasks: [] } });
  const r = w.run(['2', '--groups'], [split4(), partOf(1), { readers: { rules: [found('rules', 'one'), found('rules', 'two')], last: [lastSays('fault'), lastSays('fault', 'still an old name')] } }, say('F1', 'a'), say('F2', 'b'), say('F3', 'c'), partOf(2), partOf(3), partOf(4)]);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(r.out, /NOT ready to build[\s\S]*still an old name/);
  assert.deepEqual(planOpen(w.pd, '02').map((x) => [x.file, x.id]), [['02-01-PLAN.md', 'F104']]);
  reviewIt(w, { 'group 1': none, 'group 2': none, 'group 3': none, 'group 4': none, seams: none });
  assert.match(w.flow(), /^step=replan$/m);
  const q = w.run(['2', '--replan'], [{ out: rev({ answers: [{ finding: 'F104', real: true, how: 'done', task: '1.1' }], changes: [{ task: '1.1', edits: [], done: ['no old name is left'] }] }) }], LATER);
  assert.equal(q.rc, 0, q.err + q.out);
  assert.equal(q.calls.length, 1);
  assert.deepEqual(planOpen(w.pd, '02'), []);
  assert.doesNotMatch(w.flow(), /^step=(plan|review|replan)$/m);
});

test('gsdt-plan --replan in groups: the owner\'s no to a changed screen goes to each group that changes one, and none can wave it away', () => {
  const ui = [...UI_IDS, 'UI#4', 'T1'], w = wide(EXAMPLES, agreedScreens());
  const file = (f: string): string => readFileSync(path.join(w.pd, f), 'utf8');
  const save = (at: string): void => { sh(w.wt, 'git', ['add', '-A']); spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'x'], { cwd: w.wt, env: { ...process.env, GIT_COMMITTER_DATE: at } }); };
  const agree = (...x: string[]): void => { const r = spawnSync('node', [path.join(PKG, 'src/launch.mjs'), 'ui', 'agree', '2', ...x], { cwd: w.wt, encoding: 'utf8' }); assert.equal(r.status, 0, r.stdout + r.stderr); };
  const groups = [1, 2, 3, 4].map((k) => grp(k, [...cut(k), ...(k === 1 ? ui : [])], { pages: k === 1 ? ['/prices'] : [] }));
  // the pages are in group 1; group 3 changes a word of them too
  const one = partOf(1, { screen_changes: [change()] }, { proves: [...task().proves, proof({ ids: [...UI_IDS, 'T1'] }), { ids: cut(1).slice(FIRST.length), by: 'test_g1', start: 'a price of 5000 cents', expect: 'g1() returns 4500' }], hard: [screen(), stored()] });
  const three = partOf(3, { screen_changes: [change({ task: '3.1', was: 'The total stands below', now: 'The total stands on top' })] });
  const r = w.run(['2', '--groups'], [split4(groups), one, partOf(2), three, partOf(4)]);
  assert.equal(r.rc, 0, r.err + r.out);
  reviewIt(w, { 'group 1': none, 'group 2': none, 'group 3': none, 'group 4': none, seams: '- **HIGH**: plan 02-04 calls g3 with a price' });
  assert.equal(w.run(['2', '--replan'], [1, 2, 3, 4].map(() => notMine('F1')), LATER).rc, 0);
  assert.match(w.flow(), /^step=ui-agree$/m);
  agree('--no', 'the owner: no, leave my screens as they were');
  save('2030-01-04T00:00:00Z');
  assert.match(w.flow(), /^step=replan$/m);
  assert.deepEqual(planOpen(w.pd, '02').map((x) => x.id), ['F201']);
  const before = ['02-02-PLAN.md', '02-04-PLAN.md'].map(file);
  const back = (k: number, was: string, real: boolean): Any => ({ out: rev({ screen_changes: [{ task: `${k}.1`, was, now: '' }], answers: [{ finding: 'F201', real, how: real ? 'taken back' : 'it is needed', task: real ? `${k}.1` : '' }], changes: real ? [{ task: `${k}.1`, edits: [], done: ['the screens stay as agreed'] }] : [] }) });
  const q = w.run(['2', '--replan'], [back(1, 'The keyboard never waits', true), back(3, 'The total stands below', false), back(3, 'The total stands below', true)], AFTER_NO);
  assert.equal(q.rc, 0, q.err + q.out);
  assert.deepEqual(q.calls.map((c: Any) => /You plan group (\d) only/.exec(c.stdin)?.[1] ?? 'fix'), ['1', '3', 'fix']);
  for (const c of q.calls.slice(0, 2)) assert.match(c.stdin, /F201[\s\S]*leave my screens as they were/);
  assert.match(q.calls[2].stdin, /F201[^\n]*refused/, 'real: false is no answer to a no');
  assert.deepEqual(['02-02-PLAN.md', '02-04-PLAN.md'].map(file), before);
  for (const f of ['02-01-PLAN.md', '02-03-PLAN.md']) assert.doesNotMatch(file(f), /ui_deviation_from|Changes to the agreed screens/);
  assert.match(file('02-PLAN-LEDGER.md'), /F201[\s\S]*leave my screens as they were/, 'kept in the owner\'s words');
  assert.doesNotMatch(w.flow(), /^step=(plan|review|replan|ui-agree)$/m);
});

test('gsdt-plan in groups: a hole that one group leaves outlives a stop, and the owner\'s "add it" goes to that group only', () => {
  const ui = [...UI_IDS, 'UI#4', 'T1'], w = wide(EXAMPLES, agreedScreens()), ledger = (): string => readFileSync(path.join(w.pd, '02-PLAN-LEDGER.md'), 'utf8');
  const save = (at: string): void => { sh(w.wt, 'git', ['add', '-A']); spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'x'], { cwd: w.wt, env: { ...process.env, GIT_COMMITTER_DATE: at } }); };
  const groups = [1, 2, 3, 4].map((k) => grp(k, [...cut(k), ...(k === 1 ? ui : [])], { pages: k === 1 ? ['/prices'] : [] }));
  const one = partOf(1, {}, { proves: [...task().proves, proof({ ids: [...UI_IDS, 'T1'] }), { ids: cut(1).slice(FIRST.length), by: 'test_g1', start: 'a price of 5000 cents', expect: 'g1() returns 4500' }], hard: [screen(), stored()] });
  const top = { task: '3.1', was: 'The total stands below', now: 'The total stands on top' }, t3 = partOf(3).out.plans[0].tasks[0];
  const row: Any = { out: rev({ screen_changes: [top], answers: [{ finding: 'F1', real: true, how: 'it stands on top', task: '3.1' }], tasks: [{ ...t3, done: [...t3.done, 'it stands on top'] }] }) };
  const back: Any = { out: rev({ screen_changes: [{ ...top, now: '' }], answers: [{ finding: 'F1', real: false, how: 'left for the owner: on a phone the total is out of sight', task: '' }], tasks: [t3] }) };
  // nothing is found in groups 1 and 2: two looks of the reader of promises before the one that finds something
  const quiet: Any = { session: 'promises-1', cost: 0.1, out: { findings: [] } };
  const r = w.run(['2', '--groups'], [split4(groups), one, partOf(2), partOf(3), { readers: { promises: [quiet, quiet, mild('promises', 'the total is out of sight')] } }, row, back]);
  assert.equal(r.rc, 1, 'group 4 gets no answer here');
  const s = w.run(['2'], [partOf(4)]);
  assert.equal(s.rc, 0, s.err + s.out);
  assert.match(ledger(), /^- L1 \(plan 03\): on a phone the total is out of sight — agreed: "The total stands below"$/m);
  assert.match(w.flow(), /^step=review$/m);
  reviewIt(w, { 'group 1': none, 'group 2': none, 'group 3': none, 'group 4': none, seams: '- **HIGH**: plan 02-04 calls g3 with a price' });
  assert.match(w.flow(), /^note=.*L1: on a phone the total is out of sight/m, 'where the owner sees the findings');
  assert.equal(w.run(['2', '--replan'], [1, 2, 3, 4].map(() => notMine('F1')), LATER).rc, 0);
  assert.match(ledger(), /^- L1 /m, 'a round later it stands there still');
  assert.match(w.flow(), /^step=last-look$/m);
  const no = spawnSync('node', [path.join(PKG, 'src/launch.mjs'), 'ui', 'agree', '2', '--no', 'the owner: add L1'], { cwd: w.wt, encoding: 'utf8' });
  assert.equal(no.status, 0, no.stdout + no.stderr);
  save('2030-01-04T00:00:00Z');
  const q = w.run(['2', '--replan'], [{ out: rev({ screen_changes: [{ ...top, for: 'F201' }], answers: [{ finding: 'F201', real: true, how: 'it stands on top', task: '3.1' }], changes: [{ task: '3.1', edits: [], done: ['it stands on top'] }] }) }], AFTER_NO);
  assert.equal(q.rc, 0, q.err + q.out);
  assert.deepEqual(q.calls.map((c: Any) => /You plan group (\d) only/.exec(c.stdin)?.[1]), ['3']);
  assert.doesNotMatch(ledger(), /^- L1 /m);
  assert.match(w.flow(), /^step=ui-agree$/m, 'and the owner is asked about the change, as always');
});

/** four groups with agreed screens, reviewed and folded in: the last look is next */
const screensWorld = (changed = false): { w: World; top: Any; row: (finding: string, o?: Any) => Any } => {
  const w = wide(EXAMPLES, agreedScreens()), groups = [1, 2, 3, 4].map((k) => grp(k, [...cut(k), ...(k === 1 ? [...UI_IDS, 'UI#4', 'T1'] : [])], { pages: k === 1 ? ['/prices'] : [] }));
  const one = partOf(1, {}, { proves: [...task().proves, proof({ ids: [...UI_IDS, 'T1'] }), { ids: cut(1).slice(FIRST.length), by: 'test_g1', start: 'a price of 5000 cents', expect: 'g1() returns 4500' }], hard: [screen(), stored()] });
  const r = w.run(['2', '--groups'], [split4(groups), one, partOf(2), partOf(3), partOf(4)]);
  assert.equal(r.rc, 0, r.err + r.out);
  reviewIt(w, { 'group 1': none, 'group 2': none, 'group 3': none, 'group 4': none, seams: '- **HIGH**: plan 02-04 calls g3 with a price' });
  const top = { task: '3.1', was: 'The total stands below', now: 'The total stands on top' };
  const q = w.run(['2', '--replan', ...(changed ? ['--owner', 'F1: yes, the total on top'] : [])], [1, 2, 3, 4].map((k) => (changed && k === 3 ? { out: rev({ screen_changes: [{ ...top, for: 'F1' }], answers: [{ finding: 'F1', real: true, how: 'on top', task: '3.1' }], changes: [{ task: '3.1', edits: [], done: ['it stands on top'] }] }) } : notMine('F1'))), logs(w));
  assert.equal(q.rc, 0, q.err + q.out);
  if (changed) {
    const spec = path.join(w.pd, '02-UI-SPEC.md');
    write(spec, `${readFileSync(spec, 'utf8')}\nThe total stands on top.\n`);
    const yes = spawnSync('node', [path.join(PKG, 'src/launch.mjs'), 'ui', 'agree', '2', '--by', 'the owner: yes'], { cwd: w.wt, encoding: 'utf8' });
    assert.equal(yes.status, 0, yes.stdout + yes.stderr);
    commit(w, '2030-01-05T00:00:00Z');
  }
  assert.match(w.flow(), /^step=last-look$/m);
  return { w, top, row: (finding, o = {}) => ({ out: rev({ screen_changes: [{ ...top, ...o }], answers: [{ finding, real: true, how: 'it stands on top', task: '3.1' }], changes: [{ task: '3.1', edits: [], done: ['it stands on top'] }] }) }) };
};

test('gsdt-plan --last-look: a mend that changes an agreed screen is not taken; the owner says what happens, and only then it is built', () => {
  const { w, row } = screensWorld(), hole = seam({ change: '3', one: '3: below', other: '4: on top', what: 'on a phone the total is out of sight' });
  const open = looked('look-3', 0, [{ ...hole, test: '', hand: '', screen_change: 'the total stands on top', screen_lost: 'they do not see what they pay' }]);
  const r = w.run(['2', '--last-look'], [{ readers: { together: [...two([hole]), open] } }, row('F360'), row('F360')], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.doesNotMatch(text(w, '02-03-PLAN.md'), /on top/, 'the plan is as it was');
  assert.match(r.together[2].stdin, /not mended: it was tried only with a change of an agreed screen/);
  assert.match(w.flow(), /^step=last-look$/m, 'no yes to a screen is asked for, but this question');
  assert.match(w.flow(), /they do not see what they pay/);

  const no = w.run(['2', '--last-look', '--add', 'L7: yes'], [], logs(w));
  assert.notEqual(no.rc, 0);
  assert.match(no.err, /L7/, 'there is no such question');

  const kept = w.run(['2', '--last-look', '--as-is', 'L1: rare, build it'], [], logs(w));
  assert.equal(kept.rc, 0, kept.err + kept.out);
  assert.equal(kept.together.length + kept.calls.length, 0, 'no AI for that');
  assert.match(text(w, '02-LAST-LOOK.md'), /^owner: as it is: "rare, build it"$/m);
  assert.equal(clean(w), '');
  assert.match(w.flow(), /^step=execute$/m);
  assert.doesNotMatch(states(w), /old|missing|failed/);
});

test('gsdt-plan --last-look: the agreed screens got the new words after the last replan, as the flow does it: the plans are still the ones of the program, and are looked at', () => {
  const { w } = screensWorld(), spec = path.join(w.pd, '02-UI-SPEC.md');
  write(spec, `${readFileSync(spec, 'utf8')}\nThe total is bold.\n`);
  const yes = spawnSync('node', [path.join(PKG, 'src/launch.mjs'), 'ui', 'agree', '2', '--by', 'the owner: yes'], { cwd: w.wt, encoding: 'utf8' });
  assert.equal(yes.status, 0, yes.stdout + yes.stderr);
  commit(w, '2030-01-05T00:00:00Z');
  assert.match(w.flow(), /^step=last-look$/m);
  const r = w.run(['2', '--last-look'], [lastLooks([looked('look-3', 0)]), mended('F460', 4, 'g2 gives 0')], { ...logs(w), GIT_COMMITTER_DATE: '2030-01-06T00:00:00Z' });
  assert.equal(r.rc, 0, r.err + r.out);
  assert.deepEqual([r.together.length, r.forgot.length, r.calls.length], [3, 2, 1]);
  assert.match(text(w, '02-LAST-LOOK.md'), /^look: done$/m);
  assert.match(w.flow(), /^step=execute$/m);
});

test('gsdt-plan --last-look --add: one small mend for that finding alone, with that screen; no reader looks again', () => {
  const { w, row } = screensWorld(), hole = seam({ change: '3', one: '3: below', other: '4: on top', what: 'on a phone the total is out of sight' });
  const open = looked('look-3', 0, [{ ...hole, test: '', hand: '', screen_change: 'the total stands on top', screen_lost: 'they do not see what they pay' }]);
  assert.equal(w.run(['2', '--last-look'], [{ readers: { together: [...two([hole]), open] } }, mended('F360', 3, 'nothing')], logs(w)).rc, 0);
  const r = w.run(['2', '--last-look', '--add', 'L1: yes, on top'], [row('F360', { for: 'F360' })], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.deepEqual([r.together.length, r.forgot.length, r.calls.length], [0, 0, 1]);
  assert.match(r.calls[0].stdin, /You plan group 3 only/);
  assert.match(r.calls[0].stdin, /the total stands on top[\s\S]*yes, on top/, 'what is wanted, and their words');
  assert.match(text(w, '02-03-PLAN.md'), /The total stands on top/);
  assert.doesNotMatch(text(w, '02-LAST-LOOK.md'), /^## L1/m);
  assert.match(w.flow(), /^step=ui-agree$/m, 'they see the change as it is written, as always');
  assert.doesNotMatch(states(w), /old|missing|failed/);
});

test('gsdt-plan in groups: every plan over the limit is cut, by the words of its saved file', () => {
  const w = wide(), more = (k: number, t: number): Any => ({ ...partOf(k).out.plans[0].tasks[0], id: `${k}.${t}`, name: `More of part ${k}`, action: `Go on in app/g${k}.py. ${'a '.repeat(1950)}`.trim(), files: [{ path: `app/g${k}.py`, change: 'modify', what: 'x' }], test_first: 'none: the first task tests it', creates: [] });
  const long = (k: number): Any => { const p = partOf(k), x = p.out.plans[0]; x.tasks = [{ ...x.tasks[0], action: `${x.tasks[0].action} ${'a '.repeat(1950)}`.trim() }, more(k, 2), more(k, 3), more(k, 4)]; return p; };
  const say = (finding: string, x: string): Any => ({ out: { ...good({ plans: [], risks: [], threats: [], answers: [{ finding, real: true, how: 'done', task: '1.1' }] }), tasks: [{ ...long(1).out.plans[0].tasks[0], done: [`${x} counts`] }], drop_plans: [], drop_tasks: [] } });
  // what the last look leaves open in group 1 stands in its file, and counts
  const r = w.run(['2', '--groups'], [split4(), long(1), { readers: { rules: [found('rules', 'one'), found('rules', 'two')], last: [lastSays('fault'), lastSays('fault', 'still an old name')] } }, say('F1', 'a'), say('F2', 'b'), say('F3', 'c'), partOf(2), long(3), partOf(4)], AT());
  assert.equal(r.rc, 0, r.err + r.out);
  const saved = (f: string): Any => ({ file: f, words: wordCount(readFileSync(path.join(w.pd, f), 'utf8')) });
  assert.match(readFileSync(path.join(w.pd, '02-01-PLAN.md'), 'utf8'), /Open: not ready to build[\s\S]*still an old name/);
  assert.deepEqual([r.record.cut.cuts.map((x: Any) => [x.plan, x.into]), r.record.too_long], [[['01', '05'], ['03', '06']], []], 'each is cut by what its saved file holds');
  for (const f of ['02-01-PLAN.md', '02-05-PLAN.md', '02-03-PLAN.md', '02-06-PLAN.md']) assert.ok(saved(f).words <= 8000, f);
  assert.deepEqual(r.record.cut.cuts[0].now, [saved('02-01-PLAN.md').words, saved('02-05-PLAN.md').words]);
});

test('openId: what is left open in a group has a number that no review, no other group and no no of the owner has', () => {
  assert.equal(openId('F4'), 'F104');
  assert.equal(openId('F104'), 'F104', 'it keeps its number');
  assert.equal(openId('F4', 2), 'F2004', 'a no counts from F201 on');
  assert.equal(openId('F251', 2), 'F2251');
  assert.equal(openId('F2004', 2), 'F2004');
});

test('gsdt-plan --replan in groups: a plan changed by hand, or none kept: only what is not kept is made again whole', () => {
  const w = reviewedGroups({ 'group 1': none, 'group 2': none, 'group 3': none, 'group 4': none, seams: '- **HIGH**: plan 02-04 calls g3 with a price' });
  const file = path.join(w.pd, '02-03-PLAN.md');
  write(file, readFileSync(file, 'utf8').replace('g3(5000) is 4500', 'g3(5000) is 4400'));
  sh(w.wt, 'git', ['add', '-A']);
  spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'by hand'], { cwd: w.wt, env: { ...process.env, GIT_COMMITTER_DATE: '2029-12-31T00:00:00Z' } });
  reviewIt(w, { ...allGood, 'group 3': `### Summary\n\nIt read them again.\n\n${none}`, 'group 4': '- **HIGH**: plan 02-04 calls g3 with a price' }); // the rounds are about the plans as they are now
  const fix = { out: rev({ answers: [{ finding: 'F1', real: true, how: 'it gives cents', task: '4.1' }], changes: [{ task: '4.1', edits: [], done: ['g3 gets cents'] }] }) };
  const r = w.run(['2', '--replan'], [{ ...partOf(3), session: 'part-3' }, fix], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.calls.length, 2);
  assert.match(r.calls[0].stdin, /You plan group 3 only/);
  assert.match(r.calls[1].stdin, /You plan group 4 only[\s\S]*plan 02-04 calls g3 with a price/);
  assert.doesNotMatch(readFileSync(file, 'utf8'), /is 4400/);
});

test('gsdt-plan --replan in groups: a stop in the middle keeps the group that is done, and no answer is lost', () => {
  const w = reviewedGroups({ 'group 1': none, 'group 2': '- **HIGH**: zero is not tested', 'group 3': '- **HIGH**: ten is not tested', 'group 4': none, seams: none });
  const fix = (finding: string, k: number, x: string): Any => ({ out: rev({ answers: [{ finding, real: true, how: `${x} is tested`, task: `${k}.1` }], changes: [{ task: `${k}.1`, edits: [], done: [`${x} stays ${x}`] }] }) });
  const h = head(w), r = w.run(['2', '--replan'], [fix('F1', 2, 'zero')], LATER);
  assert.equal(r.rc, 1);
  assert.match(r.err, /not replanned to the end[\s\S]*kept: group 1, 2 of 4[\s\S]*gsdt-plan 2 --replan goes on/);
  assert.equal(head(w), h);
  assert.equal(clean(w), '');
  const q = w.run(['2', '--replan'], [fix('F2', 3, 'ten')], LATER);
  assert.equal(q.rc, 0, q.err + q.out);
  assert.equal(q.calls.length, 1);
  assert.match(q.calls[0].stdin, /You plan group 3 only/);
  const now = (f: string): string => readFileSync(path.join(w.pd, f), 'utf8');
  assert.match(now('02-02-PLAN.md'), /zero stays zero/);
  assert.match(now('02-03-PLAN.md'), /ten stays ten/);
  assert.match(now('02-FINDINGS.md'), /plan F1: fixed[\s\S]*plan F2: fixed/);
  assert.match(now('02-PLAN-LEDGER.md'), /## 02-02-PLAN\.md[\s\S]*zero is tested[\s\S]*## 02-03-PLAN\.md[\s\S]*ten is tested/);
});

test('gsdt-plan --replan in groups: a run resumed with new --said plans the finished groups again, so that they hear it', () => {
  const w = reviewedGroups({ ...allGood, 'group 2': '- **HIGH**: zero is not tested', 'group 3': '- **HIGH**: ten is not tested' });
  const fix = (finding: string, k: number, x: string): Any => ({ out: rev({ answers: [{ finding, real: true, how: `${x} is tested`, task: `${k}.1` }], changes: [{ task: `${k}.1`, edits: [], done: [`${x} stays ${x}`] }] }) });
  assert.equal(w.run(['2', '--replan'], [fix('F1', 2, 'zero')], LATER).rc, 1);
  const q = w.run(['2', '--replan', '--said', 'keep it short'], [fix('F1', 2, 'zero'), fix('F2', 3, 'ten')], LATER);
  assert.equal(q.rc, 0, q.err + q.out);
  assert.match(q.calls[0].stdin, /You plan group 2 only[\s\S]*"keep it short"/);
});

test('a plan of a group that proves no requirement is one the real gsd-core can read', { skip: gsdCli() === null ? 'no gsd-core here' : false }, () => {
  const dir = path.join(tmp(), 'r'), pd = path.join(dir, '.planning/phases/02-discounts');
  for (const [f, t] of Object.entries({ ...FILES, '.planning/ROADMAP.md': ROADMAP, '.planning/STATE.md': '# State\n', '.planning/config.json': '{}' })) write(path.join(dir, f), t);
  const ids: Item[] = cut(2).map((id) => ({ ...items().find((i) => i.id === 'EX-1')!, id }));
  for (const [f, t] of renderPlans(arrange(partOf(2).out).data, ids, { ...META, group: 2 })) write(path.join(pd, f), t);
  sh(dir, 'git', ['init', '-q']);
  const file = path.join(pd, '02-02-PLAN.md');
  assert.match(readFileSync(file, 'utf8'), /^requirements: \[\]$/m);
  const ask = (...a: string[]): Any => JSON.parse(spawnSync(gsdCli() as string, a, { cwd: dir, encoding: 'utf8' }).stdout);
  const s = ask('query', 'verify.plan-structure', file), m = ask('query', 'frontmatter.validate', file, '--schema', 'plan');
  assert.deepEqual([s.valid, m.valid], [true, true], JSON.stringify([s, m]));
});

test('gsdt-plan --findings in groups: no two findings have one number, however many there are', () => {
  const w = wide();
  const say = (finding: string, x: string): Any => ({ out: { ...good({ plans: [], risks: [], threats: [], answers: [{ finding, real: true, how: 'done', task: '1.1' }] }), tasks: [{ ...partOf(1).out.plans[0].tasks[0], done: [`${x} counts`] }], drop_plans: [], drop_tasks: [] } });
  assert.equal(w.run(['2', '--groups'], [split4(), partOf(1), { readers: { rules: [found('rules', 'one'), found('rules', 'two')], last: [lastSays('fault'), lastSays('fault', 'still an old name')] } }, say('F1', 'a'), say('F2', 'b'), say('F3', 'c'), partOf(2), partOf(3), partOf(4)]).rc, 0);
  assert.deepEqual(planOpen(w.pd, '02').map((x) => x.id), ['F104']);
  reviewIt(w, { ...allGood, 'group 4': Array.from({ length: 106 }, (_x, i) => `- **LOW**: small thing ${i + 1}`).join('\n') });
  const lines = w.run(['2', '--findings'], []).out.trim().split('\n'), ids = lines.map((l) => /^F\d+/.exec(l)![0]);
  assert.equal(new Set(ids).size, 107);
  assert.deepEqual([ids[103], ids[106]], ['F104', 'F107'], 'the review keeps its numbers: its answers are counted by them');
  assert.match(lines[106]!, /still an old name/);
});

test('gsdt-plan --replan in groups: a renamed file is mended by the group that uses it, in its own turn', () => {
  const w = reviewedGroups({ ...allGood, 'group 2': '- **HIGH**: the name of the file says nothing' });
  const net = JSON.parse(JSON.stringify(partOf(2).out.plans[0].tasks[0]).replaceAll('app/g2.py', 'app/net.py'));
  const two = { out: rev({ answers: [{ finding: 'F1', real: true, how: 'it is app/net.py', task: '2.1' }], tasks: [net], plan_changes: [{ id: '2', title: '', objective: '', truths: [], links: [{ from: 'app/net.py', to: 'app/g1.py', via: 'cents' }] }] }) };
  const three = { out: rev({ answers: [{ finding: 'F350', real: true, how: 'it reads app/net.py', task: '3.1' }], changes: [{ task: '3.1', edits: [], read_first: ['app/net.py'], drop: [{ field: 'read_first', name: 'app/g2.py' }] }],
    plan_changes: [{ id: '3', title: '', objective: '', truths: [], links: [{ from: 'app/g3.py', to: 'app/net.py', via: 'cents' }] }], risks: [{ id: 'R301', kind: 'caller', finding: 'part 3 is called', where: 'app/net.py', task: '3.1', dismissed: '' }] }) };
  const r = w.run(['2', '--replan'], [two, three], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.deepEqual(r.calls.map((c: Any) => /You plan group (\d) only/.exec(c.stdin)?.[1] ?? 'fix'), ['2', '3']);
  assert.match(r.calls[1].stdin, /F350[^\n]*the checks find in this one now, so it is real: [^\n]*app\/g2\.py/);
  assert.match(readFileSync(onlyPlan(w, 3), 'utf8'), /app\/net\.py/);
  assert.doesNotMatch(readFileSync(onlyPlan(w, 3), 'utf8'), /app\/g2\.py/);
});

test('gsdt-plan in groups: killed while it saves a finished group: the ones before it stay', { skip: process.platform === 'win32' }, () => {
  const w = wide(), hook = path.join(path.dirname(w.wt), 'kill.mjs');
  write(hook, `import fs from 'node:fs';\nimport { syncBuiltinESMExports } from 'node:module';\nconst real = fs.writeFileSync;\nlet n = 0;\nfs.writeFileSync = (f, d, ...x) => {\n  if (/02-groups\\.json/.test(String(f)) && ++n === 2) { real(f, String(d).slice(0, 300)); process.kill(process.pid, 'SIGKILL'); }\n  return real(f, d, ...x);\n};\nsyncBuiltinESMExports();\n`);
  assert.equal(w.run(['2', '--groups'], [split4(), partOf(1), partOf(2)], { NODE_OPTIONS: `--import=${hook}` }).rc, -1);
  const r = w.run(['2'], [partOf(2), partOf(3), partOf(4)]);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(r.calls[0].stdin, /You plan group 2 only/);
  assert.equal(r.calls.length, 3);
});

test('gsdt-plan in groups: a group that is not planned yet is split in two: the finished ones stay', () => {
  const w = wide(), bad = partOf(3, {}, { done: [] });
  assert.equal(w.run(['2', '--groups'], [split4(), partOf(1), partOf(2), bad, bad, bad]).rc, 1);
  const half = [cut(4).slice(0, 12), cut(4).slice(12)];
  write(path.join(w.pd, '02-GROUPS.md'), renderGroups('02', 'Discounts', [...FOUR.slice(0, 3), grp(4, half[0]!), grp(5, half[1]!)]));
  commit(w, '2030-01-01T00:00:00Z', 'five groups');
  const ids = (k: number, xs: string[]): Any => partOf(k, {}, { proves: [{ ids: xs, by: `test_g${k}`, start: 'a price of 5000 cents', expect: `g${k}() returns 4500` }] });
  const r = w.run(['2'], [partOf(3), ids(4, half[0]!), ids(5, half[1]!)]);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.deepEqual(r.calls.map((c: Any) => /You plan group (\d) only/.exec(c.stdin)?.[1]), ['3', '4', '5']);
  assert.equal(plansOf(w).length, 5);
});

// ── all plans together after a replan in groups ────────────────────────────────────────
const SHAPED: Any = { out: rev({ answers: [{ finding: 'F1', real: true, how: 'it gives 0 for 0', task: '2.1' }], changes: [{ task: '2.1', edits: [{ field: 'action', old: 'never returns less than 0', new: 'gives 0 for 0' }] }] }) };
/** a reader's room that holds two of these plans in their short form, not four */
const roomForTwo = (): string => {
  const long = (n: number): string => (plansTogether(partOf(1).out, () => 1, n) as Any)[0].text;
  return String(Math.ceil((long(long(1e9).length - 1).length * 2.6 * 7) / 8));
};
// ── the last look right before the build ──
const lastWorld = (): World => {
  const w = seamWorld(), r = w.run(['2', '--replan'], [SHAPED, FITS], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(w.flow(), /^step=last-look$/m);
  for (const f of readdirSync(w.stub).filter((x) => x.startsWith('call-'))) rmSync(path.join(w.stub, f));
  return w;
};
test('gsdt-plan --last-look: two fresh readers, none knows of the other, each asked for the rules in a session of its own; nothing found: build', () => {
  const w = lastWorld(), before = [1, 2, 3, 4].map((k) => text(w, `02-0${k}-PLAN.md`)), r = w.run(['2', '--last-look'], [{ readers: { together: two() } }], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.deepEqual([r.together.length, r.forgot.length, r.calls.length], [2, 2, 0]);
  assert.equal(r.together[1].stdin, r.together[0].stdin);
  for (const c of [...r.together, ...r.forgot]) {
    assert.doesNotMatch(JSON.stringify(c.argv), /--resume/);
    assert.equal(c.window, '600000');
    assert.match(JSON.stringify(c.argv), /--disallowedTools[^\]]*projects/);
    for (const k of [1, 2, 3, 4]) assert.match(c.stdin, new RegExp(`===== plan 0${k} \\(group ${k}\\)`));
  }
  assert.match(r.together[0].stdin, /This is the last look before they are built/);
  assert.deepEqual([1, 2, 3, 4].map((k) => text(w, `02-0${k}-PLAN.md`)), before, 'no plan is touched');
  assert.match(text(w, '02-LAST-LOOK.md'), /^look: done$/m);
  assert.equal(sh(w.wt, 'git', ['status', '--porcelain']).toString().trim(), '', 'all is committed');
  assert.match(w.flow(), /^step=execute$/m);
  assert.equal(w.run(['2', '--last-look'], [], logs(w)).together.length, 0, 'once: no reader is asked again');
});

const lastLooks = (more: Any[], found: Any[][] = [[seam()]]): Any => ({ readers: { together: [...two(...found), ...more] } });
test('gsdt-plan --last-look: a finding is mended by its group and a fresh reader looks at the mend; closed: build, and no earlier step opens again', () => {
  const w = lastWorld(), r = w.run(['2', '--last-look'], [lastLooks([looked('look-3', 0)]), mended('F460', 4, 'g2 gives 0')], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.deepEqual([r.together.length, r.calls.length], [3, 1]);
  assert.match(r.calls[0].stdin, /You plan group 4 only/);
  assert.match(r.together[2].stdin, /===== plan 01[\s\S]*F460[\s\S]*g2 gives 0/, 'all plans, the finding and the answer');
  assert.equal(r.together[2].window, '600000');
  assert.match(text(w, '02-04-PLAN.md'), /g2 gives 0/);
  assert.match(text(w, '02-LAST-LOOK.md'), /Nothing serious is left/);
  assert.match(w.flow(), /^step=execute$/m);
  assert.doesNotMatch(states(w), /old|missing|failed/, 'the review still counts');
  write(path.join(w.pd, '02-04-PLAN.md'), `${text(w, '02-04-PLAN.md')}\nby hand\n`);
  commit(w, '2030-01-03T00:00:00Z');
  assert.match(states(w), /group 4 old/, "somebody's hand after it is seen as before");
});

test('gsdt-plan --last-look: what is open after the mend gets one last mend, and is a must-have of its plan with a test; then the build', () => {
  const w = lastWorld(), r = w.run(['2', '--last-look'], [lastLooks([still()]), mended('F460', 4, 'g2 gives 0'), mended('F461', 4, 'no refusal')], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.deepEqual([r.together.length, r.calls.length], [3, 2], 'nobody looks a third time');
  assert.match(text(w, '02-04-PLAN.md'), /no refusal/);
  assert.match(text(w, '02-04-PLAN.md'), /a test that g2 of zero gives 0 and no error/);
  assert.match(text(w, '02-LAST-LOOK.md'), /^## L1 — plan 0?4[^\n]*\n\nwhat: [^\n]*still waits[^\n]*\ntest: g2 of zero gives 0 and no error$/m);
  assert.match(w.flow(), /^step=execute$/m, 'never back to the replan');
});

test('gsdt-plan --last-look: the must-have goes to the plan of the clash that is built last: before it the test cannot be written', () => {
  const w = lastWorld(), r = w.run(['2', '--last-look'], [lastLooks([still({ change: '2' })]), mended('F460', 4, 'g2 gives 0'), mended('F260', 2, 'no refusal')], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(r.calls[1].stdin, /You plan group 2 only/, 'the plan that is wrong is mended');
  assert.match(text(w, '02-LAST-LOOK.md'), /^## L1 — plan 0?4$/m);
  assert.match(text(w, '02-04-PLAN.md'), /a test that g2 of zero gives 0/);
  assert.doesNotMatch(text(w, '02-02-PLAN.md'), /last look L1/);
  assert.match(w.flow(), /^step=execute$/m);
});

test('gsdt-plan --last-look: what only a change of an agreed screen mends is a question to the owner, and no planner writes it', () => {
  const w = lastWorld(), r = w.run(['2', '--last-look'], [lastLooks([still({ test: '', screen_change: 'the form stays open', screen_lost: 'the text they wrote' })]), mended('F460', 4, 'g2 gives 0')], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.calls.length, 1);
  assert.doesNotMatch(text(w, '02-04-PLAN.md'), /the form stays open/);
  assert.match(w.flow(), /^step=last-look$/m);
  assert.match(w.flow(), /L1[^\n]*the text they wrote[^\n]*the form stays open/);
});

const LIMIT: Any = { raw: JSON.stringify({ type: 'result', subtype: 'success', is_error: true, result: "You've hit your session limit · resets 3pm", session_id: 'plan-1' }) };
test('gsdt-plan --last-look: stopped at the mend, the next run goes on there and pays no reader again', () => {
  const w = lastWorld(), r = w.run(['2', '--last-look'], [lastLooks([]), LIMIT], logs(w));
  assert.notEqual(r.rc, 0, 'a usage limit is no answer about the mend: nothing is given up, it goes on later');
  assert.equal(r.together.length, 2);
  assert.equal(existsSync(path.join(w.pd, '02-LAST-LOOK.md')), false);
  const q = w.run(['2', '--last-look'], [{ readers: { together: [looked('look-3', 0)] } }, mended('F460', 4, 'g2 gives 0')], logs(w));
  assert.equal(q.rc, 0, q.err + q.out);
  assert.deepEqual([q.together.length, q.forgot.length, q.calls.length], [1, 0, 1]);
  assert.match(w.flow(), /^step=execute$/m);
});

test('gsdt-plan --last-look: one reader without a good answer: it goes on and says "not looked at"; both: nothing is written', () => {
  const w = lastWorld(), bad = { ...looked('bad', 0), out: { pairs: [], findings: [] } };
  const none = w.run(['2', '--last-look'], [{ readers: { together: [bad, bad, bad, bad] } }], logs(w));
  assert.notEqual(none.rc, 0);
  assert.equal(existsSync(path.join(w.pd, '02-LAST-LOOK.md')), false);
  assert.match(w.flow(), /^step=last-look$/m);
  const r = w.run(['2', '--last-look'], [{ readers: { together: [bad, bad, looked('good', 0)] } }], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(r.out + r.err, /not looked at/);
  assert.equal(r.record.together.unsure, 'not looked at');
});

test('gsdt-plan --last-look: plans that are not kept as data here are never planned anew; it says that nobody looked, and the build goes on', () => {
  const w = lastWorld(), before = [1, 2, 3, 4].map((k) => text(w, `02-0${k}-PLAN.md`));
  rmSync(path.join(path.resolve(w.wt, sh(w.wt, 'git', ['rev-parse', '--git-common-dir']).toString().trim()), 'gsdt-plan'), { recursive: true });
  const r = w.run(['2', '--last-look'], [], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.together.length + r.forgot.length + r.calls.length, 0, 'no AI');
  assert.match(r.out + r.err, /nobody looked at all plans together/);
  assert.match(text(w, '02-LAST-LOOK.md'), /^look: skipped$/m);
  assert.deepEqual([1, 2, 3, 4].map((k) => text(w, `02-0${k}-PLAN.md`)), before);
  assert.equal(clean(w), '');
  assert.match(w.flow(), /^step=execute$/m);
});

const logs = (w: World): Record<string, string> => ({ ...LATER, CLAUDE_CONFIG_DIR: path.join(w.stub, 'claude') });

// what nobody saw is never "nothing is left"
const lookText = (w: World): string => text(w, '02-LAST-LOOK.md');
const notWhole = (w: World, how: string): void => {
  assert.match(lookText(w), new RegExp(`^whole: ${how}$`, 'm'));
  assert.doesNotMatch(lookText(w), /Nothing serious is left/);
  assert.match(w.flow(), /^step=execute$/m, 'an extra check holds nothing up');
};
const shown = { rules: [{ rule: 'every price is whole cents', said_in: '1.1', tasks: [{ task: '2.1', words: '', why: '', fault: false }] }] };
for (const [name, readers, how] of [
  ['one reader gives no good answer twice', { together: [{ ...looked('bad', 0), out: { pairs: [], findings: [] } }, { ...looked('bad', 0), out: { pairs: [], findings: [] } }, looked('good', 0)] }, 'not looked at'],
  ['a reader is squeezed twice', { together: [looked('one', 1), looked('two', 1), looked('good', 0)] }, 'not looked at'],
  ['a rule stays without an answer', { together: two(), forgot: [{ session: 'f-1', cost: 0.1, out: shown }, { session: 'f-1', cost: 0.1, out: shown }] }, 'not looked at'],
  ['the log of a reader cannot be read', { together: [looked('one', null), looked('good', 0)] }, 'not known'],
] as [string, Any, string][]) test(`gsdt-plan --last-look: ${name}: the file holds "${how}", and never that nothing is left`, () => {
  const w = lastWorld(), r = w.run(['2', '--last-look'], [{ readers }], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  notWhole(w, how);
});

test('gsdt-plan --last-look: the first answer of a squeezed reader counts beside the one of the fresh reader', () => {
  const w = lastWorld(), r = w.run(['2', '--last-look'], [{ readers: { together: [looked('one', 1, [seam()]), looked('one-b', 0), looked('two', 0), looked('look-3', 0)] } }, mended('F460', 4, 'g2 gives 0')], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.deepEqual(r.record.together.found.map((x: Any) => x.id), ['F460']);
  assert.match(text(w, '02-04-PLAN.md'), /g2 gives 0/);
  assert.match(lookText(w), /^whole: yes$/m, 'the fresh one held all of it');
});

test('gsdt-plan --last-look: squeezed twice: what each of the two answers found counts', () => {
  const w = lastWorld(), other = seam({ one: '1: whole cents', other: '3: half cents', change: '3', what: 'plan 3 takes half cents' });
  const r = w.run(['2', '--last-look'], [{ readers: { together: [looked('one', 1, [seam()]), looked('one-b', 1, [other]), looked('two', 0), looked('look-3', 0)] } }, mended('F360', 3, 'whole cents'), mended('F460', 4, 'g2 gives 0')], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.deepEqual(r.record.together.found.map((x: Any) => x.id).sort(), ['F360', 'F460']);
  notWhole(w, 'not looked at');
});

test('gsdt-plan --last-look: squeezed, and the fresh one gives no good answer: what the first found stays', () => {
  const w = lastWorld(), bad = { ...looked('bad', 0), out: { pairs: [], findings: [] } };
  const r = w.run(['2', '--last-look'], [{ readers: { together: [looked('one', 1, [seam()]), bad, bad, looked('two', 0), looked('look-3', 0)] } }, mended('F460', 4, 'g2 gives 0')], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.deepEqual(r.record.together.found.map((x: Any) => x.id), ['F460']);
  notWhole(w, 'not looked at');
});

test('gsdt-plan --last-look: squeezed while it reads the rules: the broken rule of the first answer counts', () => {
  const w = lastWorld(), r = w.run(['2', '--last-look'], [{ readers: { together: [...two(), looked('look-3', 0)], forgot: [{ session: 'f-1', squeezed: 1, cost: 0.1, out: broke }, { session: 'f-2', squeezed: 0, cost: 0.1, out: { rules: [] } }] } }, mended('F460', 4, 'whole cents')], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(JSON.stringify(r.record.together.found), /half a cent/);
});

test('the look after a replan: what a squeezed reader found is not lost when the fresh one finds nothing', () => {
  const w = seamWorld(), r = w.run(['2', '--replan'], [SHAPED, FITS, { readers: { together: [looked('one', 1, [seam()]), looked('two', 0), looked('two', 0)] } }, mended('F460', 4, 'g2 gives 0')], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.deepEqual(r.record.together.found.map((x: Any) => x.id), ['F460']);
  assert.match(text(w, '02-04-PLAN.md'), /g2 gives 0/);
});

// a mend that is not taken: the code keeps its findings, whatever the next reader says
const HOLE = seam({ change: '3', one: '3: below', other: '4: on top', what: 'on a phone the total is out of sight' });
const SILENT = looked('look-3', 0);
test('gsdt-plan --last-look: a mend is not taken for a screen, twice, and the reader between says nothing: the owner is asked', () => {
  const { w, row } = screensWorld(), r = w.run(['2', '--last-look'], [{ readers: { together: [...two([HOLE]), SILENT] } }, row('F360'), row('F360'), row('F361'), row('F361')], logs(w)); // each is asked once to take the screen back
  assert.equal(r.rc, 0, r.err + r.out);
  assert.doesNotMatch(lookText(w), /Nothing serious is left/);
  assert.deepEqual(r.record.together.open.length, 1);
  assert.match(r.calls[2].stdin, /Mend it without a change of an agreed screen/, 'the last mend knows why the first one was not taken');
  assert.match(lookText(w), /^## L1 — plan 03\n\nwhat: on a phone the total is out of sight[^\n]*\nscreen: [^\n]*The total stands on top[^\n]*\nlost: [^\n]*out of sight[^\n]*\nowner: not asked yet$/m);
  assert.doesNotMatch(text(w, '02-03-PLAN.md'), /on top/);
  assert.match(w.flow(), /^step=last-look$/m);
});
for (const [name, bad] of [['gives no answer that can be used', [{ raw: 'no', code: 9 }]], ['fails the checks to the end', [1, 2, 3].map(() => ({ out: rev({}) }))]] as [string, Any[]][]) for (const again of [false, true]) test(`gsdt-plan --last-look: the mend ${name}, and the reader after it says nothing: the finding stays${again ? '; the last mend ends the same way: a must-have' : ''}`, () => {
  const w = lastWorld(), r = w.run(['2', '--last-look'], [lastLooks([SILENT]), ...bad, ...(again ? bad : [mended('F461', 4, 'g2 gives 0')])], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(r.together[2].stdin, /not mended: /);
  assert.match(lookText(w), /^## L1 — plan 0?4\n\nwhat: plan 4 waits for a refusal[^\n]*\nby hand: /m);
  assert.match(text(w, '02-04-PLAN.md'), /last look L1/);
  (again ? assert.doesNotMatch : assert.match)(text(w, '02-04-PLAN.md'), /g2 gives 0/);
  assert.equal(clean(w), '');
  assert.match(w.flow(), /^step=execute$/m);
  assert.doesNotMatch(states(w), /old|missing|failed/);
});
test('gsdt-plan --last-look: a mend that a later group cannot follow: with it the plans do not fit together, so the whole round is undone and its finding stays', () => {
  const w = lastWorld(), before = [2, 3].map((k) => text(w, `02-0${k}-PLAN.md`)), o = { change: '2', one: '2: gives 0', other: '1: refuses 0', what: 'plan 2 gives 0 where plan 1 refuses' };
  const t = JSON.parse(JSON.stringify(partOf(2).out.plans[0].tasks[0]).replaceAll('app/g2.py', 'app/h2.py'));
  const moved = { out: rev({ answers: [{ finding: 'F260', real: true, how: 'it is another file now', task: '2.1' }], plans: [{ ...JSON.parse(JSON.stringify(partOf(2).out.plans[0]).replaceAll('app/g2.py', 'app/h2.py')), tasks: [t] }] }) };
  const r = w.run(['2', '--last-look'], [lastLooks([SILENT], [[seam(o)]]), moved, { raw: 'no', code: 9 }, mended('F261', 2, 'g2 refuses 0')], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(r.out, /the mends are not taken, for with them the plans do not fit together/);
  assert.equal(r.calls.length, 3);
  assert.match(text(w, '02-02-PLAN.md'), /g2 refuses 0/, 'the last mend starts from the plans before that round');
  assert.doesNotMatch(text(w, '02-02-PLAN.md'), /app\/h2\.py/);
  assert.equal(text(w, '02-03-PLAN.md'), before[1]);
  assert.equal((lookText(w).match(/^## L/gm) ?? []).length, 1, 'no question is left about a change that is gone');
  assert.match(lookText(w), /^## L1 — plan 0?2\n\nwhat: plan 2 gives 0 where plan 1 refuses/m);
  assert.match(w.flow(), /^step=execute$/m);
});
test('gsdt-plan --last-look: two findings in one mend that is not taken for a screen: each is tried alone, so only the one that needs the screen is a question', () => {
  const { w, row } = screensWorld(), cents = seam({ change: '3', one: '3: half cents', other: '1: whole cents', what: 'plan 3 takes half cents' });
  const both = row('F360');
  both.out.answers.push({ finding: 'F361', real: true, how: 'whole cents', task: '3.1' });
  const r = w.run(['2', '--last-look'], [{ readers: { together: [...two([HOLE, cents]), SILENT] } }, both, both, row('F362'), row('F362'), mended('F363', 3, 'whole cents')], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.calls.length, 5);
  assert.match(text(w, '02-03-PLAN.md'), /whole cents/);
  assert.doesNotMatch(text(w, '02-03-PLAN.md'), /on top/);
  assert.match(lookText(w), /^what: on a phone[^\n]*\nscreen: /m);
  assert.match(lookText(w), /^what: plan 3 takes half cents[^\n]*\nby hand: /m);
  assert.match(w.flow(), /^step=last-look$/m);
});
for (const [name, says] of [['says that it did, but changes no screen', [{ out: rev({ answers: [{ finding: 'F360', real: true, how: 'the total is fine', task: '3.1' }], changes: [{ task: '3.1', edits: [], done: ['the total is said'] }] }) }]], ['refuses to the end', [1, 2, 3].map(() => ({ out: rev({ answers: [{ finding: 'F360', real: false, how: 'the total is fine', task: '' }] }) }))], ['gives no answer that can be used', [{ raw: 'no', code: 9 }]]] as [string, Any[]][]) test(`gsdt-plan --last-look --add, and the planner ${name}: it is not added, and the question stays`, () => {
  const { w } = screensWorld(), f = path.join(w.pd, '02-LAST-LOOK.md');
  write(f, lastLookText('02', 'done', plansHash(w.pd, '02'), [ASKED, DUTY]));
  commit(w, '2030-01-04T00:00:00Z');
  const before = lookText(w), r = w.run(['2', '--last-look', '--add', 'L1: yes, on top'], says, logs(w));
  assert.notEqual(r.rc, 0);
  assert.match(r.err, /L1 is not added/);
  assert.equal(lookText(w), before);
  assert.equal(clean(w), '');
  assert.match(w.flow(), /^step=last-look$/m);
});

const ASKED: Left = { id: 'L1', plan: '03', task: '', what: 'on a phone the total is out of sight', test: '', hand: '', screen: { lost: 'they do not see what they pay', change: 'the total stands on top', owner: '' } };
const DUTY: Left = { id: 'L2', plan: '04', task: '', what: 'plan 4 waits for a refusal', test: 'g2 of zero gives 0', hand: '' };
const keptDir = (w: World): string => path.join(path.resolve(w.wt, sh(w.wt, 'git', ['rev-parse', '--git-common-dir']).toString().trim()), 'gsdt-plan');
for (const how of ['gone', 'others']) test(`gsdt-plan --last-look --add, and the kept plans are ${how}: nothing of the look is lost, it says what it could not do, and the question stays`, () => {
  const w = lastWorld(), f = path.join(w.pd, '02-LAST-LOOK.md');
  write(f, lastLookText('02', 'done', plansHash(w.pd, '02'), [ASKED, DUTY, { ...ASKED, id: 'L3', what: 'the name is cut' }], ''));
  commit(w, '2030-01-04T00:00:00Z');
  if (how === 'gone') rmSync(keptDir(w), { recursive: true });
  else for (const x of readdirSync(keptDir(w)).filter((y) => /plan\.json$/.test(y))) write(path.join(keptDir(w), x), '{}\n');
  const before = lookText(w), r = w.run(['2', '--last-look', '--add', 'L1: yes, on top'], [], logs(w));
  assert.equal(lookText(w), before, 'every entry stays');
  assert.notEqual(r.rc, 0);
  assert.match(r.err, /L1[\s\S]*not added[\s\S]*--as-is/);
  assert.equal(r.together.length + r.calls.length, 0);
  assert.match(w.flow(), /^step=last-look$/m);
  // the owner's word to another one in the same breath is kept
  const q = w.run(['2', '--last-look', '--add', 'L1: yes, on top', '--as-is', 'L3: rare'], [], logs(w));
  assert.notEqual(q.rc, 0);
  assert.match(lookText(w), /^owner: as it is: "rare"$/m);
  assert.match(lookText(w), /^owner: not asked yet$/m);
  assert.match(lookText(w), /^## L2 — plan 04$/m);
  assert.equal(clean(w), '');
  assert.match(w.flow(), /^step=last-look$/m);
  // and "as it is" settles it, without the kept plans
  assert.equal(w.run(['2', '--last-look', '--as-is', 'L1: then so'], [], logs(w)).rc, 0);
  assert.match(w.flow(), /^step=execute$/m);
});

test('gsdt-plan --last-look: an entry that cannot be read, and no kept plans: the file is not written over, it says which one', () => {
  const w = lastWorld(), f = path.join(w.pd, '02-LAST-LOOK.md');
  write(f, lastLookText('02', 'done', plansHash(w.pd, '02'), [DUTY, { ...ASKED, screen: { ...ASKED.screen!, owner: 'as it is: "rare"' } }]).replace(/^test: .*$/m, ''));
  commit(w, '2030-01-04T00:00:00Z');
  rmSync(keptDir(w), { recursive: true });
  const before = lookText(w), r = w.run(['2', '--last-look'], [], logs(w));
  assert.notEqual(r.rc, 0);
  assert.equal(lookText(w), before);
  assert.match(r.err, /L2 cannot be read/);
});
for (const word of ['--as-is', '--add']) test(`gsdt-plan --last-look ${word}: what the look did not see stays written down`, () => {
  const { w, row } = screensWorld(), f = path.join(w.pd, '02-LAST-LOOK.md');
  write(f, lastLookText('02', 'done', plansHash(w.pd, '02'), [ASKED], 'not looked at'));
  commit(w, '2030-01-04T00:00:00Z');
  const r = w.run(['2', '--last-look', word, 'L1: on top'], word === '--add' ? [row('F360', { for: 'F360' })] : [], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(lookText(w), /^whole: not looked at$/m);
  assert.doesNotMatch(lookText(w), /Nothing serious is left/);
});

/** a phase in groups whose plans are these, reviewed and folded in: the last look is next */
const lookWorld = (ps: Any[]): World => {
  const w = wide(), r = w.run(['2', '--groups'], [split4(), ...ps], AT());
  assert.equal(r.rc, 0, r.err + r.out + (r.calls.at(-1)?.stdin.slice(0, 1500) ?? ''));
  reviewIt(w, { 'group 1': none, 'group 2': none, 'group 3': none, 'group 4': none, seams: '- **HIGH**: plan 02-04 calls g3 with a price' });
  const q = w.run(['2', '--replan'], [1, 2, 3, 4].map(() => notMine('F1')), { ...logs(w), ...AT() });
  assert.equal(q.rc, 0, q.err + q.out);
  assert.match(w.flow(), /^step=last-look$/m);
  return w;
};
const waveIn = (w: World, k: number): number => Number(/^wave: (\d+)$/m.exec(text(w, `02-0${k}-PLAN.md`))?.[1]);
test('gsdt-plan --last-look: "built last" goes by the waves, not by the numbers: plan 4 waits for plan 5', () => {
  const four = partOf(4), p = four.out.plans[0], t = p.tasks[0];
  p.depends_on = ['5'];
  four.out.plans.push({ ...p, id: '5', title: 'Before part 4', depends_on: ['3'], links: [], tasks: [{ ...t, id: '5.1', name: 'Make h5', files: [{ path: 'app/h5.py', change: 'create', what: 'h5()' }, { path: 'tests/test_h5.py', change: 'create', what: 'the examples' }], read_first: ['app/g3.py'], test_first: 'test_h5 fails: h5() does not exist yet', action: 'Add h5(cents) to app/h5.py. It takes whole cents, rounds half up and never returns less than 0.', creates: ['h5(cents)'], proves: [], hard: [], checks: JSON.parse(JSON.stringify(t.checks).replaceAll('test_g4', 'test_h5')) }] });
  const w = lookWorld([partOf(1), partOf(2), partOf(3), four]);
  assert.ok(waveIn(w, 5) < waveIn(w, 4), 'the numbers and the build order differ');
  const o = { one: '4: gives 0', other: '5: refuses 0', change: '5' };
  const r = w.run(['2', '--last-look'], [lastLooks([still(o)], [[seam(o)]]), mended('F460', 5, 'h5 gives 0'), mended('F461', 5, 'no refusal')], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(lookText(w), /^## L1 — plan 0?4$/m);
  assert.match(text(w, '02-04-PLAN.md'), /last look L1/);
  assert.doesNotMatch(text(w, '02-05-PLAN.md'), /last look L1/);
});
test('gsdt-plan --last-look: two plans of one wave: the one with the must-have waits for the other one', () => {
  const four = partOf(4, {}, { read_first: ['app/g2.py'], action: 'Add g4(cents) to app/g4.py. It calls g2(cents) first. It takes whole cents, rounds half up and never returns less than 0.' });
  Object.assign(four.out.plans[0], { depends_on: ['2'], links: [{ from: 'app/g4.py', to: 'app/g2.py', via: 'cents' }] });
  const w = lookWorld([partOf(1), partOf(2), partOf(3), four]);
  assert.equal(waveIn(w, 3), waveIn(w, 4), 'side by side');
  const r = w.run(['2', '--last-look'], [lastLooks([still({ one: '3: gives 0', other: '4: refuses 0' })], [[seam({ one: '3: gives 0', other: '4: refuses 0' })]]), mended('F460', 4, 'g3 gives 0'), mended('F461', 4, 'no refusal')], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(lookText(w), /^## L1 — plan 0?4$/m);
  assert.match(text(w, '02-04-PLAN.md'), /^depends_on: \[[^\]]*"02-03"/m);
  assert.ok(waveIn(w, 4) > waveIn(w, 3));
  assert.match(w.flow(), /^step=execute$/m);
});

for (const [name, rows] of [['other words for it', (top: Any): Any[] => [{ ...top, now: 'The total stands on top, in bold' }]], ['taken back', (top: Any): Any[] => [{ ...top, now: '' }]]] as [string, (top: Any) => Any[]][]) test(`gsdt-plan --last-look: a mend that gives a change of the screens which the owner agreed ${name}: it is not taken, and their yes stays`, () => {
  const { w, top } = screensWorld(true), r = w.run(['2', '--last-look'], [{ readers: { together: [...two([seam({ change: '3', one: '3: below', other: '4: on top', what: 'the total' })]), looked('look-3', 0)] } }, { out: rev({ screen_changes: rows(top), answers: [{ finding: 'F360', real: true, how: 'said', task: '3.1' }], changes: [{ task: '3.1', edits: [], done: ['the total is said'] }] }) }], { ...logs(w), GIT_COMMITTER_DATE: '2030-01-06T00:00:00Z' });
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(r.out, /changed an agreed screen that nobody asked for: it is not taken/);
  assert.match(text(w, '02-03-PLAN.md'), /The total stands on top/);
  assert.doesNotMatch(text(w, '02-03-PLAN.md'), /in bold/);
  assert.match(w.flow(), /^step=execute$/m, 'the owner is not asked for the screens again');
});

test('gsdt-plan --last-look: killed between the look file and the commit: it is not taken for looked at; undone, the next run lands it and pays nobody', { skip: process.platform === 'win32' }, () => {
  const w = lastWorld(), kill = path.join(path.dirname(w.wt), 'kill.cjs');
  writeFileSync(kill, `const fs = require('node:fs'), write = fs.writeFileSync;
fs.writeFileSync = (f, ...a) => { write(f, ...a); if (/-LAST-LOOK\\.md$/.test(String(f))) process.kill(process.pid, 'SIGKILL'); };
require('node:module').syncBuiltinESMExports();
`);
  const r = w.run(['2', '--last-look'], [lastLooks([looked('look-3', 0)]), mended('F460', 4, 'g2 gives 0')], { ...logs(w), NODE_OPTIONS: `--require ${kill}` });
  assert.notEqual(r.rc, 0);
  assert.notEqual(clean(w), '', 'it was killed with the files written');
  assert.match(readdirSync(w.pd).join(), /02-LAST-LOOK\.md/);
  assert.doesNotMatch(w.flow(), /^step=execute$/m, 'nothing is built from files that no commit holds');
  sh(w.wt, 'git', ['checkout', '--', '.']);
  sh(w.wt, 'git', ['clean', '-fdq', '.planning']);
  assert.match(w.flow(), /^step=last-look$/m);
  const q = w.run(['2', '--last-look'], [], logs(w));
  assert.equal(q.rc, 0, q.err + q.out);
  assert.equal(q.together.length + q.forgot.length + q.calls.length, 0, 'all of it was kept');
  assert.match(text(w, '02-04-PLAN.md'), /g2 gives 0/);
  assert.equal(clean(w), '');
  assert.match(w.flow(), /^step=execute$/m);
});

test('a squeezed reader of all plans is asked once more, in a fresh session with the whole text', () => {
  const w = seamWorld(), r = w.run(['2', '--replan'], [SHAPED, FITS, { readers: { together: [looked('one', 1), looked('two', 0)] } }], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.together.length, 2, 'once more');
  assert.equal(r.together[1].stdin, r.together[0].stdin, 'the whole text again');
  assert.doesNotMatch(JSON.stringify(r.together[1].args ?? r.together[1].argv), /resume/, 'a fresh session');
  assert.match(r.out + r.err, /the plans fit together/);
  assert.equal(r.record.together.unsure, '');
});

test('a reader of all plans that is squeezed twice: what it found counts, but the plans are not looked at, never "fit"', () => {
  const w = seamWorld(), r = w.run(['2', '--replan'], [SHAPED, FITS, { readers: { together: [looked('one', 1), looked('two', 2)] } }], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.together.length, 2, 'not a third time');
  assert.doesNotMatch(r.out + r.err, /the plans fit together/);
  assert.match(r.out + r.err, /not looked at/);
  assert.equal(r.record.together.unsure, 'not looked at');
});

test('squeezed while it looks at the mend: a fresh reader gets the whole text, the findings and the answers', () => {
  const w = seamWorld(), r = w.run(['2', '--replan'], [SHAPED, FITS, { readers: { together: [{ ...clash(), session: 'one', squeezed: 0 }, looked('one', 1), looked('two', 0)] } }, mended('F460', 4, 'g2 gives 0')], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.together.length, 3);
  assert.match(JSON.stringify(r.together[1].args ?? r.together[1].argv), /resume/);
  assert.doesNotMatch(JSON.stringify(r.together[2].args ?? r.together[2].argv), /resume/);
  for (const k of [1, 2, 3, 4]) assert.match(r.together[2].stdin, new RegExp(`===== plan 0${k} \\(group ${k}\\)`));
  assert.match(r.together[2].stdin, /F460/);
  assert.match(r.together[2].stdin, /g2 gives 0/);
  assert.equal(r.record.together.unsure, '');
});

test('no log of the reader of all plans: it is said that nobody knows, and nothing stops', () => {
  const w = seamWorld(), r = w.run(['2', '--replan'], [SHAPED, FITS, { readers: { together: [looked('one', null)] } }], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.together.length, 1);
  assert.match(r.out + r.err, /not known whether the reader held all plans to the end/);
  assert.equal(r.record.together.unsure, 'not known');
});

test('gsdt-plan --replan in groups: afterwards one reader compares all plans, and only the group it names is asked again', () => {
  const w = seamWorld();
  const r = w.run(['2', '--replan'], [SHAPED, FITS, { readers: { together: [clash()] } }, mended('F460', 4, 'g2 gives 0')], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.together.length, 2, 'the look, and the same reader once more at the mend');
  for (const k of [1, 2, 3, 4]) assert.match(r.together[0].stdin, new RegExp(`===== plan 0${k} \\(group ${k}\\)`), `plan ${k} is there whole`);
  assert.match(r.together[0].stdin, /gives 0 for 0/);
  assert.match(r.together[0].stdin, /Changed in this replan: 02\./);
  assert.equal(r.calls.length, 3);
  assert.match(r.calls[2].stdin, /You plan group 4 only/);
  assert.match(r.calls[2].stdin, /F460[^\n]*plan 4 waits for a refusal/);
  assert.equal(r.last.length, 0, 'the reader that found it looks at the mend');
  assert.match(r.together[1].stdin, /g2 gives 0/);
  assert.match(text(w, '02-04-PLAN.md'), /g2 gives 0/);
  assert.equal(r.record.together.looks, 2);
  assert.deepEqual(r.record.together.open, []);
  assert.doesNotMatch(w.flow(), /^step=(review|replan|plan)$/m);
});

test('gsdt-plan --replan in groups: what the plans still say against each other after the mend stays open, and nothing is built', () => {
  const w = seamWorld();
  const r = w.run(['2', '--replan'], [SHAPED, FITS, { readers: { together: [clash(), clash({ what: 'plan 4 still waits' })] } }, mended('F460', 4, 'something else')], LATER);
  assert.equal(r.rc, 3, r.err + r.out);
  assert.match(text(w, '02-04-PLAN.md'), /plan 4 still waits/);
  assert.match(w.flow(), /^step=replan$[\s\S]*plan 4 still waits/m);
});

test('gsdt-plan --replan in groups: no look when no plan changed, and a small remark changes nothing', () => {
  const w = reviewedGroups({ ...allGood, 'group 2': '- **HIGH**: zero is not said' });
  const no = { out: rev({ answers: [{ finding: 'F1', real: false, how: 'it stands in the action', task: '' }] }) };
  assert.equal(w.run(['2', '--replan'], [no], LATER).together.length, 0);
  const v = seamWorld(), r = v.run(['2', '--replan'], [SHAPED, FITS, { readers: { together: [clash({ kind: 'small' })] } }], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.calls.length, 2);
  assert.match(r.out, /small, not changed: plan 4 waits/);
});

test('gsdt-plan --replan in groups: a look that compared nothing or names no plan is asked once more, then the run fails and the groups are kept', () => {
  const w = seamWorld(), empty = { session: 'together-1', cost: 0.1, out: { pairs: [], findings: [] } };
  const r = w.run(['2', '--replan'], [SHAPED, FITS, { readers: { together: [empty, clash({ change: '9' })] } }], LATER);
  assert.equal(r.rc, 1);
  assert.match(r.err, /kept: group 1, 2, 3, 4 of 4[\s\S]*nobody compared the plans/);
  const q = w.run(['2', '--replan'], [], LATER);
  assert.equal(q.rc, 0, q.err + q.out);
  assert.equal(q.calls.length, 0, 'only the look is done again');
  assert.equal(q.together.length, 1);
});

test('gsdt-plan --replan in groups: a look without a good answer is asked once more in a new session, not on top of the long text it was given', () => {
  const w = seamWorld(), blank = { session: 'together-1', cost: 0.1, out: { pairs: [{ name: '', made: ' ', used: '' }], findings: [] } };
  const r = w.run(['2', '--replan'], [SHAPED, FITS, { readers: { together: [blank] } }], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.together.length, 2, 'a pair with no words is nothing compared');
  assert.ok(!r.together[1].argv.includes('--resume'), 'the first answer was no good one');
  assert.match(r.together[1].stdin, /===== plan 04/);
});

test('gsdt-plan --replan in groups: a mend after the look at all plans is told to the later groups that use it', () => {
  const w = seamWorld();
  const again = { out: rev({ answers: [{ finding: 'F260', real: true, how: 'it gives 1 for 0', task: '2.1' }], changes: [{ task: '2.1', edits: [{ field: 'action', old: 'gives 0 for 0', new: 'gives 1 for 0' }] }] }) };
  const r = w.run(['2', '--replan'], [SHAPED, FITS, { readers: { together: [clash({ change: '2' })] } }, again, mended('F351', 3, 'g3 takes 1 for 0')], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.calls.length, 4);
  assert.match(r.calls[3].stdin, /You plan group 3 only/);
  assert.match(r.calls[3].stdin, /F351[^\n]*An earlier group changed something that task 03\.1/);
  assert.match(r.calls[3].stdin, /gives 1 for 0/);
  assert.match(r.together[1].stdin, /g3 takes 1 for 0/, 'and the reader sees that change too');
  assert.match(text(w, '02-03-PLAN.md'), /g3 takes 1 for 0/);
});

test('gsdt-plan --replan in groups: the mends of that look are kept when a later step fails: the next run pays for none of them again', () => {
  const w = seamWorld(), empty = { session: 'together-1', cost: 0.1, out: { pairs: [], findings: [] } };
  const r = w.run(['2', '--replan'], [SHAPED, FITS, { readers: { together: [clash(), empty, empty] } }, mended('F460', 4, 'g2 gives 0')], LATER);
  assert.equal(r.rc, 1, r.err + r.out);
  const q = w.run(['2', '--replan'], [], LATER);
  assert.equal(q.rc, 0, q.err + q.out);
  assert.equal(q.calls.length, 0, 'no planner is asked');
  assert.equal(q.together.length, 1, 'only the look at the mend');
  assert.ok(!q.together[0].argv.includes('--resume'));
  assert.match(q.together[0].stdin, /===== plan 04[\s\S]*F460: [^\n]*plan 4 waits for a refusal[^\n]*\n {2}real, task 04\.1: g2 gives 0 is said[\s\S]*What changed:/, 'a new reader has seen no plan yet: it gets them');
  assert.match(text(w, '02-04-PLAN.md'), /g2 gives 0/);
});

test('gsdt-plan --replan in groups: with several readers each looks again only at the findings about plans that it holds', () => {
  const whole = roomForTwo(), part = { ...LATER, GSDT_PLAN_TOGETHER_CHARS: whole };
  const heard = (r: Any, from: number): Any[] => r.together.slice(from).map((c: Any) => c.stdin.includes('plan 4 waits for a refusal'));
  const holds = (c: Any): boolean => /^===== plan 02/m.test(c.stdin) && /^===== plan 04/m.test(c.stdin);
  const w = seamWorld(), dry = seamWorld().run(['2', '--replan'], [SHAPED, FITS], part), k = dry.together.length, at = dry.together.findIndex(holds);
  assert.ok(k > 1 && at >= 0);
  const good = { session: 'together-x', cost: 0.1, out: { pairs: clash().out.pairs, findings: [] } };
  const looks = Array.from({ length: k }, (_x, i) => (i === at ? { ...clash(), session: `together-${i}` } : { ...good, session: `together-${i}` }));
  const r = w.run(['2', '--replan'], [SHAPED, FITS, { readers: { together: looks } }, mended('F460', 4, 'g2 gives 0')], part);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.deepEqual(heard(r, k), looks.map((_x, i) => i === at), 'the reader that found it, no other');
  assert.ok(r.together.slice(k).every((c: Any) => /g2 gives 0/.test(c.stdin)), 'what changed goes to each');
  // the sessions are gone: new readers get the plans again, and those that hold both plans get the finding
  const v = seamWorld(), empty = { session: 'x', cost: 0.1, out: { pairs: [], findings: [] } };
  assert.equal(v.run(['2', '--replan'], [SHAPED, FITS, { readers: { together: [...looks, empty, empty] } }, mended('F460', 4, 'g2 gives 0')], part).rc, 1);
  const q = v.run(['2', '--replan'], [], part);
  assert.equal(q.rc, 0, q.err + q.out);
  assert.deepEqual(heard(q, 0), q.together.map(holds));
});

test('gsdt-plan --replan in groups: a finding about three plans, which no new reader holds together, is still looked at', () => {
  const whole = roomForTwo(), part = { ...LATER, GSDT_PLAN_TOGETHER_CHARS: whole };
  const w = seamWorld(), empty = { session: 'x', cost: 0.1, out: { pairs: [], findings: [] } }, k = 6, looks = Array.from({ length: k }, (_x, i) => (i === 0 ? { ...clash({ one: '1: a', other: '2: b' }), session: 't-0' } : { session: `t-${i}`, cost: 0.1, out: { pairs: clash().out.pairs, findings: [] } }));
  assert.equal(w.run(['2', '--replan'], [SHAPED, FITS, { readers: { together: [...looks, empty, empty] } }, mended('F460', 4, 'g2 gives 0')], part).rc, 1);
  const q = w.run(['2', '--replan'], [], part);
  assert.equal(q.rc, 0, q.err + q.out);
  const its = q.together.filter((c: Any) => c.stdin.includes('plan 4 waits for a refusal'));
  assert.ok(its.length > 0, 'somebody gets it');
  for (const c of its) assert.match(c.stdin, /^===== plan 04/m, 'with the plan that was changed for it');
});

test('gsdt-plan --replan in groups: when the groups do not fit after those mends, the next run looks again from the plans before them', () => {
  const w = wide(), last = { ...clash(), remove: 'notes.txt', out: { pairs: clash().out.pairs, findings: [] } };
  write(path.join(w.wt, 'notes.txt'), 'one\n');
  const p = w.run(['2', '--groups'], [split4(), partOf(1, { risks: [{ ...partOf(1).out.risks[0], where: 'notes.txt:1' }] }), partOf(2), partOf(3), partOf(4)]);
  assert.equal(p.rc, 0, p.err + p.out);
  rmSync(path.join(w.wt, 'notes.txt'));
  reviewIt(w, { ...allGood, 'group 2': '- **HIGH**: zero is not said' });
  write(path.join(w.wt, 'notes.txt'), 'one\n'); // not in git: when it goes, it is gone for the checks too
  const r = w.run(['2', '--replan'], [SHAPED, FITS, { readers: { together: [clash(), last] } }, mended('F460', 4, 'g2 gives 0')], LATER);
  assert.equal(r.rc, 1, r.err + r.out);
  assert.match(r.err, /the groups do not fit together:[\s\S]*no file notes\.txt/);
  write(path.join(w.wt, 'notes.txt'), 'one\n');
  const q = w.run(['2', '--replan'], [{ readers: { together: [clash()] } }, mended('F460', 4, 'another mend')], LATER);
  assert.equal(q.rc, 0, q.err + q.out);
  assert.deepEqual([q.calls.length, q.together.length], [1, 2], 'the groups are kept, the look and its mend are done again');
  assert.match(text(w, '02-04-PLAN.md'), /another mend/);
  assert.doesNotMatch(text(w, '02-04-PLAN.md'), /g2 gives 0/);
});

test('gsdt-plan --replan in groups: plans that are too long for one reader go to several, and each two plans are in one of them', () => {
  const w = seamWorld(), whole = roomForTwo();
  const r = w.run(['2', '--replan'], [SHAPED, FITS], { ...LATER, GSDT_PLAN_TOGETHER_CHARS: whole });
  assert.equal(r.rc, 0, r.err + r.out);
  assert.ok(r.together.length > 1);
  const has = r.together.map((c: Any) => [...c.stdin.matchAll(/^===== plan (\d+)/gm)].map((m: Any) => m[1]));
  for (const x of ['01', '02', '03', '04']) for (const y of ['01', '02', '03', '04']) assert.ok(has.some((h: string[]) => h.includes(x) && h.includes(y)), `${x} beside ${y}`);
  assert.match(r.together[0].stdin, /not all plans of the phase/);
  const v = seamWorld(), q = v.run(['2', '--replan'], [SHAPED, FITS], { ...LATER, GSDT_PLAN_TOGETHER_CHARS: '300' });
  assert.equal(q.rc, 1);
  assert.match(q.err, /plan 0\d is too long to stand beside another one/);
  assert.equal(q.together.length, 0, 'nothing is read in part and called read');
});

test('goneNames: a name that no plan makes any more, not an entry that only got other words', () => {
  const makes = (...creates: string[]): PlanData => good({ plans: [plan({ id: '1', tasks: [task({ id: '1.1', creates })] })] });
  const was = makes('src/trip.ts: isOlder, again() of tripScreen, the Map of last presses by person', 'ownLostPress', 'listTrips(...).today', 'src/api.ts: CostInput, tripApi.addCost, address #money-<n>', 'lib/a.dart: class Trip', 'old_sum(cents)', 'notes', 'words: the texts', 'g2(cents)');
  const now = makes('src/trip.ts: isOlder, again() of tripScreen, the Map of presses whose end is not known', 'listTrips(db)', 'src/api.ts: CostInput and addCost of tripApi', 'class Trip');
  assert.deepEqual(goneNames(was, now), ['ownLostPress', 'old_sum', 'g2'], 'no loose words: today, money, notes, words');
  assert.deepEqual(goneNames(was, was), []);
  assert.deepEqual(goneNames(makes('the type of cost', 'a new const for it', 'the class the page has', 'if(x) it waits', 'a function that (on a day) sums', 'def add_cost', 'function sum(a)'), makes('x')), ['add_cost', 'sum'], 'words of prose are no names');
});

test('goneHits: where a plan still names it, once for each plan, as a whole word', () => {
  const d = good({ plans: [
    plan({ id: '1', truths: ['nothing of it'], tasks: [task({ id: '1.1', action: 'It calls fold_sum(cents) and old_sums.' })] }),
    plan({ id: '2', tasks: [task({ id: '2.1', action: 'First this. Then it asks old_sum(cents) once.', done: ['old_sum is asked'] }), task({ id: '2.2', action: 'old_sum again' })] }),
    plan({ id: '3', tasks: [task({ id: '3.1' })] }),
  ], risks: [{ ...good().risks[0]!, id: 'R9', task: '3.1', finding: 'old_sum rounds down' }] });
  const hits = goneHits(['old_sum'], d);
  assert.deepEqual(hits.map((h) => [h.id, h.name, h.plan, h.at]), [['G1', 'old_sum', '2', 'task 2.1, action'], ['G2', 'old_sum', '3', 'risk R9']]);
  assert.match(hits[0]!.words, /Then it asks old_sum\(cents\) once\./);
  assert.equal(hits[0]!.more, 2);
});

test('goneHits: a name with its owner is found without it too, a plain word only where it is called', () => {
  const at = (action: string): number => goneHits(['tripApi.addCost', 'Trip.total'], good({ plans: [plan({ id: '1', tasks: [task({ id: '1.1', action })] })], risks: [] })).length;
  assert.deepEqual(['It calls addCost(x).', 'It calls tripApi.addCost.', 'It shows the total.', 'It asks total() once.', 'It reads Trip.total.', 'addCosts'].map(at), [1, 1, 0, 1, 1, 0]);
});

test('plansTogether: too long for one reader with everything, so one reader gets it without the proofs and tests', () => {
  const d = good({ plans: ['1', '2', '3'].map((id) => plan({ id, depends_on: [], tasks: [task({ id: `${id}.1`, proves: [{ ids: ['EX-1'], how: 'P'.repeat(900) } as Any], action: `Makes g${id}(cents).` })] })) });
  const all = (plansTogether(d, () => 1, 1e9) as Any)[0].text as string;
  assert.match(all, /PPP/);
  const short = plansTogether(d, () => 1, all.length - 1) as Any;
  assert.equal(short.length, 1);
  assert.doesNotMatch(short[0].text, /PPP|^(proves|hard|checks|test_first|done):/m);
  assert.match(short[0].text, /left out here/);
  for (const x of [/^action: Makes g2/m, /^creates: /m, /^files: /m, /^truths: /m]) assert.match(short[0].text, x);
});

// plan 3 names g2, and after the replan plan 2 makes g2_zero in its place
const RENAMED: Any = { out: rev({ answers: [{ finding: 'F1', real: true, how: 'another name', task: '2.1' }], changes: [{ task: '2.1', edits: [], creates: ['g2_zero(cents)'], drop: [{ field: 'creates', name: 'g2(cents)' }] }] }) };
const NOTHING = { pairs: clash().out.pairs, findings: [] };

test('gsdt-plan --replan in groups: a name that no plan makes any more is looked for by code, and the reader answers each place', () => {
  const w = seamWorld(), gone = (o: Any): Any => ({ session: 'together-1', cost: 0.1, out: { ...NOTHING, gone: [{ id: 'G1', fault: false, why: 'its own old word' }, { id: 'G2', fault: false, why: 'plan 2 says the new name', ...o }] } });
  const r = w.run(['2', '--replan'], [RENAMED, FITS, { readers: { together: [{ session: 'together-1', cost: 0.1, out: { ...NOTHING, gone: [{ id: 'G1', fault: false, why: 'its own old word' }] } }, gone({})] } }], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(r.together[0].stdin, /^- G2: g2 is made by no plan any more; plan 03 names it at task 03\.1, action: "[^\n]*calls g2\(cents\) first/m);
  assert.equal(r.together.length, 2, 'it left G2 out and is asked once more');
  assert.ok(r.together[1].argv.includes('--resume'));
  assert.match(r.together[1].stdin, /You left out G2\.[\s\S]*G2: g2 is made by no plan/);
  assert.doesNotMatch(r.together[1].stdin, /G1/);
  assert.doesNotMatch(r.together[1].stdin, /===== plan/, 'in its own session: the plans are there');
  // a fault goes to the group of that plan, like any other clash
  const v = seamWorld(), q = v.run(['2', '--replan'], [RENAMED, FITS, { readers: { together: [gone({ fault: true, why: 'g3 calls what is not there' })] } }, mended('F360', 3, 'g3 calls g2_zero')], LATER);
  assert.equal(q.rc, 0, q.err + q.out);
  assert.match(q.calls.at(-1).stdin, /F360[^\n]*plan 03 names g2, which no plan makes any more[^\n]*g3 calls what is not there/);
  assert.match(text(v, '02-03-PLAN.md'), /g3 calls g2_zero/);
});

test('gsdt-plan --replan in groups: what a bad answer says of such a place does not count', () => {
  const said = [{ id: 'G1', fault: false, why: 'x' }, { id: 'G2', fault: false, why: 'x' }];
  const w = seamWorld(), r = w.run(['2', '--replan'], [RENAMED, FITS, { readers: { together: [
    { session: 'together-1', cost: 0.1, out: { pairs: [], findings: [], gone: said } }, { session: 'together-2', cost: 0.1, out: { ...NOTHING, gone: [] } },
  ] } }], LATER);
  assert.equal(r.rc, 1, r.out);
  assert.match(r.err, /did not say whether G1, G2/);
});

test('gsdt-plan --replan in groups: a name that the mend after that look took away is looked for too', () => {
  const w = seamWorld(), lost: Any = { out: rev({ answers: [{ finding: 'F260', real: true, how: 'another name', task: '2.1' }], changes: [{ task: '2.1', edits: [], creates: ['g2_zero(cents)'], drop: [{ field: 'creates', name: 'g2(cents)' }] }] }) };
  const end = { session: 'together-1', cost: 0.2, out: { ...NOTHING, gone: [{ id: 'G101', fault: false, why: 'its own old word' }, { id: 'G102', fault: true, why: 'g3 calls what is not there' }] } };
  const r = w.run(['2', '--replan'], [SHAPED, FITS, { readers: { together: [clash({ change: '2' }), end] } }, lost, { out: rev({ answers: [{ finding: 'F351', real: false, how: 'g3 still gets its cents from it', task: '' }] }) }], LATER);
  assert.match(r.together[1].stdin, /^- G102: g2 is made by no plan any more; plan 03/m);
  assert.ok(r.together[1].argv.includes('--resume'));
  assert.equal(r.rc, 3, r.err + r.out);
  assert.match(r.err, /plan 03 names g2, which no plan makes any more/);
});

test('gsdt-plan --replan in groups: a reader that leaves such a place out twice did not look', () => {
  const none = { session: 'together-1', cost: 0.1, out: NOTHING };
  const w = seamWorld(), r = w.run(['2', '--replan'], [RENAMED, FITS, { readers: { together: [none, none, none, none] } }], LATER);
  assert.equal(r.rc, 1, r.out);
  assert.match(r.err, /not known whether they fit[^\n]*G1/);
});

test('planNamed: the plan that a finding says to change, only where it is surely one', () => {
  for (const [said, id] of [['4', 4], ['04', 4], ['plan 04', 4], ['04 (task 4.2)', 4], ['plan 4, task 4.1', 4], ['task 4.1', 4], ['02-04-PLAN.md', 4], ['.planning/phases/02-discounts/02-04-PLAN.md', 4], ['Plan 4 (group 3), risk R316, D-18', 4],
    ['4 or 5', 0], ['plans 4 and 5', 0], ['plan 4, task 5.1', 0], ['the later one', 0], ['', 0]] as const) assert.equal(planNamed(said), id, said);
});

test('the question to a later group says every change that this group uses, however long it is, and names the others', () => {
  const w = seamWorld(), creates = ['g2(cents)', ...Array.from({ length: 60 }, (_x, i) => `case_${i}(cents), ${'a long word about it '.repeat(9)}`)];
  const big = { out: rev({ answers: SHAPED.out.answers, changes: [{ task: '2.1', edits: [{ field: 'action', old: 'never returns less than 0', new: 'gives 0 for 0' }], creates, done: ['a new last line'] }] }) };
  const r = w.run(['2', '--replan'], [big, FITS], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(r.calls[1].stdin, /case_59\(cents\)/);
  assert.doesNotMatch(r.calls[1].stdin, /a new last line/, 'its proofs, tests and done lines are not for this group');
});

test('gsdt-plan --replan in groups: the readers of a later group are shown the earlier plans as this run left them, in files, and nothing is cut', () => {
  const w = seamWorld(), three = { out: rev({ answers: [{ finding: 'F350', real: true, how: 'g3 takes 0', task: '3.1' }], changes: [{ task: '3.1', edits: [], done: ['g3 takes 0'] }] }) };
  const r = w.run(['2', '--replan'], [SHAPED, three], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  const c = r.readers.promises.at(-1);
  assert.match(c.system, /F350: \(from the program\) An earlier group changed something that task 03\.1/);
  const file = /^- (\S+02-02-PLAN\.md)$/m.exec(c.system)?.[1] ?? '';
  assert.ok(path.isAbsolute(file) && !file.startsWith(w.wt), `not the old one in the repo: ${file}`);
  assert.doesNotMatch(c.system, /the rest is left out here/);
  assert.match(c.system, /What changed there, in what it builds:/, 'what changed is said, not only where it stands now');
  assert.match(c.system, /^  - It takes whole cents, rounds half up and never returns less than 0\.$/m, 'the old words');
  assert.match(c.system, /^  \+ It takes whole cents, rounds half up and gives 0 for 0\.$/m, 'the new words');
  // the user's own settings may let nobody read outside the project
  for (const x of [r.readers.rules, r.readers.promises, r.readers.tests].map((l: Any) => l.at(-1))) assert.equal(x.argv[x.argv.indexOf('--add-dir') + 1], path.dirname(file));
  assert.ok(!existsSync(file), 'gone after the run');
});

for (const [how, bad] of [
  ['says that it could not open', { out: { rules: [{ rule: 'r', plan: 'p', gap: '' }], findings: [], unread: ['HERE/02-02-PLAN.md'] } }],
  ['was refused', { denied: true, out: { rules: [], findings: [], unread: [] } }],
] as [string, Any][]) test(`gsdt-plan --replan in groups: a reader that ${how} a file of the run did not look`, () => {
  const w = seamWorld(), three = { out: rev({ answers: [{ finding: 'F350', real: true, how: 'g3 takes 0', task: '3.1' }], changes: [{ task: '3.1', edits: [], done: ['g3 takes 0'] }] }) };
  const r = w.run(['2', '--replan'], [SHAPED, three, { readers: { rules: [bad, bad] } }], LATER);
  assert.equal(r.rc, 1, r.err + r.out);
  assert.match(r.err, /the reader "rules" gave no usable answer[^\n]*could not open/);
});

test('changedFor: what earlier groups changed, for a group that uses one of them', () => {
  const t = (id: string, name: string, action: string, o: Any = {}): Any => task({ id, files: [{ path: `app/${name}.py`, change: 'create', what: name }], read_first: [], action, creates: [`${name}(cents)`], proves: [], ...o });
  const d = (...tasks: Any[]): PlanData => good({ plans: [plan({ id: '1', links: [], tasks })], risks: [], threats: [] });
  const was = d(t('1.1', 'round_up', 'Rounds up.'), t('1.2', 'make_mail', 'Makes a mail.'), t('1.3', 'old_sum', 'Sums.')), now = d(t('1.1', 'round_up', 'Rounds down.'), t('1.2', 'make_mail', 'Makes two mails.'));
  const mine = (action: string): PlanData => good({ plans: [plan({ id: '2', depends_on: [], links: [], tasks: [t('2.1', 'pay', action)] })], risks: [], threats: [] });
  const a = changedFor(was, now, mine('Calls round_up(cents) once.'));
  assert.match(a, /Rounds down\./);
  assert.doesNotMatch(a, /two mails/);
  assert.match(a, /Also changed, but no task of this group names what they make/);
  // one line for each: what it made and uses, before and now
  const more = d(t('1.1', 'round_up', 'Rounds down.'), t('1.2', 'make_mail', 'Makes two mails.', { creates: ['make_mail(cents, to)'] }));
  more.plans[0]!.links = [{ from: 'app/make_mail.py', to: 'app/post.py', via: 'send(mail)' }];
  const c = changedFor(was, more, mine('Calls round_up(cents) once.'));
  assert.match(c, /^- 1\.2: made make_mail\(cents\), now make_mail\(cents, to\); used nothing named, now app\/post\.py \(send\(mail\)\)$/m);
  assert.match(c, /^- 1\.3: made old_sum\(cents\), now gone$/m);
  assert.match(a, /^- 1\.2: makes make_mail\(cents\) as before; uses nothing named as before$/m);
  // a whole plan went away: what it made counts for the group that uses it
  const gone = { ...was, plans: [...was.plans, plan({ id: '3', title: 'Mails', depends_on: [], links: [], tasks: [t('3.1', 'send_mail', 'Sends a mail.')] })] };
  const b = changedFor(gone, was, mine('Calls send_mail(cents) once.'));
  assert.doesNotMatch(b, /names what they make/);
  assert.match(b, /Task 3\.1 went away:\n[^\n]*send_mail\(cents\)/);
  assert.match(changedFor(was, now, mine('Calls old_sum(cents) once.')), /^(?![\s\S]*names what they make:[^\n]*1\.3)[\s\S]*1\.3/, 'a task that went away and is used is said');
});

test('madeWhere: an entry with its file in front is known by what it makes, not by the ending of the file', () => {
  const gs = [grp(1, ['A'], { creates: ['lib/a.dart: class A'] }), grp(2, ['B'], { creates: ['lib/trip.dart: class Trip', 'app/moves.py: move_trip(db)', 'src/trips/page.ts'] })];
  const makes = (...creates: string[]): PlanData => good({ plans: [plan({ id: '1', tasks: [task({ id: '1.1', creates })] })] });
  const more = (...creates: string[]): string[] => madeWhere(gs, [makes(...creates), null])[0]!.creates.slice(1);
  assert.deepEqual(more('lib/a.dart: class A', 'lib/b.dart: takes days', 'app/x.py: other(db)', 'GET /trips (a list)', 'src/new.ts (new)', 'trips(db)'), []);
  assert.deepEqual(more('app/x.py: move_trip(db, id)', 'lib/models.dart: class Trip'), ['app/x.py: move_trip(db, id) (made here; the split had it in group 2)', 'lib/models.dart: class Trip (made here; the split had it in group 2)']);
});

test('madeWhere: the groups file says what an earlier group really makes', () => {
  const gs = [grp(1, ['A']), grp(2, ['B'], { creates: ['app/trips.py: list_trips(db)'] }), grp(3, ['C'], { creates: ['app/trips.py: change_trip(db, id, body) and move_trip(db)'] })];
  const makes = (k: number, ...creates: string[]): PlanData => good({ plans: [plan({ id: String(k), tasks: [task({ id: `${k}.1`, creates })] })] });
  const now = madeWhere(gs, [makes(1, 'g1(cents)'), makes(2, 'list_trips(db)', 'change_trip(db, id, name)', 'helper()'), makes(3, 'change_trip: takes days', 'move_trip(db)')]);
  assert.deepEqual(now[1]!.creates, ['app/trips.py: list_trips(db)', 'change_trip(db, id, name) (made here; the split had it in group 3)']);
  assert.deepEqual([now[0], now[2]], [gs[0], gs[2]]);
  assert.deepEqual(madeWhere(now, [makes(1), makes(2, 'change_trip(db, id, name)'), null]), now, 'a second time it adds nothing');
});

// ── bigger groups: the trial of 30 December 2026 (docs/plan-big-phases.md) ──

const ALL_IDS = [...FIRST, ...EXAMPLES];
/** the 100 promises in two groups, the first with `n` of them */
const twoOf = (n: number): Any[] => [grp(1, ALL_IDS.slice(0, n)), grp(2, ALL_IDS.slice(n))];
/** the plan of group k that proves these ids */
const partFor = (k: number, ids: string[]): Any => partOf(k, {}, { proves: [{ ids, by: `test_g${k}`, start: 'a price of 5000 cents', expect: `g${k}() returns 4500` }] });
const splitTurns = (r: Any): Any[] => r.record.runs.filter((x: Any) => x.role === 'groups');

test('bigger groups: the question asks for 50 to 70 ids and as few groups as that allows; the numbers hold at their edges', () => {
  const q = groupsPrompt({ n: '2', title: 'Discounts', read: ['a.md'], roadmap: 'r', items: [{ id: 'EX-1', text: 'x' }] as Any, pages: [], files: 'f' });
  assert.match(q, /About 50 to 70 ids in a group, and as few groups as that allows/);
  assert.match(q, /never more than 80/);
  assert.doesNotMatch(q, /25 to 60/);
  assert.deepEqual(bigGroups([grp(1, ALL_IDS.slice(0, 80)), grp(2, ALL_IDS.slice(80))]), []);
  assert.equal(bigGroups(twoOf(81)).length, 1);
  assert.match(bigGroups(twoOf(81))[0]!, /^group 1 has 81 ids, 80 is the most/);
  assert.deepEqual([null, 0, 40, 41, 80].map(findingsMost), [6, 6, 6, 10, 10], 'null = a phase planned in one run: as before');
  assert.deepEqual(([[null, 0], [50, 0], [51, 0], [51, 5], [51, 45], [null, 45]] as const).map(([ids, said]) => firstMinutes(ids, said)), [20, 20, 30, 5, 45, 45], 'what --timeout says goes before');
});

test('bigger groups: a group over 80 ids goes back once, and the new split is taken', () => {
  const w = wide(), r = w.run(['2', '--groups'], [split4(twoOf(90)), split4(twoOf(50)), partFor(1, ALL_IDS.slice(0, 50)), partFor(2, ALL_IDS.slice(50))]);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(splitTurns(r).length, 2);
  assert.match(r.calls[1].stdin, /group 1 has 90 ids, 80 is the most/);
  assert.deepEqual(readGroups(groupsText(w)).groups.map((g) => g.ids.length), [50, 50]);
  assert.doesNotMatch(r.out, /ids, 80 is the most/);
});

test('bigger groups: still over 80 after that one question, or no usable answer to it: it goes on with the better split and a warning', () => {
  const broken = split4([grp(1, ALL_IDS.slice(0, 40)), grp(2, ALL_IDS.slice(41))]); // one id is in no group
  const cases: [string, Any[], number, number][] = [
    ['the same again', [split4(twoOf(90)), split4(twoOf(90))], 2, 90],
    ['a little better', [split4(twoOf(95)), split4(twoOf(85))], 2, 85],
    ['worse', [split4(twoOf(85)), split4(twoOf(95))], 2, 85],
    ['no answer', [split4(twoOf(90)), { raw: 'cut' }], 2, 90],
    ['faults that stay', [split4(twoOf(90)), broken, broken, broken], 4, 90],
  ];
  for (const [name, turns, asks, n] of cases) {
    const w = wide(), r = w.run(['2', '--groups'], [...turns, partFor(1, ALL_IDS.slice(0, n)), partFor(2, ALL_IDS.slice(n))]);
    assert.equal(r.rc, 0, `${name}: ${r.err}${r.out}`);
    assert.equal(splitTurns(r).length, asks, name);
    assert.deepEqual(readGroups(groupsText(w)).groups.map((g) => g.ids.length), [n, 100 - n], name);
    assert.match(r.out, new RegExp(`⚠ group 1 has ${n} ids, 80 is the most`), name);
  }
});

test('bigger groups: a fault and a group too big at once are asked together, and the size is not asked again', () => {
  const odd = split4([grp(1, ALL_IDS.slice(0, 90)), grp(2, ALL_IDS.slice(91))]);
  const w = wide(), r = w.run(['2', '--groups'], [odd, split4(twoOf(90)), partFor(1, ALL_IDS.slice(0, 90)), partFor(2, ALL_IDS.slice(90))]);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(splitTurns(r).length, 2);
  assert.match(r.calls[1].stdin, /is in no group[\s\S]*group 1 has 90 ids|group 1 has 90 ids[\s\S]*is in no group/);
  assert.match(r.out, /⚠ group 1 has 90 ids/);
});

test('bigger groups: a phase that is split already keeps its groups, small or big', () => {
  for (const gs of [FOUR, twoOf(90)]) {
    const w = wide();
    write(path.join(w.pd, '02-GROUPS.md'), renderGroups('02', 'Discounts', gs));
    sh(w.wt, 'git', ['add', '-A']);
    sh(w.wt, 'git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'the split']);
    const r = w.run(['2'], gs.map((g) => partFor(g.nr, g.ids)));
    assert.equal(r.rc, 0, r.err + r.out);
    assert.equal(splitTurns(r).length, 0);
    assert.deepEqual(readGroups(groupsText(w)).groups.map((g) => g.ids), gs.map((g) => g.ids));
    assert.equal(/⚠ group 1 has 90 ids/.test(r.out), gs.length === 2, 'the owner hears of a big one');
  }
});

test('bigger groups: a reader of a group over 40 ids may name 10; one that names all it may is told to the owner and kept in the record', () => {
  const many = (k: number): Any => ({ session: 'tests-1', cost: 0.1, out: { proofs: [{ proof: 'x' }], findings: Array.from({ length: k }, (_x, i) => ({ what: `gap ${i}`, where: 'app/prices.py:1', severity: 'low', fix: 'test it' })) } });
  const answers = (from: number, k: number): Any[] => Array.from({ length: k }, (_x, i) => ({ finding: `F${from + i}`, real: false, how: 'the code does it already', task: '' }));
  const run = (n: number, found1: number): Any => {
    const w = wide(), one = partFor(1, ALL_IDS.slice(0, n));
    const again = { ...one, out: { ...one.out, answers: answers(1, Math.min(found1, findingsMost(n))) } };
    return w.run(['2', '--groups'], [split4(twoOf(n)), one, again, partFor(2, ALL_IDS.slice(n)), { readers: { tests: [many(found1)] } }]);
  };
  const full = run(60, 12);
  assert.equal(full.rc, 0, full.err + full.out);
  for (const k of KINDS) assert.match(full.readers[k][0].stdin, /at most 10\b/);
  assert.equal(full.record.critic.length, 10, 'ten are kept');
  assert.match(full.out, /the reader of tests named 10 finding\(s\), all that it may: there may be more/);
  assert.match(full.out.slice(full.out.indexOf('Group 2 of 2')), /⚠ group 1, tests[^\n]*there may be more/, 'said again at the end');
  assert.deepEqual(full.record.at_the_limit, [{ group: 1, reader: 'tests', look: 1, named: 10 }]);
  const room = run(60, 9);
  assert.equal(room.rc, 0, room.err + room.out);
  assert.doesNotMatch(room.out, /there may be more/);
  assert.deepEqual(room.record.at_the_limit, []);
  // a small group, and a phase planned in one run: 6, as before
  assert.match(run(40, 1).readers.tests[0].stdin, /at most 6\b/);
});

test('bigger groups: the first turn of a group over 50 ids gets 30 minutes; all else, and what --timeout says, stays', () => {
  const w = wide(), r = w.run(['2', '--groups'], [split4(twoOf(51)), partFor(1, ALL_IDS.slice(0, 51)), partFor(2, ALL_IDS.slice(51))]);
  assert.equal(r.rc, 0, r.err + r.out);
  const most = (x: Any): number[] => x.record.runs.filter((y: Any) => y.role === 'planner').map((y: Any) => y.minutes_most);
  assert.deepEqual(most(r), [30, 20]);
  assert.deepEqual([...new Set(r.record.runs.filter((x: Any) => x.role !== 'planner').map((x: Any) => x.minutes_most))], [20]);
  const v = wide(), q = v.run(['2', '--groups', '--timeout', '7'], [split4(twoOf(51)), partFor(1, ALL_IDS.slice(0, 51)), partFor(2, ALL_IDS.slice(51))]);
  assert.deepEqual(most(q), [7, 7]);
});

test('bigger groups: nobody answered the question about the size (out of time, a usage limit): it stops, saves no split, and the next run asks again', () => {
  for (const [name, turn, extra] of [
    ['out of time', { sleep: 60_000 }, ['--timeout', '0.05']],
    ['a usage limit', { raw: "Claude usage limit reached. Your limit will reset at 7pm.", code: 1 }, []],
  ] as [string, Any, string[]][]) {
    const w = wide(), r = w.run(['2', '--groups', ...extra], [split4(twoOf(90)), turn]);
    assert.equal(r.rc, 1, `${name}: ${r.out}`);
    assert.match(r.err, /no plan for phase 2/, name);
    assert.match(r.err, /group 1 has 90 ids[\s\S]*run gsdt-plan 2 --groups again/, name);
    assert.equal(existsSync(path.join(w.pd, '02-GROUPS.md')), false, name);
    assert.equal(clean(w), '', name);
    const q = w.run(['2', '--groups'], [split4(twoOf(50)), partFor(1, ALL_IDS.slice(0, 50)), partFor(2, ALL_IDS.slice(50))]);
    assert.equal(q.rc, 0, `${name}: ${q.err}${q.out}`);
    assert.deepEqual(readGroups(groupsText(w)).groups.map((g) => g.ids.length), [50, 50], name);
  }
});

test('bigger groups: a run that goes on where another one stopped still names the readers at their limit of the groups that are kept', () => {
  const w = wide(), one = partFor(1, ALL_IDS.slice(0, 50)), bad = partOf(2, {}, { done: [] });
  const six = { session: 'tests-1', cost: 0.1, out: { proofs: [{ proof: 'x' }], findings: Array.from({ length: 10 }, (_x, i) => ({ what: `gap ${i}`, where: 'app/prices.py:1', severity: 'low', fix: 'test it' })) } };
  const again = { ...one, out: { ...one.out, answers: six.out.findings.map((_x, i) => ({ finding: `F${i + 1}`, real: false, how: 'the code does it already', task: '' })) } };
  const r = w.run(['2', '--groups'], [split4(twoOf(50)), one, again, bad, bad, bad, { readers: { tests: [six] } }]);
  assert.equal(r.rc, 1);
  assert.match(r.err, /kept: group 1 of 2/);
  const q = w.run(['2'], [partFor(2, ALL_IDS.slice(50))]);
  assert.equal(q.rc, 0, q.err + q.out);
  assert.deepEqual(q.record.at_the_limit, [{ group: 1, reader: 'tests', look: 1, named: 10 }]);
  assert.match(q.out, /⚠ group 1, tests[^\n]*there may be more/);
});

test('bigger groups: a replan names a group over 80 too', () => {
  const w = wide(), r = w.run(['2', '--groups'], [split4(twoOf(90)), split4(twoOf(90)), partFor(1, ALL_IDS.slice(0, 90)), partFor(2, ALL_IDS.slice(90))]);
  assert.equal(r.rc, 0, r.err + r.out);
  reviewIt(w, { 'group 1, round 1 of 2': '- **HIGH**: zero is not tested', 'group 1, round 2 of 2': none, 'group 2': none, seams: none });
  const q = w.run(['2', '--replan'], [notMine('F1')], LATER);
  assert.equal(q.rc, 0, q.err + q.out);
  assert.match(q.out, /⚠ group 1 has 90 ids, 80 is the most/);
});

// ── a new change of the agreed screens that nobody asked for (left as the screens say) ──

/** a finding of a reader that is not serious */
const mild = (reader: string, what: string, severity = 'medium'): Any => { const f = found(reader, what); f.out.findings[0].severity = severity; return f; };
/** an answer to readers that changes a screen, and the one after it that takes the change back */
const newRow = (f: string, o: Any = {}): Any => ({ cost: 0.2, out: { ...smallFix({ assumptions: [], screen_changes: [change()], answers: [{ finding: f, real: true, how: 'Save waits now', task: '1.1' }], ...o }), tasks: [uiTask({ proves: [...task().proves, proof({ ids: [...UI_IDS, 'T1'] })], done: ['Save waits'] })] } });
const leftIt = (f: string): Any => ({ cost: 0.1, out: { ...smallFix({ assumptions: [], screen_changes: [change({ now: '' })], answers: [{ finding: f, real: false, how: 'left for the owner: two quick presses save twice', task: '' }] }), tasks: [uiTask({ proves: [...task().proves, proof({ ids: [...UI_IDS, 'T1'] })] })] } });
const LEDGER_FILE = (w: World): string => { const f = path.join(w.pd, '02-PLAN-LEDGER.md'); return existsSync(f) ? readFileSync(f, 'utf8') : ''; };

test('gsdt-plan: a reader\'s mend that changes an agreed screen goes back once, and the hole is left for the owner', () => {
  const w = agreedScreens();
  const r = w.run(['2'], [{ out: agreedPlan() }, { readers: { promises: [mild('promises', 'two quick presses save twice')] } }, newRow('F1'), leftIt('F1')]);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.calls.filter((c: Any) => /nobody asked for this change[\s\S]*The keyboard never waits/.test(c.stdin)).length, 1, 'once');
  assert.equal(r.readers.promises.filter((c: Any) => /two quick presses save twice[\s\S]*That hole stays as the agreed screens have it/.test(c.stdin)).length, 1, 'the reader who found it judges that it is left');
  assert.doesNotMatch(readFileSync(path.join(w.pd, '02-01-PLAN.md'), 'utf8'), /half a second/);
  assert.match(LEDGER_FILE(w), /^- L1 \(plan 01\): two quick presses save twice — agreed: "The keyboard never waits"$/m);
  assert.doesNotMatch(LEDGER_FILE(w), /^- F\d+:/m, 'never the form of an open fault');
  assert.deepEqual(planOpen(w.pd, '02'), [], 'no open fault');
  assert.equal(clean(w), '');
});

test('gsdt-plan: a serious finding can never be left for the owner', () => {
  const w = agreedScreens();
  const r = w.run(['2'], [{ out: agreedPlan() }, { readers: { promises: [found('promises', 'a saved price is lost')] } }, newRow('F1'), leftIt('F1'), newRow('F1')]);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.calls.filter((c: Any) => /F1[^\n]*cannot be left for the owner/.test(c.stdin)).length, 1);
  assert.doesNotMatch(LEDGER_FILE(w), /^- L1/m);
  assert.match(readFileSync(path.join(w.pd, '02-01-PLAN.md'), 'utf8'), /half a second[^\n]*nobody asked for it/, 'it stays, and is marked');
});

const backTo = (r: Any): number => r.calls.filter((c: Any) => /nobody asked for (this|these) change/.test(c.stdin)).length;
const rowFor = (who: string, o: Any = {}): Any => newRow('F1', { screen_changes: [change({ for: who })], ...o });

test('gsdt-plan: a change of the screens that comes back stays, is marked for the owner, and is not asked about a third time', () => {
  const w = agreedScreens(), twice = newRow('F2');
  twice.out.tasks[0].done = ['Save waits, and the price is kept'];
  const r = w.run(['2'], [{ out: agreedPlan() }, { readers: { promises: [mild('promises', 'two quick presses save twice'), found('promises', 'a price is still lost')] } }, newRow('F1'), newRow('F1'), twice]);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(backTo(r), 1);
  assert.equal(r.calls.length, 4);
  assert.match(readFileSync(path.join(w.pd, '02-01-PLAN.md'), 'utf8'), /half a second[^\n]*\| nobody asked for it \|/);
  assert.equal(LEDGER_FILE(w), '', 'nothing is left: no list');
});

test('gsdt-plan --replan: what the owner or the foreman said yes to is never sent back; a finding without a word is', () => {
  for (const [flag, times] of [['--owner', 0], ['--foreman', 0], ['', 1]] as const) {
    const w = reviewedScreens();
    const r = w.run(['2', '--replan', ...(flag === '' ? [] : [flag, 'F1: yes, make it wait'])], [rowFor('F1'), ...(times === 1 ? [rowFor('')] : []), noFinding], LATER);
    assert.equal(r.rc, 0, r.err + r.out);
    assert.equal(backTo(r), times, flag);
    assert.equal(/nobody asked for it/.test(readFileSync(path.join(w.pd, '02-01-PLAN.md'), 'utf8')), times === 1, flag);
    assert.match(w.flow(), /^step=ui-agree$/m, 'the owner is asked about the change, as always');
  }
});

test('gsdt-plan --replan: a change that only says more is no new one', () => {
  const w = agreedScreens();
  assert.equal(w.run(['2'], [{ out: agreedPlan({ screen_changes: [change()] }) }, noFinding]).rc, 0);
  write(path.join(w.pd, '02-REVIEWS.md'), `---\nphase: 2\nreviewers: [codex]\n---\n\n## Codex Review\n\n- **MEDIUM**: also on a phone\n\n${'The review reads the code and says what it found there. '.repeat(6)}\n`);
  sh(w.wt, 'git', ['add', '-A']);
  spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'review'], { cwd: w.wt, env: { ...process.env, GIT_COMMITTER_DATE: '2030-01-01T00:00:00Z' } });
  const r = w.run(['2', '--replan'], [rowFor('', { screen_changes: [change({ now: 'Save does nothing for half a second after the message, also on a phone', for: '' })] }), noFinding], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(backTo(r), 0);
  assert.doesNotMatch(readFileSync(path.join(w.pd, '02-01-PLAN.md'), 'utf8'), /nobody asked/);
});

test('a hole that a replan leaves: the last reader looks at it, the build waits for nothing, the owner sees it and may have it added', () => {
  const w = reviewedScreens();
  const r = w.run(['2', '--replan'], [rowFor(''), leftIt('F1')], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.last.length, 1, 'the plan is as it was, and a reader looks at the hole all the same');
  assert.match(r.last[0].stdin, /two quick presses save twice[\s\S]*That hole stays as the agreed screens have it/);
  assert.deepEqual(r.record.left_as_agreed.map((x: Any) => x.finding), ['F1']);
  assert.match(w.flow(), /^step=execute$/m, 'no stop for the list');
  assert.match(w.flow(), /^note=.*left as the agreed screens say: L1: two quick presses save twice.*needs no answer/m);
  // the words of the owner go the way of every no to a screen
  const ui = (...x: string[]): Any => { const u = spawnSync('node', [path.join(PKG, 'src/launch.mjs'), 'ui', ...x], { cwd: w.wt, encoding: 'utf8' }); return { rc: u.status ?? 1, words: u.stdout + u.stderr }; };
  assert.notEqual(ui('agree', '2', '--no', 'the owner: add L7').rc, 0, 'a number that is not on the list');
  const no = ui('agree', '2', '--no', 'the owner: add L1, please');
  assert.equal(no.rc, 0, no.words);
  sh(w.wt, 'git', ['add', '-A']);
  spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'no'], { cwd: w.wt, env: { ...process.env, GIT_COMMITTER_DATE: '2030-01-04T00:00:00Z' } });
  assert.match(w.flow(), /^step=replan$/m);
  const does = newRow('F201', { screen_changes: [change({ for: 'F201' })] });
  const again = w.run(['2', '--replan'], [does, noFinding], AFTER_NO);
  assert.equal(again.rc, 0, again.err + again.out);
  assert.match(again.calls[0].stdin, /F201[^\n]*add L1, please \[the program: L1 is a hole[^\n]*two quick presses save twice/);
  assert.doesNotMatch(LEDGER_FILE(w), /Owner[^\n]*the program/, 'never written as the owner\'s words');
  assert.equal(backTo(again), 0);
  assert.match(w.flow(), /^step=ui-agree$/m);
  assert.doesNotMatch(LEDGER_FILE(w), /^- L1/m, 'it is in the plan now');
});

test('a hole that its reader calls serious is no hole for the list: it is mended, or stays an open fault', () => {
  const w = reviewedScreens();
  const wrong = lastSays('open', 'F1: the second save takes the first one away');
  const r = w.run(['2', '--replan'], [rowFor(''), leftIt('F1'), rowFor('', { answers: [{ finding: 'F2', real: true, how: 'Save waits', task: '1.1' }] }), { readers: { last: [wrong] } }], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(readFileSync(path.join(w.pd, '02-01-PLAN.md'), 'utf8'), /half a second[^\n]*nobody asked for it/);
  assert.doesNotMatch(LEDGER_FILE(w), /^- L1/m);
  const v = reviewedScreens(), mended = uiTask({ proves: [...task().proves, proof({ ids: [...UI_IDS, 'T1'] })], done: ['a save is kept'] });
  const s = v.run(['2', '--replan'], [rowFor(''), leftIt('F1'), { out: { ...smallFix({ answers: [{ finding: 'F2', real: true, how: 'it is kept', task: '1.1' }] }), tasks: [mended] } }, { readers: { last: [wrong, wrong] } }], LATER);
  assert.equal(s.rc, 3, s.err + s.out);
  assert.equal(planOpen(v.pd, '02').length, 1, 'it holds up the build');
  assert.doesNotMatch(LEDGER_FILE(v), /^- L1/m);
});

test('gsdt-plan: a reader who calls a left hole serious is not waved away by the planner: a fresh reader decides', () => {
  const w = agreedScreens(), no: Any = { cost: 0.1, out: smallFix({ assumptions: [], answers: [{ finding: 'F2', real: false, how: 'the second save is the same one', task: '' }] }) };
  const says = (...last: Any[]): Any => ({ readers: { promises: [mild('promises', 'two quick presses save twice'), mild('promises', 'F1: the first save is lost by it')], last } });
  const r = w.run(['2'], [{ out: agreedPlan() }, says(), newRow('F1'), leftIt('F1'), no]);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.last.length, 1, 'the plan is as it was, and the two do not agree');
  assert.match(r.last[0].stdin, /F1: two quick presses save twice[\s\S]*F2: F1: the first save is lost by it[\s\S]*not real: the second save is the same one/);
  assert.match(LEDGER_FILE(w), /^- L1 /m, 'the fresh reader finds nothing serious: it stays on the list');
  const v = agreedScreens(), again = { ...no, out: { ...no.out, answers: [{ ...no.out.answers[0], finding: 'F3' }] } };
  const s = v.run(['2'], [{ out: agreedPlan() }, says(lastSays('open', 'F1: the first save is lost'), lastSays('open', 'F1: the first save is lost')), newRow('F1'), leftIt('F1'), no, again]);
  assert.equal(s.rc, 0, s.err + s.out);
  assert.equal(planOpen(v.pd, '02').length, 1, 'an open fault holds up the build');
  assert.doesNotMatch(LEDGER_FILE(v), /^- L1 /m);
});

const lastAgain = (f: string): Any[] => [lastSays('open', `${f} is still there`), lastSays('open', `${f} is still there`)];

test('a serious finding that the planner drops after the send-back is judged by a reader, also when the plan is as it was', () => {
  const back = leftIt('F1');
  back.out.answers[0].how = 'the agreed screens say otherwise';
  // of the review, in a replan: the reader says it stands, so it is an open fault
  const w = reviewedScreens('- **HIGH**: a saved price is lost'), r = w.run(['2', '--replan'], [rowFor(''), back, refuses('F2'), { readers: { last: lastAgain('F1') } }], LATER);
  assert.equal(r.rc, 3, r.err + r.out);
  assert.match(r.last[0].stdin, /F1: a saved price is lost[\s\S]*not real: the agreed screens say otherwise/);
  assert.equal(planOpen(w.pd, '02').length, 1);
  // of a reader, in a first plan; and one that is refused at once, with no send-back at all
  for (const turns of [[newRow('F1'), back], [refuses('F1')]]) {
    const v = agreedScreens(), s = v.run(['2'], [{ out: agreedPlan() }, { readers: { promises: [found('promises', 'a saved price is lost')] } }, ...turns]);
    assert.equal(s.rc, 0, s.err + s.out);
    assert.equal(s.last.length, 1);
    assert.match(s.last[0].stdin, /F1: a saved price is lost[\s\S]*not real: the agreed screens say otherwise/);
  }
});

test('a serious finding cannot ride on a small one that is left for the owner', () => {
  const both = found('promises', 'two quick presses save twice', 'a saved price is lost');
  both.out.findings[0].severity = 'low';
  const row = newRow('F1'), ride = leftIt('F1');
  row.out.answers.push({ finding: 'F2', real: true, how: 'Save waits now', task: '1.1' });
  ride.out.answers.push({ finding: 'F2', real: false, how: 'the same as F1: it is left for the owner as well', task: '' });
  const w = agreedScreens(), r = w.run(['2'], [{ out: agreedPlan() }, { readers: { promises: [both] } }, row, ride, refuses('F2', 'the price is written before it is shown')]);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(r.calls.at(-1).stdin, /finding F2 points to F1, which is left for the owner, and F2 cannot be/);
  assert.match(r.readers.promises[1].stdin, /F2: a saved price is lost[^\n]*\n\s+not real: the price is written before it is shown/, 'the reader who found it judges the refusal');
});

test('every hole that is left has its line, also when a change beside it is kept', () => {
  const w = agreedScreens(), two = mild('promises', 'two quick presses save twice'), other = { task: '1.1', was: 'The price stands alone', now: 'The old price stands beside it' };
  two.out.findings.push({ ...two.out.findings[0], what: 'the old price is shown as the new one' });
  const row = newRow('F1', { screen_changes: [change(), other], answers: ['F1', 'F2'].map((finding) => ({ finding, real: true, how: 'done', task: '1.1' })) });
  const back = newRow('F1', { screen_changes: [change({ now: '' }), other], answers: [{ finding: 'F1', real: false, how: 'left for the owner: two quick presses save twice', task: '' }] });
  const r = w.run(['2'], [{ out: agreedPlan() }, { readers: { promises: [two] } }, row, back]);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(LEDGER_FILE(w), /^- L1 \(plan 01\): two quick presses save twice/m);
  assert.match(r.calls.at(-1).stdin, /its entry in screen_changes again with an empty now \(an empty list changes nothing\)/);
});

test('leftList: a mention hides no hole, "leave L1" does; built is gone; no number comes twice', () => {
  const row = change(), hole = (how: string, was = row.was): Any => ({ finding: 'F1', how, rows: [{ ...row, was }] });
  const one = leftList('', '02', [hole('it saves twice'), hole('no word', 'No word is shown')], [], [], true), lines = (t: string): string[] => t.split('\n').filter((l) => l.startsWith('- L'));
  assert.equal(lines(one).length, 2);
  assert.deepEqual(lines(leftList(one, '02', [], [], ['F3: yes, but L1 can wait; do not leave L2'], true)), lines(one), 'a mere mention');
  assert.deepEqual(lines(leftList(one, '02', [], [row], [], true)), lines(one), 'another plan changes the same sentence, and nobody named it');
  assert.match(leftList(one, '02', [], [], ['leave L1'], true), /^- L1 .* — the owner said: "leave L1"$/m);
  const built = leftList(one, '02', [], [row, { ...row, was: 'No word is shown' }], ['add L1 and L2'], true);
  assert.deepEqual(lines(built), []);
  assert.match(lines(leftList(built, '02', [hole('a new one')], [], [], true))[0]!, /^- L3 /);
  assert.match(lines(leftList(one, '02', [hole('a new one')], [], [], false)).join(), /^- L3 [^,]*$/, 'a first plan made anew');
});

test('gsdt-plan --replan in groups: a serious point that every group refuses is judged once, in the last of them', () => {
  const w = wide();
  assert.equal(w.run(['2', '--groups'], [split4(), partOf(1), partOf(2), partOf(3), partOf(4)]).rc, 0);
  reviewIt(w, { 'group 1': none, 'group 2': none, 'group 3': none, 'group 4': none, seams: '- **HIGH**: plan 02-04 calls g3 with a price' });
  const r = w.run(['2', '--replan'], [1, 2, 3, 4].map(() => notMine('F1')), LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.last.length, 1);
  assert.match(r.last[0].stdin, /plan 02-04 calls g3 with a price/);
});

test('gsdt-plan --replan in groups: the reader of the last group sees what every group said of a serious point; one that nobody takes stays open', () => {
  const w = wide(), says = (how: string): Any => ({ out: rev({ answers: [{ finding: 'F1', real: false, how, task: '' }] }) });
  assert.equal(w.run(['2', '--groups'], [split4(), partOf(1), partOf(2), partOf(3), partOf(4)]).rc, 0);
  reviewIt(w, { 'group 1': none, 'group 2': none, 'group 3': none, 'group 4': none, seams: '- **HIGH**: plan 02-04 calls g3 with a price' });
  // a run that ends after group 2 and goes on: what the first groups said is still there
  assert.equal(w.run(['2', '--replan'], [says('the agreed screens say otherwise'), says('another group: it is for group 1')], LATER).rc, 1);
  const r = w.run(['2', '--replan'], [3, 4].map(() => says('another group: it is for group 1')), LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.last.length, 1);
  assert.match(r.last[0].stdin, /group 1 said: not real: the agreed screens say otherwise[\s\S]*02-01-PLAN\.md/);
  const v = wide();
  assert.equal(v.run(['2', '--groups'], [split4(), partOf(1), partOf(2), partOf(3), partOf(4)]).rc, 0);
  reviewIt(v, { 'group 1': none, 'group 2': none, 'group 3': none, 'group 4': none, seams: '- **HIGH**: plan 02-04 calls g3 with a price' });
  const s = v.run(['2', '--replan'], [1, 2, 3, 4].map(() => says('another group: not mine')), LATER);
  assert.equal(s.rc, 3, s.err + s.out);
  assert.match(planOpen(v.pd, '02').map((x) => x.text).join(), /02-04 calls g3/);
});

test('gsdt-plan --replan in groups: a small point that every group gives to another one holds nothing: it is said, and stands in the ledger', () => {
  const w = wide();
  assert.equal(w.run(['2', '--groups'], [split4(), partOf(1), partOf(2), partOf(3), partOf(4)]).rc, 0);
  reviewIt(w, { 'group 1': none, 'group 2': none, 'group 3': none, 'group 4': none, seams: '- **LOW**: plan 02-04 calls g3 with a price' });
  const r = w.run(['2', '--replan'], [1, 2, 3, 4].map(() => ({ out: rev({ answers: [{ finding: 'F1', real: false, how: 'another group: not mine', task: '' }] }) })), LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.last.length, 0, 'no reader for a small one');
  assert.deepEqual(planOpen(w.pd, '02'), []);
  assert.equal(r.out.split('\n').filter((l) => /F1 \(low\).*every group.*another/i.test(l)).length, 1, r.out);
  assert.match(LEDGER_FILE(w), /F1[^\n]*another group: not mine/);
});

test('a row of the agreed screens is not lost because an answer leaves it out', () => {
  const other = { task: '1.1', was: 'The price stands alone', now: 'The old price stands beside it' }, w = agreedScreens();
  const r = w.run(['2'], [{ out: agreedPlan({ screen_changes: [other] }) }, { readers: { promises: [mild('promises', 'two quick presses save twice')] } }, newRow('F1', { screen_changes: [other, change()] }), leftIt('F1')]);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(readFileSync(path.join(w.pd, '02-01-PLAN.md'), 'utf8'), /The price stands alone \| The old price stands beside it/);
  // elsewhere: only when the task that builds it is another one now
  const was = arrange(good({ screen_changes: [other] })).data, t2 = change({ task: '1.1' });
  assert.equal(mergePlan(was, rev({ screen_changes: [t2] })).screen_changes?.length, 2);
  assert.equal(mergePlan(was, rev({ screen_changes: [t2], tasks: [task({ done: ['another one'] })] })).screen_changes?.length, 1);
});

// ── more than one mend at the end of a replan ──

/** a replan whose last looks find these numbers of serious faults, one after the other; every fault gets an answer */
const lastFinds = (...n: number[]): Any[] => {
  let id = 3; // F2 and F3 are of the readers
  const say = (fs: string[], x: string): Any => ({ out: rev({ answers: fs.map((finding) => ({ finding, real: true, how: 'done', task: '1.1' })), changes: [{ task: '1.1', done: [`${x} counts`] }] }) });
  const looks = n.map((k, i) => { const l = lastSays('fault'); l.out.findings = Array.from({ length: k }, (_, j) => ({ ...l.out.findings[0], what: `look ${i + 1} fault ${j + 1}` })); return l; });
  return [mend(), { readers: { rules: [found('rules', 'one'), found('rules', 'two')], last: looks } }, say(['F2'], 'a'), say(['F3'], 'b'), ...n.map((k, i) => say(Array.from({ length: k }, () => `F${++id}`), `look ${i + 1}`))];
};
/** the last looks of a run, the mends after the first of them, and whether each mend look was told that it is the last */
const atTheEnd = (r: Any): Any => ({ rc: r.rc, looks: r.last.length, mends: r.calls.length - 3, final: r.last.slice(1).map((c: Any) => /This is the last look: nothing is changed after it/.test(c.stdin)), open: r.record.last_look.open.length });

test('gsdt-plan --replan: while the serious faults get fewer the planner may mend twice more, each mend with its look', () => {
  const run = (...n: number[]): Any => { const w = reviewedTwo(), r = w.run(['2', '--replan'], lastFinds(...n), LATER); return { ...atTheEnd(r), left: planOpen(w.pd, '02').map((x) => x.text) }; };
  assert.deepEqual(run(2, 1, 0), { rc: 0, looks: 3, mends: 2, final: [false, false], open: 0, left: [] });
  const stuck = run(2, 2, 0);
  assert.deepEqual({ ...stuck, left: stuck.left.length }, { rc: 3, looks: 2, mends: 1, final: [false], open: 2, left: 2 }, 'not fewer: it stops, and both stay open');
  assert.match(stuck.left[0], /look 2 fault 1/);
  const most = run(4, 3, 2, 1, 0);
  assert.deepEqual({ ...most, left: most.left.length }, { rc: 3, looks: 4, mends: 3, final: [false, false, true], open: 1, left: 1 }, 'three mends in all');
});

test('gsdt-plan: a first plan has the one mend it had, for a review comes after it', () => {
  const w = world(), done = (f: string[], x: string): Any => ({ out: { ...good({ plans: [], risks: [], threats: [], answers: f.map((finding) => ({ finding, real: true, how: 'done', task: '1.1' })) }), tasks: [task({ done: [`${x} counts`] })], drop_plans: [], drop_tasks: [] } });
  const two = lastSays('fault', 'one');
  two.out.findings.push({ ...two.out.findings[0], what: 'two' });
  const r = w.run(['2'], [{ out: good() }, { readers: { rules: [found('rules', 'one'), found('rules', 'two')], last: [two, lastSays('fault', 'still one')] } }, done(['F1'], 'a'), done(['F2'], 'b'), done(['F3', 'F4'], 'c')]);
  assert.deepEqual(atTheEnd(r), { rc: 0, looks: 2, mends: 1, final: [true], open: 1 });
});

const ADDS = (w: World): void => {
  write(path.join(w.pd, '02-LAST-LOOK.md'), lastLookText('02', 'done', plansHash(w.pd, '02'), [ASKED, { ...ASKED, id: 'L2', what: 'a failed save closes the window' }]));
  commit(w, '2030-01-04T00:00:00Z');
};
// what the planner sends for the second one, after the first one wrote its change: [what it is, its answer, added?]
const SECOND: [string, (row: (f: string, o?: Any) => Any, top: Any) => Any, boolean][] = [
  ['no change, and a word about it', () => mended('F361', 3, 'the save'), false],
  ['the first one\'s change again, still for the first one', (row) => { const m = mended('F361', 3, 'the save'); return { out: { ...m.out, screen_changes: row('F360', { for: 'F360' }).out.screen_changes } }; }, false],
  ['the first one\'s change taken back', (row) => { const m = mended('F361', 3, 'the save'); return { out: { ...m.out, screen_changes: row('F361', { for: 'F361', now: '' }).out.screen_changes } }; }, false],
  ['the first one\'s change again, for itself', (_row, top) => ({ out: rev({ screen_changes: [{ ...top, for: 'F361' }], answers: [{ finding: 'F361', real: true, how: 'the plan has it', task: '3.1' }] }) }), true],
];
for (const [what, second, added] of SECOND) test(`gsdt-plan --last-look: two --add in one group, each alone; the second sends ${what}: ${added ? 'added' : 'not added'}`, () => {
  const { w, row, top } = screensWorld();
  ADDS(w);
  const plans = (): string => plansHash(w.pd, '02');
  const before = lookText(w), was = plans(), r = w.run(['2', '--last-look', '--add', 'L1: yes', '--add', 'L2: yes'], [row('F360', { for: 'F360' }), second(row, top)], logs(w));
  assert.equal(r.calls.length, 2, 'each alone');
  if (added) {
    assert.equal(r.rc, 0, r.err + r.out);
    return assert.doesNotMatch(lookText(w), /^## L/m);
  }
  assert.notEqual(r.rc, 0);
  assert.match(r.err, /L2 is not added/);
  assert.equal(lookText(w), before);
  assert.equal(plans(), was, 'nothing of the first one is written either');
});
test('gsdt-plan --last-look: a screen that was sent back, and then "not real": the owner is asked, whatever the reader says', () => {
  const { w, row } = screensWorld(), no = (f: string, o: Any = {}): Any => ({ out: rev({ answers: [{ finding: f, real: false, how: 'it cannot be mended here', task: '' }], ...o }) });
  const back = no('F360', { screen_changes: [{ task: '3.1', was: 'The total stands below', now: '' }] });
  const r = w.run(['2', '--last-look'], [{ readers: { together: [...two([HOLE]), SILENT] } }, row('F360'), back, no('F361')], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(lookText(w), /^what: on a phone[^\n]*\nscreen: [^\n]*stands on top/m);
  assert.match(w.flow(), /^step=last-look$/m);
});
test('gsdt-plan --last-look: the same --add and --as-is once more after a stop: what is written down already is no fault, other words are', () => {
  const { w, row } = screensWorld();
  ADDS(w);
  const again = (asIs: string, ...out: Any[]): Any => w.run(['2', '--last-look', '--add', 'L1: yes', '--as-is', `L2: ${asIs}`], out, logs(w));
  const stop = again('fine for now', mended('F360', 3, 'the total'));
  assert.notEqual(stop.rc, 0);
  assert.match(stop.err, /L1 is not added/);
  const other = again('something else', row('F360', { for: 'F360' }));
  assert.notEqual(other.rc, 0);
  assert.match(other.err, /asks nothing about L2/);
  const r = again('fine for now', row('F360', { for: 'F360' }));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(lookText(w), /as it is: "fine for now"/);
  assert.doesNotMatch(lookText(w), /^## L1/m);
});
test('gsdt-plan --last-look: two --add in one group: another change of a screen that is not named for the second one does not close it', () => {
  const { w, row, top } = screensWorld(), m = mended('F361', 3, 'the save'), other = { out: { ...m.out, screen_changes: [{ ...top, now: 'The total stands in the middle', for: '' }] } };
  ADDS(w);
  const before = lookText(w), r = w.run(['2', '--last-look', '--add', 'L1: yes', '--add', 'L2: yes'], [row('F360', { for: 'F360' }), other, other, other], logs(w));
  assert.notEqual(r.rc, 0, r.out);
  assert.match(r.err, /L2 is not added/);
  assert.equal(lookText(w), before);
});

// an open question to the owner is in the file: whatever the command says, nobody looks again, and nothing is written
const noLook = (w: World, args: string[], rc: number, words: RegExp): void => {
  const before = lookText(w), at = sh(w.wt, 'git', ['rev-parse', 'HEAD']).toString(), r = w.run(['2', '--last-look', ...args], [{ readers: { together: [SILENT, SILENT] } }], logs(w));
  assert.deepEqual(readdirSync(w.stub).filter((f) => /^call-/.test(f)), [], `no AI run: ${r.out}`);
  assert.equal(r.rc, rc, r.err + r.out);
  assert.match(r.out + r.err, words);
  assert.equal(lookText(w), before, 'byte for byte as before');
  assert.equal(sh(w.wt, 'git', ['rev-parse', 'HEAD']).toString(), at);
  assert.match(w.flow(), /^step=last-look$/m);
};
test('gsdt-plan --last-look: an --as-is that is written down already, alone: no new look, and the other question stays open', () => {
  const { w } = screensWorld(), args = ['--as-is', 'L2: fine for now'];
  ADDS(w);
  const r = w.run(['2', '--last-look', ...args], [], logs(w));
  assert.equal(r.rc, 0, r.err + r.out);
  assert.match(lookText(w), /as it is: "fine for now"/);
  for (const dry of [[], ['--dry-run']]) noLook(w, [...args, ...dry], 0, /written down already\. The last look is over, and nobody looks again: the owner has to answer L1 [\s\S]*step=last-look/);
});
for (const [what, spoil] of [['another entry', (t: string): string => t.replace(/^lost: [^\n]*\n(?![\s\S]*^lost: )/m, '')], ['the question itself', (t: string): string => t.replace(/^lost: [^\n]*\n/gm, '')]] as const) test(`gsdt-plan --last-look: an open question, and ${what} cannot be read: no new look over it`, () => {
  const { w } = screensWorld();
  ADDS(w);
  const text = spoil(lookText(w));
  assert.notEqual(text, lookText(w));
  write(path.join(w.pd, '02-LAST-LOOK.md'), text);
  commit(w, '2030-01-05T00:00:00Z');
  noLook(w, [], 1, /nobody looks again: [^\n]*L2 of [^\n]*cannot be read[^\n]*put it back/);
});
