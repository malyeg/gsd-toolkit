import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, type TestContext } from 'node:test';

const launcher = path.resolve(import.meta.dirname, '../../src/launch.mjs');
const hash = (s: string | null) => s === null ? null : createHash('sha256').update(s).digest('hex');
const edit = (file: string, a: string | null, b: string | null) => ({path: file, before: hash(a), after: hash(b)});

function repo(t: TestContext) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'compact-recovery-'));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  execFileSync('git', ['init', '-q'], {cwd: root});
  const file = (p: string) => path.join(root, p);
  function write(p: string, body: string) {
    mkdirSync(path.dirname(file(p)), {recursive: true});
    writeFileSync(file(p), body);
  }
  function run(...args: string[]) {
    return spawnSync(process.execPath, [launcher, 'compact', ...args, '--json'], {cwd: root, encoding: 'utf8'});
  }
  function ok(...args: string[]) {
    const r = run(...args);
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
  }
  function prepare(...entries: ReturnType<typeof edit>[]) {
    write('plan.json', JSON.stringify(entries));
    return ok('--prepare', 'plan.json').id;
  }
  return {file, write, run, ok, prepare, read: (p: string) => readFileSync(file(p), 'utf8')};
}

test('history is read-only and interrupted edits restore exact uncommitted bytes idempotently', t => {
  const {file, ok, run, prepare, write, read} = repo(t);
  assert.deepEqual(ok('--history'), []);
  assert.ok(!existsSync(file('.git/gsdt-compact')));
  const original = 'Private local changes\r\n';
  write('a.md', original);
  write('b.md', 'original');
  const id = prepare(edit('a.md', original, 'short'), edit('b.md', 'original', 'done'));
  write('a.md', 'short');
  assert.equal(run('--complete', id).status, 2);
  const history = ok('--history');
  assert.equal(history[0].id, id);
  assert.equal(history[0].status, 'prepared');
  assert.ok(!JSON.stringify(history).includes(original.trim()));
  assert.equal(ok('--rollback', id).status, 'rolled-back');
  assert.equal(ok('--rollback', id).status, 'rolled-back');
  assert.equal(read('a.md'), original);
  assert.equal(read('b.md'), 'original');
});

test('one conflicting edit blocks rollback of the entire batch, including new files', t => {
  const {ok, run, prepare, write, read, file} = repo(t);
  write('a.md', 'before');
  const id = prepare(edit('a.md', 'before', 'after'), edit('extra.md', null, 'new'));
  write('a.md', 'after');
  write('extra.md', 'new');
  assert.equal(ok('--complete', id).status, 'complete');
  write('extra.md', 'user edit');
  assert.match(run('--rollback', id).stderr, /conflict.*extra.md/i);
  assert.equal(read('a.md'), 'after');
  assert.equal(read('extra.md'), 'user edit');
  write('extra.md', 'new');
  ok('--rollback', id);
  assert.equal(read('a.md'), 'before');
  assert.ok(!existsSync(file('extra.md')));
});

test('archive rollback recreates the source folder and restores only the approved move', t => {
  const {ok, prepare, write, read, file} = repo(t);
  const from = '.planning/phases/01-a/01-PLAN.md';
  const to = '.planning/milestones/v1.0-phases/01-a/01-PLAN.md';
  write(from, 'unique');
  const id = prepare(edit(from, 'unique', null), edit(to, null, 'unique'));
  rmSync(path.dirname(file(from)), {recursive:true});
  write(to, 'unique');
  write('.planning/milestones/v2.0-ROADMAP.md', 'keep');
  ok('--complete', id);
  ok('--rollback', id);
  assert.equal(read(from), 'unique');
  assert.ok(!existsSync(file(to)));
  assert.equal(read('.planning/milestones/v2.0-ROADMAP.md'), 'keep');
});

test('reject stale input, ambiguous flags, duplicate paths, unsafe names, symlink substitutions and damaged backups', t => {
  const {ok, run, file, prepare, write, read} = repo(t);
  write('a.md', 'before');
  const valid = edit('a.md', 'before', 'after');
  for (const entries of [[], [valid, valid], [edit('a.md','stale','after')],
    ...['../old.md', '.git/old.md', 'a/../a.md', 'a.txt', 'C:/other.md'].map(p => [edit(p, null, 'x')])]) {
    write('plan.json', JSON.stringify(entries));
    assert.equal(run('--prepare', 'plan.json').status, 2);
  }
  assert.equal(run('--rollback','../bad').status, 2);
  assert.deepEqual(ok('--history'), []);
  const id = prepare(valid);
  write('a.md', 'after');
  for (const flag of ['--all', '--auto', '--audit', '--deep', '--history']) {
    assert.equal(run(flag, '--rollback', id).status, 2);
    assert.equal(read('a.md'), 'after');
  }
  if (process.platform !== 'win32') {
    write('other.md', 'after');
    rmSync(file('a.md'));
    symlinkSync('other.md', file('a.md'));
    assert.equal(run('--rollback', id).status, 2);
    assert.equal(read('other.md'), 'after');
    rmSync(file('a.md'));
    write('a.md', 'after');
  }
  write('.git/gsdt-compact/' + id + '/0.bak', 'corrupt');
  assert.match(run('--rollback', id).stderr, /backup/i);
  assert.equal(read('a.md'), 'after');
});
