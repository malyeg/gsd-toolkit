// Inspect only explicitly configured native memory switches. Provider versions,
// trust, policy and runtime overrides determine the effective configuration.
import { readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

export type NativeMemorySetting = {
  scope: 'user' | 'project' | 'project-local' | 'environment';
  setting: string;
  state: 'configured' | 'unset' | 'unavailable' | 'unknown';
  value?: boolean;
};

export type NativeMemoryReport = {
  claude: NativeMemorySetting[];
  codex: NativeMemorySetting[];
  note: string;
};

type Scope = NativeMemorySetting['scope'];
type Reading = Pick<NativeMemorySetting, 'state' | 'value'>;
const unavailable: Reading = { state: 'unavailable' };
const unknown: Reading = { state: 'unknown' };
const unset: Reading = { state: 'unset' };
const bool = (value: unknown): Reading => typeof value === 'boolean' ? { state: 'configured', value } : unknown;
const envBool = (value: unknown): Reading => {
  if (value === '1' || value === 'true') return bool(true);
  if (value === '0' || value === 'false') return bool(false);
  return unknown;
};

function readConfig(file: string): string | Reading {
  try {
    if (!statSync(file).isFile()) return unavailable;
    return readFileSync(file, 'utf8');
  } catch {
    return unavailable;
  }
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

const claudeMemoryKey = 'autoMemoryEnabled';
const claudeDisableKey = 'CLAUDE_CODE_DISABLE_AUTO_MEMORY';

function claudeConfig(file: string, scope: Scope): NativeMemorySetting[] {
  const result = (setting: Reading, env: Reading) => [
    { scope, setting: claudeMemoryKey, ...setting },
    { scope, setting: claudeDisableKey, ...env },
  ];
  const contents = readConfig(file);
  if (typeof contents !== 'string') return result(contents, contents);
  try {
    const json: unknown = JSON.parse(contents);
    if (!record(json)) return result(unknown, unknown);
    const memory = Object.hasOwn(json, claudeMemoryKey) ? bool(json[claudeMemoryKey]) : unset;
    if (!Object.hasOwn(json, 'env')) return result(memory, unset);
    if (!record(json.env)) return result(memory, unknown);
    const env = Object.hasOwn(json.env, claudeDisableKey) ? envBool(json.env[claudeDisableKey]) : unset;
    return result(memory, env);
  } catch {
    return result(unknown, unknown);
  }
}

const codexKeys = ['features.memories', 'memories.use_memories', 'memories.generate_memories'];

// Extract complete TOML statements, protecting multiline strings, comments and
// multiline arrays from being mistaken for table headers or memory switches.
// This is a focused reader, not a validator of the entire provider config.
function tomlStatements(text: string): string[] | null {
  const tokens = /"""(?:\\[\s\S]|(?!""")[\s\S])*"""|'''(?:(?!''')[\s\S])*'''|"(?:\\[^\r\n]|[^"\\\r\n])*"|'[^'\r\n]*'|#[^\r\n]*|\r?\n|[\[\]{}]|[^"'#\r\n\[\]{}]+|./gy;
  const statements: string[] = [];
  let statement = '';
  let depth = 0;
  for (const match of text.matchAll(tokens)) {
    const token = match[0];
    if (token.startsWith('#')) continue;
    if (token === '"' || token === "'") return null;
    if (token === '[' || token === '{') depth++;
    if (token === ']' || token === '}') depth--;
    if (depth < 0) return null;
    if (token === '\n' || token === '\r\n') {
      if (depth === 0) {
        statements.push(statement.trim());
        statement = '';
      } else statement += ' ';
    } else if (token.startsWith('"""') || token.startsWith("'''")) {
      statement += '""';
    } else statement += token;
  }
  if (depth !== 0) return null;
  statements.push(statement.trim());
  return statements;
}

// The switches use simple keys. Support bare and ordinarily quoted keys.
// Other spellings and inline table definitions are treated conservatively.
function simpleKey(text: string): string | null {
  const parts = text.trim().split('.').map(s => s.trim());
  const names = parts.map(s => /^[\w-]+$/.test(s) ? s : /^(?:"([\w-]+)"|'([\w-]+)')$/.exec(s)?.slice(1).find(v => v !== undefined));
  return names.every(v => v !== undefined) ? names.join('.') : null;
}

function codexConfig(file: string, scope: Scope): NativeMemorySetting[] {
  const contents = readConfig(file);
  const rows = (fallback: Reading, readings = new Map<string, Reading>()) => codexKeys.map(setting => ({ scope, setting, ...(readings.get(setting) ?? fallback) }));
  if (typeof contents !== 'string') return rows(contents);
  const statements = tomlStatements(contents);
  if (statements === null) return rows(unknown);
  const readings = new Map<string, Reading>();
  let table = '';
  for (const line of statements) {
    if (line === '') continue;
    if (line.startsWith('[')) {
      const name = simpleKey(line.startsWith('[[') && line.endsWith(']]') ? line.slice(2, -2) : line.endsWith(']') ? line.slice(1, -1) : '');
      if (name === null) {
        // Quoted names with embedded dots are common unrelated tables. They
        // cannot identify the simple features or memories tables directly.
        table = '(other)';
      } else if (line.startsWith('[[')) {
        for (const setting of codexKeys.filter(k => k.startsWith(`${name}.`))) readings.set(setting, unknown);
        table = `(array).${name}`;
      } else table = name;
      continue;
    }
    const i = line.indexOf('=');
    if (i < 0) return rows(unknown);
    const key = simpleKey(line.slice(0, i));
    if (key === null) continue;
    const fullKey = table === '' ? key : `${table}.${key}`;
    if (codexKeys.includes(fullKey)) {
      const value = line.slice(i + 1).trim();
      readings.set(fullKey, readings.has(fullKey) ? unknown : value === 'true' ? bool(true) : value === 'false' ? bool(false) : unknown);
    } else if (fullKey === 'features' || fullKey === 'memories') {
      for (const setting of codexKeys.filter(k => k.startsWith(`${fullKey}.`))) readings.set(setting, unknown);
    }
  }
  return rows(unset, readings);
}

export function inspectNativeMemory(root: string, env: NodeJS.ProcessEnv = process.env): NativeMemoryReport {
  const home = env.HOME || env.USERPROFILE || (env === process.env ? homedir() : undefined);
  const claudeHome = env.CLAUDE_CONFIG_DIR || (home ? path.join(home, '.claude') : undefined);
  const codexHome = env.CODEX_HOME || (home ? path.join(home, '.codex') : undefined);
  const claudeUser = claudeHome ? claudeConfig(path.join(claudeHome, 'settings.json'), 'user') : [claudeMemoryKey, claudeDisableKey].map(setting => ({ scope: 'user' as const, setting, ...unavailable }));
  const codexUser = codexHome ? codexConfig(path.join(codexHome, 'config.toml'), 'user') : codexKeys.map(setting => ({ scope: 'user' as const, setting, ...unavailable }));
  return {
    claude: [
      ...claudeUser,
      ...claudeConfig(path.join(root, '.claude', 'settings.json'), 'project'),
      ...claudeConfig(path.join(root, '.claude', 'settings.local.json'), 'project-local'),
      { scope: 'environment', setting: claudeDisableKey, ...(env[claudeDisableKey] === undefined ? unset : envBool(env[claudeDisableKey])) },
    ],
    codex: [...codexUser, ...codexConfig(path.join(root, '.codex', 'config.toml'), 'project')],
    note: 'Explicit settings only. Provider versions, trust, managed settings, runtime overrides and defaults can affect effective memory behavior.',
  };
}
