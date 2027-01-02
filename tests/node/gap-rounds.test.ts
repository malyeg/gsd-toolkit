// The rounds of mending a gap (src/gap-rounds.ts): what code counts, and what it says to the owner.
import { it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gapCount, lookNow, openGaps, type Look } from '../../src/gap-rounds.ts';

const look = (report: string, code: string, status = 'gaps_found', app = code): Look => ({ at: '', report, status, code, app });

it('a round is a changed code and then a new report; the same look seen twice, or a report written anew alone, is none', () => {
  const first = look('r0', 'c0');
  assert.deepEqual(gapCount([first]), { rounds: 0, stop: '' });
  assert.deepEqual(gapCount([first, look('r1', 'c0')]), { rounds: 0, stop: '' }, 'no mend between');
  assert.deepEqual(gapCount([first, look('r0', 'c1')]), { rounds: 0, stop: '' }, 'mended, not checked');
  assert.deepEqual(gapCount([first, look('r0', 'c1'), look('r1', 'c1'), look('r1', 'c1')]), { rounds: 1, stop: '' });
  assert.deepEqual(gapCount([first, look('r1', 'c1'), look('r2', 'c2')]), { rounds: 2, stop: 'gap' });
});

it('a gap that closes in round 1 or 2 stops nothing', () => {
  assert.equal(gapCount([look('r0', 'c0'), look('r1', 'c1', 'passed')]).stop, '');
  assert.equal(gapCount([look('r0', 'c0'), look('r1', 'c1'), look('r2', 'c2', 'passed')]).stop, '');
  assert.equal(gapCount([look('r0', 'c0'), look('r1', 'c1'), look('r2', 'c2', 'human_needed')]).stop, '');
});

it('a third mend after the report of round 2 stops too, whatever that report says; a changed test alone does not', () => {
  const two = [look('r0', 'c0'), look('r1', 'c1', 'human_needed'), look('r2', 'c2', 'passed')];
  assert.deepEqual(gapCount([...two, look('r2', 'c3', 'passed', 'c2')]), { rounds: 2, stop: '' });
  assert.deepEqual(gapCount([...two, look('r2', 'c3', 'passed')]), { rounds: 2, stop: 'mend' });
});

it('a look at the worktree: what is not committed counts, .planning does not, a test is code and no app', () => {
  const d = mkdtempSync(path.join(tmpdir(), 'gaps-')), pd = `${d}/.planning/phases/01-x`, git = (...a: string[]): void => assert.equal(spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: d }).status, 0, a.join(' '));
  try {
    mkdirSync(pd, { recursive: true });
    mkdirSync(`${d}/tests`);
    assert.equal(lookNow(d, pd, '01'), null, 'no report');
    writeFileSync(`${pd}/01-VERIFICATION.md`, '---\nstatus: gaps_found\n---\n');
    writeFileSync(`${d}/app.js`, 'a\n');
    git('init', '-q');
    git('add', '.');
    git('commit', '-qm', 'one');
    const one = lookNow(d, pd, '01') as Look;
    assert.equal(one.status, 'gaps_found');
    writeFileSync(`${pd}/01-NOTES.md`, 'x\n');
    assert.deepEqual({ ...lookNow(d, pd, '01'), at: '' }, { ...one, at: '' }, 'papers are no mend');
    writeFileSync(`${d}/tests/app.test.js`, 'x\n');
    const test = lookNow(d, pd, '01') as Look;
    assert.notEqual(test.code, one.code);
    assert.equal(test.app, one.app);
    writeFileSync(`${d}/app.js`, 'b\n');
    const mended = lookNow(d, pd, '01') as Look;
    assert.notEqual(mended.app, one.app);
    git('add', '.');
    git('commit', '-qm', 'two');
    assert.deepEqual({ ...lookNow(d, pd, '01'), at: '' }, { ...mended, at: '' }, 'a commit alone is no mend');
    writeFileSync(`${pd}/01-VERIFICATION.md`, '---\nstat');
    assert.equal(lookNow(d, pd, '01'), null, 'half written');
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

it('the gaps that a report names, in its own words; none to read = said so', () => {
  const t = '---\nstatus: gaps_found\ngaps:\n  - truth: "A late answer is told to nobody else"\n    status: failed\n    reason: "the line comes back after another sign-in"\n  - truth: Save waits\n    status: partial\n---\n';
  assert.deepEqual(openGaps(t), ['A late answer is told to nobody else: the line comes back after another sign-in', 'Save waits']);
  assert.deepEqual(openGaps('---\nstatus: gaps_found\n---\n\n## Gaps\n\n- one\n'), []);
});
