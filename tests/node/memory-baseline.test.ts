import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test, type TestContext } from 'node:test';

import { memoryBaseline } from '../../src/memory-baseline.ts';

function fixture(t: TestContext) {
  const dir = mkdtempSync(path.join(tmpdir(), 'gsdt-memory-baseline-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return (name: string, ...rows: unknown[]) => {
    const file = path.join(dir, name);
    writeFileSync(file, rows.map(row => typeof row === 'string' ? row : JSON.stringify(row)).join('\n') + '\n');
    return file;
  };
}

const codex = (input: number, cached: number, output: number) => ({
  type: 'event_msg', payload: { type: 'token_count', info: {
    total_token_usage: { input_tokens: input, cached_input_tokens: cached, output_tokens: output, reasoning_output_tokens: 2 },
    last_token_usage: { input_tokens: 10, cached_input_tokens: 4, output_tokens: 3 },
  } },
});

test('Codex counts cumulative usage once, even across repeated snapshots and file copies', async t => {
  const file = fixture(t);
  const session = { type: 'session_meta', payload: { id: 'synthetic-session', instructions: 'PRIVATE' } };
  const a = file('a.jsonl', session, codex(10, 4, 3), codex(10, 4, 3), codex(30, 14, 8));
  const b = file('b.jsonl', session, codex(10, 4, 3));
  const result = await memoryBaseline([a, b, a]);
  assert.deepEqual(result.providers.codex, {
    files: 2, usageRecords: 2, inputTokens: 30, uncachedInputTokens: 16,
    cachedInputTokens: 14, cacheWriteInputTokens: 0, outputTokens: 8, reasoningOutputTokens: 2,
  });
  assert.equal(result.filesRead, 2);
  assert.equal(result.duplicateFiles, 1);
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE|synthetic-session|\.jsonl/);
});

test('Claude merges duplicate assistant and streaming usage by message id and includes cache writes and reads', async t => {
  const file = fixture(t);
  const usage = { input_tokens: 10, cache_read_input_tokens: 20, cache_creation_input_tokens: 5, output_tokens: 1 };
  const assistant = (id: string, u: object) => ({ type: 'assistant', message: { id, usage: u } });
  const stream = (event: object) => ({ type: 'stream_event', event });
  const a = file('claude.jsonl', assistant('msg-1', usage), stream({ type: 'message_start', message: { id: 'msg-1', usage } }),
    stream({ type: 'message_delta', usage: { output_tokens: 9 } }), stream({ type: 'message_stop' }),
    assistant('msg-1', { ...usage, output_tokens: 3 }),
    assistant('msg-2', { input_tokens: 4, output_tokens: 2 }),
    { type: 'result', usage: { input_tokens: 1000, output_tokens: 1000 } });
  const result = await memoryBaseline([a]);
  assert.deepEqual(result.providers.claude, {
    files: 1, usageRecords: 2, inputTokens: 39, uncachedInputTokens: 14,
    cachedInputTokens: 20, cacheWriteInputTokens: 5, outputTokens: 11, reasoningOutputTokens: 0,
  });
});

test('unaccounted and malformed records are visible in coverage', async t => {
  const file = fixture(t);
  const log = file('mixed.jsonl', '{broken', { type: 'user', message: 'PRIVATE' },
    { type: 'event_msg', payload: { type: 'token_count', info: null } },
    { type: 'assistant', message: { id: 'missing', usage: { input_tokens: -2 } } });
  const result = await memoryBaseline([log]);
  assert.equal(result.malformedLines, 1);
  assert.equal(result.ignoredLines, 1);
  assert.equal(result.skippedUsageRecords, 2);
  assert.equal(result.providers.claude.usageRecords, 0);
  assert.equal(result.providers.codex.usageRecords, 0);
  await assert.rejects(memoryBaseline([file('bad.txt', codex(1, 0, 1))]));
  await assert.rejects(memoryBaseline([path.join(path.dirname(log), 'missing.jsonl')]));
});

test('Codex execution events count each distinct completed turn and skip duplicate completions', async t => {
  const file = fixture(t);
  const a = file('exec.jsonl', { type: 'thread.started', thread_id: 'thread' },
    { type: 'turn.started' }, { type: 'turn.completed', usage: { input_tokens: 10, cached_input_tokens: 4, output_tokens: 3 } },
    { type: 'turn.completed', usage: { input_tokens: 10, cached_input_tokens: 4, output_tokens: 3 } },
    { type: 'turn.started' }, { type: 'turn.completed', usage: { input_tokens: 10, cached_input_tokens: 4, output_tokens: 3 } });
  const { providers } = await memoryBaseline([a]);
  assert.equal(providers.codex.usageRecords, 2);
  assert.equal(providers.codex.inputTokens, 20);
  assert.equal(providers.codex.uncachedInputTokens, 12);
  assert.equal(providers.codex.outputTokens, 6);
});
