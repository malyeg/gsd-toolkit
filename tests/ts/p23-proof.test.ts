// The proofs of a phase (docs/plan-proof-before-merge.md, part 2): what a review found, the answers of
// <P>-FINDINGS.md, and phaseProof, the one answer behind `gsdt-list <N>`, the saved page and the finish's words.
import assert from 'node:assert/strict';
import { codeLines, isFile, plansHash } from '../../src/common.ts';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { acceptSpec } from '../../src/accept.ts';
import { codeReviewRead, findingsCheck, findingsWith, planAnswerLines, unanswered } from '../../src/findings.ts';
import { reviewFindings, reviewRead } from '../../src/planner.ts';
import { badRows, commitCode, notTried, shownCommand, unpublished, type PhaseProof } from '../../src/proof.ts';
import { uiCodeState } from '../../src/ui.ts';
import { planWords } from '../../src/foreman.ts';
import { lastLookText } from '../../src/last-look.ts';
import { renderGroups } from '../../src/plan-groups.ts';
import { E, commitAll, fin, git, makeSide, phase, racer, runStep, tools, write, RACE_CONF } from './p7-helpers.ts';

const review = (body: string): string => `---\nphase: 1\n---\n\n# Cross-AI Plan Review\n\n## Codex Review\n\n${body}\n`;
const TWO = review('- **HIGH** — zero is not tested\n- LOW: a wrong word');
const code = (o: { status?: string; total?: number; body?: string }): string =>
  `---\nphase: 01\nfindings:\n  critical: 0\n  total: ${o.total ?? 0}\nstatus: ${o.status ?? 'clean'}\n---\n\n# Code Review\n\n${o.body ?? ''}\n`;

test('planAnswerLines: owner: holds only what the owner said; the text of a choice and of the question has its own label', () => {
  const f = [{ id: 'F1', severity: 'HIGH', text: 'x' }, { id: 'F2', severity: '', text: 'y' }], a = f.map((x) => ({ finding: x.id, real: true, how: 'a test', task: '1.1' }));
  const line = (words: string): string => planAnswerLines(f, a, [{ finding: 'F1', declined: false, words }])[0]!;
  assert.equal(line('All but F8 [the choice says: the other six go in]'), '- plan F1: fixed — task 1.1: a test (owner: "All but F8"; the choice says: "the other six go in")');
  assert.equal(line('[first left out] No. Also: do it after all'), '- plan F1: fixed — task 1.1: a test (owner: "No", "do it after all")');
  assert.equal(line('[asked: Which way?] Fast [the choice says: no wait]. Also: but [really] small'), '- plan F1: fixed — task 1.1: a test (owner: "Fast", "but [really] small"; the choice says: "no wait")');
  assert.equal(planAnswerLines(f, a, [])[0], '- plan F1: fixed — task 1.1: a test');
  // the owner's own brackets stay in the quote, also when they look like a label
  const q = { id: 'q1', text: 'In?', findings: ['F1'], recommended: 1, options: [{ label: 'Yes', effect: 'a test' }] };
  const [, words = ''] = planWords([{ q, a: { id: 'q1', choice: 0, words: 'keep [asked: x] and [the choice says: y]', at: '', from: 'chat' } }]);
  assert.equal(line(words.replace(/^F1: /, '')), '- plan F1: fixed — task 1.1: a test (owner: "keep [asked: x] and [the choice says: y]")');
});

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
else if (query === 'verification.status') console.log((process.env.JOINED && require('node:child_process').execFileSync('git', ['branch', '--show-current'], { encoding: 'utf8' }).trim() === '' && process.env.JOINED) || process.env.VERIFICATION || '{"status":"passed"}');
else if (verb === 'phase' && query === 'uat-passed') console.log(process.env.UAT || '{"passed":true,"blockers":[]}');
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
  // the code first, then the reports: what comes in the commit of a report was not seen by it
  const plans = (x: string): boolean => x.startsWith('.planning/');
  const w = phase(s, '1', 'catalog', Object.fromEntries(Object.entries(files).filter(([k]) => !plans(k))));
  for (const [k, v] of Object.entries(files)) if (plans(k)) write(path.join(w, k), v);
  commitAll(w, 'the reports');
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

test('with screens, code in the commit of the review was not seen by it: the row is old, and says which; a plain text is none', (t) => {
  const f = whole(t);
  f.answer();
  assert.equal(f.row('code review').state, 'good');
  write(path.join(f.w, 'src/b.ts'), 'export const b = 1;\n');
  write(path.join(f.w, 'docs/how.md'), '# How\n');
  write(path.join(f.w, `${pd}/01-REVIEW.md`), code({ status: 'clean', total: 0, body: '' }));
  commitAll(f.w, 'the review and more code');
  assert.equal(f.row('code review').state, 'good', 'a phase without screens: as before');
  write(path.join(f.w, `${pd}/01-SCREENS.md`), 'screens: yes\nby: t\n');
  const r = f.row('code review');
  assert.deepEqual([r.state, /src\/b\.ts/.test(r.why), /how\.md/.test(r.why)], ['old', true, false], r.why);
});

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
  assert.match(out, /fixed in the plan — plan F1/, 'mended in the plan says nothing about the code');
  assert.match(out, /\n\s+fixed — code WR-01/);
  // what the owner should look at comes first
  assert.match(out, /^Phase 1: [^\n]*\n\n {2}Look at these\n {4}called wrong — plan F2/);
  assert.equal(git(f.w, 'status', '--porcelain'), '');
});

test('the last look at all plans: what it found and nobody mended is never shown as proven', (t) => {
  const g = (nr: number, plan: string) => ({ nr, title: `Part ${nr}`, delivers: 'x', uses: [], creates: [], pages: [], ids: [`A${nr}`], plans: [plan] });
  const f = whole(t, { [`${pd}/01-GROUPS.md`]: renderGroups('01', 'Catalog', [g(1, '01-01-PLAN.md'), g(2, '01-02-PLAN.md')]) }), file = path.join(f.w, `${pd}/01-LAST-LOOK.md`), hash = plansHash(path.join(f.w, pd), '01');
  const row = () => f.json().rows.find((x) => x.name === 'last look');
  assert.equal(row()?.state, 'missing');
  write(file, lastLookText('01', 'part', hash, []));
  assert.deepEqual([row()?.state, /cut off/.test(row()?.why ?? '')], ['missing', true]);
  write(file, lastLookText('01', 'done', hash, []));
  assert.equal(row()?.state, 'good');
  // what nobody saw, and plans that are others now, are not proven
  write(file, lastLookText('01', 'done', hash, [], 'not looked at'));
  assert.deepEqual([row()?.state, /not looked at as a whole/.test(row()?.why ?? '')], ['missing', true]);
  write(file, lastLookText('01', 'done', hash, [], 'not known'));
  assert.deepEqual([row()?.state, /not known/.test(row()?.why ?? '')], ['unknown', true]);
  write(file, lastLookText('01', 'done', hash, []).replace(/^whole: .*\n/m, ''));
  assert.equal(row()?.state, 'unknown', 'a file that does not say it is no pass');
  write(file, lastLookText('01', 'done', 'a'.repeat(64), []));
  assert.deepEqual([row()?.state, /changed since/.test(row()?.why ?? '')], ['old', true]);
  const L = { id: 'L1', plan: '2', task: '', what: 'two plans name another status', test: 'wants 410', hand: '' };
  write(file, lastLookText('01', 'done', hash, [L, { ...L, id: 'L2', what: 'two words for one page', test: '', hand: 'read both pages' }]));
  const p = f.json(), r = p.rows.find((x) => x.name === 'last look');
  assert.equal(r?.state, 'open');
  assert.match(r?.why ?? '', /found and not mended before the build: L1 \(plan 2\) two plans name another status \[a test has to show it: wants 410\]; L2 \(plan 2\)/);
  assert.ok(badRows(p).includes(r as never), 'the finish says it');
  write(file, lastLookText('01', 'done', 'a'.repeat(64), [L], 'not looked at'));
  assert.deepEqual([row()?.state, /changed since/.test(row()?.why ?? ''), /not looked at as a whole/.test(row()?.why ?? '')], ['open', true, true], 'all of it is said');
  assert.deepEqual(p.notTested.filter((x) => x.startsWith('last look')), ['last look L2: two words for one page: a person checks it: read both pages']);
  write(file, lastLookText('01', 'done', hash, [{ ...L, test: '', what: 'a failed save closes the form', screen: { lost: 'the text', change: 'the form stays open', owner: 'as it is: "rare"' } }]));
  assert.match(row()?.why ?? '', /L1 \(plan 2\) a failed save closes the form \[a person loses: the text; the owner: as it is: "rare"\]/);
  assert.deepEqual(f.json().notTested.filter((x) => x.startsWith('last look')), ['last look L1: a failed save closes the form: a person checks it: what is lost is the text']);
  write(file, lastLookText('01', 'done', hash, [L]).replace(/^test: .*$/m, ''));
  assert.deepEqual([row()?.state, /L1 cannot be read/.test(row()?.why ?? '')], ['open', true]);
  assert.equal(whole(t).json().rows.some((x) => x.name === 'last look'), false, 'a phase that is not in groups has no such look');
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

test('--pr: a gh that ends well without reading the whole page gives no warning; one that fails does', (t) => {
  for (const [code, warned] of [[0, false], [1, true]] as const) {
    const f = whole(t), file = path.join(f.w, `${pd}/01-FINDINGS.md`);
    f.answer();
    // more than a pipe holds: the page cannot be written to a program that has ended
    write(file, readFileSync(file, 'utf8').replace('the word is the agreed one', `the word is the agreed one ${'so it stays '.repeat(20_000)}`));
    commitAll(f.w, 'a long answer');
    write(path.join(f.s.stub, 'gh'), `#!/bin/sh\necho "gh $*" >> "$GH_LOG"\n[ "$2" = comment ] && exit ${code}\nexit 0\n`, 0o755);
    const r = runStep(f.s, fin(['1', '--pr']));
    assert.equal(r.rc, 0, r.err);
    assert.match(readFileSync(path.join(f.s.root, 'gh.log'), 'utf8'), /pr comment/);
    assert.equal(r.err.includes('the proof page could not be put into the pull request'), warned, `gh ended with ${code}`);
  }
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

// ── what Codex found (2026-12-24) ───────────────────────────────────────────

const rowsOf = (p: PhaseProof): Record<string, string> => Object.fromEntries(p.rows.map((x) => [x.name, x.state]));

test('two reviewers and two forms: no finding is lost', () => {
  const high = '#### 1. HIGH — lost writes\n\nTwo savers overwrite each other.';
  const mixed = reviewRead(`${review('- LOW: a typo')}\n## Claude Review\n\n${high}\n`);
  assert.deepEqual(mixed.findings.map((f) => [f.id, f.severity]), [['F1', 'LOW'], ['F2', 'HIGH']]);
  assert.deepEqual(reviewRead(review(`- LOW: a typo\n\n${high}`)).findings.map((f) => f.severity), ['LOW', 'HIGH']);
  const table = '| Finding | Assessment |\n|---|---|\n| lost writes | real |\n';
  // a table inside one review speaks for that review only
  assert.equal(reviewRead(`${review(table)}\n## Claude Review\n\n- HIGH: no limit\n`).findings.length, 2);
  // the shared table speaks for all, but it cannot be shorter than one reviewer's list
  assert.deepEqual([reviewRead(`${TWO}\n## Checked findings\n\n${table}`).findings.length, reviewRead(`${TWO}\n## Checked findings\n\n${table}`).unread.length], [1, 1]);
  assert.deepEqual(reviewRead(`${review('- HIGH: lost writes')}\n## Checked findings\n\n${table}`).unread, []);
});

test('an empty owner quote, a made-up longer commit and an answer in the wrong block do not count', () => {
  const good = '- code IN-02: wrong — the server refuses this already\n';
  assert.match(check(`${good}- code WR-01: declined — owner: ""`).problems.join(), /WR-01: declined needs/);
  const full = `abcdef1${'0'.repeat(33)}`;
  const fake = findingsCheck('code', FOUND, full, `## Code review — abcdef1999\n\n${good}- code WR-01: fixed — 62cac2e\n`, () => true);
  assert.equal(fake.answers.length, 0);
  // a commit whose short id has letters only
  assert.deepEqual(check(`${good}- code WR-01: fixed — abcdefa`).problems, []);
  assert.match(check(`${good}- code WR-01: fixed — defaced`, () => false).problems.join(), /names no commit/);
  // a plan line in a code block with a second line: no crash, no answer
  assert.match(check('- plan F1: fixed — here\n  and here').problems.join(), /WR-01 has no answer/);
});

test('a failed verification, unfinished UAT and a bad security file are never good, also once landed', (t) => {
  for (const landed of [false, true]) {
    const f = whole(t, {
      [`${pd}/01-VERIFICATION.md`]: '---\nstatus: gaps_found\ncovered_digest: "v4:sha256:0123456789abcdef"\n---\n\n| Requirement | Status |\n|---|---|\n| CAT-01 | SATISFIED |\n',
      [`${pd}/01-UAT.md`]: '---\nstatus: partial\n---\n\n## Tests\n\n### 1. Zero\nresult: blocked\n',
      [`${pd}/01-SECURITY.md`]: '---\nstatus: draft\nthreats_open: 0\n---\n',
    });
    f.answer();
    if (landed) {
      git(f.s.R, 'merge', '-q', '--no-edit', 'phase-1-catalog');
      git(f.s.R, 'worktree', 'remove', '--force', f.w);
      git(f.s.R, 'branch', '-D', 'phase-1-catalog');
    }
    const p = f.json({ UAT: '{"passed":false,"blockers":["01-UAT.md: test 1"],"checks":[{"name":"Zero","result":"blocked","passing":false}]}' });
    assert.equal(p.landed, landed);
    const r = rowsOf(p);
    assert.deepEqual([r.verification, r.UAT, r.security], ['failed', 'open', 'missing'], String(landed));
    // a report that is not good proves no requirement
    assert.equal(p.asked.find((a) => a.id === 'R1')?.state, 'no proof');
  }
  const f = whole(t, { [`${pd}/01-SECURITY.md`]: 'nothing here\n' });
  assert.equal(f.row('security').state, 'unknown');
});

test('only the report that Core reads counts', (t) => {
  const f = whole(t, { [`${pd}/00-VERIFICATION.md`]: '---\nstatus: passed\ncovered_digest: "ffffffffffff"\n---\n\n| Requirement | Status |\n|---|---|\n| CAT-02 | SATISFIED |\n', [`${pd}/01-VERIFICATION.md`]: '---\nstatus: passed\ncovered_files:\n  - src/a.ts\ncovered_digest: "0123456789ab"\n---\n\n| Requirement | Status |\n|---|---|\n| CAT-01 | SATISFIED |\n' });
  f.answer();
  const p = f.json();
  assert.equal(p.rows.find((x) => x.name === 'verification')?.code, '0123456789');
  assert.deepEqual(p.asked.map((a) => a.state), ['proved', 'no proof', 'proved']);
});

test('a review file that is not committed as it is now proves nothing', (t) => {
  const f = whole(t);
  f.answer();
  write(path.join(f.w, `${pd}/01-REVIEW.md`), code({}));
  assert.equal(f.row('code review').state, 'unknown');
});

test('old screens make the owner test and the yes old too', (t) => {
  const f = whole(t, { [`${pd}/01-SCREENS.md`]: 'screens: yes\n' });
  f.answer();
  const at = uiCodeState(f.w), dir = path.join(f.w, pd);
  write(path.join(dir, '01-UI-CHECK.md'), `---\nstatus: passed\ncapture: c1\ncode: ${at}\nfailures: 0\n---\n`);
  write(path.join(dir, '01-ACCEPTANCE.md'), `status: passed\nreviewer: codex\ncapture: c1\ncode: ${at}\nspec: ${acceptSpec(f.w, dir, '01').hash}\n\n## Results\n\n- A1 | pass | Zero | shows 0.00 (a1.png)\n\n## Requirements\n\n- R1 | passed | A1 | zero\n`);
  commitAll(f.w, 'screens');
  assert.equal(f.row('owner test').state, 'good', JSON.stringify(f.row('owner test')));
  write(path.join(f.w, 'src/late.ts'), '1\n');
  commitAll(f.w, 'late');
  assert.equal(f.row('owner test').state, 'old');
});

test('the printed words hold no control characters', (t) => {
  const f = whole(t, { [`${pd}/01-UAT.md`]: '## Tests\n\n### 1. A \x1b[2Jtitle\nresult: issue\n' });
  assert.doesNotMatch(f.list().out, /\x1b/);
  const r = runStep(f.s, fin(['1'], { env: E({ GSD_SKIP_GUARD: '1', UAT: '{"passed":false,"blockers":["x"],"checks":[{"name":"A \\u001b[2Jtitle","result":"issue","passing":false}]}' }) }));
  assert.equal(r.rc, 0, r.err);
  const said = r.err.split('\n').filter((l) => l.startsWith('⚠ UAT'));
  assert.match(said.join(), /title/);
  assert.doesNotMatch(said.join(), /\x1b/);
});

test('a page that is a link is not written through', (t) => {
  const f = whole(t);
  f.answer();
  const other = path.join(f.s.root, 'other.txt');
  write(other, 'mine\n');
  symlinkSync(other, path.join(f.w, PAGE));
  commitAll(f.w, 'a link');
  const r = runStep(f.s, fin(['1']));
  assert.equal(r.rc, 0, r.err);
  assert.match(r.out + r.err, /the page is not saved: a file of the phase folder is a symbolic link/);
  assert.equal(readFileSync(other, 'utf8'), 'mine\n');
});

test('a retry whose page fails pushes no old page', (t) => {
  const f = whole(t, {}, RACE_CONF);
  f.answer();
  racer(f.s, 'clean');
  // the first page is committed, the second one is refused
  write(path.join(f.s.R, '.git/hooks/commit-msg'), `#!/bin/sh\ngrep -q "the proof of phase" "$1" || exit 0\n[ -e "${f.s.root}/one" ] && exit 1\n: > "${f.s.root}/one"\n`, 0o755);
  const r = runStep(f.s, fin(['1'], { env: E({ RACE_MODE: 'clean' }) }));
  assert.equal(r.rc, 0, r.err);
  assert.match(r.err, /the proof page was not saved/);
  assert.equal(git(f.s.origin, 'ls-tree', '--name-only', 'main', '--', PAGE), '');
});

test('a test command that is not in git stays out of the page; test = none is said', (t) => {
  const f = whole(t);
  f.answer();
  git(f.s.R, 'rm', '-q', '--cached', '.gsd.conf');
  write(path.join(f.s.R, '.git/info/exclude'), '.gsd.conf\n');
  git(f.s.R, 'commit', '-qm', 'conf is private');
  git(f.s.R, 'push', '-q', 'origin', 'main');
  write(path.join(f.s.R, '.gsd.conf'), 'base = main\ntest = KEY=s3cret true\ninstall = none\n');
  const r = runStep(f.s, fin(['1']));
  assert.equal(r.rc, 0, r.err);
  assert.doesNotMatch(git(f.s.origin, 'show', `main:${PAGE}`), /s3cret/);
  const g = whole(t, {}, 'base = main\ntest = none\ninstall = none\n');
  g.answer();
  assert.equal(runStep(g.s, fin(['1'])).rc, 0);
  const page = git(g.s.origin, 'show', `main:${PAGE}`);
  assert.match(page, /tests: none/);
  assert.doesNotMatch(page, /The tests ran/);
  // the saved record, not a new look
  const j = JSON.parse(g.list(['1', '--json']).out) as { saved: { tests: string }; page: string };
  assert.deepEqual([j.saved.tests, page.endsWith(j.page)], ['none', true]);
});

test('a phase with no folder and a worktree that is away: a page, no error, nothing pruned', (t) => {
  const f = whole(t);
  git(f.w, 'rm', '-rq', pd);
  git(f.w, 'commit', '-qm', 'no folder');
  const r = f.list();
  assert.equal(r.rc, 0, r.err);
  assert.match(r.out, /no folder in \.planning\/phases\//);
  const g = whole(t);
  renameSync(g.w, `${g.w}-away`);
  assert.equal(g.list().rc, 0, g.list().err);
  assert.match(git(g.s.R, 'worktree', 'list'), /phase-1-catalog/);
});

test('--pr: words that are not committed do not go into the pull request', (t) => {
  const f = whole(t);
  f.answer();
  write(path.join(f.w, `${pd}/01-FINDINGS.md`), '## Code review — 1234567\n\n- code WR-01: declined — owner: "a private word"\n');
  const r = runStep(f.s, fin(['1', '--pr']));
  const log = readFileSync(path.join(f.s.root, 'gh.log'), { encoding: 'utf8', flag: 'a+' });
  assert.doesNotMatch(log, /pr comment/, r.err);
});

test('a failed check that a later plan resolved is no failure: gsd-core says so', (t) => {
  const f = whole(t, { [`${pd}/01-UAT.md`]: '## Tests\n\n### 1. Zero\nresult: issue\n' });
  assert.equal(f.row('UAT').state, 'good');
  assert.equal(f.row('UAT', { UAT: '{"passed":false,"blockers":["01-UAT.md: test 1"],"checks":[{"name":"Zero","result":"issue","passing":false}]}' }).state, 'failed');
});

test('a check opened on the joined code is on the page', (t) => {
  const f = whole(t);
  f.answer();
  const r = runStep(f.s, fin(['1'], { env: E({ GSD_SKIP_GUARD: '1', JOINED: '{"status":"stale","next_action":"src/a.ts changed"}' }) }));
  assert.equal(r.rc, 0, r.err);
  assert.match(git(f.s.origin, 'show', `main:${PAGE}`), /not tested — a check was opened with GSD_SKIP_GUARD=1: completion/);
});

test('the screens row asks for the same design review as the finish', (t) => {
  const f = whole(t, { [`${pd}/01-SCREENS.md`]: 'screens: yes\n', [`${pd}/01-LAYOUT.md`]: 'design-review: required\n' });
  const row = f.row('screens');
  assert.match(row.run + row.why, /design/i, JSON.stringify(row));
});

// ── the confirm round ───────────────────────────────────────────────────────

test('an empty shared table hides no review; an empty quote with a note is no owner word; a made-up block stays', () => {
  const empty = '| Finding | Assessment |\n|---|---|\n';
  assert.deepEqual([reviewRead(`${review('The third task is odd.')}\n## Checked findings\n\n${empty}`).state], ['unread']);
  const good = '- code IN-02: wrong — the server refuses this already\n';
  assert.match(check(`${good}- code WR-01: declined — owner: "" (recorded by Sam)`).problems.join(), /WR-01: declined needs/);
  for (const w of ['owner: "leave it"', 'owner: leave it', 'owner: «اتركه»']) assert.deepEqual(check(`${good}- code WR-01: declined — ${w}`).problems, [], w);
  const made = '## Plan review — abcdef1999\n\n- plan F1: fixed — by hand\n';
  assert.match(findingsWith(made, '01', 'plan', 'abcdef1', ['- plan F1: fixed — new'], `abcdef1${'0'.repeat(33)}`), /abcdef1999[\s\S]*by hand[\s\S]*## Plan review — abcdef1\n/);
});

test('human_needed, a failed security file and a report Core does not name are not good', (t) => {
  const f = whole(t, { [`${pd}/01-VERIFICATION.md`]: '---\nstatus: human_needed\ncovered_digest: "0123456789ab"\n---\n', [`${pd}/01-SECURITY.md`]: '---\nstatus: failed\nthreats_open: 0\n---\n' });
  const r = rowsOf(f.json());
  assert.deepEqual([r.verification, r.security], ['open', 'failed']);
  const g = whole(t, { [`${pd}/01-VERIFICATION.md`]: null, [`${pd}/07-VERIFICATION.md`]: '---\nstatus: passed\ncovered_digest: "0123456789ab"\n---\n' });
  assert.equal(g.row('verification').state, 'unknown');
});

test('UAT: Core decides; without its answer a plain skip is open', (t) => {
  const f = whole(t, { [`${pd}/01-UAT.md`]: '## Tests\n\n### 1. Zero\nresult: skipped\nreason: "Deferred follow-up: a phone"\n' });
  const p = f.json();
  assert.equal(rowsOf(p).UAT, 'good');
  assert.match(p.notTested.join(), /UAT: Zero \(skipped\)/);
  assert.equal(f.row('UAT', { UAT: 'no json' }).state, 'open');
});

test('requirements that changed after the verification are not proved by it', (t) => {
  const f = whole(t);
  f.answer();
  write(path.join(f.w, `${pd}/01-SPEC.md`), SPEC.replace('zero is shown', 'zero is hidden'));
  commitAll(f.w, 'a new wish');
  assert.equal(f.json().asked.find((a) => a.id === 'R1')?.state, 'no proof');
});

test('a phase with no SPEC: a criterion of the roadmap that changed after the verification is not proved by it; a ticked box changes nothing', (t) => {
  const long = 'the list shows every name of the catalog, also the very long ones that do not fit in one line of the phone, and it is';
  const roadmap = (last: string, box = ' '): string => `# Roadmap\n\n- [${box}] **Phase 1: Catalog**\n\n### Phase 1: Catalog\n\n**Goal**: a catalog\n**Success Criteria**:\n  1. ${long} ${last}\n\n**Plans**: ${box === 'x' ? '1/1 plans complete' : 'TBD'}\n- [${box}] 01-01-PLAN.md\n`;
  const f = whole(t, { [`${pd}/01-SPEC.md`]: null, '.planning/ROADMAP.md': roadmap('sorted'), [`${pd}/01-VERIFICATION.md`]: FULL[`${pd}/01-VERIFICATION.md`]!.replace('CAT-01', 'R1') });
  f.answer();
  const r1 = (): string | undefined => f.json().asked.find((a) => a.id === 'R1')?.state;
  assert.equal(r1(), 'proved');
  write(path.join(f.w, '.planning/ROADMAP.md'), roadmap('sorted', 'x'));
  commitAll(f.w, 'ticked');
  assert.equal(r1(), 'proved');
  write(path.join(f.w, '.planning/ROADMAP.md'), roadmap('not sorted'));
  assert.equal(r1(), 'no proof', 'not committed yet');
  commitAll(f.w, 'a new wish');
  assert.equal(r1(), 'no proof');
});

test('a phase with no SPEC: a box in the words of a criterion is no tick, and an empty SPEC that nobody touched is none', (t) => {
  const roadmap = (box: string): string => `# Roadmap\n\n- [ ] **Phase 1: Catalog**\n\n### Phase 1: Catalog\n\n**Success Criteria**:\n  1. Export open items with the prefix [${box}] before the name\n`;
  const f = whole(t, { [`${pd}/01-SPEC.md`]: '\n', '.planning/ROADMAP.md': roadmap(' '), [`${pd}/01-VERIFICATION.md`]: FULL[`${pd}/01-VERIFICATION.md`]!.replace('CAT-01', 'R1') });
  f.answer();
  const r1 = (): string | undefined => f.json().asked.find((a) => a.id === 'R1')?.state;
  assert.equal(r1(), 'proved');
  write(path.join(f.w, '.planning/ROADMAP.md'), roadmap('x'));
  commitAll(f.w, 'the other prefix');
  assert.equal(r1(), 'no proof');
});

test('a phase with no SPEC: nothing inside code is a tick, a heading or a plan line', (t) => {
  const roadmap = (line: string, pad = '  '): string => `# Roadmap\n\n\`\`\`md\n### Phase 1: only an example\n\`\`\`\n\n- [ ] **Phase 1: Catalog**\n\n### Phase 1: Catalog\n\n**Success Criteria**:\n1. Export exactly this\n\n${pad}\`\`\`md\n${pad}# Open\n# Items\n${pad}${line}\n${pad}\`\`\`\n\n- [ ] 01-01-PLAN.md\n`;
  const f = whole(t, { [`${pd}/01-SPEC.md`]: null, '.planning/ROADMAP.md': roadmap('- [ ] Invoice', ''), [`${pd}/01-VERIFICATION.md`]: FULL[`${pd}/01-VERIFICATION.md`]!.replace('CAT-01', 'R1') });
  f.answer();
  const r1 = (): string | undefined => f.json().asked.find((a) => a.id === 'R1')?.state;
  const now = (r: string): string | undefined => { write(path.join(f.w, '.planning/ROADMAP.md'), r); return r1(); };
  assert.equal(r1(), 'proved');
  assert.equal(now(roadmap('- [ ] Invoice', '').replace('- [ ] 01-01', '- [x] 01-01').replace('- [ ] **Phase', '- [x] **Phase')), 'proved', 'a real tick');
  assert.equal(now(roadmap('- [x] Invoice', '')), 'no proof');
  assert.equal(now(roadmap('see 01-01-PLAN.md', '')), 'no proof');
  assert.equal(now(roadmap('Status: open', '')), 'no proof');
});

test('a tick in an example of a list, in an indented one, and in one that nothing closes', () => {
  const ls = (t: string): boolean[] => { const ls = t.split('\n'), r = codeLines(ls); return ls.map((_, i) => r.code[i] === true || (r.open >= 0 && i >= r.open)); };
  const at = (t: string): boolean => ls(t)[t.split('\n').findIndex((l) => l.includes('[x]'))] === true;
  for (const [t, code] of [
    ['- [x] a', false], ['1. a\n   - [x] b', false], ['1. a\n    - [x] b', false], ['- a\n    - [x] b', false], ['- a\n\n  - b\n\n    - [x] c', false],
    ['10. a\n\n    ```\n    - [x] b\n    ```', true], ['1. a\n\n        - [x] b', true], ['a\n\n    - [x] b', true], ['a\n\n\t- [x] b', true],
    ['```\n- [x] b\n```', true], ['```\na\n```\n- [x] b', false], ['1. a\n   ```\n   b\n- [x] c', false], ['~~~\n```\n- [x] b\n~~~', true], ['```\n- [x] b', true], ['``` a`b\n- [x] b', false],
  ] as const) assert.equal(at(t), code, JSON.stringify(t));
});

test('a code review with a fence\'s signs as text: the example under it is no finding of the page', (t) => {
  const f = whole(t, { [`${pd}/01-REVIEW.md`]: code({ status: 'issues_found', total: 1, body: '### WR-01: No bound\n\nIt writes\n\n    ```\n\nand then\n\n```\n### WR-02: Example\n```\n' }) });
  f.answer();
  assert.deepEqual(f.json().problems, []);
});

test('an example number too big to count is no number: the page is made, and nothing else is proved by it', { timeout: 60_000 }, (t) => {
  const row = (id: string): string => `| ${id} | SATISFIED |\n`;
  const f = whole(t, { 'tests/a.test.ts': null, [`${pd}/01-SPEC.md`]: LONG_SPEC, [`${pd}/01-UAT.md`]: uatFile('pass'), [`${pd}/01-VERIFICATION.md`]: `${FULL[`${pd}/01-VERIFICATION.md`]}${row('EX-1')}${row('EX-9007199254740992')}${row('EX-2 to EX-9007199254740993')}` });
  assert.equal(statesOf(f.json()), '1p 2n 3n 4n 5n 6n 7n 8n 9n');
});

test('a requirement the owner test failed stays failed, whatever the verification says', (t) => {
  const f = whole(t, { [`${pd}/01-SCREENS.md`]: 'screens: yes\n' });
  f.answer();
  const at = uiCodeState(f.w), dir = path.join(f.w, pd);
  write(path.join(dir, '01-UI-CHECK.md'), `---\nstatus: passed\ncapture: c1\ncode: ${at}\nfailures: 0\n---\n`);
  write(path.join(dir, '01-ACCEPTANCE.md'), `status: failed\nreviewer: codex\ncapture: c1\ncode: ${at}\nspec: ${acceptSpec(f.w, dir, '01').hash}\n\n## Results\n\n- A1 | fail | Zero | shows a blank (a1.png)\n\n## Requirements\n\n- R1 | failed | A1 | zero\n`);
  commitAll(f.w, 'screens');
  const p = f.json();
  assert.equal(rowsOf(p)['owner test'], 'failed');
  assert.equal(p.asked.find((a) => a.id === 'R1')?.state, 'failed');
});

test('an ignored answers file and a private command with a path stay out of the page', (t) => {
  const f = whole(t);
  f.answer();
  assert.equal(unpublished(f.w, path.join(f.w, pd)), '');
  if (process.platform !== 'win32') {
    symlinkSync('../../../secret.md', path.join(f.w, pd, '01-NOTE.md'));
    git(f.w, 'add', '-A');
    git(f.w, 'commit', '-qm', 'a link');
    assert.match(unpublished(f.w, path.join(f.w, pd)), /is a symbolic link/);
    git(f.w, 'reset', '-q', '--hard', 'HEAD~1');
  }
  const whole01 = path.join(f.w, pd), ignore = path.join(f.s.R, '.git/info/exclude');
  if (process.platform !== 'win32') {
    // a link that git ignores is in no list of git, and on a Mac 01-NOTE.MD is 01-NOTE.md too
    write(ignore, '*.MD\n/.planning/phases\n');
    symlinkSync('../../../secret.md', path.join(whole01, '01-NOTE.MD'));
    assert.equal(git(f.w, 'status', '--porcelain'), '');
    assert.match(unpublished(f.w, whole01), /is a symbolic link/);
    rmSync(path.join(whole01, '01-NOTE.MD'));
    // the way to the folder
    const phases = path.join(f.w, '.planning/phases'), aside = path.join(f.s.R, '..', 'aside');
    renameSync(phases, aside);
    symlinkSync(aside, phases);
    assert.match(unpublished(f.w, whole01), /symbolic link|uncommitted/);
    git(f.w, 'update-index', '--assume-unchanged', ...git(f.w, 'ls-files', '.planning/phases').trim().split('\n'));
    assert.equal(git(f.w, 'status', '--porcelain'), '');
    assert.match(unpublished(f.w, whole01), /symbolic link/);
    rmSync(phases);
    renameSync(aside, phases);
    git(f.w, 'update-index', '--no-assume-unchanged', ...git(f.w, 'ls-files', '.planning/phases').trim().split('\n'));
  }
  write(ignore, '*.MD\n');
  write(path.join(whole01, '01-OWN.MD'), 'mine\n');
  assert.equal(git(f.w, 'status', '--porcelain'), '');
  assert.match(unpublished(f.w, whole01), /ignores/);
  rmSync(path.join(whole01, '01-OWN.MD'));
  assert.equal(unpublished(f.w, whole01), '');
  // the title and the criteria come from the roadmap
  git(f.w, 'rm', '-q', '--cached', '.planning/ROADMAP.md');
  git(f.w, 'commit', '-qm', 'a private roadmap');
  write(ignore, '*.MD\n/.planning/ROADMAP.md\n');
  assert.equal(git(f.w, 'status', '--porcelain'), '');
  assert.match(unpublished(f.w, whole01), /ignores/);
  // on a Mac ROADMAP.MD is ROADMAP.md too
  rmSync(path.join(f.w, '.planning/ROADMAP.md'));
  write(path.join(f.w, '.planning/ROADMAP.MD'), 'mine\n');
  write(ignore, '*.MD\n');
  assert.equal(git(f.w, 'status', '--porcelain'), '');
  assert.match(unpublished(f.w, whole01), /ignores/);
  rmSync(path.join(f.w, '.planning/ROADMAP.MD'));
  git(f.w, 'reset', '-q', '--hard', 'HEAD~1');
  write(ignore, '');
  assert.equal(unpublished(f.w, whole01), '');
  // git gives no answer: nobody can tell, so nothing is saved
  if (process.platform !== 'win32') {
    const real = (process.env.PATH ?? '').split(path.delimiter).map((d) => path.join(d, 'git')).find(isFile) ?? 'git', old = process.env.PATH;
    write(path.join(f.s.R, '../stub/git'), `#!/bin/sh\nfor a in "$@"; do [ "$a" != --ignored ] || exit 127; done\nexec "${real}" "$@"\n`);
    chmodSync(path.join(f.s.R, '../stub/git'), 0o755);
    process.env.PATH = `${path.join(f.s.R, '../stub')}${path.delimiter}${old}`;
    try {
      assert.match(unpublished(f.w, whole01), /git cannot tell/);
    } finally {
      process.env.PATH = old;
    }
  }
  git(f.w, 'rm', '-q', '--cached', `${pd}/01-FINDINGS.md`);
  git(f.w, 'commit', '-qm', 'out of git');
  write(path.join(f.s.R, '.git/info/exclude'), '*-FINDINGS.md\n.gsd.conf\n');
  assert.equal(git(f.w, 'status', '--porcelain'), '');
  assert.match(unpublished(f.w, path.join(f.w, pd)), /ignores/);
  git(f.s.R, 'rm', '-q', '--cached', '.gsd.conf');
  git(f.s.R, 'commit', '-qm', 'private');
  write(path.join(f.s.R, '.gsd.conf'), 'test = /usr/bin/env KEY=s3cret true\n');
  assert.doesNotMatch(shownCommand(f.s.R, '/usr/bin/env KEY=s3cret true'), /s3cret/);
});

test('an agreement that changed is shown also with ui_gates = off', (t) => {
  const f = whole(t, { [`${pd}/01-SCREENS.md`]: 'screens: yes\n', [`${pd}/01-UI-SPEC.md`]: '# screens\n', [`${pd}/01-UI-AGREED.md`]: 'spec: 0000\nby: Sam\n' }, 'base = main\ntest = true\ninstall = none\nui_gates = off\nflow = strict\n');
  const row = f.row('screens');
  assert.deepEqual([row.state, /changed after the user agreed/.test(row.why)], ['open', true], JSON.stringify(row));
});

// ── the verification report proves the examples too (the shape of a real one) ─

const EXS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const LONG_SPEC = `${SPEC.split('## Examples')[0]}## Examples\n\n${EXS.map((i) => `- EX-${i}: case ${i} gives ${i}.00 — not: a blank\n`).join('')}`;
const report = (status: string, digest = 'covered_digest: "v4:sha256:0123456789abcdef"\n'): string => `---\nstatus: ${status}\ncovered_files:\n  - src/a.ts\n${digest}---

| Requirement | Status |
|---|---|
| CAT-01 | SATISFIED |
| CAT-02 — see EX-9 | SATISFIED |

### Examples (01-SPEC.md)

| ID | Status | Evidence |
|---|---|---|
| EX-1, EX-2 | SATISFIED | \`a.test.ts:45-74\`, exact rows |
| EX-3 to EX-5 | **SATISFIED** | walk \`:267\` |
| EX-6 | SATISFIED in the file; save-again NEEDS HUMAN | test \`:116\` |
| EX-7 | PASS | the old one FAILED, this one not |
| EX-8 | PARTIAL | only the first half |
`;
const uatFile = (result: string): string => `---\nstatus: testing\n---\n\n## Tests\n\n### 1. Save again in Excel\nresult: ${result}\n`;
const PENDING = { UAT: '{"passed":false,"blockers":["01-UAT.md: test 1 (pending)"],"checks":[{"name":"Save again in Excel","result":"pending","passing":false}]}' };
const statesOf = (p: PhaseProof): string => p.asked.filter((a) => a.id.startsWith('EX-')).map((a) => `${a.id.slice(3)}${a.state[0]}`).join(' ');

test('rows that name a requirement by its number, or examples in a short list; a row with a proof and no result is no proof', (t) => {
  const spec = `# Spec\n\n## Requirements\n\n1. **By month**: a page with all bills\n2. **Which month a bill is in**: the month it was saved\n3. **One person**: a page with the bills of one\n4. **Both languages**: words and numbers\n\n## Examples\n\n${EXS.map((i) => `- EX-${i}: case ${i} gives ${i}.00 — not: a blank\n`).join('')}`;
  const said = `---\nstatus: passed\ncovered_files:\n  - src/a.ts\ncovered_digest: "v4:sha256:0123456789abcdef"\n---

| SPEC requirement | Status | Lines |
|---|---|---|
| 1. By month | SATISFIED | 2 to 6 |
| 2. Which month | SATISFIED | 7 |
| 3. The bill of a person | SATISFIED | 8 |

| Step | Status |
|---|---|
| 4. Both languages | SATISFIED |

| Examples | Proof |
|---|---|
| EX-1, 2, 3 | unit test |
| EX-4 | walk |

| Example | Status |
|---|---|
| EX-5, 6 and 7 | SATISFIED |
| EX-8, 9 people come | SATISFIED |
`;
  const f = whole(t, { 'tests/a.test.ts': null, [`${pd}/01-SPEC.md`]: spec, [`${pd}/01-VERIFICATION.md`]: said });
  f.answer();
  const p = f.json(), text = p.notTested.join('\n');
  assert.deepEqual(p.asked.filter((a) => /^R/.test(a.id)).map((a) => [a.id, a.state]), [['R1', 'proved'], ['R2', 'proved'], ['R3', 'unsure'], ['R4', 'no proof']]);
  assert.match(text, /R3: the verification names a row "3\. The bill of a person", and it is not clear that it is R3/);
  assert.equal(statesOf(p), '1u 2u 3u 4u 5p 6p 7p 8p 9n');
  assert.match(text, /EX-1, EX-2, EX-3, EX-4: the verification names a proof, but no result/);
  assert.match(text, /nothing names it as proved: R4, EX-9$/m);
});

test('human_needed: what is plainly satisfied counts, a row that needs a person says so', (t) => {
  const f = whole(t, { 'tests/a.test.ts': null, [`${pd}/01-SPEC.md`]: LONG_SPEC, [`${pd}/01-VERIFICATION.md`]: report('human_needed'), [`${pd}/01-UAT.md`]: uatFile('[pending]') });
  f.answer();
  const p = f.json({ ...PENDING, VERIFICATION: '{"status":"human_needed"}' });
  assert.equal(rowsOf(p).verification, 'open');
  // EX-9 stands only in the words of another row
  assert.equal(statesOf(p), '1p 2p 3p 4p 5p 6u 7p 8u 9n');
  assert.deepEqual(p.asked.slice(0, 2).map((a) => [a.id, a.state, a.by]), [['R1', 'proved', 'the verification'], ['R2', 'proved', 'the verification']]);
  const said = p.notTested.join('\n');
  assert.match(said, /EX-6: the verification says "SATISFIED in the file; save-again NEEDS HUMAN"/);
  assert.match(said, /EX-8: the verification says "PARTIAL"/);
  assert.match(said, /nothing names it as proved: EX-9$/m);
  assert.match(f.list(['1'], { ...PENDING, VERIFICATION: '{"status":"human_needed"}' }).out, /✔ EX-4 .*\(the verification\)/);
});

test('once the person did the checks, the row that needed them is proved; a half one is not', (t) => {
  const f = whole(t, { 'tests/a.test.ts': null, [`${pd}/01-SPEC.md`]: LONG_SPEC, [`${pd}/01-VERIFICATION.md`]: report('passed'), [`${pd}/01-UAT.md`]: uatFile('pass') });
  f.answer();
  const p = f.json();
  assert.equal(statesOf(p), '1p 2p 3p 4p 5p 6p 7p 8u 9n');
  assert.match(p.asked.find((a) => a.id === 'EX-6')?.by ?? '', /UAT/);
});

test('a check a person failed is no hand check done, also when a later plan mended it', (t) => {
  const f = whole(t, { 'tests/a.test.ts': null, [`${pd}/01-SPEC.md`]: LONG_SPEC, [`${pd}/01-VERIFICATION.md`]: report('passed'), [`${pd}/01-UAT.md`]: uatFile('issue') });
  const p = f.json();
  assert.equal(rowsOf(p).UAT, 'good', 'gsd-core counts it as resolved');
  assert.equal(p.asked.find((a) => a.id === 'EX-6')?.state, 'unsure');
});

test('an old report, one with no code and one from before the ask changed prove no example; a failed one names what failed', (t) => {
  const base = { 'tests/a.test.ts': null, [`${pd}/01-SPEC.md`]: LONG_SPEC, [`${pd}/01-UAT.md`]: uatFile('pass') };
  const none = '1n 2n 3n 4n 5n 6n 7n 8n 9n';
  const f = whole(t, { ...base, [`${pd}/01-VERIFICATION.md`]: report('passed') });
  assert.equal(statesOf(f.json({ VERIFICATION: '{"status":"stale","next_action":"src/a.ts changed"}' })), none);
  write(path.join(f.w, `${pd}/01-SPEC.md`), LONG_SPEC.replace('gives 1.00', 'gives 2.00'));
  commitAll(f.w, 'a new wish');
  assert.equal(statesOf(f.json()), none);
  const g = whole(t, { ...base, [`${pd}/01-VERIFICATION.md`]: report('human_needed', '') });
  assert.equal(statesOf(g.json({ ...PENDING, VERIFICATION: '{"status":"human_needed"}' })), none);
  // a test that names the example does not hide that the verification saw it fail
  const h = whole(t, { ...base, 'tests/a.test.ts': '// EX-7\n', [`${pd}/01-VERIFICATION.md`]: report('gaps_found').replace('| EX-7 | PASS |', '| EX-7 | FAILED |') });
  assert.equal(statesOf(h.json({ VERIFICATION: '{"status":"gaps_found"}' })), '1n 2n 3n 4n 5n 6n 7f 8n 9n');
});

test('commitCode is uiCodeState for a commit, with the short .gsd.conf too', () => {
  const r = path.join(mkdtempSync(path.join(tmpdir(), 'gsdt-code-')), 'r');
  mkdirSync(r);
  const conf = 'base = main\nui_gates = warn\ntest = true\npremerge = none\ninstall = none\n';
  const put = (text: string): void => write(path.join(r, '.gsd.conf'), text);
  try {
    git(r, 'init', '-q', '-b', 'main');
    git(r, 'config', 'core.autocrlf', 'false');
    write(path.join(r, 'a.js'), 'one\n');
    put(conf);
    commitAll(r, 'one');
    const code = commitCode(r, 'HEAD');
    assert.match(code, /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/);
    assert.equal(uiCodeState(r), code);
    // not committed yet: the worktree's file counts for one, the commit's for the other
    put(`${conf}planner = gsdt\n`);
    assert.deepEqual([uiCodeState(r), commitCode(r, 'HEAD')], [code, code], 'a line no screen depends on');
    put(`${conf}ui_min_font = 14\n`);
    assert.notEqual(uiCodeState(r), code);
    assert.equal(commitCode(r, 'HEAD'), code);
    // committed: always the same two
    for (const [text, same] of [
      [`${conf}planner = gsdt\nforeman_check = node x.mjs\n`, true],
      [conf.replace('test = true', 'test = npm test'), false],
      [conf.replace('premerge = none', 'premerge = check.sh'), false],
      [conf.replace('install = none', 'install = npm ci'), false],
      [conf.replace(/\n/g, '\r\n'), false],
      [`${conf}planner = gsdt\nno setting\n`, false],
    ] as const) {
      put(text);
      commitAll(r, 'conf');
      assert.equal(uiCodeState(r), commitCode(r, 'HEAD'), text);
      assert.equal(commitCode(r, 'HEAD') === code, same, text);
    }
    put(conf.replace(/\n/g, '\r\n'));
    commitAll(r, 'crlf');
    const crlf = commitCode(r, 'HEAD');
    put(`${conf}planner = gsdt\n`.replace(/\n/g, '\r\n'));
    commitAll(r, 'crlf and a line');
    assert.deepEqual([commitCode(r, 'HEAD'), uiCodeState(r)], [crlf, crlf]);
    // git changes the line endings on the way in: LF in the commit, CRLF on disk
    git(r, 'config', 'core.autocrlf', 'true');
    put(`${conf}planner = gsdt\n`.replace(/\n/g, '\r\n'));
    git(r, 'add', '--renormalize', '.');
    commitAll(r, 'lf inside');
    assert.deepEqual([commitCode(r, 'HEAD'), uiCodeState(r)], [code, code]);
    // a commit keeps its hash, whatever the worktree says about attributes
    write(path.join(r, '.gitattributes'), '.gsd.conf ident\n');
    commitAll(r, 'attributes');
    const whole = commitCode(r, 'HEAD');
    assert.equal(uiCodeState(r), whole);
    write(path.join(r, '.gitattributes'), '# none\n');
    assert.equal(commitCode(r, 'HEAD'), whole);
    git(r, 'checkout', '--', '.gitattributes');
    // nothing of it lands in the project
    assert.equal(git(r, 'status', '--porcelain').trim(), '');
    assert.equal(git(r, 'fsck', '--unreachable', '--no-reflogs').trim(), '');
  } finally {
    rmSync(path.dirname(r), { recursive: true, force: true });
  }
});

test('the database: a table made in code is seen; when nothing is found the page says "not checked", never that nothing changed', (t) => {
  const f = whole(t, { 'db/migrations/1.sql': null, 'server/db.ts': 'export const steps = [\n  `CREATE TABLE IF NOT EXISTS old_bill_people (\n    id INTEGER)`,\n];\n' });
  f.answer();
  assert.deepEqual(f.json().changed?.database, ['server/db.ts (CREATE TABLE old_bill_people)']);
  assert.match(f.list().out, /database: server\/db\.ts \(CREATE TABLE old_bill_people\); found by looking for SQL and migration files, others are possible\n/);
  write(path.join(f.w, 'server/db.ts'), "export const up = (k) => k.schema.createTable('people', () => {});\nexport const down = 'alter table \"people\" drop column x; drop table people';\n");
  commitAll(f.w, 'another way');
  assert.deepEqual(f.json().changed?.database, ['server/db.ts (createTable people, ALTER TABLE people, DROP TABLE people)']);
  // the same words in ordinary code are none: a button, a comment, a grid, a key of a list
  write(path.join(f.w, 'server/db.ts'), 'export const a = 1;\n');
  write(path.join(f.w, 'src/grid.ts'), "grid.addColumn('price'); grid.removeColumn('x'); createTable('seats');\nconst t = { \"createTable\": 'Create table', b: 'Drop table rows' };\n// drop table rows that are empty\n// CREATE TABLE x (id int)\n * alter table x add y\n");
  write(path.join(f.w, 'src/page.tsx'), '<button>Create table</button>; <p>Alter table for party size</p>; <b>DROP TABLE</b>; <i>Drop table four</i>\n');
  commitAll(f.w, 'no table of a database');
  assert.deepEqual(f.json().changed?.database, []);
  // a test, a plain text and a line that only stands near it are no change of the database
  git(f.w, 'rm', '-q', 'server/db.ts');
  write(path.join(f.w, 'tests/db.test.ts'), "run('CREATE TABLE x (id int)');\n");
  write(path.join(f.w, 'docs/db.md'), 'CREATE TABLE x\n');
  commitAll(f.w, 'no database');
  assert.deepEqual(f.json().changed?.database, []);
  const out = f.list().out;
  assert.match(out, /database: not checked: looking for SQL and migration files found none, others are possible\n/);
  assert.doesNotMatch(out, /no change seen/);
});

test('a line that is taken away counts for the database too', (t) => {
  const f = whole(t, { 'db/migrations/1.sql': null, 'server/db.ts': 'export const a = 1;\n' });
  f.answer();
  assert.deepEqual(f.json().changed?.database, [], 'a file called db.ts alone shows nothing');
  const s = whole(t, { 'db/migrations/1.sql': null });
  write(path.join(s.s.R, 'server/db.ts'), "sql`CREATE TABLE gone (id int)`;\n");
  commitAll(s.s.R, 'the base had it');
  git(s.s.R, 'push', '-q', 'origin', 'main');
  git(s.w, 'merge', '-q', '--no-edit', 'main');
  assert.deepEqual(s.json().changed?.database, [], 'the table of the base is not this phase\'s');
  git(s.w, 'rm', '-q', 'server/db.ts');
  commitAll(s.w, 'and the phase takes it away');
  assert.deepEqual(s.json().changed?.database, ['server/db.ts (CREATE TABLE gone, taken out)']);
});

test('an earlier code review is not forgotten: its findings and answers are on the page', (t) => {
  const seven = [1, 2].map((i) => `### WR-0${i}: Old fault ${i}`).join('\n\n');
  const f = whole(t, { [`${pd}/01-REVIEW.md`]: code({ status: 'issues_found', total: 2, body: seven }) });
  f.answer(`## Plan review — ${f.sha}\n\n- plan F1: fixed — task 1.1 tests zero\n- plan F2: wrong — the word is the agreed one\n\n## Code review — ${f.sha}\n\n- code WR-01: fixed — ${f.sha}, a bound\n- code WR-02: wrong — the caller checks it\n`);
  assert.equal(f.json().findings.length, 4);
  const old = readFileSync(path.join(f.w, `${pd}/01-FINDINGS.md`), 'utf8');
  write(path.join(f.w, `${pd}/01-REVIEW.md`), code({ status: 'issues_found', total: 1, body: '### WR-03: New fault' }));
  commitAll(f.w, 'the second review');
  const second = git(f.w, 'rev-parse', '--short', 'HEAD').trim();
  write(path.join(f.w, `${pd}/01-FINDINGS.md`), `${old}\n## Code review — ${second}\n\n- code WR-03: wrong — it cannot happen\n`);
  commitAll(f.w, 'its answer');
  const p = f.json();
  assert.deepEqual(p.findings.filter((x) => x.kind === 'code').map((x) => [x.id, x.verdict]), [['WR-03', 'wrong'], ['WR-01', 'fixed'], ['WR-02', 'wrong']]);
  const row = p.rows.find((x) => x.name === 'code review');
  assert.equal(row?.state, 'good');
  assert.equal(row?.why, `1 finding, all answered; before it 2 in ${f.sha}, all answered`);
  assert.deepEqual(p.problems, []);
});

test('an earlier review with findings nobody answered by name is said, and changes no state', (t) => {
  const f = whole(t, { [`${pd}/01-REVIEW.md`]: code({ status: 'issues_found', total: 2, body: '### WR-01: Old fault\n\n### WR-02: Stays' }) });
  write(path.join(f.w, `${pd}/01-REVIEW.md`), code({ status: 'issues_found', total: 1, body: '### WR-02: Stays' }));
  commitAll(f.w, 'the second review');
  const second = git(f.w, 'rev-parse', '--short', 'HEAD').trim();
  write(path.join(f.w, `${pd}/01-FINDINGS.md`), `## Plan review — ${f.sha}\n\n- plan F1: fixed — task 1.1 tests zero\n- plan F2: wrong — the word is the agreed one\n\n## Code review — ${second}\n\n- code WR-02: wrong — it cannot happen\n`);
  commitAll(f.w, 'the answers');
  const p = f.json();
  const row = p.rows.find((x) => x.name === 'code review');
  assert.equal(row?.state, 'good');
  assert.equal(row?.why, `1 finding, all answered; before it 1 in ${f.sha}, 1 with no proper answer: WR-01`);
  assert.deepEqual(p.findings.filter((x) => x.kind === 'code').map((x) => x.id), ['WR-02', 'WR-01'], 'the one that stayed is counted once');
  assert.deepEqual(p.problems, []);
});

test('a line the owner test could not see goes only when every UAT check that names it passed, and none is about a part', () => {
  const uat = (...x: [string, string][]): { title: string; result: string }[] => x.map(([title, result]) => ({ title, result }));
  const none = (line: string, ...x: [string, string][]): void => assert.deepEqual(notTried([line], uat(...x), true), []);
  const stays = (line: string, beside: string, ...x: [string, string][]): void => assert.deepEqual(notTried([line], uat(...x), true), [`${line}${beside}`]);
  none('A6 — x: not in the pictures', ['A6: Omar cannot take the name', 'pass']);
  none('A16 — y', ['A16 (R1): your own name', 'passed']);
  none('A18 — z', ['A17, A18: two at once', 'pass']);
  none('A6 — refund', ['A6. Refund', 'pass']);
  none('A7 — p', ['A7: a partial refund for the partner of a party', 'pass']);
  stays('A7 — p', ' [UAT: "A7: the parts on paper" pass]', ['A7: the parts on paper', 'pass']);
  stays('A9 — text', ' [UAT: "A9 (R3), the part a program can check" pass]', ['A9 (R3), the part a program can check', 'pass'], ['Open the file in Excel', 'skipped']);
  stays('A6 — x', ' [UAT: "A6: on a computer" pass, "A6: on a phone" skipped]', ['A6: on a computer', 'pass'], ['A6: on a phone', 'skipped']);
  stays('A6 — x', ' [UAT: "A6: on a computer" pass, "On a phone, as A6" no result]', ['A6: on a computer', 'pass'], ['On a phone, as A6', '']);
  stays('A3 — v', ' [UAT: "About A3" pass]', ['About A3', 'pass']);
  stays('A6 — refund', '', ['A6.1: show balance', 'pass']);
  stays('A1 — u', '', ['A16: y', 'pass']);
  stays('R4 — no line names it', '', ['R4: z', 'pass']);
  assert.deepEqual(notTried(['A6 — x'], uat(['A6: y', 'pass']), false), ['A6 — x [UAT, maybe on older code: "A6: y" pass]']);
});

test('a review that was only edited is one review: its old words are not counted beside the new ones', (t) => {
  const at = (when: string, body: string): string => code({ status: 'issues_found', total: 1, body }).replace('phase: 01\n', `phase: 01\nreviewed: ${when}\n`);
  const f = whole(t, { [`${pd}/01-REVIEW.md`]: at('2026-12-24T10:15:00Z', '### WR-01: Old words') });
  write(path.join(f.w, `${pd}/01-REVIEW.md`), at('2026-12-24T10:15:00Z', '### WR-01: Better words'));
  commitAll(f.w, 'the same review, edited');
  const ids = (): string[] => f.json().findings.filter((x) => x.kind === 'code').map((x) => x.text);
  assert.deepEqual(ids(), ['Better words']);
  // a day with no time tells nothing: two reviews of one day stay two
  write(path.join(f.w, `${pd}/01-REVIEW.md`), at('2026-12-25', '### WR-01: In the morning'));
  commitAll(f.w, 'another');
  write(path.join(f.w, `${pd}/01-REVIEW.md`), at('2026-12-25', '### WR-02: In the evening'));
  commitAll(f.w, 'and another');
  assert.deepEqual(ids(), ['In the evening', 'In the morning', 'Better words']);
  for (const id of ['WR-03', 'WR-04']) {
    write(path.join(f.w, `${pd}/01-REVIEW.md`), at('2026-12-26 00:00:00', `### ${id}: At ${id}`));
    commitAll(f.w, id);
  }
  assert.deepEqual(ids(), ['At WR-04', 'At WR-03', 'In the evening', 'In the morning', 'Better words'], 'midnight is a day with no time');
});

test('the database: the words go to the right file, also beside a link that became a file', { skip: process.platform === 'win32' }, (t) => {
  const f = whole(t, { 'db/migrations/1.sql': null });
  symlinkSync('b.ts', path.join(f.s.R, 'a.ts'));
  commitAll(f.s.R, 'a link in the base');
  git(f.s.R, 'push', '-q', 'origin', 'main');
  git(f.w, 'merge', '-q', '--no-edit', 'main');
  rmSync(path.join(f.w, 'a.ts'));
  write(path.join(f.w, 'a.ts'), 'export const x = 1;\n');
  write(path.join(f.w, 'odd "name.ts'), "const note = 'x\rdiff --git a/y b/y'; // CREATE TABLE odd (id int)\n");
  write(path.join(f.w, 'z.ts'), "run('DROP TABLE last_one');\n");
  commitAll(f.w, 'files');
  assert.deepEqual(f.json().changed?.database, ['odd "name.ts (CREATE TABLE odd)', 'z.ts (DROP TABLE last_one)']);
});

test('an answer that would not do today does not do for an earlier review either', (t) => {
  const f = whole(t, { [`${pd}/01-REVIEW.md`]: code({ status: 'issues_found', total: 2, body: '### WR-01: Old fault\n\n### WR-02: Another' }) });
  write(path.join(f.w, `${pd}/01-REVIEW.md`), code({}));
  commitAll(f.w, 'the second review');
  write(path.join(f.w, `${pd}/01-FINDINGS.md`), `## Code review — ${f.sha}\n\n- code WR-01: fixed\n- code WR-02: wrong — the caller checks it\n`);
  commitAll(f.w, 'the answers');
  const row = f.json().rows.find((x) => x.name === 'code review');
  assert.equal(row?.state, 'good');
  assert.match(row?.why ?? '', /^it found nothing; before it 2 in \S+, 1 with no proper answer: WR-01$/);
});

test('the database: a table with its schema, and a file name with a tab in it', { skip: process.platform === 'win32' }, (t) => {
  const f = whole(t, { 'db/migrations/1.sql': null, 'src/db.ts': 'export const b = 1;\n', 'src/db.ts\tbackup.ts': "run('DROP TABLE users'.trim());\n",
    'src/z.ts': 'const a = `CREATE TABLE "public"."invoices" (id int)`, b = "ALTER TABLE \\"x\\" ADD y int", c = "DROP TABLE shop.old";\n', 'src/zz.ts': 'run(`DROP TABLE "audit.log"`);\n' });
  assert.deepEqual(f.json().changed?.database, ['src/db.ts\tbackup.ts (DROP TABLE users)', 'src/z.ts (CREATE TABLE public.invoices, ALTER TABLE x, DROP TABLE shop.old)', 'src/zz.ts (DROP TABLE audit.log)']);
});

test('a very long time line in an old review takes no time', { timeout: 60_000 }, (t) => {
  const f = whole(t, { [`${pd}/01-REVIEW.md`]: code({}).replace('phase: 01\n', `phase: 01\nreviewed: ${'12:34'.repeat(60_000)} x\n`) });
  const t0 = Date.now();
  f.json();
  assert.ok(Date.now() - t0 < 10_000, `${Date.now() - t0} ms`);
});

test('the database: a migration and a schema file come first, and an index has its shape', (t) => {
  const f = whole(t, { 'db/migrations/1.sql': null, 'a/one.ts': 'q(`create table one (`);\n', 'a/two.ts': 'q("CREATE UNIQUE INDEX IF NOT EXISTS two_name ON two (name)");\n', 'a/three.ts': 'q("DROP TABLE IF EXISTS three CASCADE");\nq(`CREATE TABLE four\n(id int)`);\n',
    'z/migrations/9.sql': 'select 1;\n' });
  assert.deepEqual(f.json().changed?.database, ['z/migrations/9.sql', 'a/one.ts (CREATE TABLE one)', 'a/three.ts (DROP TABLE three, CREATE TABLE four)', 'a/two.ts (CREATE INDEX two_name)']);
});

test('an earlier review that cannot be read, or only partly, is said', (t) => {
  const f = whole(t, { [`${pd}/01-REVIEW.md`]: code({ status: 'issues_found', total: 3, body: 'three things are wrong' }) });
  const first = f.sha;
  write(path.join(f.w, `${pd}/01-REVIEW.md`), code({ status: 'issues_found', total: 5, body: '### WR-01: One\n\n### WR-02: Two' }));
  commitAll(f.w, 'the second review');
  const second = git(f.w, 'rev-parse', '--short', 'HEAD').trim();
  write(path.join(f.w, `${pd}/01-REVIEW.md`), code({}));
  commitAll(f.w, 'the third');
  const p = f.json(), row = p.rows.find((x) => x.name === 'code review');
  assert.equal(row?.state, 'good', 'the newest one decides');
  assert.equal(row?.why, `it found nothing; before it 2 in ${second}, 2 with no proper answer: WR-01, WR-02; an earlier review could not be read: ${second} (only partly), ${first}`);
  assert.ok(p.notTested.includes(`an earlier code review could not be read: ${second} (only partly), ${first}`), p.notTested.join('\n'));
  assert.ok(!p.problems.some((x) => x.startsWith('code')), 'no gate of the foreman hangs on it');
});

test('an answered review of a day with no time, edited later, stays answered; one title in two reviews is two findings', (t) => {
  const on = (body: string, total = 1): string => code({ status: 'issues_found', total, body }).replace('phase: 01\n', 'phase: 01\nreviewed: 2026-12-25\n');
  const f = whole(t, { [`${pd}/01-REVIEW.md`]: on('### WR-01: No bound') });
  write(path.join(f.w, `${pd}/01-REVIEW.md`), `${on('### WR-01: No bound')}\na word more\n`);
  commitAll(f.w, 'edited');
  write(path.join(f.w, `${pd}/01-REVIEW.md`), on('### WR-02: No bound'));
  commitAll(f.w, 'the second review');
  const second = git(f.w, 'rev-parse', '--short', 'HEAD').trim();
  write(path.join(f.w, `${pd}/01-FINDINGS.md`), `## Code review — ${f.sha}\n\n- code WR-01: wrong — the caller checks it\n\n## Code review — ${second}\n\n- code WR-02: wrong — the caller checks this one too\n`);
  commitAll(f.w, 'the answers');
  const p = f.json(), found = p.findings.filter((x) => x.kind === 'code').map((x) => [x.id, x.verdict]);
  assert.deepEqual(found, [['WR-02', 'wrong'], ['WR-01', 'wrong']]);
  assert.match(p.rows.find((x) => x.name === 'code review')?.why ?? '', /^1 finding, all answered; before it 1 in \S+, all answered$/);
});

test('a UAT from before the newest code or the newest owner test clears no line of it', (t) => {
  const f = whole(t, { [`${pd}/01-SCREENS.md`]: 'screens: yes\n' });
  f.answer();
  const dir = path.join(f.w, pd);
  const test1 = (): void => {
    const at = uiCodeState(f.w);
    write(path.join(dir, '01-UI-CHECK.md'), `---\nstatus: passed\ncapture: c1\ncode: ${at}\nfailures: 0\n---\n`);
    write(path.join(dir, '01-ACCEPTANCE.md'), `status: passed\nreviewer: codex\ncapture: c1\ncode: ${at}\nspec: ${acceptSpec(f.w, dir, '01').hash}\n\n## Results\n\n- A1 | pass | Zero | shown\n- A2 | unclear | Names | not in the pictures\n\n## Requirements\n\n- R1 | passed | A1 | zero\n- R2 | needs other evidence | A2 | names\n`);
    commitAll(f.w, 'the owner test');
  };
  const uat = (n: number): void => {
    write(path.join(dir, '01-UAT.md'), `---\nstatus: complete\n---\n\n## Tests\n\n### 1. A2: the names\nresult: pass\nnote: ${n}\n`);
    commitAll(f.w, 'UAT');
  };
  const left = (): string[] => f.json().notTested.filter((x) => x.startsWith('owner test: A2'));
  uat(1);
  test1();
  assert.match(left()[0] ?? '', /\[UAT, maybe on older code: "A2: the names" pass\]$/, 'the owner test is newer');
  uat(2);
  assert.deepEqual(left(), []);
  write(path.join(f.w, 'src/a.ts'), 'export const a = 3;\n');
  commitAll(f.w, 'newer code');
  assert.match(left()[0] ?? '', /maybe on older code/);
});
