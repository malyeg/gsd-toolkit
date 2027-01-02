// The rounds of mending a gap (src/gap-rounds.ts): what code counts, and what it says to the owner.
import { it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gapCount, looksOf, lookNow, openGaps, type Look } from '../../src/gap-rounds.ts';
import { startJob, waitJob, type JobAsk, type JobEnd } from '../../src/foreman-job.ts';
import { procOf } from '../../src/ai-run.ts';
import { takeWriter } from '../../src/writer-lock.ts';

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

it('after "one more round" one round is all there is', () => {
  assert.equal(gapCount([look('r0', 'c0'), look('r1', 'c1')], 1).stop, 'gap');
  assert.equal(gapCount([look('r0', 'c0'), look('r1', 'c1', 'passed')], 1).stop, '');
});

const skip = process.platform === 'win32' ? 'the foreman refuses on Windows' : false;
/** a job that mends and checks by itself: each step [app.js, status of the new report], 500 ms apart; then it goes on for ever, or ends */
async function watched(steps: [string, string][], more: string, graceMs = 1500): Promise<{ end: JobEnd; looks: Look[]; app: string }> {
  const root = mkdtempSync(path.join(tmpdir(), 'gap-job-')), wt = `${root}/wt`, pd = `${wt}/.planning/phases/01-x`, was = process.env.XDG_CONFIG_HOME;
  process.env.XDG_CONFIG_HOME = `${root}/config`;
  try {
    mkdirSync(pd, { recursive: true });
    writeFileSync(`${wt}/app.js`, '0\n');
    writeFileSync(`${pd}/01-VERIFICATION.md`, '---\nstatus: gaps_found\n---\n0\n');
    for (const a of [['init', '-q'], ['add', '.'], ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'one']]) assert.equal(spawnSync('git', a, { cwd: wt }).status, 0);
    const t = takeWriter(wt, { kind: 'foreman', phase: '1', holder: procOf(process.pid) });
    assert.ok(t.ok);
    const js = `const fs=require('fs'),s=${JSON.stringify(steps)};let i=0;const go=()=>{const x=s[i++];if(!x){${more};return}fs.writeFileSync('app.js',x[0]);fs.writeFileSync('.planning/phases/01-x/01-VERIFICATION.md','---\\nstatus: '+x[1]+'\\n---\\n'+i+'\\n');setTimeout(go,600)};setTimeout(go,600)`;
    const ask: JobAsk = { id: 'j1', step: 'gaps', top: wt, pd, token: t.token, cmd: process.execPath, args: ['-e', js], input: '', env: { PATH: process.env.PATH ?? '' }, limitMs: 20_000, idleMs: 20_000, graceMs: 300, gaps: { p: '01', before: [], limit: 2, graceMs, everyMs: 100 } };
    await startJob(`${root}/job`, ask);
    const end = await waitJob(`${root}/job`);
    return { end, looks: looksOf(`${root}/job`), app: spawnSync('cat', [`${wt}/app.js`], { encoding: 'utf8' }).stdout };
  } finally {
    if (was === undefined) delete process.env.XDG_CONFIG_HOME;
    else process.env.XDG_CONFIG_HOME = was;
    rmSync(root, { recursive: true, force: true });
  }
}

it('the watcher ends a job that goes on after round 2, and not before it had its time; what it wrote stays', { skip }, async () => {
  const r = await watched([['1', 'gaps_found'], ['2', 'gaps_found']], "setTimeout(()=>fs.writeFileSync('app.js','half'),300);setInterval(()=>{},1000)");
  assert.equal(r.end.how, 'rounds');
  assert.ok((r.end.ms ?? 0) >= 1200 + 1500, String(r.end.ms));
  assert.deepEqual(r.looks.map((x) => x.status).slice(0, 3), ['gaps_found', 'gaps_found', 'gaps_found']);
  assert.equal(gapCount(r.looks).rounds, 2);
  assert.equal(r.app, 'half');
});

it('a job that ends by itself after round 2, or whose gap is closed in it, is left alone', { skip }, async () => {
  const own = await watched([['1', 'gaps_found'], ['2', 'gaps_found']], 'process.exit(0)');
  assert.deepEqual([own.end.how, gapCount(own.looks).stop], ['ended', 'gap']);
  const closed = await watched([['1', 'gaps_found'], ['2', 'passed']], 'setTimeout(()=>process.exit(0),2500)', 500);
  assert.deepEqual([closed.end.how, gapCount(closed.looks).stop], ['ended', '']);
});

it('the watcher sees a third mend after a report that says passed', { skip }, async () => {
  const r = await watched([['1', 'human_needed'], ['2', 'passed']], "fs.writeFileSync('app.js','3');setInterval(()=>{},1000)", 500);
  assert.deepEqual([r.end.how, gapCount(r.looks).stop], ['rounds', 'mend']);
});

it('the gaps that a report names, in its own words; none to read = said so', () => {
  const t = '---\nstatus: gaps_found\ngaps:\n  - truth: "A late answer is told to nobody else"\n    status: failed\n    reason: "the line comes back after another sign-in"\n  - truth: Save waits\n    status: partial\n---\n';
  assert.deepEqual(openGaps(t), ['A late answer is told to nobody else: the line comes back after another sign-in', 'Save waits']);
  assert.deepEqual(openGaps(`---\ngaps:\n  - truth: "the line \\"Not saved\\" is late"\n  - truth: 'it''s late'\n---\n`), ['the line "Not saved" is late', "it's late"]);
  assert.deepEqual(openGaps('---\nstatus: gaps_found\n---\n\n## Gaps\n\n- one\n'), []);
});
