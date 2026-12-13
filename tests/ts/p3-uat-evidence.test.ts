import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { envFor } from './p6-helpers.ts';
import { makeSide, phase, git, tools, write } from './p7-helpers.ts';

const phaseDir = '.planning/phases/01-catalog';
const summary = '01-01-SUMMARY.md';
const uat = '01-UAT.md';

function fixture(t: TestContext) {
  const side = makeSide('new');
  t.after(() => rmSync(side.root, { recursive: true, force: true }));
  tools(side);
  const checkout = phase(side, '1', 'catalog', {
    [phaseDir + '/01-CONTEXT.md']: '# Context',
    [phaseDir + '/01-01-PLAN.md']: '# Plan',
    [phaseDir + '/01-REVIEWS.md']: '## Codex Review\n\nLooks good.\n',
    [phaseDir + '/01-VERIFICATION.md']: '---\nstatus: passed\n---\n',
    [phaseDir + '/01-REVIEW.md']: '---\nstatus: issues_found\n---\n',
  });
  const put = (name: string, data: string): void => { write(path.join(checkout, phaseDir, name), data); };
  const next = () => {
    const result = spawnSync(process.execPath, [path.join(side.pkg, 'src/launch.mjs'), 'flow-next', '1', '--no-ui'], {
      cwd: checkout, env: envFor(side), encoding: 'utf8',
    });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr);
    return result.stdout;
  };
  const commit = (day: number, message: string) => {
    git(checkout, 'add', '-A');
    const date = `2026-11-${day}T10:00:00Z`;
    const result = spawnSync('git', ['commit', '-q', '-m', message], {
      cwd: checkout, env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date }, encoding: 'utf8',
    });
    assert.equal(result.status, 0, result.stderr);
  };
  return { side, put, next, commit };
}

test('malformed summary coverage routes to a repair before UAT', (t) => {
  const { side, put, next } = fixture(t);
  write(path.join(side.stub, 'gsd_run'), `#!/usr/bin/env node
const fs = require('node:fs');
const [verb, query, flag, file] = process.argv.slice(2);
if (verb === 'runtime-identity') console.log(JSON.stringify({ packageName: '@opengsd/gsd-core' }));
else if (verb === 'query' && query === 'uat.classify-coverage' && flag === '--summary') {
  const body = fs.readFileSync(file, 'utf8');
  console.log(JSON.stringify({ errors: body.includes('  - a scalar') ? [{ message: 'coverage entry must be a mapping' }] : [] }));
} else process.exitCode = 1;
`, 0o755);
  put(summary, '---\ncoverage:\n  - a scalar\n---\n');
  const result = next();
  assert.match(result, /^step=summary-coverage$/m);
  assert.match(result, /01-01-SUMMARY\.md \(coverage entry must be a mapping\)/);
  put(summary, '---\ncoverage: []\n---\n');
  assert.match(next(), /^step=verify-work$/m);
  put(summary, '---\nstatus: complete\n---\n');
  assert.match(next(), /^step=verify-work$/m);
  put(summary, '---\ncoverage:\n  - a scalar\n---\n');
  put(uat, '---\nstatus: complete\n---\n');
  assert.match(next(), /^step=code-review$/m);
});

test('only deferred local UAT checks tied to a later committed review fix reopen', (t) => {
  const { put, next, commit } = fixture(t);
  put(summary, '# Summary');
  const external = '### 3. GitHub CI\nresult: deferred\ndeferred_until: external\nreason: requires a hosted runner\n';
  put(uat, '---\nstatus: complete\n---\n## Tests\n'
    + '### 1. Keyboard ring\nresult: deferred\ndeferred_until: review-fix\n'
    + '### 2. Legacy local check\nresult: skipped\nreason: Rerun after /gsd-code-review 1 --fix\n' + external);
  commit(13, 'record initial UAT');
  assert.match(next(), /^step=code-review$/m);
  put('01-REVIEW-FIX.md', '# Fix the keyboard ring');
  assert.doesNotMatch(next(), /^step=uat-refresh$/m);
  commit(13, 'fix and record the local review issues at the same timestamp');
  const refresh = next();
  assert.match(refresh, /^step=uat-refresh$/m);
  assert.match(refresh, /Keyboard ring.*Legacy local check/);
  assert.doesNotMatch(refresh, /GitHub CI/);
  const passedKeyboard = '### 1. Keyboard ring\nresult: pass\nevidence: keyboard checked\n';
  put(uat, '---\nstatus: complete\n---\n## Tests\n' + passedKeyboard
    + '### 2. Legacy local check\nresult: skipped\nreason: Rerun after /gsd-code-review 1 --fix\n' + external);
  commit(14, 'recheck the first case only');
  const partial = next();
  assert.match(partial, /^step=uat-refresh$/m);
  assert.match(partial, /Legacy local check/);
  assert.doesNotMatch(partial, /Keyboard ring|GitHub CI/);
  put(uat, '---\nstatus: complete\n---\n## Tests\n'
    + '### 1. Keyboard ring\nresult: pass\nevidence: keyboard checked\n'
    + '### 2. Legacy local check\nresult: pass\nevidence: local test passed\n' + external);
  commit(15, 'recheck local fixes');
  assert.doesNotMatch(next(), /^step=uat-refresh$/m);
});
