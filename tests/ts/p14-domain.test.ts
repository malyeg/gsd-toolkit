// src/domain.ts + gapReviewProblem (docs/plan-gsdt-domain.md §1, §3, §6, §8):
// the fact-line parser, the gate table (one fixture per row), the fold, the
// gap-review checker. Run: node --test tests/ts/p14-domain.test.ts
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { GAP_USAGE_LIMIT_RE, gapReviewParse, gapReviewProblem } from '../../src/common.ts';
import {
  domainFacts,
  domainFold,
  domainGate,
  domainHash,
  domainOn,
  domainParseLine,
  domainResolveWrite,
  domainSeeded,
  domainSources,
  domainUnfolded,
  exampleCoverage,
  exampleIdRe,
  specExamples,
} from '../../src/domain.ts';
import { reviewBrief } from '../../src/domain-text.ts';
import { repo, sh, tmp, write } from './helpers.ts';

// The fold commits in-process (domainFold): give git an identity, as a CI runner has none.
for (const [k, v] of [['GIT_AUTHOR_NAME', 't'], ['GIT_AUTHOR_EMAIL', 't@t'], ['GIT_COMMITTER_NAME', 't'], ['GIT_COMMITTER_EMAIL', 't@t']] as const) process.env[k] ??= v;

const WIN = process.platform === 'win32';
const G = (dir: string, ...args: string[]): string => sh(dir, 'git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args]);
const commitAll = (dir: string, msg = 'c'): void => {
  G(dir, 'add', '-A');
  G(dir, 'commit', '-q', '--allow-empty', '-m', msg);
};
const read = (f: string): string => readFileSync(f, 'utf8').replace(/\r\n/g, '\n');

// ── the parser ──────────────────────────────────────────────────────────────

const OK = '- [decision·confirmed] approval.reserve-size — An open approval holds the highest network price. (19.2-CONTEXT D-16, 2026-09-15)';

test('parser: valid lines', () => {
  const r = domainParseLine(OK);
  assert.ok(r !== null && 'fact' in r);
  assert.equal(r.fact.kind, 'decision');
  assert.equal(r.fact.state, 'confirmed');
  assert.equal(r.fact.key, 'approval.reserve-size');
  assert.equal(r.fact.topic, 'approval');
  assert.equal(r.fact.text, 'An open approval holds the highest network price.');
  assert.equal(r.fact.source, '19.2-CONTEXT D-16');
  assert.equal(r.fact.date, '2026-09-15');
  const all = '- [rule·not-confirmed] pdpl.health-data-sensitive — Health data is sensitive data. (legal500.com/a, b, 2026-12-06; verify: a data-protection lawyer; replaces: 3-CONTEXT D-1; from: other-app)';
  const a = domainParseLine(all);
  assert.ok(a !== null && 'fact' in a);
  assert.equal(a.fact.source, 'legal500.com/a, b', 'a source may hold commas: the date follows the LAST ", "');
  assert.equal(a.fact.verify, 'a data-protection lawyer');
  assert.equal(a.fact.replaces, '3-CONTEXT D-1');
  assert.equal(a.fact.from, 'other-app');
  const order = '- [product·disputed] seha.code-length — Six digits. (docs/seha (v2), 2026-01-31; from: x; verify: y)';
  const o = domainParseLine(order);
  assert.ok(o !== null && 'fact' in o, 'parts in any order; parentheses inside the source');
  assert.equal(o.fact.source, 'docs/seha (v2)');
  for (const k of ['decision', 'rule', 'product', 'code']) {
    for (const s of ['confirmed', 'not-confirmed', 'disputed', 'replaced']) {
      const x = domainParseLine(`- [${k}·${s}] a.b — x (s, 2026-01-01)`);
      assert.ok(x !== null && 'fact' in x, `${k}·${s}`);
    }
  }
  const deep = domainParseLine('- [code·confirmed] a1.b-2.c3-d — x (src/a.ts:12, 2026-02-28)');
  assert.ok(deep !== null && 'fact' in deep, 'three segments, digits and dashes');
  assert.equal(domainParseLine('- [code·confirmed] a.b — x (s, 2026-01-01)   ')?.constructor, Object, 'trailing blanks are dropped');
});

test('parser: prose is not a fact', () => {
  assert.equal(domainParseLine('Some prose'), null);
  assert.equal(domainParseLine('- a list item'), null);
  assert.equal(domainParseLine('  - [decision·confirmed] a.b — x (s, 2026-01-01)'), null, 'an indented line is prose');
  assert.equal(domainParseLine('# approval'), null);
});

test('parser: malformed lines, one per rule', () => {
  const bad: [string, RegExp][] = [
    ['- [decision.confirmed] a.b — x (s, 2026-01-01)', /U\+00B7/],
    ['- [decision-confirmed] a.b — x (s, 2026-01-01)', /U\+00B7/],
    ['- [choice·confirmed] a.b — x (s, 2026-01-01)', /unknown kind/],
    ['- [decision·approved] a.b — x (s, 2026-01-01)', /unknown state/],
    ['- [decision·confirmed a.b — x (s, 2026-01-01)', /no ]|blank after/],
    ['- [decision·confirmed]a.b — x (s, 2026-01-01)', /blank after/],
    ['- [decision·confirmed] Approval.size — x (s, 2026-01-01)', /bad key/],
    ['- [decision·confirmed] approval — x (s, 2026-01-01)', /bad key/],
    ['- [decision·confirmed] approval..size — x (s, 2026-01-01)', /bad key/],
    ['- [decision·confirmed] approval.size_x — x (s, 2026-01-01)', /bad key/],
    ['- [decision·confirmed] approval.-size — x (s, 2026-01-01)', /bad key/],
    ['- [decision·confirmed] index.a — x (s, 2026-01-01)', /reserved/],
    ['- [decision·confirmed] sources.a — x (s, 2026-01-01)', /reserved/],
    ['- [decision·confirmed] folded.a — x (s, 2026-01-01)', /reserved/],
    ['- [decision·confirmed] a.b - x (s, 2026-01-01)', /em dash/],
    ['- [decision·confirmed] a.b —x (s, 2026-01-01)', /em dash/],
    ['- [decision·confirmed] a.b — x (s, 2026-01-01) trailing', /does not end/],
    ['- [decision·confirmed] a.b — x', /does not end/],
    ['- [decision·confirmed] a.b — x(s, 2026-01-01)', /no blank before/],
    ['- [decision·confirmed] a.b — (s, 2026-01-01)', /empty|no blank/],
    ['- [decision·confirmed] a.b — x s, 2026-01-01)', /no \(/],
    ['- [decision·confirmed] a.b — x (2026-01-01)', /no ", <date>"/],
    ['- [decision·confirmed] a.b — x (, 2026-01-01)', /source is empty/],
    ['- [decision·confirmed] a.b — x (s, 2026-1-1)', /not a date/],
    ['- [decision·confirmed] a.b — x (s, 2026-02-30)', /not a date/],
    ['- [decision·confirmed] a.b — x (s, 2026-13-01)', /not a date/],
    ['- [decision·confirmed] a.b — x (s, 2026-01-01; note: y)', /only verify/],
    ['- [decision·confirmed] a.b — x (s, 2026-01-01; verify: )', /only verify/],
    ['- [decision·confirmed] a.b — x (s, 2026-01-01; verify: a; verify: b)', /twice/],
    ['- [decision·confirmed] a.b — x (s, 2026-01-01;verify: a)', /not a date/],
  ];
  for (const [line, why] of bad) {
    const r = domainParseLine(line);
    assert.ok(r !== null && 'why' in r, `malformed: ${line}`);
    assert.match(r.why, why, line);
  }
});

test('domainFacts: facts, malformed with line numbers, prose ignored', () => {
  const t = `# approval\r\n\r\nProse here.\r\n${OK}\r\n- [decision·ok] a.b — x (s, 2026-01-01)\r\n`;
  const r = domainFacts(t);
  assert.equal(r.facts.length, 1);
  assert.equal(r.facts[0]?.lineNo, 4);
  assert.equal(r.malformed.length, 1);
  assert.equal(r.malformed[0]?.lineNo, 5);
});

test('hash: sha256 of the text with CRLF read as LF', () => {
  assert.equal(domainHash('a\r\nb\r\n'), domainHash('a\nb\n'));
  assert.equal(domainHash('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});

// ── the gap review checker ──────────────────────────────────────────────────

const ten = (who = '', skip = 0, twice = 0, notChecked = 0): string => {
  let t = '## A. Checklist\n\n';
  for (let n = 1; n <= 10; n++) {
    if (n === skip) continue;
    t += n === notChecked ? `${n}. not checked — no time\n` : `${n}. checked — ${n % 2 ? 'nothing missing' : `found: G${Math.ceil(n / 4)}`}\n`;
    if (n === twice) t += `${n}. checked — again\n`;
  }
  return `${t}\n## B. Findings\n\n### G1 — high — a gap${who}\n\nsrc/a.ts:3\n\n### G2 — low — another\n\nOPINION\n`;
};
const REVIEW = (extra = '', body = ten()): string => `draft: ${'a'.repeat(64)}\nreviewer: codex\ndate: 2026-12-07\n${extra}\n${body}`;

test('gapReviewProblem: what does not count', () => {
  const d = tmp();
  const f = path.join(d, '07-GAP-REVIEW.md');
  assert.match(gapReviewProblem(f) ?? '', /no 07-GAP-REVIEW.md/, 'no file IS a problem');
  write(f, '');
  assert.match(gapReviewProblem(f) ?? '', /empty/);
  write(f, '  \n\n');
  assert.match(gapReviewProblem(f) ?? '', /empty/);
  write(f, REVIEW('', `You've hit your usage limit. Try again at 3 PM.\n`));
  assert.match(gapReviewProblem(f) ?? '', /usage limit/);
  write(f, REVIEW('', ten() + '\nYou’ve hit your usage limit.\n'));
  assert.match(gapReviewProblem(f) ?? '', /usage limit/, 'a usage-limit message anywhere');
  write(f, REVIEW('', ten('', 4)));
  assert.match(gapReviewProblem(f) ?? '', /checklist line 4 is missing/);
  write(f, REVIEW('', ten('', 0, 6)));
  assert.match(gapReviewProblem(f) ?? '', /checklist line 6 is there 2 times/);
  write(f, REVIEW('', ten('', 0, 0, 3)));
  assert.match(gapReviewProblem(f) ?? '', /line 3 does not say checked/);
  write(f, REVIEW('', ten().replace('## A. Checklist', '## Checklist')));
  assert.match(gapReviewProblem(f) ?? '', /no "## A. Checklist"/);
  write(f, `reviewer: codex\ndate: 2026-12-07\n\n${ten()}`);
  assert.match(gapReviewProblem(f) ?? '', /no draft: line/);
  write(f, REVIEW());
  assert.equal(gapReviewProblem(f), null, 'a complete review counts');
  write(f, REVIEW().replace(/\n/g, '\r\n'));
  assert.equal(gapReviewProblem(f), null, 'CRLF counts too');
});

test('gapReviewProblem: a same-ai: yes header line changes nothing; Claude\'s limit line is a limit', () => {
  const d = tmp();
  const f = path.join(d, '07-GAP-REVIEW.md');
  write(f, REVIEW('same-ai: yes\n'));
  assert.equal(gapReviewProblem(f), null, 'the line does not change whether the file counts');
  const r = gapReviewParse(REVIEW('same-ai: yes\nsecond: none — one is enough\n'));
  assert.equal(r.header.get('same-ai'), 'yes', 'it is a header line');
  assert.equal(r.header.get('second'), 'none — one is enough', 'a header line after it is still read');
  assert.equal(r.parts[0]?.text.includes('same-ai'), false, 'it is not part of the review');
  assert.equal(gapReviewParse(REVIEW('same-ai: yes\n')).parts[0]?.findings.length, gapReviewParse(REVIEW()).parts[0]?.findings.length);
  write(f, REVIEW('', `You've hit your 5-hour limit · resets 4:20am (Africa/Cairo)\n`));
  assert.match(gapReviewProblem(f) ?? '', /usage limit/, 'Claude Code\'s limit line');
  assert.ok(GAP_USAGE_LIMIT_RE.test('You’ve hit your usage limit. Try again at 3 PM.'), 'Codex\'s, as before');
});

test('gapReviewProblem: the second review', () => {
  const d = tmp();
  const f = path.join(d, '07-GAP-REVIEW.md');
  write(f, REVIEW('second: claude helper\n'));
  assert.match(gapReviewProblem(f) ?? '', /no "## Second review" part/, 'a second: line that names a reviewer, no second part');
  write(f, `${REVIEW('second: claude helper\n')}\n## Second review — claude helper\n\n${ten('', 9)}`);
  assert.match(gapReviewProblem(f) ?? '', /second review: checklist line 9 is missing/, 'a second part that lacks a number');
  write(f, `${REVIEW('second: claude helper\n')}\n## Second review — claude helper\n\n${ten()}`);
  assert.equal(gapReviewProblem(f), null, 'both parts complete');
  write(f, REVIEW('second: none — the first review was a fallback\n'));
  assert.equal(gapReviewProblem(f), null, 'second: none — <why> counts');
  write(f, REVIEW('second: none\n'));
  assert.match(gapReviewProblem(f) ?? '', /needs a reason/);
  write(f, `${REVIEW()}\n## Answers\n\n- G1: real — fixed\n`);
  assert.equal(gapReviewProblem(f), null, 'answers do not change whether it counts');
});

// ── sources, the switches ───────────────────────────────────────────────────

/** a repo on develop with the knowledge base committed (or not), and a phase worktree branched after */
function seededRepo(opts: { seed?: boolean; conf?: string } = {}): { main: string; wt: string; pd: string } {
  const main = repo(undefined, opts.conf);
  write(path.join(main, '.planning', 'ROADMAP.md'), '# Roadmap\n');
  if (opts.seed !== false) write(path.join(main, '.planning', 'domain', 'INDEX.md'), '# Index\n- approval.md — approvals\n');
  commitAll(main, 'seed');
  const wt = path.join(path.dirname(main), 'wt7');
  G(main, 'worktree', 'add', '-q', '-b', 'phase-7-thing', wt);
  const pd = path.join(wt, '.planning', 'phases', '07-thing');
  mkdirSync(pd, { recursive: true });
  return { main, wt, pd };
}

test('domainSeeded / domainOn', () => {
  const s = seededRepo();
  assert.equal(domainSeeded(s.main), true);
  assert.equal(domainOn(s.wt), true);
  const n = seededRepo({ seed: false });
  assert.equal(domainSeeded(n.main), false);
  write(path.join(n.main, '.planning', 'domain', 'INDEX.md'), '# dirty\n');
  assert.equal(domainSeeded(n.main), false, 'an uncommitted INDEX.md does not count');
  assert.equal(domainOn(n.wt), false);
  commitAll(n.main, 'seed later');
  assert.equal(domainSeeded(n.main), true);
  assert.equal(domainOn(n.wt), false, 'a worktree branched before the seed is not on');
  const off = seededRepo({ conf: 'study = off\n' });
  assert.equal(domainSeeded(off.main), true);
  assert.equal(domainOn(off.wt), false, 'study = off in the MAIN checkout');
});

test('domainSources: kinds, the main-checkout fallback for an ignored folder', () => {
  const s = seededRepo();
  write(path.join(s.main, '.gitignore'), 'docs/ref/\n');
  write(path.join(s.main, 'docs', 'ref', 'a.png'), 'x');
  write(
    path.join(s.wt, '.planning', 'domain', 'SOURCES.md'),
    '# Sources\n\n- docs/ref/ — the reference screens\n- https://fra.gov.eg/ — the regulator\n- ~/x/y — home\n- /nowhere/z — abs\n- gone/ — missing\nprose\n',
  );
  const src = domainSources(s.wt);
  assert.equal(src.length, 5);
  assert.equal(src[0]?.resolved, path.join(s.main, 'docs/ref/'), 'not in the worktree → the main checkout');
  assert.equal(src[0]?.exists, true);
  assert.equal(src[0]?.what, 'the reference screens');
  assert.equal(src[1]?.kind, 'url');
  assert.equal(src[1]?.exists, null);
  assert.equal(src[2]?.resolved, path.join(process.env.HOME ?? '', 'x/y'));
  assert.equal(src[3]?.resolved, '/nowhere/z');
  assert.equal(src[4]?.exists, false);
  assert.equal(src[4]?.resolved, path.join(s.wt, 'gone/'));
});

// ── the gate: one fixture per row ───────────────────────────────────────────

const BRIEF = (level: string, reason = ''): string => `level: ${level}\n${reason !== '' ? `reason: ${reason}\n` : ''}\n## The ask\n\nDo the thing.\n`;
const step = (s: { wt: string; pd: string }): string => {
  const g = domainGate(s.wt, s.pd, '07');
  return `${g.row}:${g.step}`;
};
const put = (s: { pd: string }, name: string, text = 'x\n'): string => write(path.join(s.pd, `07-${name}`), text);
const answered = (n = 2): string => `\n## Answers\n\n${Array.from({ length: n }, (_, i) => `- G${i + 1}: real — fixed\n`).join('')}`;
const approveFile = (s: { pd: string }, specText: string): void => {
  put(s, 'SPEC-APPROVAL.md', `spec: ${domainHash(specText)}\nsheet: x\nreview: y\ndate: 2026-12-07\n`);
};

test('gate rows 0–3', () => {
  const n = seededRepo({ seed: false });
  assert.equal(step(n), '0:', 'row 0: not on');
  const s = seededRepo();
  assert.equal(step(s), '2:study', 'row 2: no briefing');
  assert.deepEqual(domainGate(s.wt, s.pd, '07').rest, ['study', 'draft', 'gap-review', 'approve', 'keep'], '--all: every step to come');
  put(s, 'CONTEXT.md');
  assert.equal(step(s), '1:', 'row 1: no briefing, discuss started (CONTEXT)');
  const s2 = seededRepo();
  put(s2, 'DISCUSS-CHECKPOINT.json', '{}');
  assert.equal(step(s2), '1:', 'row 1: a discuss checkpoint');
  const s3 = seededRepo();
  put(s3, '01-PLAN.md');
  assert.equal(step(s3), '1:', 'row 1: a PLAN');
  const s4 = seededRepo();
  put(s4, 'BRIEFING.md', BRIEF('skip', 'a typo fix'));
  assert.equal(step(s4), '3:', 'row 3: level skip');
  assert.deepEqual(domainGate(s4.wt, s4.pd, '07').rest, []);
  put(s4, 'CONTEXT.md');
  assert.equal(step(s4), '3:', 'skip: no keep either');
  const s5 = seededRepo();
  put(s5, 'BRIEFING.md', BRIEF('skip'));
  assert.equal(step(s5), '2:study', 'a skip with no reason is no briefing');
  put(s5, 'BRIEFING.md', 'no level here\n');
  assert.equal(step(s5), '2:study', 'no level: line');
  assert.match(domainGate(s5.wt, s5.pd, '07').why, /no level: line/);
  // the study spoilt or gone after the yes: a changed SPEC still needs a new yes
  const s6 = seededRepo();
  approveFile(s6, 'agreed\n');
  put(s6, 'SPEC.md', 'agreed\n');
  put(s6, 'CONTEXT.md');
  put(s6, 'BRIEFING.md', 'level: target\n');
  assert.equal(step(s6), '1:', 'the SPEC as agreed: never pulled back');
  put(s6, 'SPEC.md', 'something else\n');
  assert.equal(step(s6), '5:approve');
  rmSync(path.join(s6.pd, '07-BRIEFING.md'));
  assert.equal(step(s6), '5:approve', 'no study at all');
});

test('gate rows 8–10: draft, gap-review, approve', () => {
  const s = seededRepo();
  put(s, 'BRIEFING.md', BRIEF('targeted'));
  assert.equal(step(s), '8:draft', 'row 8');
  put(s, 'REQS-DRAFT.md', 'the draft\n');
  assert.equal(step(s), '9:gap-review', 'row 9: no review');
  put(s, 'GAP-REVIEW.md', REVIEW('', ten('', 3)));
  assert.equal(step(s), '9:gap-review', 'row 9: a review that does not count');
  put(s, 'GAP-REVIEW.md', REVIEW());
  assert.equal(step(s), '9:gap-review', 'row 9: findings without answers');
  assert.match(domainGate(s.wt, s.pd, '07').why, /G1, G2/);
  put(s, 'GAP-REVIEW.md', REVIEW() + answered(1));
  assert.match(domainGate(s.wt, s.pd, '07').why, /G2$/);
  put(s, 'GAP-REVIEW.md', `${REVIEW()}\n## Answers\n\n- G1: wrong — no such rule\n- G2: same as G1\n`);
  assert.equal(step(s), '10:approve', 'row 10: counting review, every finding answered');
  assert.deepEqual(domainGate(s.wt, s.pd, '07').rest, ['approve', 'keep']);
  put(s, 'CONTEXT.md');
  assert.equal(step(s), '10:approve', 'a draft still waits even when discuss started');
});

test('gate row 9: a real or partly answer needs a draft that changed since the review', () => {
  const s = seededRepo();
  put(s, 'BRIEFING.md', BRIEF('targeted'));
  put(s, 'REQS-DRAFT.md', 'the draft\n');
  const reviewed = (answers: string): string => `draft: ${domainHash('the draft\n')}\nreviewer: codex\ndate: 2026-12-07\n\n${ten()}\n## Answers\n\n${answers}`;
  put(s, 'GAP-REVIEW.md', reviewed('- G1: real — fixed\n- G2: wrong — no such rule\n'));
  assert.equal(step(s), '9:gap-review', 'G1 real, the draft as reviewed');
  assert.equal(domainGate(s.wt, s.pd, '07').why, 'G1 is answered real or partly, but 07-REQS-DRAFT.md is unchanged since the review: fix the draft, or answer wrong — <why>');
  assert.equal(domainGate(s.wt, s.pd, '07').reviewCounts, true, 'the review counts: no run= again');
  put(s, 'GAP-REVIEW.md', reviewed('- G1: partly — fixed\n- G2: real — fixed\n'));
  assert.match(domainGate(s.wt, s.pd, '07').why, /^G1, G2 are answered real or partly/);
  put(s, 'REQS-DRAFT.md', 'the draft\r\n');
  assert.equal(step(s), '9:gap-review', 'CRLF is the same draft');
  put(s, 'REQS-DRAFT.md', 'the draft\nfixed after G1\n');
  assert.equal(step(s), '10:approve', 'the draft changed → approve');
  put(s, 'REQS-DRAFT.md', 'the draft\n');
  put(s, 'GAP-REVIEW.md', reviewed('- G1: wrong — no such rule\n- G2: same as G1\n'));
  assert.equal(step(s), '10:approve', 'every answer wrong (or the same): the draft may stay as reviewed');
  put(s, 'GAP-REVIEW.md', reviewed('- G1: real — fixed\n'));
  assert.match(domainGate(s.wt, s.pd, '07').why, /without an answer line.*G2/, 'unanswered findings come first');
  // after the yes there is no draft: the check never runs
  rmSync(path.join(s.pd, '07-REQS-DRAFT.md'));
  put(s, 'SPEC.md', 'the draft\n');
  approveFile(s, 'the draft\n');
  put(s, 'GAP-REVIEW.md', reviewed('- G1: real — fixed\n- G2: real — fixed\n'));
  assert.equal(step(s), '12:', 'an approved phase is not touched');
});

test('gate row 9 on a full phase: the second review', () => {
  const s = seededRepo();
  put(s, 'BRIEFING.md', BRIEF('full'));
  put(s, 'REQS-DRAFT.md', 'd\n');
  put(s, 'GAP-REVIEW.md', REVIEW() + answered());
  const g = domainGate(s.wt, s.pd, '07');
  assert.equal(`${g.row}:${g.step}`, '9:gap-review', 'one review, no second: line');
  assert.equal(g.needSecond, true);
  put(s, 'GAP-REVIEW.md', REVIEW('second: none — the user said one is enough\n') + answered());
  assert.equal(step(s), '10:approve', 'second: none — <why>');
  put(s, 'GAP-REVIEW.md', `${REVIEW('second: claude helper\n')}\n## Second review — claude helper\n\n${ten().replace(/G1/g, 'G3').replace(/G2/g, 'G4')}${answered(3)}`);
  assert.match(domainGate(s.wt, s.pd, '07').why, /G4/, 'the second review\'s findings need answers too');
  put(s, 'GAP-REVIEW.md', `${REVIEW('second: claude helper\n')}\n## Second review — claude helper\n\n${ten().replace(/G1/g, 'G3').replace(/G2/g, 'G4')}${answered(4)}`);
  assert.equal(step(s), '10:approve');
  const l = seededRepo();
  put(l, 'BRIEFING.md', BRIEF('light'));
  put(l, 'REQS-DRAFT.md', 'd\n');
  put(l, 'GAP-REVIEW.md', REVIEW() + answered());
  assert.equal(step(l), '10:approve', 'a light phase never asks for a second');
});

test('gate rows 4–7 and 11–12: approval, SPEC, keep', () => {
  const s = seededRepo();
  put(s, 'BRIEFING.md', BRIEF('light'));
  const draftText = 'the draft\n';
  put(s, 'REQS-DRAFT.md', draftText);
  put(s, 'GAP-REVIEW.md', REVIEW() + answered());
  approveFile(s, draftText);
  assert.equal(step(s), '4:approve', 'row 4: approval file and draft, no SPEC');
  renameSync(path.join(s.pd, '07-REQS-DRAFT.md'), path.join(s.pd, '07-SPEC.md'));
  assert.equal(step(s), '12:', 'row 7: a SPEC with a matching approval, no CONTEXT → nothing now');
  assert.deepEqual(domainGate(s.wt, s.pd, '07').rest, ['keep'], 'keep is still to come');
  writeFileSync(path.join(s.pd, '07-SPEC.md'), 'changed\n');
  assert.equal(step(s), '5:approve', 'row 5: the SPEC changed after the approval');
  put(s, 'CONTEXT.md');
  assert.equal(step(s), '5:approve', 'row 5 even with a CONTEXT');
  put(s, '01-PLAN.md');
  assert.equal(step(s), '11:keep', 'row 6: a PLAN → never reopened; row 11: keep');
  put(s, 'DOMAIN.md', '- [decision·confirmed] a.b — x (s, 2026-01-01)\n- [decision·bad] a.c — y (s, 2026-01-01)\n');
  assert.equal(step(s), '11:keep', 'row 11: a malformed line keeps it open');
  assert.match(domainGate(s.wt, s.pd, '07').why, /07-DOMAIN.md:2/);
  put(s, 'DOMAIN.md', '');
  assert.equal(step(s), '11:keep', 'an empty DOMAIN.md says nothing');
  put(s, 'DOMAIN.md', 'nothing: no lasting fact in this phase\n');
  assert.equal(step(s), '12:', 'row 12');
  put(s, 'DOMAIN.md', '## Sources\n\n- docs/x/ — screens\n');
  assert.equal(step(s), '12:', 'a source alone is something to keep');
});

test('gate: an own SPEC, a draft after a study + CONTEXT, ignored files', () => {
  const s = seededRepo();
  put(s, 'BRIEFING.md', BRIEF('light'));
  put(s, 'SPEC.md', 'mine\n');
  assert.equal(step(s), '12:', 'row 7: an own SPEC (no approval, no draft)');
  put(s, 'CONTEXT.md');
  assert.equal(step(s), '11:keep');
  const c = seededRepo();
  put(c, 'BRIEFING.md', BRIEF('light'));
  put(c, 'CONTEXT.md');
  assert.equal(step(c), '11:keep', 'row 8 with a CONTEXT and no draft → keep');
  const i = seededRepo();
  write(path.join(i.wt, '.gitignore'), '*-BRIEFING.md\n*-DOMAIN.md\n');
  put(i, 'BRIEFING.md', BRIEF('light'));
  const g = domainGate(i.wt, i.pd, '07');
  assert.equal(`${g.row}:${g.step}`, '2:study', 'an ignored briefing closes no step');
  assert.match(g.why, /git-ignored/);
  write(path.join(i.wt, '.gitignore'), '*-DOMAIN.md\n');
  put(i, 'CONTEXT.md');
  put(i, 'DOMAIN.md', 'nothing: x\n');
  assert.equal(step(i), '11:keep', 'an ignored DOMAIN.md does not close keep');
  assert.match(domainGate(i.wt, i.pd, '07').why, /git-ignored/);
});

// ── the fold ────────────────────────────────────────────────────────────────

/** a seeded main checkout with phase files committed on it */
function foldRepo(): string {
  const main = repo();
  write(path.join(main, '.planning', 'domain', 'INDEX.md'), '# Index\n\n- approval.md — approvals (by hand)\n');
  write(path.join(main, '.planning', 'domain', 'SOURCES.md'), '# Sources\n\n- docs/ref/ — screens\n');
  write(path.join(main, '.planning', 'domain', 'approval.md'), `# approval\n\nHand-written prose.\n${OK}\n- [rule·not-confirmed] approval.ceiling — No ceiling. (web, 2026-01-01)\n`);
  commitAll(main, 'seed');
  return main;
}
const phaseFile = (main: string, n: string, text: string): void => {
  write(path.join(main, '.planning', 'phases', `${n}-x`, `${n}-DOMAIN.md`), text);
  commitAll(main, `phase ${n}`);
};
const topic = (main: string, t: string): string => read(path.join(main, '.planning', 'domain', `${t}.md`));

test('fold: add, twice = no change, same claim, confirmed beats not-confirmed, new topic, sources', () => {
  const main = foldRepo();
  phaseFile(
    main,
    '08',
    `# phase 8\n\n${OK.replace('holds the highest', 'holds  the HIGHEST').replace(/\.\s\(/, ' (')}\n- [rule·confirmed] approval.ceiling — No ceiling. (docs/ref/, 2026-02-01)\n- [decision·confirmed] desk.lookup — The desk searches for the member. (08-CONTEXT D-3, 2026-12-01)\n- [decision·bad] x.y — z (s, 2026-01-01)\n\n## Sources\n\n- docs/ref/ — screens again\n- https://fra.gov.eg/ — the regulator\n`,
  );
  const r = domainFold(main);
  assert.equal(r.ok, true, r.error);
  assert.deepEqual(r.files, ['.planning/phases/08-x/08-DOMAIN.md']);
  assert.equal(r.malformed.length, 1, 'a malformed line is skipped and reported');
  assert.match(r.malformed[0] ?? '', /08-DOMAIN.md:6/);
  assert.notEqual(r.commit, '');
  const ap = topic(main, 'approval');
  assert.equal(ap.split('\n').filter((l) => l.includes('approval.reserve-size')).length, 1, 'the same claim (spaces, case, full stop) adds nothing');
  assert.ok(ap.includes('- [rule·confirmed] approval.ceiling — No ceiling. (docs/ref/, 2026-02-01)'), 'a confirmed line replaces a not-confirmed one');
  assert.ok(!ap.includes('(web, 2026-01-01)'));
  assert.ok(ap.includes('Hand-written prose.'), 'prose stays');
  assert.match(topic(main, 'desk'), /desk\.lookup/, 'a new topic gets its file');
  const idx = read(path.join(main, '.planning', 'domain', 'INDEX.md'));
  assert.ok(idx.includes('- approval.md — approvals (by hand)'), 'hand-written INDEX lines stay');
  assert.equal(idx.split('\n').filter((l) => l.startsWith('- desk.md')).length, 1, 'one new INDEX line');
  const src = read(path.join(main, '.planning', 'domain', 'SOURCES.md'));
  assert.equal(src.split('\n').filter((l) => l.startsWith('- docs/ref/')).length, 1, 'a source already listed is not added again');
  assert.ok(src.includes('- https://fra.gov.eg/ — the regulator'));
  assert.match(read(path.join(main, '.planning', 'domain', 'FOLDED')), /^[0-9a-f]{64} {2}\.planning\/phases\/08-x\/08-DOMAIN\.md$/m);
  assert.equal(sh(main, 'git', ['status', '--porcelain']), '', 'everything committed');
  assert.equal(sh(main, 'git', ['show', '--name-only', '--format=', 'HEAD']).split('\n').every((l) => l === '' || l.startsWith('.planning/domain/')), true, 'the commit holds .planning/domain only');
  const head = sh(main, 'git', ['rev-parse', 'HEAD']);
  const again = domainFold(main);
  assert.equal(again.files.length, 0, 'twice = no change');
  assert.equal(sh(main, 'git', ['rev-parse', 'HEAD']), head, 'no second commit');
});

test('fold: replaces, a clash, a third claim, resolve, a fold after resolve', () => {
  const main = foldRepo();
  phaseFile(main, '09', '- [decision·confirmed] approval.reserve-size — An open approval holds the lowest price. (09-CONTEXT D-1, 2026-12-02; replaces: 19.2-CONTEXT D-16)\n');
  let r = domainFold(main);
  assert.equal(r.ok, true, r.error);
  let ap = topic(main, 'approval');
  assert.ok(ap.includes('- [decision·replaced] approval.reserve-size — An open approval holds the highest'), 'replaces: → the old line is replaced');
  assert.ok(ap.includes('- [decision·confirmed] approval.reserve-size — An open approval holds the lowest'));
  assert.deepEqual(r.clashes, []);
  phaseFile(main, '10', '- [decision·confirmed] approval.reserve-size — An open approval holds nothing. (10-CONTEXT D-2, 2026-12-03)\n');
  r = domainFold(main);
  assert.deepEqual(r.clashes, ['approval.reserve-size'], 'another claim, no replaces: → a clash');
  ap = topic(main, 'approval');
  assert.equal(ap.split('\n').filter((l) => l.startsWith('- [decision·disputed] approval.reserve-size')).length, 2, 'both become disputed');
  assert.ok(ap.includes('- [decision·replaced] approval.reserve-size — An open approval holds the highest'), 'a replaced line is history, not matched');
  phaseFile(main, '11', '- [decision·confirmed] approval.reserve-size — An open approval holds half. (11-CONTEXT D-1, 2026-12-04)\n');
  r = domainFold(main);
  assert.deepEqual(r.clashes, ['approval.reserve-size'], 'a third claim');
  ap = topic(main, 'approval');
  assert.equal(ap.split('\n').filter((l) => l.startsWith('- [decision·disputed] approval.reserve-size')).length, 3, 'three disputed');
  const res = domainResolveWrite(main, 'approval.reserve-size', 2);
  assert.equal(res.ok, true, res.error);
  ap = topic(main, 'approval');
  assert.ok(ap.includes('- [decision·confirmed] approval.reserve-size — An open approval holds nothing.'), 'the kept decision is confirmed');
  assert.equal(ap.split('\n').filter((l) => l.startsWith('- [decision·replaced] approval.reserve-size')).length, 3);
  commitAll(main, 'resolve');
  r = domainFold(main);
  assert.equal(r.files.length, 0, 'a fold after resolve does not bring the clash back');
  assert.equal(topic(main, 'approval').split('\n').filter((l) => l.includes('·disputed]')).length, 0);
  assert.equal(domainResolveWrite(main, 'approval.reserve-size', 1).ok, false, 'nothing disputed any more');
});

test('fold: resolve keeps a rule as not-confirmed', () => {
  const main = foldRepo();
  phaseFile(main, '08', '- [rule·confirmed] approval.ceiling — A ceiling of 5000. (docs/ref/, 2026-02-01)\n');
  assert.deepEqual(domainFold(main).clashes, ['approval.ceiling']);
  assert.equal(domainResolveWrite(main, 'approval.ceiling', 2).ok, true);
  assert.ok(topic(main, 'approval').includes('- [rule·not-confirmed] approval.ceiling — A ceiling of 5000.'), 'a rule is not confirmed by the owner\'s choice');
});

test('fold: a failed write or commit puts the folder back', () => {
  const main = foldRepo();
  phaseFile(main, '08', '- [decision·confirmed] desk.lookup — The desk searches for the member. (08-CONTEXT D-3, 2026-12-01)\n');
  const head = sh(main, 'git', ['rev-parse', 'HEAD']);
  for (const failAt of ['write', 'commit'] as const) {
    const r = domainFold(main, { failAt });
    assert.equal(r.ok, false, failAt);
    assert.equal(r.commit, '');
    assert.equal(sh(main, 'git', ['status', '--porcelain', '--untracked-files=all']), '', `${failAt}: the folder is as HEAD has it`);
    assert.equal(sh(main, 'git', ['rev-parse', 'HEAD']), head);
    assert.equal(domainUnfolded(main).length, 1, `${failAt}: the phase file stays unfolded`);
  }
  if (!WIN) {
    // a real failed commit: a pre-commit hook that refuses
    const hook = path.join(main, '.git', 'hooks', 'pre-commit');
    write(hook, '#!/bin/sh\nexit 1\n');
    chmodSync(hook, 0o755);
    const r = domainFold(main);
    assert.equal(r.ok, false);
    assert.match(r.error, /commit failed/);
    assert.equal(sh(main, 'git', ['status', '--porcelain', '--untracked-files=all']), '');
  }
  const d = foldRepo();
  phaseFile(d, '08', '- [decision·confirmed] desk.lookup — x (s, 2026-12-01)\n');
  write(path.join(d, '.planning', 'domain', 'approval.md'), 'edited by hand\n');
  const r = domainFold(d);
  assert.equal(r.ok, false, 'uncommitted changes in .planning/domain: no fold');
  assert.equal(read(path.join(d, '.planning', 'domain', 'approval.md')), 'edited by hand\n', 'and nothing of them is lost');
});

test('fold: archived milestone phases and a staged file of the user', () => {
  const main = foldRepo();
  write(path.join(main, '.planning', 'milestones', 'v1-phases', '03-old', '03-DOMAIN.md'), '- [code·confirmed] code.x — y (src/a.ts:1, 2026-01-01)\n');
  commitAll(main, 'archive');
  write(path.join(main, 'notes.txt'), 'staged\n');
  G(main, 'add', 'notes.txt');
  const r = domainFold(main);
  assert.equal(r.ok, true, r.error);
  assert.deepEqual(r.files, ['.planning/milestones/v1-phases/03-old/03-DOMAIN.md']);
  assert.equal(sh(main, 'git', ['diff', '--cached', '--name-only']).trim(), 'notes.txt', 'what the user staged stays staged');
});

test('independent gap review keeps routine defaults out of owner decisions', () => {
  const text = reviewBrief({ n: '7', relPd: '.planning/phases/07-x', p: '07', index: false, sources: [], ticket: false });
  assert.match(text, /routine engineering or UX choices.*owner decisions/);
});

test('the gap reviewer\'s brief: the ask is <P>-BRIEF.md and/or <P>-TICKET.md when there, else the roadmap row', () => {
  const b = { n: '7', relPd: '.planning/phases/07-x', p: '07', index: false, sources: [] };
  assert.ok(reviewBrief({ ...b, ticket: false }).includes('- the ask: the phase 7 row of .planning/ROADMAP.md (and "## The ask" if the draft quotes it)'));
  assert.ok(reviewBrief({ ...b, ticket: true }).includes('- the ask: .planning/phases/07-x/07-TICKET.md, and the phase 7 row of .planning/ROADMAP.md'), 'a phase from before');
  assert.ok(reviewBrief({ ...b, ticket: false, brief: true }).includes('- the ask: .planning/phases/07-x/07-BRIEF.md, and the phase 7 row of .planning/ROADMAP.md'), 'the agreed brief');
  assert.ok(reviewBrief({ ...b, ticket: true, brief: true }).includes('- the ask: .planning/phases/07-x/07-BRIEF.md, .planning/phases/07-x/07-TICKET.md, and the phase 7 row'), 'both');
  const text = reviewBrief({ ...b, ticket: false });
  assert.match(text, /relevant comparators the owner named or the project recorded/);
  assert.match(text, /question presented before the\s+evidence and recommended default/);
});

// ── the worked examples of a SPEC (EX-<n>) ──────────────────────────────────

const EX_SPEC = `# Phase 7 requirements

## Rule trace

- EX-1: Sara cancels 3 days before; the €50 deposit is refunded — not: the deposit is kept
- **EX-2**: Omar cancels on the day; nothing is refunded
- EX-10 — a late cancel by the desk is free for the patient
- [decision·confirmed] approval.x — a fact line, never an example (s, 2026-12-01)
| EX-3 | a table row | the check |
- EX-1: the same id again counts once

\`\`\`
- EX-4: inside a fence, not an example
\`\`\`
Prose that mentions EX-5 is not an example line.
`;

test('specExamples: ids, text, the shapes read, a fence and prose ignored, a repeat counted once', () => {
  const ex = specExamples(EX_SPEC);
  assert.deepEqual(ex.map((e) => e.id), ['EX-1', 'EX-2', 'EX-10', 'EX-3']);
  assert.equal(ex[0]?.text, 'Sara cancels 3 days before; the €50 deposit is refunded — not: the deposit is kept');
  assert.equal(ex[1]?.text, 'Omar cancels on the day; nothing is refunded');
  assert.equal(ex[2]?.text, 'a late cancel by the desk is free for the patient');
  assert.equal(ex[3]?.text, 'a table row — the check');
  assert.equal(ex[0]?.lineNo, 5);
  assert.deepEqual(specExamples(EX_SPEC.replace(/\n/g, '\r\n')).map((e) => e.id), ['EX-1', 'EX-2', 'EX-10', 'EX-3'], 'CRLF');
  assert.deepEqual(specExamples('# Requirements\n\n1. **Hold**: the reserve is held.\n- [ ] it works\n'), [], 'a SPEC from before: no ids');
  assert.equal(domainFacts(EX_SPEC).malformed.length, 0, 'the fact parser ignores example lines');
});

test('exampleIdRe: a whole word (EX-1 is not EX-10, EX-1a or TEX-1)', () => {
  const re = exampleIdRe('EX-1');
  for (const t of ['EX-1', 'proves EX-1.', '(EX-1)', 'EX-1, EX-2', '  - EX-1', 'it("EX-1 refunds")', 'EX-1:']) assert.ok(re.test(t), t);
  for (const t of ['EX-10', 'EX-1a', 'TEX-1', 'ex-1', 'EX-12 only', 'EX_1']) assert.ok(!re.test(t), t);
});

test('exampleCoverage: a plan, a test file (tracked and untracked), a VALIDATION line, none; ignored and .planning/ files never count', () => {
  const r = repo();
  const pd = path.join(r, '.planning', 'phases', '07-x');
  const cov0 = exampleCoverage(r, pd, '07');
  assert.deepEqual(cov0, { examples: [], executed: false, noPlan: [], noTest: [], mismatches: [], planMismatches: [], mismatchFile: new Map() }, 'no SPEC: nothing');
  write(path.join(pd, '07-SPEC.md'), '# Requirements\n\n1. A thing works.\n');
  assert.equal(exampleCoverage(r, pd, '07').examples.length, 0, 'a SPEC with no id: nothing');
  write(path.join(pd, '07-SPEC.md'), '## Rule trace\n\n- EX-1: refund — not: keep\n- EX-2: no refund on the day\n- EX-10: desk cancel is free\n- EX-3: a reminder\n');
  let c = exampleCoverage(r, pd, '07');
  assert.deepEqual(c.noPlan, ['EX-1', 'EX-2', 'EX-10', 'EX-3']);
  assert.deepEqual(c.noTest, ['EX-1', 'EX-2', 'EX-10', 'EX-3']);
  assert.equal(c.executed, false);
  write(path.join(pd, '07-01-PLAN.md'), '---\nrequirements: [EX-10]\n---\n\nTask 1 builds EX-1 (expects: the deposit is refunded).\n');
  write(path.join(pd, '07-02-PLAN.md'), 'Task: EX-2 and EX-1.\n');
  write(path.join(r, 'tests', 'refund.test.ts'), "it('EX-1: refunds the deposit', () => {});\n");
  commitAll(r, 'plans + a test');
  write(path.join(r, 'tests', 'late.test.ts'), "it('EX-10 free', () => {});\n");
  write(path.join(r, 'README.md'), 'TODO: write tests for EX-3.\n');
  write(path.join(r, 'src', 'reminder.ts'), '// Implements EX-3.\n');
  write(path.join(r, 'tests', 'reminder.test.ts'), "it.todo('EX-3 reminder');\n");
  write(path.join(r, 'tests', 'fixtures', 'reminders.ts'), "export const reference = 'EX-3';\n");
  write(path.join(r, '.gitignore'), 'ignored/\n');
  write(path.join(r, 'ignored', 'x.test.ts'), 'EX-2\n');
  write(path.join(pd, '07-VALIDATION.md'), [
    '---', 'nyquist_compliant: true', '---', '',
    '- EX-2: waiting for manual validation',
    '- EX-2: checked by hand by Mohamed, 2026-12-12',
    '- [ ] EX-3: checked by hand by Sara',
    '- EX-3: pending manual verification',
    '- EX-3: checked by hand by TBD',
    '```', '- EX-3: checked by hand by Sara', '```', '',
  ].join('\n'));
  c = exampleCoverage(r, pd, '07');
  const by = Object.fromEntries(c.examples.map((e) => [e.id, e]));
  assert.deepEqual(by['EX-1']?.plans, ['07-01', '07-02'], 'any occurrence in a plan counts');
  assert.deepEqual(by['EX-10']?.plans, ['07-01'], 'the frontmatter counts; EX-1 is not EX-10');
  assert.deepEqual(by['EX-3']?.plans, []);
  assert.deepEqual(by['EX-1']?.tests, ['tests/refund.test.ts'], 'tracked; EX-10 in late.test.ts is not EX-1');
  assert.deepEqual(by['EX-10']?.tests, ['tests/late.test.ts'], 'untracked, not ignored');
  assert.deepEqual(by['EX-2']?.tests, [], 'an ignored file and the plans (.planning/) are no test');
  assert.equal(by['EX-2']?.byHand, '- EX-2: checked by hand by Mohamed, 2026-12-12');
  assert.deepEqual(by['EX-3']?.tests, [], 'docs, implementation, test fixtures and TODOs do not count');
  assert.equal(by['EX-3']?.byHand, '', 'an uncompleted check and an example in a fence do not count');
  assert.deepEqual(c.noPlan, ['EX-3']);
  assert.deepEqual(c.noTest, ['EX-3']);
  assert.deepEqual(c.planMismatches, [], 'legacy plan references still count');
  assert.deepEqual(c.mismatches, [], 'legacy test references still count');
  assert.equal(c.executed, false);
  write(path.join(pd, '07-01-SUMMARY.md'), 'done\n');
  assert.equal(exampleCoverage(r, pd, '07').executed, true, 'a SUMMARY: the build started');
  write(path.join(r, '.gsd.conf'), 'example_test_files = scenarios/**/*.yaml, checks/check.sql\n');
  write(path.join(r, 'scenarios', 'receipts', 'reminder.yaml'), 'case: EX-3\n');
  assert.deepEqual(exampleCoverage(r, pd, '07').examples.find((e) => e.id === 'EX-3')?.tests, ['scenarios/receipts/reminder.yaml']);
  write(path.join(pd, '07-VALIDATION.md'), '- [x] EX-2: checked by hand by Mohamed\n');
  assert.equal(exampleCoverage(r, pd, '07').examples.find((e) => e.id === 'EX-2')?.byHand, '- [x] EX-2: checked by hand by Mohamed');
});

test('exampleCoverage: compares money outputs in plans and ignores rejected alternatives', () => {
  const r = repo();
  const pd = path.join(r, '.planning', 'phases', '07-x');
  const plan = path.join(pd, '07-01-PLAN.md');
  write(path.join(pd, '07-SPEC.md'), '- EX-1: $12 / 3 → $4.00 each and $0.00 extra — not: $12 each\n');
  write(plan, '- EX-1: $12 / 3 => 1,200 cents/share\n');
  let coverage = exampleCoverage(r, pd, '07');
  assert.deepEqual(coverage.noPlan, []);
  assert.equal(coverage.planMismatches.length, 1);
  assert.match(coverage.planMismatches[0]!, /EX-1\b/);
  assert.match(coverage.mismatchFile.get(coverage.planMismatches[0]!) ?? '', /^07-01-PLAN\.md$/, 'which plan says it, as data');

  write(plan, '- EX-1: $12 / 3 => 400 cents per person — not: 1,200 cents/share\n');
  coverage = exampleCoverage(r, pd, '07');
  assert.deepEqual(coverage.planMismatches, []);

  write(path.join(pd, '07-SPEC.md'), [
    '- EX-1: before and after correction → $4.00 each then $5.00 each',
  ].join('\n'));
  write(plan, 'EX-1 → 900 cents/share');
  assert.deepEqual(exampleCoverage(r, pd, '07').planMismatches, [], 'successive outcomes are ambiguous');
});

test('exampleCoverage: compares explicit expectations by phase, example ID and unit', () => {
  const r = repo();
  const pd = path.join(r, '.planning', 'phases', '07-x');
  const testFile = path.join(r, 'tests', 'timeout.test.ts');
  write(path.join(pd, '07-SPEC.md'), [
    '- EX-2: timeout [expect duration = 5 ms]',
    '- EX-3: attempts [expect retries = 2]',
  ].join('\n'));
  write(path.join(r, '.planning', 'phases', '08-y', '08-SPEC.md'), '- EX-2: timeout [expect duration = 10 ms]\n');
  write(path.join(pd, '07-01-PLAN.md'), [
    '- EX-3 [expect retries = 2], EX-2 [expect duration = 5 ms]',
  ].join('\n'));
  write(testFile, [
    "it('08/EX-2 [expect duration = 10 ms]', () => {});",
    "it('EX-3 [expect retries = 2], 07/EX-2 [expect duration = 5 s]', () => {});",
  ].join('\n'));
  let coverage = exampleCoverage(r, pd, '07');
  assert.deepEqual(coverage.noTest, []);
  assert.deepEqual(coverage.planMismatches, []);
  assert.equal(coverage.mismatches.length, 1);
  assert.match(coverage.mismatches[0]!, /EX-2\b/);

  write(testFile, [
    "it('08/EX-2 [expect duration = 10 ms]', () => {});",
    "it('EX-3 [expect retries = 2], 07/EX-2 [expect duration = 5 ms]', () => {});",
  ].join('\n'));
  coverage = exampleCoverage(r, pd, '07');
  assert.deepEqual(coverage.mismatches, []);
  write(testFile, "it('08/EX-2 [expect duration = 10 ms]', () => {});");
  assert.ok(exampleCoverage(r, pd, '07').noTest.includes('EX-2'), 'another phase cannot supply test evidence');
});

test('exampleCoverage: compares the annotated numeric literal used by a test assertion', () => {
  const r = repo();
  const pd = path.join(r, '.planning', 'phases', '07-x');
  write(path.join(pd, '07-SPEC.md'), '- EX-1: split $12 by 3 → $4.00 each');
  const file = path.join(r, 'tests', 'calculator.test.ts');
  write(file, 'assert.equal(share, 1200 /* 07/EX-1 expect share in cents */);');
  const coverage = exampleCoverage(r, pd, '07');
  assert.match(coverage.mismatches.join(' '), /expected \$4.00 each, found 1200 cents/);
  write(file, 'assert.equal(share, 400 /* 07/EX-1 expect share in cents */);');
  assert.deepEqual(exampleCoverage(r, pd, '07').mismatches, []);
});
