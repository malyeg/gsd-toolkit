// gsdt-domain — the business-analyst steps of a phase (docs/plan-gsdt-domain.md):
// the knowledge base `.planning/domain/` (seed, status, sources, facts, fold,
// resolve), the gap review of a requirements draft (review) and the owner's
// yes (approve). The know-how is the gsdt-domain skill (`gsdt-domain skill`
// prints its path); which step is open is src/domain.ts domainGate.
// Launcher: bin/gsdt-domain -> src/launch.mjs domain.
import { mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { isatty } from 'node:tty';
import {
  acquireLock,
  base,
  chomp,
  commandOnPath,
  confGet,
  findMain,
  gapAnswerProblem,
  GAP_USAGE_LIMIT_RE,
  gapReviewParse,
  gapReviewProblem,
  git,
  gsdPkg,
  isDir,
  isFile,
  lf,
  phaseDir,
  releaseLock,
} from '../common.ts';
import {
  briefingLevel,
  DOMAIN_DIR,
  domainDisputed,
  domainFold,
  domainGate,
  domainHash,
  domainHashFile,
  domainOn,
  domainRead,
  domainResolveWrite,
  domainSeeded,
  domainSources,
  domainToday,
  domainUnfolded,
  fileKey,
  gitIgnored,
  plainSpecs,
} from '../domain.ts';
import { reviewBrief } from '../domain-text.ts';
import { GSD_GEMINI_GONE, modelResolve, providerArgv, providerGone, providerPrompt, providerRender, providerResolve, reviewerRun, sessionResolve } from '../provider.ts';
import { relUnder, selfArgv, spawnSyncX as spawnSync } from '../spawn.ts';
import { err, out, runSession } from '../stdio.ts';

export const HELP = `
gsdt-domain — the business-analyst steps of a phase: a knowledge base of the
field (.planning/domain/), requirements the agent drafts, a gap review by a
second reader, the owner's yes, and what the phase learned, kept.

The know-how is the gsdt-domain skill; gsdt-flow-next says which step is open.

Usage:
  gsdt-domain seed [--resume] [--provider <p>] [--print]
                     fill the knowledge base once: in the main checkout, makes
                     a batch-<date>-domain-seed worktree and opens a session
                     there (land it with gsdt-finish). --resume: open a session
                     in the seed that is already in flight
  gsdt-domain status [--json]
                     what the project knows: facts by kind and state, lines
                     that do not fit, disputed facts, phase files not folded
  gsdt-domain sources
                     the trusted sources, each with its full path and
                     "exists" or "missing here"
  gsdt-domain facts [--base] [--topic <t>] [--all]
                     the facts (--base: as the base branch has them now;
                     --all: with disputed and replaced ones)
  gsdt-domain skill  the path of the skill file (for an agent with no skill folder)
  gsdt-domain review [<N>]
                     run the repo's reviewer (review_provider) on the draft;
                     publishes <P>-GAP-REVIEW.md only when the answer counts
  gsdt-domain review [<N>] --print-brief
                     the reviewer's brief, as text (for a fallback helper)
  gsdt-domain review [<N>] --from <file> --reviewer "<who> (fallback: <why>)"
                     hand in a review made another way
  gsdt-domain review [<N>] --from <file> --second --reviewer "<who>"
                     a full phase: add the second review under the first
  gsdt-domain review [<N>] --no-second "<why>"
                     a full phase: say why there is no second review
  gsdt-domain approve [<N>]
                     after the owner's yes: write <P>-SPEC-APPROVAL.md and
                     rename the draft to <P>-SPEC.md (or record a changed SPEC)
  gsdt-domain fold   fold the phases' <P>-DOMAIN.md files into the knowledge
                     base and commit .planning/domain/ (gsdt-finish does it)
  gsdt-domain resolve <key> [--keep <n>]
                     list the disputed claims of a key; --keep <n> after the
                     user chose (main checkout)

  <N>      phase number; default: from the current phase-<N>-* branch
  --repo   the checkout to work in (default: the current one)

review and approve run only in the phase's own phase-<N>-* worktree; seed and
resolve in the main checkout on the base branch; fold on the base branch (the
main checkout) or in a batch worktree. status, sources, facts and skill run
anywhere.

Exit: 0 done; 1 wrong place, missing file or refused; 3 (review) the reviewer
could not run or its answer does not count — reason=usage-limit | not-installed
| no-run-for-provider | empty | incomplete | draft-changed — nothing published;
64 usage.

\`study = off\` in .gsd.conf turns the steps off for the repo.
`;

class Quit extends Error {
  code: number;
  constructor(code: number) {
    super(`exit ${code}`);
    this.code = code;
  }
}
const say = (s: string): void => out(`${s}\n`);
const die = (msg: string, code = 1): never => {
  err(`✖ gsdt-domain: ${msg}\n`);
  throw new Quit(code);
};
const usage = (msg: string): never => die(msg, 64);

/** phase numbers compared as numbers (08 = 8, 02.1 = 2.1) */
const normN = (s: string): string =>
  s
    .split('.')
    .map((x) => String(parseInt(x, 10)))
    .join('.');

type Place = { top: string; main: string; branch: string };
function place(repo: string): Place {
  const t = git(repo !== '' ? repo : process.cwd(), ['rev-parse', '--show-toplevel']);
  if (t.status !== 0) die('not inside a git repository');
  const top = chomp(t.stdout);
  const main = findMain(top) || top;
  const branch = chomp(git(top, ['branch', '--show-current']).stdout);
  return { top, main, branch };
}

type PhasePlace = Place & { n: string; pd: string; p: string; rel: (f: string) => string };
/** review and approve: only in the phase's own phase-<N>-* worktree */
function phasePlace(repo: string, n0: string, sub: string): PhasePlace {
  const pl = place(repo);
  const m = /^phase-([0-9]+(?:\.[0-9]+)?)-/.exec(pl.branch);
  const n = n0 !== '' ? n0 : m ? (m[1] as string) : '';
  if (n === '') die(`gsdt-domain ${sub} needs a phase number, or run it in the phase-<N>-* worktree`);
  if (!/^[0-9]+(\.[0-9]+)?$/.test(n)) usage(`invalid phase number: ${n}`);
  if (m === null || normN(m[1] as string) !== normN(n)) {
    die(`gsdt-domain ${sub} ${n} runs only in the phase-${n}-* worktree (you are on '${pl.branch || 'a detached HEAD'}'). Open it with: gsdt-start -p ${n}`);
  }
  const ph = phaseDir(pl.top, pl.branch);
  if (ph === null) die(`no .planning/phases/ folder for phase ${n} in ${pl.top}`);
  const pd = (ph as { pd: string }).pd;
  return { ...pl, n, pd, p: (ph as { p: string }).p, rel: (f: string) => relUnder(pl.top, f) };
}

/** the base branch's ref that is there: origin's, else the local one ('' = none) */
function baseRef(main: string): string {
  const b = base(main);
  for (const ref of [`refs/remotes/origin/${b}`, `refs/heads/${b}`]) {
    if (git(main, ['rev-parse', '--verify', '--quiet', ref]).status === 0) return ref;
  }
  return '';
}

function readText(f: string): string {
  try {
    return lf(readFileSync(f, 'utf8'));
  } catch {
    return '';
  }
}

// ── status, sources, facts, skill ───────────────────────────────────────────

export type DomainStatus = {
  seeded: boolean;
  on: boolean;
  topics: number;
  facts: number;
  byKind: Record<string, number>;
  byState: Record<string, number>;
  malformed: string[];
  disputed: string[];
  unfolded: string[];
  indexBytes: number;
};

/** what `status` reports (the checkout's knowledge base as it is on disk) */
export function domainStatus(top: string, main: string): DomainStatus {
  const st = domainRead(top);
  const byKind: Record<string, number> = {};
  const byState: Record<string, number> = {};
  for (const f of st.facts) {
    byKind[f.kind] = (byKind[f.kind] ?? 0) + 1;
    byState[f.state] = (byState[f.state] ?? 0) + 1;
  }
  const disputed = [...new Set(st.facts.filter((f) => f.state === 'disputed').map((f) => f.key))].sort();
  const malformed = [
    ...st.malformed.map((m) => `${m.file}:${m.lineNo} — ${m.why}`),
    ...st.misplaced.map((f) => `${f.file}:${f.lineNo} — the key ${f.key} belongs in ${DOMAIN_DIR}/${f.topic}.md`),
  ];
  let indexBytes = 0;
  try {
    indexBytes = readFileSync(`${top}/${DOMAIN_DIR}/INDEX.md`).length;
  } catch {
    indexBytes = 0;
  }
  return {
    seeded: domainSeeded(main),
    on: domainOn(top),
    topics: new Set(st.facts.map((f) => f.file)).size,
    facts: st.facts.length,
    byKind,
    byState,
    malformed,
    disputed,
    unfolded: isDir(`${top}/${DOMAIN_DIR}`) ? domainUnfolded(top, 'HEAD').map(([p]) => p) : [],
    indexBytes,
  };
}

function doStatus(repo: string, json: boolean): number {
  const pl = place(repo);
  const s = domainStatus(pl.top, pl.main);
  if (json) {
    out(`${JSON.stringify(s)}\n`);
    return 0;
  }
  if (!isFile(`${pl.top}/${DOMAIN_DIR}/INDEX.md`)) {
    say(`no knowledge base here (${DOMAIN_DIR}/INDEX.md)${s.seeded ? ' — the base branch has one: this checkout was branched before the seed' : ' — seed it once: gsdt-domain seed (main checkout)'}`);
    return 0;
  }
  say(`knowledge base: ${s.topics} topic file(s), ${s.facts} fact(s)${s.seeded ? '' : ' — not on the base branch yet (not seeded)'}${s.on ? '' : confGet(pl.main, 'study') === 'off' ? ' — study = off' : ''}`);
  const kinds = ['decision', 'rule', 'product', 'code'].map((k) => `${k} ${s.byKind[k] ?? 0}`).join(' · ');
  const states = ['confirmed', 'not-confirmed', 'disputed', 'replaced'].map((k) => `${k} ${s.byState[k] ?? 0}`).join(' · ');
  say(`  by kind:  ${kinds}`);
  say(`  by state: ${states}`);
  if (s.indexBytes > 2048) say(`  ⚠ INDEX.md is ${s.indexBytes} bytes (keep it under about 2 KB: every session reads it)`);
  for (const m of s.malformed) say(`  ✖ ${m}`);
  for (const k of s.disputed) say(`  ⚠ disputed: ${k} — ask the user which holds, then gsdt-domain resolve ${k} (main checkout)`);
  for (const u of s.unfolded) say(`  · not folded yet: ${u}`);
  return 0;
}

function doSources(repo: string): number {
  const pl = place(repo);
  const src = domainSources(pl.top);
  if (src.length === 0) {
    say(`no sources (${DOMAIN_DIR}/SOURCES.md)`);
    return 0;
  }
  for (const s of src) {
    const where = s.kind === 'url' ? 'url' : s.exists ? 'exists' : 'missing here';
    say(`- ${s.target}${s.what !== '' ? ` — ${s.what}` : ''}`);
    say(`    ${s.kind === 'url' ? 'url' : 'path'}: ${s.resolved} (${where})`);
  }
  return 0;
}

function doFacts(repo: string, onBase: boolean, topic: string, all: boolean): number {
  const pl = place(repo);
  let ref = '';
  if (onBase) {
    ref = baseRef(pl.main);
    if (ref === '') die(`no base branch '${base(pl.main)}'`);
  }
  const st = domainRead(onBase ? pl.main : pl.top, ref);
  let file = '';
  for (const f of st.facts) {
    if (topic !== '' && f.topic !== topic) continue;
    if (!all && (f.state === 'disputed' || f.state === 'replaced')) continue;
    if (f.file !== file) {
      if (file !== '') say('');
      say(`## ${f.file}${ref !== '' ? ` (${ref.replace(/^refs\/(remotes\/|heads\/)/, '')})` : ''}`);
      file = f.file;
    }
    say(f.line);
  }
  if (file === '') say(topic !== '' ? `no facts on ${topic}` : 'no facts');
  return 0;
}

/** the packaged skill file */
export const skillFile = (pkg: string = gsdPkg()): string => path.join(pkg, 'skills', 'gsdt-domain', 'SKILL.md');

// ── review ──────────────────────────────────────────────────────────────────

const header = (lines: [string, string][]): string => lines.map(([k, v]) => `${k}: ${v}`).join('\n');

/** exit 3: nothing published */
function notCounted(reason: string, detail: string, next: string): never {
  err(`✖ gsdt-domain review: nothing published — reason=${reason}: ${detail}\n`);
  if (next !== '') err(`  next: ${next}\n`);
  throw new Quit(3);
}

function answerReason(text: string, stderr = ''): [string, string] | null {
  if (GAP_USAGE_LIMIT_RE.test(text) || (text.trim() === '' && GAP_USAGE_LIMIT_RE.test(stderr))) return ['usage-limit', 'the reviewer hit its usage limit'];
  const why = gapAnswerProblem(text);
  if (why === null) return null;
  if (text.trim() === '') return ['empty', why];
  return ['incomplete', why];
}

type ReviewOpts = { from: string; second: boolean; reviewer: string; noSecond: string; noSecondSet: boolean; printBrief: boolean };

function doReview(repo: string, n0: string, o: ReviewOpts): number {
  const ph = phasePlace(repo, n0, 'review');
  const { top, main, n, pd, p, rel } = ph;
  const draft = `${pd}/${p}-REQS-DRAFT.md`;
  const reviewFile = `${pd}/${p}-GAP-REVIEW.md`;
  if (!isFile(draft)) die(`no ${rel(draft)}: the review reads the requirements draft (the draft step comes first)`);
  const level = briefingLevel(`${pd}/${p}-BRIEFING.md`).level;
  const brief = (): string =>
    reviewBrief({
      n,
      relPd: rel(pd),
      p,
      ticket: isFile(`${pd}/${p}-TICKET.md`),
      index: isFile(`${top}/${DOMAIN_DIR}/INDEX.md`),
      sources: domainSources(top).map((s) => `${s.target}${s.what !== '' ? ` — ${s.what}` : ''} → ${s.resolved}${s.kind === 'path' && !s.exists ? ' (missing here)' : ''}`),
    });
  if (o.printBrief) {
    out(brief());
    return 0;
  }
  const fallbackNext = `start a fresh helper that has not seen the draft being made, give it the text of gsdt-domain review ${n} --print-brief, save its answer to a file, then: gsdt-domain review ${n} --from <file> --reviewer "<your agent> (fallback: <why>)"`;

  // --no-second: a full phase says why there is no second review
  if (o.noSecondSet) {
    if (o.noSecond.trim() === '') usage('--no-second needs a reason: gsdt-domain review <N> --no-second "<why>"');
    const why = gapReviewProblem(reviewFile);
    if (why !== null) die(`${rel(reviewFile)} does not count yet (${why}): the first review comes first`);
    const r = gapReviewParse(readText(reviewFile));
    const sec = r.header.get('second');
    if (sec !== undefined && !sec.startsWith('none')) die(`${rel(reviewFile)} already has a second review (second: ${sec})`);
    writeFileSync(reviewFile, setHeader(readText(reviewFile), 'second', `none — ${o.noSecond.trim()}`));
    say(`✔ ${rel(reviewFile)}: second: none — ${o.noSecond.trim()} — commit it`);
    return 0;
  }

  // --from --second: the second review of a full phase, under the first
  if (o.second) {
    if (o.from === '') usage('--second goes with --from <file>');
    if (o.reviewer.trim() === '') usage('--from needs --reviewer "<who>"');
    const why = gapReviewProblem(reviewFile);
    if (why !== null) die(`the second review goes under a first one that counts — ${why}. Run gsdt-domain review ${n} first`);
    const text = readText(reviewFile);
    const r = gapReviewParse(text);
    const sec = r.header.get('second');
    if (sec !== undefined) die(`${rel(reviewFile)} already says second: ${sec}`);
    if ((r.header.get('draft') ?? '') !== domainHashFile(draft)) {
      notCounted('draft-changed', `${rel(draft)} changed after the first review: both reviews must read the same draft`, `gsdt-domain review ${n} --no-second "the second answer came after the draft changed"`);
    }
    const answer = readFromFile(o.from);
    const bad = answerReason(answer);
    if (bad !== null) notCounted(bad[0], bad[1], 'have the helper answer in the brief\'s form, then hand it in again');
    const offset = Math.max(0, ...(r.parts[0]?.findings ?? []));
    const renumbered = answer.replace(/\bG([0-9]+)\b/g, (_m, d: string) => `G${parseInt(d, 10) + offset}`);
    const who = o.reviewer.trim();
    let t = setHeader(text, 'second', who);
    const part = `## Second review — ${who}\n\n${renumbered.trim()}\n`;
    const am = /^## Answers[ \t]*$/m.exec(t);
    if (am) t = `${t.slice(0, am.index)}${part}\n${t.slice(am.index)}`;
    else t = `${t.replace(/\n*$/, '\n\n')}${part}`;
    writeFileSync(reviewFile, t);
    const ids = gapReviewParse(t).parts.flatMap((x) => x.findings);
    say(`✔ ${rel(reviewFile)}: the second review is in (${who})${offset > 0 ? `; its findings are numbered after the first's (G${offset + 1}…)` : ''} — ${ids.length} finding(s) in all. Commit it, then check each finding and write ## Answers`);
    return 0;
  }

  // a review that counts is already there
  if (isFile(reviewFile) && gapReviewProblem(reviewFile) === null) {
    die(`${rel(reviewFile)} is already there and counts. To review again (the user asked), delete it first`);
  }

  const draftHash = domainHashFile(draft);
  let answer: string;
  let reviewer: string;
  let fallback = false;
  if (o.from !== '') {
    if (o.reviewer.trim() === '') usage('--from needs --reviewer "<who> (fallback: <why>)"');
    answer = readFromFile(o.from);
    reviewer = o.reviewer.trim();
    fallback = true;
  } else {
    const rp = confGet(main, 'review_provider') || 'codex';
    const tmp = mkdtempSync(path.join(tmpdir(), 'gsdt-domain-'));
    try {
      const outFile = path.join(tmp, 'answer.md');
      const runSpec = reviewerRun(rp, top, outFile);
      if (runSpec === null) notCounted('no-run-for-provider', `review_provider = ${rp} has no run in this build`, fallbackNext);
      const rs = runSpec as NonNullable<typeof runSpec>;
      if (commandOnPath(rs.cmd) === null) notCounted('not-installed', `${rs.cmd} is not on PATH`, fallbackNext);
      say(`▶ ${rp} reviews ${rel(draft)} (read-only, one shot)…`);
      const r = spawnSync(rs.cmd, rs.args, {
        cwd: top,
        input: brief(),
        env: { ...process.env, ...rs.env },
        encoding: 'utf8',
        stdio: ['pipe', 'pipe', 'pipe'],
        maxBuffer: 64 * 1024 * 1024,
        timeout: 45 * 60 * 1000,
      });
      const stderr = r.stderr ?? '';
      answer = rs.output === 'file' ? readText(outFile) : lf(r.stdout ?? '');
      if (r.error && answer.trim() === '') notCounted('empty', `${rs.cmd} did not run: ${r.error.message}`, fallbackNext);
      const bad = answerReason(answer, stderr);
      if (bad !== null) notCounted(bad[0], `${rp}: ${bad[1]}${r.status !== 0 && r.status !== null ? ` (exit ${r.status})` : ''}`, fallbackNext);
      reviewer = rp;
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }
  const bad = answerReason(answer);
  if (bad !== null) notCounted(bad[0], bad[1], fallback ? 'have the helper answer in the brief\'s form, then hand it in again' : fallbackNext);
  if (domainHashFile(draft) !== draftHash) {
    notCounted('draft-changed', `${rel(draft)} changed while it was reviewed`, `gsdt-domain review ${n} again (do not touch the draft while it is reviewed)`);
  }
  const head: [string, string][] = [
    ['draft', draftHash],
    ['reviewer', reviewer],
    ['date', domainToday()],
  ];
  if (fallback && level === 'full') {
    head.push(['second', "none — the first review is a fallback: the repo's reviewer could not run, and two helpers of one agent are not two different readers"]);
  }
  const text = `${header(head)}\n\n${answer.trim()}\n`;
  // checked in full before it is published
  const tmpReview = `${reviewFile}.tmp-${process.pid}`;
  writeFileSync(tmpReview, text);
  const why = gapReviewProblem(tmpReview);
  if (why !== null) {
    rmSync(tmpReview, { force: true });
    notCounted('incomplete', why, fallbackNext);
  }
  renameSync(tmpReview, reviewFile);
  const ids = gapReviewParse(text).parts.flatMap((x) => x.findings);
  say(`✔ ${rel(reviewFile)} published (${reviewer}): ${ids.length} finding(s). Commit it.`);
  if (level === 'full' && !fallback) say(`  a full phase: hand in the second review with gsdt-domain review ${n} --from <file> --second --reviewer "<who>" (or --no-second "<why>")`);
  say('  then check each finding against its source, fix the draft, and write one line per finding under ## Answers');
  return 0;
}

/** the header line `key: value` set (replaced, or added after the last header line) */
function setHeader(text: string, key: string, value: string): string {
  const ls = lf(text).split('\n');
  let last = -1;
  for (let i = 0; i < ls.length; i++) {
    const m = /^([a-z]+):/.exec(ls[i] as string);
    if (!m) break;
    if (m[1] === key) {
      ls[i] = `${key}: ${value}`;
      return ls.join('\n');
    }
    last = i;
  }
  ls.splice(last + 1, 0, `${key}: ${value}`);
  return ls.join('\n');
}

function readFromFile(f: string): string {
  if (!isFile(f)) die(`--from: no such file: ${f}`);
  return readText(f);
}

// ── approve ─────────────────────────────────────────────────────────────────

function doApprove(repo: string, n0: string): number {
  const ph = phasePlace(repo, n0, 'approve');
  const { top, n, pd, p, rel } = ph;
  const f = (s: string): string => `${pd}/${p}-${s}`;
  const draft = f('REQS-DRAFT.md');
  const spec = f('SPEC.md');
  const approval = f('SPEC-APPROVAL.md');
  const sheet = f('REQS-SHEET.md');
  const review = f('GAP-REVIEW.md');

  if (!isFile(draft)) {
    if (isFile(spec) && isFile(approval)) {
      // a later change: the SPEC itself was changed (discuss changed a rule)
      const now = domainHashFile(spec);
      if (now === fileKey(approval, 'spec')) {
        say(`✔ ${rel(spec)} is approved as it is — nothing to do`);
        return 0;
      }
      let t = readText(approval);
      t = setKey(t, 'spec', now);
      t = setKey(t, 'changed', domainToday());
      writeFileSync(approval, t);
      say(`✔ ${rel(approval)} records the change to ${rel(spec)} (spec ${now.slice(0, 12)}…, changed ${domainToday()}) — commit it`);
      return 0;
    }
    if (isFile(spec)) die(`${rel(spec)} was written by hand (no ${p}-SPEC-APPROVAL.md): it stands as it is, nothing to approve`);
    die(`no ${rel(draft)}: nothing to approve`);
  }
  // first approval (or finishing one that was cut short)
  const others = plainSpecs(pd);
  if (others.length > 0) die(`the phase folder already holds ${others.join(', ')}: gsd-core would take one by name, and an own SPEC is never overwritten`);
  const gate = domainGate(top, pd, p);
  if (gate.step !== 'approve') {
    die(`not ready for the yes — ${gate.step !== '' ? `${gate.step}: ` : ''}${gate.why || 'the domain steps are not on here'}`);
  }
  for (const x of [draft, sheet]) {
    if (gitIgnored(top, x)) die(`${rel(x)} is git-ignored: it would be lost with the worktree`);
  }
  if (!isFile(sheet)) die(`no ${rel(sheet)}: write the sheet, show it to the user, and write the answers under ## Your answers first`);
  const sm = /^## Your answers[ \t]*\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(readText(sheet));
  if (sm === null || (sm[1] as string).trim() === '') {
    die(`${rel(sheet)} has no answers under ## Your answers: show the sheet to the user, write the answers in their words with the date, then approve`);
  }
  // 1. the approval, 2. the rename (the last write, one atomic rename)
  writeFileSync(approval, `spec: ${domainHashFile(draft)}\nsheet: ${domainHashFile(sheet)}\nreview: ${domainHashFile(review)}\ndate: ${domainToday()}\n`);
  renameSync(draft, spec);
  say(`✔ approved: ${rel(spec)} (the draft, renamed) and ${rel(approval)} — commit both. Discuss reads the SPEC as the locked requirements: /gsd-discuss-phase ${n}`);
  return 0;
}

function setKey(text: string, key: string, value: string): string {
  const re = new RegExp(`^${key}:.*$`, 'm');
  if (re.test(text)) return text.replace(re, `${key}: ${value}`);
  return `${text.replace(/\n*$/, '\n')}${key}: ${value}\n`;
}

// ── seed ────────────────────────────────────────────────────────────────────

function doSeed(repo: string, resume: boolean, providerOpt: string, print: boolean): number | Promise<number> {
  const pl = place(repo);
  const MAIN = pl.main;
  const BASE = base(MAIN);
  if (BASE === '') die(`could not tell the base branch — set 'base = <branch>' in ${MAIN}/.gsd.conf`);
  const inFlight = (): { br: string; wt: string } | null => {
    const r = git(MAIN, ['for-each-ref', '--format=%(refname:short)', 'refs/heads/batch-*-domain-seed']);
    const br = chomp(r.stdout).split('\n').filter((b) => b !== '')[0];
    if (br === undefined) return null;
    let w = '';
    let wt = '';
    for (const line of git(MAIN, ['worktree', 'list', '--porcelain']).stdout.split('\n')) {
      if (line.startsWith('worktree ')) w = line.slice(9);
      if (line === `branch refs/heads/${br}`) wt = w;
    }
    return { br, wt };
  };
  if (providerGone(providerOpt)) die(GSD_GEMINI_GONE, 64);
  const pr = providerResolve(MAIN, providerOpt, '');
  if (!pr.ok) die(pr.message, 64);
  const P = (pr as { value: { provider: string; command: string } }).value.provider;
  const AGENT = (pr as { value: { provider: string; command: string } }).value.command;
  const mr = modelResolve(MAIN, P, '');
  if (!mr.ok) die(mr.message, 64);
  const launch = (dest: string): number | Promise<number> => {
    const prompt = providerPrompt(P, 'domain-seed', skillFile());
    const sn = sessionResolve(MAIN, path.basename(dest));
    if (!sn.ok) die(sn.message, 64);
    const av = providerArgv(P, AGENT, prompt, (mr as { value: string }).value, '', (sn as { value: { name: string; remote: boolean } }).value);
    if (!av.ok) die(av.message, 64);
    const argv = (av as { value: string[] }).value;
    if (print || !isatty(0) || !isatty(1)) {
      out(`${providerRender(dest, ...argv)}\n`);
      return 0;
    }
    if (commandOnPath(AGENT) === null) die(`${AGENT} not found on PATH`, 69);
    say(`▶ opening a ${P} session that seeds the knowledge base in ${dest}…`);
    say(`  land it afterwards: gsdt-finish ${path.basename(dest)}`);
    return runSession(argv[0] as string, argv.slice(1), dest);
  };

  if (resume) {
    const f = inFlight();
    if (f === null) die('no seed in flight (no batch-*-domain-seed branch): gsdt-domain seed');
    const fl = f as { br: string; wt: string };
    if (fl.wt === '' || !isDir(fl.wt)) die(`the seed branch ${fl.br} has no worktree here: gsdt-wt-new --batch ${fl.br}, then gsdt-domain seed --resume`);
    return launch(fl.wt);
  }
  if (pl.top !== MAIN || pl.branch !== BASE) die(`gsdt-domain seed runs in the main checkout on '${BASE}' (here: ${pl.top} on '${pl.branch}')`);
  if (!acquireLock(MAIN)) return 1;
  let dest = '';
  try {
    if (chomp(git(MAIN, ['ls-tree', '-d', BASE, '--', '.planning']).stdout) === '') {
      die(`'.planning/' is not committed on '${BASE}': the seed worktree would have none. Commit .planning/ first (GSD's commit_docs = true).`);
    }
    if (domainSeeded(MAIN)) die(`already seeded (${DOMAIN_DIR}/INDEX.md is on '${BASE}'): new facts come in through phases`);
    const f = inFlight();
    if (f !== null) {
      die(`a seed is already in flight: branch ${f.br}${f.wt !== '' ? `, worktree ${f.wt}` : ''}. Open a session there: gsdt-domain seed --resume`);
    }
    const BR = `batch-${domainToday()}-domain-seed`;
    if (!print) {
      const r = spawnSync(...selfArgv('wt-new', ['--batch', BR]), {
        cwd: MAIN,
        env: { ...process.env, GSD_LOCK_HELD: '1', GSD_WT_NEW_SUPPRESS_NEXT: '1' },
        stdio: ['inherit', 2, 'inherit'],
      });
      if (r.error || r.status !== 0) die(`could not make the seed worktree ${BR}`);
      dest = inFlight()?.wt ?? '';
      if (dest === '') die(`the seed worktree for ${BR} was not made`);
    } else {
      dest = `${path.dirname(MAIN)}/${confGet(MAIN, 'wtdir') || `${path.basename(MAIN)}-worktrees`}/${BR}`;
      err(`gsdt-domain: would make worktree ${dest} (branch '${BR}' off ${BASE})\n`);
    }
  } finally {
    releaseLock();
  }
  return launch(dest);
}

// ── fold, resolve ───────────────────────────────────────────────────────────

function doFold(repo: string): number {
  const pl = place(repo);
  const BASE = base(pl.main);
  const onBase = pl.top === pl.main && pl.branch === BASE;
  if (!onBase && !pl.branch.startsWith('batch-')) die(`gsdt-domain fold runs on '${BASE}' in the main checkout, or in a batch worktree (here: '${pl.branch}')`);
  if (!acquireLock(pl.main)) return 1;
  try {
    const r = domainFold(pl.top);
    for (const m of r.malformed) say(`  ✖ skipped, not a fact line: ${m}`);
    if (!r.ok) {
      err(`✖ fold failed — ${r.error}. ${DOMAIN_DIR}/ is as HEAD has it; run gsdt-domain fold again\n`);
      return 1;
    }
    if (r.files.length === 0) {
      say('nothing to fold');
      return 0;
    }
    say(`✔ folded ${r.files.length} phase file(s): ${r.added} line(s) added, ${r.changed} changed — commit ${r.commit.slice(0, 12)} (not pushed)`);
    for (const k of r.clashes) say(`  ⚠ a clash: ${k} — both claims are disputed now. Ask the user which holds, then: gsdt-domain resolve ${k}`);
    return 0;
  } finally {
    releaseLock();
  }
}

function doResolve(repo: string, key: string, keepS: string): number {
  if (key === '') usage('gsdt-domain resolve <key> [--keep <n>]');
  const pl = place(repo);
  const BASE = base(pl.main);
  if (pl.top !== pl.main || pl.branch !== BASE) die(`gsdt-domain resolve runs in the main checkout on '${BASE}'`);
  const list = domainDisputed(pl.main, key);
  if (list.length === 0) die(`no disputed claim for ${key}`);
  if (keepS === '') {
    say(`disputed claims of ${key}:`);
    list.forEach((e, i) => say(`  ${i + 1}. ${e.fact.text} (${e.fact.source}, ${e.fact.date})`));
    say(`ask the user which holds, then: gsdt-domain resolve ${key} --keep <n>`);
    return 0;
  }
  if (!/^[0-9]+$/.test(keepS)) usage('--keep needs a number');
  if (!acquireLock(pl.main)) return 1;
  try {
    const r = domainResolveWrite(pl.main, key, parseInt(keepS, 10));
    if (!r.ok) die(r.error);
    const rel = relUnder(pl.main, r.file);
    const c = git(pl.main, ['commit', '-q', '-m', `domain: resolve ${key} (kept claim ${keepS})`, '--', rel]);
    if (c.status !== 0) {
      git(pl.main, ['checkout', '-q', 'HEAD', '--', rel]);
      die(`the commit failed: ${chomp(c.stderr || c.stdout)}`);
    }
    say(`✔ ${key}: claim ${keepS} kept; the others are replaced — committed ${rel} (not pushed)`);
    return 0;
  } finally {
    releaseLock();
  }
}

// ── main ────────────────────────────────────────────────────────────────────

function run(argv: string[]): number | Promise<number> {
  const sub = argv[0] ?? '';
  if (sub === '' || sub === '-h' || sub === '--help' || sub === 'help') {
    out(HELP);
    return sub === '' ? 64 : 0;
  }
  const args = argv.slice(1);
  let repo = '';
  let n = '';
  let json = false;
  let onBase = false;
  let all = false;
  let topic = '';
  let resume = false;
  let print = false;
  let provider = '';
  let keep = '';
  const ro: ReviewOpts = { from: '', second: false, reviewer: '', noSecond: '', noSecondSet: false, printBrief: false };
  const need = (i: number, what: string): string => {
    const v = args[i + 1];
    if (v === undefined) usage(`${args[i]} needs ${what}`);
    return v as string;
  };
  for (let i = 0; i < args.length; i++) {
    const a = args[i] as string;
    switch (a) {
      case '--repo':
        repo = need(i++, 'a path');
        break;
      case '--json':
        json = true;
        break;
      case '--base':
        onBase = true;
        break;
      case '--all':
        all = true;
        break;
      case '--topic':
        topic = need(i++, 'a topic');
        break;
      case '--resume':
        resume = true;
        break;
      case '--print':
        print = true;
        break;
      case '--provider':
        provider = need(i++, 'a name');
        break;
      case '--keep':
        keep = need(i++, 'a number');
        break;
      case '--from':
        ro.from = need(i++, 'a file');
        break;
      case '--second':
        ro.second = true;
        break;
      case '--reviewer':
        ro.reviewer = need(i++, 'a name');
        break;
      case '--no-second':
        ro.noSecond = need(i++, 'a reason');
        ro.noSecondSet = true;
        break;
      case '--print-brief':
        ro.printBrief = true;
        break;
      case '-h':
      case '--help':
        out(HELP);
        return 0;
      default:
        if (a.startsWith('-')) usage(`unknown option: ${a}`);
        if (n !== '') usage(`one ${sub === 'resolve' ? 'key' : 'phase number'} only (got '${n}' and '${a}')`);
        n = a;
    }
  }
  switch (sub) {
    case 'status':
      return doStatus(repo, json);
    case 'sources':
      return doSources(repo);
    case 'facts':
      return doFacts(repo, onBase, topic, all);
    case 'skill':
      say(skillFile());
      return 0;
    case 'review': {
      const modes = [ro.printBrief, ro.noSecondSet, ro.from !== ''].filter(Boolean).length;
      if (modes > 1) usage('--print-brief, --from and --no-second do not go together');
      return doReview(repo, n, ro);
    }
    case 'approve':
      return doApprove(repo, n);
    case 'seed':
      return doSeed(repo, resume, provider, print);
    case 'fold':
      return doFold(repo);
    case 'resolve':
      return doResolve(repo, n, keep);
    default:
      return usage(`unknown subcommand: ${sub} (seed, status, sources, facts, skill, review, approve, fold, resolve)`);
  }
}

export function main(argv: string[]): number | Promise<number> {
  try {
    return run(argv);
  } catch (e) {
    if (e instanceof Quit) return e.code;
    throw e;
  }
}
