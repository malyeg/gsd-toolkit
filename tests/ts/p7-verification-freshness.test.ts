import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, rmSync } from 'node:fs';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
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
} else {
  process.exitCode = 1;
}
`, 0o755);
  return { s, w };
}

test('finish reports a stylesheet edit after verification', (t) => {
  const { s, w } = verificationFixture(t);
  write(path.join(w, css), changedCss);
  commitAll(w, 'adjust stylesheet after verification');
  const r = runStep(s, fin(['1']));
  assert.equal(r.rc, 0, r.err);
  assert.match(r.err, stale);
});

for (const reportName of ['VERIFICATION.md', '1-VERIFICATION.md', '01-CORRECTION-VERIFICATION.md']) {
  test(`finish checks a stale digest in ${reportName}`, (t) => {
    const { s, w } = verificationFixture(t, { reportName });
    write(path.join(w, css), changedCss);
    commitAll(w, 'adjust stylesheet after verification');
    const r = runStep(s, fin(['1']));
    assert.equal(r.rc, 0, r.err);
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
    assert.equal(r.rc, 0, r.err);
    assert.match(r.err, /01-VERIFICATION\.md is stale/);
  });
}

test('finish reports verification made stale by the combined tree', (t) => {
  const { s, w } = verificationFixture(t);
  write(path.join(s.R, css), changedCss);
  commitAll(s.R, 'adjust stylesheet on base');
  const r = runStep(s, fin(['1']));
  assert.equal(r.rc, 0, r.err);
  assert.match(r.err, stale);
  assert.match(r.err, /combined tree after phase merge/);
  assert.equal(existsSync(w), false);
  assert.equal(git(s.R, 'rev-parse', 'HEAD'), git(s.R, 'rev-parse', 'origin/main'));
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
  assert.equal(r.rc, 0, r.err);
  assert.match(r.out, /push rejected/);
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
    assert.equal(r.rc, 0, r.err);
    assert.match(r.err, /could not check 01-VERIFICATION\.md freshness/);
  });
}

test('finish reads a large verification status from the GSD Core output file', (t) => {
  const { s } = verificationFixture(t);
  const statusFile = path.join(s.root, 'verification-status.json');
  write(statusFile, JSON.stringify({ status: 'stale', next_action: 'Verification is stale: src/style.css changed.' }));
  const r = runStep(s, fin(['1'], { env: E({ VERIFICATION_STATUS_OUTPUT: `@file:${statusFile}` }) }));
  assert.equal(r.rc, 0, r.err);
  assert.match(r.err, stale);
});
