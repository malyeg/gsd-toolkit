// Shared memory is an explicit CLI operation. No provider, prompt or hook dependencies.
import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chomp, git } from './common.ts';

export function gitTextRaw(root: string, ...args: string[]): string {
  const result = git(root, ['--no-optional-locks', ...args], { env: { ...process.env, GIT_NO_LAZY_FETCH: '1' } });
  if (result.status !== 0) throw new Error('Git could not run ' + args[0] + ' in ' + root + '. ' + chomp(result.stderr));
  return result.stdout;
}

export const limits = { project: 1024, topic: 16384, phase: 4096 } as const;
type Kind = keyof typeof limits;
type Entry = { path: string; kind: Kind; bytes: number; limit: number; sha256: string };
type Location = { path: string; line: number };
export type Fingerprints = Record<string, string>;
export const digest = (text: string) => createHash('sha256').update(text.replace(/\r\n/g, '\n')).digest('hex');

export function memoryKind(name: string): Kind | undefined {
  if (name === 'MEMORY.md') return 'project';
  if (/^\.planning\/memory\/[^/]+\.md$/.test(name)) return 'topic';
  if (/^\.planning\/phases\/[^/]+\/[^/]+-MEMORY\.md$/.test(name)) return 'phase';
}

function present(file: string, directory = false): boolean {
  const stat = lstatSync(file, { throwIfNoEntry: false });
  if (!stat) return false;
  if (directory ? !stat.isDirectory() : !stat.isFile()) throw new Error('Unexpected file type or symlink at ' + file);
  return true;
}

export function initMemory(root: string) {
  const index = path.join(root, 'MEMORY.md');
  const planning = path.join(root, '.planning');
  const topics = path.join(planning, 'memory');
  const hasIndex = present(index);
  const hasTopics = present(planning, true) && present(topics, true);
  const created = [];
  if (!hasTopics) {
    mkdirSync(topics, { recursive: true });
    created.push('.planning/memory');
  }
  if (!hasIndex) {
    writeFileSync(index, '# Project memory\n\n## Topics\n', { flag: 'wx' });
    created.push('MEMORY.md');
  }
  return { created };
}

function memoryPaths(root: string) {
  const names: string[] = [];
  if (present(path.join(root, 'MEMORY.md'))) names.push('MEMORY.md');
  if (!present(path.join(root, '.planning'), true)) return names;
  function list(dir: string) {
    const full = path.join(root, dir);
    return present(full, true) ? readdirSync(full).sort() : [];
  }
  function collect(dir: string) {
    for (const file of list(dir)) {
      const name = dir + '/' + file;
      if (memoryKind(name) && present(path.join(root, name))) names.push(name);
    }
  }
  collect('.planning/memory');
  const phases = path.join(root, '.planning/phases');
  if (present(phases, true)) {
    for (const dir of readdirSync(phases, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name).sort()) {
      collect('.planning/phases/' + dir);
    }
  }
  return names;
}

function countLines(name: string, text: string, seen: Map<string, Location[]>) {
  let fence = '';
  for (const [i, raw] of text.split('\n').entries()) {
    const line = raw.trim();
    const marker = /^(~{3,}|\x60{3,})/.exec(line)?.[0];
    if (fence) {
      if (marker === line && marker.startsWith(fence)) fence = '';
      continue;
    }
    if (marker) { fence = marker; continue; }
    if (line.startsWith('#')) continue;
    const key = line.replace(/^(?:[-*+]|\d+\.)\s+/, '').replace(/\s+/g, ' ').toLowerCase();
    if (key.length < 24) continue;
    const locations = seen.get(key) ?? [];
    locations.push({ path: name, line: i + 1 });
    seen.set(key, locations);
  }
}

export function indexMemory(root: string, check = false) {
  const files: Entry[] = [];
  const seen = new Map<string, Location[]>();
  for (const name of memoryPaths(root)) {
    const data = readFileSync(path.join(root, name));
    if (data.includes(0) || !Buffer.from(data.toString()).equals(data)) throw new Error('Expected UTF-8 Markdown at ' + name);
    const text = data.toString();
    const kind = memoryKind(name)!;
    files.push({ path: name, kind, bytes: data.length, limit: limits[kind], sha256: digest(text) });
    if (check) countLines(name, text, seen);
  }
  return { files, oversized: files.filter(f => f.bytes > f.limit), duplicates: [...seen.values()].filter(v => v.length > 1) };
}

export function fingerprints(root: string): Fingerprints {
  return Object.fromEntries(indexMemory(root).files.map(file => [file.path, file.sha256]));
}

const validId = /^\d{8}$/;
function snapshotDir(root: string) {
  return path.join(gitText(root, 'rev-parse', '--absolute-git-dir'), 'gsdt-memory');
}
function versions(dir: string): string[] {
  return present(dir, true) ? readdirSync(dir).filter(f => /^\d{8}\.json$/.test(f)).sort().map(f => f.slice(0, 8)) : [];
}

export function snapshot(root: string) {
  const files = fingerprints(root);
  const dir = snapshotDir(root);
  const id = String(Number(versions(dir).at(-1) ?? 0) + 1).padStart(8, '0');
  if (!validId.test(id)) throw new Error('Snapshot limit reached.');
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, id + '.json'), JSON.stringify({ version: 1, files }) + '\n', { flag: 'wx', mode: 0o600 });
  return { id, count: Object.keys(files).length };
}

export function changes(root: string, requested?: string) {
  const dir = snapshotDir(root);
  const ids = versions(dir);
  const id = requested ?? ids.at(-1);
  if (!id || !ids.includes(id)) throw new Error('Snapshot unavailable. Run gsdt-memory snapshot to create one.');
  const file = path.join(dir, id + '.json');
  let previous: Fingerprints;
  try {
    if (!present(file)) throw new Error();
    const saved = JSON.parse(readFileSync(file, 'utf8'));
    if (saved.version !== 1 || !saved.files || typeof saved.files !== 'object' || Array.isArray(saved.files)
      || Object.entries(saved.files).some(([k, v]) => !memoryKind(k) || typeof v !== 'string' || !/^[a-f0-9]{64}$/.test(v))) {
      throw new Error();
    }
    previous = saved.files;
  } catch {
    throw new Error('Invalid memory snapshot ' + id);
  }
  const current = fingerprints(root);
  return {
    id,
    added: Object.keys(current).filter(k => !previous[k]),
    modified: Object.keys(current).filter(k => previous[k] && previous[k] !== current[k]),
    deleted: Object.keys(previous).filter(k => !current[k]),
  };
}

export function gitText(root: string, ...args: string[]): string {
  return chomp(gitTextRaw(root, ...args));
}
