import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { memoryBaseline, type MemoryBaseline } from './memory-baseline.ts';

const variants = ['A', 'B', 'C', 'D'] as const;
const selectiveVariants = ['A', 'B'] as const;
const kinds = ['single-agent', 'claude-to-codex', 'codex-to-claude', 'fresh-session', 'parallel-worktrees'] as const;
const providers = ['claude', 'codex'] as const;
type Variant = typeof variants[number];
type Candidate = Exclude<Variant, 'A'>;
type VariantRuns<T> = Record<'A' | 'B', T> & Partial<Record<'C' | 'D', T>>;
type Kind = typeof kinds[number];
type Provider = typeof providers[number];

type Run = {
  logs: string[];
  costMicros: number;
  correct: boolean;
  retainedDecisions: number;
  extraModelCalls: number;
};
type Scenario = { kind: Kind; expectedDecisions: number; runs: VariantRuns<Run> };
type Manifest = { currency: string; scenarios: Scenario[]; activeVariants: readonly Variant[] };

const zeroMetrics = () => ({
  inputTokens: 0, uncachedInputTokens: 0, cachedInputTokens: 0, cacheWriteInputTokens: 0,
  outputTokens: 0, reasoningOutputTokens: 0, tokens: 0, costMicros: 0, correctRuns: 0,
  expectedDecisions: 0, retainedDecisions: 0, decisionsLost: 0, extraModelCalls: 0,
});
type Metrics = ReturnType<typeof zeroMetrics>;
const metricKeys = Object.keys(zeroMetrics()) as (keyof Metrics)[];
type ComparedRun = { metrics: Metrics; delta: Metrics };
type ScenarioResult = { kind: Kind; runs: VariantRuns<ComparedRun> };
type Checks = {
  tokenNonIncrease: boolean;
  costNonIncrease: boolean;
  allTasksCorrect: boolean;
  allDecisionsRetained: boolean;
  handoffRetentionImproved: boolean;
  noExtraMandatoryModelCalls: boolean;
};

export type MemoryComparison = {
  currency: string;
  scenarios: ScenarioResult[];
  totals: VariantRuns<ComparedRun>;
  candidates: Record<'B', { eligible: boolean; checks: Checks }> & Partial<Record<'C' | 'D', { eligible: boolean; checks: Checks }>>;
};

function object(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function count(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

async function manifest(file: string): Promise<Manifest> {
  let data: Record<string, unknown>;
  try {
    data = object(JSON.parse(await readFile(file, 'utf8')));
  } catch {
    throw new Error('Could not read the comparison manifest as JSON.');
  }
  if (data.version !== 1 || typeof data.currency !== 'string' || !/^[A-Z]{3}$/.test(data.currency) || !Array.isArray(data.scenarios)) {
    throw new Error('Expected comparison manifest version 1, a three-letter currency, and scenarios.');
  }
  const names = new Set<string>();
  let activeVariants: readonly Variant[] = variants;
  const scenarios: Scenario[] = data.scenarios.map((value: unknown, i: number) => {
    const row = object(value);
    if (typeof row.name !== 'string' || !row.name.trim() || names.has(row.name.trim())) {
      throw new Error('Scenarios must have nonempty unique names.');
    }
    names.add(row.name.trim());
    const kind = kinds.find(k => k === row.kind);
    const expectedDecisions = row.expectedDecisions;
    if (!kind || !count(expectedDecisions) || expectedDecisions === 0) {
      throw new Error('Invalid scenario kind or expected decision count in scenario ' + (i + 1) + '.');
    }
    const values = object(row.runs);
    const rowVariants = Object.keys(values).length === selectiveVariants.length ? selectiveVariants : variants;
    if (Object.keys(values).length !== rowVariants.length || rowVariants.some(v => !Object.hasOwn(values, v))) {
      throw new Error('Each scenario must contain exactly two variants A and B or four variants A, B, C and D.');
    }
    if (i === 0) activeVariants = rowVariants;
    else if (activeVariants !== rowVariants) throw new Error('All scenarios must contain the same variants.');
    const runs = {} as VariantRuns<Run>;
    for (const v of activeVariants) {
      const run = object(values[v]);
      const { logs, costMicros, correct, retainedDecisions, extraModelCalls } = run;
      if (!Array.isArray(logs) || !logs.length || logs.some(log => typeof log !== 'string' || !log.trim()) ||
          !count(costMicros) || typeof correct !== 'boolean' || !count(retainedDecisions) ||
          retainedDecisions > expectedDecisions || !count(extraModelCalls)) {
        throw new Error('Invalid or missing measurements in scenario ' + (i + 1) + ' variant ' + v + '.');
      }
      runs[v] = { logs: logs.map(log => path.resolve(path.dirname(file), log as string)), costMicros, correct,
        retainedDecisions, extraModelCalls };
    }
    return { kind, expectedDecisions, runs };
  });
  if (kinds.some(kind => !scenarios.some(scenario => scenario.kind === kind))) {
    throw new Error('Include every required scenario kind.');
  }
  return { currency: data.currency, scenarios, activeVariants };
}

function add(target: Metrics, metrics: Metrics): void {
  for (const key of metricKeys) {
    target[key] += metrics[key];
    if (!count(target[key])) throw new Error('Aggregate measurements exceed the safe integer range.');
  }
}

function deltas(metrics: VariantRuns<Metrics>, activeVariants: readonly Variant[]): VariantRuns<ComparedRun> {
  const result = {} as VariantRuns<ComparedRun>;
  for (const v of activeVariants) {
    const measured = metrics[v]!;
    const delta = zeroMetrics();
    for (const key of metricKeys) delta[key] = measured[key] - metrics.A[key];
    result[v] = { metrics: measured, delta };
  }
  return result;
}

async function digest(file: string): Promise<string> {
  try {
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(file)) hash.update(chunk);
    return hash.digest('hex');
  } catch {
    throw new Error('Could not read a supplied JSONL file.');
  }
}

function requireCoverage(kind: Kind, sequence: Provider[]): string {
  const providerSet = [...new Set(sequence)].sort().join(',');
  if (kind === 'claude-to-codex' || kind === 'codex-to-claude') {
    const direction = sequence.filter((p, i) => p !== sequence[i - 1]).join('-to-');
    if (direction !== kind) throw new Error('A provider switch requires the matching provider sequence.');
  } else if (kind !== 'parallel-worktrees' && providerSet.includes(',')) {
    throw new Error('Single-agent and fresh-session scenarios require one provider.');
  }
  if ((kind === 'fresh-session' || kind === 'parallel-worktrees') && sequence.length < 2) {
    throw new Error('Fresh-session and parallel-worktrees scenarios require at least two sessions.');
  }
  return sequence.join(',');
}

const checkLabels: Record<keyof Checks, string> = {
  tokenNonIncrease: 'tokens increased',
  costNonIncrease: 'cost increased',
  allTasksCorrect: 'task correctness failed',
  allDecisionsRetained: 'important decisions lost',
  handoffRetentionImproved: 'no improvement in handoff retention',
  noExtraMandatoryModelCalls: 'extra mandatory model calls',
};

function linesFor(result: MemoryComparison, activeCandidates: Candidate[]): string[] {
  const base = result.totals.A.metrics;
  const lines = ['Compared ' + result.scenarios.length + ' scenarios. Cost in millionths of ' + result.currency + '.',
    'A totals tokens=' + base.tokens + ' cost=' + base.costMicros +
    ' retained=' + base.retainedDecisions + '/' + base.expectedDecisions];
  for (const v of activeCandidates) {
    const { metrics, delta } = result.totals[v]!;
    const { eligible, checks } = result.candidates[v]!;
    const reasons = (Object.keys(checks) as (keyof Checks)[]).filter(k => !checks[k]).map(k => checkLabels[k]);
    lines.push(v + ' totals tokens=' + metrics.tokens + ' tokenDelta=' + delta.tokens + ' cost=' + metrics.costMicros +
      ' costDelta=' + delta.costMicros + ' retained=' + metrics.retainedDecisions + '/' + metrics.expectedDecisions +
      ' ' + (eligible ? 'eligible' : 'ineligible (' + reasons.join(', ') + ')'));
  }
  return lines;
}

export async function compareMemory(file: string): Promise<{ result: MemoryComparison; lines: string[]; findings: boolean }> {
  const { currency, scenarios, activeVariants } = await manifest(file);
  const activeCandidates = activeVariants.filter((v): v is Candidate => v !== 'A');
  const allFiles: string[] = [];
  const digests = new Set<string>();
  const measured = {
    claude: { inputTokens: 0, outputTokens: 0, usageRecords: 0 },
    codex: { inputTokens: 0, outputTokens: 0, usageRecords: 0 },
  };
  const totals = Object.fromEntries(activeVariants.map(v => [v, zeroMetrics()])) as VariantRuns<Metrics>;
  const results: ScenarioResult[] = [];
  for (const scenario of scenarios) {
    const measurements = {} as VariantRuns<Metrics>;
    let baselineProviders = '';
    for (const v of activeVariants) {
      const run = scenario.runs[v]!;
      const sequence: Provider[] = [];
      const metrics = zeroMetrics();
      metrics.costMicros = run.costMicros;
      metrics.correctRuns = Number(run.correct);
      metrics.expectedDecisions = scenario.expectedDecisions;
      metrics.retainedDecisions = run.retainedDecisions;
      metrics.decisionsLost = scenario.expectedDecisions - run.retainedDecisions;
      metrics.extraModelCalls = run.extraModelCalls;

      for (const log of run.logs) {
        const baseline: MemoryBaseline = await memoryBaseline([log]);
        if (baseline.malformedLines || baseline.skippedUsageRecords) {
          throw new Error('A log has incomplete usage records.');
        }
        const present = providers.filter(p => baseline.providers[p].files);
        const provider = present[0];
        if (present.length !== 1 || !provider) throw new Error('Every log must contain usable usage from one provider.');
        const usage = baseline.providers[provider];
        const tokens = usage.inputTokens + usage.outputTokens;
        if (!usage.usageRecords || !count(tokens) || !tokens) {
          throw new Error('Every log must contain usable usage counts.');
        }
        const hash = await digest(log);
        if (digests.has(hash)) throw new Error('Logs were reused or copied.');
        digests.add(hash);
        allFiles.push(log);
        sequence.push(provider);
        add(metrics, { ...zeroMetrics(), inputTokens: usage.inputTokens, uncachedInputTokens: usage.uncachedInputTokens,
          cachedInputTokens: usage.cachedInputTokens, cacheWriteInputTokens: usage.cacheWriteInputTokens,
          outputTokens: usage.outputTokens, reasoningOutputTokens: usage.reasoningOutputTokens, tokens });
        measured[provider].inputTokens += usage.inputTokens;
        measured[provider].outputTokens += usage.outputTokens;
        measured[provider].usageRecords += usage.usageRecords;
      }
      const providerSequence = requireCoverage(scenario.kind, sequence);
      if (v === 'A') baselineProviders = providerSequence;
      else if (providerSequence !== baselineProviders) throw new Error('Provider sequence must match between variants in a scenario.');
      measurements[v] = metrics;
      add(totals[v]!, metrics);
    }
    results.push({ kind: scenario.kind, runs: deltas(measurements, activeVariants) });
  }

  // The baseline reader deduplicates usage identities across files. If joining all
  // runs changes their independently measured totals, some logs overlap.
  const combined = await memoryBaseline(allFiles);
  if (combined.duplicateFiles || combined.malformedLines || combined.skippedUsageRecords ||
      providers.some(p => (['inputTokens', 'outputTokens', 'usageRecords'] as const)
        .some(key => !count(measured[p][key]) || combined.providers[p][key] !== measured[p][key]))) {
    throw new Error('Logs were reused, overlapping or incomplete.');
  }

  const comparisons = {} as MemoryComparison['candidates'];
  for (const v of activeCandidates) {
    const total = totals[v]!;
    const checks: Checks = {
      tokenNonIncrease: total.tokens <= totals.A.tokens,
      costNonIncrease: total.costMicros <= totals.A.costMicros,
      allTasksCorrect: total.correctRuns === scenarios.length,
      allDecisionsRetained: total.decisionsLost === 0,
      handoffRetentionImproved: results.some(s => (s.kind === 'claude-to-codex' || s.kind === 'codex-to-claude') &&
        s.runs[v]!.delta.retainedDecisions > 0),
      noExtraMandatoryModelCalls: total.extraModelCalls === 0,
    };
    comparisons[v] = { checks, eligible: Object.values(checks).every(Boolean) };
  }
  const result: MemoryComparison = { currency, scenarios: results, totals: deltas(totals, activeVariants), candidates: comparisons };
  return { result, lines: linesFor(result, activeCandidates), findings: !activeCandidates.some(v => comparisons[v]!.eligible) };
}
