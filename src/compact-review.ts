import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chomp, git, gsdPkg } from './common.ts';

export const digest = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');

// The skill checks semantics. These fingerprints catch mechanical regressions
// even when the prose around a marker has moved.
export function evidence(text: string, protectedLines: string[]) {
  return {
    ids: [...new Set(text.match(/\b[A-Z][A-Z0-9]*(?:-[A-Z][A-Z0-9]*)*-\d+\b/g) ?? [])].sort(),
    protectedHash: digest(JSON.stringify(protectedLines)),
  };
}

// Files an agent loads as rules. A change in one reopens every reviewed file.
export const isInstructions = (p: string) =>
  /(^|\/)(AGENTS|CLAUDE|CLAUDE\.local|GEMINI)\.md$|(^|\/)\.claude\/(rules|agents)\//i.test(p);

type Entry = {path: string; hash: string; links: string[]; ids: string[]; protectedHash: string};
type Inventory = {
  files: Entry[]; bytes: number; tokens: number;
  missing: {location: string; target: string}[];
};
type Snapshot = Inventory & {scope: string; snapshot: string; context?: string | null};

// Only a verified local baseline can suppress classification. Bind it to
// the current rules and Git objects outside the selection. Do not read
// untracked source contents or assume a dirty file still matches its index.
function reviewContext(root: string, files: Entry[]): {hash: string | null; reason?: string} {
  const selected = new Set(files.map(f => f.path));
  const dirty = git(root, ['ls-files', '-z', '--modified', '--deleted', '--others', '--exclude-standard']);
  const unreadable = {hash: null, reason: 'Cannot read the Git or toolkit evidence'};
  if (dirty.status) return unreadable;
  const outside = [...new Set(dirty.stdout.split('\0'))].filter(p => p && !selected.has(p));
  if (outside.length) {
    return {hash: null, reason: outside.length + ' uncommitted or untracked outside the scope, starting with ' + outside[0]};
  }
  const index = git(root, ['ls-files', '--stage', '-z']);
  if (index.status) return unreadable;
  const sources = index.stdout.split('\0').filter(entry => entry && !selected.has(entry.slice(entry.indexOf('\t') + 1)));
  const rules = files.filter(f => isInstructions(f.path) || /(^|\/)SKILL\.md$|(^|\/)skills\//i.test(f.path));
  try {
    const toolkit = ['VERSION', 'skills/gsdt-compact/SKILL.md', 'skills/gsdt-compact/guide.md']
      .map(p => digest(readFileSync(path.join(gsdPkg(), p))));
    return {hash: digest(JSON.stringify([toolkit, rules, sources]))};
  } catch {
    return unreadable;
  }
}

function fingerprint(scope: string, data: Inventory, context: string | null): string {
  return digest(JSON.stringify([scope, data.files, data.missing, context]));
}

function previous(file: string, scope: string): Snapshot {
  const data: Snapshot = JSON.parse(readFileSync(file, 'utf8'));
  if (data.scope !== scope || !Array.isArray(data.files) || !Array.isArray(data.missing)) {
    throw new Error('Use an audit JSON from the same checkout, target and depth');
  }
  return data;
}

function comparison(before: Snapshot, data: Inventory) {
  const issues = [];
  const archived: {from: string; to: string}[] = [];
  const original = new Set(before.files.map(f => f.path));
  const destinations = new Map<string, Entry[]>();
  for (const f of data.files) {
    const suffix = /^\.planning\/milestones\/v?\d[^/]*-phases\/(.+)$/.exec(f.path)?.[1];
    if (!suffix || original.has(f.path)) continue;
    const from = '.planning/phases/' + suffix;
    destinations.set(from, [...(destinations.get(from) ?? []), f]);
  }
  const now = new Map(data.files.map(f => [f.path, f]));
  for (const old of before.files) {
    const f = now.get(old.path);
    if (!f) {
      const matches = destinations.get(old.path);
      if (matches?.length === 1 && matches[0]!.hash === old.hash) {
        archived.push({from: old.path, to: matches[0]!.path});
      } else {
        issues.push('Removed file ' + old.path);
      }
      continue;
    }
    if (f.protectedHash !== old.protectedHash) issues.push('Changed protected content ' + old.path);
    for (const id of old.ids) if (!f.ids.includes(id)) issues.push('Removed ' + id + ' from ' + old.path);
  }
  const broken = (m: Inventory['missing'][number]) => m.location.replace(/:\d+$/, '') + ' → ' + m.target;
  const existing = new Set(before.missing.map(broken));
  for (const m of data.missing) if (!existing.has(broken(m))) issues.push('New missing link ' + broken(m));
  return {savedBytes: before.bytes - data.bytes, savedTokens: before.tokens - data.tokens, archived, issues};
}

// Build both graphs so a deleted file or removed reference still reaches its
// readers. A shared ID is a reason to review the evidence, never a verdict.
function affected(files: Entry[], old: Entry[]) {
  const previousFiles = new Map(old.map(f => [f.path, f]));
  const changed = new Set<string>();
  for (const f of files) {
    const before = previousFiles.get(f.path);
    if (before?.hash !== f.hash || JSON.stringify(before.links) !== JSON.stringify(f.links)) changed.add(f.path);
    previousFiles.delete(f.path);
  }
  const removed = [...previousFiles.keys()];
  const graph = new Map<string, Set<string>>();
  function connect(a: string, b: string) {
    if (!graph.has(a)) graph.set(a, new Set());
    graph.get(a)!.add(b);
  }
  for (const f of [...old, ...files]) {
    const refs = [...f.links, ...f.ids.map(id => '\0' + id)];
    if (f.path.startsWith('.planning/')) refs.push('\0planning');
    for (const ref of refs) { connect(f.path, ref); connect(ref, f.path); }
  }
  for (const p of removed) changed.add(p);
  for (const p of changed) for (const next of graph.get(p) ?? []) changed.add(next);
  return {removed, review: files.map(f => f.path).filter(p => changed.has(p))};
}

export function review(root: string, target: string, deep: boolean, data: Inventory,
  options: {full: boolean; record?: string; compare?: string; changes?: boolean}) {
  const scope = digest(JSON.stringify([1, root, target, deep]));
  // Preserve Markdown-only snapshots for normal audits and records. A hash
  // from --changes must also match the current rules and non-selected source.
  const plain = digest(JSON.stringify([scope, data.files, data.missing]));
  const bound = options.changes || (options.record !== undefined && options.record !== plain);
  const evidence = bound ? reviewContext(root, data.files) : undefined;
  const context = evidence?.hash;
  const snapshot = context === undefined ? plain : fingerprint(scope, data, context);
  const dir = git(root, ['rev-parse', '--absolute-git-dir']);
  if (dir.status) throw new Error('Cannot locate Git metadata');
  const cache = path.join(chomp(dir.stdout), 'gsdt-compact-' + scope + '.json');
  let baseline: Snapshot | undefined;
  if (!options.full) {
    try {
      const saved = previous(cache, scope);
      if (!options.changes || (saved.context !== undefined && saved.snapshot === fingerprint(scope, saved, saved.context))) baseline = saved;
    }
    catch { /* A missing or obsolete cache means a full review. */ }
  }
  const work = affected(data.files, baseline?.files ?? []);
  const reusable = options.changes && context !== null && baseline?.context === context;
  if (options.changes && !reusable) work.review = data.files.map(f => f.path);
  const check = options.compare ? comparison(previous(options.compare, scope), data) : undefined;
  if (options.record) {
    if (options.record !== snapshot) throw new Error('Snapshot changed. Review again before recording.');
    const tmp = cache + '.' + randomUUID();
    writeFileSync(tmp, JSON.stringify({scope, snapshot, context, files: data.files, missing: data.missing}),
      {mode: 0o600, flag: 'wx'});
    renameSync(tmp, cache);
  }
  const unchanged = reusable && baseline?.snapshot === snapshot ? true : undefined;
  let reason: string | undefined;
  if (options.changes && !unchanged) {
    if (options.full) reason = '--full reviews every file';
    else if (evidence?.reason) reason = evidence.reason;
    else if (!baseline) reason = 'No verified record for this scope and depth';
    else reason = (reusable ? 'Selected files' : 'Rules, tracked source or the toolkit') + ' changed since the record';
  }
  return {...work, scope, snapshot, comparison: check, unchanged, reason};
}
