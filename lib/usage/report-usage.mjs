#!/usr/bin/env node
import { readFileSync, realpathSync } from 'node:fs';

const terminal = new Set(['exited', 'interrupted', 'launch-failed']);
const complete = usage => ['uncachedInputTokens', 'cachedInputTokens', 'outputTokens']
  .every(key => Object.hasOwn(usage, key));

function readJournal(file) {
  // A hard kill may leave an unterminated final write. Only consume complete records.
  const lines = readFileSync(file, 'utf8').split('\n');
  lines.pop();
  return { file, records: lines.filter(Boolean).map(line => JSON.parse(line)) };
}

function add(total, usage) {
  for (const [key, value] of Object.entries(usage)) {
    total[key] = (total[key] ?? 0) + value;
  }
  return total;
}

function difference(current, previous) {
  return Object.fromEntries(Object.entries(current).flatMap(([key, value]) =>
    previous[key] !== undefined && value >= previous[key] ? [[key, value - previous[key]]] : []));
}

function scopeStatus(usage, execution, final, observedTotalTokens) {
  if (execution === 'in-flight') return 'in-flight';
  if (final && complete(usage)) return 'complete';
  return Object.keys(usage).length || observedTotalTokens !== undefined ? 'partial' : 'missing';
}

function cumulativeUsage(provider, result) {
  if (provider === 'codex') return result.usage;
  const totals = Object.values(result.modelUsage ?? {}).reduce(add, {});
  if (result.estimatedCostUsd > 0 || (Object.keys(totals).length && result.estimatedCostUsd === 0)) {
    totals.estimatedCostUsd = result.estimatedCostUsd;
  }
  return totals;
}

function summarize({ file, records }, snapshots) {
  const start = records[0];
  if (start?.event !== 'started') throw new Error(`Attempt has no start record: ${file}`);
  const end = records.find(record => terminal.has(record.event));
  const execution = end?.event ?? 'in-flight';
  const root = { id: 'root', role: start.role, messages: new Map(), pending: new Set() };
  const scopes = new Map([['root', root]]);
  const sessions = new Map();
  let session;
  const initialStep = start.step === 'unattributed' || start.step === 'multi-step' ? undefined : start.step;
  let activeStep = initialStep;
  let stepSource = activeStep ? 'invocation' : 'unattributed';
  const boundaries = [];
  function sessionState(id) {
    if (!sessions.has(id)) {
      sessions.set(id, { parentUsage: {}, unreceipted: new Map(), receipts: new Set(),
        result: undefined, treeReceipt: undefined, working: false, reset: false });
    }
    return sessions.get(id);
  }

  for (const record of records) {
    if (record.event === 'started' || terminal.has(record.event)) continue;
    const context = sessionState(record.session ?? session);
    switch (record.event) {
      case 'provider-session':
        session = record.session;
        context.reset = Boolean(record.reset);
        if (context.reset) {
          activeStep = initialStep;
          stepSource = activeStep ? 'invocation' : 'unattributed';
        }
        break;
      case 'step-boundary':
        activeStep = record.step;
        stepSource = 'flow-next';
        boundaries.push({ step: record.step, at: record.providerAt ?? record.at, toolUseId: record.toolUseId });
        break;
      case 'scope-started':
        scopes.set(record.id, { id: record.id, role: record.role, agent: record.agent, session, step: activeStep, stepSource,
          messages: new Map(), pending: new Set() });
        break;
      case 'scope-progress':
        scopes.get(record.id).observedTotalTokens = record.usage.providerTotalTokens;
        break;
      case 'scope-ended': {
        const helper = scopes.get(record.id);
        helper.ended = record.status;
        Object.assign(helper, record.usage);
        break;
      }
      case 'provider-turn-started':
        context.working = true;
        break;
      case 'provider-usage': {
        const id = record.id ?? record.turn;
        if (id !== undefined && context.receipts.has(id)) break;
        context.receipts.add(id);
        if (start.provider === 'codex' && start.codexUsage === 'per-turn') {
          add(context.parentUsage, record.usage);
        } else if (start.provider === 'claude') {
          const tree = cumulativeUsage(start.provider, record);
          const measured = Object.keys(tree).length > 0;
          // Local commands such as /clear may emit an all-zero receipt before any model call.
          if (!measured && !Object.values(record.usage).some(value => value > 0)) break;
          if (measured) context.treeReceipt = record;
          const observed = [...context.unreceipted.values()].reduce(add, {});
          add(context.parentUsage, { ...observed, ...record.usage });
          context.unreceipted.clear();
        }
        context.result = record;
        context.working = false;
        break;
      }
      case 'model-call-started':
        scopes.get(record.scope).pending.add(record.id);
        if (record.scope === 'root') context.working = true;
        break;
      case 'model-call-ended':
        scopes.get(record.scope).pending.delete(record.id);
        break;
      case 'message-usage': {
        const scope = scopes.get(record.scope);
        const key = JSON.stringify([record.session, record.id]);
        const observed = scope.messages.get(key);
        const first = !observed;
        const label = observed ?? (scope === root ? { step: activeStep, stepSource } : scope);
        scope.messages.set(key, { step: label.step, stepSource: label.stepSource, usage: record.usage });
        if (scope === root && (first || context.unreceipted.has(key))) {
          context.unreceipted.set(key, record.usage);
          context.working = true;
        }
        break;
      }
    }
  }

  const parentUsage = {};
  const sessionTotals = [];
  const finalSession = sessions.get(session);
  const finalReceipt = Boolean(finalSession?.result) && !finalSession.working;
  for (const [id, context] of sessions) {
    if (id === undefined && sessions.size > 1 && !context.result && !context.working) continue;
    const previous = snapshots.get(JSON.stringify([start.provider, id]));
    const receipt = start.provider === 'claude' ? context.treeReceipt : context.result;
    const cumulative = receipt ? cumulativeUsage(start.provider, receipt) : {};
    const hasCumulative = Object.keys(cumulative).length > 0;
    const resumed = (start.resumed && !context.reset) || previous;
    const delta = !resumed ? cumulative
      : previous && !previous.gap ? difference(cumulative, previous.usage) : {};
    const helperActive = [...scopes.values()].some(scope => scope !== root && scope.session === id && !scope.ended);
    const partial = context.working || helperActive || receipt !== context.result ||
      (context === finalSession && execution !== 'exited');
    const totals = !hasCumulative ? { status: 'missing' }
      : Object.keys(delta).length ? { status: partial ? 'partial' : 'observed', usage: delta }
        : { status: 'baseline-missing', cumulative };
    sessionTotals.push({ session: id, ...totals });
    if (id) snapshots.set(JSON.stringify([start.provider, id]), { usage: cumulative, gap: !hasCumulative || partial });

    if (start.provider === 'codex') {
      add(parentUsage, start.codexUsage === 'per-turn' ? context.parentUsage : delta);
      if (start.codexUsage === 'per-turn' && id) snapshots.set(JSON.stringify([start.provider, id]), { gap: true });
    }
    else {
      add(parentUsage, context.parentUsage);
      add(parentUsage, [...context.unreceipted.values()].reduce(add, {}));
    }
  }
  const wholeTree = !sessionTotals.length ? { status: 'missing' }
    : sessionTotals.length === 1 ? sessionTotals[0]
      : { status: sessionTotals.every(total => total.status === 'observed') ? 'observed' : 'partial',
        sessions: sessionTotals };

  const rows = [...scopes.values()].map(scope => {
    const observed = {};
    const stepUsage = new Map();
    for (const { step, stepSource, usage } of scope.messages.values()) {
      add(observed, usage);
      const key = JSON.stringify([step, stepSource]);
      const row = stepUsage.get(key) ?? { step: step ?? 'unattributed', source: stepSource, messages: 0, observedUsage: {} };
      row.messages++;
      add(row.observedUsage, usage);
      stepUsage.set(key, row);
    }
    const isRoot = scope === root;
    const scopeExecution = isRoot ? execution : scope.ended ?? 'in-flight';
    const usage = isRoot ? parentUsage : observed;
    if (scope.providerTotalTokens !== undefined) usage.providerTotalTokens = scope.providerTotalTokens;
    // A receipt can precede more work in the same invocation.
    const status = scopeStatus(usage, scopeExecution,
      isRoot && execution === 'exited' && finalReceipt && scope.pending.size === 0, scope.observedTotalTokens);
    return {
      id: scope.id, role: scope.role, agent: scope.agent, execution: scopeExecution, status,
      ...(!isRoot ? { step: scope.step ?? 'unattributed', stepSource: scope.stepSource } : {}),
      ...(stepUsage.size ? { stepUsage: [...stepUsage.values()] } : {}),
      ...(Object.keys(usage).length ? { usage } : {}),
      ...(scope.observedTotalTokens !== undefined && scope.providerTotalTokens === undefined
        ? { observedTotalTokens: scope.observedTotalTokens } : {}),
      ...(scope.pending.size ? { unfinishedModelCalls: scope.pending.size } : {}),
    };
  });
  return {
    file, provider: start.provider, step: start.step, session, startedAt: start.at,
    execution, ...(end ? { elapsedMs: end.elapsedMs, exitCode: end.exitCode } : {}),
    scopes: rows, ...(boundaries.length ? { stepBoundaries: boundaries } : {}), ...(start.provider === 'claude' ? { wholeTree } : {}),
  };
}

const files = process.argv.slice(2);
const help = files.length === 1 && files[0] === '--help';
if (!files.length || help) {
  const print = help ? console.log : console.error;
  print('Usage: gsdt-report-usage <attempt.jsonl> [attempt.jsonl ...]');
  process.exit(help ? 0 : 64);
}

const snapshots = new Map();
const attempts = [...new Set(files.map(file => realpathSync(file)))].map(readJournal)
  .sort((left, right) => left.records[0]?.at.localeCompare(right.records[0]?.at))
  .map(journal => summarize(journal, snapshots));
console.log(JSON.stringify({ attempts }, null, 2));
