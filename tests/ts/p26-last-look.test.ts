// tests/ts/p26-last-look.test.ts — src/last-look.ts: the look at all plans once before the build of a phase in groups: is it asked for,
// done, cut off, and were plans changed by hand after it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { compactions } from '../../src/compactions.ts';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { plansHash } from '../../src/common.ts';
import { builtLast, lastLeft, lastLook, lastLookText, mustHaves } from '../../src/last-look.ts';
import type { Left } from '../../src/last-look.ts';
import { plansTogether, rulesPrompt, togetherPrompt } from '../../src/planner.ts';
import type { PlanData, PlanTask } from '../../src/planner.ts';
import { joinSaid, rulesLook } from '../../src/plan-rules.ts';
import { renderGroups } from '../../src/plan-groups.ts';

const groups = (n: number): string => renderGroups('02', 'Discounts', Array.from({ length: n }, (_x, i) => ({ nr: i + 1, title: `Part ${i + 1}`, delivers: `part ${i + 1}`, uses: [], creates: [], pages: [], ids: [`A${i + 1}`], plans: [`02-0${i + 1}-PLAN.md`] })));
const phase = (n: number, more: Record<string, string> = {}): string => {
  const pd = mkdtempSync(path.join(tmpdir(), 'last-look-'));
  const files: Record<string, string> = { ...(n > 0 ? { '02-GROUPS.md': groups(n) } : {}), '02-01-PLAN.md': 'one\n', '02-02-PLAN.md': 'two\n', ...more };
  for (const [f, t] of Object.entries(files)) writeFileSync(path.join(pd, f), t);
  test.after(() => rmSync(pd, { recursive: true, force: true }));
  return pd;
};

test('asked for in a phase of two groups or more, before anything is built', () => {
  assert.equal(lastLook(phase(2), '02').state, 'missing');
  assert.equal(lastLook(phase(1), '02').state, 'none', 'one group: nothing to compare');
  assert.equal(lastLook(phase(0), '02').state, 'none', 'planned in one run, or by another planner');
  assert.equal(lastLook(phase(2, { '02-01-SUMMARY.md': '# built\n' }), '02').state, 'none', 'the build has begun');
});

test('once: done stays done, also when plans are changed by hand, and that is said', () => {
  const pd = phase(2);
  writeFileSync(path.join(pd, '02-LAST-LOOK.md'), lastLookText('02', 'done', plansHash(pd, '02'), []));
  assert.deepEqual(lastLook(pd, '02'), { state: 'done', byHand: false });
  writeFileSync(path.join(pd, '02-02-PLAN.md'), 'two\r\n');
  assert.equal(lastLook(pd, '02').byHand, false, 'other line ends are no change');
  writeFileSync(path.join(pd, '02-02-PLAN.md'), 'other words\n');
  assert.deepEqual(lastLook(pd, '02'), { state: 'done', byHand: true });
});

test('a look that was cut off, or a file that cannot be read, is never done', () => {
  const pd = phase(2), f = path.join(pd, '02-LAST-LOOK.md');
  writeFileSync(f, lastLookText('02', 'part', plansHash(pd, '02'), []));
  assert.equal(lastLook(pd, '02').state, 'part');
  for (const t of ['', '# Last look\n\nlook: done\n', '---\nlook: fine\nplans: x\n---\n', '---\nlook: done\n---\n']) {
    writeFileSync(f, t);
    assert.equal(lastLook(pd, '02').state, 'missing', JSON.stringify(t));
  }
});

const L1: Left = { id: 'L1', plan: '2', task: '2.2', what: 'plan 1 answers 404, plan 2 waits for 410', test: 'asks for a book that is gone and wants 410', hand: '' };
const L3: Left = { id: 'L3', plan: '2', task: '2.1', what: 'a failed save closes the form', test: '', hand: '', screen: { lost: 'the text they wrote', change: 'the form stays open and says that it was not saved', owner: '' } };
const L2: Left = { id: 'L2', plan: '1', task: '', what: 'two plans speak of the same page in other words', test: '', hand: 'nobody can say it as a test: read both pages beside each other' };

test('what is left is read back as it was written, and a line that a person broke is said, never dropped', () => {
  const pd = phase(2), f = path.join(pd, '02-LAST-LOOK.md'), text = lastLookText('02', 'done', plansHash(pd, '02'), [L1, L2]);
  writeFileSync(f, text);
  assert.deepEqual(lastLeft(pd, '02'), { left: [L1, L2], broken: [] });
  writeFileSync(f, text.replace(/^test: .*$/m, ''));
  assert.deepEqual(lastLeft(pd, '02'), { left: [L2], broken: ['L1'] });
  assert.deepEqual(lastLeft(phase(2), '02'), { left: [], broken: [] });
  writeFileSync(f, lastLookText('02', 'done', plansHash(pd, '02'), [{ ...L1, what: 'one\n## L9 — plan 1\ntwo' }]));
  assert.deepEqual(lastLeft(pd, '02').left.map((x) => [x.id, x.what]), [['L1', 'one ## L9 — plan 1 two']], 'words of a reader make no entry of their own');
});

const task = (id: string, o: Partial<PlanTask> = {}): PlanTask => ({ id, name: id, files: [], read_first: [], test_first: `a test of ${id}`, action: 'x', creates: [], proves: [], hard: [], checks: [], done: ['it works'], by_hand: [], ...o });
const plans = (): PlanData => ({ plans: ['1', '2'].map((id) => ({ id, title: id, objective: id, depends_on: [], truths: ['it is there'], links: [], wave: 1, tasks: [task(`${id}.1`), task(`${id}.2`, { test_first: 'none: only words' })] })), risks: [], threats: [], new_packages: [], assumptions: [], out_of_scope: [], answers: [] });

test('a serious one that is left is a must-have of the plan that has to change: its test comes first', () => {
  const was = plans(), now = mustHaves(was, [L1]), [one, two] = now.plans;
  assert.deepEqual(one, was.plans[0], 'the other plan stays as it was');
  assert.deepEqual(two?.truths, ['it is there', 'This clash is gone: plan 1 answers 404, plan 2 waits for 410 (last look L1)']);
  assert.deepEqual(two?.tasks[0], was.plans[1]?.tasks[0], 'and the other task');
  assert.match(two?.tasks[1]?.test_first ?? '', /^First, before any other change: a test that asks for a book that is gone and wants 410\. It is red while this is so: plan 1 answers 404/);
  assert.doesNotMatch(two?.tasks[1]?.test_first ?? '', /none:/, 'there is a test now');
  assert.deepEqual(two?.tasks[1]?.done, ['it works', 'The test of last look L1 was red first and is green now']);
  assert.deepEqual(mustHaves(now, [L1]), now, 'twice is once');
  assert.deepEqual(was, plans(), 'what was handed over is not changed');
});

test('one that no test can show goes to the checks by hand, and is no must-have that a program would call proven', () => {
  const now = mustHaves(plans(), [L2]), t = now.plans[0]?.tasks[0];
  assert.deepEqual(t?.by_hand, ['two plans speak of the same page in other words (last look L2): nobody can say it as a test: read both pages beside each other']);
  assert.deepEqual([now.plans[0]?.truths, t?.done, t?.test_first], [['it is there'], ['it works'], 'a test of 1.1']);
});

test('a plan or a task that is not there is no reason to lose the finding', () => {
  assert.match(JSON.stringify(mustHaves(plans(), [{ ...L1, task: '2.9' }]).plans[1]?.tasks[0]), /last look L1/);
  assert.throws(() => mustHaves(plans(), [{ ...L1, plan: '7' }]), /L1.*plan 7/);
});

test('one that only a new screen behaviour mends waits for the owner: asked once, and no duty of the builder', () => {
  const pd = phase(2), f = path.join(pd, '02-LAST-LOOK.md'), put = (left: Left[], look: 'done' | 'part' = 'done'): void => writeFileSync(f, lastLookText('02', look, plansHash(pd, '02'), left));
  put([L1, L3]);
  assert.deepEqual(lastLeft(pd, '02'), { left: [L1, L3], broken: [] });
  assert.equal(lastLook(pd, '02').state, 'ask');
  assert.deepEqual(mustHaves(plans(), [L3]), plans(), 'a builder never invents a screen that nobody agreed');
  const said: Left = { ...L3, screen: { ...(L3.screen as NonNullable<Left['screen']>), owner: 'as it is: "rare enough"' } };
  put([L1, said]);
  assert.deepEqual(lastLeft(pd, '02').left, [L1, said]);
  assert.equal(lastLook(pd, '02').state, 'done', 'answered: not asked again');
  put([L3], 'part');
  assert.equal(lastLook(pd, '02').state, 'part', 'the look is finished first: all such in one question');
  put([L1, L3]);
  writeFileSync(f, readFileSync(f, 'utf8').replace(/^lost: .*$/m, ''));
  assert.deepEqual(lastLeft(pd, '02'), { left: [L1], broken: ['L3'] });
  assert.equal(lastLook(pd, '02').state, 'missing', 'one that nobody can read may be such a one: never on to the build');
});

test('a squeezed memory: the log of a session says how often it was compacted, and no log is not the same as never', () => {
  const home = mkdtempSync(path.join(tmpdir(), 'gsdt-compact-')), dir = path.join(home, 'projects', '-some-place');
  try {
    mkdirSync(dir, { recursive: true });
    const line = (o: object): string => `${JSON.stringify(o)}\n`, cut = line({ type: 'system', subtype: 'compact_boundary' });
    const say = line({ type: 'user', message: { content: 'a text that names "subtype":"compact_boundary" is no compaction' } });
    writeFileSync(path.join(dir, 'clean.jsonl'), say);
    writeFileSync(path.join(dir, 'twice.jsonl'), say + cut + say + cut);
    writeFileSync(path.join(dir, 'torn.jsonl'), `${say}${cut}{"type":"us`);
    writeFileSync(path.join(dir, 'empty.jsonl'), '');
    assert.equal(compactions('clean', home), 0);
    assert.equal(compactions('twice', home), 2);
    assert.equal(compactions('torn', home), 1, 'a last line cut off by a stop does not hide the others');
    assert.equal(compactions('empty', home), null, 'nothing in it: not known');
    assert.equal(compactions('nowhere', home), null, 'no log: not known');
    assert.equal(compactions('', home), null);
    assert.equal(compactions('../-some-place/twice', home), null, 'an id is never a path');
    assert.equal(compactions('clean', path.join(home, 'none')), null, 'no folder: not known');
  } finally { rmSync(home, { recursive: true, force: true }); }
});

// ── the rules that a plan sets for each one of a kind, and the tasks that forgot them ──
const ruled = (): PlanData => { const d = plans(); (d.plans[0]!.tasks[0] as PlanTask).action = 'Every button gets the class "wide".'; (d.plans[0]!.tasks[1] as PlanTask).action = 'The save button gets the class "wide".'; (d.plans[1]!.tasks[0] as PlanTask).action = 'Add a close button.'; return d; };
const kept = (t: string, w: string, o: object = {}): object => ({ task: t, words: w, fault: false, why: '', weight: 'small', ...o });
const rule = (tasks: object[], said_in = '1.1'): object => ({ rules: [{ rule: 'every button is wide', said_in, tasks }] });
const asked = (answers: unknown[]): { ask: (p: string) => Promise<unknown>; sent: string[] } => { const sent: string[] = []; return { sent, ask: async (p) => { sent.push(p); return answers[sent.length - 1] ?? null; } }; };
const group1 = (p: string): number => Number(p);

test('the rules: a task that says nothing is a finding with its own number, one whose words stand there is none', async () => {
  const a = asked([rule([kept('1.2', 'the save button gets the class wide'), kept('task 2.1', '', { fault: true, why: 'the close button stays narrow', weight: 'serious' })])]);
  const r = await rulesLook(ruled(), group1, a.ask, 'START');
  assert.deepEqual(r, { rules: 1, unanswered: [], found: [{ tasks: ['2.1'], serious: true, text: 'task 2.1 does not keep this rule of task 1.1: "every button is wide". the close button stays narrow' }] });
  assert.equal(a.sent.length, 1);
  assert.equal(a.sent[0], 'START');
});

test('the rules: words that do not stand in the task prove nothing; it is asked once more, and what stays open is said', async () => {
  const invented = rule([kept('2.1', 'the close button is wide too')]), a = asked([invented, invented]);
  const r = await rulesLook(ruled(), group1, a.ask, 'START');
  assert.equal(a.sent.length, 2);
  assert.match(a.sent[1] as string, /"every button is wide": 2\.1/);
  assert.deepEqual(r.unanswered, ['"every button is wide" (2.1)']);
  assert.deepEqual(r.found, []);
});

test('the rules: an answer without its list is never "there is no rule"; the whole question is asked once more', async () => {
  const a = asked([{ findings: [] }, null]), r = await rulesLook(ruled(), group1, a.ask, 'START');
  assert.deepEqual(a.sent, ['START', 'START']);
  assert.deepEqual(r.unanswered, ['which rules the plans set']);
  const b = asked([null, { rules: [] }]);
  assert.deepEqual(await rulesLook(ruled(), group1, b.ask, 'START'), { rules: 0, unanswered: [], found: [] });
});

test('the rules: broken seriously in one task, its small places count too, each group for itself', async () => {
  const f = (t: string, weight: string): object => kept(t, '', { fault: true, why: `${t} is narrow`, weight });
  const r = await rulesLook(ruled(), group1, asked([rule([f('1.2', 'small'), f('2.1', 'serious'), f('2.2', 'small')])]).ask, 'START');
  assert.deepEqual(r.found.map((x) => [x.tasks, x.serious]), [[['1.2'], true], [['2.1', '2.2'], true]]);
  const s = await rulesLook(ruled(), group1, asked([rule([f('2.1', 'small')])]).ask, 'START');
  assert.deepEqual(s.found.map((x) => x.serious), [false]);
});

test('the reader of the last look sees what each test expects when there is room; the look after a replan is asked as before', () => {
  const d = ruled(); (d.plans[1]!.tasks[1] as PlanTask).proves = [{ id: 'R1', by: 'a test', expect: 'exactly six columns' }] as unknown as PlanTask['proves']; (d.plans[1]!.tasks[1] as PlanTask).checks = ['npm test '.repeat(300)] as unknown as PlanTask['checks'];
  const text = (tests: boolean): string => (plansTogether(d, group1, 1400, tests) as { text: string }[])[0]!.text;
  assert.match(text(true), /tests: a test: exactly six columns/);
  assert.doesNotMatch(text(false), /exactly six columns/);
  const o = { n: '2', title: 'x', read: ['a.md'], changed: [], gone: [], plans: 'PLANS' };
  assert.match(togetherPrompt({ ...o, last: true }), /4\. What a test of one plan expects/);
  assert.doesNotMatch(togetherPrompt({ ...o, last: true }), /Changed in this replan/);
  assert.doesNotMatch(togetherPrompt({ ...o, changed: ['02'] }), /4\. What a test/);
  const q = rulesPrompt({ n: '2', title: 'x', read: ['a.md'], plans: 'PLANS', found: ['plan 1 says A, plan 2 says B'] });
  for (const x of [/PLANS/, /At most 15 rules/, /plan 1 says A, plan 2 says B/, /a\.md/]) assert.match(q, x);
  assert.doesNotMatch(q, /You held all plans/);
});

test('two readers: the same finding of both is one and keeps the words of both; anything less sure stays two', () => {
  const say = (text: string, o: object = {}): Parameters<typeof joinSaid>[0][0][0] => ({ group: 1, serious: false, plans: [1, 2], text, ...o });
  const a = say('plan 1 closes the form after saving and plan 2 waits for the open form'), b = say('plan 2 waits for the open form, but plan 1 closes that form after saving', { plans: [2, 1], serious: true });
  const one = joinSaid([[a], [b]]);
  assert.equal(one.length, 1);
  assert.equal(one[0]?.serious, true, 'serious for one is serious');
  assert.ok(one[0]?.text.includes(a.text) && one[0].text.includes(b.text));
  assert.equal(joinSaid([[a], [{ ...b, plans: [1, 3] }]]).length, 2, 'other plans');
  assert.equal(joinSaid([[a], [{ ...b, group: 2 }]]).length, 2, 'another group');
  assert.equal(joinSaid([[a], [say('the price has two decimals here and none there')]]).length, 2, 'other words');
  assert.equal(joinSaid([[a, b], []]).length, 2, 'two of one reader are never joined');
  assert.equal(joinSaid([[a], [a]])[0]?.text, a.text);
});

test('of the plans of a clash the one that is built last, by the waves; what it does not wait for yet is said, and a circle too', () => {
  const p = (id: string, wave: number, ...depends_on: string[]): object => ({ id, wave, depends_on, tasks: [] }), of = (plans: object[], ...ids: number[]): unknown => builtLast({ plans } as never, ids);
  assert.deepEqual(of([p('01', 1), p('02', 3, '05'), p('05', 2, '01')], 2, 5), { plan: '02', waits: [], circle: false });
  assert.deepEqual(of([p('01', 1), p('02', 3, '05'), p('05', 2, '01')], 1, 2), { plan: '02', waits: [], circle: false }, 'it waits by way of another one');
  assert.deepEqual(of([p('01', 1), p('02', 2, '01'), p('03', 2, '01')], 2, 3), { plan: '03', waits: ['02'], circle: false }, 'side by side');
  assert.deepEqual(of([p('02', 0, '03'), p('03', 0, '04'), p('04', 0, '03')], 3, 4), { plan: '04', waits: [], circle: false });
  assert.deepEqual(of([p('02', 1, '03'), p('03', 1)], 2, 3), { plan: '03', waits: ['02'], circle: true }, 'it is waited for');
  assert.equal(of([p('01', 1)], 9), null);
});

test('two answers about one finding: one offers a test, the other says that only a change of a screen helps: the question to the owner wins', () => {
  const x = { group: 1, serious: true, plans: [1, 2], text: 'on a phone the total is out of sight of the clerk' }, t = { test: 'the total is seen', hand: '', change: '', lost: '' }, q = { test: '', hand: '', change: 'the total stands on top', lost: 'what they pay' };
  for (const [a, b] of [[t, q], [q, t]]) assert.deepEqual(joinSaid([[{ ...x, hold: a }], [{ ...x, hold: b }]]).map((y) => (y as { hold?: unknown }).hold), [q]);
  assert.deepEqual((joinSaid([[{ ...x }], [{ ...x, hold: t }]])[0] as { hold?: unknown }).hold, t, 'the only word there is');
});
