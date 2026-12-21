// Offline replay of skill reads and gate changes in fake-ab's Codex p2.0 and p2.3.
// Run: node --test tests/node/fake-ab-context-replay.test.ts
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { skillVersion } from '../../src/commands/rules.ts';
import { env, git, gsdt, read, tmp, vals, write } from './g1-helpers.ts';
import { stubNode } from './g3-helpers.ts';
import type { Run } from './g1-helpers.ts';

type LoadSkill = (file: string, version: string) => Buffer;
type Scope = { session: object; context: object };

function reuseReference(name: string): Buffer {
  return Buffer.from(`Skill already loaded: ${name}.`);
}

/** Fixture model for the treatment. A reference is valid only while its body remains in context. */
function scopedLoader(scope: Scope): LoadSkill {
  let session = scope.session;
  let context = scope.context;
  const visible = new Map<string, string>();
  return (file, version) => {
    if (scope.session !== session || scope.context !== context) {
      visible.clear();
      session = scope.session;
      context = scope.context;
    }
    if (visible.get(file) === version) return reuseReference(path.basename(path.dirname(file)));
    const body = readFileSync(file);
    visible.set(file, version);
    return body;
  };
}

const skillPath = (name: string): string => stdout(gsdt('rules', ['skill', name])).trim();
const newScope = (): Scope => ({ session: {}, context: {} });

function stdout(result: Run): string {
  assert.equal(result.status, 0, result.out);
  return result.stdout;
}

/** Walk the gates; each one names the skill part to print, and only that part is read. */
function replay(name: string, walk: (gate: () => string, repo: string) => void) {
  const repo = tmp('tip-split');
  const phaseDir = path.join(repo, '.planning', 'phases', '02-design-system');
  write(path.join(phaseDir, '.gitkeep'), '');
  stdout(git(repo, 'init', '-q', '-b', 'main'));
  stdout(git(repo, 'add', '-A'));
  stdout(git(repo, 'commit', '-qm', 'seed'));
  stdout(git(repo, 'checkout', '-qb', 'phase-2-design-system'));

  const gates: string[] = [];
  const parts: string[] = [];
  let bytes = 0;
  walk(() => {
    const result = stdout(gsdt('flow-next', ['2', '--repo', repo]));
    const m = result.match(new RegExp(`gsdt-rules skill ${name} --part ([a-z-]+)`));
    assert.ok(m, result);
    assert.doesNotMatch(result, /read the whole file/);
    const part = m[1] as string;
    parts.push(part);
    gates.push(result);
    bytes += Buffer.byteLength(stdout(gsdt('rules', ['skill', name, '--part', part])));
    return result;
  }, repo);
  return { gates, parts, bytes };
}

function checkGate(output: string, step: string, run: string[] = []): void {
  assert.deepEqual(vals(output, 'step'), [step]);
  assert.deepEqual(vals(output, 'run'), run);
}

test('p2.0 reads only the domain skill part of each step across study, draft, gap review and approval', (t) => {
  function walk(gate: () => string, repo: string): void {
    const artifact = (suffix: string) => path.join(repo, '.planning', 'phases', '02-design-system', `02-${suffix}.md`);
    const commit = (message: string): void => {
      stdout(git(repo, 'add', '-A'));
      stdout(git(repo, 'commit', '-qm', message));
    };
    write(path.join(repo, '.planning', 'domain', 'INDEX.md'), '# Tip Split domain\n');
    write(path.join(repo, '.gsd.conf'), 'review_provider = claude\n');
    const stubs = tmp('provider');
    const providerOutput = 'Could not read the requested requirements draft: access denied.\n';
    const providerDetails = 'The isolated process did not have access to the worktree.\n'.repeat(20);
    const logs = tmp('provider-logs');
    const providerEnv = {
      PATH: [stubs, env().PATH].join(path.delimiter),
      GSD_SESSION_PROVIDER: 'codex',
      TMPDIR: logs,
      TEMP: logs,
      TMP: logs,
    };
    commit('Enable the domain workflow');
    checkGate(gate(), 'study');
    write(artifact('BRIEFING'), 'level: light\n\n## The ask\n\nChoose a legible phone design.\n');
    commit('Study');
    checkGate(gate(), 'draft');
    write(artifact('REQS-DRAFT'), '# Tip Split requirements\n\n1. Show the share on a phone.\n');
    commit('Draft');
    checkGate(gate(), 'gap-review', ['gsdt-reqs review 2']);

    const checklist = Array.from({ length: 10 }, (_, i) => `${i + 1}. checked — nothing missing`).join('\n');
    const answer = `## A. Checklist\n\n${checklist}\n\n## B. Findings\n\n### G1 — high — share labels\n\nName the share separately from the tip.\n`;
    const failures = [
      { output: '', exit: 9, reason: /reason=empty: claude: .*\(exit 9\)/ },
      // The answer-level checklist is complete, but the assembled review parses it outside the first review.
      { output: `## Answers\n\n${answer}`, exit: 0, reason: /reason=incomplete: .*no "## A\. Checklist" section/ },
      { output: answer, exit: 9, reason: /reason=reviewer-failed: claude: .*\(exit 9\)/ },
    ];
    for (const { output, exit, reason } of failures) {
      stubNode(stubs, 'claude', [
        `process.stdout.write(${JSON.stringify(output)});`,
        `process.stderr.write(${JSON.stringify(providerOutput + providerDetails)});`,
        `process.exitCode = ${exit};`,
      ].join('\n'));
      const failed = gsdt('reqs', ['review', '2'], { cwd: repo, env: providerEnv });
      assert.equal(failed.status, 3, failed.out);
      assert.equal(existsSync(artifact('GAP-REVIEW')), false);
      assert.match(failed.stderr, reason);
      assert.match(failed.stderr, /next: .*gsdt-reqs review 2 --print-brief/);
      const logLine = failed.stderr.match(/^  diagnostics: (.+)$/m);
      assert.ok(logLine?.[1], failed.stderr);
      const diagnostic = read(logLine[1]);
      assert.ok(diagnostic.includes(`stdout:\n${output}\nstderr:\n${providerOutput + providerDetails}`));
      assert.ok(Buffer.byteLength(failed.out) < Buffer.byteLength(diagnostic));
      // Refresh the gate after a failed review, without requesting another skill read.
      checkGate(stdout(gsdt('flow-next', ['2', '--repo', repo])), 'gap-review', ['gsdt-reqs review 2']);
    }

    const review = write(path.join(tmp('review'), 'review.md'), answer);
    stdout(gsdt('reqs', ['review', '2', '--from', review, '--reviewer', 'fixture (fallback: reviewer output rejected)'], { cwd: repo }));
    write(artifact('GAP-REVIEW'), `${read(artifact('GAP-REVIEW'))}\n## Answers\n\n- G1: real — added separate labels\n`);
    write(artifact('REQS-DRAFT'), '# Tip Split requirements\n\n1. Label the share separately from the tip.\n');
    commit('Answer gap review');
    const approval = gate();
    checkGate(approval, 'approve');
    assert.match(approval, /^stop=write .*02-REQS-SHEET\.md first.*wait for the yes/m);
  }
  compare(t, 'gsdt-domain', walk, 4, ['study', 'draft', 'review', 'sheet']);
});

test('p2.3 reads only the UX skill part of each design gate', (t) => {
  function walk(gate: () => string, repo: string): void {
    write(path.join(repo, '.planning', 'phases', '02-design-system', '02-CONTEXT.md'), '# Use a phone.\n');
    write(path.join(repo, '.planning', 'phases', '02-design-system', '02-SCREENS.md'), 'screens: yes\n');
    stdout(gsdt('ui', ['design', '--repo', repo]));
    const sketch = gate();
    checkGate(sketch, 'design-system', ['/gsd-sketch <one sample screen of this product, in three clearly different styles>']);
    assert.match(sketch, /^stop=the user picks the look by eye/m);

    const design = path.join(repo, '.planning', 'design', 'DESIGN.md');
    write(design, read(design).replace(/^style:.*$/m, 'style: .planning/sketches/001-phone-styles'));
    write(path.join(repo, '.planning', 'sketches', '001-phone-styles', 'README.md'),
      '---\nwinner: A\n---\n\n## Variants\n\n- **A: Daylight** — picked\n- **B: Quiet** — spare\n- **C: Night** — dark\n');
    const selected = gate();
    checkGate(selected, 'design-system', ['gsdt-ui design']);
    assert.match(selected, /^stop=fill .* from the chosen style .*style_page:/m);

    write(design, '# Tip Split design\n\nstyle: .planning/sketches/001-phone-styles\nstyle_page: /style/\n\nDaylight uses large type for the share.\n');
    const layout = gate();
    checkGate(layout, 'layout', ['gsdt-ui layout 2']);
    assert.match(layout, /^stop=take who uses these screens from \.planning\/PERSONAS\.md/m);
  }
  compare(t, 'gsdt-ux', walk, 3, ['style', 'design']);
});

function compare(t: TestContext, skill: string, walk: Parameters<typeof replay>[1], reads: number, parts: string[]): void {
  const run = replay(skill, walk);
  assert.equal(run.gates.length, reads);
  assert.deepEqual([...new Set(run.parts)], parts);
  const dir = path.dirname(skillPath(skill));
  const whole = readFileSync(path.join(dir, 'SKILL.md')).byteLength + readFileSync(path.join(dir, 'parts.md')).byteLength;
  // every gate reads its part again (after a compact it must), and that is still far less than the whole skill once per gate
  assert.ok(run.bytes < reads * whole * 0.5, `${run.bytes} vs ${reads * whole}`);
  t.diagnostic(`${skill}: ${run.bytes} bytes of parts over ${reads} gates, against ${reads * whole} for the whole skill each time`);
}

test('skill reuse reloads whole content for a changed version, fresh session or lost context', () => {
  const scope = newScope();
  const load = scopedLoader(scope);
  const copy = write(path.join(tmp('installed'), 'gsdt-domain', 'SKILL.md'), read(skillPath('gsdt-domain')));
  const installed = () => readFileSync(copy);
  const loaded = () => load(copy, skillVersion(copy));
  assert.deepEqual(loaded(), installed());
  assert.deepEqual(loaded(), reuseReference('gsdt-domain'));

  write(copy, `${read(copy)}\nNew installed version.\n`);
  assert.deepEqual(loaded(), installed());
  assert.deepEqual(loaded(), reuseReference('gsdt-domain'));

  scope.session = {};
  assert.deepEqual(loaded(), installed());
  assert.deepEqual(loaded(), reuseReference('gsdt-domain'));

  scope.context = {};
  assert.deepEqual(loaded(), installed());
  assert.deepEqual(loaded(), reuseReference('gsdt-domain'));
});

test('checkpoint counts phase-local plan summaries even when STATE.md describes another phase', () => {
  const repo = tmp('checkpoint');
  const pd = path.join(repo, '.planning/phases/02-design-system');
  write(path.join(pd, '02-01-PLAN.md'), '# First plan');
  write(path.join(pd, '02-02-PLAN.md'), '# Second plan');
  write(path.join(pd, '02-02-SUMMARY.md'), '# Second plan execution');
  write(path.join(pd, '02-99-SUMMARY.md'), '# Orphan summary');
  write(path.join(repo, '.planning/STATE.md'), 'Plan: 7 of 7\n');
  stdout(git(repo, 'init', '-qb', 'main'));
  stdout(git(repo, 'add', '.'));
  stdout(git(repo, 'commit', '-qm', 'records'));
  stdout(git(repo, 'checkout', '-qb', 'phase-2-design-system'));
  const args = ['2', '--repo', repo, '--no-ui'];
  const current = JSON.parse(stdout(gsdt('flow-next', [...args, '--json'])));
  const result = JSON.parse(stdout(gsdt('flow-next', [...args, '--checkpoint', '--json'])));
  assert.equal(result.step, current.step);
  assert.equal(result.checkpoint.plans, 2);
  assert.equal(result.checkpoint.summaries, 1);
  assert.match(result.checkpoint.lastPhaseCommit, /^[0-9a-f]+ records$/);
});
