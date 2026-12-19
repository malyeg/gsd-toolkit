import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test, type TestContext } from 'node:test';

import { compareMemory } from '../../src/memory-compare.ts';

const kinds = ['single-agent', 'claude-to-codex', 'codex-to-claude', 'fresh-session', 'parallel-worktrees'];
const providerSequences = [['codex'], ['claude', 'codex'], ['codex', 'claude'], ['claude', 'claude'], ['codex', 'claude']];
const variants = ['A', 'B', 'C', 'D'] as const;
type Variant = typeof variants[number];
type Run = { logs: string[]; costMicros: number; correct: boolean; retainedDecisions: number; extraModelCalls: number };

function fixture(t: TestContext) {
  const dir = mkdtempSync(path.join(tmpdir(), 'gsdt-memory-compare-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const writeLog = (name: string, rows: unknown[]) => {
    writeFileSync(path.join(dir, name), rows.map(row => JSON.stringify(row)).join('\n') + '\n');
    return name;
  };
  const log = (name: string, provider: string, usage: number, identity = name) => {
    const counters = provider === 'codex'
      ? { input_tokens: usage - 2, output_tokens: 2, cached_input_tokens: 1, cache_write_input_tokens: 1, reasoning_output_tokens: 1 }
      : { input_tokens: usage - 4, output_tokens: 2, cache_read_input_tokens: 1, cache_creation_input_tokens: 1 };
    return writeLog(name, provider === 'codex' ? [
      { type: 'session_meta', payload: { id: identity, content: 'PRIVATE LOG' } },
      { type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: counters } } },
    ] : [{ type: 'assistant', message: { id: identity, usage: counters, content: 'PRIVATE LOG' } }]);
  };
  const scenarios = kinds.map((kind, i) => {
    const runs = {} as Record<Variant, Run>;
    for (const variant of variants) {
      const tokenAdjustment = variant === 'B' ? (i === 0 ? 2 : i === 1 ? -1 : 0) : variant === 'C' ? 1 : 0;
      runs[variant] = {
        logs: providerSequences[i]!.map((provider, j) => log(`private-${i}-${variant}-${j}.jsonl`, provider, 10 + tokenAdjustment)),
        costMicros: 100 + (variant === 'B' ? (i === 0 ? 10 : i === 1 ? -10 : 0) : variant === 'C' ? 1 : 0),
        correct: variant !== 'C' || i !== 0,
        retainedDecisions: (variant === 'A' || variant === 'D') && (i === 1 || i === 2) ? 1 : 2,
        extraModelCalls: variant === 'C' && i === 0 ? 1 : 0,
      };
    }
    return { name: 'PRIVATE WORKLOAD ' + i, kind, expectedDecisions: 2, runs };
  });
  const manifest = { version: 1, currency: 'USD', scenarios };
  const save = () => {
    const file = path.join(dir, 'manifest.json');
    writeFileSync(file, JSON.stringify(manifest));
    return file;
  };
  return { manifest, save, log, writeLog };
}

test('identical workloads compare total tokens, supplied costs, retention, correctness and extra calls with independent candidate gates', async t => {
  const { save } = fixture(t);
  const { result, lines, findings } = await compareMemory(save());
  assert.equal(findings, false);
  assert.equal(result.scenarios.length, 5);
  assert.equal(result.totals.A.metrics.tokens, 90);
  assert.equal(result.totals.A.metrics.uncachedInputTokens, 54);
  assert.equal(result.totals.A.metrics.cachedInputTokens, 9);
  assert.equal(result.totals.A.metrics.cacheWriteInputTokens, 9);
  assert.equal(result.totals.A.metrics.reasoningOutputTokens, 4);
  assert.equal(result.totals.B.delta.uncachedInputTokens, 0);
  assert.equal(lines.length, 5);
  assert.doesNotMatch(lines.join('\n'), /single-agent|claude-to-codex|codex-to-claude|fresh-session|parallel-worktrees/);
  assert.equal(result.totals.B.delta.tokens, 0);
  assert.equal(result.totals.B.delta.costMicros, 0);
  assert.equal(result.scenarios[0]!.runs.B.delta.tokens, 2);
  assert.equal(result.scenarios[1]!.runs.B.delta.tokens, -2);
  assert.equal(result.totals.B.delta.retainedDecisions, 2);
  assert.equal(result.totals.B.metrics.decisionsLost, 0);
  assert.equal(result.candidates.B.eligible, true);
  assert.equal(result.candidates.C.eligible, false);
  assert.deepEqual(result.candidates.C.checks, {
    tokenNonIncrease: false, costNonIncrease: false, allTasksCorrect: false,
    allDecisionsRetained: true, handoffRetentionImproved: true, noExtraMandatoryModelCalls: false,
  });
  assert.equal(result.candidates.D.eligible, false);
  assert.equal(result.candidates.D.checks.allDecisionsRetained, false);
  assert.equal(result.candidates.D.checks.handoffRetentionImproved, false);
  assert.doesNotMatch(JSON.stringify({ result, lines }), /PRIVATE|\.jsonl|manifest\.json|private-/);
});

test('selective-only comparisons produce the same A and B measurements without historical candidates', async t => {
  const { manifest, save } = fixture(t);
  const full = await compareMemory(save());
  for (const scenario of manifest.scenarios) {
    delete (scenario.runs as Partial<typeof scenario.runs>).C;
    delete (scenario.runs as Partial<typeof scenario.runs>).D;
  }
  const pair = await compareMemory(save());
  assert.equal(pair.findings, false);
  assert.deepEqual(Object.keys(pair.result.totals), ['A', 'B']);
  assert.deepEqual(Object.keys(pair.result.candidates), ['B']);
  assert.deepEqual(pair.result.candidates.B, full.result.candidates.B);
  assert.deepEqual(pair.result.totals.A, full.result.totals.A);
  assert.deepEqual(pair.result.totals.B, full.result.totals.B);
  assert.deepEqual(pair.lines, full.lines.slice(0, 3));
  for (const [i, scenario] of pair.result.scenarios.entries()) {
    assert.deepEqual(Object.keys(scenario.runs), ['A', 'B']);
    assert.deepEqual(scenario.runs.A, full.result.scenarios[i]!.runs.A);
    assert.deepEqual(scenario.runs.B, full.result.scenarios[i]!.runs.B);
  }
  manifest.scenarios[0]!.runs.B.correct = false;
  const failed = await compareMemory(save());
  assert.equal(failed.findings, true);
  assert.equal(failed.result.candidates.B.checks.allTasksCorrect, false);
  assert.match(failed.lines[2]!, /ineligible .*task correctness failed/);
  manifest.scenarios[0]!.runs.B.costMicros = -1;
  await assert.rejects(compareMemory(save()), /measurements/);
});

test('rejects mixing two and four variants across scenarios in either order', async t => {
  const { manifest, save } = fixture(t);
  const first = manifest.scenarios[0]!;
  delete (first.runs as Partial<typeof first.runs>).C;
  delete (first.runs as Partial<typeof first.runs>).D;
  await assert.rejects(compareMemory(save()), /same variants/);
  manifest.scenarios.reverse();
  await assert.rejects(compareMemory(save()), /same variants/);
});

test('no eligible candidate is a finding even when all decisions were already retained', async t => {
  const { manifest, save } = fixture(t);
  for (const scenario of manifest.scenarios) for (const variant of variants) {
    scenario.runs[variant].retainedDecisions = 2;
  }
  const { result, findings } = await compareMemory(save());
  assert.equal(findings, true);
  assert.equal(result.candidates.B.checks.allDecisionsRetained, true);
  assert.equal(result.candidates.B.checks.handoffRetentionImproved, false);
});

test('requires named scenarios of all five kinds and all four comparable variants', async t => {
  const { manifest, save } = fixture(t);
  const removed = manifest.scenarios.pop()!;
  await assert.rejects(compareMemory(save()), /required scenario/);
  manifest.scenarios.push(removed);
  const run = removed.runs.D;
  delete (removed.runs as Partial<typeof removed.runs>).D;
  await assert.rejects(compareMemory(save()), /four variants/);
  removed.runs.D = run;
  removed.name = manifest.scenarios[0]!.name;
  await assert.rejects(compareMemory(save()), /unique names/);
});

test('requires complete measurements, including provider switch and fresh-session coverage', async t => {
  const { manifest, save, log, writeLog } = fixture(t);
  const source = manifest.scenarios[1]!.runs.B;
  const original = source.logs;
  source.logs = [original[0]!];
  await assert.rejects(compareMemory(save()), /provider sequence/i);
  source.logs = original;
  const fresh = manifest.scenarios[3]!.runs.C;
  const originalFresh = fresh.logs;
  fresh.logs = [originalFresh[0]!];
  await assert.rejects(compareMemory(save()), /two sessions/);
  fresh.logs = originalFresh;
  const single = manifest.scenarios[0]!.runs.B;
  const originalSingle = single.logs;
  single.logs = [writeLog('missing-counts.jsonl', [{ type: 'user', message: 'PRIVATE LOG' }])];
  await assert.rejects(compareMemory(save()), /usable usage/);
  single.logs = [log('zero-counts.jsonl', 'codex', 2)];
  writeLog('zero-counts.jsonl', [{ type: 'turn.completed', usage: { input_tokens: 0, output_tokens: 0 } }]);
  await assert.rejects(compareMemory(save()), /usable usage/);
  single.logs = originalSingle;
  writeLog('broken.jsonl', [{ type: 'assistant', message: { id: 'bad', usage: { input_tokens: -1, output_tokens: 2 } } }]);
  single.logs = [log('valid.jsonl', 'codex', 10), 'broken.jsonl'];
  await assert.rejects(compareMemory(save()), /incomplete usage/);
});

test('requires valid supplied scores and does not guess prices or silently count reused logs', async t => {
  const { manifest, save, log } = fixture(t);
  const a = manifest.scenarios[0]!.runs.A;
  const b = manifest.scenarios[0]!.runs.B;
  b.costMicros = -1;
  await assert.rejects(compareMemory(save()), /measurements/);
  b.costMicros = 100;
  b.retainedDecisions = 3;
  await assert.rejects(compareMemory(save()), /measurements/);
  b.retainedDecisions = 2;
  b.logs = a.logs;
  await assert.rejects(compareMemory(save()), /reused|overlapping/);
  b.logs = [log('copied.jsonl', 'codex', 10, a.logs[0])];
  await assert.rejects(compareMemory(save()), /reused|overlapping/);
  b.logs = [log('resumed.jsonl', 'codex', 12, a.logs[0])];
  await assert.rejects(compareMemory(save()), /reused|overlapping/);
});

test('every variant uses the same ordered sequence of providers and number of sessions', async t => {
  const { manifest, save, log } = fixture(t);
  const parallel = manifest.scenarios[4]!.runs.D;
  parallel.logs.push(log('extra-codex.jsonl', 'codex', 10));
  await assert.rejects(compareMemory(save()), /provider sequence/i);
  parallel.logs.pop();
  parallel.logs.reverse();
  await assert.rejects(compareMemory(save()), /provider sequence/i);
});
