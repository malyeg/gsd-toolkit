import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { appendFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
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

const reporter = path.resolve(import.meta.dirname, '../fixtures/fake-ab/report-attempt-usage.mjs');
function report(...files: string[]) {
  const result = spawnSync(process.execPath, [reporter, ...files], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout).attempts;
}

function command(file: string, provider: string, role: string, step: string, events: object[], tail = '') {
  const input = events.map(event => JSON.stringify(event) + '\n').join('');
  return [runner, file, '--provider', provider, '--role', role, '--step', step, '--',
    process.execPath, '-e', `process.stdout.write(${JSON.stringify(input)}); ${tail}`];
}

test('Claude journal deduplicates parallel messages and attributes completed helpers and missing usage', (t) => {
  const { file } = attempt(t);
  const usage = { input_tokens: 4, cache_read_input_tokens: 20, output_tokens: 1 };
  const parent = { type: 'assistant', session_id: 'a', message: { id: 'msg-parent', usage } };
  const helperCall = (id: string, background = false) => ({ type: 'tool_use', id, name: 'Agent',
    input: { subagent_type: 'researcher', run_in_background: background } });
  const events = [
    { ...parent, message: { ...parent.message, content: [helperCall('tool-a')] } },
    { ...parent, message: { ...parent.message, content: [helperCall('tool-b', true), helperCall('tool-c')] } },
    { type: 'assistant', parent_tool_use_id: 'tool-a', message: { id: 'msg-child', usage } },
    { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'tool-a' }] },
      tool_use_result: { totalTokens: 38 } },
    { type: 'system', subtype: 'task_started', task_id: 'task-b', tool_use_id: 'tool-b', task_type: 'local_agent' },
    { type: 'system', subtype: 'task_notification', task_id: 'task-b', status: 'completed',
      usage: { total_tokens: 100 } },
    { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'tool-c', is_error: true }] } },
    { type: 'result', usage: { ...usage, output_tokens: 8 }, total_cost_usd: 0.15,
      modelUsage: { model: { inputTokens: 50, cacheReadInputTokens: 120, outputTokens: 24 } } },
  ];
  const result = spawnSync(process.execPath, command(file, 'claude', 'parent', 'plan', events), { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.stdout.trimEnd().split('\n').map(line => JSON.parse(line)), events);
  const [summary] = report(file, file);
  assert.equal(report(file, file).length, 1);
  assert.equal(summary.step, 'plan');
  assert.equal(summary.scopes[0].status, 'complete');
  assert.deepEqual(summary.scopes[0].usage, { uncachedInputTokens: 4, cachedInputTokens: 20, outputTokens: 8 });
  assert.equal(summary.scopes[1].usage.providerTotalTokens, 38);
  assert.equal(summary.scopes[1].usage.outputTokens, undefined);
  assert.equal(summary.scopes[2].usage.providerTotalTokens, 100);
  assert.equal(summary.scopes[3].status, 'missing');
  assert.equal(summary.wholeTree.usage.estimatedCostUsd, 0.15);
});

test('interrupted Claude attempt retains observed input and marks unfinished model calls and helpers', {
  skip: process.platform === 'win32',
}, async (t) => {
  const { file } = attempt(t);
  const events = [
    { type: 'assistant', message: { id: 'a', content: [{ type: 'tool_use', id: 'helper', name: 'Task' }] } },
    { type: 'stream_event', event: { type: 'message_start', message: { id: 'b',
      usage: { input_tokens: 14, cache_read_input_tokens: 60, output_tokens: 1 } } } },
  ];
  const proc = spawn(process.execPath, command(file, 'claude', 'parent', 'execute', events,
    'setTimeout(() => {}, 30000);'), { stdio: ['ignore', 'pipe', 'inherit'] });
  const closed = once(proc, 'close');
  await once(proc.stdout, 'data');
  const [live] = report(file);
  assert.equal(live.scopes[0].status, 'in-flight');
  proc.kill('SIGTERM');
  assert.equal((await closed)[0], 143);
  const [stopped] = report(file);
  assert.equal(stopped.execution, 'interrupted');
  assert.equal(stopped.scopes[0].status, 'partial');
  assert.equal(stopped.scopes[0].unfinishedModelCalls, 1);
  assert.deepEqual(stopped.scopes[0].usage, { uncachedInputTokens: 14, cachedInputTokens: 60 });
  assert.equal(stopped.scopes[1].status, 'in-flight');
  assert.equal(stopped.wholeTree.status, 'missing');
});

test('Codex reviewer threads report deltas and a missing baseline across an incomplete invocation', (t) => {
  const { file } = attempt(t);
  const snapshots = [[30, 20], [50, 25], null, [100, 40]];
  const files = snapshots.map((usage, i) => {
    const log = file + i;
    const events: object[] = [{ type: 'thread.started', thread_id: 'review-thread' }, { type: 'turn.started' }];
    if (usage) events.push({ type: 'turn.completed', usage: {
      input_tokens: usage[0], cached_input_tokens: usage[1], output_tokens: 10 + i,
    } });
    assert.equal(spawnSync(process.execPath, command(log, 'codex', 'reviewer', 'review', events)).status, 0);
    return log;
  });
  const rows = report(...files.reverse());
  assert.deepEqual(rows.map(row => row.scopes[0].usage?.uncachedInputTokens), [10, 15, undefined, undefined]);
  assert.deepEqual(rows.map(row => row.scopes[0].status), ['complete', 'complete', 'missing', 'missing']);
  assert.ok(rows.every(row => row.scopes[0].role === 'reviewer' && row.step === 'review'));
});

test('Claude resumption differences tree totals and retains per-turn parent usage with a torn journal suffix', (t) => {
  const { file } = attempt(t);
  const snapshots = [8, 15];
  const files = snapshots.map((outputTokens, i) => {
    const log = file + i;
    const events = [{ type: 'result', session_id: 'claude-session', uuid: 'result-' + i,
      usage: { input_tokens: 12, cache_read_input_tokens: 19, output_tokens: 3 },
      total_cost_usd: (1 + i) / 8, modelUsage: { model: { outputTokens } } }];
    assert.equal(spawnSync(process.execPath, command(log, 'claude', 'parent', 'plan', events)).status, 0);
    return log;
  });
  appendFileSync(files[1], '{"event":');
  const rows = report(...files);
  assert.deepEqual(rows.map(row => row.wholeTree.usage.outputTokens), [8, 7]);
  assert.deepEqual(rows.map(row => row.wholeTree.usage.estimatedCostUsd), [0.125, 0.125]);
  assert.deepEqual(rows.map(row => row.scopes[0].usage.outputTokens), [3, 3]);
});

test('Claude distinguishes a reset from a nested receipt and reports work after the last root receipt', (t) => {
  const { file } = attempt(t);
  const receipt = (session: string, id: string, input: number, parent?: string) => ({
    type: 'result', session_id: session, parent_tool_use_id: parent, uuid: id, total_cost_usd: input / 8,
    usage: { input_tokens: input, cache_read_input_tokens: 12, output_tokens: 3 },
    modelUsage: { model: { inputTokens: input } },
  });
  const events = [
    { type: 'system', subtype: 'init', session_id: 'first' },
    receipt('first', 'result1', 8),
    { type: 'conversation_reset', session_id: 'first', new_conversation_id: 'new-conversation' },
    { type: 'system', subtype: 'init', session_id: 'second' },
    receipt('second', 'result2', 16),
    receipt('nested', 'nested-receipt', 800, 'nested-tool'),
    receipt('unrelated', 'unrelated-receipt', 1600),
    { type: 'assistant', session_id: 'second', message: { id: 'unfinished', usage: {
      input_tokens: 4, cache_read_input_tokens: 15, output_tokens: 1,
    } } },
    { type: 'system', subtype: 'task_progress', session_id: 'second', tool_use_id: 'nested-tool',
      usage: { total_tokens: 31 } },
  ];
  assert.equal(spawnSync(process.execPath, command(file, 'claude', 'parent', 'plan', events)).status, 0);
  const [summary] = report(file);
  assert.equal(summary.session, 'second');
  assert.deepEqual(summary.scopes[0].usage, { uncachedInputTokens: 28, cachedInputTokens: 39, outputTokens: 6 });
  assert.equal(summary.scopes[0].status, 'partial');
  assert.equal(summary.scopes[1].observedTotalTokens, 31);
  assert.deepEqual(summary.wholeTree.sessions.map(s => [s.session, s.status, s.usage.estimatedCostUsd]),
    [['first', 'observed', 1], ['second', 'partial', 2]]);
});

test('multiple Codex turn receipts from the same invocation use the latest cumulative counters', (t) => {
  const { file } = attempt(t);
  const events = [
    { type: 'thread.started', thread_id: 'multi-turn' },
    { type: 'turn.started' },
    { type: 'turn.completed', usage: { input_tokens: 20, cached_input_tokens: 5, output_tokens: 4 } },
    { type: 'turn.started' },
    { type: 'turn.completed', usage: { input_tokens: 30, cached_input_tokens: 10, output_tokens: 6 } },
  ];
  assert.equal(spawnSync(process.execPath, command(file, 'codex', 'reviewer', 'review', events)).status, 0);
  const [summary] = report(file);
  assert.equal(summary.scopes[0].usage.uncachedInputTokens, 20);
  assert.equal(summary.scopes[0].usage.outputTokens, 6);
});

test('Claude attributes unique observed messages to tool-confirmed gates and pins helpers to their launch gate', (t) => {
  const { file } = attempt(t);
  const assistant = (id: string, input: number, content: object[] = [], scope: string | null = null) => ({
    type: 'assistant', session_id: 's', parent_tool_use_id: scope,
    message: { id, content, usage: { input_tokens: input, output_tokens: 1 } },
  });
  const bash = (id: string, command: string) => ({ type: 'tool_use', id, name: 'Bash', input: { command } });
  const reply = (id: string, output: string) => ({
    type: 'user', session_id: 's', message: { content: [{ type: 'tool_result', tool_use_id: id, content: output }] },
  });
  const events = [
    assistant('m1', 10, [bash('preview', 'gsdt-flow-next 1 --all')]),
    reply('preview', 'step=discuss'),
    assistant('m2', 20, [bash('gate-plan', 'date && gsdt-flow-next 1 2>&1')]),
    reply('gate-plan', 'timestamp\nstep=plan\nrun=/gsd-plan-phase 1'),
    assistant('m2', 20),
    assistant('m3', 30, [{ type: 'tool_use', id: 'research', name: 'Agent' }]),
    reply('unmatched', 'step=secure'),
    assistant('m4', 40, [bash('gate-review', 'gsdt-flow-next 1 --auto --json')]),
    reply('gate-review', '{"phase":"1","step":"review","run":"/gsd-review"}'),
    assistant('m5', 50, [bash('report-next', 'gsdt-flow-next 1 --checkpoint')]),
    reply('report-next', 'checkpoint=next: replan\nstep=replan'),
    assistant('helper-m1', 80, [], 'research'),
    { type: 'result', session_id: 's', usage: { input_tokens: 150, output_tokens: 37 } },
  ];
  assert.equal(spawnSync(process.execPath, command(file, 'claude', 'parent', 'multi-step', events)).status, 0);
  const [summary] = report(file);
  assert.deepEqual(summary.stepBoundaries.map(boundary => boundary.step), ['plan', 'review']);
  assert.deepEqual(summary.scopes[0].stepUsage.map(row => [row.step, row.messages, row.observedUsage.uncachedInputTokens]), [
    ['unattributed', 2, 30], ['plan', 2, 70], ['review', 1, 50],
  ]);
  assert.equal(summary.scopes[0].usage.outputTokens, 37);
  assert.equal(summary.scopes[0].stepUsage[1].observedUsage.outputTokens, undefined);
  assert.equal(summary.scopes[1].step, 'plan');
  assert.equal(summary.scopes[1].stepUsage[0].observedUsage.uncachedInputTokens, 80);
});

test('Codex receipts explicitly declared per-turn are additive', (t) => {
  const { file } = attempt(t);
  const events = [
    { type: 'thread.started', thread_id: 'delta-turns' },
    { type: 'turn.started' },
    { type: 'turn.completed', usage: { input_tokens: 20, cached_input_tokens: 5, output_tokens: 4 } },
    { type: 'turn.started' },
    { type: 'turn.completed', usage: { input_tokens: 10, cached_input_tokens: 5, output_tokens: 2 } },
  ];
  const args = command(file, 'codex', 'reviewer', 'review', events);
  args.splice(args.indexOf('--'), 0, '--codex-usage', 'per-turn');
  assert.equal(spawnSync(process.execPath, args).status, 0);
  const [summary] = report(file);
  assert.equal(summary.scopes[0].usage.uncachedInputTokens, 20);
  assert.equal(summary.scopes[0].usage.outputTokens, 6);
});

test('a resumed Claude session counts only growth and excludes empty reset receipts', (t) => {
  const { file } = attempt(t);
  const init = (session_id: string) => ({ type: 'system', subtype: 'init', session_id });
  const reset = (session_id: string) => ({ type: 'conversation_reset', session_id });
  const receipt = (session_id: string, uuid: string, cost: number, output = cost * 10) => ({
    type: 'result', session_id, uuid, total_cost_usd: cost,
    usage: { input_tokens: output, cache_read_input_tokens: output, output_tokens: output },
    modelUsage: cost ? { model: { inputTokens: cost * 10, outputTokens: cost * 10 } } : {},
  });
  const first = [
    init('a'), receipt('a', 'r1', 2), reset('a'),
    init('b'), receipt('b', 'r2', 0), receipt('b', 'r3', 1),
  ];
  const second = [
    init('a'), receipt('a', 'r4', 2, 0), receipt('a', 'r5', 3, 10), reset('a'),
    init('c'), receipt('c', 'r6', 0), receipt('c', 'r7', 1), reset('c'),
    init('d'), receipt('d', 'r8', 0),
  ];
  const files = [first, second].map((events, index) => {
    const log = file + index;
    assert.equal(spawnSync(process.execPath, command(log, 'claude', 'parent', 'multi-step', events)).status, 0);
    return log;
  });
  const rows = report(...files);
  assert.deepEqual(rows.flatMap(row => row.wholeTree.sessions.map(s =>
    [s.session, s.status, s.usage?.estimatedCostUsd])), [
    ['a', 'observed', 2], ['b', 'observed', 1], ['a', 'observed', 1],
    ['c', 'observed', 1], ['d', 'missing', undefined],
  ]);
  assert.equal(rows[1].scopes[0].status, 'partial');
  assert.equal(rows[1].scopes[0].usage.outputTokens, 20);
});
