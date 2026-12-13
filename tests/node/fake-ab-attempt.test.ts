import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test, type TestContext } from 'node:test';

const runner = path.resolve(import.meta.dirname, '../fixtures/fake-ab/record-attempt.mjs');
function attempt(t: TestContext) {
  const dir = mkdtempSync(path.join(tmpdir(), 'gsdt-attempt-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'attempt.jsonl');
  const records = () => readFileSync(file, 'utf8').trimEnd().split('\n').map(line => JSON.parse(line));
  return { file, records };
}

test('attempt journal preserves a failing exit and refuses to overwrite it on retry', (t) => {
  const { file, records } = attempt(t);
  const run = () => spawnSync(process.execPath, [runner, file, '--', process.execPath, '-e', 'process.exit(7)']);
  assert.equal(run().status, 7);
  const events = records();
  assert.deepEqual(events.map(e => e.event), ['started', 'exited']);
  assert.equal(events[1].exitCode, 7);
  assert.ok(events[1].elapsedMs >= 0);
  assert.notEqual(run().status, 0);
  assert.deepEqual(records(), events);
});

test('attempt journal records an interruption without waiting for provider JSON', { skip: process.platform === 'win32' }, async (t) => {
  const { file, records } = attempt(t);
  const proc = spawn(process.execPath, [runner, file, '--', process.execPath, '-e',
    'console.log("ready"); setTimeout(() => {}, 30000);'], { stdio: ['ignore', 'pipe', 'inherit'] });
  const closed = once(proc, 'close');
  await once(proc.stdout, 'data');
  assert.deepEqual(records().map(e => e.event), ['started']);
  proc.kill('SIGTERM');
  assert.equal((await closed)[0], 143);
  assert.deepEqual(records().map(e => e.event), ['started', 'interrupted']);
});
