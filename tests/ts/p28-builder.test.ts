// src/builder.ts and agents/gsdt-builder.md: our own small builder, for the test only (docs/plan-thin-builder.md)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { RULES, SEEN, partOf, rulesChanged, hashPart } from '../../src/builder.ts';

const AGENT = readFileSync(new URL('../../agents/gsdt-builder.md', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('the builder is small, and holds the sentence that stands for each rule of gsd-core', () => {
  assert.equal(AGENT.length < 13_500, true, String(AGENT.length));
  assert.match(AGENT, /^---\nname: gsdt-builder\n/);
  for (const r of RULES) assert.equal(AGENT.includes(r.ours), true, `${r.file} ${r.from}: ${r.ours}`);
  for (const r of RULES) assert.match(r.hash, /^[0-9a-f]{12}$/);
});

test('partOf: from the line that begins a part to the one that ends it; the name of the home folder is no change', () => {
  const t = 'a\n<x>\none ~/.claude/b\n</x>\n<x>\ntwo\n</x>\n## H\nthree\n## I\n';
  assert.equal(partOf(t, '<x>', '</x>'), '<x>\none ~/.claude/b\n</x>');
  assert.equal(partOf(t, '## H', '## I'), '## H\nthree\n## I');
  assert.equal(partOf(t, '', ''), t.trim());
  assert.equal(partOf(t, '<y>', '</y>'), null);
  assert.equal(partOf(t, '## I', '<x>'), null);
  assert.equal(hashPart('see $HOME/.claude/b'), hashPart('see /Users/me/.claude/b'));
  assert.equal(hashPart('see ~/.claude/b\r\n'), hashPart('see ./.claude/b'));
  assert.notEqual(hashPart('see b'), hashPart('see c'));
});

test('rulesChanged: names each part that is other than the one we wrote from, and a file that is gone; nothing changed = nothing', () => {
  const rules = [{ file: 'agents/a.md', from: '<x>', to: '</x>', ours: '', hash: hashPart('<x>\n1\n</x>') }, { file: 'b.md', from: '', to: '', ours: '', hash: hashPart('b') }];
  const on = (a: string | null, b: string | null): string[] => rulesChanged((f) => (f === 'agents/a.md' ? a : b), rules);
  assert.deepEqual(on('0\n<x>\n1\n</x>\n9', 'b\n'), []);
  assert.deepEqual(on('<x>\n2\n</x>', 'b'), ['agents/a.md, from "<x>" to "</x>"']);
  assert.deepEqual(on('<y>', 'c'), ['agents/a.md, from "<x>" to "</x>" (not there any more)', 'b.md']);
  // no gsd-core where we look: nothing can be said, and that is said
  assert.deepEqual(on(null, null), ['gsd-core was not found, so nobody knows if its rules changed']);
});

const CORE = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'));
const version = existsSync(`${CORE}/gsd-core/VERSION`) ? readFileSync(`${CORE}/gsd-core/VERSION`, 'utf8').trim() : '';
test('the hashes are those of the gsd-core that we wrote from', { skip: version !== SEEN && `gsd-core ${SEEN} is not installed here` }, () => {
  assert.deepEqual(rulesChanged((f) => (existsSync(`${CORE}/${f}`) ? readFileSync(`${CORE}/${f}`, 'utf8') : null)), []);
});
