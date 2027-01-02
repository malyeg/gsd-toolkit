// gsdt-domain, gsdt-reqs and gsdt-accept, black box (docs/plan-gsdt-domain.md §2, §6, §7, §11;
// docs/plan-acceptance.md): the gap review with stub reviewers, the second review, the approval,
// the place checks, the seed; the owner test with a stub reviewer and a stub walk.
// Run: node --test tests/node/domain.test.ts
import { readdirSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { uiInputsState } from '../../src/ui.ts';
import { startServer, STUB_SANDBOX_JS } from './g4-env.ts';
import type { Server } from './g4-env.ts';
import {
  commit, exists, fails, fresh, git, gitOk, gitOut, gsdt, has, hasnt, is, ok, project, readLf, setStubDirs, stubNode, W, write,
} from './g3-helpers.ts';

const STUBS = path.join(W, 'stubs');
const LOG = path.join(W, 'review-log.json');
// The reviewers: record argv, cwd and stdin; answer by REVIEW_MODE.
// With ACCEPT_DIR set it is the owner test's reviewer: it answers by the brief it gets (the
// scenarios, the judging, the judging of the retry round), logs each call as a JSON line with the
// room's files, and ACCEPT_MODE bends the answers.
const REVIEWER_JS = (name: string): string => `${name === 'codex' ? STUB_SANDBOX_JS : ''}
const fs = require('fs');
const path = require('path');
const a = process.argv.slice(2);
const input = fs.readFileSync(0, 'utf8');
if (process.env.ACCEPT_DIR) {
  const D = process.env.ACCEPT_DIR;
  const list = (d, pre) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? list(path.join(d, e.name), pre + e.name + '/') : [pre + e.name]);
  const files = list(process.cwd(), '');
  const text = files.filter((f) => f.endsWith('.md')).map((f) => fs.readFileSync(path.join(process.cwd(), f), 'utf8')).join('\\n');
  const stage = input.includes('Write the test scenarios') ? 'tests' : input.includes('no retry now') ? 'judge2' : 'judge';
  const calls = fs.existsSync(path.join(D, 'log.jsonl')) ? fs.readFileSync(path.join(D, 'log.jsonl'), 'utf8').split('\\n').filter(Boolean).length : 0;
  fs.appendFileSync(path.join(D, 'log.jsonl'), JSON.stringify({ name: ${JSON.stringify(name)}, argv: a, cwd: process.cwd(), stage, files, text, input, secret: process.env.UAT_PASSWORD || '' }) + '\\n');
  const mode = process.env.ACCEPT_MODE || 'ok';
  let answer = fs.readFileSync(path.join(D, stage + '.md'), 'utf8');
  if (mode === 'limit') answer = "You've hit your usage limit. Try again at 3:00 PM.";
  if (mode === 'badonce' && calls === 0) answer = 'I think it is fine.';
  if (mode === 'badtwice' && stage === 'tests') answer = 'I think it is fine.';
  if (${JSON.stringify(name)} === 'codex') { const o = a[a.indexOf('-o') + 1]; fs.writeFileSync(o, answer); }
  else process.stdout.write(answer);
  process.exit(0);
}
fs.writeFileSync(process.env.REVIEW_LOG, JSON.stringify({ name: ${JSON.stringify(name)}, argv: a, cwd: process.cwd(), input, env: { md: process.env.CLAUDE_CODE_DISABLE_CLAUDE_MDS || '' } }));
const mode = process.env.REVIEW_MODE || 'ok';
let answer = mode === 'ok' ? fs.readFileSync(process.env.REVIEW_ANSWER, 'utf8') : '';
if (mode === 'limit') answer = "You've hit your usage limit. Try again at 3:00 PM.";
if (mode === 'incomplete') answer = fs.readFileSync(process.env.REVIEW_ANSWER, 'utf8').replace(/^7\\. .*$/m, '');
if (mode === 'editdraft') { answer = fs.readFileSync(process.env.REVIEW_ANSWER, 'utf8'); fs.appendFileSync(process.env.REVIEW_DRAFT, 'an edit\\n'); }
if (${JSON.stringify(name)} === 'codex') { const o = a[a.indexOf('-o') + 1]; fs.writeFileSync(o, answer); }
else process.stdout.write(answer);
process.exit(0);
`;
stubNode(STUBS, 'codex', REVIEWER_JS('codex'));
stubNode(STUBS, 'claude', REVIEWER_JS('claude'));
setStubDirs(STUBS);

const TEN = (prefix = 'G'): string => {
  let t = '## A. Checklist\n\n';
  for (let n = 1; n <= 10; n++) t += `${n}. checked — ${n === 4 ? `found: ${prefix}1, ${prefix}2` : 'nothing missing'}\n`;
  return `${t}\n## B. Findings\n\n### ${prefix}1 — high — the reserve is released at the first use\n\nA worked example: 1000 held, 200 used, 1000 released. ${prefix}2 follows from it.\n\n### ${prefix}2 — low — no letter for a refusal\n\nOPINION\n`;
};
const ANSWER = write(path.join(W, 'answer.md'), TEN());
const BRIEF = (level: string): string => `level: ${level}\n${level === 'skip' ? 'reason: tiny\n' : ''}\n## The ask\n\nOpen-network approvals.\n`;

type Ph = { main: string; wt: string; pd: string };
/** a seeded project (INDEX.md on main, pushed) and a phase-7 worktree with a briefing and a draft */
function phase(level = 'targeted', conf = ''): Ph {
  const main = project(fresh('p'), conf, {
    '.planning/config.json': '{"workflow":{"tdd_mode":true}}\n',
    '.planning/domain/INDEX.md': '# Index\n\n- approval.md — approvals\n',
    '.planning/domain/SOURCES.md': '# Sources\n\n- docs/ref/ — the reference screens\n- https://fra.gov.eg/ — the regulator\n',
    '.planning/domain/approval.md': '# approval\n\n- [decision·confirmed] approval.reserve-size — An open approval holds the highest price. (3-CONTEXT D-1, 2026-09-15)\n',
  });
  const wt = path.join(path.dirname(main), `${path.basename(main)}-wt7`);
  gitOk(main, ['worktree', 'add', '-q', '-b', 'phase-7-open-approvals', wt]);
  const pd = path.join(wt, '.planning', 'phases', '07-open-approvals');
  write(path.join(pd, '07-BRIEFING.md'), BRIEF(level));
  write(path.join(pd, '07-REQS-DRAFT.md'), '# Phase 7 requirements\n\n## Requirements\n\n1. **Hold**: the reserve is held.\n');
  write(path.join(pd, '07-TICKET.md'), '# ticket\n');
  commit(wt, 'study + draft');
  return { main, wt, pd };
}
const reqs = (ph: Ph, args: string[], env: Record<string, string> = {}): ReturnType<typeof gsdt> =>
  gsdt('reqs', args, { cwd: ph.wt, env: { REVIEW_LOG: LOG, REVIEW_ANSWER: ANSWER, REVIEW_DRAFT: path.join(ph.pd, '07-REQS-DRAFT.md'), ...env } });
const reviewOf = (ph: Ph): string => readLf(path.join(ph.pd, '07-GAP-REVIEW.md'));
const log = (): { name: string; argv: string[]; cwd: string; input: string; env: { md: string } } => JSON.parse(readFileSync(LOG, 'utf8'));
/** every finding answered real or partly, and the draft fixed (a real answer that leaves the draft as reviewed keeps gap-review open) */
const answerAll = (ph: Ph, n: number, fix = true): void => {
  const f = path.join(ph.pd, '07-GAP-REVIEW.md');
  write(f, `${readLf(f)}\n## Answers\n\n${Array.from({ length: n }, (_, i) => `- G${i + 1}: ${i === 0 ? 'real' : 'partly'} — fixed in the draft\n`).join('')}`);
  if (fix) {
    const d = path.join(ph.pd, '07-REQS-DRAFT.md');
    if (!readLf(d).includes('(fixed after the review)')) write(d, `${readLf(d)}9. **Release**: only the used part is released (fixed after the review).\n`);
  }
};
/** PATH without any folder that holds a codex (the host may have one installed) */
const pathWithout = (name: string): string =>
  (process.env.PATH ?? '').split(path.delimiter).filter((d) => d !== '' && !['', '.cmd', '.exe'].some((x) => exists(path.join(d, `${name}${x}`)))).join(path.delimiter);

describe('gsdt-reqs review', () => {
  it('runs the repo\'s reviewer (codex): argv, stdin, working directory; exit 0 and the header', () => {
    const ph = phase();
    rmSync(LOG, { force: true });
    const r = reqs(ph, ['review', '7']);
    is('exit 0', r.status, 0);
    const l = log();
    is('codex', l.name, 'codex');
    is('argv', JSON.stringify(l.argv.filter((a) => !a.endsWith('answer.md'))), JSON.stringify(['exec', '--ephemeral', '-s', 'read-only', '-C', ph.wt, '--skip-git-repo-check', '-o', '-']));
    ok('the answer file is outside the phase folder', !l.argv[l.argv.indexOf('-o') + 1]?.startsWith(ph.wt));
    is('cwd = the phase worktree', l.cwd, ph.wt);
    has('stdin = the brief', l.input, 'You are the gap reviewer of the requirements draft of phase 7');
    has('the brief names the draft', l.input, '.planning/phases/07-open-approvals/07-REQS-DRAFT.md');
    has('…tells it not to open the briefing', l.input, 'Do NOT open .planning/phases/07-open-approvals/07-BRIEFING.md');
    has('…lists the sources with where to read them', l.input, `docs/ref/ — the reference screens → ${path.join(ph.wt, 'docs/ref/')} (missing here)`);
    has('…the ticket', l.input, '07-TICKET.md');
    has('…the ten lines', l.input, '10. laws and field rules;');
    has('…the contradiction question', l.input, 'contradicts a decision the owner already made');
    const t = reviewOf(ph);
    has('header: draft', t, /^draft: [0-9a-f]{64}$/);
    has('header: reviewer', t, /^reviewer: codex$/);
    has('header: date', t, /^date: \d{4}-\d{2}-\d{2}$/);
    has('the answer under it', t, '### G1 — high');
    hasnt('no second: line on a targeted phase', t, /^second:/);
    fails('a counting review is not run again', reqs(ph, ['review', '7']));
  });

  it('claude as the reviewer: read tools only, no CLAUDE.md', () => {
    const ph = phase('light', 'review_provider = claude\n');
    const r = reqs(ph, ['review']);
    is('exit 0 (phase from the branch)', r.status, 0);
    const l = log();
    is('claude', l.name, 'claude');
    is('argv', JSON.stringify(l.argv), JSON.stringify(['--tools', 'Read,Grep,Glob', '-p', '-']));
    is('CLAUDE.md off', l.env.md, '1');
    has('published', reviewOf(ph), /^reviewer: claude$/);
  });

  it('the reviewer per session (reviewerFor): the other agent when not set; the same AI warns and says same-ai: yes', () => {
    const SAME = '⚠ gsdt-reqs review: the reviewer is the same AI as the builder';
    // not set: a Codex session gets claude, a Claude session and one not known get codex
    for (const [session, want] of [['codex', 'claude'], ['claude', 'codex'], ['', 'codex']] as const) {
      const ph = phase();
      rmSync(LOG, { force: true });
      const r = reqs(ph, ['review', '7'], { GSD_SESSION_PROVIDER: session });
      is(`session '${session}', not set: exit 0`, r.status, 0, r.out);
      is(`session '${session}', not set: ${want} runs`, log().name, want);
      hasnt(`session '${session}', not set: no warning`, r.stderr, SAME);
      hasnt(`session '${session}', not set: no same-ai line`, reviewOf(ph), /^same-ai:/m);
    }
    // set to the session's own agent: used, the warning on stderr, same-ai: yes in the header; the file counts
    for (const own of ['codex', 'claude']) {
      const ph = phase('targeted', `review_provider = ${own}\n`);
      rmSync(LOG, { force: true });
      const r = reqs(ph, ['review', '7'], { GSD_SESSION_PROVIDER: own });
      is(`${own} reviews ${own}: exit 0`, r.status, 0, r.out);
      is(`${own} reviews ${own}: ${own} runs`, log().name, own);
      has(`${own} reviews ${own}: the warning`, r.stderr, `${SAME} (review_provider = ${own}, and ${own} runs this session)`);
      const t = reviewOf(ph);
      has(`${own}: the header says same-ai: yes`, t, new RegExp(`^draft: [0-9a-f]{64}\nreviewer: ${own}\ndate: [0-9-]+\nsame-ai: yes\n\n`));
      is(`${own}: the step goes on (the file counts)`, step(ph), 'gap-review');
      has(`${own}: …waiting for the answers, not a new review`, gsdt('flow-next', ['7', '--repo', ph.wt]).stdout, '## Answers');
      answerAll(ph, 2);
      is(`${own}: answered → approve`, step(ph), 'approve');
    }
    // set to another agent: as before
    const ph = phase('targeted', 'review_provider = claude\n');
    const r = reqs(ph, ['review', '7'], { GSD_SESSION_PROVIDER: 'codex' });
    is('a Codex session, review_provider = claude: exit 0', r.status, 0, r.out);
    hasnt('…no warning', r.stderr, SAME);
    // a fallback helper is not the repo's reviewer: no warning, no line
    const fb = phase('targeted', 'review_provider = codex\n');
    const f = reqs(fb, ['review', '7', '--from', ANSWER, '--reviewer', 'claude (fallback: test)'], { GSD_SESSION_PROVIDER: 'codex' });
    is('--from: exit 0', f.status, 0, f.out);
    hasnt('--from: no same-ai line', reviewOf(fb), /^same-ai:/m);
  });

  it('a full phase: same-ai: yes stays in the header when the second review and --no-second are added', () => {
    const f = phase('full', 'review_provider = codex\n');
    is('review', reqs(f, ['review', '7'], { GSD_SESSION_PROVIDER: 'codex' }).status, 0);
    const n = gsdt('flow-next', ['7', '--repo', f.wt], { env: { GSD_SESSION_PROVIDER: 'codex' } }).stdout;
    has('the gap-review note says the same AI first', n, /^note=the reviewer is the same AI as the builder \(review_provider = codex, and codex runs this session\): name another reviewer in \.gsd\.conf, or remove the key\. /m);
    hasnt('a Claude session: no warning in the note', gsdt('flow-next', ['7', '--repo', f.wt], { env: { GSD_SESSION_PROVIDER: 'claude' } }).stdout, 'same AI');
    is('--no-second', reqs(f, ['review', '7', '--no-second', 'the user said one is enough']).status, 0);
    const t = reviewOf(f);
    has('both lines in the header', t, /^same-ai: yes\nsecond: none — the user said one is enough\n\n/m);
    answerAll(f, 2);
    is('answered → approve', step(f), 'approve');
  });

  it('exit 3, nothing published: empty answer with exit 0, usage limit, incomplete, no run, not installed, draft changed', () => {
    const cases: [string, Record<string, string>, string, RegExp][] = [
      ['empty', { REVIEW_MODE: 'empty' }, '', /reason=empty/],
      ['usage limit', { REVIEW_MODE: 'limit' }, '', /reason=usage-limit/],
      ['incomplete', { REVIEW_MODE: 'incomplete' }, '', /reason=incomplete: .*checklist line 7/],
      ['draft changed', { REVIEW_MODE: 'editdraft' }, '', /reason=draft-changed/],
      ['agy has no run', {}, 'review_provider = agy\n', /reason=no-run-for-provider/],
      ['custom has no run', {}, 'review_provider = custom\n', /reason=no-run-for-provider/],
    ];
    for (const [what, env, conf, re] of cases) {
      const ph = phase('targeted', conf);
      const r = reqs(ph, ['review', '7'], env);
      is(`${what}: exit 3`, r.status, 3);
      has(`${what}: the reason`, r.stderr, re);
      has(`${what}: the fallback is named`, r.stderr, what === 'draft changed' ? 'again' : '--print-brief');
      has(`${what}: the next line names gsdt-reqs`, r.stderr, /next: .*gsdt-reqs review 7/);
      ok(`${what}: nothing published`, !exists(path.join(ph.pd, '07-GAP-REVIEW.md')));
    }
    const ph = phase();
    write(path.join(ph.pd, '07-GAP-REVIEW.md'), 'an older review that does not count\n');
    const r = gsdt('reqs', ['review', '7'], { cwd: ph.wt, env: { PATH: pathWithout('codex') } });
    is('not installed: exit 3', r.status, 3);
    has('not installed: the reason', r.stderr, 'reason=not-installed');
    is('a review file already there is left as it is', reviewOf(ph), 'an older review that does not count\n');
  });

  it('--print-brief and --from (the fallback reviewer)', () => {
    const ph = phase();
    const b = reqs(ph, ['review', '7', '--print-brief']);
    is('--print-brief: exit 0', b.status, 0);
    has('--print-brief: the brief', b.stdout, '## A. Checklist');
    fails('--from needs --reviewer', reqs(ph, ['review', '7', '--from', ANSWER]));
    const bad = write(path.join(W, 'bad.md'), TEN().replace(/^3\. .*$/m, '3. not checked'));
    is('--from: an answer that does not count → exit 3', reqs(ph, ['review', '7', '--from', bad, '--reviewer', 'x']).status, 3);
    const r = reqs(ph, ['review', '7', '--from', ANSWER, '--reviewer', 'claude (fallback: codex hit its usage limit)']);
    is('--from: exit 0', r.status, 0);
    has('--from: the header names the fallback', reviewOf(ph), /^reviewer: claude \(fallback: codex hit its usage limit\)$/);
    hasnt('…a targeted phase gets no second: line', reviewOf(ph), /^second:/);
  });

  it('a full phase: the second review renumbered under the first; refusals; --no-second', () => {
    const ph = phase('full');
    fails('--second with no first review', reqs(ph, ['review', '7', '--from', ANSWER, '--second', '--reviewer', 'claude helper']));
    is('first review', reqs(ph, ['review', '7']).status, 0);
    const second = write(path.join(W, 'second.md'), TEN());
    const r = reqs(ph, ['review', '7', '--from', second, '--second', '--reviewer', 'claude helper']);
    is('--second: exit 0', r.status, 0);
    const t = reviewOf(ph);
    has('second: line in the header', t, /^second: claude helper$/);
    has('under its heading', t, /^## Second review — claude helper$/);
    has('headings renumbered after the first\'s', t, /^### G3 — high — the reserve/);
    has('…and G2 → G4', t, /^### G4 — low/);
    has('text renumbered too', t, 'G4 follows from it');
    has('the checklist too', t, 'found: G3, G4');
    ok('the first review keeps its numbers', t.indexOf('### G1 — high') < t.indexOf('## Second review'));
    fails('a third is refused', reqs(ph, ['review', '7', '--from', second, '--second', '--reviewer', 'x']));
    // the draft changed after the first review
    const p2 = phase('full');
    is('first review', reqs(p2, ['review', '7']).status, 0);
    write(path.join(p2.pd, '07-REQS-DRAFT.md'), 'changed\n');
    const c = reqs(p2, ['review', '7', '--from', second, '--second', '--reviewer', 'claude helper']);
    is('draft changed: exit 3', c.status, 3);
    has('draft changed: the reason', c.stderr, 'reason=draft-changed');
    hasnt('…the hint gives no ready-made reason', c.stderr, /--no-second "(?!<who said it: their words>")/);
    has('…choice 1: two reviews of one draft', c.stderr, '(1) two reviews of one draft');
    has('…with the helper\'s brief and --second', c.stderr, 'gsdt-reqs review 7 --print-brief, handed in with --from <file> --second --reviewer "<who>"');
    has('…choice 2: only on the user\'s word', c.stderr, '(2) ask the user whether one review is enough, and only on their word: gsdt-reqs review 7 --no-second "<who said it: their words>"');
    hasnt('nothing added', reviewOf(p2), /^second:/);
    fails('--no-second needs a reason', reqs(p2, ['review', '7', '--no-second', '']));
    is('--no-second', reqs(p2, ['review', '7', '--no-second', 'the owner: one review is enough']).status, 0);
    has('second: none — <why>', reviewOf(p2), /^second: none — the owner: one review is enough$/);
    // a fallback first review on a full phase: second: none by itself
    const p3 = phase('full');
    is('--from on a full phase', reqs(p3, ['review', '7', '--from', ANSWER, '--reviewer', 'claude (fallback: codex not installed)']).status, 0);
    has('second: none — the first review is a fallback', reviewOf(p3), /^second: none — the first review is a fallback/);
  });

  it('review and approve refuse outside the phase\'s own worktree', () => {
    const ph = phase();
    const onMain = gsdt('reqs', ['review', '7'], { cwd: ph.main });
    is('review on main: exit 1', onMain.status, 1);
    has('…names the worktree', onMain.stderr, 'runs only in the phase-7-* worktree');
    is('approve on main: exit 1', gsdt('reqs', ['approve', '7'], { cwd: ph.main }).status, 1);
    is('review of another phase: exit 1', reqs(ph, ['review', '8']).status, 1);
    is('review 07 = 7', reqs(ph, ['review', '07', '--print-brief']).status, 0);
    const nod = phase();
    rmSync(path.join(nod.pd, '07-REQS-DRAFT.md'));
    is('no draft: exit 1', reqs(nod, ['review', '7']).status, 1);
  });
});

const SHEET = (answers = '1b 2a — Mohamed, 2026-12-07'): string =>
  `# Phase 7 — what you are agreeing to\n\n## The story\n\n1. Sara at the desk…\n\n## Your decisions\n\n1. a) … b) …\n\n## Your answers\n\n${answers}\n`;

describe('gsdt-reqs sheet-review', () => {
  const sheetWith = (disclosure: string): string => SHEET().replace('## Your answers', `## Checked and closed\n\n${disclosure}\n\n## Your answers`);
  it('requires an honest disclosure for the legacy Codex fallback', () => {
    const ph = phase();
    const review = path.join(ph.pd, '07-GAP-REVIEW.md');
    const sheet = path.join(ph.pd, '07-REQS-SHEET.md');
    is('publishes the fallback', reqs(ph, ['review', '7', '--from', ANSWER, '--reviewer', 'Codex (fallback: configured reviewer returned an empty response)']).status, 0);
    write(review, reviewOf(ph).replace('fallback: yes\n', ''));
    answerAll(ph, 2);
    const printed = reqs(ph, ['sheet-review', '7']);
    is('prints the recorded review disclosure', printed.status, 0);
    const disclosure = printed.stdout.trim();
    has('repeats the actual reason', disclosure, 'configured reviewer returned an empty response');
    has('names the fallback without assuming its relationship to the writer', disclosure, 'A fallback reviewer reviewed the draft (Codex)');
    write(sheet, sheetWith('One independent Codex reviewer found five gaps.'));
    fails('rejects the misleading sheet before display', reqs(ph, ['sheet-review', '7', '--check']));
    fails('rejects the misleading sheet at approval', reqs(ph, ['approve', '7']));
    write(sheet, sheetWith(`One independent Codex reviewer found five gaps.\n\n${disclosure}`));
    fails('appending the disclosure cannot excuse a contradictory claim', reqs(ph, ['approve', '7']));
    write(sheet, `${SHEET()}\n${disclosure}\n`);
    fails('putting the disclosure in the owner answers does not disclose it to the owner', reqs(ph, ['approve', '7']));
    write(sheet, sheetWith(`The users have independent accounts. There was no independent reviewer. Cross-AI review was unavailable.\n\n${disclosure}`)
      .replace('1b 2a', 'An independent reviewer was requested later. 1b 2a'));
    is('the corrected sheet checks', reqs(ph, ['sheet-review', '7', '--check']).status, 0);
    is('the corrected sheet can be approved with fresh answers', reqs(ph, ['approve', '7']).status, 0);
  });

  it('names a configured same-AI reviewer, a fallback without a reason, and a second reviewer', () => {
    const same = phase('light', 'review_provider = codex\n');
    is('runs a configured same-AI reviewer', reqs(same, ['review', '7'], { GSD_SESSION_PROVIDER: 'codex' }).status, 0);
    has('discloses configured same-AI review', reqs(same, ['sheet-review', '7']).stdout, 'configured reviewer used the same AI as the draft writer (codex)');
    const fallback = phase();
    is('hands in a fallback without a reason', reqs(fallback, ['review', '7', '--from', ANSWER, '--reviewer', 'Claude helper']).status, 0);
    has('does not invent a reason', reqs(fallback, ['sheet-review', '7']).stdout, 'The reason was not recorded.');
    const sameFallback = phase();
    is('records a same-AI fallback', reqs(sameFallback, ['review', '7', '--from', ANSWER, '--reviewer', 'Codex (fallback: unavailable)'], { GSD_SESSION_PROVIDER: 'codex' }).status, 0);
    has('discloses the corroborated same-AI fallback', reqs(sameFallback, ['sheet-review', '7']).stdout, 'same AI as the draft writer');
    const full = phase('full');
    is('runs the first review', reqs(full, ['review', '7']).status, 0);
    is('adds the second review', reqs(full, ['review', '7', '--from', ANSWER, '--second', '--reviewer', 'Claude helper']).status, 0);
    has('names both reviewers', reqs(full, ['sheet-review', '7']).stdout, 'First reviewer: codex. Second reviewer: Claude helper.');
  });
});

describe('gsdt-reqs approve', () => {
  it('requires the owner to settle a known money choice, including with --as-written', () => {
    const ph = phase();
    const draft = path.join(ph.pd, '07-REQS-DRAFT.md');
    const sheet = path.join(ph.pd, '07-REQS-SHEET.md');
    const question = 'MONEY-1: Who pays the leftover cent?';
    write(draft, readFileSync(draft, 'utf8') + '\n' + question + '\n');
    is('reviewed', reqs(ph, ['review', '7']).status, 0);
    answerAll(ph, 2);
    const approve = () => reqs(ph, ['approve', '7', '--as-written', 'unchanged']);
    write(sheet, SHEET());
    has('question must be on the sheet', approve().stderr, 'show the owner the money choice MONEY-1');
    const reviewedDraft = readFileSync(draft, 'utf8');
    write(draft, reviewedDraft.replace(question, 'Use the recommended rounding.'));
    has('a reviewed choice survives draft revision', approve().stderr, 'reviewed money choice MONEY-1 is missing');
    write(draft, reviewedDraft);
    const presented = SHEET().replace('## Your decisions', '## Your decisions\n\n' + question);
    write(sheet, presented.replace(question, 'MONEY-1: What color is the screen?') + '\nMONEY-1: Green.\n');
    has('the owner sees the actual question', approve().stderr, 'question from the draft');
    write(sheet, presented + '\nMONEY-1: all recommended\n');
    has('blanket approval leaves it open', approve().stderr, 'specific choice for MONEY-1');
    write(sheet, presented + '\nMONEY-1: Round up and show the extra cents.\n');
    is('specific answer accepted', approve().status, 0);
  });

  it('happy path: a reviewer finding changed the draft, the owner picked a non-recommended option', () => {
    const ph = phase();
    is('review', reqs(ph, ['review', '7']).status, 0);
    // the writer fixes the draft after the finding, answers it, writes the sheet with the owner's pick
    write(path.join(ph.pd, '07-REQS-DRAFT.md'), `${readLf(path.join(ph.pd, '07-REQS-DRAFT.md'))}2. **Release**: only the used part is released (G1).\n`);
    fails('no answers yet → refused', reqs(ph, ['approve', '7']));
    answerAll(ph, 2);
    fails('no sheet → refused', reqs(ph, ['approve', '7']));
    write(path.join(ph.pd, '07-REQS-SHEET.md'), SHEET(''));
    const noAns = reqs(ph, ['approve', '7']);
    is('a sheet with no answers → refused', noAns.status, 1);
    has('…says so', noAns.stderr, '## Your answers');
    write(path.join(ph.pd, '07-REQS-SHEET.md'), SHEET('1b (not the recommended 1a) — the owner, 2026-12-07'));
    const draftText = readLf(path.join(ph.pd, '07-REQS-DRAFT.md'));
    is('a job of the foreman may not waive the second review', reqs(ph, ['review', '7', '--no-second', 'the owner said so'], { GSDT_JOB: '003-x' }).status, 1);
    is('--by goes with approve only', reqs(ph, ['review', '7', '--by', 'x']).status, 64);
    const r = reqs(ph, ['approve', '7', '--by', 'the owner (7-x): Yes']);
    is('approve: exit 0', r.status, 0);
    has('by: who said it', readLf(path.join(ph.pd, '07-SPEC-APPROVAL.md')), /^by: the owner \(7-x\): Yes$/m);
    ok('the draft is gone', !exists(path.join(ph.pd, '07-REQS-DRAFT.md')));
    is('the SPEC is the draft, renamed', readLf(path.join(ph.pd, '07-SPEC.md')), draftText);
    const a = readLf(path.join(ph.pd, '07-SPEC-APPROVAL.md'));
    has('spec: hash', a, /^spec: [0-9a-f]{64}$/);
    has('sheet: hash', a, /^sheet: [0-9a-f]{64}$/);
    has('review: hash', a, /^review: [0-9a-f]{64}$/);
    has('date:', a, /^date: \d{4}-\d{2}-\d{2}$/);
    is('again: nothing to do', reqs(ph, ['approve', '7']).status, 0);
  });

  it('writes the level from the five lines of the sheet; --level takes the other one', () => {
    const lines = ['Payments', 'Sign-in or rights', 'Private data', 'Deleting or moving stored data', 'Messages to real people'].map((k) => `${k}: no — the brief names nothing of it`);
    const approved = (sheetLines: string[], ...flags: string[]): string => {
      const ph = phase();
      is('review', reqs(ph, ['review', '7']).status, 0);
      answerAll(ph, 2);
      write(path.join(ph.pd, '07-REQS-SHEET.md'), SHEET().replace('## Your answers', `${sheetLines.join('\n')}\n\n## Your answers`));
      const r = reqs(ph, ['approve', '7', '--as-written', 'unchanged', ...flags]);
      is(`approve: ${r.stderr}`, r.status, 0);
      return readLf(path.join(ph.pd, '07-SPEC-APPROVAL.md'));
    };
    const brave = approved(lines);
    has('brave', brave, /^level: brave — all five lines of the sheet say no$/m);
    has('nothing known as yes', brave, /^known: -$/m);
    const paying = approved(['Payments: yes — "a card is charged"', ...lines.slice(1)]);
    has('careful, with the words', paying, /^level: careful — Payments: yes — "a card is charged"$/m);
    has('known', paying, /^known: Payments$/m);
    has('no lines: careful', approved([]), /^level: careful — no line for Payments/m);
    has('the owner takes the other one', approved(lines, '--level', 'careful'), /^level: careful — the owner chose it$/m);
    has('also the braver one', approved(['Payments: yes — "a card is charged"', ...lines.slice(1)], '--level', 'brave'), /^level: brave — the owner chose it\nknown: Payments$/m);
    const later = (...first: string[]): Ph => {
      const x = phase();
      is('review', reqs(x, ['review', '7']).status, 0);
      answerAll(x, 2);
      write(path.join(x.pd, '07-REQS-SHEET.md'), SHEET().replace('## Your answers', `${lines.join('\n')}\n\n## Your answers`));
      has('the yes prints the level', reqs(x, ['approve', '7', '--as-written', 'unchanged', ...first]).stdout, first.length === 0 ? /level: brave — all five lines of the sheet say no/ : /level: \w+ — the owner chose it/);
      write(path.join(x.pd, '07-SPEC.md'), `${readLf(path.join(x.pd, '07-SPEC.md'))}\nThe user now pays by card.\n`);
      return x;
    };
    const yes = (x: Ph): string => readLf(path.join(x.pd, '07-SPEC-APPROVAL.md'));
    const changed = later(), said = reqs(changed, ['approve', '7']);
    has('the SPEC changed after the lines: careful', yes(changed), /^level: careful — the requirements changed after the five lines were written$/m);
    has('and it is printed', said.stdout, /level: careful — the requirements changed/);
    const again = later('--level', 'brave');
    reqs(again, ['approve', '7']);
    has('an older word of the owner does not cover the change', yes(again), /^level: careful — the requirements changed/m);
    const own = later();
    reqs(own, ['approve', '7', '--level', 'brave']);
    has('the owner may still take brave', yes(own), /^level: brave — the owner chose it$/m);
    const chosen = later('--level', 'careful');
    reqs(chosen, ['approve', '7']);
    has('careful stays as it was', yes(chosen), /^level: careful — the owner chose it$/m);
    const ph = phase();
    is('a level that is none', reqs(ph, ['approve', '7', '--level', 'bold']).status, 64);
    is('--level goes with approve only', reqs(ph, ['review', '7', '--level', 'careful']).status, 64);
  });

  it('refuses beside an own SPEC or a second plain SPEC; a full phase without the second: line', () => {
    const ph = phase();
    is('review', reqs(ph, ['review', '7']).status, 0);
    answerAll(ph, 2);
    write(path.join(ph.pd, '07-REQS-SHEET.md'), SHEET());
    write(path.join(ph.pd, '07-SPEC.md'), 'mine\n');
    const r = reqs(ph, ['approve', '7']);
    is('beside a plain SPEC: exit 1', r.status, 1);
    has('…says why', r.stderr, '07-SPEC.md');
    is('the own SPEC is untouched', readLf(path.join(ph.pd, '07-SPEC.md')), 'mine\n');
    rmSync(path.join(ph.pd, '07-SPEC.md'));
    write(path.join(ph.pd, '07-OTHER-SPEC.md'), 'x\n');
    is('a second plain *-SPEC.md: exit 1', reqs(ph, ['approve', '7']).status, 1);
    rmSync(path.join(ph.pd, '07-OTHER-SPEC.md'));
    write(path.join(ph.pd, '07-AI-SPEC.md'), 'x\n');
    is('an AI-SPEC does not count as a SPEC', reqs(ph, ['approve', '7']).status, 0);
    const f = phase('full');
    is('review', reqs(f, ['review', '7']).status, 0);
    answerAll(f, 2);
    write(path.join(f.pd, '07-REQS-SHEET.md'), SHEET());
    const nf = reqs(f, ['approve', '7']);
    is('full phase, no second: line → refused', nf.status, 1);
    has('…says why', nf.stderr, 'second review');
    is('--no-second', reqs(f, ['review', '7', '--no-second', 'the user said one is enough']).status, 0);
    const disclosure = reqs(f, ['sheet-review', '7']).stdout.trim();
    has('the sheet tells the owner why the second review was omitted', disclosure, 'the user said one is enough');
    write(path.join(f.pd, '07-REQS-SHEET.md'), SHEET().replace('## Your answers', `## Checked and closed\n\n${disclosure}\n\n## Your answers`));
    is('then approve', reqs(f, ['approve', '7']).status, 0);
    const own = phase();
    rmSync(path.join(own.pd, '07-REQS-DRAFT.md'));
    write(path.join(own.pd, '07-SPEC.md'), 'mine\n');
    const o = reqs(own, ['approve', '7']);
    is('an own SPEC alone: exit 1, never overwritten', o.status, 1);
    has('…says it stands', o.stderr, 'stands as it is');
  });

  it('a stop between the approval and the rename, then a retry; a SPEC edited after the yes reopens it; CRLF', () => {
    const ph = phase();
    is('review', reqs(ph, ['review', '7']).status, 0);
    answerAll(ph, 2);
    write(path.join(ph.pd, '07-REQS-SHEET.md'), SHEET());
    // the approval written, the rename not done (a stop half-way)
    write(path.join(ph.pd, '07-SPEC-APPROVAL.md'), 'spec: 0000\nsheet: x\nreview: y\ndate: 2026-01-01\n');
    const r = reqs(ph, ['approve', '7']);
    is('the retry finishes the job', r.status, 0);
    ok('…renamed', exists(path.join(ph.pd, '07-SPEC.md')) && !exists(path.join(ph.pd, '07-REQS-DRAFT.md')));
    const a1 = readLf(path.join(ph.pd, '07-SPEC-APPROVAL.md'));
    hasnt('…the approval rewritten for the draft as it is', a1, 'spec: 0000');
    // a later change (discuss changed a rule)
    write(path.join(ph.pd, '07-SPEC.md'), `${readLf(path.join(ph.pd, '07-SPEC.md'))}3. **New**: changed in discuss.\n`);
    const c = reqs(ph, ['approve', '7']);
    is('a changed SPEC: approve records it', c.status, 0);
    const a2 = readLf(path.join(ph.pd, '07-SPEC-APPROVAL.md'));
    has('…a new spec: hash', a2, /^spec: [0-9a-f]{64}$/);
    ok('…not the old one', a2.split('\n')[0] !== a1.split('\n')[0]);
    has('…and a changed: line', a2, /^changed: \d{4}-\d{2}-\d{2}$/);
    // CRLF: the same hash
    const t = readLf(path.join(ph.pd, '07-SPEC.md'));
    write(path.join(ph.pd, '07-SPEC.md'), t.replace(/\n/g, '\r\n'));
    has('CRLF text gives the same hash: nothing to do', reqs(ph, ['approve', '7']).stdout, 'approved as it is');
  });
});

describe('gsdt-domain review|approve moved to gsdt-reqs (no alias)', () => {
  it('one line on stderr names the new command with the same arguments; exit 64; nothing done', () => {
    const ph = phase();
    const cases: [string[], string][] = [
      [['review', '7'], 'gsdt-domain review moved: run  gsdt-reqs review 7'],
      [['review'], 'gsdt-domain review moved: run  gsdt-reqs review'],
      [['approve', '7'], 'gsdt-domain approve moved: run  gsdt-reqs approve 7'],
      [['approve'], 'gsdt-domain approve moved: run  gsdt-reqs approve'],
      [['review', '7', '--print-brief'], 'gsdt-domain review moved: run  gsdt-reqs review 7 --print-brief'],
      [['review', '7', '--from', 'my answer.md', '--reviewer', 'claude (fallback: x)'], 'gsdt-domain review moved: run  gsdt-reqs review 7 --from my\\ answer.md --reviewer claude\\ \\(fallback:\\ x\\)'],
    ];
    for (const [args, line] of cases) {
      const r = gsdt('domain', args, { cwd: ph.wt, env: { REVIEW_LOG: LOG, REVIEW_ANSWER: ANSWER } });
      is(`${args.join(' ')}: exit 64`, r.status, 64);
      is(`${args.join(' ')}: the one line on stderr`, r.stderr, `${line}\n`);
      is(`${args.join(' ')}: nothing on stdout`, r.stdout, '');
    }
    ok('nothing published', !exists(path.join(ph.pd, '07-GAP-REVIEW.md')));
    ok('the draft is where it was', exists(path.join(ph.pd, '07-REQS-DRAFT.md')));
    // the command it names works as printed
    const moved = gsdt('domain', ['review', '7'], { cwd: ph.wt }).stderr.trim().split('  ')[1] as string;
    const r = reqs(ph, moved.split(' ').slice(1));
    is(`${moved}: exit 0`, r.status, 0);
    ok('…published', exists(path.join(ph.pd, '07-GAP-REVIEW.md')));
  });
});

describe('gsdt-domain seed', () => {
  const plain = (conf = ''): string => project(fresh('s'), conf);
  it('refuses: .planning/ not on the base, already seeded, a seed in flight; the launch line without a TTY; --resume', () => {
    const noPlanning = fresh('np');
    gitOk(W, ['init', '-q', '--bare', '-b', 'main', `${noPlanning}.git`]);
    write(path.join(noPlanning, 'README.md'), 'x\n');
    gitOk(noPlanning, ['init', '-qb', 'main']);
    commit(noPlanning, 'init');
    const a = gsdt('domain', ['seed'], { cwd: noPlanning });
    is('no .planning on the base: exit 1', a.status, 1);
    has('…says why', a.stderr, "'.planning/' is not committed");
    const seeded = phase().main;
    const b = gsdt('domain', ['seed'], { cwd: seeded });
    is('already seeded: exit 1', b.status, 1);
    has('…says why', b.stderr, 'already seeded');
    const m = plain();
    const wtOut = gsdt('domain', ['seed'], { cwd: m });
    is('seed: exit 0 without a TTY', wtOut.status, 0);
    const br = gitOut(m, ['for-each-ref', '--format=%(refname:short)', 'refs/heads/batch-*-domain-seed']);
    has('a batch-<date>-domain-seed branch', br, /^batch-\d{4}-\d{2}-\d{2}-domain-seed$/);
    has('the launch line: claude /gsdt-domain seed', wtOut.stdout, /claude .*\/gsdt-domain\\? seed/);
    has('…in the seed worktree', wtOut.stdout, br);
    const again = gsdt('domain', ['seed'], { cwd: m });
    is('a seed in flight: exit 1', again.status, 1);
    has('…names --resume', again.stderr, '--resume');
    has('…and the worktree', again.stderr, br);
    const res = gsdt('domain', ['seed', '--resume'], { cwd: m });
    is('--resume: exit 0', res.status, 0);
    has('--resume: the same worktree', res.stdout, br);
    is('--resume with no seed: exit 1', gsdt('domain', ['seed', '--resume'], { cwd: plain() }).status, 1);
    const wt = git(m, ['worktree', 'list', '--porcelain']).stdout;
    is('one seed worktree', wt.split('\n').filter((l) => l.startsWith('branch ') && l.includes('domain-seed')).length, 1);
    const cx = gsdt('domain', ['seed', '--provider', 'codex'], { cwd: plain('providers = claude,codex\n') });
    is('codex: exit 0', cx.status, 0);
    has('codex prompt: the skill call first, part seed', cx.stdout, /codex \\?\$gsdt-domain\\? seed/);
    const cu = gsdt('domain', ['seed', '--provider', 'custom', '--print'], { cwd: plain('providers = custom\nagent_command = myagent\n') });
    is('custom: exit 0', cu.status, 0);
    has('custom prompt: names the skill file', cu.stdout, 'skills/gsdt-domain/SKILL.md');
    is('seed only in the main checkout on the base: from a phase worktree', gsdt('domain', ['seed'], { cwd: phase().wt }).status, 1);
  });
  it('lands itself when clean by default (--finish in the prompt); --no-finish does not; --resume carries the choice', () => {
    const m = plain();
    const d = gsdt('domain', ['seed'], { cwd: m });
    is('default: exit 0', d.status, 0);
    has('default: claude /gsdt-domain seed --finish', d.stdout, /claude .*\/gsdt-domain\\? seed\\? --finish/);
    const r = gsdt('domain', ['seed', '--resume', '--no-finish'], { cwd: m });
    is('--resume --no-finish: exit 0', r.status, 0);
    has('…the plain prompt', r.stdout, /\/gsdt-domain\\? seed$/m);
    hasnt('…no --finish', r.stdout, '--finish');
    has('--resume: --finish by default', gsdt('domain', ['seed', '--resume'], { cwd: m }).stdout, /seed\\? --finish/);
    has('--resume --finish', gsdt('domain', ['seed', '--resume', '--finish'], { cwd: m }).stdout, /seed\\? --finish/);
    const n = gsdt('domain', ['seed', '--no-finish', '--print'], { cwd: plain() });
    is('--no-finish --print: exit 0', n.status, 0);
    hasnt('…no --finish', n.stdout, '--finish');
    const cx = gsdt('domain', ['seed', '--provider', 'codex', '--print'], { cwd: plain('providers = claude,codex\n') });
    has('codex: the clean seed lands itself, in words', cx.stdout, /gsdt-finish/);
    const cxn = gsdt('domain', ['seed', '--provider', 'codex', '--print', '--no-finish'], { cwd: plain('providers = claude,codex\n') });
    hasnt('codex --no-finish: no landing words', cxn.stdout, 'gsdt-finish');
    has('the help names --no-finish', gsdt('domain', ['--help']).stdout, '--no-finish');
  });
});

describe('the seed report (.planning/domain/SEED-REPORT.md)', () => {
  it('is never read as facts: status and the fold leave it alone; status names it', () => {
    const ph = phase();
    const s0 = JSON.parse(gsdt('domain', ['status', '--json'], { cwd: ph.main }).stdout);
    hasnt('no report: no line', gsdt('domain', ['status'], { cwd: ph.main }).stdout, 'SEED-REPORT');
    const report = '# Seed report\n\n## Missing\n\n- [rule·confirmed] approval.refund — a line that looks like a fact (s, 2026-12-07)\n- refunds: no phase covers them. Do: gsdt-start -n "refunds"\n\n## Wrong\n\nnothing found\n\n## Better\n\n- (a guess) approve in bulk\n';
    write(path.join(ph.main, '.planning', 'domain', 'SEED-REPORT.md'), report);
    commit(ph.main, 'report');
    const s1 = JSON.parse(gsdt('domain', ['status', '--json'], { cwd: ph.main }).stdout);
    is('same counts', `${s1.facts}/${s1.topics}`, `${s0.facts}/${s0.topics}`);
    is('no malformed lines', JSON.stringify(s1.malformed), JSON.stringify(s0.malformed));
    const st = gsdt('domain', ['status'], { cwd: ph.main });
    has('status names it', st.stdout, "the seed's report (missing, wrong, better): .planning/domain/SEED-REPORT.md");
    hasnt('…and it is no fact', gsdt('domain', ['facts', '--all'], { cwd: ph.main }).stdout, 'approval.refund');
    // a phase file to fold: the fold writes the topic files, never the report
    write(path.join(ph.main, '.planning', 'phases', '03-x', '03-DOMAIN.md'), '## Facts\n\n- [decision·confirmed] approval.limit — 5 a day (03-CONTEXT D-2, 2026-12-07)\n');
    commit(ph.main, 'phase 3');
    const f = gsdt('domain', ['fold'], { cwd: ph.main });
    is('fold: exit 0', f.status, 0);
    is('the report is as it was', readLf(path.join(ph.main, '.planning', 'domain', 'SEED-REPORT.md')), report);
    hasnt('…and not in the fold commit', gitOut(ph.main, ['show', '--name-only', '--format=', 'HEAD']), 'SEED-REPORT');
  });
});

describe('gsdt-domain status, sources, facts, skill', () => {
  it('reads anywhere', () => {
    const ph = phase();
    write(path.join(ph.main, '.planning', 'domain', 'desk.md'), '# desk\n\n- [decision·disputed] desk.lookup — a (s, 2026-01-01)\n- [decision·disputed] desk.lookup — b (t, 2026-01-02)\n- [rule·bad] desk.x — y (s, 2026-01-01)\n');
    commit(ph.main, 'desk');
    const s = gsdt('domain', ['status'], { cwd: ph.main });
    is('status: exit 0', s.status, 0);
    has('status: counts', s.stdout, '3 fact(s)');
    has('status: the malformed line', s.stdout, '.planning/domain/desk.md:5');
    has('status: disputed', s.stdout, 'disputed: desk.lookup');
    const j = JSON.parse(gsdt('domain', ['status', '--json'], { cwd: ph.main }).stdout);
    is('json: seeded', j.seeded, true);
    is('json: disputed', JSON.stringify(j.disputed), '["desk.lookup"]');
    const src = gsdt('domain', ['sources'], { cwd: ph.wt });
    has('sources: missing here', src.stdout, 'missing here');
    has('sources: url', src.stdout, 'url: https://fra.gov.eg/');
    const f = gsdt('domain', ['facts'], { cwd: ph.main });
    has('facts', f.stdout, 'approval.reserve-size');
    hasnt('facts: disputed left out', f.stdout, 'desk.lookup');
    has('facts --all', gsdt('domain', ['facts', '--all'], { cwd: ph.main }).stdout, 'desk.lookup');
    const fb = gsdt('domain', ['facts', '--base', '--topic', 'approval'], { cwd: ph.wt });
    has('facts --base: from the base branch', fb.stdout, '## .planning/domain/approval.md (');
    has('skill: the path', gsdt('domain', ['skill']).stdout, path.join('skills', 'gsdt-domain', 'SKILL.md'));
  });
});

const step = (ph: Ph, ...a: string[]): string => {
  const r = gsdt('flow-next', ['7', '--repo', ph.wt, ...a]);
  return (/^step=(.*)$/m.exec(r.stdout)?.[1] ?? `rc=${r.status} ${r.out}`) as string;
};
const guard = (ph: Ph, cmd: string, args = '7'): ReturnType<typeof gsdt> => gsdt('worktree-guard', ['--command', cmd, '--args', args, '--repo', ph.wt]);

describe('the gate on a full phase (gsdt-flow-next)', () => {
  it('one review and no second: line → gap-review; with the line → the answers; a light phase never asks', () => {
    const f = phase('full');
    is('review', reqs(f, ['review', '7']).status, 0);
    is('one review, no second: line', step(f), 'gap-review');
    has('…the note asks for the second review', gsdt('flow-next', ['7', '--repo', f.wt]).stdout, '--second');
    has('…and says how to start the helper', gsdt('flow-next', ['7', '--repo', f.wt]).stdout, /^note=.*a second review by a fresh helper \(how to start one: gsdt-rules helper\)/m);
    is('--no-second', reqs(f, ['review', '7', '--no-second', 'the user said one is enough']).status, 0);
    is('with the line → still gap-review: the answers', step(f), 'gap-review');
    has('…the note names the findings', gsdt('flow-next', ['7', '--repo', f.wt]).stdout, 'G1, G2');
    answerAll(f, 2);
    is('answered → approve', step(f), 'approve');
    const l = phase('light');
    is('review', reqs(l, ['review', '7']).status, 0);
    answerAll(l, 2);
    is('a light phase never asks for a second', step(l), 'approve');
  });
});

describe('the answers reach the draft', () => {
  it('real or partly answers with the draft as reviewed keep gap-review open; a fixed draft or all-wrong answers close it', () => {
    const ph = phase();
    is('review', reqs(ph, ['review', '7']).status, 0);
    answerAll(ph, 2, false);
    is('answered real/partly, draft unchanged → gap-review', step(ph), 'gap-review');
    const o = gsdt('flow-next', ['7', '--repo', ph.wt]).stdout;
    has('…the note says why', o, 'G1, G2 are answered real or partly, but 07-REQS-DRAFT.md is unchanged since the review: fix the draft, or answer wrong — <why>');
    fails('…and approve refuses', reqs(ph, ['approve', '7']));
    write(path.join(ph.pd, '07-REQS-DRAFT.md'), `${readLf(path.join(ph.pd, '07-REQS-DRAFT.md'))}2. **Release**: only the used part (G1).\n`);
    is('the draft fixed → approve', step(ph), 'approve');
    const w = phase();
    is('review', reqs(w, ['review', '7']).status, 0);
    const f = path.join(w.pd, '07-GAP-REVIEW.md');
    write(f, `${readLf(f)}\n## Answers\n\n- G1: wrong — the reserve is released in full by law\n- G2: same as G1\n`);
    is('every answer wrong, draft unchanged → approve', step(w), 'approve');
    const full = phase('full');
    is('review', reqs(full, ['review', '7']).status, 0);
    answerAll(full, 2, false);
    has('a full phase without the second review: the second is asked first (the draft stays as it is)', gsdt('flow-next', ['7', '--repo', full.wt]).stdout, '--second');
  });

  it('the approve step says to write the sheet first when it is missing, and to update the draft', () => {
    const ph = phase();
    is('review', reqs(ph, ['review', '7']).status, 0);
    answerAll(ph, 2);
    const o = gsdt('flow-next', ['7', '--repo', ph.wt]).stdout;
    has('approve', o, /^step=approve$/m);
    has('…no sheet yet: write it first and commit it', o, /^stop=write \.planning\/phases\/07-open-approvals\/07-REQS-SHEET\.md first \(the gsdt-domain skill, "The sheet and the yes"\) and commit it; then show it to the user/m);
    has('…the answers reach the draft', o, 'then update .planning/phases/07-open-approvals/07-REQS-DRAFT.md with what the answers change');
    has('…or --as-written', o, 'gsdt-reqs approve 7 --as-written "<why>"');
    write(path.join(ph.pd, '07-REQS-SHEET.md'), SHEET(''));
    has('with the sheet: show it', gsdt('flow-next', ['7', '--repo', ph.wt]).stdout, /^stop=show \.planning\/phases\/07-open-approvals\/07-REQS-SHEET\.md to the user and wait for the yes/m);
  });

  it('approve refuses a draft unchanged since the answers were recorded; a changed draft, --as-written, a sheet never committed pass', () => {
    const DRAFT = (ph: Ph): string => path.join(ph.pd, '07-REQS-DRAFT.md');
    const SHEETF = (ph: Ph): string => path.join(ph.pd, '07-REQS-SHEET.md');
    const addLine = (ph: Ph, line: string): void => {
      write(DRAFT(ph), `${readLf(DRAFT(ph))}${line}\n`);
    };
    /** reviewed, answered, the sheet committed and shown (no answers yet) */
    const shown = (): Ph => {
      const ph = phase();
      is('review', reqs(ph, ['review', '7']).status, 0);
      answerAll(ph, 2);
      write(SHEETF(ph), SHEET(''));
      commit(ph.wt, 'the sheet, shown');
      return ph;
    };
    const answer = (ph: Ph): void => write(SHEETF(ph), SHEET('2b (not the recommended 2a) — the owner, 2026-12-07'));
    const approved = (ph: Ph): boolean => exists(path.join(ph.pd, '07-SPEC-APPROVAL.md')) && exists(path.join(ph.pd, '07-SPEC.md'));

    // (5) the answers typed, not committed: the baseline is the draft at HEAD
    const a = shown();
    answer(a);
    const r = reqs(a, ['approve', '7']);
    is('(5) answers not committed, draft as at HEAD → refused', r.status, 1);
    has('…says why and what to do', r.stderr, 'has not changed since the answers were recorded in .planning/phases/07-open-approvals/07-REQS-SHEET.md (not committed yet): update the draft with them, or if it already holds them');
    has('…names --as-written', r.stderr, 'gsdt-reqs approve 7 --as-written "<why>"');
    ok('…nothing approved', !approved(a));
    addLine(a, "3. **Window**: 2b — the owner's pick.");
    is('(5) …the draft updated → approved', reqs(a, ['approve', '7']).status, 0);
    hasnt('…no draft: line', readLf(path.join(a.pd, '07-SPEC-APPROVAL.md')), /^draft:/m);

    // (1) a clarification edit while the sheet was shown, then the answers in a sheet-only commit
    const c1 = shown();
    addLine(c1, '4. **Date**: the 15th, not the 1st (asked while reading the sheet).');
    commit(c1.wt, 'clarification');
    answer(c1);
    commit(c1.wt, 'the answers');
    const sha1 = gitOut(c1.wt, ['rev-parse', '--short=7', 'HEAD']);
    const r1 = reqs(c1, ['approve', '7']);
    is('(1) clarification edit, then the answers alone → refused', r1.status, 1);
    has('…names the commit that recorded the answers', r1.stderr, `has not changed since the answers were recorded in .planning/phases/07-open-approvals/07-REQS-SHEET.md (${sha1}): update the draft with them, or if it already holds them`);
    ok('…nothing approved', !approved(c1));
    const ok1 = reqs(c1, ['approve', '7', '--as-written', 'the owner took every recommended option']);
    is('(1) …--as-written → approved', ok1.status, 0);
    has('…recorded', readLf(path.join(c1.pd, '07-SPEC-APPROVAL.md')), /^draft: as written — the owner took every recommended option$/m);

    // (2) the answers and the draft change in one commit
    const c2 = shown();
    answer(c2);
    addLine(c2, "3. **Window**: 2b — the owner's pick.");
    commit(c2.wt, 'answers and draft');
    is('(2) answers and draft in one commit → approved', reqs(c2, ['approve', '7']).status, 0);

    // (3) the answers committed, then the draft updated later (committed or not)
    const c3 = shown();
    answer(c3);
    commit(c3.wt, 'the answers');
    addLine(c3, "3. **Window**: 2b — the owner's pick.");
    is('(3) draft updated after the answers, not committed → approved', reqs(c3, ['approve', '7']).status, 0);
    const c3b = shown();
    answer(c3b);
    commit(c3b.wt, 'the answers');
    addLine(c3b, "3. **Window**: 2b — the owner's pick.");
    commit(c3b.wt, 'the draft');
    is('(3) draft updated in a later commit → approved', reqs(c3b, ['approve', '7']).status, 0);

    // (4) the draft updated first, the answers recorded after in a sheet-only commit
    const c4 = shown();
    addLine(c4, "3. **Window**: 2b — the owner's pick.");
    commit(c4.wt, 'the draft first');
    answer(c4);
    commit(c4.wt, 'the answers after');
    const r4 = reqs(c4, ['approve', '7']);
    is('(4) draft first, answers after → refused', r4.status, 1);
    has('…the way out is plain', r4.stderr, 'update the draft with them, or if it already holds them (e.g. every answer is the recommended one): gsdt-reqs approve 7 --as-written "<why>"');
    is('(4) …--as-written → approved', reqs(c4, ['approve', '7', '--as-written', 'the draft already holds 2b']).status, 0);

    // the answers edited again later: the last change of the section counts
    const c5 = shown();
    answer(c5);
    addLine(c5, "3. **Window**: 2b — the owner's pick.");
    commit(c5.wt, 'answers and draft');
    write(SHEETF(c5), SHEET('2a after all — the owner, 2026-12-08'));
    commit(c5.wt, 'the owner changed his mind');
    is('answers changed again in a sheet-only commit → refused', reqs(c5, ['approve', '7']).status, 1);

    // (6) git cannot tell: the sheet never committed
    const b = shown();
    answer(b);
    fails('--as-written needs a reason', reqs(b, ['approve', '7', '--as-written', ' ']));
    fails('--as-written goes with approve only', reqs(b, ['review', '7', '--as-written', 'x']));
    const ok2 = reqs(b, ['approve', '7', '--as-written', 'every answer is the recommended one']);
    is('--as-written → approved', ok2.status, 0);
    const ap = readLf(path.join(b.pd, '07-SPEC-APPROVAL.md'));
    has('…recorded', ap, /^draft: as written — every answer is the recommended one$/m);
    has('…the spec: hash still first', ap, /^spec: [0-9a-f]{64}$/m);
    is('…re-approval reads the file as before: nothing to do', reqs(b, ['approve', '7']).status, 0);
    write(path.join(b.pd, '07-SPEC.md'), `${readLf(path.join(b.pd, '07-SPEC.md'))}4. **New**: changed in discuss.\n`);
    is('a SPEC changed after the yes reopens approve', step(b), 'approve');
    is('…and approve records it (no draft: nothing to compare)', reqs(b, ['approve', '7']).status, 0);
    has('…the as-written line is kept', readLf(path.join(b.pd, '07-SPEC-APPROVAL.md')), /^draft: as written — /m);
    has('…a changed: line', readLf(path.join(b.pd, '07-SPEC-APPROVAL.md')), /^changed: /m);
    const c = phase();
    is('review', reqs(c, ['review', '7']).status, 0);
    answerAll(c, 2);
    write(SHEETF(c), SHEET('1a 2a — the owner, 2026-12-07'));
    const nc = reqs(c, ['approve', '7']);
    is('(6) a sheet never committed: not blocked', nc.status, 0);
    has('…one line says it could not check', nc.stdout, 'could not check whether .planning/phases/07-open-approvals/07-REQS-DRAFT.md changed since the answers were recorded (.planning/phases/07-open-approvals/07-REQS-SHEET.md was never committed)');
    // the sheet first committed with the answers in it, together with the draft fixed by the review: changed in that commit
    const d = phase();
    is('review', reqs(d, ['review', '7']).status, 0);
    answerAll(d, 2);
    write(SHEETF(d), SHEET('1a 2a — the owner, 2026-12-07'));
    commit(d.wt, 'sheet and answers in one commit');
    is('a sheet first committed with the answers, the draft changed in the same commit: not blocked', reqs(d, ['approve', '7']).status, 0);
  });
});

describe('stopped half-way, and a hand-off', () => {
  it('a draft with no review → gap-review; with flow = strict the guard refuses discuss and plan, and the finish refuses', () => {
    const ph = phase('targeted', 'flow = strict\n');
    is('gap-review', step(ph), 'gap-review');
    has('the exit-3 fallback says how to start a helper, and to stop when none can run', gsdt('flow-next', ['7', '--repo', ph.wt]).stdout, /^note=.*a fresh helper reviews at once \(how to start one: gsdt-rules helper\).*if no helper can run, tell the user and stop/m);
    ok('no SPEC', !exists(path.join(ph.pd, '07-SPEC.md')));
    const d = guard(ph, 'gsd-discuss-phase');
    is('guard refuses discuss (exit 2)', d.status, 2);
    has('…names the open step', d.stderr, 'gap-review is open');
    is('guard refuses plan (exit 2)', guard(ph, 'gsd-plan-phase').status, 2);
    is('…but not plan --prd', guard(ph, 'gsd-plan-phase', '7 --prd docs/prd.md').status, 0);
    is('GSD_SKIP_GUARD=1 lets it through', gsdt('worktree-guard', ['--command', 'gsd-discuss-phase', '--args', '7', '--repo', ph.wt], { env: { GSD_SKIP_GUARD: '1' } }).status, 0);
    write(path.join(ph.wt, 'f.txt'), 'feature\n');
    commit(ph.wt, 'feature');
    const before = gitOut(ph.main, ['rev-parse', 'HEAD']);
    const fin = gsdt('wt-finish', ['7'], { cwd: ph.main });
    ok('the finish refuses', fin.status !== 0, fin.out);
    has('…names the draft', fin.out, "requirements draft waits (flow = strict)");
    is('…nothing merged', gitOut(ph.main, ['rev-parse', 'HEAD']), before);
    const pr = gsdt('finish', ['7', '--pr'], { cwd: ph.main });
    ok('--pr refuses too', pr.status !== 0, pr.out);
  });

  it('a draft with a review and its answers and no approval → approve; the guard and the finish still refuse', () => {
    const ph = phase('targeted', 'flow = strict\n');
    is('review', reqs(ph, ['review', '7']).status, 0);
    answerAll(ph, 2);
    commit(ph.wt, 'review + answers');
    is('approve', step(ph), 'approve');
    ok('no SPEC', !exists(path.join(ph.pd, '07-SPEC.md')));
    is('guard refuses discuss', guard(ph, 'gsd-discuss-phase').status, 2);
    is('guard refuses plan', guard(ph, 'gsd-plan-phase').status, 2);
    const fin = gsdt('wt-finish', ['7'], { cwd: ph.main });
    ok('the finish refuses', fin.status !== 0, fin.out);
    has('…approve', fin.out, 'approve');
  });

  it('without flow = strict the finish warns and the guard allows', () => {
    const ph = phase();
    is('guard allows discuss', guard(ph, 'gsd-discuss-phase').status, 0);
    const pr = gsdt('finish', ['7', '--pr'], { cwd: ph.main, env: { GH_LOG: path.join(W, 'gh.log') } });
    has('the finish warns', pr.out, "requirements draft waits: gap-review");
  });

  it('a hand-off after the sheet: another provider finds approve, the sheet in the folder, nothing approved', () => {
    const ph = phase('targeted', 'providers = claude,codex\n');
    is('review', reqs(ph, ['review', '7']).status, 0);
    answerAll(ph, 2);
    write(path.join(ph.pd, '07-REQS-SHEET.md'), SHEET('').replace('## Your answers\n\n\n', ''));
    commit(ph.wt, 'the sheet');
    // the session stops; a codex session starts on the same worktree
    const r = gsdt('flow-next', ['7', '--repo', ph.wt, '--json']);
    has('the step is approve', r.stdout, '"step":"approve"');
    has('…the sheet is named', r.stdout, '07-REQS-SHEET.md');
    ok('the sheet is in the folder', exists(path.join(ph.pd, '07-REQS-SHEET.md')));
    ok('nothing approved', !exists(path.join(ph.pd, '07-SPEC-APPROVAL.md')) && !exists(path.join(ph.pd, '07-SPEC.md')));
    fails('approve without the answers is refused', reqs(ph, ['approve', '7']));
  });
});

// ── the fold in the finish (docs/plan-gsdt-domain.md §8, §11) ─────────────────
const SEED = {
  '.planning/domain/INDEX.md': '# Index\n\n- approval.md — approvals\n',
  '.planning/domain/approval.md': '# approval\n\n- [decision·confirmed] approval.reserve-size — An open approval holds the highest price. (3-CONTEXT D-1, 2026-09-15)\n',
};
const fact = (text: string, src: string): string => `- [rule·confirmed] approval.window — ${text} (${src}, 2026-12-01)\n`;
/** a phase-<n> worktree of `main` whose phase folder holds only <P>-DOMAIN.md (no briefing: the gate is quiet) */
function keepPhase(main: string, n: number, domain: string): string {
  const wt = path.join(path.dirname(main), `${path.basename(main)}-wt${n}`);
  gitOk(main, ['worktree', 'add', '-q', '-b', `phase-${n}-p${n}`, wt]);
  write(path.join(wt, '.planning', 'phases', `0${n}-p${n}`, `0${n}-DOMAIN.md`), domain);
  write(path.join(wt, `f${n}.txt`), `feature ${n}\n`);
  commit(wt, `phase ${n}`);
  return wt;
}
const topic = (dir: string): string => readLf(path.join(dir, '.planning', 'domain', 'approval.md'));
const folded = (dir: string): string => {
  const f = path.join(dir, '.planning', 'domain', 'FOLDED');
  return exists(f) ? readLf(f) : '';
};
/** a sh hook (Git for Windows runs it with its sh) */
const hook = (gitDir: string, name: string, body: string): void => {
  write(path.join(gitDir, 'hooks', name), `#!/bin/sh\nunset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE\n${body}\n`, 0o755);
};

describe('the fold in the finish', () => {
  it('one phase: folded after the push, committed and pushed; the worktree goes', () => {
    const main = project(fresh('f1'), '', SEED);
    keepPhase(main, 7, `${fact('30 days', 'src/a.ts:1')}\n## Sources\n\n- docs/rules.pdf — the rule book\n`);
    const r = gsdt('wt-finish', ['7'], { cwd: main });
    is('exit 0', r.status, 0);
    has('the fold line', r.out, /folded 1 phase file\(s\) into \.planning\/domain\/: 1 line\(s\) added, 0 changed, pushed/);
    has('the fact is in the topic', topic(main), 'approval.window — 30 days');
    has('the source is in SOURCES.md', readLf(path.join(main, '.planning', 'domain', 'SOURCES.md')), 'docs/rules.pdf');
    has('FOLDED names the file', folded(main), '.planning/phases/07-p7/07-DOMAIN.md');
    gitOk(main, ['fetch', '-q', 'origin']);
    is('pushed: base = origin', gitOut(main, ['rev-parse', 'main']), gitOut(main, ['rev-parse', 'origin/main']));
    is('the fold commit is the last one', gitOut(main, ['log', '-1', '--format=%s']), 'domain: fold what phase-7-p7 learned');
    is('…and touched only .planning/domain/', gitOut(main, ['show', '--name-only', '--format=', 'HEAD']).split('\n').every((f) => f.startsWith('.planning/domain/')), true);
  });

  it('two phases at once (two worktrees of one clone): both exit 0, the second prints the clash, both facts disputed', () => {
    const main = project(fresh('f2'), '', SEED);
    keepPhase(main, 7, fact('30 days', 'src/a.ts:1'));
    keepPhase(main, 8, fact('60 days', 'src/b.ts:1'));
    const a = gsdt('wt-finish', ['7'], { cwd: main });
    is('the first: exit 0', a.status, 0);
    hasnt('…no clash', a.out, 'a clash');
    const b = gsdt('wt-finish', ['8'], { cwd: main });
    is('the second: exit 0', b.status, 0);
    has('…prints the clash', b.out, 'a clash in the knowledge base: approval.window');
    has('…names resolve', b.out, 'gsdt-domain resolve approval.window');
    const t = topic(main);
    has('30 days disputed', t, '- [rule·disputed] approval.window — 30 days');
    has('60 days disputed', t, '- [rule·disputed] approval.window — 60 days');
    has('gsdt-domain status shows it', gsdt('domain', ['status'], { cwd: main }).out, 'approval.window');
    has('gsdt-list shows it', gsdt('list', ['--repo', main]).out, 'disputed facts in .planning/domain/: approval.window');
    // resolved, a later fold does not bring the clash back
    is('resolve --keep 2', gsdt('domain', ['resolve', 'approval.window', '--keep', '2'], { cwd: main }).status, 0);
    is('fold: nothing to fold', gsdt('domain', ['fold'], { cwd: main }).status, 0);
    hasnt('…no disputed line left', topic(main), 'disputed');
  });

  it('two clones racing one remote: the losing fold is taken back, pulled and redone', () => {
    const A = project(fresh('fa'), '', SEED);
    const B = fresh('fb');
    gitOk(W, ['clone', '-q', `${A}.git`, B]);
    keepPhase(A, 7, fact('30 days', 'src/a.ts:1'));
    keepPhase(B, 8, fact('60 days', 'src/b.ts:1'));
    is('A lands its phase first', gsdt('wt-finish', ['7'], { cwd: A }).status, 0);
    // B's fold push races: just before it, A pushes another commit (once)
    const mark = path.join(W, 'raced');
    hook(path.join(B, '.git'), 'pre-push', `case "$(git -C '${B.replace(/\\/g, '/')}' log -1 --format=%s)" in "domain: fold"*) [ -e '${mark.replace(/\\/g, '/')}' ] || { : > '${mark.replace(/\\/g, '/')}'; git -C '${A.replace(/\\/g, '/')}' pull -q --ff-only origin main && git -C '${A.replace(/\\/g, '/')}' commit -q --allow-empty -m race && git -C '${A.replace(/\\/g, '/')}' push -q origin main; } ;; esac\nexit 0`);
    const b = gsdt('wt-finish', ['8'], { cwd: B });
    is('B: exit 0', b.status, 0, b.out);
    ok('the race happened', exists(mark));
    has('B folded and pushed', b.out, /folded [0-9]+ phase file\(s\).*pushed/);
    has('…and saw the clash', b.out, 'a clash in the knowledge base: approval.window');
    gitOk(B, ['fetch', '-q', 'origin']);
    is('B = origin', gitOut(B, ['rev-parse', 'main']), gitOut(B, ['rev-parse', 'origin/main']));
    const subj = gitOut(B, ['log', '--format=%s', 'origin/main']).split('\n');
    ok('origin has the race commit, and the fold was redone on top of it', subj.indexOf('race') > subj.indexOf('domain: fold what phase-8-p8 learned') && subj.indexOf('domain: fold what phase-8-p8 learned') >= 0);
    is('one fold commit of B on origin', gitOut(B, ['log', '--format=%s', 'origin/main']).split('\n').filter((s) => s === 'domain: fold what phase-8-p8 learned').length, 1);
    has('both disputed on origin', gitOut(B, ['show', 'origin/main:.planning/domain/approval.md']), /disputed\] approval\.window — 30 days[\s\S]*disputed\] approval\.window — 60 days/);
  });

  it('the main checkout stays behind (its own edits are in the way): the fold still reaches origin, the edits stay', () => {
    const main = project(fresh('f4'), '', SEED);
    const before = gitOut(main, ['rev-parse', 'main']);
    keepPhase(main, 7, fact('30 days', 'src/a.ts:1'));
    write(path.join(main, 'f7.txt'), 'someone else is editing\n');
    const r = gsdt('wt-finish', ['7'], { cwd: main });
    is('exit 0', r.status, 0, r.out);
    has('the main checkout was left behind', r.out, 'the main checkout was not moved to the merge');
    has('the fold line', r.out, /folded 1 phase file\(s\) into \.planning\/domain\/: 1 line\(s\) added, 0 changed, pushed/);
    gitOk(main, ['fetch', '-q', 'origin']);
    has('the fact is on origin', gitOut(main, ['show', 'origin/main:.planning/domain/approval.md']), 'approval.window — 30 days');
    is('the local base did not move', gitOut(main, ['rev-parse', 'main']), before);
    is('the edits stay', readLf(path.join(main, 'f7.txt')), 'someone else is editing\n');
  });

  it('a remote that rejects the fold\'s push: the finish exits 0, base = origin, the phase file still unfolded', () => {
    const main = project(fresh('f3'), '', SEED);
    hook(`${main}.git`, 'pre-receive', 'while read old new ref; do case "$(git log -1 --format=%s "$new")" in "domain: fold"*) echo "no direct fold pushes" >&2; exit 1 ;; esac; done\nexit 0');
    keepPhase(main, 7, fact('30 days', 'src/a.ts:1'));
    const r = gsdt('wt-finish', ['7'], { cwd: main });
    is('exit 0', r.status, 0, r.out);
    has('the warning', r.out, /the fold could not be pushed to 'main' \(taken back/);
    gitOk(main, ['fetch', '-q', 'origin']);
    is('base = origin', gitOut(main, ['rev-parse', 'main']), gitOut(main, ['rev-parse', 'origin/main']));
    hasnt('the phase file is not in FOLDED', folded(main), '07-DOMAIN.md');
    hasnt('no fact folded', topic(main), 'approval.window');
    ok('the phase landed', exists(path.join(main, 'f7.txt')));
    has('gsdt-domain status: unfolded', gsdt('domain', ['status'], { cwd: main }).out, '07-DOMAIN.md');
  });
});

// ── gsdt-accept: the owner test (docs/plan-acceptance.md) ───────────────────

// The walk: stands in for src/ui-check.ts in its accept mode. One picture per step; a scenario
// named in WALK_STOP stops at its first step; one named in WALK_SALT gets other picture content
// (its screens changed). Logs the ids it walked.
const WALKER = stubNode(STUBS, 'walker', `
const fs = require('fs'), path = require('path');
const job = process.argv[2];
const rows = fs.readFileSync(job, 'utf8').split('\\n').map((l) => l.split('\\t'));
const val = (k) => (rows.find((r) => r[0] === k) || [])[1];
const out = val('out');
if (process.env.WALK_LOG) fs.appendFileSync(process.env.WALK_LOG, fs.readFileSync(job, 'utf8') + '\\n=====\\n');
if (process.env.WALK_MODE === 'cannot') { fs.writeFileSync(path.join(out, 'error.txt'), 'Playwright not found in this project\\n'); process.exit(2); }
const stop = (process.env.WALK_STOP || '').split(',');
const salt = (process.env.WALK_SALT || '').split(',');
const tasks = rows.filter((r) => r[0] === 'task').map((r) => JSON.parse(r[1]));
const walks = [], shots = [], fails = [];
for (const t of tasks) {
  const w = t.at[0];
  const n = stop.includes(t.id) ? 1 : t.steps.length;
  for (let i = 1; i <= n; i++) {
    const f = t.id.toLowerCase() + '-' + i + '.png';
    fs.writeFileSync(path.join(out, f), 'png ' + t.id + ' ' + i + (salt.includes(t.id) ? ' changed' : '') + '\\n');
    shots.push('- ' + t.id + ' | ' + w + ' | ' + i + ' | ' + t.steps[i - 1].verb + ': ' + t.steps[i - 1].arg + ' | ' + f);
  }
  walks.push('- ' + t.id + ' | ' + w + ' | ' + t.name + ' | ' + n + ' | - | ' + (n === t.steps.length ? 'done' : 'stopped at step 1'));
  if (n !== t.steps.length) fails.push('- C9 | ' + t.id + ' | ' + w + ' | step 2 | no button "Save"');
}
const pageShots = [];
for (const pg of rows.filter((r) => r[0] === 'page').map((r) => r[1])) {
  const f = (pg.replace(/[^A-Za-z0-9]+/g, '') || 'home') + '-375-abcdef.png';
  fs.writeFileSync(path.join(out, f), 'png page ' + pg + '\\n');
  pageShots.push('- ' + pg + ' | 375 | ' + f);
}
if (val('mode') === 'walk') fs.writeFileSync(path.join(out, 'index.html'), '<html></html>\\n');
let md = '---\\nstatus: ' + (fails.length ? 'failed' : 'passed') + '\\ncapture: walk1\\nmode: ' + val('mode') + '\\nfailures: ' + fails.length + '\\n---\\n\\n## Failures\\n\\n' + (fails.join('\\n') || 'None.') + '\\n\\n';
md += '## Shots\\n\\n' + (pageShots.join('\\n') || 'None.') + '\\n\\n';
md += '## Walks\\n\\n' + walks.join('\\n') + '\\n\\n## Walk shots\\n\\n' + shots.join('\\n') + '\\n';
fs.writeFileSync(path.join(out, 'UI-CHECK.md'), md);
process.exit(fails.length ? 1 : 0);
`);

const SCEN = (a2 = '- click: New visit\n- fill: Date = yesterday\n- click: Save\n- see: The date is in the past'): string =>
  `## Scenarios\n\n### A1: A visit can be booked\nreq: R1 "A visit can be booked for today or later."\nstart: /visits\n- click: New visit\n- fill: Name = UAT Ada Lovelace\n- click: Save\n- see: Booked\n\n### A2: A date in the past is refused\nreq: R1 "A visit can be booked for today or later."\nstart: /visits\n${a2}\n\n## Cannot test on a screen\n\n- R2 "The receptionist is told by text message." — no screen shows a text message\n`;
const JUDGE = '## Results\n\n- A1 | pass | the list shows UAT Ada Lovelace, booked | a1-4.png\n- A2 | pass | the form says the date is in the past | a2-4.png\n- A3 | unclear | no picture shows a text message | -\n\n## Retry\n\nNone.\n';

type Acc = { main: string; wt: string; pd: string; dir: string; walkLog: string };
let SERVER: Server | null = null;
/** a project with screens and a phase-7 worktree: the SPEC, the LAYOUT, a passed check with its picture */
function accPhase(conf = ''): Acc {
  const main = project(fresh('acc'), conf, {
    '.planning/domain/INDEX.md': '# Index\n\n- visits.md — visits\n',
    '.planning/domain/visits.md': '# visits\n\n- [decision·confirmed] visits.past — No visit is booked in the past. (3-CONTEXT D-1, 2026-09-15)\n',
  });
  const wt = path.join(path.dirname(main), `${path.basename(main)}-wt7`);
  gitOk(main, ['worktree', 'add', '-q', '-b', 'phase-7-open-approvals', wt]);
  const pd = path.join(wt, '.planning', 'phases', '07-open-approvals');
  write(path.join(pd, '07-SPEC.md'), `# Phase 7 requirements\n\n1. A visit can be booked for today or later.\n2. The receptionist is told by text message.\n\nSee ${wt}/docs/brief.md.\n`);
  write(path.join(pd, '07-LAYOUT.md'), `user: the receptionist\npages: /visits\nurl: http://127.0.0.1:${(SERVER as Server).port}\n\n## Sign in\nstart: /login\n- fill: Email = uat@example.com\n- fill: Password = {env:UAT_PASSWORD}\n- click: Sign in\n\n## Tasks\n\n### T1: Book a visit\nstart: /visits\nat: 375\nbudget: 3\n- click: New visit\n- click: Save\n`);
  write(path.join(pd, '07-UI-CHECK.md'), '---\nstatus: passed\ncapture: capA\n---\n\n## Shots\n\n- /visits | 375 | visits-375-aaaaaa.png\n');
  write(path.join(pd, '07-SHOTS', 'visits-375-aaaaaa.png'), 'png visits\n');
  commit(wt, 'spec, layout, check');
  const dir = fresh('accdir');
  write(path.join(dir, 'tests.md'), SCEN());
  write(path.join(dir, 'judge.md'), JUDGE);
  write(path.join(dir, 'judge2.md'), JUDGE.replace(/\n## Retry[\s\S]*$/, '\n'));
  return { main, wt, pd, dir, walkLog: path.join(dir, 'walk.log') };
}
const accept = (ph: Acc, args: string[], env: Record<string, string> = {}): ReturnType<typeof gsdt> =>
  gsdt('accept', args, { cwd: ph.wt, env: { ACCEPT_DIR: ph.dir, GSD_UI_RUNNER: WALKER, WALK_LOG: ph.walkLog, UAT_PASSWORD: 'hunter2-secret', ...env } });
type Call = { name: string; argv: string[]; cwd: string; stage: string; files: string[]; text: string; input: string; secret: string };
const calls = (ph: Acc): Call[] => (exists(path.join(ph.dir, 'log.jsonl')) ? readLf(path.join(ph.dir, 'log.jsonl')).split('\n').filter(Boolean).map((l) => JSON.parse(l) as Call) : []);
const accOf = (ph: Acc): string => readLf(path.join(ph.pd, '07-ACCEPTANCE.md'));
const testsOf = (ph: Acc): string => readLf(path.join(ph.pd, '07-ACCEPTANCE-TESTS.md'));
const wallCalls = (ph: { dir: string }): { argv: string[]; mode: string }[] => (exists(path.join(ph.dir, 'wall.jsonl')) ? readLf(path.join(ph.dir, 'wall.jsonl')).split('\n').filter(Boolean).map((l) => JSON.parse(l) as { argv: string[]; mode: string }) : []);
const walkedIds = (ph: Acc): string[] => (exists(ph.walkLog) ? readLf(ph.walkLog).split('\n').filter((l) => l.startsWith('task\t')).map((l) => (JSON.parse(l.slice(5)) as { id: string }).id) : []);

describe('gsdt-accept', () => {
  before(async () => {
    SERVER = await startServer(fresh('www'));
  });
  after(() => SERVER?.stop());

  it('run: scenarios in a room with no code, the walk, the judging; the two files; status', () => {
    const ph = accPhase();
    const r = accept(ph, ['run', '7']);
    is('exit 0', r.status, 0, r.out);
    const cs = calls(ph);
    is('two reviewer runs: the scenarios, then the judging', cs.map((c) => c.stage).join(','), 'tests,judge');
    for (const c of cs) {
      is(`${c.stage}: codex`, c.name, 'codex');
      ok(`${c.stage}: the room is outside the repo`, !c.cwd.startsWith(ph.wt) && !c.cwd.startsWith(ph.main) && path.basename(c.cwd).startsWith('gsdt-room-'), c.cwd);
      has(`${c.stage}: the permission profile`, c.argv.join(' '), 'default_permissions="gsdt_room"');
      has(`${c.stage}: …the room readable`, c.argv.join(' '), `"${c.cwd}"="read"`);
      has(`${c.stage}: …no network`, c.argv.join(' '), 'permissions.gsdt_room.network.enabled=false');
      is(`${c.stage}: -C = the room`, c.argv[c.argv.indexOf('-C') + 1], c.cwd);
      hasnt(`${c.stage}: no path to the repo in the room`, c.text, ph.wt);
      hasnt(`${c.stage}: …nor the main checkout`, c.text, ph.main);
      hasnt(`${c.stage}: no path to the repo in the brief`, c.input, ph.wt);
      hasnt(`${c.stage}: no sign-in in the room`, c.text, /## Sign in|uat@example\.com|UAT_PASSWORD/);
      is(`${c.stage}: the secret's value is not in the reviewer's env`, c.secret, '');
      ok(`${c.stage}: the room is removed after`, !exists(c.cwd));
    }
    const [t, j] = cs as [Call, Call];
    is('run 1: the room', t.files.filter((f) => !f.startsWith('domain/')).sort().join(' '), 'JOBS.md PAGES.md PICTURES.md REQUIREMENTS.md pictures/visits-375-aaaaaa.png');
    ok('run 1: the knowledge base', t.files.includes('domain/visits.md'));
    has('run 1: the requirements', t.text, 'A visit can be booked for today or later.');
    has('run 1: the jobs without a budget', t.text, '### T1: Book a visit');
    hasnt('…no budget', t.text, 'budget:');
    has('run 2: the walk and its pictures', j.files.join(' '), 'walk/a1-4.png');
    ok('run 2: no pictures of the check', !j.files.some((f) => f.startsWith('pictures/')));
    has('run 2: SCENARIOS.md', j.files.join(' '), 'SCENARIOS.md');
    // the walk: one width, after the sign-in, in the accept mode, never the env value
    const jl = readLf(ph.walkLog);
    has('walk: mode accept', jl, /^mode\taccept$/m);
    has('walk: the sign-in steps go to the runner', jl, /^signin\t.*\{env:UAT_PASSWORD\}/m);
    hasnt('walk: never the value', jl, 'hunter2-secret');
    is('walk: both scenarios', walkedIds(ph).join(','), 'A1,A2');
    has('walk: one width (the first of the phase)', jl, '"at":[375]');
    ok('pictures in <P>-SHOTS/accept/', exists(path.join(ph.pd, '07-SHOTS', 'accept', 'a1-4.png')));
    // the files
    const tt = testsOf(ph);
    has('TESTS: the spec hash', tt, /^spec: [0-9a-f]{64}$/m);
    has('TESTS: reviewer', tt, /^reviewer: codex$/m);
    has('TESTS: A1', tt, '### A1: A visit can be booked');
    has('TESTS: the cannot line got the next id', tt, /A3: .*text message/);
    const a = accOf(ph);
    has('ACC: passed', a, /^status: passed$/m);
    has('ACC: the capture of the check', a, /^capture: capA$/m);
    has('ACC: read the SPEC', a, /^read: .*07-SPEC\.md/m);
    has('ACC: A1 pass with its picture', a, /^- A1 \| pass \| .* \(a1-4\.png\)$/m);
    has('ACC: A3 unclear', a, /^- A3 \| unclear \|/m);
    has('the result line', r.stdout, '2 pass, 0 fail, 1 unclear');
    has('…how much was seen, counted against the requirements', r.stdout, '  1 of 2 requirements seen working on a screen; 1 needs other evidence (the user checks them in verify-work)\n');
    has('TESTS: the requirement ids the reviewer was given', testsOf(ph), '## Requirements\n\nThe requirement ids the reviewer was given');
    has('…R1 and R2, numbered from the SPEC', testsOf(ph), /^- R1: A visit can be booked for today or later\.\n- R2: The receptionist is told by text message\.$/m);
    has('ACC: the record per requirement', accOf(ph), /^- R1 \| passed \| A1, A2 \| A visit can be booked for today or later\.\n- R2 \| needs other evidence \| A3 \| The receptionist is told by text message\.$/m);
    has('run 1: the ids in the room', t.text, '## The requirement ids');
    has('run 1: …and in the brief', t.input, 'Every requirement has an id (R1, R2)');
    hasnt('…no warning: fewer unclear than passed', r.stdout, '⚠');
    // done: nothing to do; status reads
    const again = accept(ph, ['run', '7']);
    is('again: exit 0', again.status, 0, again.out);
    has('again: nothing to do', again.stdout, 'nothing to do');
    is('again: no reviewer run', calls(ph).length, 2);
    const s = accept(ph, ['status', '7']);
    is('status: exit 0', s.status, 0, s.out);
    has('status: the state', s.stdout, 'ok');
    has('status: the lines', s.stdout, 'A3');
    has('status: how much was seen', s.stdout, 'judged      1 of 2 requirements seen working on a screen; 1 needs other evidence (the user checks them in verify-work)');
    has('status: the requirements', s.stdout, '  R2 | needs other evidence | A3 | The receptionist is told by text message.');
    is('status changes nothing', accOf(ph), a);
  });

  it('run: a filled personas file goes into both rooms, and the briefs play its people; the stub does not', () => {
    const ph = accPhase();
    const pf = path.join(ph.wt, '.planning', 'PERSONAS.md');
    write(pf, '# Personas\n\n<!-- gsd:personas-stub — x -->\n\n## People\n- Mona: front-desk lead\n');
    commit(ph.wt, 'personas stub');
    is('stub: exit 0', accept(ph, ['run', '7']).status, 0);
    for (const c of calls(ph)) {
      ok(`stub, ${c.stage}: no PERSONAS.md in the room`, !c.files.includes('PERSONAS.md'));
      hasnt(`stub, ${c.stage}: the brief names no personas`, c.input, 'PERSONAS.md');
    }
    rmSync(path.join(ph.dir, 'log.jsonl'), { force: true });
    write(pf, `# Personas\n\n## People\n- Mona: front-desk lead at Green Valley Clinic — jobs: books visits; device: office computer; language: en\n\n## World\n- clinic: Green Valley Clinic, 14 Garden Road (notes in ${ph.wt}/docs)\n`);
    commit(ph.wt, 'personas');
    const r = accept(ph, ['run', '7', '--fresh']);
    is('exit 0', r.status, 0, r.out);
    const cs = calls(ph);
    is('both runs', cs.map((c) => c.stage).join(','), 'tests,judge');
    for (const c of cs) {
      ok(`${c.stage}: PERSONAS.md in the room`, c.files.includes('PERSONAS.md'), c.files.join(' '));
      has(`${c.stage}: its people`, c.text, '- Mona: front-desk lead at Green Valley Clinic');
      hasnt(`${c.stage}: no path to the repo`, c.text, ph.wt);
      has(`${c.stage}: the brief lists it`, c.input, '- PERSONAS.md — the people who use the app, and their world');
      has(`${c.stage}: the requirements decide`, c.input.replace(/\s+/g, ' '), 'Only the requirements decide pass or fail, never PERSONAS.md');
    }
    has('run 1: act as the person', (cs[0] as Call).input.replace(/\s+/g, ' '), 'act as the person the scenario is about');
  });

  it('a fail: exit 1; the owner overrules with a reason; a new check walks the kept scenarios again', () => {
    const ph = accPhase();
    write(path.join(ph.dir, 'judge.md'), JUDGE.replace('- A2 | pass | the form says the date is in the past | a2-4.png', '- A2 | fail | the visit was booked for yesterday | a2-4.png'));
    const r = accept(ph, ['run', '7']);
    is('a fail → exit 1', r.status, 1, r.out);
    has('…names the line', r.stdout, 'A2');
    has('…and the overrule', r.stdout, 'gsdt-accept overrule 7');
    has('failed', accOf(ph), /^status: failed$/m);
    is('run again without a change: refused, no reviewer run', accept(ph, ['run', '7']).status, 1);
    is('…no reviewer run', calls(ph).length, 2);
    fails('overrule needs --by "<who>: <why>"', accept(ph, ['overrule', '7', 'A2', '--by', 'Mohamed']));
    fails('overrule: an unknown line', accept(ph, ['overrule', '7', 'A9', '--by', 'Mohamed: fine']));
    fails('overrule: a line that passed', accept(ph, ['overrule', '7', 'A1', '--by', 'Mohamed: fine']));
    const o = accept(ph, ['overrule', '7', 'A2', '--by', 'Mohamed: yesterday is fine for walk-ins']);
    is('overrule: exit 0', o.status, 0, o.out);
    has('the owner line, dated', accOf(ph), /^- A2: accepted \d{4}-\d{2}-\d{2} Mohamed: yesterday is fine for walk-ins$/m);
    has('status: ok now', accept(ph, ['status', '7']).stdout, 'ok');
    // a new check (a new capture): the kept scenarios are walked and judged again; the owner line stays
    write(path.join(ph.pd, '07-UI-CHECK.md'), '---\nstatus: passed\ncapture: capB\n---\n\n## Shots\n\n- /visits | 375 | visits-375-aaaaaa.png\n');
    has('status: stale', accept(ph, ['status', '7']).stdout, 'stale');
    rmSync(ph.walkLog, { force: true });
    const n = accept(ph, ['run', '7']);
    is('rerun: exit 0 (the fail is overruled)', n.status, 0, n.out);
    is('rerun: both walked again', walkedIds(ph).join(','), 'A1,A2');
    is('rerun: the same screens — no reviewer call', calls(ph).map((c) => c.stage).join(','), 'tests,judge');
    has('rerun: says so', n.stdout, '2 scenario(s) walked again: all screens the same, the verdicts stand — no reviewer call');
    has('rerun: the new capture', accOf(ph), /^capture: capB$/m);
    has('rerun: the same failure is still accepted', accOf(ph), /^- A2: accepted /m);
    has('rerun: the fail kept', accOf(ph), /^- A2 \| fail \| /m);
    has('rerun: the owner line kept', accOf(ph), /^- A2: accepted .* Mohamed:/m);
    has('rerun: status ok', accept(ph, ['status', '7']).stdout, /^state +ok$/m);
    // other screens, and another failure under the same number: the owner never saw that one
    write(path.join(ph.pd, '07-UI-CHECK.md'), '---\nstatus: passed\ncapture: capC\n---\n\n## Shots\n\n- /visits | 375 | visits-375-aaaaaa.png\n');
    write(path.join(ph.dir, 'judge.md'), JUDGE.replace('- A2 | pass | the form says the date is in the past | a2-4.png', '- A2 | fail | the visit was booked twice | a2-4.png'));
    const m = accept(ph, ['run', '7'], { WALK_SALT: 'A2' });
    is('another failure: exit 1', m.status, 1, m.out);
    has('…it is in the file', accOf(ph), /^- A2 \| fail \| .*booked twice/m);
    has('…and nobody accepted it', accept(ph, ['status', '7']).stdout, /^state +failed/m);
  });

  // docs/plan-acceptance.md §5: the owner accepted the failure they were shown, whatever comes between
  const YESTERDAY = JUDGE.replace('- A2 | pass | the form says the date is in the past | a2-4.png', '- A2 | fail | the visit was booked for yesterday | a2-4.png');
  const acceptedPhase = (): Acc => {
    const ph = accPhase();
    write(path.join(ph.dir, 'judge.md'), YESTERDAY);
    is('a fail', accept(ph, ['run', '7']).status, 1);
    is('accepted', accept(ph, ['overrule', '7', 'A2', '--by', 'Mohamed: fine for walk-ins']).status, 0);
    has('ok', accept(ph, ['status', '7']).stdout, /^state +ok$/m);
    return ph;
  };
  const newCheck = (ph: Acc, capture: string): void => write(path.join(ph.pd, '07-UI-CHECK.md'), `---\nstatus: passed\ncapture: ${capture}\n---\n\n## Shots\n\n- /visits | 375 | visits-375-aaaaaa.png\n`);

  it('an accepted failure: another one after a retry round, in the same words as the retry, is not accepted', () => {
    const ph = acceptedPhase();
    newCheck(ph, 'capB');
    write(path.join(ph.dir, 'judge.md'), '## Results\n\n- A1 | pass | booked | a1-4.png\n- A2 | retry | the visit was booked twice | -\n- A3 | unclear | no text message | -\n\n## Retry\n\n### A2: A date in the past is refused\nreq: "A visit can be booked for today or later."\nstart: /visits\n- click: New visit\n- fill: Day = yesterday\n- click: Save\n- see: The date is in the past\n');
    write(path.join(ph.dir, 'judge2.md'), '## Results\n\n- A2 | fail | the visit was booked twice | a2-4.png\n');
    const r = accept(ph, ['run', '7'], { WALK_SALT: 'A2' });
    is('exit 1', r.status, 1, r.out);
    hasnt('…not said to be accepted', r.stdout, 'accepted by the owner');
    has('…the step is open', accept(ph, ['status', '7']).stdout, /^state +failed/m);
    // the owner looks at this one too: their new word takes the place of the old one
    is('accepted in its turn', accept(ph, ['overrule', '7', 'A2', '--by', 'Mohamed: known, comes later']).status, 0);
    has('…ok', accept(ph, ['status', '7']).stdout, /^state +ok$/m);
    is('…one owner line', (accOf(ph).match(/^- A2: accepted /gm) ?? []).length, 1);
    fails('the same one twice', accept(ph, ['overrule', '7', 'A2', '--by', 'Mohamed: again']));
  });

  it('an accepted failure: new steps from a retry round are a new test, and the owner is asked again, also in the same words', () => {
    const ph = acceptedPhase();
    newCheck(ph, 'capB');
    write(path.join(ph.dir, 'judge.md'), '## Results\n\n- A1 | pass | booked | a1-4.png\n- A2 | retry | the button is gone | -\n- A3 | unclear | no text message | -\n\n## Retry\n\n### A2: A date in the past is refused\nreq: R2 "The receptionist is told by text message."\nstart: /visits\n- click: New visit\n- fill: Day = yesterday\n- click: Save\n- see: The date is in the past\n');
    write(path.join(ph.dir, 'judge2.md'), '## Results\n\n- A2 | fail | the visit was booked for yesterday | a2-4.png\n');
    const r = accept(ph, ['run', '7'], { WALK_SALT: 'A2' });
    is('exit 1', r.status, 1, r.out);
    hasnt('…not said to be accepted', r.stdout, 'accepted by the owner');
    has('…the step is open', accept(ph, ['status', '7']).stdout, /^state +failed/m);
  });

  for (const old of [false, true]) it(`an accepted failure outlives a test that could not run${old ? ' (a file from before the failure was kept with the word)' : ''}`, () => {
    const ph = acceptedPhase();
    const acc = path.join(ph.pd, '07-ACCEPTANCE.md');
    if (old) {
      write(acc, accOf(ph).replace(/\n## Accepted failures\n[\s\S]*?(?=\n## |$)/, ''));
      hasnt('no such section', accOf(ph), '## Accepted failures');
      has('it still counts', accept(ph, ['status', '7']).stdout, /^state +ok$/m);
    }
    newCheck(ph, 'capB');
    is('the reviewer is at its limit: exit 3', accept(ph, ['run', '7'], { WALK_SALT: 'A2', ACCEPT_MODE: 'limit' }).status, 3);
    has('…error', accOf(ph), /^status: error$/m);
    const r = accept(ph, ['run', '7'], { WALK_SALT: 'A2' });
    is('the same failure again: exit 0', r.status, 0, r.out);
    has('…still accepted', accept(ph, ['status', '7']).stdout, /^state +ok$/m);
    newCheck(ph, 'capC');
    is('the limit once more', accept(ph, ['run', '7'], { WALK_SALT: 'A1,A2', ACCEPT_MODE: 'limit' }).status, 3);
    write(path.join(ph.dir, 'judge.md'), YESTERDAY.replace('booked for yesterday', 'booked twice'));
    is('another failure after it: exit 1', accept(ph, ['run', '7'], { WALK_SALT: 'A1,A2' }).status, 1);
    has('…open', accept(ph, ['status', '7']).stdout, /^state +failed/m);
  });

  it('the retry round: new steps walked and judged once more; a second miss is unclear', () => {
    const ph = accPhase();
    write(path.join(ph.dir, 'judge.md'), '## Results\n\n- A1 | pass | booked | a1-4.png\n- A2 | retry | there is no Date field; it is called Day | -\n- A3 | unclear | no text message | -\n\n## Retry\n\n### A2: A date in the past is refused\nreq: "A visit can be booked for today or later."\nstart: /visits\n- click: New visit\n- fill: Day = yesterday\n- click: Save\n- see: The date is in the past\n');
    write(path.join(ph.dir, 'judge2.md'), '## Results\n\n- A2 | retry | still not there | -\n');
    const r = accept(ph, ['run', '7']);
    is('exit 0', r.status, 0, r.out);
    is('the reviewer: scenarios, judging, the retry round', calls(ph).map((c) => c.stage).join(','), 'tests,judge,judge2');
    is('only the retried scenario is walked again', walkedIds(ph).join(','), 'A1,A2,A2');
    has('the new steps are kept', testsOf(ph), 'fill: Day = yesterday');
    has('a second miss is unclear', accOf(ph), /^- A2 \| unclear \| A date in the past is refused \| a second miss: still not there$/m);
    has('A1 kept', accOf(ph), /^- A1 \| pass \|/m);
  });

  it('an answer that cannot be used is sent back once; twice → exit 3, status: error', () => {
    const ph = accPhase();
    const r = accept(ph, ['run', '7'], { ACCEPT_MODE: 'badonce' });
    is('sent back once, then it counts: exit 0', r.status, 0, r.out);
    has('…said', r.stdout, 'sent back once');
    const cs = calls(ph);
    is('three runs', cs.map((c) => c.stage).join(','), 'tests,tests,judge');
    has('the send-back names the problems', (cs[1] as Call).input, 'Your last answer could not be used');
    const p2 = accPhase();
    const b = accept(p2, ['run', '7'], { ACCEPT_MODE: 'badtwice' });
    is('twice: exit 3', b.status, 3, b.out);
    has('reason=incomplete', b.stderr, 'reason=incomplete');
    has('status: error', accOf(p2), /^status: error$/m);
  });

  it('could not run: exit 3, status: error, never an older pass left in place', () => {
    const passed = (): Acc => {
      const ph = accPhase();
      is('a pass first', accept(ph, ['run', '7']).status, 0);
      return ph;
    };
    // the usage limit
    let ph = passed();
    let r = accept(ph, ['run', '7', '--fresh'], { ACCEPT_MODE: 'limit' });
    is('usage limit: exit 3', r.status, 3, r.out);
    has('…reason', r.stderr, 'reason=usage-limit');
    has('…the fallback is named', r.stderr, '--print-brief');
    has('…status: error', accOf(ph), /^status: error$/m);
    hasnt('…no pass left', accOf(ph), /\| pass \|/);
    has('status says failed', accept(ph, ['status', '7']).stdout, 'failed');
    // the walk could not run
    ph = passed();
    write(path.join(ph.pd, '07-UI-CHECK.md'), '---\nstatus: passed\ncapture: capC\n---\n');
    r = accept(ph, ['run', '7'], { WALK_MODE: 'cannot' });
    is('walk: exit 3', r.status, 3, r.out);
    has('…reason=walk', r.stderr, /reason=walk: .*Playwright not found/);
    has('…status: error', accOf(ph), /^status: error$/m);
    // nothing answers at the app's address
    ph = accPhase();
    write(path.join(ph.pd, '07-LAYOUT.md'), readLf(path.join(ph.pd, '07-LAYOUT.md')).replace(/^url: .*$/m, 'url: http://127.0.0.1:1'));
    r = accept(ph, ['run', '7']);
    is('no app: exit 3', r.status, 3, r.out);
    has('…nothing answers', r.stderr, 'nothing answers at');
    // no passed check
    ph = passed();
    write(path.join(ph.pd, '07-UI-CHECK.md'), '---\nstatus: failed\ncapture: capA\n---\n');
    r = accept(ph, ['run', '7']);
    is('no passed check: exit 3', r.status, 3, r.out);
    has('…reason=no-check', r.stderr, 'reason=no-check');
    hasnt('…no pass left', accOf(ph), /\| pass \|/);
    // no reviewer on PATH
    ph = accPhase();
    r = accept(ph, ['run', '7'], { PATH: pathWithout('codex') });
    is('not installed: exit 3', r.status, 3, r.out);
    has('…reason', r.stderr, 'reason=not-installed');
  });

  it('the wall is checked once, with the run\'s own lines, before codex enters the room', () => {
    const ph = accPhase();
    const r = accept(ph, ['run', '7']);
    is('exit 0', r.status, 0, r.out);
    const wl = wallCalls(ph);
    is('two sandbox reads: inside, then outside', wl.length, 2);
    const run = (calls(ph)[0] as Call).argv;
    for (const c of wl) {
      is('codex sandbox -P gsdt_room', c.argv.slice(0, 2).join(' '), '-P gsdt_room');
      const fsl = c.argv.find((x) => x.startsWith('permissions.gsdt_room.filesystem=')) ?? '';
      ok('the same filesystem line as the run', fsl !== '' && run.includes(fsl), fsl);
      ok('the same network line as the run', c.argv.includes('permissions.gsdt_room.network.enabled=false') && run.includes('permissions.gsdt_room.network.enabled=false'));
      is('cat after --', c.argv[c.argv.indexOf('--') + 1], 'cat');
    }
    const [inside, outside] = wl.map((c) => c.argv[c.argv.length - 1] as string) as [string, string];
    ok('the inside probe is in a room', path.basename(path.dirname(inside)).startsWith('gsdt-room-'), inside);
    ok('the outside probe is a throwaway folder of the check, not the repo', path.basename(path.dirname(outside)).startsWith('gsdt-wallprobe-') && !outside.startsWith(ph.wt) && !outside.startsWith(ph.main), outside);
    ok('…removed after', !exists(path.dirname(outside)));
    ok('the probe is gone before the reviewer enters', !(calls(ph)[0] as Call).files.includes('.gsdt-wall-probe'));
  });

  it('no wall: exit 3 reason=no-wall, status: error, the reviewer never started', () => {
    for (const mode of ['open', 'none', 'broken']) {
      const ph = accPhase();
      is(`${mode}: a pass first`, accept(ph, ['run', '7']).status, 0);
      const before = calls(ph).length;
      const r = accept(ph, ['run', '7', '--fresh'], { WALL_MODE: mode });
      is(`${mode}: exit 3`, r.status, 3, r.out);
      has(`${mode}: reason=no-wall`, r.stderr, 'reason=no-wall');
      has(`${mode}: …says an update is needed`, r.stderr, 'Codex or the toolkit needs an update');
      has(`${mode}: …status: error`, accOf(ph), /^status: error$/m);
      hasnt(`${mode}: …no pass left`, accOf(ph), /\| pass \|/);
      has(`${mode}: status says failed`, accept(ph, ['status', '7']).stdout, 'failed');
      is(`${mode}: the reviewer never started`, calls(ph).length, before);
      if (mode === 'open') has('open: says it read the outside file', r.stderr, 'read a file outside the room');
      if (mode === 'none') has('none: says the inside read failed too', r.stderr, 'could not read a file inside the room');
    }
  });

  it('no wall check with sandbox_mode in the user\'s Codex config (-s read-only) or a Claude reviewer', () => {
    const home = fresh('codexhome');
    write(path.join(home, 'config.toml'), 'sandbox_mode = "read-only"\n');
    const ph = accPhase();
    const r = accept(ph, ['run', '7'], { CODEX_HOME: home, WALL_MODE: 'open' });
    is('legacy: exit 0', r.status, 0, r.out);
    is('legacy: no sandbox call', wallCalls(ph).length, 0);
    has('legacy: -s read-only', (calls(ph)[0] as Call).argv.join(' '), '-s read-only');
    const cl = accPhase('review_provider = claude\n');
    is('claude: exit 0', accept(cl, ['run', '7'], { WALL_MODE: 'open' }).status, 0);
    is('claude: no sandbox call', wallCalls(cl).length, 0);
  });

  it('--print-brief and --from: a fallback helper, one stage at a time', () => {
    const ph = accPhase();
    const b = accept(ph, ['run', '7', '--print-brief']);
    is('--print-brief: exit 0', b.status, 0, b.out);
    has('…the brief', b.stdout, 'Write the test scenarios');
    const room = /Everything you may read is in the folder (\S+?)\. /.exec(b.stdout)?.[1] ?? '';
    ok('…names its room, kept for the helper', room !== '' && exists(path.join(room, 'REQUIREMENTS.md')), b.stdout.slice(0, 400));
    is('…no reviewer run', calls(ph).length, 0);
    fails('--from needs --reviewer', accept(ph, ['run', '7', '--from', path.join(ph.dir, 'tests.md')]));
    const bad = write(path.join(ph.dir, 'bad.md'), 'I think it is fine.\n');
    const nb = accept(ph, ['run', '7', '--from', bad, '--reviewer', 'claude (fallback: codex is out)']);
    is('--from: an answer that does not count → exit 3', nb.status, 3, nb.out);
    ok('…nothing recorded', !exists(path.join(ph.pd, '07-ACCEPTANCE.md')) && !exists(path.join(ph.pd, '07-ACCEPTANCE-TESTS.md')));
    const f1 = accept(ph, ['run', '7', '--from', path.join(ph.dir, 'tests.md'), '--reviewer', 'claude (fallback: codex is out)']);
    is('--from (scenarios): exit 0', f1.status, 0, f1.out);
    ok('…the old room is gone', !exists(room));
    has('…the scenarios recorded with the helper', testsOf(ph), /^reviewer: claude \(fallback: codex is out\)$/m);
    has('…walked, then waits for the judging', f1.stdout, 'Next, the judging');
    is('…both walked', walkedIds(ph).join(','), 'A1,A2');
    const b2 = accept(ph, ['run', '7', '--print-brief']);
    has('the judging brief', b2.stdout, '## Results');
    const f2 = accept(ph, ['run', '7', '--from', path.join(ph.dir, 'judge.md'), '--reviewer', 'claude (fallback: codex is out)']);
    is('--from (judging): exit 0', f2.status, 0, f2.out);
    has('passed', accOf(ph), /^status: passed$/m);
    has('the header names the helper', accOf(ph), /^reviewer: claude \(fallback: codex is out\)$/m);
    is('never the repo\'s reviewer', calls(ph).length, 0);
    fails('done: no brief waits', accept(ph, ['run', '7', '--print-brief']));
  });

  it('only "cannot test" lines: no walk, no judging; each unclear; it counts (0 judged on a screen)', () => {
    const ph = accPhase();
    write(path.join(ph.dir, 'tests.md'), '## Scenarios\n\nNone.\n\n## Cannot test on a screen\n\n- R2 "The receptionist is told by text message." — no screen shows a text message\n- R1 "A visit can be booked for today or later." — only in the database\n');
    const r = accept(ph, ['run', '7']);
    is('exit 0', r.status, 0, r.out);
    is('one reviewer run: the scenarios only', calls(ph).map((c) => c.stage).join(','), 'tests');
    is('nothing walked', walkedIds(ph).join(','), '');
    const a = accOf(ph);
    has('ACC: passed', a, /^status: passed$/m);
    has('ACC: each line unclear', a, /^- A1 \| unclear \| R2 "The receptionist is told by text message\." — no screen shows a text message \| no screen can show it/m);
    has('…A2 too', a, /^- A2 \| unclear \|/m);
    has('the result line', r.stdout, '0 pass, 0 fail, 2 unclear');
    has('…0 seen on a screen', r.stdout, '0 of 2 requirements seen working on a screen; 2 need other evidence (the user checks them in verify-work)');
    has('…the warning', r.stdout, '⚠ no line failed, but most of what was agreed was not seen working on a screen: 2 of 2 requirements need other evidence or have no test');
    const s = accept(ph, ['status', '7']);
    has('status: ok', s.stdout, /^state +ok$/m);
    has('status: verify-work asks these', s.stdout, '? A1 — R2 "The receptionist is told by text message."');
    const again = accept(ph, ['run', '7']);
    has('again: nothing to do', again.stdout, 'nothing to do');
    is('…no reviewer run', calls(ph).length, 1);
  });

  it('the same pictures from changed code: stale, walked again, the verdicts stand; the code: line', () => {
    const ph = accPhase();
    const checkAt = (): void => write(path.join(ph.pd, '07-UI-CHECK.md'), `---\nstatus: passed\ncapture: capA\ncode: ${uiInputsState(ph.wt, ph.pd, '07')}\n---\n\n## Shots\n\n- /visits | 375 | visits-375-aaaaaa.png\n`);
    checkAt();
    const code1 = uiInputsState(ph.wt, ph.pd, '07');
    is('a pass first', accept(ph, ['run', '7']).status, 0);
    has('ACC: the check\'s code', accOf(ph), new RegExp(`^code: ${code1.replace('+', '\\+')}$`, 'm'));
    has('WALK: the check\'s code', readLf(path.join(ph.pd, '07-SHOTS', 'accept', 'WALK.md')), /^code: /m);
    // a change only the owner test walks; the check runs again: byte-identical pictures (the same capture)
    write(path.join(ph.wt, 'app.js'), 'booking = broken\n');
    checkAt();
    const code2 = uiInputsState(ph.wt, ph.pd, '07');
    ok('the code changed', code2 !== code1);
    has('status: stale (older code)', accept(ph, ['status', '7']).stdout, /^state +stale — .*tested older code/m);
    rmSync(ph.walkLog, { force: true });
    const r = accept(ph, ['run', '7']);
    is('rerun: exit 0', r.status, 0, r.out);
    hasnt('…not "already holds"', r.stdout, 'already holds');
    is('rerun: both walked again', walkedIds(ph).join(','), 'A1,A2');
    is('rerun: the same pictures — no reviewer call', calls(ph).map((c) => c.stage).join(','), 'tests,judge');
    has('rerun: the new code', accOf(ph), new RegExp(`^code: ${code2.replace('+', '\\+')}$`, 'm'));
    has('rerun: the step is ok', accept(ph, ['status', '7']).stdout, /^state +ok$/m);
    // a file from before the line: current, never pulled back
    write(path.join(ph.pd, '07-ACCEPTANCE.md'), accOf(ph).replace(/^code: .*\n/m, ''));
    write(path.join(ph.wt, 'app.js'), 'booking = fixed\n');
    checkAt();
    has('no code: line: ok', accept(ph, ['status', '7']).stdout, /^state +ok$/m);
    // overrule keeps the line
    write(path.join(ph.dir, 'judge.md'), JUDGE.replace('- A2 | pass | the form says the date is in the past | a2-4.png', '- A2 | fail | the visit was booked for yesterday | a2-4.png'));
    is('a fail', accept(ph, ['run', '7', '--fresh']).status, 1);
    is('overrule', accept(ph, ['overrule', '7', 'A2', '--by', 'Mohamed: fine']).status, 0);
    has('overrule kept the code: line', accOf(ph), /^code: .+\+/m);
  });

  it('a new check: only the scenarios whose screens changed go to the reviewer; old files are judged again once', () => {
    const ph = accPhase();
    const check = (cap: string): void => void write(path.join(ph.pd, '07-UI-CHECK.md'), `---\nstatus: passed\ncapture: ${cap}\n---\n\n## Shots\n\n- /visits | 375 | visits-375-aaaaaa.png\n`);
    is('a pass first', accept(ph, ['run', '7']).status, 0);
    const walkMd = (): string => readLf(path.join(ph.pd, '07-SHOTS', 'accept', 'WALK.md'));
    has('WALK.md: each picture with its content hash', walkMd(), /^- A1 \| 1 \| click: New visit \| a1-1\.png \| [0-9a-f]{64}$/m);
    has('ACC: what each verdict was judged on', accOf(ph), /^## Walks judged$[\s\S]*^- A1 \| [0-9a-f]{12} \| [0-9a-f]{64}$/m);
    const a1 = (/^- A1 \|.*$/m.exec(accOf(ph)) as RegExpExecArray)[0];
    // A2's screens changed: only A2 (and the "cannot test" line) asked
    check('capB');
    const r = accept(ph, ['run', '7'], { WALK_SALT: 'A2' });
    is('exit 0', r.status, 0, r.out);
    is('one more judging', calls(ph).map((c) => c.stage).join(','), 'tests,judge,judge');
    const j = calls(ph)[2] as Call;
    has('…asks A2 and the cannot line only', j.input, 'Write exactly one line for each of: A2, A3.');
    has('…says A1 stands', j.input, 'A1 is already judged');
    has('…said', r.stdout, '1 verdict(s) stand: their screens are the same as when judged (A1)');
    has('A1: the line as it was', accOf(ph), a1);
    has('the kept line is named', accOf(ph), /^kept: A1$/m);
    has('…and its judging date', accOf(ph), /^judged: \d{4}-\d{2}-\d{2}$/m);
    has('the new capture', accOf(ph), /^capture: capB$/m);
    // a scenario changed in the tests file (same capture): judged again, the other stands
    write(path.join(ph.pd, '07-ACCEPTANCE-TESTS.md'), testsOf(ph).replace('- see: Booked', '- see: Booked for today'));
    rmSync(ph.walkLog, { force: true });
    const e = accept(ph, ['run', '7'], { WALK_SALT: 'A2' });
    is('edited: exit 0', e.status, 0, e.out);
    is('edited: only A1 walked', walkedIds(ph).join(','), 'A1');
    has('edited: A1 asked, A2 stands', (calls(ph)[3] as Call).input, 'Write exactly one line for each of: A1, A3.');
    // a file from before the hashes: the WALK.md without them and ACCEPTANCE.md without ## Walks judged
    write(path.join(ph.pd, '07-SHOTS', 'accept', 'WALK.md'), walkMd().replace(/ \| [0-9a-f]{64}$/gm, ''));
    write(path.join(ph.pd, '07-ACCEPTANCE.md'), accOf(ph).replace(/\n## Walks judged[\s\S]*$/, '\n'));
    is('old files: the step still ok', accept(ph, ['status', '7']).stdout.split('\n')[0], 'state       ok');
    check('capC');
    const o = accept(ph, ['run', '7'], { WALK_SALT: 'A2' });
    is('old files: exit 0', o.status, 0, o.out);
    has('old files: every line judged again', (calls(ph)[4] as Call).input, 'Write exactly one line for each of: A1, A2, A3.');
    has('…and recorded now', accOf(ph), /^## Walks judged$/m);
    // --fresh: everything again
    const f = accept(ph, ['run', '7', '--fresh'], { WALK_SALT: 'A2' });
    is('--fresh: exit 0', f.status, 0, f.out);
    is('--fresh: new scenarios and a new judging', calls(ph).slice(5).map((c) => c.stage).join(','), 'tests,judge');
    has('--fresh: every line', (calls(ph)[6] as Call).input, 'Write exactly one line for each of: A1, A2, A3.');
  });

  it('a kept fail stays a fail: no reviewer call, exit 1, the step failed', () => {
    const ph = accPhase();
    write(path.join(ph.dir, 'judge.md'), JUDGE.replace('- A2 | pass | the form says the date is in the past | a2-4.png', '- A2 | fail | the visit was booked for yesterday | a2-4.png'));
    is('a fail', accept(ph, ['run', '7']).status, 1);
    write(path.join(ph.pd, '07-UI-CHECK.md'), '---\nstatus: passed\ncapture: capB\n---\n');
    const r = accept(ph, ['run', '7']);
    is('exit 1', r.status, 1, r.out);
    has('…no reviewer call', r.stdout, 'no reviewer call');
    is('…none', calls(ph).length, 2);
    has('the fail kept', accOf(ph), /^- A2 \| fail \| A date in the past is refused \| the visit was booked for yesterday \(a2-4\.png\)$/m);
    has('status: failed', accOf(ph), /^status: failed$/m);
    has('the step: failed', accept(ph, ['status', '7']).stdout, /^state +failed/m);
  });

  it('a verdict citing another scenario\'s picture: refused and sent back', () => {
    const ph = accPhase();
    write(path.join(ph.dir, 'judge.md'), JUDGE.replace('| a2-4.png', '| a1-4.png'));
    const r = accept(ph, ['run', '7']);
    is('twice the same: exit 3', r.status, 3, r.out);
    has('…sent back once', r.stdout, 'sent back once');
    const cs = calls(ph);
    is('the judging asked twice', cs.map((c) => c.stage).join(','), 'tests,judge,judge');
    has('the send-back names it', (cs[2] as Call).input, "A2: a1-4.png is a picture of another scenario: a pass names a picture of A2's own walk (a2-1.png, a2-2.png, a2-3.png, a2-4.png)");
    has('reason=incomplete', r.stderr, 'reason=incomplete');
  });

  it('a scenario whose walk stopped early cannot pass: the pass is sent back once, then exit 3; a fail counts', () => {
    const ph = accPhase();
    write(path.join(ph.dir, 'judge.md'), JUDGE.replace('| a2-4.png', '| a2-1.png'));
    const r = accept(ph, ['run', '7'], { WALK_STOP: 'A2' });
    is('a pass twice: exit 3', r.status, 3, r.out);
    has('…sent back once', r.stdout, 'sent back once');
    const cs = calls(ph);
    is('the judging asked twice', cs.map((c) => c.stage).join(','), 'tests,judge,judge');
    has('the brief says it cannot pass', (cs[1] as Call).input, 'A2 stopped before its end');
    has('the send-back names it', (cs[2] as Call).input, 'A2: its walk stopped before the end (a step could not be done): a pass is not an answer');
    has('reason=incomplete', r.stderr, 'reason=incomplete');
    const p2 = accPhase();
    write(path.join(p2.dir, 'judge.md'), JUDGE.replace('| pass | the form says the date is in the past | a2-4.png', '| fail | there is no Save button | a2-1.png'));
    const f = accept(p2, ['run', '7'], { WALK_STOP: 'A2' });
    is('a fail: exit 1', f.status, 1, f.out);
    has('…recorded', accOf(p2), /^- A2 \| fail \| .*\(a2-1\.png\)$/m);
  });

  it('requirements left out: sent back once with the list; still out → recorded as no test, asked in verify-work', () => {
    const ph = accPhase();
    write(path.join(ph.dir, 'tests.md'), SCEN().replace(/\n## Cannot test on a screen[\s\S]*$/, '\n## Cannot test on a screen\n\nNone.\n'));
    write(path.join(ph.dir, 'judge.md'), JUDGE.replace(/^- A3 .*\n/m, ''));
    const r = accept(ph, ['run', '7']);
    is('exit 0 (no test never fails by itself)', r.status, 0, r.out);
    is('the scenarios sent back once', calls(ph).map((c) => c.stage).join(','), 'tests,tests,judge');
    has('…with the list', (calls(ph)[1] as Call).input, "no scenario's req: and no \"Cannot test\" line names R2");
    has('…said', r.stdout, 'leaves requirements out');
    has('…and what stays out is recorded', r.stdout, '⚠ no scenario and no "cannot test" line names R2: recorded as no test');
    has('ACC: R2 no test', accOf(ph), /^- R2 \| no test \| - \| The receptionist is told by text message\.$/m);
    has('ACC: R1 passed', accOf(ph), /^- R1 \| passed \| A1, A2 \|/m);
    has('the line', r.stdout, '1 of 2 requirements seen working on a screen; 1 has no test: R2 (the user checks them in verify-work)');
    has('…named', r.stdout, '? R2 The receptionist is told by text message.: no scenario tested it');
    const s = accept(ph, ['status', '7']);
    has('status: ok', s.stdout, /^state +ok$/m);
    has('status: verify-work asks it', s.stdout, '? R2 — The receptionist is told by text message. (no scenario tested it)');
    // a fail names its requirement failed
    const f = accPhase();
    write(path.join(f.dir, 'judge.md'), JUDGE.replace('- A2 | pass | the form says the date is in the past | a2-4.png', '- A2 | fail | the visit was booked for yesterday | a2-4.png'));
    is('a fail: exit 1', accept(f, ['run', '7']).status, 1);
    has('R1 failed', accOf(f), /^- R1 \| failed \| A1, A2 \|/m);
    is('overrule keeps the record', accept(f, ['overrule', '7', 'A2', '--by', 'Mohamed: fine']).status, 0);
    has('…R1 still recorded', accOf(f), /^- R1 \| failed \| A1, A2 \|/m);
  });

  it('claude as the reviewer: restricted to the room, no MCP servers', () => {
    const ph = accPhase('review_provider = claude\n');
    is('exit 0', accept(ph, ['run', '7']).status, 0);
    const c = calls(ph)[0] as Call;
    is('claude', c.name, 'claude');
    is('argv', JSON.stringify(c.argv), JSON.stringify(['--restricted', '--strict-mcp-config', '--permission-prompts', 'none', '--tools', 'Read,Grep,Glob', '-p', '-']));
    ok('cwd = the room', path.basename(c.cwd).startsWith('gsdt-room-'));
  });

  it('ui_reset before the walk: it runs once in the checkout, and one that fails stops the run before any picture', () => {
    const ph = accPhase(), log = path.join(ph.dir, 'resets'), conf = readLf(path.join(ph.main, '.gsd.conf'));
    write(path.join(ph.main, '.gsd.conf'), `${conf}ui_reset = pwd >> '${log}'\n`);
    is('exit 0', accept(ph, ['run', '7']).status, 0);
    is('once, in the worktree', readLf(log).trim().split('\n').map((x) => path.basename(x)).join(), path.basename(ph.wt));
    const bad = accPhase();
    write(path.join(bad.main, '.gsd.conf'), `${readLf(path.join(bad.main, '.gsd.conf'))}ui_reset = echo no such table; exit 3\n`);
    const r = accept(bad, ['run', '7']);
    ok('not 0', r.status !== 0, r.out);
    has('says why', r.out, 'no such table');
    is('no walk', walkedIds(bad).length, 0);
  });

  it('the reviewer per session: not set → the other agent; the same AI → the warning and same-ai: yes; the file counts', () => {
    const un = accPhase();
    const r0 = accept(un, ['run', '7'], { GSD_SESSION_PROVIDER: 'codex' });
    is('a Codex session, not set: exit 0', r0.status, 0, r0.out);
    is('…claude runs', (calls(un)[0] as Call).name, 'claude');
    hasnt('…no same-ai line', accOf(un), /^same-ai:/m);
    const own = accPhase('review_provider = codex\n');
    const r = accept(own, ['run', '7'], { GSD_SESSION_PROVIDER: 'codex' });
    is('codex reviews codex: exit 0', r.status, 0, r.out);
    is('…codex runs', (calls(own)[0] as Call).name, 'codex');
    has('…the warning on stderr', r.stderr, '⚠ gsdt-accept run: the reviewer is the same AI as the builder (review_provider = codex, and codex runs this session)');
    has('…same-ai: yes under the reviewer line', accOf(own), /^reviewer: codex\nsame-ai: yes\ncapture: /);
    has('…it still passed', accOf(own), /^status: passed$/m);
    is('…and it is done: nothing to run again', accept(own, ['run', '7'], { GSD_SESSION_PROVIDER: 'codex' }).status, 0);
    const cl = accPhase('review_provider = codex\n');
    const c = accept(cl, ['run', '7'], { GSD_SESSION_PROVIDER: 'claude' });
    is('a Claude session, review_provider = codex: exit 0', c.status, 0, c.out);
    hasnt('…no warning', c.stderr, 'same AI');
    hasnt('…no line', accOf(cl), /^same-ai:/m);
  });

  it('refusals: not in a phase worktree, no screens, acceptance = off; usage → 64', () => {
    const ph = accPhase();
    const m = gsdt('accept', ['run', '7'], { cwd: ph.main, env: { ACCEPT_DIR: ph.dir } });
    is('the main checkout: exit 1', m.status, 1, m.out);
    has('…names the phase worktree', m.stderr, 'phase');
    is('another phase\'s number: exit 1', accept(ph, ['run', '8']).status, 1);
    is('no subcommand: 64', accept(ph, []).status, 64);
    is('an unknown subcommand: 64', accept(ph, ['judge', '7']).status, 64);
    is('an unknown flag: 64', accept(ph, ['run', '7', '--nope']).status, 64);
    is('--help: 0', accept(ph, ['--help']).status, 0);
    rmSync(path.join(ph.pd, '07-LAYOUT.md'));
    const n = accept(ph, ['run', '7']);
    is('no screens: exit 1', n.status, 1, n.out);
    has('…why', n.stderr, 'no owner test');
    const off = accPhase('acceptance = off\n');
    is('acceptance = off: exit 1', accept(off, ['run', '7']).status, 1);
    is('…no reviewer run', calls(off).length, 0);
  });
});

// ── gsdt-accept audit: a closed phase, or no phase at all (docs/plan-acceptance.md §8) ──

/** every file under a folder, with its text */
const filesOf = (d: string): { f: string; text: string }[] => {
  const list = (x: string): string[] => readdirSync(x, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? list(path.join(x, e.name)) : [path.join(x, e.name)]));
  return exists(d) ? list(d).map((f) => ({ f, text: readFileSync(f, 'utf8') })) : [];
};

describe('gsdt-accept audit', () => {
  let WWW: Server | null = null;
  before(async () => {
    WWW = await startServer(fresh('www-audit'));
  });
  after(() => WWW?.stop());
  const url = (): string => `http://127.0.0.1:${(WWW as Server).port}`;
  const LAYOUT = (u: string, pages = '/visits'): string =>
    `user: the receptionist\npages: ${pages}\nurl: ${u}\n\n## Sign in\nstart: /login\n- fill: Email = uat@example.com\n- fill: Password = {env:UAT_PASSWORD}\n- click: Sign in\n\n## Tasks\n\n### T1: Book a visit\nstart: /visits\nat: 375\nbudget: 3\n- click: New visit\n- click: Save\n`;
  const SPEC7 = '# Phase 7 requirements\n\n1. A visit can be booked for today or later.\n2. The receptionist is told by text message.\n';
  type Aud = { main: string; dir: string; walkLog: string; tmp: string };
  /** a project whose phase 7 landed (its folder on main, no branch) and phase 8 older than the UI gates */
  function landed(conf = ''): Aud {
    const main = project(fresh('aud'), conf, {
      '.planning/domain/INDEX.md': '# Index\n\n- visits.md — visits\n',
      '.planning/domain/visits.md': '# visits\n\n- [decision·confirmed] visits.past — No visit is booked in the past. (3-CONTEXT D-1, 2026-09-15)\n',
      '.planning/phases/07-visits/07-SPEC.md': SPEC7,
      '.planning/phases/07-visits/07-LAYOUT.md': LAYOUT(url()),
      '.planning/phases/08-old/08-01-PLAN.md': 'x\n',
    });
    write(path.join(main, '.planning/ROADMAP.md'), '# Roadmap\n\n### Phase 7: Visits\n\n**Goal**: book visits\n\n### Phase 8: Old\n\n**Goal**: the old list of visits\n');
    commit(main, 'roadmap');
    const dir = fresh('auddir');
    write(path.join(dir, 'tests.md'), SCEN());
    write(path.join(dir, 'judge.md'), JUDGE);
    write(path.join(dir, 'judge2.md'), JUDGE.replace(/\n## Retry[\s\S]*$/, '\n'));
    const tmp = fresh('audtmp');
    write(path.join(tmp, '.keep'), '');
    return { main, dir, walkLog: path.join(dir, 'walk.log'), tmp };
  }
  const audit = (a: Aud, args: string[], env: Record<string, string> = {}, cwd = a.main): ReturnType<typeof gsdt> =>
    gsdt('accept', ['audit', ...args], { cwd, env: { ACCEPT_DIR: a.dir, GSD_UI_RUNNER: WALKER, WALK_LOG: a.walkLog, UAT_PASSWORD: 'hunter2-secret', TMPDIR: a.tmp, ...env } });
  const acalls = (a: Aud): Call[] => (exists(path.join(a.dir, 'log.jsonl')) ? readLf(path.join(a.dir, 'log.jsonl')).split('\n').filter(Boolean).map((l) => JSON.parse(l) as Call) : []);
  const outOf = (a: Aud): string => {
    const d = readdirSync(a.tmp).filter((x) => x.startsWith('gsdt-audit-'));
    is('one audit folder in the temp dir', d.length, 1);
    return path.join(a.tmp, d[0] as string);
  };
  const clean = (a: Aud): void => is('nothing written into the repo', gitOut(a.main, ['status', '--porcelain', '--untracked-files=all']), '');
  const noSecret = (what: string, d: string): void => {
    for (const x of filesOf(d)) hasnt(`${what}: ${path.basename(x.f)} has no {env:} value`, x.text, 'hunter2-secret');
  };
  const modes = (a: Aud): string[] => (exists(a.walkLog) ? readLf(a.walkLog).split('\n').filter((l) => l.startsWith('mode\t')).map((l) => l.slice(5)) : []);

  it('--phase <N> of a landed phase: fresh pictures, the room, the walk, the judging; the files in a temp folder, none in the repo', () => {
    const a = landed();
    const r = audit(a, ['--phase', '7']);
    is('exit 0', r.status, 0, r.out);
    const out = outOf(a);
    ok('the folder is named for the phase', path.basename(out).startsWith('gsdt-audit-7-07-LAYOUT-'), out);
    is('the pictures first (walk mode), then the scenarios (accept mode)', modes(a).join(','), 'walk,accept');
    const cs = acalls(a);
    is('two reviewer runs', cs.map((c) => c.stage).join(','), 'tests,judge');
    const [t, j] = cs as [Call, Call];
    for (const c of cs) {
      ok(`${c.stage}: the room is outside the repo`, path.basename(c.cwd).startsWith('gsdt-room-') && !c.cwd.startsWith(a.main), c.cwd);
      has(`${c.stage}: the permission profile`, c.argv.join(' '), 'default_permissions="gsdt_room"');
      hasnt(`${c.stage}: no path to the repo in the room`, c.text, a.main);
      hasnt(`${c.stage}: …nor in the brief`, c.input, a.main);
      hasnt(`${c.stage}: …nor the audit's folder`, c.text + c.input, out);
      hasnt(`${c.stage}: no sign-in in the room`, c.text, /## Sign in|uat@example\.com|UAT_PASSWORD/);
      is(`${c.stage}: the secret is not in the reviewer's env`, c.secret, '');
      ok(`${c.stage}: the room is removed after`, !exists(c.cwd));
    }
    has('run 1: the fresh pictures of the page', t.files.join(' '), 'pictures/visits-375-abcdef.png');
    has('run 1: …and of the walked job', t.files.join(' '), 'pictures/t1-1.png');
    has("run 1: the phase's requirements", t.text, 'A visit can be booked for today or later.');
    ok('run 1: the knowledge base', t.files.includes('domain/visits.md'));
    has('run 1: the brief names the phase', t.input, 'You are the business owner of phase 7 of a product.');
    has('run 2: the walk', j.files.join(' '), 'walk/a1-4.png');
    // the files
    const acc = readLf(path.join(out, 'ACCEPTANCE.md'));
    has('ACCEPTANCE.md: capture: audit', acc, /^capture: audit$/m);
    has('…status: passed', acc, /^status: passed$/m);
    has('…read the SPEC', acc, /^read: 07-SPEC\.md$/m);
    has('…names the audit', acc, /^# Owner test \(audit\): phase 7$/m);
    has('…written by the audit', acc, `Written by \`gsdt-accept audit --phase 7 --out ${out}\``);
    hasnt('…no owner section', acc, '## Owner');
    has('ACCEPTANCE-TESTS.md', readLf(path.join(out, 'ACCEPTANCE-TESTS.md')), '### A1: A visit can be booked');
    has('FIXES.md: nothing to fix', readLf(path.join(out, 'FIXES.md')), 'No fail line');
    ok('the pictures, the sheet, the walk', exists(path.join(out, 'pictures', 'SHOTS.md')) && exists(path.join(out, 'pictures', 'index.html')) && exists(path.join(out, 'walk', 'WALK.md')) && exists(path.join(out, 'walk', 'a1-4.png')));
    has('the result line', r.stdout, '2 pass, 0 fail, 1 unclear');
    has('…how much was seen (an audit: by hand)', r.stdout, '1 of 2 requirements seen working on a screen; 1 needs other evidence (check them by hand)');
    has('…where the files are', r.stdout, path.join(out, 'ACCEPTANCE.md'));
    ok('no run folder left', !exists(path.join(out, 'pictures', '.run')) && !exists(path.join(out, 'walk', '.run')));
    noSecret('the audit', out);
    hasnt('the walks: never the value', readLf(a.walkLog), 'hunter2-secret');
    has('the sign-in reaches the runner as a slot', readLf(a.walkLog), /^signin\t.*\{env:UAT_PASSWORD\}/m);
    clean(a);
    ok('nothing reads an audit: no phase file', !exists(path.join(a.main, '.planning/phases/07-visits/07-ACCEPTANCE.md')));
  });

  it('a fail: exit 0, FIXES.md lists it (the requirement, what was seen, the picture)', () => {
    const a = landed();
    write(path.join(a.dir, 'judge.md'), JUDGE.replace('- A2 | pass | the form says the date is in the past | a2-4.png', '- A2 | fail | the visit was booked for yesterday | a2-4.png'));
    const r = audit(a, ['--phase', '7']);
    is('a fail is a result: exit 0', r.status, 0, r.out);
    const out = outOf(a);
    has('failed', readLf(path.join(out, 'ACCEPTANCE.md')), /^status: failed$/m);
    has('said', r.stdout, '✖ A2 A date in the past is refused: the visit was booked for yesterday (walk/a2-4.png)');
    has('…the fixes', r.stdout, `gsdt-batch --file ${path.join(out, 'FIXES.md')}`);
    const fx = readLf(path.join(out, 'FIXES.md'));
    is('one item, the fail line', fx.split('\n').filter((l) => l.startsWith('- ')).join('\n'), '- A2 A date in the past is refused — requirement R1: "A visit can be booked for today or later." — seen: the visit was booked for yesterday — picture: walk/a2-4.png');
    clean(a);
  });

  it('<file> --reqs <file> in any folder: no phase, codex by default; --reviewer claude; gemini and unknown refused', () => {
    const a = landed();
    const any = fresh('anyfolder');
    write(path.join(any, 'pages.md'), LAYOUT(url()));
    write(path.join(any, 'reqs.md'), '# What the clinic wants\n\n1. A visit can be booked for today or later.\n');
    const out = path.join(any, 'out');
    const r = audit(a, ['pages.md', '--reqs', 'reqs.md', '--out', out], {}, any);
    is('exit 0', r.status, 0, r.out);
    const cs = acalls(a);
    is('codex by default', cs.map((c) => c.name).join(','), 'codex,codex');
    has('the brief: no phase', (cs[0] as Call).input, 'You are the business owner of a product, and these screens are yours to test.');
    has('the requirements file', (cs[0] as Call).text, 'What the clinic wants');
    ok('no knowledge base (no repo)', !(cs[0] as Call).files.some((f) => f.startsWith('domain/')));
    hasnt('no path of the folder in the room', (cs[0] as Call).text + (cs[0] as Call).input, any);
    const acc = readLf(path.join(out, 'ACCEPTANCE.md'));
    has('read: the file', acc, /^read: reqs\.md$/m);
    has('…these screens', acc, /^# Owner test \(audit\): these screens$/m);
    noSecret('the audit', out);
    // --reviewer claude, into the same folder (an audit wrote it): it starts over
    const c = audit(a, ['pages.md', '--reqs', 'reqs.md', '--out', out, '--reviewer', 'claude'], {}, any);
    is('claude: exit 0', c.status, 0, c.out);
    is('claude ran', acalls(a).slice(2).map((x) => x.name).join(','), 'claude,claude');
    has('…the header names it', readLf(path.join(out, 'ACCEPTANCE.md')), /^reviewer: claude$/m);
    is('gemini: 64', audit(a, ['pages.md', '--reqs', 'reqs.md', '--reviewer', 'gemini'], {}, any).status, 64);
    is('unknown: 64', audit(a, ['pages.md', '--reqs', 'reqs.md', '--reviewer', 'nope'], {}, any).status, 64);
    // agy has no run: exit 3, the fallback is named
    const g = audit(a, ['pages.md', '--reqs', 'reqs.md', '--out', out, '--reviewer', 'agy'], {}, any);
    is('agy: exit 3', g.status, 3, g.out);
    has('…reason', g.stderr, 'reason=no-run-for-provider');
    has('…the fallback, with the same folder', g.stderr, `--out ${out} --print-brief`);
    has('…recorded', readLf(path.join(out, 'ACCEPTANCE.md')), /^status: error$/m);
    has('…FIXES.md says so', readLf(path.join(out, 'FIXES.md')), 'could not run');
  });

  it("--phase <N> <file>: the phase's requirements, your page file; a phase older than the UI gates", () => {
    const a = landed();
    const pf = write(path.join(fresh('pf'), 'old-pages.md'), LAYOUT(url(), '/old-visits'));
    const n = audit(a, ['--phase', '8']);
    is('no LAYOUT: exit 3', n.status, 3, n.out);
    has('…reason, and the file to write', n.stderr, /reason=no-pages: phase 8 has no 08-LAYOUT\.md \(it is older than the UI gates\): write a page file/);
    is('…no folder made', readdirSync(a.tmp).filter((x) => x.startsWith('gsdt-audit-')).length, 0);
    const r = audit(a, ['--phase', '8', pf]);
    is('with a page file: exit 0', r.status, 0, r.out);
    const t = acalls(a)[0] as Call;
    has('the roadmap section of phase 8', t.text, 'the old list of visits');
    has('the pages of the file', t.text, '/old-visits');
    has('read: the roadmap', readLf(path.join(outOf(a), 'ACCEPTANCE.md')), /^read: \.planning\/ROADMAP\.md/m);
    clean(a);
  });

  it('the out folder: never in the repo, never a folder no audit wrote; a run that could not run leaves no older result', () => {
    const a = landed();
    const inRepo = audit(a, ['--phase', '7', '--out', path.join(a.main, 'audit')]);
    is('inside the repo: 64', inRepo.status, 64, inRepo.out);
    has('…why', inRepo.stderr, 'is inside the repo');
    is('the repo itself: 64', audit(a, ['--phase', '7', '--out', a.main]).status, 64);
    clean(a);
    const theirs = fresh('theirs');
    write(path.join(theirs, 'notes.txt'), 'mine\n');
    const t = audit(a, ['--phase', '7', '--out', theirs]);
    is('not empty, not an audit: 64', t.status, 64, t.out);
    ok('…untouched', readdirSync(theirs).join(',') === 'notes.txt');
    is('no reviewer run yet', acalls(a).length, 0);
    // an audit, then one that could not run in the same folder: the old result does not stay
    const out = fresh('auditout');
    is('a pass first', audit(a, ['--phase', '7', '--out', out]).status, 0);
    has('…passed', readLf(path.join(out, 'ACCEPTANCE.md')), /^status: passed$/m);
    const c = audit(a, ['--phase', '7', '--out', out], { WALK_MODE: 'cannot' });
    is('the pictures could not be taken: exit 3', c.status, 3, c.out);
    has('…reason=pictures', c.stderr, /reason=pictures: .*Playwright not found/);
    const acc = readLf(path.join(out, 'ACCEPTANCE.md'));
    has('…status: error', acc, /^status: error$/m);
    hasnt('…no pass left', acc, /\| pass \|/);
    has('…FIXES.md says it could not run', readLf(path.join(out, 'FIXES.md')), 'could not run');
    ok('…no old walk or pictures', !exists(path.join(out, 'walk', 'a1-4.png')) && !exists(path.join(out, 'pictures', 'visits-375-abcdef.png')));
    // the usage limit in the middle
    const l = audit(a, ['--phase', '7', '--out', out], { ACCEPT_MODE: 'limit' });
    is('usage limit: exit 3', l.status, 3, l.out);
    has('…reason', l.stderr, 'reason=usage-limit');
    has('…status: error', readLf(path.join(out, 'ACCEPTANCE.md')), /^status: error$/m);
    // no wall: the reviewer never starts
    const before = acalls(a).length;
    const nw = audit(a, ['--phase', '7', '--out', out], { WALL_MODE: 'open' });
    is('no wall: exit 3', nw.status, 3, nw.out);
    has('…reason=no-wall', nw.stderr, 'reason=no-wall');
    has('…status: error', readLf(path.join(out, 'ACCEPTANCE.md')), /^status: error$/m);
    has('…FIXES.md says it could not run', readLf(path.join(out, 'FIXES.md')), 'reason=no-wall');
    is('…the reviewer never started', acalls(a).length, before);
    clean(a);
  });

  it('--remote: a url: that is not this machine is refused without it (look-alikes too)', () => {
    const a = landed();
    const any = fresh('remote');
    write(path.join(any, 'reqs.md'), '1. A visit can be booked.\n');
    const port = (WWW as Server).port;
    for (const u of ['https://clinic.example.com', `http://localhost.example.com:${port}`, `http://127.0.0.1.example.com:${port}`]) {
      write(path.join(any, 'pages.md'), LAYOUT(u));
      const r = audit(a, ['pages.md', '--reqs', 'reqs.md'], {}, any);
      is(`${u}: exit 3`, r.status, 3, r.out);
      has(`${u}: reason=remote`, r.stderr, 'reason=remote');
      has(`${u}: …the way`, r.stderr, 'add --remote');
    }
    is('no reviewer run, no walk', acalls(a).length + modes(a).length, 0);
    is('no folder made', readdirSync(a.tmp).filter((x) => x.startsWith('gsdt-audit-')).length, 0);
    // an older audit in --out is marked
    const out = fresh('remoteout');
    write(path.join(any, 'pages.md'), LAYOUT(url()));
    is('a pass first', audit(a, ['pages.md', '--reqs', 'reqs.md', '--out', out], {}, any).status, 0);
    write(path.join(any, 'pages.md'), LAYOUT('https://clinic.example.com'));
    is('refused: exit 3', audit(a, ['pages.md', '--reqs', 'reqs.md', '--out', out], {}, any).status, 3);
    has('…the old pass is not left', readLf(path.join(out, 'ACCEPTANCE.md')), /^status: error\nreason: remote$/m);
    // with --remote it is tried (and here nothing answers)
    write(path.join(any, 'pages.md'), LAYOUT('http://127.0.0.1.example.invalid'));
    const r = audit(a, ['pages.md', '--reqs', 'reqs.md', '--remote'], {}, any);
    is('--remote: tried', r.status, 3, r.out);
    has('…not refused for the host', r.stderr, 'reason=app');
  });

  it('a fallback helper: --print-brief and --from, one stage at a time in the same --out', () => {
    const a = landed('review_provider = agy\n');
    const out = fresh('fbout');
    const n = audit(a, ['--phase', '7', '--out', out]);
    is('agy: exit 3', n.status, 3, n.out);
    is('…before any picture is taken', modes(a).length, 0);
    has('…the fallback lines', n.stderr, `gsdt-accept audit --phase 7 --out ${out} --print-brief`);
    const b = audit(a, ['--phase', '7', '--out', out, '--print-brief']);
    is('--print-brief: exit 0', b.status, 0, b.out);
    has('…the brief', b.stdout, 'Write the test scenarios');
    has('…the folder on stderr', b.stderr, `--out ${out} --from <file>`);
    const from = (f: string): ReturnType<typeof gsdt> => audit(a, ['--phase', '7', '--out', out, '--from', path.join(a.dir, f), '--reviewer', 'claude (fallback: agy has no run)']);
    const f1 = from('tests.md');
    is('--from (scenarios): exit 0', f1.status, 0, f1.out);
    has('…walked, waits for the judging', f1.stdout, 'Next, the judging');
    is('…the pictures once (for the brief), then the walk', modes(a).join(','), 'walk,accept');
    const b2 = audit(a, ['--phase', '7', '--out', out, '--print-brief']);
    has('the judging brief', b2.stdout, '## Results');
    is('…no new pictures', modes(a).join(','), 'walk,accept');
    const f2 = from('judge.md');
    is('--from (judging): exit 0', f2.status, 0, f2.out);
    has('passed, by the helper', readLf(path.join(out, 'ACCEPTANCE.md')), /^reviewer: claude \(fallback: agy has no run\)$/m);
    ok('FIXES.md', exists(path.join(out, 'FIXES.md')));
    is('never a reviewer run', acalls(a).length, 0);
    is('done: --from has no brief waiting → 64', from('judge.md').status, 64);
    clean(a);
  });

  it('usage: the forms, the flags that go with audit only; review_provider; --reviewer in a set-up repo', () => {
    const a = landed();
    const u = (args: string[], what: string): void => is(`${what}: 64`, audit(a, args).status, 64);
    u([], 'nothing');
    u(['--phase', '7', '--reqs', 'x.md'], '--phase and --reqs');
    u(['pages.md'], 'a file without --reqs');
    u(['--reqs', 'x.md'], '--reqs alone');
    u(['--phase', '7', 'a.md', 'b.md'], 'two files');
    u(['--phase', '7', '--by', 'Mo: x'], '--by');
    u(['--phase', '7', '--fresh'], '--fresh');
    u(['--phase', '7', '--reviewer', 'claude'], '--reviewer in a set-up repo');
    u(['--phase', '7', '--from', 'x.md'], '--from without --reviewer');
    u(['--phase', '7', '--print-brief', '--from', 'x.md', '--reviewer', 'c'], '--print-brief with --from');
    is('--phase with run: 64', gsdt('accept', ['run', '7', '--phase', '7'], { cwd: a.main }).status, 64);
    is('--remote with status: 64', gsdt('accept', ['status', '7', '--remote'], { cwd: a.main }).status, 64);
    const g = landed('review_provider = gemini\n');
    is('review_provider = gemini: 64', audit(g, ['--phase', '7']).status, 64);
    is('no reviewer run', acalls(a).length + acalls(g).length, 0);
    clean(a);
  });
});

describe('gsdt-accept overrule on the base (a landed phase)', () => {
  before(async () => {
    SERVER = await startServer(fresh('www-ov'));
  });
  after(() => SERVER?.stop());
  it('in the main checkout on the base, once the branch is gone: the owner line, the commit line, no commit', () => {
    const ph = accPhase();
    write(path.join(ph.dir, 'judge.md'), JUDGE.replace('- A2 | pass | the form says the date is in the past | a2-4.png', '- A2 | fail | the visit was booked for yesterday | a2-4.png'));
    is('a fail', accept(ph, ['run', '7']).status, 1);
    commit(ph.wt, 'owner test');
    const ov = (args: string[]): ReturnType<typeof gsdt> => gsdt('accept', ['overrule', ...args], { cwd: ph.main });
    // not landed yet: the branch is here
    const early = ov(['7', 'A2', '--by', 'Mo: fine']);
    is('the branch is still here: exit 1', early.status, 1, early.out);
    has('…why', early.stderr, 'has not landed');
    // land it: merge, remove the worktree and the branch
    gitOk(ph.main, ['merge', '-q', '--no-edit', 'phase-7-open-approvals']);
    gitOk(ph.main, ['worktree', 'remove', '--force', ph.wt]);
    gitOk(ph.main, ['branch', '-qD', 'phase-7-open-approvals']);
    const head = gitOut(ph.main, ['rev-parse', 'HEAD']);
    is('a phase number is needed', ov(['A2', '--by', 'Mo: fine']).status, 1);
    const r = ov(['7', 'A2', '--by', 'Mo: yesterday is fine for walk-ins']);
    is('overrule: exit 0', r.status, 0, r.out);
    const f = path.join(ph.main, '.planning/phases/07-open-approvals/07-ACCEPTANCE.md');
    has('the owner line', readLf(f), /^- A2: accepted \d{4}-\d{2}-\d{2} Mo: yesterday is fine for walk-ins$/m);
    has('the commit line', r.stdout, "git add .planning/phases/07-open-approvals/07-ACCEPTANCE.md && git commit -m \"accept: phase 7 A2 accepted by the owner\"");
    is('never commits', gitOut(ph.main, ['rev-parse', 'HEAD']), head);
    is('…the file is changed, not committed', gitOut(ph.main, ['status', '--porcelain']), ' M .planning/phases/07-open-approvals/07-ACCEPTANCE.md');
    is('twice: refused', ov(['7', 'A2', '--by', 'Mo: again']).status, 1);
    // not on the base: refused
    gitOk(ph.main, ['checkout', '-q', '--', '.']);
    gitOk(ph.main, ['checkout', '-qb', 'other']);
    const off = ov(['7', 'A2', '--by', 'Mo: fine']);
    is('another branch: exit 1', off.status, 1, off.out);
    has('…where it runs', off.stderr, 'in the main checkout on main');
  });
});

// ── the worked examples of the SPEC (EX-<n>): gsdt-reqs examples, the flow's notes, the strict guard
const EX_REVIEWS = '## Codex Review\n\nfine\n\n## Consensus Summary\nok\n';
/** a phase-7 worktree (no knowledge base: the domain steps are off) with a SPEC and a CONTEXT */
function exPhase(spec: string, conf = ''): Ph {
  const main = project(fresh('ex'), conf, { '.planning/config.json': '{"workflow":{"tdd_mode":true}}\n' });
  const wt = path.join(path.dirname(main), `${path.basename(main)}-wt7`);
  gitOk(main, ['worktree', 'add', '-q', '-b', 'phase-7-refunds', wt]);
  const pd = path.join(wt, '.planning', 'phases', '07-refunds');
  write(path.join(pd, '07-SPEC.md'), spec);
  write(path.join(pd, '07-CONTEXT.md'), '# context\n');
  commit(wt, 'spec + context');
  return { main, wt, pd };
}
const EX_TWO = '# Requirements\n\n## Rule trace\n\n- EX-1: Sara cancels 3 days before; the €50 deposit is refunded — not: the deposit is kept\n- EX-2: Omar cancels on the day; nothing is refunded\n';
const exNext = (ph: Ph): ReturnType<typeof gsdt> => gsdt('flow-next', ['7', '--repo', ph.wt, '--no-ui']);
const noteOf = (r: ReturnType<typeof gsdt>): string => /^note=(.*)$/m.exec(r.stdout)?.[1] ?? '';

describe('worked examples (EX-<n>)', () => {
  it('reports explicit plan and test outcomes that contradict the SPEC', () => {
    const ph = exPhase('# Requirements\n\n- EX-1: split $12 by 3 → 400 cents per person\n', 'flow = strict\n');
    const ex = (): ReturnType<typeof gsdt> => gsdt('reqs', ['examples'], { cwd: ph.wt });
    const plan = path.join(ph.pd, '07-01-PLAN.md');
    const test = path.join(ph.wt, 'tests', 'split.test.ts');
    write(plan, '- EX-1 → 1,200 cents per person\n');
    commit(ph.wt, 'plan');

    let r = ex();
    is('contradicting plan: exit 1', r.status, 1);
    has('CLI identifies the contradicting example', r.stdout, /✖ [^\n]*\bEX-1\b/);
    has('CLI names the expected outcome', r.stdout, '400 cents per person');
    has('CLI names the conflicting outcome', r.stdout, '1,200 cents per person');
    has('review note explains the mismatch', noteOf(exNext(ph)), '1,200 cents per person');

    write(path.join(ph.pd, '07-REVIEWS.md'), EX_REVIEWS);
    has('replan note explains the mismatch', noteOf(exNext(ph)), '1,200 cents per person');
    commit(ph.wt, 'review + plan');
    write(plan, '# Split\n\n- EX-1 → 1,200 cents per person\n');
    commit(ph.wt, 'replan');
    const g = guard(ph, 'gsd-execute-phase');
    is('strict execute blocks the mismatch', g.status, 2);
    has('guard names the conflicting outcome', g.stderr, '1,200 cents per person');
    is('gaps-only remains allowed', guard(ph, 'gsd-execute-phase', '7 --gaps-only').status, 0);

    write(plan, '- EX-1 → 400 cents per person\n');
    is('matching plan: exit 0', ex().status, 0);
    is('matching plan: strict execute allowed', guard(ph, 'gsd-execute-phase').status, 0);
    write(test, "it('07/EX-1 → 1,200 cents per person', () => {});\n");
    r = ex();
    is('contradicting test: exit 1', r.status, 1);
    has('CLI names the conflicting test', r.stdout, /✖ [^\n]*tests\/split\.test\.ts/);
    is('test-only mismatch leaves strict execution available', guard(ph, 'gsd-execute-phase').status, 0);
    has('execute note explains the test mismatch', noteOf(exNext(ph)), '1,200 cents per person');

    write(path.join(ph.pd, '07-01-SUMMARY.md'), 'done\n');
    write(path.join(ph.pd, '07-VERIFICATION.md'), '---\nstatus: passed\n---\n');
    write(path.join(ph.pd, '07-UAT.md'), '---\nstatus: complete\n---\n');
    write(path.join(ph.pd, '07-REVIEW.md'), '---\nstatus: clean\n---\n');
    has('validate note explains the test mismatch', noteOf(exNext(ph)), '1,200 cents per person');
    write(path.join(ph.pd, '07-VALIDATION.md'), '---\nnyquist_compliant: true\n---\n');
    write(path.join(ph.pd, '07-SECURITY.md'), '---\nthreats_open: 0\n---\n');
    has('done note explains remaining mismatches', noteOf(exNext(ph)), '1,200 cents per person');
    write(test, "it('07/EX-1 → 400 cents per person', () => {});\n");
    is('matching plan and test: exit 0', ex().status, 0);
  });

  it('gsdt-reqs examples: one line per example, the plan and the test; exit 0 / 1 / 64', () => {
    const ph = exPhase(EX_TWO);
    const ex = (...a: string[]): ReturnType<typeof gsdt> => gsdt('reqs', ['examples', ...a], { cwd: ph.wt });
    let r = ex();
    is('no plan names them: exit 1', r.status, 1);
    has('…the id and the text', r.stdout, 'EX-1  Sara cancels 3 days before; the €50 deposit is refunded — not: the deposit is kept');
    has('…missing plan and test evidence', r.stdout, 'plan: none   test evidence: none');
    has('…names the missing ids', r.stdout, '✖ no plan names EX-1, EX-2');
    write(path.join(ph.pd, '07-01-PLAN.md'), 'Task 1: EX-1 → the deposit is refunded. Task 2: EX-2 → nothing refunded.\n');
    commit(ph.wt, 'plan');
    r = ex('7');
    is("every example in a plan, nothing built yet: exit 0", r.status, 0);
    has('…plan: 07-01', r.stdout, 'plan: 07-01   test evidence: none');
    has('…missing evidence before the build is informational', r.stdout, '• no test reference or manual result for EX-1, EX-2 yet');
    write(path.join(ph.pd, '07-01-SUMMARY.md'), 'done\n');
    is('a SUMMARY and no test: exit 1', ex().status, 1);
    write(path.join(ph.wt, 'tests', 'refund.test.ts'), "it('EX-1 refunds the deposit', () => {});\n");
    write(path.join(ph.wt, 'README.md'), 'TODO: Add a test for EX-2.\n');
    write(path.join(ph.pd, '07-VALIDATION.md'), '- [ ] EX-2: manual check pending\n');
    r = ex();
    is('a reference and a pending manual check leave EX-2 uncovered', r.status, 1);
    has('…names the uncovered example', r.stdout, '✖ no test reference or manual result for EX-2');
    write(path.join(ph.pd, '07-VALIDATION.md'), '- EX-2: checked by hand by the owner, 2026-12-12\n');
    r = ex();
    is('a test for one, a VALIDATION line for the other: exit 0', r.status, 0);
    has('…the test file', r.stdout, 'test reference: tests/refund.test.ts');
    has('…by hand', r.stdout, 'manual result: 07-VALIDATION.md: - EX-2: checked by hand by the owner, 2026-12-12');
    is('usage: a review option', ex('--from', 'x').status, 64);
    is('outside the phase worktree: refused', gsdt('reqs', ['examples', '7'], { cwd: ph.main }).status, 1);
    const old = exPhase('# Requirements\n\n1. A thing works.\n');
    r = gsdt('reqs', ['examples'], { cwd: old.wt });
    is('a SPEC with no id: exit 0', r.status, 0);
    has('…says there is nothing to follow', r.stdout, 'no worked example with an id');
    has('--help names the verb', gsdt('reqs', ['--help']).stdout, 'gsdt-reqs examples [<N>]');
  });

  it('the flow: plan, execute and validate say it; a SPEC with no id says nothing', () => {
    const ph = exPhase(EX_TWO);
    let r = exNext(ph);
    is('plan', /^step=(.*)$/m.exec(r.stdout)?.[1], 'plan');
    has('the plan note names the examples', noteOf(r), 'each worked example of 07-SPEC.md (EX-1, EX-2) is named in a plan, with the outcome it expects and the test that will prove it (gsdt-reqs examples 7 shows what is missing)');
    write(path.join(ph.pd, '07-REVIEWS.md'), EX_REVIEWS);
    write(path.join(ph.pd, '07-01-PLAN.md'), 'Task 1: EX-1 → the deposit is refunded.\n');
    commit(ph.wt, 'plan + review');
    r = exNext(ph);
    is('execute', /^step=(.*)$/m.exec(r.stdout)?.[1], 'execute');
    ok('the execute note starts with the example no plan names', noteOf(r).startsWith('no plan names EX-2 of 07-SPEC.md'), noteOf(r));
    write(path.join(ph.pd, '07-01-SUMMARY.md'), 'done\n');
    write(path.join(ph.pd, '07-VERIFICATION.md'), '---\nstatus: passed\n---\n');
    write(path.join(ph.pd, '07-UAT.md'), '---\nstatus: complete\n---\n');
    write(path.join(ph.pd, '07-REVIEW.md'), '---\nstatus: clean\n---\n');
    write(path.join(ph.wt, 'tests', 'refund.test.ts'), "it('EX-1 refunds', () => {});\n");
    commit(ph.wt, 'built');
    r = exNext(ph);
    is('validate', /^step=(.*)$/m.exec(r.stdout)?.[1], 'validate');
    ok('the validate note starts with the example missing evidence', noteOf(r).startsWith('no test reference or manual result for EX-2 of 07-SPEC.md'), noteOf(r));
    hasnt('…not EX-1, which has a test', noteOf(r), 'EX-1,');

    const old = exPhase('# Requirements\n\n1. A thing works.\n');
    r = exNext(old);
    is('a SPEC with no id: plan', /^step=(.*)$/m.exec(r.stdout)?.[1], 'plan');
    hasnt('…no worked-example instruction', noteOf(r), 'each worked example');
  });

  it('flow = strict: the guard refuses execute while an example has no plan; a plan or a SUMMARY lets it through', () => {
    const ph = exPhase(EX_TWO, 'flow = strict\n');
    write(path.join(ph.pd, '07-REVIEWS.md'), EX_REVIEWS);
    write(path.join(ph.pd, '07-01-PLAN.md'), 'Task 1: EX-1 → the deposit is refunded.\n');
    commit(ph.wt, 'plan + review');
    let g = guard(ph, 'gsd-execute-phase');
    is('refused (exit 2)', g.status, 2);
    has('…names the ids and the command', g.stderr, 'no plan names EX-2');
    has('…and gsdt-reqs examples', g.stderr, 'gsdt-reqs examples 7');
    is('--gaps-only is never held', guard(ph, 'gsd-execute-phase', '7 --gaps-only').status, 0);
    is('flow-next stops at the guard too', exNext(ph).status, 2);
    write(path.join(ph.pd, '07-01-PLAN.md'), 'Task 1: EX-1 → refunded. Task 2: EX-2 → nothing refunded.\n');
    is('every example in a plan: allowed', guard(ph, 'gsd-execute-phase').status, 0);
    write(path.join(ph.pd, '07-01-PLAN.md'), 'Task 1: EX-1 → refunded.\n');
    is('refused again', guard(ph, 'gsd-execute-phase').status, 2);
    write(path.join(ph.pd, '07-01-SUMMARY.md'), 'done\n');
    is('a plan with a SUMMARY: never held', guard(ph, 'gsd-execute-phase').status, 0);
    const loose = exPhase(EX_TWO);
    write(path.join(loose.pd, '07-REVIEWS.md'), EX_REVIEWS);
    write(path.join(loose.pd, '07-01-PLAN.md'), 'Task 1: nothing named.\n');
    commit(loose.wt, 'plan + review');
    g = guard(loose, 'gsd-execute-phase');
    is('without flow = strict: allowed', g.status, 0);
    const old = exPhase('# Requirements\n\n1. A thing works.\n', 'flow = strict\n');
    write(path.join(old.pd, '07-REVIEWS.md'), EX_REVIEWS);
    write(path.join(old.pd, '07-01-PLAN.md'), 'Task 1.\n');
    commit(old.wt, 'plan + review');
    is('strict, a SPEC with no id: allowed', guard(old, 'gsd-execute-phase').status, 0);
  });
});
