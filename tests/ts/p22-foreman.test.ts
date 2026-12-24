// The foreman (docs/plan-foreman.md, docs/plan-foreman-part1.md): its parts as functions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { Tracker, childrenOf, endProcs, parsePs, procAlive, procOf, startProgram } from '../../src/ai-run.ts';

const POSIX = process.platform !== 'win32';
const tmp = (): string => realpathSync(mkdtempSync(path.join(tmpdir(), 'gsdt-p22-')));

// ── starting and stopping a program (src/ai-run.ts) ─────────────────────────

test('ps rows: pid, parent, group and start time; a line that is none is left out', () => {
  const rows = parsePs('  12     1    12 Thu Dec 24 11:08:14 2026\n   13    12    13 Thu 24 Dec 11:08:15 2026\nnonsense\n');
  assert.deepEqual(rows, [{ pid: 12, ppid: 1, pgid: 12, start: 'Thu Dec 24 11:08:14 2026' }, { pid: 13, ppid: 12, pgid: 13, start: 'Thu 24 Dec 11:08:15 2026' }]);
});

test('childrenOf: children of children, and everything in the group, never the root itself', () => {
  const r = (pid: number, ppid: number, pgid: number) => ({ pid, ppid, pgid, start: 's' });
  assert.deepEqual(childrenOf([r(10, 1, 10), r(11, 10, 10), r(12, 11, 12), r(13, 1, 10), r(14, 1, 14)], 10).map((p) => p.pid).sort(), [11, 12, 13]);
});

test('a process is the same one only with the same start time', { skip: !POSIX }, () => {
  const me = procOf(process.pid);
  assert.ok(me !== null);
  assert.equal(procAlive(me), true);
  assert.equal(procAlive({ pid: me.pid, start: 'Thu Jan  1 00:00:00 1970' }), false);
});

test('startProgram: the input goes in, the output and the exit code come out', async () => {
  let said = '';
  const p = startProgram({ cmd: process.execPath, args: ['-e', 'process.stdin.on("data",d=>process.stdout.write("got "+d)).on("end",()=>process.exitCode=3)'], cwd: tmpdir(), env: process.env, input: 'hello', timeoutMs: 20_000, onOut: (s) => { said += s; } });
  const end = await p.done;
  assert.equal(said, 'got hello');
  assert.deepEqual([end.code, end.timedOut, end.stopped, end.startError], [3, false, false, '']);
});

test('startProgram: a program that is not there is said, not thrown', async () => {
  const end = await startProgram({ cmd: 'gsdt-no-such-program', args: [], cwd: tmpdir(), env: process.env, input: '', timeoutMs: 5000 }).done;
  assert.match(end.startError, /ENOENT/);
});

test('startProgram: output to a file, for a program that may outlive its starter', async () => {
  const dir = tmp();
  try {
    const end = await startProgram({ cmd: process.execPath, args: ['-e', 'console.log("a line")'], cwd: dir, env: process.env, input: '', timeoutMs: 20_000, outFile: `${dir}/out` }).done;
    assert.equal(end.code, 0);
    assert.equal(readFileSync(`${dir}/out`, 'utf8'), 'a line\n');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('startProgram: past the limit it is ended, also when it ignores the polite signal', { skip: !POSIX }, async () => {
  const t0 = Date.now();
  const p = startProgram({ cmd: process.execPath, args: ['-e', 'process.on("SIGTERM",()=>{});setInterval(()=>{},1000)'], cwd: tmpdir(), env: process.env, input: '', timeoutMs: 500, hardMs: 300 });
  const end = await p.done;
  assert.equal(end.timedOut, true);
  assert.ok(Date.now() - t0 < 5000);
});

test('Tracker: a helper that left the group and lost its parent is still known, and endProcs ends it', { skip: !POSIX }, async () => {
  // the program starts a helper in a group of its own, waits so it is seen, and ends
  const js = 'const c=require("child_process").spawn("sleep",["60"],{detached:true,stdio:"ignore"});c.unref();console.log(c.pid);setTimeout(()=>process.exit(0),900)';
  let said = '';
  const p = startProgram({ cmd: process.execPath, args: ['-e', js], cwd: tmpdir(), env: process.env, input: '', timeoutMs: 20_000, onOut: (s) => { said += s; } });
  const t = new Tracker(p.pid);
  const timer = setInterval(() => t.look(), 150);
  await p.done;
  clearInterval(timer);
  const helper = Number(said.trim());
  assert.deepEqual(t.living().map((x) => x.pid), [helper]);
  await endProcs(t.living(), 500);
  await sleep(50);
  assert.deepEqual(t.living(), []);
});
