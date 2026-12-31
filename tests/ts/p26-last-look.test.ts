// tests/ts/p26-last-look.test.ts — src/last-look.ts: the look at all plans once before the build of a phase in groups: is it asked for,
// done, cut off, and were plans changed by hand after it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { plansHash } from '../../src/common.ts';
import { lastLook, lastLookText } from '../../src/last-look.ts';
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
