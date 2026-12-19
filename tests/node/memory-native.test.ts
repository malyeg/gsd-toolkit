import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { inspectNativeMemory } from '../../src/memory-native.ts';

function fixture(t: TestContext) {
  const base = mkdtempSync(path.join(tmpdir(), 'gsdt-native-memory-'));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const home = path.join(base, 'home');
  const root = path.join(base, 'repo');
  const env: NodeJS.ProcessEnv = { HOME: home, USERPROFILE: home };
  function write(relative: string, contents: string) {
    const dest = path.join(base, relative);
    mkdirSync(path.dirname(dest), { recursive: true });
    writeFileSync(dest, contents);
  }
  return { base, root, env, write };
}

test('reads scoped native memory booleans without resolving precedence or returning other settings', t => {
  const { root, env, write } = fixture(t);
  write('home/.claude/settings.json', '{"autoMemoryEnabled": true, "env": {"API_KEY":"private-token", "CLAUDE_CODE_DISABLE_AUTO_MEMORY":"1"}}');
  write('repo/.claude/settings.json', '{"autoMemoryEnabled":false}');
  write('repo/.claude/settings.local.json', '{"autoMemoryEnabled":true}');
  write('home/.codex/config.toml', '[features]\nmemories = true # private-token\n[memories]\nuse_memories = false\ngenerate_memories = true\n');
  write('repo/.codex/config.toml', '[features]\nmemories = false\n[memories]\nuse_memories = true\n');
  env.CLAUDE_CODE_DISABLE_AUTO_MEMORY = '1';
  const r = inspectNativeMemory(root, env);
  const configured = (scope: string, setting: string, value: boolean) => ({ scope, setting, state: 'configured', value });
  assert.deepEqual(r.claude.filter(s => s.setting === 'autoMemoryEnabled'), [configured('user', 'autoMemoryEnabled', true), configured('project','autoMemoryEnabled',false), configured('project-local','autoMemoryEnabled',true)]);
  assert.ok(r.claude.some(s => JSON.stringify(s) === JSON.stringify(configured('environment','CLAUDE_CODE_DISABLE_AUTO_MEMORY',true))));
  assert.ok(r.claude.some(s => JSON.stringify(s) === JSON.stringify(configured('user','CLAUDE_CODE_DISABLE_AUTO_MEMORY',true))));
  assert.deepEqual(r.codex, [configured('user','features.memories',true),configured('user','memories.use_memories',false),configured('user','memories.generate_memories',true),configured('project','features.memories',false),configured('project','memories.use_memories',true),{ scope:'project',setting:'memories.generate_memories',state:'unset' }]);
  assert.ok(!JSON.stringify(r).includes('private-token'));
});

test('honors provider homes and distinguishes absent, unreadable, invalid and unset values', t => {
  const { base, root, env, write } = fixture(t);
  env.CLAUDE_CONFIG_DIR = path.join(base, 'custom-claude');
  env.CODEX_HOME = path.join(base, 'custom-codex');
  env.CLAUDE_CODE_DISABLE_AUTO_MEMORY = 'secret';
  write('custom-claude/settings.json', '{"autoMemoryEnabled":"secret"}');
  write('repo/.claude/settings.json', '{invalid');
  write('custom-codex/config.toml', '[features]\nmemories = "secret"\n[memories]\nuse_memories = false\n');
  const r = inspectNativeMemory(root, env);
  assert.deepEqual(r.claude.filter(s => s.setting === 'autoMemoryEnabled').map(s => s.state), ['unknown','unknown','unavailable']);
  assert.equal(r.claude.find(s => s.scope === 'environment')?.state, 'unknown');
  assert.deepEqual(r.codex.map(s => s.state), ['unknown','configured','unset','unavailable','unavailable','unavailable']);
  assert.ok(!JSON.stringify(r).includes('secret'));
});

test('ignores TOML comment and string contents, unrelated tables and duplicate assignments', t => {
  const { root, env, write } = fixture(t);
  write('home/.codex/config.toml', `instructions = """
[features]
memories = true
"""
# [memories]
[other]
use_memories = true
[features]
memories = false
[memories]
use_memories = true
use_memories = false
`);
  const r = inspectNativeMemory(root, env);
  assert.equal(r.codex[0]?.value, false);
  assert.equal(r.codex[1]?.state, 'unknown');
  assert.equal(r.codex[2]?.state, 'unset');
});

test('reads simple dotted and quoted TOML keys while reporting unsupported inline configuration', t => {
  const { root, env, write } = fixture(t);
  write('home/.codex/config.toml', `"features" . 'memories' = true
memories = {use_memories = false, generate_memories = true}
`);
  write('repo/.codex/config.toml', `["features"]
memories = false
['memories']
'use_memories' = true
"generate_memories" = false
`);
  const r = inspectNativeMemory(root, env);
  assert.deepEqual(r.codex.map(s => [s.state, s.value]), [
    ['configured', true], ['unknown', undefined], ['unknown', undefined],
    ['configured', false], ['configured', true], ['configured', false],
  ]);
});

test('does not describe array-of-tables memory configuration as absent', t => {
  const { root, env, write } = fixture(t);
  write('home/.codex/config.toml', '[[memories]]\nuse_memories = true\n');
  const r = inspectNativeMemory(root, env);
  assert.equal(r.codex[1]?.state, 'unknown');
  assert.equal(r.codex[2]?.state, 'unknown');
});
