// gsdt-domain, gsdt-reqs and gsdt-accept, black box (docs/plan-gsdt-domain.md §2, §6, §7, §11;
// docs/plan-acceptance.md): the gap review with stub reviewers, the second review, the approval,
// the place checks, the seed; the owner test with a stub reviewer and a stub walk.
// Run: node --test tests/node/domain.test.ts
import { readdirSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { startServer } from './g4-env.ts';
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
const REVIEWER_JS = (name: string): string => `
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
const answerAll = (ph: Ph, n: number): void => {
  const f = path.join(ph.pd, '07-GAP-REVIEW.md');
  write(f, `${readLf(f)}\n## Answers\n\n${Array.from({ length: n }, (_, i) => `- G${i + 1}: ${i === 0 ? 'real' : 'partly'} — fixed in the draft\n`).join('')}`);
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
    hasnt('nothing added', reviewOf(p2), /^second:/);
    fails('--no-second needs a reason', reqs(p2, ['review', '7', '--no-second', '']));
    is('--no-second', reqs(p2, ['review', '7', '--no-second', 'the second answer came after the draft changed']).status, 0);
    has('second: none — <why>', reviewOf(p2), /^second: none — the second answer came after the draft changed$/);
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

describe('gsdt-reqs approve', () => {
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
    const r = reqs(ph, ['approve', '7']);
    is('approve: exit 0', r.status, 0);
    ok('the draft is gone', !exists(path.join(ph.pd, '07-REQS-DRAFT.md')));
    is('the SPEC is the draft, renamed', readLf(path.join(ph.pd, '07-SPEC.md')), draftText);
    const a = readLf(path.join(ph.pd, '07-SPEC-APPROVAL.md'));
    has('spec: hash', a, /^spec: [0-9a-f]{64}$/);
    has('sheet: hash', a, /^sheet: [0-9a-f]{64}$/);
    has('review: hash', a, /^review: [0-9a-f]{64}$/);
    has('date:', a, /^date: \d{4}-\d{2}-\d{2}$/);
    is('again: nothing to do', reqs(ph, ['approve', '7']).status, 0);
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
    has('codex prompt: the skill, part seed', cx.stdout, /gsdt-domain\\? skill\\?,\\? part\\? seed/);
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

describe('stopped half-way, and a hand-off', () => {
  it('a draft with no review → gap-review; with flow = strict the guard refuses discuss and plan, and the finish refuses', () => {
    const ph = phase('targeted', 'flow = strict\n');
    is('gap-review', step(ph), 'gap-review');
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
// named in WALK_STOP stops at its first step. Logs the ids it walked.
const WALKER = stubNode(STUBS, 'walker', `
const fs = require('fs'), path = require('path');
const job = process.argv[2];
const rows = fs.readFileSync(job, 'utf8').split('\\n').map((l) => l.split('\\t'));
const val = (k) => (rows.find((r) => r[0] === k) || [])[1];
const out = val('out');
if (process.env.WALK_LOG) fs.appendFileSync(process.env.WALK_LOG, fs.readFileSync(job, 'utf8') + '\\n=====\\n');
if (process.env.WALK_MODE === 'cannot') { fs.writeFileSync(path.join(out, 'error.txt'), 'Playwright not found in this project\\n'); process.exit(2); }
const stop = (process.env.WALK_STOP || '').split(',');
const tasks = rows.filter((r) => r[0] === 'task').map((r) => JSON.parse(r[1]));
const walks = [], shots = [], fails = [];
for (const t of tasks) {
  const w = t.at[0];
  const n = stop.includes(t.id) ? 1 : t.steps.length;
  for (let i = 1; i <= n; i++) {
    const f = t.id.toLowerCase() + '-' + i + '.png';
    fs.writeFileSync(path.join(out, f), 'png ' + t.id + ' ' + i + '\\n');
    shots.push('- ' + t.id + ' | ' + w + ' | ' + i + ' | ' + t.steps[i - 1].verb + ': ' + t.steps[i - 1].arg + ' | ' + f);
  }
  walks.push('- ' + t.id + ' | ' + w + ' | ' + t.name + ' | ' + n + ' | - | ' + (n === t.steps.length ? 'done' : 'stopped at step 1'));
  if (n !== t.steps.length) fails.push('- C9 | ' + t.id + ' | ' + w + ' | step 2 | no button "Save"');
}
let md = '---\\nstatus: ' + (fails.length ? 'failed' : 'passed') + '\\ncapture: walk1\\nmode: ' + val('mode') + '\\n---\\n\\n## Failures\\n\\n' + (fails.join('\\n') || 'None.') + '\\n\\n';
md += '## Walks\\n\\n' + walks.join('\\n') + '\\n\\n## Walk shots\\n\\n' + shots.join('\\n') + '\\n';
fs.writeFileSync(path.join(out, 'UI-CHECK.md'), md);
process.exit(fails.length ? 1 : 0);
`);

const SCEN = (a2 = '- click: New visit\n- fill: Date = yesterday\n- click: Save\n- see: The date is in the past'): string =>
  `## Scenarios\n\n### A1: A visit can be booked\nreq: "A visit can be booked for today or later."\nstart: /visits\n- click: New visit\n- fill: Name = UAT Ada Lovelace\n- click: Save\n- see: Booked\n\n### A2: A date in the past is refused\nreq: "A visit can be booked for today or later."\nstart: /visits\n${a2}\n\n## Cannot test on a screen\n\n- "The receptionist is told by text message." — no screen shows a text message\n`;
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
    // done: nothing to do; status reads
    const again = accept(ph, ['run', '7']);
    is('again: exit 0', again.status, 0, again.out);
    has('again: nothing to do', again.stdout, 'nothing to do');
    is('again: no reviewer run', calls(ph).length, 2);
    const s = accept(ph, ['status', '7']);
    is('status: exit 0', s.status, 0, s.out);
    has('status: the state', s.stdout, 'ok');
    has('status: the lines', s.stdout, 'A3');
    is('status changes nothing', accOf(ph), a);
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
    is('rerun: no new scenarios, only the judging', calls(ph).map((c) => c.stage).join(','), 'tests,judge,judge');
    is('rerun: both walked again', walkedIds(ph).join(','), 'A1,A2');
    has('rerun: the new capture', accOf(ph), /^capture: capB$/m);
    has('rerun: the owner line kept', accOf(ph), /^- A2: accepted .* Mohamed:/m);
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

  it('claude as the reviewer: restricted to the room, no MCP servers', () => {
    const ph = accPhase('review_provider = claude\n');
    is('exit 0', accept(ph, ['run', '7']).status, 0);
    const c = calls(ph)[0] as Call;
    is('claude', c.name, 'claude');
    is('argv', JSON.stringify(c.argv), JSON.stringify(['--restricted', '--strict-mcp-config', '--permission-prompts', 'none', '--tools', 'Read,Grep,Glob', '-p', '-']));
    ok('cwd = the room', path.basename(c.cwd).startsWith('gsdt-room-'));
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
