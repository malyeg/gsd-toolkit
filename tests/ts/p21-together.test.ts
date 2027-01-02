// gsdt-plan for a phase planned in groups: the look at all plans together after a replan, and `gsdt-plan --last-look` right before the build.
// Run: node --test tests/ts/p21-together.test.ts
import assert from 'node:assert/strict';
import { existsSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { sh, write } from './helpers.ts';
import { changedFor, planNamed, plansTogether } from '../../src/planner.ts';
import type { PlanData } from '../../src/planner.ts';
import { planOpen, plansHash } from '../../src/common.ts';
import { leftText } from '../../src/foreman-open.ts';
import { lastLookText } from '../../src/last-look.ts';
import type { Left } from '../../src/last-look.ts';
import { madeWhere, goneHits, goneNames } from '../../src/plan-groups.ts';
import { task, plan, good, rev, clean, LATER, AT, grp, wide, split4, partOf, reviewedGroups, reviewIt, none, allGood, commit, FITS, clash, mended, seamWorld, text, two, seam, still, looked, broke, notMine, screensWorld, lastLooks, logs, lookText, shown, HOLE, SILENT, ASKED, states } from './p21-helpers.ts';
import type { Any, World } from './p21-helpers.ts';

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
test('gsdt-plan --last-look: a fault that the owner left by code in a kept plan: the plans are still looked at as a whole, and what the owner left stays in the plan that is mended', () => {
  const w = seamWorld(), LEFT1 = /## Left as it is: the owner said so[\s\S]*- F\d+: [^\n]* — owner: "leave it"\n/, plan = (): string => text(w, '02-04-PLAN.md');
  const r = w.run(['2', '--replan'], [SHAPED, FITS, { readers: { together: [looked('look-1', 0, [seam()]), looked('look-2', 0, [seam({ what: 'plan 4 still waits' })])] } }, mended('F460', 4, 'something else')], logs(w));
  assert.equal(r.rc, 3, r.err + r.out);
  const open = planOpen(w.pd, '02').filter((x) => x.file === '02-04-PLAN.md');
  assert.ok(open.length > 0, plan());
  for (const f of readdirSync(w.pd).filter((x) => x.endsWith('-PLAN.md'))) write(path.join(w.pd, f), leftText(text(w, f), new Map(planOpen(w.pd, '02').map((x) => [x.id, 'leave it']))));
  commit(w, '2030-01-05T00:00:00Z');
  assert.match(plan(), LEFT1);
  for (const f of readdirSync(w.stub).filter((x) => x.startsWith('call-'))) rmSync(path.join(w.stub, f));
  const q = w.run(['2', '--last-look'], [lastLooks([SILENT]), mended('F460', 4, 'g2 gives 0')], logs(w));
  assert.equal(q.rc, 0, q.err + q.out);
  assert.doesNotMatch(q.out, /nobody looked at all plans together/);
  assert.match(plan(), /g2 gives 0/);
  assert.match(plan(), LEFT1);
});
test('gsdt-plan, all plans together: a fault that the owner left is not raised again in the same words; taken back by its number, its own group mends it and the line goes', () => {
  const plan = (w: World): string => text(w, '02-04-PLAN.md'), C = seam({ what: 'plan 4 still waits' }), forget = (w: World): void => { for (const f of readdirSync(w.stub).filter((x) => x.startsWith('call-'))) rmSync(path.join(w.stub, f)); };
  const one = (): { w: World; id: string } => {
    const w = seamWorld(), r = w.run(['2', '--replan'], [SHAPED, FITS, { readers: { together: [looked('look-1', 0, [seam()]), looked('look-2', 0, [C])] } }, mended('F460', 4, 'something else')], logs(w));
    assert.equal(r.rc, 3, r.err + r.out);
    const id = planOpen(w.pd, '02')[0]?.id as string;
    write(path.join(w.pd, '02-04-PLAN.md'), leftText(plan(w), new Map(planOpen(w.pd, '02').map((x) => [x.id, 'leave it']))));
    commit(w, '2030-01-05T00:00:00Z');
    forget(w);
    return { w, id };
  };
  const x = one(), q = x.w.run(['2', '--last-look'], [lastLooks([], [[C]])], logs(x.w));
  assert.equal(q.rc, 0, q.err + q.out);
  assert.match(q.out, /left as it is, as the owner said: .*plan 4 still waits/);
  assert.equal(q.calls.length, 0, 'no mend is paid');
  assert.equal(plan(x.w).split('plan 4 still waits').length, 2);
  const z = one(), other = z.w.run(['2', '--last-look'], [lastLooks([SILENT], [[C], [seam()]]), mended('F460', 4, 'g2 gives 0')], logs(z.w));
  assert.equal(other.rc, 0, other.err + other.out);
  assert.match(other.calls[0].stdin, /plan 4 waits for a refusal/, 'the words of the other reader are heard');
  assert.doesNotMatch(other.calls[0].stdin, /plan 4 still waits/);
  const y = one(), back = y.w.run(['2', '--replan', '--owner', `${y.id}: mend it after all`], [mended(y.id, 4, 'it waits no more'), FITS], { ...logs(y.w), GIT_COMMITTER_DATE: '2030-01-06T00:00:00Z' });
  assert.equal(back.rc, 0, back.err + back.out);
  assert.equal(back.calls.length, 1, 'only its own group');
  assert.match(back.calls[0].stdin, /mend it after all/);
  assert.match(plan(y.w), /it waits no more/);
  assert.doesNotMatch(plan(y.w), /Left as it is/);
});
test('gsdt-plan --replan: what a run leaves open never gets the number of a fault that the owner left in that run: "mend it" for the new one keeps the old "leave it"', () => {
  const w = seamWorld(), plan = (): string => text(w, '02-04-PLAN.md'), C = seam({ what: 'plan 4 shows the wrong total' });
  const forget = (): void => { for (const f of readdirSync(w.stub).filter((x) => x.startsWith('call-'))) rmSync(path.join(w.stub, f)); };
  assert.equal(w.run(['2', '--replan'], [SHAPED, FITS, { readers: { together: [looked('look-1', 0, [seam()]), looked('look-2', 0, [seam({ what: 'plan 4 still waits' }), seam({ what: 'plan 4 rounds down' })])] } }, mended('F460', 4, 'something else')], logs(w)).rc, 3);
  const [a, b] = planOpen(w.pd, '02').map((x) => x.id) as [string, string];
  forget();
  const s = w.run(['2', '--replan', '--decline', `${a}: leave it`, '--owner', `${b}: mend it`], [{ out: rev({ answers: [{ finding: a, real: false, how: 'the owner lives with it', task: '' }, { finding: b, real: true, how: 'it rounds up', task: '4.1' }], changes: [{ task: '4.1', edits: [], done: ['it rounds up'] }] }) }, { readers: { together: [looked('a', 0, [C]), looked('b', 0, [C])] } }, mended('F460', 4, 'yet another')], { ...logs(w), GIT_COMMITTER_DATE: '2030-01-04T00:00:00Z' });
  assert.equal(s.rc, 3, s.err + s.out);
  forget();
  assert.doesNotMatch(s.out, /still left as it is/, 'they said it just now');
  const open = planOpen(w.pd, '02')[0]?.id as string;
  assert.notEqual(open, a);
  const t = w.run(['2', '--replan', '--owner', `${open}: mend it`], [{ out: rev({ answers: [{ finding: open, real: true, how: 'the total is right', task: '4.1' }], changes: [{ task: '4.1', edits: [], done: ['the total is right'] }] }) }, FITS], { ...logs(w), GIT_COMMITTER_DATE: '2030-01-05T00:00:00Z' });
  assert.equal(t.rc, 0, t.err + t.out);
  assert.doesNotMatch(t.calls[0].stdin, /^F\d+ .*still waits/m, 'nobody took that one back');
  assert.match(plan(), /still waits.* — owner: "leave it"/);
});
test('gsdt-plan --last-look: a second "leave it" by code in a plan where the planner wrote the first one: still looked at as a whole, and both stand in one part', () => {
  const w = seamWorld(), plan = (): string => text(w, '02-04-PLAN.md'), C = seam({ what: 'plan 4 shows the wrong total' });
  const r = w.run(['2', '--replan'], [SHAPED, FITS, { readers: { together: [looked('look-1', 0, [seam()]), looked('look-2', 0, [seam({ what: 'plan 4 still waits' }), seam({ what: 'plan 4 rounds down' })])] } }, mended('F460', 4, 'something else')], logs(w));
  assert.equal(r.rc, 3, r.err + r.out);
  const [id, two2] = planOpen(w.pd, '02').map((x) => x.id) as [string, string];
  assert.ok(two2 !== undefined, plan());
  for (const f of readdirSync(w.stub).filter((x) => x.startsWith('call-'))) rmSync(path.join(w.stub, f));
  const s = w.run(['2', '--replan', '--decline', `${id}: leave it`], [{ out: rev({ answers: [{ finding: id, real: false, how: 'the owner lives with it', task: '' }, { finding: two2, real: true, how: 'it rounds up', task: '4.1' }], changes: [{ task: '4.1', edits: [], done: ['it rounds up'] }] }) }, { readers: { together: [looked('a', 0, [C]), looked('b', 0, [C])] } }, mended('F460', 4, 'yet another')], { ...logs(w), GIT_COMMITTER_DATE: '2030-01-04T00:00:00Z' });
  assert.equal(s.rc, 3, s.err + s.out);
  assert.match(plan(), /## Left as it is[\s\S]*## Open: not ready/);
  const lines = (): string[] => plan().split('\n').filter((l) => /^- F\d+: /.test(l)), ids = lines().map((l) => /F\d+/.exec(l)?.[0]);
  assert.equal(new Set(ids).size, 2, lines().join('\n'));
  write(path.join(w.pd, '02-04-PLAN.md'), leftText(plan(), new Map(planOpen(w.pd, '02').map((x) => [x.id, 'that too']))));
  commit(w, '2030-01-05T00:00:00Z');
  for (const f of readdirSync(w.stub).filter((x) => x.startsWith('call-'))) rmSync(path.join(w.stub, f));
  const q = w.run(['2', '--last-look'], [lastLooks([SILENT]), mended('F460', 4, 'g2 gives 0')], logs(w));
  assert.equal(q.rc, 0, q.err + q.out);
  assert.doesNotMatch(q.out, /nobody looked at all plans together/);
  assert.equal(plan().split('## Left as it is').length, 2, plan());
  assert.match(plan(), /owner: "leave it"/);
  assert.match(plan(), /owner: "that too"/);
});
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


// what nobody saw is never "nothing is left"
const notWhole = (w: World, how: string): void => {
  assert.match(lookText(w), new RegExp(`^whole: ${how}$`, 'm'));
  assert.doesNotMatch(lookText(w), /Nothing serious is left/);
  assert.match(w.flow(), /^step=execute$/m, 'an extra check holds nothing up');
};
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

test('the readers of all plans have room for them under the foreman too; every other run keeps its compact point', () => {
  const foreman = { GSDT_JOB: '001-last-look', CLAUDECODE: '', CLAUDE_CODE_AUTO_COMPACT_WINDOW: '300000', GSD_COMPACT_AT: '' };
  const w = lastWorld(), r = w.run(['2', '--last-look'], [lastLooks([SILENT]), mended('F460', 4, 'g2 gives 0')], { ...logs(w), ...foreman });
  assert.equal(r.rc, 0, r.err + r.out);
  assert.deepEqual([...new Set([...r.together, ...r.forgot].map((c: Any) => c.window))], ['600000']);
  assert.deepEqual([...new Set(r.calls.map((c: Any) => c.window))], ['300000']);
  // and so has the look after a replan
  const v = seamWorld(), q = v.run(['2', '--replan'], [SHAPED, FITS], { ...logs(v), ...foreman });
  assert.equal(q.rc, 0, q.err + q.out);
  assert.deepEqual(q.together.map((c: Any) => c.window), ['600000']);
  assert.ok(q.calls.every((c: Any) => c.window === '300000'));
  // that one was given by the foreman, not by the user: a memory that was cut down is no wall, and a fresh reader is asked
  const u = seamWorld(), t = u.run(['2', '--replan'], [SHAPED, FITS, { readers: { together: [looked('look-1', 1), looked('look-2', 0)] } }], { ...logs(u), ...foreman });
  assert.equal(t.rc, 0, t.err + t.out);
  assert.equal(t.together.length, 2);
});
test('a point that the user exported wins; when it is too small for all plans, no fresh reader is paid that would hit the same wall', () => {
  const small = { GSDT_JOB: '', CLAUDECODE: '', CLAUDE_CODE_AUTO_COMPACT_WINDOW: '300000', GSD_COMPACT_AT: '' };
  const v = seamWorld(), q = v.run(['2', '--replan'], [SHAPED, FITS, { readers: { together: [looked('look-1', 1)] } }], { ...logs(v), ...small });
  assert.equal(q.rc, 0, q.err + q.out);
  assert.deepEqual(q.together.map((c: Any) => c.window), ['300000'], 'one reader, in the room the user gave');
  assert.match(q.out, /not looked at as a whole[^\n]*300000/);
  const w = lastWorld(), r = w.run(['2', '--last-look'], [{ readers: { together: [looked('a', 1), looked('b', 1)] } }], { ...logs(w), ...small, CLAUDE_CODE_AUTO_COMPACT_WINDOW: '300k' });
  assert.equal(r.rc, 0, r.err + r.out);
  assert.equal(r.together.length, 2, 'the two readers, and none a second time');
  assert.match(lookText(w), /^whole: not looked at$/m);
  // the reader of the rules is another session, with the same wall
  const x = lastWorld(), its = (k: number): Any => ({ session: `f-${k}`, squeezed: 1, cost: 0.1, out: { rules: [] } }), t = x.run(['2', '--last-look'], [{ readers: { together: two(), forgot: [its(1), its(2), its(3), its(4)] } }], { ...logs(x), ...small });
  assert.equal(t.rc, 0, t.err + t.out);
  assert.equal(t.forgot.length, 2, 'one for each of the two readers');
  assert.match(lookText(x), /^whole: not looked at$/m);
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
