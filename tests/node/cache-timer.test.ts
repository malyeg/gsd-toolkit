// cache-timer.test.ts — the Codex footer provider in mods/codex-cache-timer/provider.mjs, driven
// over stdin/stdout JSON-RPC as Codex drives it (one JSON object per line). No Codex here.
// gsdt-setup's side (registering it through the `codex` CLI) is in tests/ts/p11-setup.test.ts.
// Run: node --test tests/node/cache-timer.test.ts
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { afterEach, test } from 'node:test';

const PROVIDER = path.resolve(import.meta.dirname, '..', '..', 'mods', 'codex-cache-timer', 'provider.mjs');
const URI = 'ui://gsdt-cache/footer';

/** every child still running when a test ends is killed (a failed assertion must not hang the run) */
const live = new Set<ChildProcessWithoutNullStreams>();
afterEach(() => {
  for (const c of live) c.kill();
  live.clear();
});

type Msg = { jsonrpc: string; id: unknown; result?: Record<string, unknown>; error?: { code: number; message: string } };

/** a running provider: send a line, take the next answer line */
class Server {
  child: ChildProcessWithoutNullStreams;
  lines: string[] = [];
  waiting: Array<(l: string) => void> = [];
  nextId = 1;
  constructor(args: string[] = []) {
    this.child = spawn(process.execPath, [PROVIDER, ...args], { stdio: ['pipe', 'pipe', 'pipe'] });
    live.add(this.child);
    this.child.on('close', () => live.delete(this.child));
    createInterface({ input: this.child.stdout }).on('line', (l) => {
      const w = this.waiting.shift();
      if (w) w(l);
      else this.lines.push(l);
    });
  }
  send(line: string): void {
    this.child.stdin.write(`${line}\n`);
  }
  next(): Promise<Msg> {
    const l = this.lines.shift();
    if (l !== undefined) return Promise.resolve(JSON.parse(l) as Msg);
    return new Promise((resolve) => this.waiting.push((x) => resolve(JSON.parse(x) as Msg)));
  }
  async call(method: string, params?: unknown): Promise<Msg> {
    const id = this.nextId++;
    this.send(JSON.stringify({ jsonrpc: '2.0', id, method, ...(params === undefined ? {} : { params }) }));
    const m = await this.next();
    assert.equal(m.id, id);
    return m;
  }
  /** the footer text for a statusline state */
  async footer(state?: unknown): Promise<string> {
    const m = await this.call('resources/read', { uri: URI, ...(state === undefined ? {} : { _meta: { 'com.openai/codex-statusline-state': state } }) });
    const contents = (m.result as { contents: Array<{ uri: string; text: string }> }).contents;
    assert.equal(contents[0]?.uri, URI);
    return JSON.parse(contents[0]?.text ?? 'null') as string;
  }
  close(): Promise<number | null> {
    this.child.stdin.end();
    return new Promise((resolve) => this.child.on('close', (code) => resolve(code)));
  }
}

const state = (id: string, reads: number, writes: number, model = 'GPT-5.5') => ({
  thread: { id, model: { display_name: model }, usage: { total: { cache_read_input_tokens: reads, cache_write_input_tokens: writes } } },
});

test('initialize, tools/list, resources/list: the names Codex looks for', async () => {
  const s = new Server();
  const init = await s.call('initialize', { protocolVersion: '2025-06-18', capabilities: {} });
  assert.equal((init.result?.serverInfo as { name: string }).name, 'gsdt-cache-timer');
  const tools = (await s.call('tools/list')).result?.tools as Array<{ name: string; _meta: Record<string, { entrypoints: unknown[] }> }>;
  assert.equal(tools.length, 1);
  assert.equal(tools[0]?.name, 'statusline');
  assert.deepEqual(tools[0]?._meta['openai/ui']?.entrypoints[0], { type: 'statusline', resourceUri: URI });
  const res = (await s.call('resources/list')).result?.resources as Array<{ uri: string }>;
  assert.deepEqual(res.map((r) => r.uri), [URI]);
  assert.equal(await s.close(), 0);
});

test('resources/read: waits for activity, then counts down from the window', async () => {
  const s = new Server();
  assert.match(await s.footer(), /cache · waiting for activity/);
  assert.match(await s.footer({}), /cache · waiting for activity/);
  // the first sight of a thread: no increase seen yet
  const first = await s.footer(state('t1', 100, 10));
  assert.match(first, /^GPT-5\.5 {2}· {2}cache · waiting for activity$/);
  // a larger count right after: the window starts
  assert.match(await s.footer(state('t1', 200, 10)), /^GPT-5\.5 {2}· {2}cache ~(30:00|29:5\d)$/);
  // the same count again: still counting
  assert.match(await s.footer(state('t1', 200, 10)), /cache ~(30:00|29:5\d)/);
  // another thread: waiting again
  assert.match(await s.footer(state('t2', 500, 10)), /cache · waiting for activity/);
  assert.match(await s.footer(state('t2', 500, 20)), /cache ~(30:00|29:5\d)/);
  // a counter that went down: waiting
  assert.match(await s.footer(state('t2', 400, 20)), /cache · waiting for activity/);
  assert.equal(await s.close(), 0);
});

test('resources/read: the window comes from argv', async () => {
  const s = new Server(['45']);
  await s.footer(state('t1', 1, 1));
  assert.match(await s.footer(state('t1', 1, 2)), /cache ~(45:00|44:5\d)/);
  assert.equal(await s.close(), 0);
});

test('errors: unknown method, unknown resource, not JSON; a notification gets no answer', async () => {
  const s = new Server();
  assert.equal((await s.call('nope/nothing')).error?.code, -32601);
  assert.equal((await s.call('resources/read', { uri: 'ui://other' })).error?.code, -32602);
  s.send('this is not json');
  const bad = await s.next();
  assert.equal(bad.error?.code, -32700);
  assert.equal(bad.id, null);
  // a notification (no id), then a ping: the next line is the ping's answer
  s.send(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }));
  const ping = await s.call('ping');
  assert.deepEqual(ping.result, {});
  assert.equal(await s.close(), 0);
  assert.equal(s.lines.length, 0);
});

test('bad minutes on the command line: the process exits nonzero', () => {
  for (const m of ['0', 'abc', '1441']) {
    const r = spawnSync(process.execPath, [PROVIDER, m], { input: '', encoding: 'utf8' });
    assert.notEqual(r.status, 0, m);
  }
});
