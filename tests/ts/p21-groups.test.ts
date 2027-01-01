// gsdt-plan for a phase planned in groups: the split, the plans, the review by group and the replan. The planner's tests are four files, so that
// they run side by side: p21-planner, p21-groups, p21-together and p21-big-groups.
// Run: node --test tests/ts/p21-groups.test.ts
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { PKG, sh, tmp, write } from './helpers.ts';
import { groupsAhead, phaseItemsOn, arrange, renderPlans, reviewFindings, reviewRead } from '../../src/planner.ts';
import type { Item } from '../../src/planner.ts';
import { plansHash } from '../../src/common.ts';
import { lastLookText } from '../../src/last-look.ts';
import type { Left } from '../../src/last-look.ts';
import { openId, readGroups, renderGroups } from '../../src/plan-groups.ts';
import { PLAN_OPEN } from '../../src/common.ts';
import { leftText, openAsks } from '../../src/foreman-open.ts';
import { groupReview, readRounds, roundMark, roundsRead } from '../../src/group-review.ts';
import { unanswered } from '../../src/findings.ts';
import { exampleCoverage } from '../../src/domain.ts';
import { guardArgv } from '../../src/guard.ts';
import { cli as gsdCli, planOpen, reviewsProblem, wordCount } from '../../src/common.ts';
import { ROADMAP, FILES, task, plan, good, items, problems, one, META, UI_IDS, proof, screen, stored, uiTask, uiGood, uiProblems, rev, world, clean, head, KINDS, found, change, agreedScreens, AFTER_NO, LATER, AT, lastSays, grp, EXAMPLES, wide, FIRST, cut, FOUR, split4, partOf, many, reviewedGroups, sections, reviewIt, none, allGood, commit, report, ONE, TWO, rest, mended, text, two, seam, looked, groupsText, notMine, screensWorld, lastLooks, logs, states, mild } from './p21-helpers.ts';
import type { Any, World } from './p21-helpers.ts';

const plansOf = (w: World): string[] => readdirSync(w.pd).filter((f) => f.endsWith('-PLAN.md')).sort();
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

test('a review by group: each part is read by itself, by the reader of any review; all but a clear "nothing found" goes on word for word', () => {
  const lost = 'A refund\n   can be charged twice.', of = (text: string): string[] => readRounds(text).map((r) => `${r.part}: ${r.findings.map((f) => f.id).join()} | ${r.dark.map((f) => `${f.id}${f.text.includes(lost) ? ' refund' : ''}`).join()}`);
  // nothing found, in the shapes of ordinary reviewers
  for (const text of [none, '### Concerns\n\nNone.\n\n### Risk Assessment\n\nLOW.', '## 02-01\n\n### Concerns\n\nNo concerns found.\n\n**Risk:** LOW']) assert.deepEqual([of(`# Cross-AI Plan Review — Phase 2\n\n<!-- gsd:x:begin -->\n## Plan-Revision Conflicts\n\n<!-- gsd:x:end -->\n\n## Codex Review (group 1)\n\n${text}\n`), roundsRead(`## Codex Review (group 1)\n\n${text}\n`).state], [[':  | ', 'group 1:  | '], 'nothing'], text);
  // a word more beside it, and no summary or praise (the next test): nobody can know that it holds nothing
  for (const text of ['### Summary\n\nSound.\n\n### Strengths\n\n- Good names.\n\n### Concerns\n\nNone.\n\n### Risk Assessment\n\nLOW. The work is small.', '## 02-01\n\n**Scope.** It covers all.\n\n### Concerns\n\nNo concerns found.\n\n**Risk:** LOW']) assert.deepEqual(of(`## Codex Review (group 1)\n\n${text}\n`), ['group 1:  | F1'], text);
  // all else: the findings with a number, and the whole part when more stands there
  for (const [text, want] of [
    ['- **HIGH**: zero is lost', 'F1 | '], [`- **HIGH**: zero is lost\n\n${lost}`, 'F1 | F2 refund'], [lost, ' | F1 refund'], [`${none}\n\n## Overall Review\n\n${lost}`, ' | F1 refund'], [`${row1('zero is lost')}\n${lost}`, 'F1 | F2 refund'],
    [`- **HIGH**: zero is lost\n\n## Consensus Summary\n\n${lost}`, 'F1 | F2 refund'], [`### HIGH: ${'long '.repeat(700)}\n\n${lost}`, 'F1 | F2 refund'], [`${'The plan goes on. '.repeat(400)}${lost}`, ' | F1 refund'],
  ] as const) assert.deepEqual(of(`## Codex Review (group 1)\n\n${text}\n`), [`group 1: ${want}`], text);
  assert.deepEqual(of(`## Findings checked against the plans\n\n${row1('Plan 3 skips the refund check')}\n${sections({ 'group 1': none })}`), [': F1 | F2', 'group 1:  | '], 'a table before the first round');
  // one part says nothing about another one, and the numbers go on through the text
  assert.deepEqual(of(`${lost}\n\n${sections({ 'group 1': row1('zero is lost'), 'group 2': none, 'group 3': `- **HIGH**: ten is lost\n- **LOW**: one is lost`, seams: none })}\n## Checked findings\n\n${row1('Plan 1: zero is lost')}\n## Overall Review\n\n- **HIGH**: two is lost\n`), [':  | F5 refund', 'group 1: F1 | F6', 'group 2:  | ', 'group 3: F2,F3 | ', 'seams:  | ', ': F4 | F7']);
});

test('a review by group: a clean round with a summary or praise is nothing to answer; the words go on the list only', () => {
  const of = (body: string): string => { const text = `## Codex Review (group 1)\n\n${body}\n`, one = readRounds(text)[1] ?? readRounds(text)[0]; return `${roundsRead(text).state} ${one?.dark.length} ${one?.aside.replace(/\s+/g, ' ')}`; };
  for (const [body, want] of [
    ['### Summary\n\nSound.\n\n### Strengths\n\n- Good names.\n- Small steps.\n\n### Concerns\n\nNone.\n\n### Risk Assessment\n\nLOW.', 'Sound. - Good names. - Small steps.'],
    ['## 02-01\n\n**Summary.** It covers all.\n\n### Concerns\n\nNo concerns found.\n\n**Risk:** LOW', '**Summary.** It covers all.'],
    ['Summary: Sound.\nStrengths: good names.\nConcerns: None.', 'Summary: Sound. Strengths: good names.'],
    ['**Strengths**\n\nGood names.\n\n**Concerns**\n\nNone.', 'Good names.'], ['### Strengths:\n\nGood names.\n\n**Findings:** None identified.', 'Good names.'],
    ['### Summary\n\nIt read them again.\n\nNo findings.', 'It read them again.'], ['### 1. Summary\n\nSound.\n\n### 2. Issues\n\n- None.', 'Sound.'],
    ['### 02-01 Summary\n\nSound.\n\n### 02-01 Concerns\n\nNone.', 'Sound.'], ['**Concerns**\n\nNone.', ''], ['### Concerns\n\n- None identified.', ''], [none, ''],
  ] as const) assert.equal(of(body), `nothing 0 ${want}`, body);
  const clean = '\n\n### Concerns\n\nNone.';
  for (const body of [
    // our checks: a severity, security, a reviewer that did not see all
    `### Summary\n\nA HIGH share is tested.${clean}`, `### Strengths\n\nThe token stays in the page.${clean}`, `### Summary\n\nI could not open 02-02.${clean}`,
    // under another heading or label, after "No findings.", after the line of a label, or with no heading
    `### Notes\n\nGood names.${clean}`, `### Strengths\n\nGood names.\n\n#### Notes\n\nOne is lost.${clean}`, `### Strengths\n\nGood names.\n\n**Notes**\n\nOne is lost.${clean}`, `Summary: Sound.\n\nOne is lost.${clean}`, `One is lost.${clean}`,
    '### Summary\n\nNo findings.\n\nThe export also sends the guest\'s e-mail to everyone.', '### Summary\n\nSound.\n\n### Concerns\n\nNone.\n\nOne is lost.', `### Summary of what is wrong with the refund\n\nSound.${clean}`, `### Strengths and weaknesses\n\nSound.${clean}`,
    // praise, and nobody says that there is nothing
    '### Summary\n\nSound.',
  ]) assert.equal(of(body), 'unread 1 ', body);
  // with a finding the whole rest goes along, as ever
  assert.equal(of('### Summary\n\nSound.\n\n### Concerns\n\n- **LOW**: one is lost'), 'findings 1 ');
  // outside the rounds stands no praise of a reviewer
  assert.equal(readRounds(`### Summary\n\nSound.${clean}\n\n## Codex Review (group 1)\n\n${none}\n`)[0]?.dark.length, 1);
});

test('a review by group: "No findings." under one plan says nothing about another one, and never that the reviewer saw it', () => {
  const state = (body: string): string => { const r = roundsRead(`## Codex Review (group 1)\n\n${body}\n`); return `${r.state} ${r.parts?.length}`; };
  const lost = 'The migration drops the old table before the copy, so customer records are lost.';
  for (const body of [
    `## 02-01\n\nNo findings.\n\n## 02-02\n\n${lost}`, `### 02-01\n\nNo findings.\n\n### 02-02\n\n${lost}`, `**02-01**\n\nNo findings.\n\n**02-02**\n\n${lost}`, `${lost}\n\n## 02-01\n\nNo findings.`,
    '## 02-01\n\nNo findings.\n\n## 02-02\n\nI could not open this plan.', '## 02-01\n\nNo findings.\n\nI could not open src/prices.ts.', '## 02-01\n\nNo findings.\n\n### 02-02-PLAN.md could not be opened, its payment rules were not reviewed',
    '## 02-01\n\nNo findings.\n\n## 02-02: a refund can be charged twice', 'No findings. The export also sends the guest\'s e-mail to everyone.', '## 02-01\n\nNo findings.\n\nThe export also sends the guest\'s e-mail to everyone.', '## 02-01\n\nNo findings.\n\n**The export sends the e-mail of a guest to everyone**',
    '## 02-01\n\nI only read the first half of it; the rest is unreviewed.\n\nNo findings.',
  ]) assert.equal(state(body), 'unread 1', body);
  for (const body of [none, '## 02-01\n\nNo findings.\n\n## 02-02\n\nNo findings.', '# Plan review of this group of the phase\n\n## 02-01\n\n### Concerns\n\nNone.\n\n### Risk Assessment\n\n**LOW.**\n\n## 02-02\n\n**Concerns**\n\n- No findings.\n\n**Risk — LOW**\n\n---\n']) assert.equal(state(body), 'nothing 0', body);
  // a heading that only names the plan is no word of the reviewer: there is nothing to answer beside the finding
  assert.equal(state('## 02-01\n\n- **HIGH**: zero is lost\n\n## 02-02-PLAN.md\n\n- **LOW**: one is lost'), 'findings 0');
});

test('a review by group: a heading or a label is bare only when it is one of a closed list, or names a plan alone; any other is something to answer, at every level', () => {
  const of = (body: string): string => { const x = roundsRead(`## Codex Review (group 1)\n\n${body}\n`); return `${x.state} ${x.parts?.length}`; }, clean = '## 02-01\n\nNo findings.\n\n';
  for (const x of [
    '### Customer rows are lost', '### Refund paid twice', '**Refund paid twice**', '**Refund paid twice:**', '# The refund is paid twice when the plan retries', '# Rows lost', '### 02-02: refund paid twice', '## 02-02: wrong price shown', '### Must not be built',
    '### Summary\n\n**Rows lost**\n\nSound.', '### Summary of the loss', '# Plan review of the lost rows', '# Review — Phase 2: rows are lost', '<!-- gsd:the refund is paid twice -->', 'Risk: critical', 'Overall risk: high', '**Risk — medium**',
  ]) assert.equal(of(clean + x), 'unread 1', x);
  for (const x of [
    '### Summary', '## Strengths', '**Concerns**', '### Findings:', '### Issues', '**Suggestions**', '### Risk', '### Risk Assessment', '**Overall risk**', '### Verdict', '## 02-02', '### 02-02-PLAN.md', '### Plan 02-02', '**02-02**', '### 2. Suggestions',
    '## Cross-plan findings', '## Overall assessment', '## Overall', '# Codex Review (group 1)', '# Phase 2 — Independent plan review', '# Plan review of this group of the phase', 'Risk: LOW', '**Risk — low**', 'Read in full: 02-01-PLAN.md', '- `Read in full: 02-02-PLAN.md`',
  ]) assert.equal(of(clean + x), 'nothing 0', x);
  // the title of the file is none of the reviewer's words; any other heading outside the rounds is somebody's
  const out = (top: string): number | undefined => readRounds(`${top}\n\n## Codex Review (group 1)\n\nNo findings.\n`)[0]?.dark.length;
  for (const top of ['# Review', '# Cross-AI Plan Review — Phase 2', '# Cross-AI Plan Review — Phase 2: The refunds of an order', '# Cross-AI Plan Review — Phase 2, by group\n\n<!-- gsd:plan-revision-conflicts:begin -->\n## Plan-Revision Conflicts\n<!-- gsd:plan-revision-conflicts:end -->']) assert.equal(out(top), 0, top);
  for (const top of ['# The refund is paid twice', '# Review\n\n# Rows lost', '# Review\n\n### Rows lost', '# Review\n\n<!-- gsd:the refund is paid twice -->']) assert.equal(out(top), 1, top);
  // beside a finding such a heading is no part of its own, and every other one is
  assert.deepEqual(['### Concerns\n\n', '### Rows lost\n\n'].map((h) => of(`## 02-01\n\nRead in full: 02-01-PLAN.md\n\n${h}- **HIGH**: zero is lost`)), ['findings 0', 'findings 1']);
});

test('a review made by hand: whoever says that they did not see a plan is never "nothing found", in the forms that people write', () => {
  const clean = '\n\n### Concerns\n\nNone.';
  for (const x of ['I have not opened 02-02-PLAN.md.', 'I haven\'t read the second plan.', 'The second plan has not been checked.', 'I failed to open 02-02-PLAN.md.', 'I skipped 02-02-PLAN.md.', 'Not reviewed: the second plan.', '02-02-PLAN.md: permission denied.', 'I cannot read it.', 'The file is not readable.']) {
    const r = roundsRead(`## Codex Review (group 1)\n\n## 02-01\n\n### Summary\n\n${x}${clean}\n`);
    assert.deepEqual([r.state, r.parts?.length], ['unread', 1], x);
  }
});

test('gsdt-plan --replan --foreman-rest: the planner reads the words around the findings and answers them; what is the owner\'s stands open before the build', () => {
  const part = '- **LOW**: zero is lost\n\nThe total is kept for ten years.', w = reviewedGroups({ ...allGood, 'group 2': part }), say = 'THE OWNER DECIDES: how long a total may be kept is a question of law';
  const rest = ['2', '--replan', '--foreman-rest', 'F2: a summary of the finding'], two = (how: string): Any => ({ out: rev({ answers: [{ finding: 'F1', real: false, how: 'the plan covers it', task: '' }, { finding: 'F2', real: false, how, task: '' }] }) });
  const r = w.run(rest, [two(say)], LATER);
  assert.equal(r.rc, 3, r.err + r.out);
  const ask = toldTo(w, 2, r.calls.slice(0, 1));
  assert.match(ask, /The total is kept for ten years\./);
  assert.match(ask, /F2: [^\n]*read all of it and answer it like a finding[^\n]*money, privacy, law, data or rights[^\n]*THE OWNER DECIDES:/);
  assert.doesNotMatch(ask, /F2: leave it out|change nothing for it\. a summary/);
  assert.equal(r.last.length, 0, 'no reader is paid to judge what the owner decides');
  const open = planOpen(w.pd, '02');
  assert.deepEqual(open.map((x) => [x.file, x.text]), [['02-02-PLAN.md', say]]);
  assert.match(w.flow(), /^step=replan$/m);
  assert.deepEqual(r.record.rests, [{ id: 'F2', group: 2, real: false, how: say }]);
  // the question is the planner's, and what they answer goes back to it
  const [q] = openAsks('2', open);
  assert.match(q!.text, /The planner says that this is yours to decide/);
  const again = w.run(['2', '--replan', '--owner', `${open[0]!.id}: two years`], [notMine(open[0]!.id)], { GIT_COMMITTER_DATE: '2030-01-03T00:00:00Z' });
  assert.equal(again.rc, 0, again.err + again.out);
  assert.match(toldTo(w, 2, again.calls.slice(0, 1)), /two years/);
  assert.deepEqual(planOpen(w.pd, '02'), []);
});

test('gsdt-plan --replan --foreman-rest: words that every group got are asked about once', () => {
  const w = reviewedGroups({ ...allGood, seams: 'The total is kept for ten years.' }), say = 'THE OWNER DECIDES: how long a total may be kept';
  const its = (how: string): Any => ({ out: rev({ answers: [{ finding: 'F1', real: false, how, task: '' }] }) });
  const r = w.run(['2', '--replan', '--foreman-rest', 'F1: a summary'], [its('the plan covers it'), its(say), its(`**THE OWNER DECIDES:** How long a total  may be kept.`), its('the plan covers it')], LATER);
  assert.equal(r.rc, 3, r.err + r.out);
  assert.deepEqual(planOpen(w.pd, '02').map((x) => [x.file, x.text]), [['02-02-PLAN.md', say]]);
  assert.equal(r.record.rests.length, 4);
});

test('gsdt-plan --replan --foreman-rest: two groups that see two things of the owner in the same words leave both open, and both are asked at one stop', () => {
  const w = reviewedGroups({ ...allGood, seams: 'The refund goes to the old card. The total is kept for ten years.' }), A = 'THE OWNER DECIDES: whether a refund goes back to the old card', B = 'THE OWNER DECIDES: how long a total may be kept';
  const its = (how: string): Any => ({ out: rev({ answers: [{ finding: 'F1', real: false, how, task: '' }] }) });
  const r = w.run(['2', '--replan', '--foreman-rest', 'F1: a summary'], [its('the plan covers it'), its(A), its(B), its('the plan covers it')], LATER);
  assert.equal(r.rc, 3, r.err + r.out);
  const open = planOpen(w.pd, '02');
  assert.deepEqual(open.map((x) => [x.file, x.text]), [['02-02-PLAN.md', A], ['02-03-PLAN.md', B]]);
  assert.equal(new Set(open.map((x) => x.id)).size, 2);
  assert.equal(openAsks('2', open).filter((q) => /yours to decide/.test(q.text)).length, 2);
});

for (const [how, real, asked] of [
  ['Mended the order in task 2. THE OWNER DECIDES: how long a total may be kept', true, 'THE OWNER DECIDES: how long a total may be kept'], ['Partly. The owner decides: how long a total may be kept', false, 'The owner decides: how long a total may be kept'],
  ['Not for the plan: THE OWNER DECIDES how long a total may be kept', false, 'THE OWNER DECIDES how long a total may be kept'], ['**THE OWNER DECIDES:** how long a total may be kept', false, 'THE OWNER DECIDES: how long a total may be kept'],
] as const) test(`gsdt-plan --replan --foreman-rest: what the owner decides is found anywhere in an answer: ${how}`, () => {
  const w = reviewedGroups({ ...allGood, 'group 2': 'The total is kept for ten years.' }), m = mended('F1', 2, 'the order') as Any;
  const r = w.run(['2', '--replan', '--foreman-rest', 'F1: a summary'], [{ out: { ...(real ? m.out : rev()), answers: [{ finding: 'F1', real, how, task: real ? '2.1' : '' }] } }], LATER);
  assert.equal(r.rc, 3, r.err + r.out);
  const open = planOpen(w.pd, '02');
  assert.deepEqual(open.map((x) => x.text), [asked]);
  assert.match(openAsks('2', open)[0]!.text, /The planner says that this is yours to decide/);
  assert.equal(r.record.rests[0].how, how, 'the whole answer stays in the record');
  // the last look found nothing: other words for a question of the owner
  assert.match(r.out + r.err, /NOT ready to build: the planner says that this is yours to decide:/);
  assert.doesNotMatch(r.out + r.err, /the last look found what/);
});

test('gsdt-plan --replan --foreman-rest: an answer that settles it leaves nothing open', () => {
  const w = reviewedGroups({ ...allGood, 'group 2': `${row1('zero is lost')}\nThe total is kept for ten years.` });
  const r = w.run(['2', '--replan', '--foreman-rest', 'F2: a summary of the finding'], [notMine('F1', 'F2')], LATER);
  assert.equal(r.rc, 0, r.err + r.out);
  assert.deepEqual(planOpen(w.pd, '02'), []);
  assert.deepEqual(r.record.rests, [{ id: 'F2', group: 2, real: false, how: 'the plans of this group cover it already' }]);
});

test('a review by group: a severity in a form that nobody knows is never "nothing found": the whole part reaches the planner', () => {
  const forms = ['- **Severity: HIGH** — the column is dropped before it is copied', '- **Severity:** high — the column is dropped before it is copied', '- **Concern — HIGH.** The column is dropped before it is copied', '- Severity: _Medium_, the column is dropped before it is copied', '- Two Blockers: the column is dropped before it is copied'];
  for (const f of forms) {
    const mixed = `## 02-01\n\nNo findings.\n\n## 02-02\n\n${f}`, parts = readRounds(`# Review\n\nNo findings.\n\n${f}\n\n${sections({ 'group 1': mixed, 'group 2': none, seams: mixed })}\n## Findings checked\n\nNo findings.\n\n${f}\n`);
    assert.deepEqual(parts.map((r) => `${r.part}: ${r.dark.map((d) => d.text.includes(f)).join()}`), [': true', 'group 1: true', 'group 2: ', 'seams: true', ': true'], f);
    assert.equal(roundsRead(sections({ 'group 1': mixed })).state, 'unread', f);
  }
  // a low risk is none
  assert.equal(roundsRead(sections({ 'group 1': '### Concerns\n\nNone.\n\n### Risk Assessment\n\nLOW.' })).state, 'nothing');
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
