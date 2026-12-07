// gsdt-domain and gsdt-reqs, black box (docs/plan-gsdt-domain.md §2, §6, §7, §11): the gap
// review with stub reviewers, the second review, the approval, the place
// checks, the seed. Run: node --test tests/node/domain.test.ts
import { readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  commit, exists, fails, fresh, git, gitOk, gitOut, gsdt, has, hasnt, is, ok, project, readLf, setStubDirs, stubNode, W, write,
} from './g3-helpers.ts';

const STUBS = path.join(W, 'stubs');
const LOG = path.join(W, 'review-log.json');
// The reviewers: record argv, cwd and stdin; answer by REVIEW_MODE.
const REVIEWER_JS = (name: string): string => `
const fs = require('fs');
const a = process.argv.slice(2);
const input = fs.readFileSync(0, 'utf8');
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
