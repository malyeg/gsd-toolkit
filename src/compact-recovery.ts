// The editor supplies hashes for an approved diff. Keep originals outside
// the worktree, including local edits that cannot be recovered from HEAD.
import { randomUUID } from 'node:crypto';
import { chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chomp, git } from './common.ts';
import { digest } from './compact-review.ts';

type Change = {path: string; before: string | null; after: string | null};
type Saved = Change & {mode: number};
type Run = {id: string; created: string; status: 'prepared' | 'complete' | 'rolled-back'; files: Saved[]};
const idPattern = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const isHash = (v: unknown) => v === null || (typeof v === 'string' && /^[a-f0-9]{64}$/.test(v));

function validate(entries: Change[]) {
  if (!Array.isArray(entries) || !entries.length) throw new Error('Expected a non-empty array of Markdown changes');
  const seen = new Set<string>();
  for (const item of entries) {
    const p = item?.path;
    if (typeof p !== 'string' || !/\.md$/i.test(p) || /[\\:\x00-\x1f]/.test(p) ||
        p.split('/').some(s => !s || /[. ]$/.test(s) || /^\.git$/i.test(s))) throw new Error('Unsafe Markdown path');
    const key = p.normalize().toLowerCase();
    if (seen.has(key) || !isHash(item.before) || !isHash(item.after) || item.before === item.after) {
      throw new Error('Invalid or duplicate change for ' + p);
    }
    seen.add(key);
  }
}

function directory(dir: string, create = false) {
  const st = lstatSync(dir, {throwIfNoEntry: false});
  if (!st) {
    if (create) mkdirSync(dir, {mode: 0o700});
    return create;
  }
  if (!st.isDirectory()) throw new Error('Unsafe directory ' + dir);
  return true;
}

function current(root: string, name: string, createParents = false) {
  let parent = root;
  for (const part of name.split('/').slice(0, -1)) {
    parent = path.join(parent, part);
    if (!directory(parent, createParents)) return null;
    if (existsSync(path.join(parent, '.git'))) throw new Error('Nested checkout at ' + parent);
  }
  const file = path.join(root, name);
  const st = lstatSync(file, {throwIfNoEntry: false});
  if (!st) return null;
  if (!st.isFile() || st.nlink !== 1) throw new Error('Expected a regular file at ' + name);
  const bytes = readFileSync(file);
  return {bytes, hash: digest(bytes), mode: st.mode & 0o777};
}

function save(dir: string, run: Run) {
  const tmp = path.join(dir, randomUUID() + '.tmp');
  writeFileSync(tmp, JSON.stringify(run), {flag: 'wx', mode: 0o600});
  renameSync(tmp, path.join(dir, 'manifest.json'));
}

function load(store: string, id: string): Run {
  if (!idPattern.test(id)) throw new Error('Invalid run ID');
  const dir = path.join(store, id);
  if (!directory(dir)) throw new Error('Unknown run ID');
  const file = path.join(dir, 'manifest.json');
  if (!lstatSync(file).isFile()) throw new Error('Unsafe manifest');
  const run: Run = JSON.parse(readFileSync(file, 'utf8'));
  validate(run.files);
  if (run.id !== id || !['prepared', 'complete', 'rolled-back'].includes(run.status) ||
      run.files.some(f => !Number.isInteger(f.mode) || f.mode < 0 || f.mode > 0o777)) throw new Error('Invalid manifest');
  return run;
}

function prepare(root: string, store: string, plan: string): Run {
  const entries: Change[] = JSON.parse(readFileSync(plan, 'utf8'));
  validate(entries);
  const id = randomUUID();
  const tmp = path.join(store, '.preparing-' + id);
  mkdirSync(tmp, {mode: 0o700});
  try {
    const files = entries.map(({path: name, before, after}, index) => {
      const original = current(root, name);
      if ((original?.hash ?? null) !== before) throw new Error('Stale plan for ' + name);
      if (original) writeFileSync(path.join(tmp, index + '.bak'), original.bytes, {mode: 0o600, flag: 'wx'});
      return {path: name, before, after, mode: original?.mode ?? 0o600};
    });
    const run: Run = {id, status: 'prepared', created: new Date().toISOString(), files};
    save(tmp, run);
    renameSync(tmp, path.join(store, id));
    return run;
  } catch (e) {
    // Only temporary backups created by this invocation, never user files.
    rmSync(tmp, {recursive: true, force: true});
    throw e;
  }
}

function backup(dir: string, index: number, expected: string) {
  const file = path.join(dir, index + '.bak');
  if (!lstatSync(file, {throwIfNoEntry: false})?.isFile()) throw new Error('Missing backup ' + index);
  const bytes = readFileSync(file);
  if (digest(bytes) !== expected) throw new Error('Damaged backup ' + index);
  return bytes;
}

function restore(root: string, dir: string, run: Run) {
  // Check the entire batch before writing. An interrupted rollback can be
  // repeated because both known states are accepted, never a third version.
  const pending = run.files.map((f, index) => {
    const hash = current(root, f.path)?.hash ?? null;
    if (hash === f.before) return null;
    if (hash !== f.after) throw new Error('Rollback conflict at ' + f.path);
    if (f.before !== null) backup(dir, index, f.before);
    return {f, index};
  });
  // Restore sources first so interruption during a move never loses both copies.
  for (const remove of [false, true]) {
    for (const item of pending) {
      if (!item || (item.f.before === null) !== remove) continue;
      const {f, index} = item;
      const dest = path.join(root, f.path);
      const check = () => {
        if ((current(root, f.path, true)?.hash ?? null) !== f.after) throw new Error('Rollback conflict at ' + f.path);
      };
      check();
      if (f.before === null) {
        unlinkSync(dest);
      } else {
        const tmp = path.join(path.dirname(dest), '.gsdt-restore-' + randomUUID());
        writeFileSync(tmp, backup(dir, index, f.before), {mode: 0o600, flag: 'wx'});
        try {
          chmodSync(tmp, f.mode);
          check();
          renameSync(tmp, dest);
        } finally {
          if (existsSync(tmp)) unlinkSync(tmp);
        }
      }
    }
  }
}

export function recovery(root: string, action: string, value: string): Run | Run[] {
  const gitDir = git(root, ['rev-parse', '--absolute-git-dir']);
  if (gitDir.status) throw new Error('Cannot locate Git metadata');
  const store = path.join(chomp(gitDir.stdout), 'gsdt-compact');
  if (action === '--prepare') {
    directory(store, true);
    return prepare(root, store, value);
  }
  if (!directory(store)) {
    if (action === '--history') return [];
    throw new Error('No compact history');
  }
  if (action === '--history') {
    return readdirSync(store).filter(id => idPattern.test(id)).map(id => load(store, id))
      .sort((a, b) => b.created.localeCompare(a.created));
  }
  const run = load(store, value);
  const dir = path.join(store, value);
  if (action === '--complete') {
    if (run.status === 'rolled-back') throw new Error('Already rolled back');
    for (const [i, f] of run.files.entries()) {
      if (f.before !== null) backup(dir, i, f.before);
      if ((current(root, f.path)?.hash ?? null) !== f.after) throw new Error('Unexpected result for ' + f.path);
    }
    run.status = 'complete';
  } else if (action === '--rollback') {
    if (run.status === 'rolled-back') return run;
    restore(root, dir, run);
    run.status = 'rolled-back';
  } else throw new Error('Unknown recovery action');
  save(dir, run);
  return run;
}
