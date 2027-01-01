// gsdt-plan for a phase planned in groups: bigger groups, a change of the agreed screens that nobody asked for, and more than one mend at the end of a replan.
// Run: node --test tests/ts/p21-big-groups.test.ts
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { PKG, sh, write } from './helpers.ts';
import { leftList, findingsMost, firstMinutes, arrange, mergePlan } from '../../src/planner.ts';
import { plansHash } from '../../src/common.ts';
import { lastLookText } from '../../src/last-look.ts';
import { bigGroups, groupsPrompt, readGroups, renderGroups } from '../../src/plan-groups.ts';
import { planOpen } from '../../src/common.ts';
import { task, good, UI_IDS, proof, uiTask, rev, world, clean, noFinding, KINDS, found, change, agreedScreens, agreedPlan, smallFix, AFTER_NO, LATER, reviewedTwo, mend, lastSays, grp, EXAMPLES, wide, FIRST, FOUR, split4, partOf, reviewIt, none, commit, mended, two, reviewedScreens, refuses, groupsText, notMine, screensWorld, logs, lookText, HOLE, SILENT, ASKED, mild } from './p21-helpers.ts';
import type { Any, World } from './p21-helpers.ts';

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

test('gsdt-plan --replan: the foreman\'s "mend it" is a yes to another screen, its "read these words" is none', () => {
  for (const [flag, back] of [['--foreman', 0], ['--foreman-rest', 1]] as const) {
    const w = agreedScreens();
    assert.equal(w.run(['2'], [{ out: agreedPlan() }]).rc, 0);
    write(path.join(w.pd, '02-REVIEWS.md'), '---\nphase: 2\nreviewers: [codex]\n---\n\n## Codex Review\n\n- **MEDIUM**: two quick presses save twice\n');
    commit(w, '2030-01-01T00:00:00Z');
    const r = w.run(['2', '--replan', flag, 'F1: as the review says'], [newRow('F1', { screen_changes: [change({ for: 'F1' })] }), leftIt('F1')], LATER);
    assert.equal(r.rc, 0, r.err + r.out);
    assert.equal(r.calls.filter((c: Any) => /nobody asked for this change/.test(c.stdin)).length, back, flag);
  }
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
