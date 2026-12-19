import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { writeMemory } from '../../src/memory-write.ts';
import { git, tmp, WIN, write } from './g1-helpers.ts';

function ok(cwd: string, ...args: string[]) {
  const result = git(cwd, ...args);
  assert.equal(result.status, 0, result.out);
  return result.stdout;
}

const phaseDir = '.planning/phases/07-thing';
const phase = phaseDir + '/07-MEMORY.md';
const topic = '.planning/memory/build.md';

function fixture() {
  const root = tmp('memory writing');
  ok(root, 'init', '-qb', 'main');
  const file = (name: string) => path.join(root, name);
  const read = (name: string) => readFileSync(file(name), 'utf8');
  mkdirSync(file(phaseDir), { recursive: true });
  const run = (command: 'record' | 'promote' | 'import', args: string[], apply = false) => writeMemory(root, command, args, apply);
  return { root, file, read, run };
}

test('record appends one decision to the actual phase file and is idempotent', () => {
  const { root, file, read, run } = fixture();
  write(file(phase), '# Prior handoff\r\n\r\n- Existing decision\r\n');
  const decision = 'project: Keep builds deterministic';
  const report = run('record', ['7', decision]);
  assert.equal(report.findings, false);
  assert.equal(read(phase), '# Prior handoff\r\n\r\n- Existing decision\r\n- ' + decision + '\r\n');
  run('record', ['07', decision]);
  assert.equal(read(phase).split(decision).length, 2);
  assert.equal(existsSync(file('MEMORY.md')), false);
  assert.equal(existsSync(file('.planning/memory')), false);
  mkdirSync(file('.planning/phases/2.1-next'));
  run('record', ['02.1', 'One handoff']);
  assert.equal(read('.planning/phases/2.1-next/2.1-MEMORY.md'), '# Phase 2.1 memory\n\n- One handoff\n');
  assert.equal(ok(root, 'diff', '--cached', '--name-only'), '');
});

test('record rejects missing or ambiguous phases and invalid or oversized text without truncating', () => {
  const { file, read, run } = fixture();
  for (const args of [['9', 'decision'], ['../7', 'decision'], ['7', 'one\ntwo'], ['7', 'one\u001btwo'], ['7', '  '], ['7', 'project: '], ['7', 'é'.repeat(257)]]) {
    assert.throws(() => run('record', args));
  }
  mkdirSync(file('.planning/phases/7-another'));
  assert.throws(() => run('record', ['7', 'decision']), /ambiguous/i);
  assert.equal(existsSync(file(phase)), false);
  const { file: other, read: readOther, run: otherRun } = fixture();
  const prior = '# Phase memory\n' + 'é'.repeat(2035) + '\n';
  write(other(phase), prior);
  assert.throws(() => otherRun('record', ['7', 'This takes the file above its limit']), /4096|limit/i);
  assert.equal(readOther(phase), prior);
});

test('promotion previews without writes or content disclosure and copies only marked durable lines', () => {
  const { file, read, run } = fixture();
  const prior = '# Phase 07 memory\n\n- project: Keep builds deterministic\n- Local private handoff\n- project: Never skip verification\n- project: Keep builds deterministic\n\n```md\n- project: Code example only\n```\n<!--\n- project: Hidden comment\n-->\n';
  write(file(phase), prior);
  const preview = run('promote', ['07', 'build']);
  assert.doesNotMatch(JSON.stringify(preview), /deterministic|verification|private|example|Hidden/);
  assert.equal(existsSync(file('MEMORY.md')), false);
  assert.equal(existsSync(file('.planning/memory')), false);
  run('promote', ['07', 'build'], true);
  assert.equal(read(topic), '# build\n\n- Keep builds deterministic\n- Never skip verification\n');
  assert.match(read('MEMORY.md'), /- \[build\]\(\.planning\/memory\/build\.md\)/);
  assert.equal(read(phase), prior);
  const originalTopic = read(topic), originalIndex = read('MEMORY.md');
  run('promote', ['7', 'build'], true);
  assert.equal(read(topic), originalTopic);
  assert.equal(read('MEMORY.md'), originalIndex);
});

test('promotion preserves existing notes and uses a preflight before applying any writes', () => {
  const { file, read, run } = fixture();
  write(file(phase), '- project: Existing decision\n- project: New decision\n');
  const priorTopic = '# Existing topic\n\n- Existing decision\n';
  write(file(topic), priorTopic);
  const fullIndex = 'x'.repeat(1024);
  write(file('MEMORY.md'), fullIndex);
  assert.throws(() => run('promote', ['7', 'build'], true), /1024|limit/i);
  assert.equal(read(topic), priorTopic);
  assert.equal(read('MEMORY.md'), fullIndex);
  write(file('MEMORY.md'), '# My index\n\n- [Build notes](.planning/memory/build.md)\n');
  const index = read('MEMORY.md');
  run('promote', ['7', 'build'], true);
  assert.equal(read(topic), priorTopic + '- New decision\n');
  assert.equal(read('MEMORY.md'), index);
});

test('import copies only the named reviewed Markdown export when applied, with a link and no clobbering', () => {
  const { file, read, run } = fixture();
  const exportDir = tmp('reviewed exports');
  const source = write(path.join(exportDir, 'approved.md'), '# Explicit export\r\n\r\nReviewed knowledge\r\n');
  write(path.join(exportDir, 'other.md'), 'Not reviewed');
  const preview = run('import', [source, 'build']);
  assert.doesNotMatch(JSON.stringify(preview), /reviewed|knowledge|explicit export/i);
  assert.equal(existsSync(file('.planning/memory')), false);
  run('import', [source, 'build'], true);
  assert.equal(read(topic), readFileSync(source, 'utf8'));
  assert.match(read('MEMORY.md'), /- \[build\]\(\.planning\/memory\/build\.md\)/);
  run('import', [source, 'build'], true);
  write(source, '# Changed export\n');
  assert.throws(() => run('import', [source, 'build'], true), /already exists|different/i);
  assert.match(read(topic), /Reviewed knowledge/);
  assert.equal(existsSync(file('.planning/memory/other.md')), false);
});

test('unsafe names, malformed or oversized exports and conflict markers cannot be applied', () => {
  const { file, read, run } = fixture();
  const dir = tmp();
  const source = write(path.join(dir, 'approved.md'), 'Reviewed decision');
  for (const name of ['../build', 'a/b', '.hidden', 'build.md', 'con', 'a\\b', '7', '7-build']) {
    assert.throws(() => run('import', [source, name], true));
  }
  assert.throws(() => run('import', [write(path.join(dir, 'other.txt'), 'text'), 'build'], true));
  write(source, 'é'.repeat(8193));
  assert.throws(() => run('import', [source, 'build'], true), /16384|limit/i);
  writeFileSync(source, Buffer.from([0xff, 0xfe]));
  assert.throws(() => run('import', [source, 'build'], true), /UTF-8/i);
  write(source, '<<<<<<< HEAD\nprivate\n=======\nother\n>>>>>>> other\n');
  assert.throws(() => run('import', [source, 'build'], true), /conflict/i);
  assert.equal(existsSync(file('MEMORY.md')), false);
  const conflicted = '<<<<<<< HEAD\n- project: first\n=======\n- project: second\n>>>>>>> other\n';
  write(file(phase), conflicted);
  assert.throws(() => run('record', ['7', 'decision']), /conflict/i);
  assert.throws(() => run('promote', ['7', 'build'], true), /conflict/i);
  assert.equal(read(phase), conflicted);
  assert.equal(existsSync(file('.planning/memory')), false);
});

test('record rejects an unresolved or skipped index path even when the file itself looks valid', () => {
  const { root, file, read, run } = fixture();
  write(file(phase), 'base\n');
  ok(root, 'add', '.');
  ok(root, 'commit', '-qm', 'base');
  ok(root, 'update-index', '--skip-worktree', phase);
  assert.throws(() => run('record', ['7', 'one decision']), /skip|sparse/i);
  ok(root, 'update-index', '--no-skip-worktree', phase);
  ok(root, 'switch', '-qc', 'other');
  write(file(phase), 'other\n');
  ok(root, 'commit', '-qam', 'other');
  ok(root, 'switch', '-q', 'main');
  write(file(phase), 'main\n');
  ok(root, 'commit', '-qam', 'main');
  assert.equal(git(root, 'merge', 'other').status, 1);
  write(file(phase), 'looks resolved\n');
  assert.throws(() => run('record', ['7', 'one decision']), /unmerged|conflict/i);
  assert.equal(read(phase), 'looks resolved\n');
});

test('symlink files and parent directories cannot redirect memory reads or writes', { skip: WIN }, () => {
  const { file, run } = fixture();
  const outside = tmp('outside');
  const source = write(path.join(outside, 'approved.md'), 'Reviewed decision');
  symlinkSync(source, file(phase));
  assert.throws(() => run('record', ['7', 'private decision']), /symlink|regular file|unsafe/i);
  assert.throws(() => run('promote', ['7', 'build'], true), /symlink|regular file|unsafe/i);
  unlinkSync(file(phase));
  symlinkSync(outside, file('.planning/memory'));
  assert.throws(() => run('import', [source, 'build'], true), /symlink|directory|unsafe/i);
  assert.equal(existsSync(path.join(outside, 'build.md')), false);
  unlinkSync(file('.planning/memory'));
  symlinkSync(outside, file('linked-source'));
  assert.throws(() => run('import', [file('linked-source/approved.md'), 'build'], true), /symlink|directory|unsafe/i);
  assert.equal(existsSync(file('MEMORY.md')), false);
  assert.equal(readFileSync(source, 'utf8'), 'Reviewed decision');
});

test('distinct literal decision text is preserved', () => {
  const { read, run } = fixture();
  run('record', ['7', 'Compare literal "a b"']);
  run('record', ['7', 'Compare literal "a  b"']);
  assert.match(read(phase), /literal "a  b"/);
});

test('tracked symlink stubs are refused', () => {
  const { root, file, read, run } = fixture();
  write(file(phase), 'outside-file');
  const hash = ok(root, 'hash-object', '-w', phase).trim();
  ok(root, 'update-index', '--add', '--cacheinfo', '120000,' + hash + ',' + phase);
  assert.throws(() => run('record', ['7', 'new decision']), /symlink/i);
  assert.equal(read(phase), 'outside-file');
});
