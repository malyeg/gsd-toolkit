// The proofs of a phase (docs/plan-proof-before-merge.md, part 2): what a review found, the answers of
// <P>-FINDINGS.md, and phaseProof, the one answer behind `gsdt-list <N>`, the saved page and the finish's words.
import assert from 'node:assert/strict';
import { readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { codeReviewRead, findingsCheck, findingsWith, unanswered } from '../../src/findings.ts';
import { reviewFindings, reviewRead } from '../../src/planner.ts';
import { badRows, commitCode, type PhaseProof } from '../../src/proof.ts';
import { uiCodeState } from '../../src/ui.ts';
import { E, commitAll, fin, git, makeSide, phase, racer, runStep, tools, write, RACE_CONF } from './p7-helpers.ts';

const review = (body: string): string => `---\nphase: 1\n---\n\n# Cross-AI Plan Review\n\n## Codex Review\n\n${body}\n`;
const TWO = review('- **HIGH** — zero is not tested\n- LOW: a wrong word');
const code = (o: { status?: string; total?: number; body?: string }): string =>
  `---\nphase: 01\nfindings:\n  critical: 0\n  total: ${o.total ?? 0}\nstatus: ${o.status ?? 'clean'}\n---\n\n# Code Review\n\n${o.body ?? ''}\n`;

test('a plan review: findings, nothing found and unreadable are three answers', () => {
  assert.equal(reviewRead(TWO).state, 'findings');
  assert.deepEqual(reviewRead(TWO).findings.map((f) => f.id), ['F1', 'F2']);
  for (const none of ['No findings.', '### Concerns\n\nNone.', '- No concerns found.', '**No issues were found.**']) {
    assert.equal(reviewRead(review(`**Summary:** a good plan.\n\n${none}`)).state, 'nothing', none);
    assert.deepEqual(reviewFindings(review(none)), [], none);
  }
  for (const odd of ['The rounding is wrong for zero people.', 'No HIGH findings. The rounding is wrong, though.', '### Strengths\n\nNone.']) {
    const r = reviewRead(review(odd));
    assert.equal(r.state, 'unread', odd);
    assert.deepEqual(r.unread, ['Codex Review']);
    // the planner still gets the whole text to answer: nothing is lost
    assert.equal(reviewFindings(review(odd)).length, 1);
  }
});

test('one of two reviewers cannot be read: it is named', () => {
  const r = reviewRead(`${TWO}\n## Claude Review\n\nThe third task is out of order.\n`);
  assert.equal(r.state, 'findings');
  assert.deepEqual(r.unread, ['Claude Review']);
  assert.deepEqual(reviewRead(`${TWO}\n## Claude Review\n\nNo findings.\n`).unread, []);
});

test('a code review keeps its own ids; clean, not reviewed and unreadable differ', () => {
  const r = codeReviewRead(code({ status: 'issues_found', total: 2, body: '### WR-01: No bound\n\ntext\n\n### IN-02: A name' }));
  assert.deepEqual([r.state, r.unread, r.findings], ['findings', [], [{ id: 'WR-01', severity: 'WARNING', text: 'No bound' }, { id: 'IN-02', severity: 'INFO', text: 'A name' }]]);
  assert.equal(codeReviewRead(code({})).state, 'nothing');
  assert.equal(codeReviewRead(code({ status: 'skipped' })).state, 'skipped');
  assert.equal(codeReviewRead(code({ status: 'issues_found', total: 3, body: 'three things are wrong' })).state, 'unread');
  assert.equal(codeReviewRead('no front matter, no headings').state, 'unread');
  // it counts more than can be read
  assert.equal(codeReviewRead(code({ status: 'issues_found', total: 2, body: '### CR-01: One' })).unread.length, 1);
});

const FOUND = [{ id: 'WR-01', severity: 'WARNING', text: 'No bound' }, { id: 'IN-02', severity: 'INFO', text: 'A name' }];
const check = (lines: string, on: (c: string) => boolean = () => true, sha = 'abcdef1') => findingsCheck('code', FOUND, sha, `# Findings\n\n## Code review — abcdef1\n\n${lines}\n`, on);

test('every finding has one answer, and the answer has what it needs', () => {
  const ok = check('- code WR-01: fixed — 62cac2e, a bound of 100\n- code IN-02: declined — owner: "leave it for later"');
  assert.deepEqual(ok.problems, []);
  assert.deepEqual(ok.answers.map((a) => [a.id, a.verdict]), [['WR-01', 'fixed'], ['IN-02', 'declined']]);
  const why = (lines: string, on?: (c: string) => boolean, sha?: string): string => check(lines, on, sha).problems.join(' | ');
  const good = '- code IN-02: wrong — the server refuses this already\n';
  assert.match(why(good), /code WR-01 has no answer/);
  assert.match(why(`${good}- code WR-01: fixed — 62cac2e\n- code WR-01: wrong — it was never true here`), /code WR-01 has two answers/);
  assert.match(why(`${good}- code WR-01: fixed — 62cac2e`, () => false), /code WR-01: commit 62cac2e is not on this branch/);
  assert.match(why(`${good}- code WR-01: fixed — done`), /code WR-01: fixed names no commit/);
  assert.match(why('- code WR-01: fixed — 62cac2e\n- code IN-02: wrong — no'), /code IN-02: say why it is not real/);
  assert.match(why('- code WR-01: fixed — 62cac2e\n- code IN-02: declined — not now'), /code IN-02: declined needs the owner's words/);
  assert.match(why(`${good}- code WR-01: fixed — 62cac2e\n- code CR-09: fixed — 62cac2e`), /code CR-09 is answered, but the review has no such finding/);
  // answers to an older review do not count for a new one
  assert.match(why(`${good}- code WR-01: fixed — 62cac2e`, undefined, '1234567'), /WR-01 has no answer.*IN-02 has no answer/);
});

test('writing a block replaces the same review\'s block and keeps all others', () => {
  const one = findingsWith('', '08', 'plan', 'a986f5c', ['- plan F1: fixed — task 1.2: zero']);
  assert.match(one, /^# Phase 08 — Findings\n/);
  const two = findingsWith(`${one}\n## Code review — 818f76b\n\n- code WR-01: fixed — 62cac2e\n`, '08', 'plan', 'a986f5c', ['- plan F1: wrong — it is handled in task 2']);
  assert.equal(two.match(/^## Plan review/gm)?.length, 1);
  assert.match(two, /plan F1: wrong/);
  assert.match(two, /code WR-01: fixed/);
  const three = findingsWith(two, '08', 'plan', 'bbbbbbb', ['- plan F1: fixed — task 1.1: new']);
  assert.equal(three.match(/^## Plan review/gm)?.length, 2);
});

// ── phaseProof, on a real repo ──────────────────────────────────────────────

const pd = '.planning/phases/01-catalog';
const GSD_RUN = `#!/usr/bin/env node
const [verb, query, dir] = process.argv.slice(2);
const path = require('node:path');
if (verb === 'runtime-identity') console.log(JSON.stringify({ packageName: '@opengsd/gsd-core' }));
else if (query === 'verification.resolve-file') console.log(path.resolve(dir, '01-VERIFICATION.md'));
else if (query === 'verification.status') console.log(process.env.VERIFICATION || '{"status":"passed"}');
else if (verb === 'phase' && query === 'uat-passed') console.log('{"passed":true,"blockers":[]}');
else process.exitCode = 1;
`;
const SPEC = '# Spec\n\n## Requirements\n\n1. **Zero** (CAT-01): zero is shown.\n2. **Names** (CAT-02): names are shown.\n\n## Examples\n\n- EX-1: zero gives 0.00 — not: a blank\n';
const FULL: Record<string, string> = {
  'src/a.ts': 'export const a = 1;\n', 'tests/a.test.ts': '// EX-1\n', 'package.json': '{"scripts":{"test":"true"},"dependencies":{"left-pad":"1.0.0"}}\n', 'db/migrations/1.sql': 'select 1;\n',
  [`${pd}/01-SPEC.md`]: SPEC, [`${pd}/01-SCREENS.md`]: '---\nscreens: no\n---\n',
  [`${pd}/01-01-PLAN.md`]: '---\nplan: 1\n---\nEX-1\n', [`${pd}/01-01-SUMMARY.md`]: 'done\n',
  [`${pd}/01-VERIFICATION.md`]: '---\nstatus: passed\ncovered_files:\n  - src/a.ts\ncovered_digest: "v4:sha256:0123456789abcdef"\n---\n\n| Requirement | Status |\n|---|---|\n| CAT-01 | SATISFIED |\n| CAT-02 | SATISFIED |\n',
  [`${pd}/01-UAT.md`]: '---\nstatus: complete\n---\n\n## Tests\n\n### 1. Zero\nresult: pass\n',
  [`${pd}/01-VALIDATION.md`]: '---\nnyquist_compliant: true\n---\n', [`${pd}/01-SECURITY.md`]: '---\nthreats_open: 0\n---\n',
  [`${pd}/01-REVIEWS.md`]: TWO, [`${pd}/01-REVIEW.md`]: code({ status: 'issues_found', total: 1, body: '### WR-01: No bound' }),
};
/** a phase that did every step, up to its answers; `over` changes files (null = not there) */
function whole(t: TestContext, over: Record<string, string | null> = {}, conf = 'base = main\ntest = true\ninstall = none\n') {
  const s = makeSide('new', { conf, files: { 'package.json': '{"scripts":{"test":"true"}}\n' } });
  t.after(() => rmSync(s.root, { recursive: true, force: true }));
  tools(s);
  write(path.join(s.stub, 'gsd_run'), GSD_RUN, 0o755);
  const files = Object.fromEntries(Object.entries({ ...FULL, ...over }).filter((x): x is [string, string] => x[1] !== null));
  const w = phase(s, '1', 'catalog', files);
  const sha = git(w, 'rev-parse', '--short', 'HEAD').trim();
  const answer = (lines?: string): void => {
    write(path.join(w, 'src/a.ts'), 'export const a = 2;\n');
    commitAll(w, 'the fix');
    const fix = git(w, 'rev-parse', '--short', 'HEAD').trim();
    write(path.join(w, `${pd}/01-FINDINGS.md`), lines ?? `## Plan review — ${sha}\n\n- plan F1: fixed — task 1.1 tests zero\n- plan F2: wrong — the word is the agreed one\n\n## Code review — ${sha}\n\n- code WR-01: fixed — ${fix}\n`);
    commitAll(w, 'the answers');
  };
  const list = (args: string[] = ['1'], env: Record<string, string> = {}) => runStep(s, { cmd: 'list', args, env: E(env) });
  const json = (env: Record<string, string> = {}): PhaseProof => {
    const r = list(['1', '--json'], env);
    assert.equal(r.rc, 0, r.err);
    return JSON.parse(r.out) as PhaseProof;
  };
  const row = (name: string, env: Record<string, string> = {}) => json(env).rows.find((x) => x.name === name) ?? assert.fail(`no row ${name}`);
  return { s, w, sha, answer, list, json, row };
}

test('a phase that did every step: every proof good, nothing to warn of', (t) => {
  const f = whole(t);
  f.answer();
  const p = f.json();
  assert.deepEqual([badRows(p), p.problems, p.notTested], [[], [], []]);
  assert.deepEqual(p.asked.map((a) => [a.id, a.state]), [['R1', 'proved'], ['R2', 'proved'], ['EX-1', 'proved']]);
  assert.deepEqual([p.changed?.packages, p.changed?.database], [['left-pad'], ['db/migrations/1.sql']]);
  assert.deepEqual(p.findings.map((x) => x.verdict), ['fixed', 'wrong', 'fixed']);
  assert.equal(p.code, uiCodeState(f.w));
  const out = f.list().out;
  // what the owner should look at comes first
  assert.match(out, /^Phase 1: [^\n]*\n\n {2}Look at these\n {4}called wrong — plan F2/);
  assert.equal(git(f.w, 'status', '--porcelain'), '');
});

test('each missing or old proof is named', (t) => {
  const f = whole(t);
  f.answer();
  const drop = (file: string, name: string, state: string): void => {
    git(f.w, 'rm', '-q', `${pd}/${file}`);
    git(f.w, 'commit', '-qm', 'gone');
    assert.equal(f.row(name).state, state, name);
    git(f.w, 'reset', '-q', '--hard', 'HEAD~1');
  };
  drop('01-REVIEWS.md', 'plan review', 'missing');
  drop('01-REVIEW.md', 'code review', 'missing');
  drop('01-UAT.md', 'UAT', 'missing');
  drop('01-VERIFICATION.md', 'verification', 'missing');
  drop('01-01-SUMMARY.md', 'plans', 'missing');
  drop('01-VALIDATION.md', 'test audit', 'missing');
  drop('01-SECURITY.md', 'security', 'missing');
  assert.equal(f.row('verification', { VERIFICATION: '{"status":"stale","next_action":"src/a.ts changed"}' }).state, 'old');
  // tests after the review are the test audit's; product code is not
  write(path.join(f.w, 'tests/b.test.ts'), '1\n');
  commitAll(f.w, 'the audit adds a test');
  assert.equal(f.row('code review').state, 'good');
  write(path.join(f.w, 'src/late.ts'), '1\n');
  commitAll(f.w, 'a late change');
  assert.deepEqual([f.row('code review').state, /src\/late\.ts/.test(f.row('code review').why)], ['old', true]);
});

test('findings with no answer or two, an unreadable review and a verification with no code are shown', (t) => {
  const f = whole(t, { [`${pd}/01-VERIFICATION.md`]: '---\nstatus: passed\n---\n', [`${pd}/01-REVIEWS.md`]: review('The third task is odd.') });
  let p = f.json();
  assert.deepEqual(p.problems, ['code WR-01: no answer']);
  assert.deepEqual(p.toAnswer, [`## Code review — ${f.sha}`]);
  assert.equal(p.rows.find((x) => x.name === 'plan review')?.state, 'unknown');
  assert.match(p.rows.find((x) => x.name === 'verification')?.why ?? '', /names no code/);
  f.answer(`## Code review — ${f.sha}\n\n- code WR-01: fixed — ${f.sha}\n- code WR-01: wrong — it was never true here\n`);
  p = f.json();
  assert.deepEqual(p.problems, ['code WR-01 has two answers']);
});

test('the base\'s commits never make a review old, and another phase\'s test proves nothing here', (t) => {
  const f = whole(t, { 'tests/a.test.ts': null });
  f.answer();
  write(path.join(f.s.R, 'tests/old.test.ts'), '// EX-1\n');
  write(path.join(f.s.R, 'src/other.ts'), '1\n');
  commitAll(f.s.R, 'another phase');
  git(f.w, 'merge', '-q', '--no-edit', 'main');
  const p = f.json();
  assert.equal(p.rows.find((x) => x.name === 'code review')?.state, 'good');
  assert.equal(p.asked.find((a) => a.id === 'EX-1')?.state, 'no proof');
});

test('gsdt-list <N>: an unknown phase and a mixed flag are refused; no number is the table', (t) => {
  const f = whole(t);
  assert.match(f.list(['9']).err, /no phase 9 in/);
  assert.match(f.list(['1', '--brief']).err, /accepts only --repo and --json/);
  assert.match(f.list([]).out, /WORKTREE/);
});

// ── the finish ──────────────────────────────────────────────────────────────

const PAGE = `${pd}/01-PROOF.md`;
test('the finish prints the short form before the push and saves the page; the code it merges is the same', (t) => {
  const f = whole(t);
  f.answer();
  const mine = commitCode(f.w, 'HEAD');
  const r = runStep(f.s, fin(['1']));
  assert.equal(r.rc, 0, r.err);
  assert.ok(r.out.indexOf('proof of phase 1: ') > 0 && r.out.indexOf('proof of phase 1: ') < r.out.indexOf("pushing 'main'"), r.out);
  assert.doesNotMatch(r.err, /proof|finding/i);
  const page = git(f.s.origin, 'show', `main:${PAGE}`);
  assert.match(page, new RegExp(`tests: passed\\ncommand: "true"\\n[\\s\\S]*code: ${mine}\\n`));
  assert.equal(commitCode(f.s.origin, 'main'), mine);
  assert.deepEqual(git(f.s.origin, 'diff', '--name-only', 'main~1', 'main').trim(), PAGE);
  // the landed phase shows the page that was saved
  assert.match(f.list().out, /^# Phase 1: [\s\S]*true passed on the joined code/);
});

test('the finish only warns: a phase with nothing proved lands as before', (t) => {
  const f = whole(t, { [`${pd}/01-REVIEWS.md`]: null, [`${pd}/01-SECURITY.md`]: null });
  const r = runStep(f.s, fin(['1']));
  assert.equal(r.rc, 0, r.err);
  assert.match(r.err, /⚠ plan review: missing: no 01-REVIEWS\.md → \/gsd-review --phase 1/);
  assert.match(r.err, /⚠ finding code WR-01: no answer/);
  assert.match(git(f.s.origin, 'show', `main:${PAGE}`), /security — missing/);
});

test('the base moves during the push: the page names the code that was tested last', (t) => {
  const f = whole(t, {}, RACE_CONF);
  f.answer();
  racer(f.s, 'clean');
  const r = runStep(f.s, fin(['1'], { env: E({ RACE_MODE: 'clean' }) }));
  assert.equal(r.rc, 0, r.err);
  assert.match(r.out, /push rejected/);
  assert.match(git(f.s.origin, 'show', `main:${PAGE}`), new RegExp(`code: ${commitCode(f.s.origin, 'main')}\\n`));
  assert.match(git(f.s.origin, 'ls-tree', '--name-only', 'main'), /other\.txt/);
});

test('a page that cannot be saved never stops the finish, and nothing to push saves none', (t) => {
  const f = whole(t);
  f.answer();
  write(path.join(f.s.R, '.git/hooks/commit-msg'), '#!/bin/sh\ngrep -q "the proof of phase" "$1" && exit 1\nexit 0\n', 0o755);
  const r = runStep(f.s, fin(['1']));
  assert.equal(r.rc, 0, r.err);
  assert.match(r.err, /the proof page was not saved/);
  assert.equal(git(f.s.R, 'status', '--porcelain'), '');
  const g = whole(t);
  g.answer();
  git(g.s.R, 'merge', '-q', '--no-edit', 'phase-1-catalog'); // the pull request was merged
  git(g.s.R, 'push', '-q', 'origin', 'main');
  const at = git(g.s.origin, 'rev-parse', 'main');
  assert.equal(runStep(g.s, fin(['1'])).rc, 0);
  assert.equal(git(g.s.origin, 'rev-parse', 'main'), at);
});

test('--pr: the short form before the push, the page as a comment; none for a -pr helper', (t) => {
  const f = whole(t);
  f.answer();
  const log = (): string => readFileSync(path.join(f.s.root, 'gh.log'), 'utf8');
  const r = runStep(f.s, fin(['1', '--pr']));
  assert.equal(r.rc, 0, r.err);
  assert.ok(r.out.indexOf('proof of phase 1: ') > 0 && r.out.indexOf('proof of phase 1: ') < r.out.indexOf('pushing '), r.out);
  assert.match(log(), /gh pr comment phase-1-catalog --repo \S+ --body-file /);
  assert.equal(git(f.w, 'status', '--porcelain'), '');
  const g = whole(t);
  g.answer();
  git(g.s.R, 'branch', 'phase-1-catalog-pr', 'phase-1-catalog');
  const h = runStep(g.s, fin(['1', '--pr']));
  assert.equal(h.rc, 0, h.err);
  assert.doesNotMatch(readFileSync(path.join(g.s.root, 'gh.log'), 'utf8'), /pr comment/);
});

test('the last step of the flow names the findings without an answer, and is quiet when all have one', (t) => {
  const f = whole(t);
  write(path.join(f.w, pd, '01-CONTEXT.md'), 'agreed\n');
  write(path.join(f.w, pd, '01-REVIEW-FIX.md'), '---\nstatus: all_fixed\n---\n');
  commitAll(f.w, 'context');
  assert.equal(unanswered(f.w, path.join(f.w, pd), '01'), 'plan F1, plan F2, code WR-01');
  const next = () => runStep(f.s, { cmd: 'flow-next', args: ['1'], cwd: () => f.w, env: E() });
  assert.match(next().out, /step=done[\s\S]*note=[^\n]*without a proper answer in 01-FINDINGS\.md: plan F1, plan F2, code WR-01/);
  f.answer();
  const r = next();
  assert.match(r.out, /step=done/);
  assert.doesNotMatch(r.out, /FINDINGS/);
});
