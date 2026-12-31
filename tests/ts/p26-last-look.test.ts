// tests/ts/p26-last-look.test.ts — src/last-look.ts: the look at all plans once before the build of a phase in groups: is it asked for,
// done, cut off, and were plans changed by hand after it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { compactions } from '../../src/compactions.ts';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { plansHash } from '../../src/common.ts';
import { lastLeft, lastLook, lastLookText, mustHaves } from '../../src/last-look.ts';
import type { Left } from '../../src/last-look.ts';
import type { PlanData, PlanTask } from '../../src/planner.ts';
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
