// The proofs of a phase (docs/plan-proof-before-merge.md, part 2): what a review found, the answers of
// <P>-FINDINGS.md, and phaseProof, the one answer behind `gsdt-list <N>`, the saved page and the finish's words.
import assert from 'node:assert/strict';
import test from 'node:test';
import { codeReviewRead, findingsCheck, findingsWith } from '../../src/findings.ts';
import { reviewFindings, reviewRead } from '../../src/planner.ts';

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
