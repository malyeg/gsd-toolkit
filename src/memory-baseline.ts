import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { createInterface } from 'node:readline';

type Provider = 'codex' | 'claude';
type Obj = Record<string, unknown>;
type Usage = {
  inputTokens: number;
  uncachedInputTokens: number;
  cachedInputTokens: number;
  cacheWriteInputTokens: number;
  outputTokens: number;
  reasoningOutputTokens: number;
};
type ProviderBaseline = Usage & { files: number; usageRecords: number };
export type MemoryBaseline = {
  filesRead: number;
  duplicateFiles: number;
  malformedLines: number;
  ignoredLines: number;
  skippedUsageRecords: number;
  providers: Record<Provider, ProviderBaseline>;
};

function obj(value: unknown): Obj {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Obj : {};
}

function counter(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
}

function id(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined;
}

const emptyUsage = (): Usage => ({
  inputTokens: 0, uncachedInputTokens: 0, cachedInputTokens: 0, cacheWriteInputTokens: 0,
  outputTokens: 0, reasoningOutputTokens: 0,
});
const emptyProvider = (): ProviderBaseline => ({ ...emptyUsage(), files: 0, usageRecords: 0 });

function normalize(value: unknown, provider: Provider): Usage | undefined {
  const u = obj(value);
  const input = counter(u.input_tokens);
  const output = counter(u.output_tokens);
  const cacheReadKey = provider === 'codex' ? 'cached_input_tokens' : 'cache_read_input_tokens';
  const cacheWriteKey = provider === 'codex' ? 'cache_write_input_tokens' : 'cache_creation_input_tokens';
  const optional = [cacheReadKey, cacheWriteKey, 'reasoning_output_tokens'];
  if (optional.some(key => u[key] !== undefined && counter(u[key]) === undefined)) return undefined;
  const cached = counter(u[cacheReadKey]) ?? 0;
  const written = counter(u[cacheWriteKey]) ?? 0;
  const reasoning = counter(u.reasoning_output_tokens) ?? 0;
  if (input === undefined || output === undefined || reasoning > output) return undefined;
  const fresh = provider === 'codex' ? input - cached - written : input;
  if (fresh < 0) return undefined;
  return { inputTokens: fresh + cached + written, uncachedInputTokens: fresh,
    cachedInputTokens: cached, cacheWriteInputTokens: written, outputTokens: output,
    reasoningOutputTokens: reasoning };
}

const fields = Object.keys(emptyUsage()) as (keyof Usage)[];

function add(target: ProviderBaseline, usage: Usage): void {
  for (const key of fields) target[key] += usage[key];
}

// A Claude message can appear in several assistant records and in its streaming receipt.
// Its usage fields are cumulative within the message, including output_tokens.
function mergeMessageUsage(previous: Obj, current: Obj): Obj {
  const merged = { ...previous };
  for (const key of ['input_tokens', 'output_tokens', 'cache_read_input_tokens', 'cache_creation_input_tokens']) {
    const value = counter(current[key]);
    if (value !== undefined) merged[key] = Math.max(counter(previous[key]) ?? 0, value);
  }
  return merged;
}

type CodexSession = { snapshots: Map<string, Usage>; turns: Map<number, Usage> };

export async function memoryBaseline(files: string[]): Promise<MemoryBaseline> {
  if (!files.length) throw new Error('Specify at least one existing JSONL log.');
  const result: MemoryBaseline = { filesRead: 0, duplicateFiles: 0, malformedLines: 0,
    ignoredLines: 0, skippedUsageRecords: 0, providers: { codex: emptyProvider(), claude: emptyProvider() } };
  const seenFiles = new Set<string>();
  const codexSessions = new Map<string, CodexSession>();
  const claudeMessages = new Map<string, Obj>();

  for (const file of files) {
    let canonical: string;
    try {
      if (!file.toLowerCase().endsWith('.jsonl')) throw new Error();
      canonical = await realpath(file);
      if (!(await stat(canonical)).isFile()) throw new Error();
    } catch {
      throw new Error('Every input must be an existing readable JSONL file.');
    }
    if (seenFiles.has(canonical)) {
      result.duplicateFiles++;
      continue;
    }
    seenFiles.add(canonical);
    result.filesRead++;
    const providers = new Set<Provider>();
    let session = canonical;
    const sessionUsage = () => {
      let usage = codexSessions.get(session);
      if (!usage) {
        usage = { snapshots: new Map(), turns: new Map() };
        codexSessions.set(session, usage);
      }
      return usage;
    };
    let turn = 0;
    let sawTurnStart = false;
    const streams = new Map<string, { messageId: string; usage: Obj }>();
    const rows = createInterface({ input: createReadStream(canonical), crlfDelay: Infinity });
    try {
      for await (const line of rows) {
        if (!line.trim()) continue;
        let event: Obj;
        try {
          event = obj(JSON.parse(line));
        } catch {
          result.malformedLines++;
          continue;
        }
        const payload = obj(event.payload);
        if (event.type === 'session_meta' || event.type === 'thread.started') {
          providers.add('codex');
          session = id(payload.id) ?? id(event.thread_id) ?? canonical;
        } else if (event.type === 'event_msg' && payload.type === 'token_count') {
          providers.add('codex');
          const usage = normalize(obj(payload.info).total_token_usage, 'codex');
          if (usage) sessionUsage().snapshots.set(JSON.stringify(usage), usage);
          else result.skippedUsageRecords++;
        } else if (event.type === 'turn.started') {
          providers.add('codex');
          sawTurnStart = true;
          turn++;
        } else if (event.type === 'turn.completed') {
          providers.add('codex');
          const usage = normalize(event.usage, 'codex');
          if (!sawTurnStart) turn++;
          if (usage) sessionUsage().turns.set(turn, usage);
          else result.skippedUsageRecords++;
        } else if (event.type === 'assistant') {
          providers.add('claude');
          const message = obj(event.message);
          const messageId = id(message.id);
          if (messageId && normalize(message.usage, 'claude')) {
            claudeMessages.set(messageId, mergeMessageUsage(claudeMessages.get(messageId) ?? {}, obj(message.usage)));
          } else result.skippedUsageRecords++;
        } else if (event.type === 'stream_event') {
          providers.add('claude');
          const partial = obj(event.event);
          const scope = JSON.stringify([event.session_id, event.parent_tool_use_id]);
          const message = obj(partial.message);
          const messageId = id(message.id);
          if (partial.type === 'message_start' && messageId) {
            if (streams.has(scope)) result.skippedUsageRecords++;
            streams.set(scope, { messageId, usage: obj(message.usage) });
          } else if (partial.type === 'message_delta' && streams.has(scope)) {
            const stream = streams.get(scope)!;
            stream.usage = mergeMessageUsage(stream.usage, obj(partial.usage));
          } else if (partial.type === 'message_stop' && streams.has(scope)) {
            const stream = streams.get(scope)!;
            streams.delete(scope);
            if (normalize(stream.usage, 'claude')) {
              claudeMessages.set(stream.messageId, mergeMessageUsage(claudeMessages.get(stream.messageId) ?? {}, stream.usage));
            } else result.skippedUsageRecords++;
          } else result.ignoredLines++;
        } else result.ignoredLines++;
      }
    } catch {
      throw new Error('Could not read a supplied JSONL file.');
    } finally {
      rows.close();
    }
    result.skippedUsageRecords += streams.size;
    for (const provider of providers) result.providers[provider].files++;
  }

  for (const { snapshots, turns } of codexSessions.values()) {
    if (snapshots.size) {
      // A full thread total includes previous calls. Never add last_token_usage or
      // explicit turn totals to it. A copied or resumed log may repeat older totals.
      const largest = [...snapshots.values()].reduce((a, b) =>
        b.inputTokens + b.outputTokens > a.inputTokens + a.outputTokens ? b : a);
      add(result.providers.codex, largest);
      result.providers.codex.usageRecords += snapshots.size;
    } else {
      for (const usage of turns.values()) add(result.providers.codex, usage);
      result.providers.codex.usageRecords += turns.size;
    }
  }
  for (const observed of claudeMessages.values()) {
    const usage = normalize(observed, 'claude');
    if (usage) {
      add(result.providers.claude, usage);
      result.providers.claude.usageRecords++;
    }
  }
  return result;
}
