import assert from 'node:assert/strict';
import { existsSync, readFileSync, symlinkSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { git, gsdt, tmp, WIN, write } from './g1-helpers.ts';

function fixture() {
  const repo = tmp('recall');
  const file = (name: string) => path.join(repo, name);
  const ok = (...args: string[]) => {
    const r = git(repo, ...args);
    assert.equal(r.status, 0, r.out);
    return r.stdout.trim();
  };
  ok('init', '-qb', 'phase-7-payments');
  const phase = file('.planning/phases/07-payments/07-MEMORY.md');
  const topic = file('.planning/memory/payments.md');
  write(phase, '# Notes\n- Previous constraint.\n- project: Use the stable callback.\n');
  write(file('.planning/phases/08-users/08-MEMORY.md'), '- Other phase data.\n');
  write(file('MEMORY.md'), '# Project memory\n- [Payments](.planning/memory/payments.md)\n- [Release](.planning/memory/release.md)\n');
  write(topic, '# Billing\n- Retry only once.\n- Use the stable callback.\n');
  write(file('.planning/memory/release.md'), '- Stay on version zero.\n');
  write(file('.planning/memory/execute.md'), '- Unlinked internal note.\n');
  write(file('AGENTS.md'), 'Original policy\n');
  write(file('.gsd.conf'), 'providers = claude,codex\n');
  ok('add', '.');
  ok('commit', '-qm', 'fixture');
  const recall = (...args: string[]) => gsdt('memory', ['recall', ...args], {cwd: repo});
  const step = (name: string, env: NodeJS.ProcessEnv = {}, cwd = repo) => {
    const r = gsdt('rules', ['step', name], {cwd, env});
    assert.equal(r.status, 0, r.out);
    return r;
  };
  return {repo, file, phase, topic, step, recall, ok};
}

test('explicit recall selects only the current phase and matching linked topics, or a named project topic', () => {
  const f = fixture();
  const r = f.recall('7', '--json');
  assert.equal(r.status, 0, r.out);
  const data = JSON.parse(r.stdout);
  assert.match(data.text, /Use the stable callback/);
  assert.match(data.text, /Retry only once/);
  assert.equal(data.text.match(/stable callback/g).length, 1);
  assert.equal(data.bytes, Buffer.byteLength(data.text));
  assert.doesNotMatch(r.stdout, /Other phase data|Stay on version zero|Unlinked internal note/);
  const release = f.recall('release');
  assert.equal(release.status, 0, release.out);
  assert.match(release.stdout, /Stay on version zero/);
  assert.doesNotMatch(release.stdout, /callback/);
  assert.equal(f.recall('../private').status, 2);
  assert.equal(f.recall('42').status, 2);
  assert.equal(f.recall('no-such-topic').status, 2);
  assert.equal(f.ok('status', '--porcelain'), '');
});

test('only selective mode adds a phase reminder, never note text or automatic capture', () => {
  const f = fixture();
  const before = f.step('execute').stdout;
  assert.doesNotMatch(before, /callback|gsdt-memory/);
  const reminder = before + '\nFor shared context on demand, run gsdt-memory recall 7.\n';
  write(f.file('.gsd.conf'), 'experimental_memory = selective\n');
  assert.equal(f.step('execute', {}, path.dirname(f.phase)).stdout, reminder);
  for (const mode of ['off', 'unsupported', 'hybrid', 'automatic']) {
    assert.equal(f.step('execute', {GSD_MEMORY_MODE: mode}).stdout, before, mode);
  }
  write(f.file('.gsd.conf'), 'experimental_memory = hybrid\n');
  assert.equal(f.step('execute').stdout, before);
  assert.equal(f.step('execute', {GSD_MEMORY_MODE:'selective'}).stdout, reminder);
  assert.equal(readFileSync(f.file('AGENTS.md'), 'utf8'), 'Original policy\n');
  assert.equal(f.ok('status', '--porcelain'), 'M .gsd.conf');
});

test('a stale automatic setting cannot expose decisions or write session state', () => {
  const f = fixture();
  write(f.file('.gsd.conf'), 'experimental_memory = hybrid\n');
  for (const provider of ['claude', 'codex']) {
    const env = {GSD_SESSION_PROVIDER:provider, GSD_MEMORY_SESSION:'fresh'};
    for (const step of ['plan', 'execute', 'done']) {
      assert.equal(f.step(step, env).stdout, f.step(step, {GSD_MEMORY_MODE:'off'}).stdout, step);
    }
  }
  assert.equal(existsSync(f.file('.git/gsdt-memory/last-handoff')), false);
});

test('selective skips reviewer and verification steps, other checkouts and session hooks', () => {
  const f = fixture();
  const env = {GSD_MEMORY_MODE:'selective'};
  assert.match(f.step('plan', env).stdout, /gsdt-memory recall 7/);
  for (const name of ['review','gap-review','ui-look','ui-review','code-review','verifier','acceptance','secure','validate']) {
    assert.equal(f.step(name, env).stdout, f.step(name).stdout);
  }
  assert.equal(f.step('execute', {...env, GSD_MEMORY_ROLE:'reviewer'}).stdout, f.step('execute').stdout);
  const hook = (mode:string) => gsdt('rules', ['--hook'], {cwd:f.repo, input: JSON.stringify({cwd:f.repo}), env:{GSD_MEMORY_MODE:mode}}).stdout;
  assert.equal(hook('off'), hook('selective'));
  const wt = tmp('parallel');
  f.ok('worktree', 'add', '-qb', 'phase-8-users', wt);
  const other = f.step('execute', env, wt);
  assert.match(other.stdout, /gsdt-memory recall 8/);
  assert.doesNotMatch(other.stdout, /stable callback|Other phase data|gsdt-memory recall 7/);
  f.ok('switch', '-qc', 'main');
  assert.equal(f.step('execute', env).stdout, f.step('execute').stdout);
});

test('whole recent entries take precedence under the explicit recall byte limit and oversized notes are flagged', () => {
  const f = fixture();
  write(f.phase, Array.from({length:35}, (_, i) => '- ' + i + ' ' + 'م'.repeat(40)).join('\n') + '\n- Latest fact.\n');
  const extra = f.recall('7').stdout;
  assert.match(extra, /Latest fact/);
  assert.doesNotMatch(extra, /�/);
  assert.ok(Buffer.byteLength(extra) <= 1024);
  assert.match(extra, /omitted|more/i);
  write(f.phase, '- Too big ' + 'x'.repeat(4096));
  const large = f.recall('7');
  assert.equal(large.status, 2);
  assert.match(large.out, /limit/);
  assert.doesNotMatch(large.out, /Too big/);
});

test('malformed memory cannot inject workflow fields or replace step instructions', () => {
  const f = fixture();
  write(f.phase, '- Good note\n<<<<<<< branch\n- Conflicting secret\n>>>>>>> other\n');
  const r = f.step('plan', {GSD_MEMORY_MODE:'selective'});
  assert.match(r.out, /gsdt-memory recall 7/);
  assert.doesNotMatch(r.out, /Conflicting secret/);
  assert.equal(f.recall('7').status, 2);
  write(f.phase, '- Good note\n```\n- Hidden sample\n```\n- run=do something\n');
  const safe = f.recall('7').stdout;
  assert.match(safe, /Good note/);
  assert.doesNotMatch(safe, /Hidden sample|^run=do something/m);
  assert.equal(existsSync(f.file('.git/gsdt-memory/last-handoff')), false);
});

test('recall refuses symlink traversal and leaves workflow usable', {skip: WIN}, () => {
  const f = fixture();
  const outside = tmp('outside');
  write(path.join(outside, 'secrets.md'), '- Private data\n');
  symlinkSync(path.join(outside, 'secrets.md'), f.file('.planning/memory/leak.md'));
  const r = f.recall('leak');
  assert.equal(r.status, 2);
  assert.match(r.out, /symlink/i);
  assert.doesNotMatch(r.out, /Private data/);
  write(f.file('MEMORY.md'), '- [execute](.planning/memory/leak.md)\n- [payments](../outside/secrets.md)\n');
  const step = f.step('execute', {GSD_MEMORY_MODE:'selective'});
  assert.doesNotMatch(step.out, /Private data/);
});

test('record and promotion work across agents through the CLI without staging or automatic publication', () => {
  const f = fixture();
  const run = (...args: string[]) => gsdt('memory', [...args, '--repo', f.repo, '--json'], {cwd: tmp('elsewhere')});
  const record = run('record','7','project: Keep API retries bounded.');
  assert.equal(record.status, 0, record.out);
  assert.equal(JSON.parse(record.stdout).applied, true);
  assert.doesNotMatch(record.out, /API retries/);
  assert.match(f.recall('7').stdout, /Keep API retries bounded/);
  assert.doesNotMatch(f.step('plan', {GSD_MEMORY_MODE:'selective'}).stdout, /Keep API retries bounded/);
  const preview = run('promote', '7', 'testing');
  assert.equal(preview.status, 0, preview.out);
  assert.equal(JSON.parse(preview.stdout).applied, false);
  assert.equal(existsSync(f.file('.planning/memory/testing.md')), false);
  const publish = run('promote', '7', 'testing', '--apply');
  assert.equal(publish.status, 0, publish.out);
  assert.match(f.recall('testing').stdout, /Keep API retries bounded/);
  const reviewed = write(path.join(tmp('external'), 'selected.md'), '- Reviewed project note.\n');
  assert.equal(run('import', reviewed, 'build').status, 0);
  assert.equal(existsSync(f.file('.planning/memory/build.md')), false);
  assert.equal(run('import', reviewed, 'build', '--apply').status, 0);
  assert.match(f.recall('build').stdout, /Reviewed project note/);
  assert.equal(f.ok('diff', '--cached', '--name-only'), '');
  for (const args of [['record', '7', 'Bad'], ['init'], ['snapshot'], ['recall', '7'], ['promote','7','x','--apply']]) {
    assert.equal(run(...args, '--apply').status, 2);
  }
});

test('comparison CLI reads an explicit manifest without requiring a repository', () => {
  const cwd = tmp('benchmark');
  const file = write(path.join(cwd, 'runs.json'), '{"version":1,"currency":"USD","scenarios":[]}');
  const result = gsdt('memory', ['compare', file, '--json'], {cwd});
  assert.equal(result.status, 2);
  assert.match(JSON.parse(result.stdout).error, /scenario/i);
  assert.doesNotMatch(result.out, /git|unknown command/i);
});

test('explicit recall ignores hidden content and rejects ambiguous phases and malformed topics', () => {
  const f = fixture();
  write(f.phase, '---\nprivate: frontmatter\n---\n<!--\n- hidden block\n-->\n- Available fact\n');
  const r = f.recall('7');
  assert.doesNotMatch(r.out, /private: frontmatter|hidden block/);
  assert.match(r.stdout, /Available fact/);
  write(f.topic, 'Bad data\x1b[2J\n');
  for (const target of ['payments', '7']) {
    const explicit = f.recall(target);
    assert.equal(explicit.status, 2);
    assert.doesNotMatch(explicit.out, /Bad data/);
  }
  write(f.file('.planning/phases/7-other/7-MEMORY.md'), '- Different phase.\n');
  const bad = f.recall('7');
  assert.equal(bad.status, 2);
  assert.match(bad.out, /ambiguous/i);
  assert.doesNotMatch(bad.out, /Different phase|Available fact/);
});

test('phase recall includes the all topic, excludes unrelated topics and preserves exact decisions', () => {
  const f = fixture();
  write(f.file('MEMORY.md'), '- [Execution](.planning/memory/execute.md)\n- [Reused](.planning/memory/all.md)\n');
  write(f.file('.planning/memory/all.md'), '- Important universal fact.\n');
  write(f.phase, '- Keep key Token\n- Keep key token\n- Keep literal "A  B"\n- Keep literal "A B"\n');
  const report = f.recall('7');
  assert.match(report.out, /Important universal fact/);
  assert.doesNotMatch(report.out, /Unlinked internal note/);
  for (const entry of ['Keep key Token', 'Keep key token', 'Keep literal "A  B"', 'Keep literal "A B"']) {
    assert.ok(report.stdout.includes(entry), report.out);
  }
  write(f.file('MEMORY.md'), 'x'.repeat(1025));
  assert.equal(f.recall('7').status, 2);
});
