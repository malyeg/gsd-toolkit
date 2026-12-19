// The memory infrastructure is opt-in and must not feed the existing workflow.
import assert from 'node:assert/strict';
import { chmodSync, existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { HOME, PKG, env, git, gsdt, tmp, write } from './g1-helpers.ts';

test('explicit memory commands leave session, prompt, rule and workflow inputs alone', () => {
  const repo = tmp('memory-repo');
  const file = (name: string) => path.join(repo, name);
  const bin = tmp('memory-bin');
  const calls = path.join(bin, 'unexpected-agent-call');
  // Any attempted provider launch is recorded and fails, even if the caller ignores its exit status.
  for (const name of ['claude', 'codex', 'gsd_run', 'fake-provider']) {
    const stub = write(path.join(bin, name), '#!/bin/sh\necho ' + name + ' >> "$MEMORY_AGENT_LOG"\nexit 77\n');
    if (process.platform !== 'win32') chmodSync(stub, 0o755);
    write(stub + '.cmd', '@echo off\r\necho ' + name + ' >> "%MEMORY_AGENT_LOG%"\r\nexit /b 77\r\n');
  }
  const agentCalls = () => existsSync(calls) ? readFileSync(calls, 'utf8') : '';
  const e = env({
    PATH: [bin, path.join(PKG, 'bin'), process.env.PATH ?? process.env.Path ?? ''].join(path.delimiter),
    MEMORY_AGENT_LOG: calls, GSD_NO_CORE: '1',
    CLAUDE_PID: String(process.pid),
    GSD_PS_STUB: write(path.join(bin, 'ps.txt'), ''),
  });
  function cli(name: string, args: string[] = [], cwd = repo, input = '', extra: NodeJS.ProcessEnv = {}) {
    const result = gsdt(name, args, { cwd, input, fullEnv: { ...e, ...extra } });
    assert.equal(result.status, 0, [name, ...args].join(' ') + ': ' + result.out);
    return result.stdout;
  }
  function gitOk(...args: string[]) {
    const result = git(repo, ...args);
    assert.equal(result.status, 0, result.out);
    return result.stdout;
  }
  gitOk('init', '-q', '-b', 'main');
  write(file('AGENTS.md'), '# Project instructions\n\nKeep the public API stable.\n');
  write(file('.planning/ROADMAP.md'), '# Roadmap\n\n### Phase 1: Thing\n');
  write(file('.planning/phases/01-thing/01-SPEC.md'), '# Requirements\n\n1. A thing works.\n');
  gitOk('add', '.');
  gitOk('commit', '-qm', 'fixture');
  const bootstrap = () => cli('bootstrap-repo', ['--agents', 'claude,codex', '--no-study', '--no-ui']);
  bootstrap();
  gitOk('add', '-A');
  gitOk('commit', '-qm', 'integration');

  const start = (provider = 'custom') => cli('start', ['-p', '1', '--provider', provider, '--agent-command', 'fake-provider', '--no-launch']);
  // Establish a real phase worktree through the normal launcher first.
  start();
  const wt = gitOk('worktree', 'list', '--porcelain').split(/\r?\n/).filter(line => line.startsWith('worktree '))[1]?.slice(9);
  assert.ok(wt);
  const hook = (provider: string) => cli('rules', ['--hook'], bin, JSON.stringify({
    cwd: repo, hook_event_name: 'SessionStart', session_id: provider, source: 'startup', model: provider,
  }), provider === 'claude' ? { CLAUDE_PROJECT_DIR: repo } : { CLAUDE_PID: undefined });
  function inputs() {
    return {
      rules: cli('rules'),
      claudeRules: hook('claude'),
      codexRules: hook('codex'),
      step: cli('rules', ['step', 'discuss']),
      flowSkill: cli('rules', ['skill', 'gsdt-flow', '--version']),
      domainSkill: cli('rules', ['skill', 'gsdt-domain', '--version']),
      flow: cli('flow-next', ['1', '--json'], wt),
      autoFlow: cli('flow-next', ['1', '--auto', '--json'], wt),
      instructions: readFileSync(file('AGENTS.md'), 'utf8'),
      canonical: readFileSync(file('.gsd/INSTRUCTIONS.md'), 'utf8'),
    };
  }
  const beforeInputsCalls = agentCalls();
  const before = inputs();
  const inputCalls = agentCalls().slice(beforeInputsCalls.length);
  assert.match(before.rules, /phase action/);
  assert.match(before.claudeRules, /GSD toolkit rules/);
  assert.match(before.codexRules, /GSD toolkit rules/);
  assert.match(before.flow, /discuss/);
  const launchLines = () => ['claude', 'codex', 'custom'].map(provider => {
    const line = start(provider).split(/\r?\n/).find(line => line.includes('fake-provider') && line.includes('gsdt-flow'));
    assert.ok(line, provider + ' launch command');
    return line;
  });
  const beforeLaunchCalls = agentCalls();
  const prompts = launchLines();
  const launchCalls = agentCalls().slice(beforeLaunchCalls.length);
  cli('notify', ['--hook'], repo, JSON.stringify({
    cwd: repo, hook_event_name: 'UserPromptSubmit', session_id: 'memory-boundary', session_title: 'Fixture session',
  }));
  const sessions = path.join(HOME, '.config', 'gsd', 'sessions');
  const sessionFiles = () => readdirSync(sessions).sort().map(name => [name, readFileSync(path.join(sessions, name), 'utf8')]);
  const originalSessions = sessionFiles();
  assert.equal(originalSessions.length, 1);

  assert.equal(existsSync(file('MEMORY.md')), false);
  assert.equal(existsSync(file('.planning/memory')), false);
  const beforeInitCalls = agentCalls();
  cli('memory', ['init']);
  assert.equal(agentCalls(), beforeInitCalls, 'memory init must not invoke providers or gsd-core');
  assert.ok(existsSync(file('MEMORY.md')));
  assert.ok(existsSync(file('.planning/memory')));
  const notes = {
    'MEMORY.md': '# Project memory\n\nA synthetic project-only memory fact.\n',
    '.planning/memory/build.md': '# Build\n\nA synthetic topic-only memory fact.\n',
    '.planning/phases/01-thing/01-MEMORY.md': '# Phase memory\n\nA synthetic phase-only memory fact.\n',
  };
  for (const [name, content] of Object.entries(notes)) {
    write(file(name), content);
    write(path.join(wt, name), content);
  }
  // A populated memory file alone must make no difference to any automatic entrypoint.
  const beforePopulatedCalls = agentCalls();
  assert.deepEqual(inputs(), before);
  assert.equal(agentCalls().slice(beforePopulatedCalls.length), inputCalls, 'populated memory must not add any executable invocations to workflow inputs');
  const beforeCalls = agentCalls();
  const status = gitOk('status', '--porcelain');
  const head = gitOk('rev-parse', 'HEAD');
  for (const args of [['index', '--json'], ['check', '--json'], ['snapshot', '--json'], ['changes', '--json']]) {
    assert.doesNotThrow(() => JSON.parse(cli('memory', args)));
  }
  assert.equal(agentCalls(), beforeCalls, 'explicit memory commands must not invoke providers or gsd-core');
  assert.equal(gitOk('status', '--porcelain'), status, 'memory commands must not change the working tree or staging area');
  assert.equal(gitOk('rev-parse', 'HEAD'), head, 'memory commands must not commit');
  assert.deepEqual(sessionFiles(), originalSessions, 'memory commands must not update session notes');
  bootstrap();
  assert.deepEqual(inputs(), before);
  const afterLaunchCalls = agentCalls();
  assert.deepEqual(launchLines(), prompts);
  assert.equal(agentCalls().slice(afterLaunchCalls.length), launchCalls, 'populated memory must not add executable invocations to phase launch');
  for (const [name, content] of Object.entries(notes)) {
    assert.equal(readFileSync(file(name), 'utf8'), content);
    assert.equal(readFileSync(path.join(wt, name), 'utf8'), content);
  }
});
