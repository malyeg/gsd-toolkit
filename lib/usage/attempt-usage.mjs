// Keep only accounting metadata in the durable journal. The provider stream is preserved separately.
export function counters(source, fields) {
  return Object.fromEntries(fields.flatMap(([name, key]) =>
    Number.isFinite(source?.[key]) && source[key] >= 0 ? [[name, source[key]]] : []));
}

const claudeInput = [
  ['uncachedInputTokens', 'input_tokens'], ['cachedInputTokens', 'cache_read_input_tokens'],
  ['cacheWriteInputTokens', 'cache_creation_input_tokens'],
];
const claudeUsage = [...claudeInput, ['outputTokens', 'output_tokens']];
const codexUsage = [
  ['inputTokens', 'input_tokens'], ['cachedInputTokens', 'cached_input_tokens'],
  ['cacheWriteInputTokens', 'cache_write_input_tokens'], ['outputTokens', 'output_tokens'],
  ['reasoningOutputTokens', 'reasoning_output_tokens'],
];

// Match the gate emitted by a next-step query, including compound Bash calls that run
// an --all preview followed by a next-step query. A preview alone is never a boundary.
const flowGates = new Set([
  'study', 'draft', 'gap-review', 'approve', 'keep', 'stack', 'discuss', 'stack-context',
  'ui-decision', 'design-system', 'layout', 'ui-phase', 'ui-agree', 'plan', 'review',
  'replan', 'summary-coverage', 'execute', 'verifier', 'gaps', 'ui-check', 'ui-look',
  'acceptance', 'verify-work', 'code-review', 'uat-refresh', 'ui-review', 'ui-approve',
  'validate', 'secure', 'done',
]);

function nextStepQuery(command) {
  return typeof command === 'string' && command.split(/[;&|\n]/).some(part =>
    /^\s*(?:command\s+)?(?:[^\s]*\/)?gsdt-flow-next(?:\s|$)/.test(part) &&
    !/(?:^|\s)(?:--all|--checkpoint|--help|-h)(?:\s|$)/.test(part));
}

function stepFromResult(content) {
  const text = typeof content === 'string' ? content
    : Array.isArray(content) ? content.filter(block => block.type === 'text').map(block => block.text).join('\n') : '';
  const steps = new Set();
  for (const line of text.split(/\r?\n/)) {
    let step = /^step=([a-z-]+)$/.exec(line)?.[1];
    if (line.startsWith('{')) {
      try {
        const gate = JSON.parse(line);
        if (typeof gate.phase === 'string' && typeof gate.run === 'string') step = gate.step;
      } catch {
        // Bash output may contain arbitrary text.
      }
    }
    if (flowGates.has(step)) steps.add(step);
  }
  return steps.size === 1 ? [...steps][0] : undefined;
}

export function collectUsage(provider, record) {
  let session;
  let resetPending = false;
  let turn = 0;
  const helpers = new Map();
  const gateQueries = new Set();
  const messages = new Map();
  const streams = new Map();
  const backgroundRuns = new Map();

  function helper(id, role = 'helper', agent) {
    if (!id || helpers.has(id)) return;
    helpers.set(id, { background: false });
    record('scope-started', { id, role, agent });
  }

  function message(id, scope, session, usage, fields, source) {
    if (!id) return;
    const key = JSON.stringify([session, scope, id]);
    const observed = counters(usage, fields);
    const previous = messages.get(key) ?? {};
    const changed = Object.entries(observed).some(([name, value]) => previous[name] !== value);
    if (changed) {
      messages.set(key, { ...previous, ...observed });
      record('message-usage', { id, scope, session, source, usage: messages.get(key) });
    }
  }

  return function consume(line) {
    let event;
    try { event = JSON.parse(line); } catch { return; }
    if (!event || typeof event !== 'object') return;
    if (provider === 'codex') {
      if (event.type === 'thread.started') {
        session = event.thread_id;
        record('provider-session', { session });
      }
      if (event.type === 'turn.started') record('provider-turn-started', { session, turn: ++turn });
      if (event.type === 'turn.completed') {
        const usage = counters(event.usage, codexUsage);
        if (usage.inputTokens >= usage.cachedInputTokens) {
          usage.uncachedInputTokens = usage.inputTokens - usage.cachedInputTokens;
        }
        record('provider-usage', { session, turn, usage });
      }
      return;
    }

    const scope = event.parent_tool_use_id ?? 'root';
    if (event.type === 'conversation_reset' && event.session_id === session) {
      // The reset event carries a conversation ID. The next init carries the session ID.
      resetPending = true;
      return;
    }
    const resetInit = resetPending && event.type === 'system' && event.subtype === 'init';
    if (scope === 'root' && (!session || resetInit) && event.session_id) {
      session = event.session_id;
      record('provider-session', { session, ...(resetInit ? { reset: true } : {}) });
      resetPending = false;
    }
    // The stream can include nested receipts with their own session IDs.
    const messageSession = event.session_id ?? session;
    if (scope === 'root' && messageSession !== session) return;
    if (scope !== 'root') helper(scope, 'helper', event.subagent_type);
    if (event.type === 'assistant') {
      const msg = event.message;
      message(msg?.id, scope, messageSession, msg?.usage, claudeInput, 'assistant');
      for (const block of msg?.content ?? []) {
        if (scope === 'root' && block.type === 'tool_use' && block.name === 'Bash' &&
            nextStepQuery(block.input?.command)) gateQueries.add(block.id);
        if (block.type !== 'tool_use' || !['Agent', 'Task'].includes(block.name)) continue;
        const agent = block.input?.subagent_type;
        helper(block.id, 'helper', agent);
        if (helpers.has(block.id) && block.input?.run_in_background === true) {
          helpers.get(block.id).background = true;
        }
      }
    }
    if (event.type === 'stream_event') {
      const partial = event.event;
      if (partial?.type === 'message_start') {
        const { id, usage } = partial.message ?? {};
        streams.set(scope, { id, usage: { ...usage } });
        // Output counts on message_start can be placeholders.
        message(id, scope, messageSession, usage, claudeInput, 'stream');
        record('model-call-started', { id, scope });
      } else if (partial?.type === 'message_delta' && streams.has(scope)) {
        Object.assign(streams.get(scope).usage, partial.usage);
      } else if (partial?.type === 'message_stop' && streams.has(scope)) {
        const { id, usage } = streams.get(scope);
        streams.delete(scope);
        message(id, scope, messageSession, usage, claudeUsage, 'stream');
        record('model-call-ended', { id, scope });
      }
    }
    if (event.type === 'user') {
      for (const block of event.message?.content ?? []) {
        if (block.type !== 'tool_result') continue;
        const id = block.tool_use_id;
        if (scope === 'root' && gateQueries.delete(id) && !block.is_error) {
          const step = stepFromResult(block.content);
          if (step) record('step-boundary', { step, session, toolUseId: id, providerAt: event.timestamp });
        }
        if (!helpers.has(id) || helpers.get(id).background) continue;
        const result = event.tool_use_result;
        if (result?.status === 'async_launched') {
          helpers.get(id).background = true;
          continue;
        }
        const usage = counters(result, [['providerTotalTokens', 'totalTokens']]);
        record('scope-ended', { id, status: block.is_error ? 'failed' : 'completed', usage });
      }
    }
    if (event.type === 'system' && ['task_started', 'task_progress', 'task_notification'].includes(event.subtype)) {
      if (event.reason === 'unfinished_at_resume') return;
      const id = event.tool_use_id ?? backgroundRuns.get(event.run_id ?? event.task_id)
        ?? (event.task_type === 'local_agent' ? event.run_id ?? event.task_id : undefined);
      if (event.task_type === 'local_agent') helper(id);
      if (helpers.has(id)) {
        backgroundRuns.set(event.run_id ?? event.task_id, id);
        if (event.is_backgrounded === true) helpers.get(id).background = true;
        if (event.subtype === 'task_progress') {
          const usage = counters(event.usage, [['providerTotalTokens', 'total_tokens']]);
          const taskRun = event.run_id ?? event.task_id ?? id;
          const previous = helpers.get(id).progress;
          if (usage.providerTotalTokens !== undefined && previous !== usage.providerTotalTokens) {
            helpers.get(id).progress = usage.providerTotalTokens;
            record('scope-progress', { id, taskRun, usage });
          }
        }
        if (event.subtype === 'task_notification') {
          const usage = counters(event.usage, [['providerTotalTokens', 'total_tokens']]);
          record('scope-ended', { id, status: event.status, usage });
        }
      }
    }
    if (event.type === 'result' && scope === 'root') {
      const modelUsage = Object.fromEntries(Object.entries(event.modelUsage ?? {}).map(([model, usage]) =>
        [model, counters(usage, [
          ['uncachedInputTokens', 'inputTokens'], ['cachedInputTokens', 'cacheReadInputTokens'],
          ['cacheWriteInputTokens', 'cacheCreationInputTokens'], ['outputTokens', 'outputTokens'],
        ])]));
      record('provider-usage', {
        session, id: event.uuid ?? event.user_message_uuid, usage: counters(event.usage, claudeUsage),
        modelUsage, ...counters(event, [['estimatedCostUsd', 'total_cost_usd']]),
      });
    }
  };
}
