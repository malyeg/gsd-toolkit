import { createInterface } from 'node:readline';
import { performance } from 'node:perf_hooks';

const uri = 'ui://gsdt-cache/footer';
const resource = { uri, name: 'cache-timer', mimeType: 'application/json' };
const tool = {
  name: 'statusline',
  title: 'Prompt cache timer',
  description: 'Display estimated prompt cache time in the Codex CLI footer.',
  inputSchema: { type: 'object', properties: {} },
  _meta: { 'openai/ui': { entrypoints: [{ type: 'statusline', resourceUri: uri }] } },
};

const minutes = Number(process.argv[2] ?? 30);
if (!Number.isFinite(minutes) || minutes <= 0 || minutes > 1440) {
  throw new Error('The estimated window must be greater than zero and at most 1440 minutes.');
}
let previous;

function render(state) {
  const thread = state?.thread;
  const usage = thread?.usage?.total;
  const reads = usage?.cache_read_input_tokens;
  const writes = usage?.cache_write_input_tokens;
  const model = thread?.model?.display_name;
  let label = 'cache · waiting for activity';
  if (thread?.id && Number.isSafeInteger(reads) && Number.isSafeInteger(writes)) {
    const now = performance.now();
    const same = previous && previous.id === thread.id && previous.model === model
      && reads >= previous.reads && writes >= previous.writes;
    let expires = same ? previous.expires : undefined;
    if (same && (reads > previous.reads || writes > previous.writes)) {
      // After a disconnect we cannot date activity that occurred between observations.
      expires = now - previous.seen <= 5000 ? now + minutes * 60000 : undefined;
    }
    previous = { id: thread.id, model, reads, writes, seen: now, expires };
    if (expires !== undefined) {
      const seconds = Math.max(0, Math.ceil((expires - now) / 1000));
      label = seconds ? `cache ~${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` : 'cache · estimated window elapsed';
    }
  } else {
    previous = undefined;
  }
  return [model, label].filter(Boolean).join('  ·  ');
}

function handle(method, params) {
  switch (method) {
    case 'initialize':
      return { protocolVersion: '2025-06-18', capabilities: { resources: {}, tools: {} },
        serverInfo: { name: 'gsdt-cache-timer', version: '1.0.0' } };
    case 'ping': return {};
    case 'tools/list': return { tools: [tool] };
    case 'resources/list': return { resources: [resource] };
    case 'resources/templates/list': return { resourceTemplates: [] };
    case 'tools/call':
      if (params.name === tool.name) return { content: [{ type: 'text', text: 'Choose Prompt cache timer in /statusline.' }] };
      break;
    case 'resources/read':
      if (params.uri === uri) {
        const footer = render(params._meta?.['com.openai/codex-statusline-state']);
        return { contents: [{ uri, mimeType: resource.mimeType, text: JSON.stringify(footer) }] };
      }
      break;
    default: throw { code: -32601, message: 'Unknown method' };
  }
  throw { code: -32602, message: 'Unknown tool or resource' };
}

for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  let id = null;
  try {
    const request = JSON.parse(line);
    if (typeof request?.method !== 'string') throw { code: -32600, message: 'Invalid request' };
    if (request.id === undefined) continue;
    id = request.id;
    const result = handle(request.method, request.params ?? {});
    console.log(JSON.stringify({ jsonrpc: '2.0', id, result }));
  } catch (error) {
    const failure = error.code ? { code: error.code, message: error.message } : { code: -32700, message: 'Invalid JSON' };
    console.log(JSON.stringify({ jsonrpc: '2.0', id, error: failure }));
  }
}
