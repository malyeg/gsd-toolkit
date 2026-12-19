import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, rmSync } from 'node:fs';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { envFor } from './p6-helpers.ts';
import { E, RACE_CONF, commitAll, fin, git, makeSide, phase, racer, runStep, tools, write } from './p7-helpers.ts';

const pd = '.planning/phases/01-catalog';
const css = 'src/style.css';
const verifiedCss = 'body { color: black; }\n';
const changedCss = 'body { color: navy; }\n';
const hash = (s: string): string => createHash('sha256').update(s).digest('hex');
const stale = /01-VERIFICATION\.md is stale[^\n]*\n[^\n]*src\/style\.css/;

function verificationFixture(t: TestContext, {
  legacy = false,
  conf,
  reportName = '01-VERIFICATION.md',
}: { legacy?: boolean; conf?: string; reportName?: string } = {}) {
  const s = makeSide('new', { conf, files: { [css]: verifiedCss } });
  t.after(() => rmSync(s.root, { recursive: true, force: true }));
  tools(s);
  const w = phase(s, '1', 'catalog', {
    'feature.txt': 'feature\n',
    [`${pd}/${reportName}`]: `---\nstatus: passed\n${legacy ? '' : `covered_files:\n  - ${css}\ncovered_digest: "v4:sha256:${hash(`v4\n${css}\n${hash(verifiedCss)}\n`)}"\n`}---\n`,
  });
  // Exercise the canonical gsd-core command boundary without requiring a local install.
  write(path.join(s.stub, 'gsd_run'), `#!/usr/bin/env node
const { readFileSync } = require('node:fs');
const { createHash } = require('node:crypto');
const path = require('node:path');
const [verb, query, dir] = process.argv.slice(2);
const reportPath = dir ? path.resolve(dir, ${JSON.stringify(reportName)}) : '';
if (verb === 'runtime-identity' && query === '--raw') {
  console.log(JSON.stringify({ packageName: '@opengsd/gsd-core' }));
} else if (verb === 'query' && query === 'verification.resolve-file') {
  console.log(reportPath);
} else if (verb === 'query' && query === 'verification.status') {
  if (process.env.VERIFICATION_STATUS_OUTPUT) {
    console.log(process.env.VERIFICATION_STATUS_OUTPUT);
    process.exit(0);
  }
  const report = readFileSync(reportPath, 'utf8');
  const digest = report.match(/covered_digest: "v4:sha256:([a-f0-9]+)"/)?.[1];
  const hash = (value) => createHash('sha256').update(value).digest('hex');
  const css = 'src/style.css';
  const changed = digest && digest !== hash('v4\\n' + css + '\\n' + hash(readFileSync(css)) + '\\n');
  console.log(JSON.stringify(changed
    ? { status: 'stale', next_action: 'Verification is stale: src/style.css changed.' }
    : { status: 'passed' }));
} else if (verb === 'phase' && query === 'uat-passed' && dir === '1' && process.argv[5] === '--require-verification') {
  const result = process.env.UAT_OUTPUT || '{"passed":true,"blockers":[]}';
  console.log(result);
  process.exitCode = Number(process.env.UAT_EXIT || 0);
} else {
  process.exitCode = 1;
}
`, 0o755);
  return { s, w };
}

test('finish blocks a stylesheet edit after verification', (t) => {
  const { s, w } = verificationFixture(t);
  write(path.join(w, css), changedCss);
  commitAll(w, 'adjust stylesheet after verification');
  const r = runStep(s, fin(['1']));
  assert.equal(r.rc, 1, r.err);
  assert.match(r.err, stale);
  assert.match(r.err, /gsd-execute-phase 1/);
  assert.equal(git(w, 'branch', '--show-current').trim(), 'phase-1-catalog');
  assert.equal(git(s.origin, 'rev-parse', 'main'), git(s.R, 'rev-parse', 'main'));
});

for (const reportName of ['VERIFICATION.md', '1-VERIFICATION.md', '01-CORRECTION-VERIFICATION.md']) {
  test(`finish checks a stale digest in ${reportName}`, (t) => {
    const { s, w } = verificationFixture(t, { reportName });
    write(path.join(w, css), changedCss);
    commitAll(w, 'adjust stylesheet after verification');
    const r = runStep(s, fin(['1']));
    assert.equal(r.rc, 1, r.err);
    assert.ok(r.err.includes(`${reportName} is stale`), r.err);
    assert.match(r.err, /src\/style\.css/);
  });
}

test('finish uses the report selected by GSD Core when another report has a digest', (t) => {
  const { s, w } = verificationFixture(t, { legacy: true });
  write(path.join(w, pd, 'VERIFICATION.md'), '---\nstatus: passed\ncovered_digest: "v4:sha256:unused"\n---\n');
  commitAll(w, 'add an older verification report');
  const r = runStep(s, fin(['1'], { env: E({ VERIFICATION_STATUS_OUTPUT: '{"status":"stale"}' }) }));
  assert.equal(r.rc, 0, r.err);
  assert.doesNotMatch(r.err, /VERIFICATION\.md is stale/);
});

for (const [label, fields] of [
  ['only covered files', `covered_files:\n  - ${css}\n`],
  ['only a blank digest', 'covered_digest:\n'],
]) {
  test(`finish asks GSD Core to check a report with ${label}`, (t) => {
    const { s, w } = verificationFixture(t, { legacy: true });
    write(path.join(w, pd, '01-VERIFICATION.md'), `---\nstatus: passed\n${fields}---\n`);
    commitAll(w, 'record an incomplete verification fingerprint');
    const r = runStep(s, fin(['1'], { env: E({ VERIFICATION_STATUS_OUTPUT: '{"status":"stale"}' }) }));
    assert.equal(r.rc, 1, r.err);
    assert.match(r.err, /01-VERIFICATION\.md is stale/);
  });
}

test('finish reports verification made stale by the combined tree', (t) => {
  const { s, w } = verificationFixture(t);
  write(path.join(s.R, css), changedCss);
  commitAll(s.R, 'adjust stylesheet on base');
  const remote = git(s.origin, 'rev-parse', 'main');
  const r = runStep(s, fin(['1']));
  assert.equal(r.rc, 1, r.err);
  assert.match(r.err, stale);
  assert.match(r.err, /combined tree after phase merge/);
  assert.equal(git(w, 'branch', '--show-current').trim(), 'phase-1-catalog');
  assert.equal(existsSync(path.join(s.R, 'feature.txt')), false);
  assert.equal(git(s.origin, 'rev-parse', 'main'), remote);
});

test('finish checks the combined tree again after a push retry', (t) => {
  const { s } = verificationFixture(t, { conf: RACE_CONF });
  racer(s);
  write(path.join(s.stub, 'race.sh'), `#!/bin/sh
set -e
[ -e "$RACE_CLONE.done" ] && exit 0
: > "$RACE_CLONE.done"
printf '%s\\n' 'body { color: navy; }' > "$RACE_CLONE/${css}"
git -C "$RACE_CLONE" commit -qam 'adjust stylesheet in parallel'
git -C "$RACE_CLONE" push -q origin main
`, 0o755);
  const r = runStep(s, fin(['1'], { env: E() }));
  assert.equal(r.rc, 1, r.err);
  assert.match(r.out, /push rejected/);
  assert.equal(git(s.origin, 'log', '-1', '--format=%s', 'main').trim(), 'adjust stylesheet in parallel');
  assert.match(r.err, stale);
  assert.match(r.err, /combined tree after remote retry/);
  assert.doesNotMatch(r.err, /combined tree after phase merge/);
});

for (const legacy of [false, true]) {
  test(`finish accepts ${legacy ? 'a legacy report' : 'an unchanged verification digest'}`, (t) => {
    const { s } = verificationFixture(t, { legacy });
    const r = runStep(s, fin(['1']));
    assert.equal(r.rc, 0, r.err);
    assert.doesNotMatch(r.err, /verification is stale|VERIFICATION\.md is stale/i);
  });
}

for (const [label, statusOutput] of [
  ['indeterminate status', '{"status":"passed","staleCheckIndeterminate":true}'],
  ['unrecognized status', '{"status":"future-status"}'],
  ['truncated output', '{"status":'],
]) {
  test(`finish reports when verification freshness is unavailable due to ${label}`, (t) => {
    const { s } = verificationFixture(t);
    const r = runStep(s, fin(['1'], { env: E({ VERIFICATION_STATUS_OUTPUT: statusOutput }) }));
    assert.equal(r.rc, 1, r.err);
    assert.match(r.err, /could not check 01-VERIFICATION\.md freshness/);
  });
}

test('finish reads a large verification status from the GSD Core output file', (t) => {
  const { s } = verificationFixture(t);
  const statusFile = path.join(s.root, 'verification-status.json');
  write(statusFile, JSON.stringify({ status: 'stale', next_action: 'Verification is stale: src/style.css changed.' }));
  const r = runStep(s, fin(['1'], { env: E({ VERIFICATION_STATUS_OUTPUT: `@file:${statusFile}` }) }));
  assert.equal(r.rc, 1, r.err);
  assert.match(r.err, stale);
});

function finishedPhase(t: TestContext, human = false) {
  const { s, w } = verificationFixture(t);
  const file = (name: string, text: string) => write(path.join(w, pd, '01-' + name + '.md'), text);
  write(path.join(w, '.planning/config.json'), '{"workflow":{"tdd_mode":true}}');
  file('CONTEXT', '');
  file('01-PLAN', 'plan');
  file('01-SUMMARY', 'done');
  file('REVIEWS', '## Codex Review\n\nok\n');
  file('REVIEW', '---\nstatus: clean\n---\n');
  file('VALIDATION', '---\nnyquist_compliant: true\n---\n');
  file('SECURITY', '---\nthreats_open: 0\n---\n');
  file('UAT', '---\nstatus: complete\n---\n## Tests\n### 1. Display\nresult: pass\n### 2. Language review\nresult: skipped\nreason: Check by hand\n');
  if (human) file('VERIFICATION', '---\nstatus: human_needed\ncovered_digest: "v4:sha256:abc"\n---\n');
  commitAll(w, 'finish phase evidence');
  const flow = (extra: Record<string, string>) => {
    const r = spawnSync(path.join(s.pkg, 'bin/gsdt-flow-next'), ['1', '--no-ui', '--checkpoint', '--json'],
      { cwd: w, encoding: 'utf8', env: envFor(s, extra) });
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
  };
  return { s, w, flow };
}

const skipped = { UAT_EXIT: '1', UAT_OUTPUT: JSON.stringify({ passed: false, blockers: ['01-UAT.md: test 2 (skipped)'] }) };

test('stale verification takes priority over a skipped test and human_needed', (t) => {
  const { flow } = finishedPhase(t, true);
  const next = flow({ ...skipped, VERIFICATION_STATUS_OUTPUT: '{"status":"stale"}' });
  assert.equal(next.step, 'verifier');
  assert.equal(next.run, '/gsd-execute-phase 1');
  assert.match(next.note, /stale/);
});

test('complete UAT with a blocking skip reopens verify-work and prevents merge or PR', (t) => {
  const { s, w, flow } = finishedPhase(t);
  const next = flow(skipped);
  assert.equal(next.step, 'verify-work');
  assert.equal(next.run, '/gsd-verify-work 1');
  assert.match(next.note, /test 2 \(skipped\)/);
  for (const args of [['1', '--pr'], ['1']]) {
    const r = runStep(s, fin(args, { env: E(skipped) }));
    assert.notEqual(r.rc, 0, r.out);
    assert.match(r.err, /test 2 \(skipped\)/);
    assert.match(r.err, /gsd-verify-work 1/);
    assert.equal(git(w, 'branch', '--show-current').trim(), 'phase-1-catalog');
    assert.equal(git(s.origin, 'branch', '--list', 'phase-*'), '');
    assert.equal(git(s.origin, 'rev-parse', 'main'), git(s.R, 'rev-parse', 'main'));
  }
});

test('GSD Core decides which deferrals are accepted', (t) => {
  const { flow } = finishedPhase(t);
  assert.equal(flow({ UAT_OUTPUT: '{"passed":true,"blockers":[]}' }).step, 'done');
});

test('finish refuses an inconclusive completion check', (t) => {
  const { s } = finishedPhase(t);
  for (const UAT_OUTPUT of ['bad json', '{"passed":true,"verification_stale_check_indeterminate":true}']) {
    const r = runStep(s, fin(['1'], { env: E({ UAT_OUTPUT }) }));
    assert.equal(r.rc, 1, r.out);
    assert.match(r.err, /uat-passed 1 --require-verification/);
  }
});

test('doctor directs an already merged stale phase back to a phase worktree', (t) => {
  const { s, w } = finishedPhase(t);
  write(path.join(w, '.planning/ROADMAP.md'), '# Roadmap\n- [ ] **Phase 1: Catalog**\n### Phase 1: Catalog\n');
  commitAll(w, 'leave verification open');
  git(s.R, 'merge', '--ff-only', 'phase-1-catalog');
  git(s.R, 'worktree', 'remove', w);
  git(s.R, 'branch', '-d', 'phase-1-catalog');
  const result = spawnSync(path.join(s.pkg, 'bin/gsdt-doctor'), ['--json'], {
    cwd: s.R, encoding: 'utf8', env: envFor(s, { VERIFICATION_STATUS_OUTPUT: '{"status":"stale"}' }),
  });
  const issue = JSON.parse(result.stdout).warnings.find((f: { code: string }) => f.code === 'T027');
  assert.match(issue.fix, /gsdt-start -p 1.*gsd-execute-phase 1/);
  assert.doesNotMatch(issue.fix, /tick it by hand/);
});

test('a legacy report with UAT results still requires a passing verdict', (t) => {
  const { s, w } = verificationFixture(t, { legacy: true });
  write(path.join(w, pd, '01-UAT.md'), '---\nstatus: complete\n---\n## Tests\n### 2. Review\nresult: skipped\n');
  commitAll(w, 'record skipped check');
  const r = runStep(s, fin(['1'], { env: E(skipped) }));
  assert.equal(r.rc, 1, r.out);
  assert.match(r.err, /test 2 \(skipped\)/);
});

test('a partial or contradictory success response cannot authorize a push', (t) => {
  const { s } = finishedPhase(t);
  for (const UAT_OUTPUT of ['{"passed":true}', '{"passed":true,"blockers":{},"policy":{"require_verification":false}}']) {
    const r = runStep(s, fin(['1'], { env: E({ UAT_OUTPUT }) }));
    assert.equal(r.rc, 1, r.out);
    assert.match(r.err, /uat-passed 1 --require-verification/);
  }
});

test('a verified phase with an open roadmap row resumes completion before finish', (t) => {
  const { s, w, flow } = finishedPhase(t);
  write(path.join(w, '.planning/ROADMAP.md'), '# Roadmap\n- [ ] **Phase 1: Catalog**\n### Phase 1: Catalog\n');
  commitAll(w, 'interrupted before phase completion');
  const next = flow({});
  assert.equal(next.run, '/gsd-execute-phase 1');
  assert.match(next.note, /ROADMAP/);
  const result = runStep(s, fin(['1']));
  assert.equal(result.rc, 1, result.out);
  assert.match(result.err, /ROADMAP/);
  assert.equal(git(w, 'branch', '--show-current').trim(), 'phase-1-catalog');
  write(path.join(w, '.planning/ROADMAP.md'), '# Roadmap\n- [x] **Phase 1: Catalog**\n### Phase 1: Catalog\n');
  commitAll(w, 'mark verified phase complete');
  assert.equal(flow({}).step, 'done');
});

test('completed plans and UAT cannot substitute for a missing verification report', (t) => {
  const { s, w } = finishedPhase(t);
  rmSync(path.join(w, pd, '01-VERIFICATION.md'));
  commitAll(w, 'verification report lost');
  const result = runStep(s, fin(['1']));
  assert.equal(result.rc, 1, result.out);
  assert.match(result.err, /gsd-execute-phase 1/);
  assert.equal(git(w, 'branch', '--show-current').trim(), 'phase-1-catalog');
});
