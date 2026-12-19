import assert from 'node:assert/strict';
import { existsSync, readFileSync, symlinkSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { git, gsdt, tmp, WIN, write } from './g1-helpers.ts';

function ok(cwd: string, ...args: string[]) {
  const result = git(cwd, ...args);
  assert.equal(result.status, 0, result.out);
  return result.stdout.trimEnd();
}
function fixture() {
  const dir = tmp('memory repo');
  ok(dir, 'init', '-qb', 'main');
  const file = (name: string) => path.join(dir, name);
  const run = (...args: string[]) => gsdt('memory', args, { cwd: dir });
  const json = (code: number, ...args: string[]) => {
    const result = run(...args, '--json');
    assert.equal(result.status, code, result.out);
    return JSON.parse(result.stdout);
  };
  return { dir, file, run, json };
}

const topic = '.planning/memory/build.md';
const phase = '.planning/phases/07-thing/07-MEMORY.md';
test('empty reads never initialize, explicit init preserves prior files and limits discovery', () => {
  const { dir, file, run, json } = fixture();
  assert.match(run('--help').stdout, /baseline/);
  assert.deepEqual(json(0, 'index').files, []);
  assert.equal(run('init', '--typo').status, 2);
  assert.equal(existsSync(file('MEMORY.md')), false);
  assert.equal(existsSync(file('.planning')), false);
  json(0, 'init');
  assert.match(readFileSync(file('MEMORY.md'), 'utf8'), /^# /);
  assert.ok(existsSync(file('.planning/memory')));
  write(file('MEMORY.md'), 'preserve me');
  json(0, 'init');
  assert.equal(readFileSync(file('MEMORY.md'), 'utf8'), 'preserve me');
  write(file(topic), '🧠');
  write(file(phase), 'phase');
  write(file('.planning/phases/07-thing/07-PLAN.md'), 'private');
  write(file('.planning/memory/nested/private.md'), 'private');
  write(file('.claude/MEMORY.md'), 'private');
  const report = json(0, 'index', '--repo', dir);
  assert.deepEqual(report.files.map(f => [f.path, f.kind, f.bytes, f.limit]), [
    ['MEMORY.md', 'project', 11, 1024], [topic, 'topic', 4, 16384], [phase, 'phase', 5, 4096],
  ]);
  assert.match(report.files[0].sha256, /^[0-9a-f]{64}$/);
  assert.doesNotMatch(JSON.stringify(report), /preserve me|private/);
  json(0, 'check');
});

test('check locates duplicates and byte overages without printing note contents', () => {
  const { file, json, run } = fixture();
  write(file('MEMORY.md'), 'a'.repeat(1024));
  write(file(phase), 'é'.repeat(2049));
  write(file(topic), '# Heading\n- Never   store confidential credentials here\n');
  write(file('.planning/memory/tools.md'), 'never store confidential credentials here\n```\nnever store confidential credentials here\n```');
  const report = json(1, 'check');
  assert.deepEqual(report.oversized.map(f => f.path), [phase]);
  assert.deepEqual(report.duplicates, [[{ path: topic, line: 2 }, { path: '.planning/memory/tools.md', line: 1 }]]);
  assert.doesNotMatch(run('check').out + JSON.stringify(report), /credentials/i);
});

test('local snapshots track added, edited and deleted notes by version without storing text', () => {
  const { file, json, run } = fixture();
  assert.equal(run('changes').status, 2);
  write(file('MEMORY.md'), 'private text\n');
  write(file(topic), 'old');
  const first = json(0, 'snapshot');
  const stored = file('.git/gsdt-memory/' + first.id + '.json');
  assert.doesNotMatch(readFileSync(stored, 'utf8'), /private text/);
  write(file('MEMORY.md'), 'private text\r\n');
  json(0, 'changes');
  write(file(phase), 'new');
  unlinkSync(file(topic));
  write(file('MEMORY.md'), 'changed');
  const delta = json(1, 'changes');
  assert.deepEqual(delta, { id: first.id, added: [phase], modified: ['MEMORY.md'], deleted: [topic] });
  const second = json(0, 'snapshot');
  assert.notEqual(second.id, first.id);
  json(0, 'changes');
  assert.deepEqual(json(1, 'changes', first.id), delta);
  assert.equal(run('changes', '../config').status, 2);
  write(stored, '{"version":1,"files":null}');
  assert.equal(run('changes', first.id).status, 2);
});

test('symlinks cannot redirect discovery, init or snapshot writes', { skip: WIN }, () => {
  const { run, file } = fixture();
  const outside = tmp('outside');
  symlinkSync(outside, file('.planning'));
  assert.equal(run('init').status, 2);
  assert.equal(existsSync(path.join(outside, 'memory')), false);
  assert.equal(existsSync(file('MEMORY.md')), false);
  unlinkSync(file('.planning'));
  symlinkSync(outside, file('.git/gsdt-memory'));
  assert.equal(run('snapshot').status, 2);
  symlinkSync(write(path.join(outside, 'secret'), 'private'), file('MEMORY.md'));
  assert.equal(run('index').status, 2);
});

test('worktrees compares every pair against its fork, including dirty adds and deletes', () => {
  const { dir, file, json } = fixture();
  write(file('MEMORY.md'), 'base\n');
  write(file(phase), 'base phase\n');
  ok(dir, 'add', '.');
  ok(dir, 'commit', '-qm', 'base');
  const a = tmp('left side'), b = tmp('right side');
  ok(dir, 'worktree', 'add', '-qb', 'left', a);
  ok(dir, 'worktree', 'add', '-qb', 'right', b);
  write(path.join(a, 'MEMORY.md'), 'left\n');
  unlinkSync(path.join(a, phase));
  ok(a, 'commit', '-qam', 'left');
  write(path.join(a, topic), 'one\n');
  write(path.join(b, topic), 'one\r\n');
  json(0, 'worktrees');
  write(path.join(b, 'MEMORY.md'), 'right\n');
  write(path.join(b, phase), 'edited\n');
  write(path.join(b, topic), 'two\n');
  const result = json(1, 'worktrees');
  assert.equal(result.worktrees.length, 3);
  assert.deepEqual(result.conflicts.map(c => c.path).sort(), ['MEMORY.md', topic, phase].sort());
  assert.equal(result.conflicts.some(c => c.left === dir || c.right === dir), false);
  json(0, 'snapshot');
  assert.equal(gsdt('memory', ['changes'], { cwd: a }).status, 2);
});

test('baseline is explicit and independent of Git, native reports only switches', () => {
  const { file, json, run } = fixture();
  write(file('.claude/settings.json'), '{"autoMemoryEnabled":false,"extra":"PRIVATE"}');
  const settings = json(0, 'native');
  assert.ok(settings.claude.some(s => s.scope === 'project' && s.value === false));
  assert.doesNotMatch(JSON.stringify(settings), /PRIVATE/);
  assert.equal(run('baseline').status, 2);
  const log = write(path.join(tmp(), 'log.jsonl'), '{"type":"turn.completed","usage":{"input_tokens":123,"output_tokens":7}}');
  const result = gsdt('memory', ['baseline', log, '--json'], { cwd: tmp() });
  assert.equal(result.status, 0, result.out);
  assert.equal(JSON.parse(result.stdout).providers.codex.inputTokens, 123);
});

test('unresolved index conflicts are visible even with a single checkout', () => {
  const { dir, file, json } = fixture();
  write(file('MEMORY.md'), 'base\n');
  ok(dir, 'add', '.');
  ok(dir, 'commit', '-qm', 'base');
  ok(dir, 'switch', '-qc', 'other');
  write(file('MEMORY.md'), 'other\n');
  ok(dir, 'commit', '-qam', 'other');
  ok(dir, 'switch', '-q', 'main');
  write(file('MEMORY.md'), 'main\n');
  ok(dir, 'commit', '-qam', 'main');
  assert.equal(git(dir, 'merge', 'other').status, 1);
  assert.deepEqual(json(1, 'worktrees').unmerged.map(f => f.path), ['MEMORY.md']);
});

test('a skipped checkout path cannot be mistaken for a deletion', () => {
  const { dir, file, run } = fixture();
  write(file(topic), 'base');
  ok(dir, 'add', '.');
  ok(dir, 'commit', '-qm', 'base');
  const other = tmp('sparse');
  ok(dir, 'worktree', 'add', '-qb', 'other', other);
  ok(other, 'update-index', '--skip-worktree', topic);
  unlinkSync(path.join(other, topic));
  write(file(topic), 'changed');
  const result = run('worktrees');
  assert.equal(result.status, 2, result.out);
  assert.match(result.stderr, /sparse|skipped/i);
});
