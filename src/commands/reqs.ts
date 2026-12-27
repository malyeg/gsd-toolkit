// gsdt-reqs — a phase's requirements (docs/plan-gsdt-domain.md §6, §7): the gap
// review of the requirements draft by a second reader (review) and the owner's
// yes (approve), and the worked examples of the SPEC with what names them
// (examples, read-only: src/domain.ts exampleCoverage). All run only in the
// phase's own phase-<N>-* worktree. The know-how is the gsdt-domain skill;
// which step is open is src/domain.ts domainGate. The knowledge base itself is gsdt-domain (src/commands/domain.ts).
// Launcher: bin/gsdt-reqs -> src/launch.mjs reqs.
import { mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chomp, commandOnPath, gapAnswerProblem, git, GAP_USAGE_LIMIT_RE, gapReviewParse, gapReviewProblem, isFile, lf } from '../common.ts';
import { ownerOnly } from '../questions.ts';
import { briefingLevel, DOMAIN_DIR, domainGate, domainHash, domainHashFile, domainSources, domainToday, exampleCoverage, fileKey, gitIgnored, plainSpecs } from '../domain.ts';
import { cli, phasePlace as cliPhasePlace, Quit, readText, runCli, say } from '../domain-cli.ts';
import type { PhasePlace as DomainPhasePlace } from '../domain-cli.ts';
import { reviewBrief } from '../domain-text.ts';
import { REVIEW_PROVIDER_AMBIGUOUS, reviewerFor, reviewerRun, sessionProvider } from '../provider.ts';
import { spawnSyncX as spawnSync } from '../spawn.ts';
import { err, out } from '../stdio.ts';
import { approvalLevel, levelAfterChange, levelOf } from '../foreman-level.ts';
import type { Level, Leveled } from '../foreman-level.ts';

export const HELP = `
gsdt-reqs — a phase's requirements: the gap review of the draft the agent wrote
(<P>-REQS-DRAFT.md) by a second reader, and the owner's yes.

The know-how is the gsdt-domain skill; gsdt-flow-next says which step is open.

Usage:
  gsdt-reqs review [<N>]
                     run the repo's reviewer (review_provider) on the draft;
                     publishes <P>-GAP-REVIEW.md only when the answer counts.
                     Failed reviewer output is available at a local diagnostics path.
  gsdt-reqs review [<N>] --print-brief
                     the reviewer's brief, as text (for a fallback helper)
  gsdt-reqs review [<N>] --from <file> --reviewer "<who> (fallback: <why>)"
                     hand in a review made another way
  gsdt-reqs review [<N>] --from <file> --second --reviewer "<who>"
                     a full phase: add the second review under the first
  gsdt-reqs review [<N>] --no-second "<who said it: their words>"
                     a full phase: no second review — only on the user's
                     word; otherwise hand in a second review of the current
                     draft
  gsdt-reqs sheet-review [<N>] [--check]
                     print the review disclosure to copy into the owner's
                     sheet, or check the sheet before showing it
  gsdt-reqs approve [<N>]
                     after the owner's yes: write <P>-SPEC-APPROVAL.md and
                     rename the draft to <P>-SPEC.md (or record a changed SPEC)
  gsdt-reqs approve [<N>] --level brave|careful
                     how careful gsdt-foreman is in this phase, when the owner
                     chose it; without it the five lines of the sheet say it
  gsdt-reqs approve [<N>] --as-written "<why>" [--by "<who: their words>"]
  gsdt-reqs approve [<N>] --check     would it be taken? Writes nothing
                     the owner's answers change nothing in the draft (e.g.
                     every answer is the recommended one): approve it as it
                     is, and record why
  gsdt-reqs examples [<N>]
                     the worked examples of <P>-SPEC.md (EX-<n>), one line
                     each: the plans that name it and the tests that name it
                     (read-only)

  <N>      phase number; default: from the current phase-<N>-* branch
  --repo   the checkout to work in (default: the current one)

All commands run only in the phase's own phase-<N>-* worktree.

approve refuses a draft that has not changed since the owner's answers were
recorded in the sheet (the draft just before the last commit that changed
## Your answers, or at HEAD while that edit is not committed): update it with
what the answers change first, or say why it needs no change with
--as-written "<why>". When git cannot tell (the sheet was never committed), it
approves and says it could not check.

examples: a plan names an id anywhere in its *-PLAN.md. A test reference comes
from a conventional test file outside .planning/. Add comma-separated Git-relative
globs in example_test_files in .gsd.conf for custom test paths. For manual results,
record "- EX-1: checked by hand by <name>" in <P>-VALIDATION.md. The command
reports references without running the tests. A SPEC without EX- ids has
nothing to show. Exit 0 when every example has a plan and, once a plan has a
SUMMARY, a test reference or manual result. Exit 1 for missing coverage or
an explicit outcome that contradicts the SPEC.

Exit: 0 done; 1 wrong place, missing file or refused; 3 (review) the reviewer
could not run or its answer does not count — reason=usage-limit | not-installed
| no-run-for-provider | empty | incomplete | reviewer-failed | draft-changed — nothing published;
64 usage.

\`study = off\` in .gsd.conf turns the steps off for the repo. The project's
knowledge base (.planning/domain/) is gsdt-domain.
`;

const C = cli('gsdt-reqs');
const { die, usage } = C;

type PhasePlace = DomainPhasePlace;
/** review and approve: only in the phase's own phase-<N>-* worktree */
const phasePlace = (repo: string, n0: string, sub: string): PhasePlace => cliPhasePlace(C, repo, n0, sub);

// ── review ──────────────────────────────────────────────────────────────────

const header = (lines: [string, string][]): string => lines.map(([k, v]) => `${k}: ${v}`).join('\n');

/** exit 3: nothing published */
function notCounted(reason: string, detail: string, next: string, diagnostics = ''): never {
  err(`✖ gsdt-reqs review: nothing published — reason=${reason}: ${detail}\n`);
  if (next !== '') err(`  next: ${next}\n`);
  if (diagnostics !== '') err(`  diagnostics: ${diagnostics}\n`);
  throw new Quit(3);
}

function saveProviderDiagnostics(content: string): string {
  let dir = '';
  try {
    dir = mkdtempSync(path.join(tmpdir(), 'gsdt-reqs-diagnostics-'));
    const file = path.join(dir, 'diagnostics.log');
    writeFileSync(file, content, { mode: 0o600 });
    return file;
  } catch {
    if (dir !== '') rmSync(dir, { recursive: true, force: true });
    err('  could not save provider diagnostics\n');
    return '';
  }
}

function answerReason(text: string, stderr = ''): [string, string] | null {
  if (GAP_USAGE_LIMIT_RE.test(text) || (text.trim() === '' && GAP_USAGE_LIMIT_RE.test(stderr))) return ['usage-limit', 'the reviewer hit its usage limit'];
  const why = gapAnswerProblem(text);
  if (why === null) return null;
  if (text.trim() === '') return ['empty', why];
  return ['incomplete', why];
}

type ReviewOpts = { from: string; second: boolean; reviewer: string; noSecond: string; noSecondSet: boolean; printBrief: boolean; /** the answer in `from` is the repo's own reviewer's (handInReview) */ ran?: boolean };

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
      ticket: isFile(`${pd}/${p}-TICKET.md`), // a phase from before 0.23.0
      brief: isFile(`${pd}/${p}-BRIEF.md`), // the agreed brief (gsdt-start --brief)
      index: isFile(`${top}/${DOMAIN_DIR}/INDEX.md`),
      sources: domainSources(top).map((s) => `${s.target}${s.what !== '' ? ` — ${s.what}` : ''} → ${s.resolved}${s.kind === 'path' && !s.exists ? ' (missing here)' : ''}`),
    });
  if (o.printBrief) {
    out(brief());
    return 0;
  }
  const fallbackNext = `start a fresh helper (how to start one: gsdt-rules helper) that has not seen the draft being made, give it the text of gsdt-reqs review ${n} --print-brief, save its answer to a file, then: gsdt-reqs review ${n} --from <file> --reviewer "<your agent> (fallback: <why>)"`;

  // --no-second: a full phase says why there is no second review
  if (/[\r\n]/.test(o.reviewer) || /[\r\n]/.test(o.noSecond)) usage('reviewer names and reasons must each fit on one line');
  if (o.noSecondSet) {
    const no = ownerOnly('gsdt-reqs review --no-second');
    if (no !== '') die(no);
    if (o.noSecond.trim() === '') usage('--no-second needs a reason: gsdt-reqs review <N> --no-second "<why>"');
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
    if (why !== null) die(`the second review goes under a first one that counts — ${why}. Run gsdt-reqs review ${n} first`);
    const text = readText(reviewFile);
    const r = gapReviewParse(text);
    const sec = r.header.get('second');
    if (sec !== undefined) die(`${rel(reviewFile)} already says second: ${sec}`);
    if ((r.header.get('draft') ?? '') !== domainHashFile(draft)) {
      notCounted('draft-changed', `${rel(draft)} changed after the first review: both reviews must read the same draft`, `(1) two reviews of one draft: put back the draft the first review read and hand the second in again, or delete ${rel(reviewFile)} and run both on the current draft (gsdt-reqs review ${n}, then a fresh helper with the text of gsdt-reqs review ${n} --print-brief, handed in with --from <file> --second --reviewer "<who>"); or (2) ask the user whether one review is enough, and only on their word: gsdt-reqs review ${n} --no-second "<who said it: their words>"`);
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
  let sameAi = false;
  let providerDiagnostics: (() => string) | undefined;
  if (o.from !== '') {
    if (o.reviewer.trim() === '') usage('--from needs --reviewer "<who> (fallback: <why>)"');
    answer = readFromFile(o.from);
    reviewer = o.reviewer.trim();
    fallback = o.ran !== true;
    const author = sessionProvider();
    sameAi = (author === 'codex' || author === 'claude') &&
      reviewer.toLowerCase().split(/[\s(]/, 1)[0] === author;
  } else {
    const rv = reviewerFor(main, sessionProvider());
    const rp = rv.reviewer;
    if (rp === '') usage(REVIEW_PROVIDER_AMBIGUOUS);
    if (rv.warning !== '') {
      err(`⚠ gsdt-reqs review: ${rv.warning} (review_provider = ${rp}, and ${rp} runs this session); name another reviewer in .gsd.conf, or remove the key\n`);
      sameAi = true;
    }
    const tmp = mkdtempSync(path.join(tmpdir(), 'gsdt-reqs-'));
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
      providerDiagnostics = () => saveProviderDiagnostics([
        `provider: ${rp}\nexit: ${r.status}\nsignal: ${r.signal ?? ''}\nerror: ${r.error?.message ?? ''}`,
        `stdout:\n${r.stdout ?? ''}`,
        `stderr:\n${stderr}`,
        ...(rs.output === 'file' ? [`answer file:\n${answer}`] : []),
      ].join('\n'));
      const bad = answerReason(answer, stderr);
      const exit = r.status !== 0 && r.status !== null ? ` (exit ${r.status})` : '';
      if (r.error && answer.trim() === '') {
        notCounted('empty', `${rs.cmd} did not run: ${r.error.message}`, fallbackNext, providerDiagnostics());
      }
      if (bad !== null) notCounted(bad[0], `${rp}: ${bad[1]}${exit}`, fallbackNext, providerDiagnostics());
      if (r.error || r.status !== 0) {
        const detail = r.error?.message ?? (r.signal ? `terminated by ${r.signal}` : 'unsuccessful exit');
        notCounted('reviewer-failed', `${rp}: ${detail}${exit}`, fallbackNext, providerDiagnostics());
      }
      reviewer = rp;
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }
  const bad = answerReason(answer);
  if (bad !== null) notCounted(bad[0], bad[1], fallback ? 'have the helper answer in the brief\'s form, then hand it in again' : fallbackNext);
  if (domainHashFile(draft) !== draftHash) {
    notCounted('draft-changed', `${rel(draft)} changed while it was reviewed`, `gsdt-reqs review ${n} again (do not touch the draft while it is reviewed)`, providerDiagnostics?.());
  }
  const head: [string, string][] = [
    ['draft', draftHash],
    ['reviewer', reviewer],
    ['date', domainToday()],
  ];
  const moneyIds = [...moneyChoices(readText(draft)).keys()];
  if (moneyIds.length > 0) head.push(['money-choices', moneyIds.join(' ')]);
  if (fallback) head.push(['fallback', 'yes']);
  if (sameAi) head.push(['same-ai', 'yes']);
  if (fallback && level === 'full') {
    head.push(['second', "none — the first review is a fallback: the repo's reviewer could not run, and two helpers of one agent are not two different readers"]);
  }
  const text = `${header(head)}\n\n${answer.trim()}\n`;
  // checked in full before it is published
  const tmpReview = `${reviewFile}.tmp-${process.pid}`;
  rmSync(tmpReview, { force: true });
  writeFileSync(tmpReview, text, { flag: 'wx' });
  const why = gapReviewProblem(tmpReview);
  if (why !== null) {
    rmSync(tmpReview, { force: true });
    notCounted('incomplete', why, fallbackNext, providerDiagnostics?.());
  }
  renameSync(tmpReview, reviewFile);
  const ids = gapReviewParse(text).parts.flatMap((x) => x.findings);
  say(`✔ ${rel(reviewFile)} published (${reviewer}): ${ids.length} finding(s). Commit it.`);
  if (level === 'full' && !fallback) say(`  a full phase: hand in the second review with gsdt-reqs review ${n} --from <file> --second --reviewer "<who>" (or, only on the user's word, --no-second "<who said it: their words>")`);
  say('  then check each finding against its source, fix the draft, and write one line per finding under ## Answers');
  return 0;
}

/** the header line `key: value` set (replaced, or added after the last header line) */
function setHeader(text: string, key: string, value: string): string {
  const ls = lf(text).split('\n');
  let last = -1;
  for (let i = 0; i < ls.length; i++) {
    const m = /^([a-z][a-z-]*):/.exec(ls[i] as string);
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

// ── owner-facing review disclosure ──────────────────────────────────────────

const REVIEW_DISCLOSURE_PREFIX = 'Review disclosure: ';
const INDEPENDENCE_CLAIM = /\b(?:independent|cross[\s\p{Pd}]*ai|external|unaffiliated)\s+(?:(?:Claude|Codex|AI|human)\s+)?review(?:ers?|s)?\b|\b(?:reviewed|checked)\s+independently\b/giu;

function claimsIndependence(sheet: string): boolean {
  const prose = sheet.replace(/[*_`]/g, '');
  return Array.from(prose.matchAll(INDEPENDENCE_CLAIM)).some((claim) => {
    const prefix = prose.slice(0, claim.index);
    if (/\b(?:no|not|never|without)\b[^.!?;:\n]*$/i.test(prefix)) return false;
    const after = prose.slice(claim.index + claim[0].length);
    return !/^\s+(?:(?:was|were|is|are)\s+(?:unavailable|missing|requested|declined|not\s+available)|(?:could|did)\s+not\s+(?:run|review))\b/i.test(after);
  });
}

function reviewDisclosure(review: string): { line: string; required: boolean; limited: boolean } {
  const { header, hasSecondPart, parts } = gapReviewParse(review);
  const name = header.get('reviewer') ?? '';
  const second = header.get('second') ?? '';
  const legacyFallback = /\s*\(fallback(?:\s*:\s*([\s\S]*?))?\)\s*$/i.exec(name);
  const fallback = header.get('fallback') === 'yes' || legacyFallback !== null ||
    /^none\s*—\s*the first review is a fallback\b/i.test(second);
  const sameAi = header.get('same-ai') === 'yes';
  const reviewerName = (legacyFallback ? name.slice(0, legacyFallback.index) : name).trim() || 'Name not recorded';
  const fallbackWhy = legacyFallback?.[1]?.trim();
  let disclosure: string;
  if (fallback) {
    const helper = sameAi ? 'A helper using the same AI as the draft writer' : 'A fallback reviewer';
    disclosure = `The configured reviewer could not review. ${fallbackWhy ? `Recorded reason: ${fallbackWhy}.` : 'The reason was not recorded.'} ${helper} reviewed the draft (${reviewerName}).`;
  } else if (sameAi) {
    disclosure = `The configured reviewer used the same AI as the draft writer (${reviewerName}).`;
  } else {
    disclosure = `First reviewer: ${reviewerName}.`;
  }
  if (hasSecondPart) {
    disclosure += ` Second reviewer: ${second || parts[1]?.who || 'name not recorded'}.`;
  } else if (second !== '') {
    const reason = /^none\s*(?:[—–-]\s*)?/i.test(second) ? second.replace(/^none\s*(?:[—–-]\s*)?/i, '') : '';
    disclosure += ` There was no second review. ${reason ? `Recorded reason: ${reason}.` : 'The reason was not recorded.'}`;
  }
  return {
    line: REVIEW_DISCLOSURE_PREFIX + disclosure,
    required: fallback || sameAi || hasSecondPart || second !== '' || name === '',
    limited: fallback || sameAi || name === '',
  };
}

function checkSheetDisclosure(sheet: string, disclosure: ReturnType<typeof reviewDisclosure>, n: string, strict = false): void {
  const lines = lf(sheet).replace(ANSWERS_RE, '').split('\n');
  const declarations = lines.filter((line) => line.trimStart().startsWith(REVIEW_DISCLOSURE_PREFIX));
  if (disclosure.limited && claimsIndependence(lines.filter((line) => line !== disclosure.line).join('\n'))) {
    die(`the sheet claims reviewer independence that the review record does not establish. Remove the claim, run gsdt-reqs sheet-review ${n}, and show the corrected sheet to the owner for a new answer`);
  }
  if (strict || disclosure.required || declarations.length > 0) {
    if (declarations.length !== 1 || declarations[0] !== disclosure.line) {
      die(`the sheet must contain the current review disclosure as a standalone line. Run gsdt-reqs sheet-review ${n}, replace the old text, and show the corrected sheet to the owner for a new answer`);
    }
  }
}

/** The author labels known money choices in the draft; the owner can answer in their own words. */
function moneyChoices(text: string): Map<string, string> {
  return new Map(Array.from(lf(text).matchAll(/^[ \t]*(?:[-*] )?(MONEY-[1-9]\d*):[ \t]*([^\n]*)$/gm),
    (m) => [m[1]!, m[2]!.trim()]));
}

function checkMoneyChoices(draft: string, sheet: string, reviewFile: string, approving: boolean): void {
  const draftChoices = moneyChoices(draft);
  for (const id of fileKey(reviewFile, 'money-choices').split(/\s+/).filter(Boolean)) {
    if (!draftChoices.has(id)) die(`the reviewed money choice ${id} is missing from the draft; keep its question through approval`);
  }
  const choices = moneyChoices(lf(sheet).replace(ANSWERS_RE, ''));
  for (const [id, question] of draftChoices) {
    if (!question || choices.get(id) !== question) die(`show the owner the money choice ${id} on the sheet using the question from the draft before asking for approval`);
  }
  if (!approving) return;
  const answers = moneyChoices(answersOf(sheet));
  for (const id of choices.keys()) {
    const answer = answers.get(id);
    if (!answer || /^(?:pending|tbd|unanswered|ask (?:the )?owner|all recommended|all recommendations|as recommended)[.!]?$/i.test(answer)) {
      die(`record the owner's specific choice for ${id} under ## Your answers (option letter or their words) before approving`);
    }
  }
}

function doSheetReview(repo: string, n0: string, check: boolean): number {
  const { n, pd, p, rel } = phasePlace(repo, n0, 'sheet-review');
  const review = `${pd}/${p}-GAP-REVIEW.md`;
  const problem = gapReviewProblem(review);
  if (problem !== null) die(`${rel(review)} does not count yet (${problem})`);
  const disclosure = reviewDisclosure(readText(review));
  if (!check) {
    say(disclosure.line);
    return 0;
  }
  const sheet = `${pd}/${p}-REQS-SHEET.md`;
  if (!isFile(sheet)) die(`no ${rel(sheet)}: write the sheet first`);
  const sheetText = readText(sheet);
  checkSheetDisclosure(sheetText, disclosure, n, true);
  checkMoneyChoices(readText(`${pd}/${p}-REQS-DRAFT.md`), sheetText, review, false);
  say(`✔ ${rel(sheet)} has the current review disclosure`);
  return 0;
}

// ── approve ─────────────────────────────────────────────────────────────────

/** `level:` and `known:` of the approval (src/foreman-level.ts): how freely gsdt-foreman may go on without a question */
const levelLines = (l: Leveled, chosen: Level | ''): [string, string][] => [['level', chosen !== '' ? `${chosen} — the owner chose it` : `${l.level} — ${l.why}`], ['known', l.known.join(', ') || '-']];

/** said at every yes, so that nobody sets a phase to brave unseen */
const sayLevel = (approval: string): void => { const l = approvalLevel(readText(approval)); say(`level: ${l.level} — ${l.why}`); };

function doApprove(repo: string, n0: string, asWritten: string | null, by = '', check = false, level: Level | '' = ''): number {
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
      if (now === fileKey(approval, 'spec') && level === '') {
        say(`✔ ${rel(spec)} is approved as it is — nothing to do`);
        return 0;
      }
      if (check) return 0;
      let t = readText(approval);
      t = setKey(t, 'spec', now);
      t = setKey(t, 'changed', domainToday());
      if (by !== '') t = setKey(t, 'by', by);
      // without the owner's word the level never goes up to brave, and an approval with no level stays without one: careful
      const sheetNow = isFile(sheet) ? readText(sheet) : '', had = approvalLevel(t);
      if (level !== '' || had.level === 'brave') for (const [k, v] of levelLines(level !== '' ? levelOf(sheetNow) : levelAfterChange(had, sheetNow), level)) t = setKey(t, k, v);
      writeFileSync(approval, t);
      sayLevel(approval);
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
  const sheetText = readText(sheet);
  checkSheetDisclosure(sheetText, reviewDisclosure(readText(review)), n);
  checkMoneyChoices(readText(draft), sheetText, review, true);
  if (answersOf(sheetText) === '') {
    die(`${rel(sheet)} has no answers under ## Your answers: show the sheet to the user, write the answers in their words with the date, then approve`);
  }
  // the owner's answers reach the draft: it must differ from the draft as it was just before the
  // answers were last recorded in the sheet (the parent of the last commit that changed
  // `## Your answers`, or HEAD while that edit is not committed), unless the answers change nothing
  // (--as-written "<why>"). A clarification edit made while the sheet was shown, before the answers,
  // therefore does not count as the answers reaching the draft. A retry after a cut-short approval
  // was checked the first time: it keeps that line. A phase approved before this rule is never
  // re-checked (approve is not run again on it).
  let draftLine = '';
  if (isFile(approval)) {
    draftLine = fileKey(approval, 'draft');
  } else {
    const since = draftSinceAnswers(top, rel(sheet), rel(draft), draft, sheet);
    if (since.state === 'same' && asWritten === null) {
      die(`${rel(draft)} has not changed since the answers were recorded in ${rel(sheet)} (${since.where}): update the draft with them, or if it already holds them (e.g. every answer is the recommended one): gsdt-reqs approve ${n} --as-written "<why>"`);
    }
    if (since.state === 'unknown' && asWritten === null) say(`• could not check whether ${rel(draft)} changed since the answers were recorded (${since.why}): approving it as it is`);
  }
  if (asWritten !== null) draftLine = `as written — ${asWritten}`;
  if (check) {
    say(`✔ ${rel(draft)} can be approved; nothing is written`);
    return 0;
  }
  // 1. the approval, 2. the rename (the last write, one atomic rename)
  writeFileSync(approval, `spec: ${domainHashFile(draft)}\nsheet: ${domainHashFile(sheet)}\nreview: ${domainHashFile(review)}\n${draftLine !== '' ? `draft: ${draftLine}\n` : ''}${by !== '' ? `by: ${by}\n` : ''}${levelLines(levelOf(sheetText), level).map(([k, v]) => `${k}: ${v}\n`).join('')}date: ${domainToday()}\n`);
  renameSync(draft, spec);
  say(`✔ approved: ${rel(spec)} (the draft, renamed) and ${rel(approval)} — commit both. Discuss reads the SPEC as the locked requirements: /gsd-discuss-phase ${n}`);
  sayLevel(approval);
  return 0;
}

const ANSWERS_RE = /^## Your answers[ \t]*\n([\s\S]*?)(?=^## |(?![\s\S]))/m;
/** the text under `## Your answers` ('' = none, or no sheet) */
export const answersOf = (text: string | null): string => (text === null ? '' : (ANSWERS_RE.exec(lf(text))?.[1] ?? '').trim());

/**
 * Did the draft change since the owner's answers were recorded? The baseline is the draft just
 * before the answers went into the sheet: at HEAD while the sheet's `## Your answers` differs from
 * HEAD's (not committed yet), else at the parent of the newest commit that changed that section
 * (so the answers and the draft changed in one commit count as changed). `unknown` = git cannot
 * tell: the sheet is not in HEAD, no commit changed the section, or the draft was not committed
 * before the answers were recorded.
 */
function draftSinceAnswers(top: string, sheetRel: string, draftRel: string, draft: string, sheet: string): { state: 'same' | 'changed' | 'unknown'; why: string; where: string } {
  const show = (rev: string, file: string): string | null => {
    const r = git(top, ['show', `${rev}:${file}`]);
    return r.status === 0 ? r.stdout : null;
  };
  const head = show('HEAD', sheetRel);
  if (head === null) return { state: 'unknown', why: `${sheetRel} was never committed`, where: '' };
  let base = '';
  let where = '';
  if (answersOf(readText(sheet)) !== answersOf(head)) {
    base = 'HEAD';
    where = 'not committed yet';
  } else {
    const log = git(top, ['log', '--format=%H', '--', sheetRel]);
    if (log.status !== 0) return { state: 'unknown', why: 'git log failed', where: '' };
    for (const c of chomp(log.stdout).split('\n').filter((l) => l !== '')) {
      if (answersOf(show(c, sheetRel)) !== answersOf(show(`${c}^`, sheetRel))) {
        base = `${c}^`;
        where = c.slice(0, 7);
        break;
      }
    }
    if (base === '') return { state: 'unknown', why: `no commit recorded the answers in ${sheetRel}`, where: '' };
  }
  const then = show(base, draftRel);
  if (then === null) return { state: 'unknown', why: `${draftRel} was not committed before the answers were recorded`, where };
  return domainHash(then) === domainHashFile(draft) ? { state: 'same', why: '', where } : { state: 'changed', why: '', where };
}

function setKey(text: string, key: string, value: string): string {
  const re = new RegExp(`^${key}:.*$`, 'm');
  if (re.test(text)) return text.replace(re, `${key}: ${value}`);
  return `${text.replace(/\n*$/, '\n')}${key}: ${value}\n`;
}

// ── examples ────────────────────────────────────────────────────────────────

/** the worked examples of the SPEC and what names them: exampleCoverage (src/domain.ts) is the one answer */
function doExamples(repo: string, n0: string): number {
  const { top, pd, p, rel } = phasePlace(repo, n0, 'examples');
  const spec = `${pd}/${p}-SPEC.md`;
  if (!isFile(spec)) {
    say(`• no ${rel(spec)} yet: no worked examples to follow`);
    return 0;
  }
  const cov = exampleCoverage(top, pd, p);
  if (cov.examples.length === 0) {
    say(`• ${rel(spec)} has no worked example with an id (EX-<n>): nothing to follow`);
    return 0;
  }
  for (const e of cov.examples) {
    const evidence = [
      e.tests.length > 0 ? `test reference: ${e.tests.join(', ')}` : '',
      e.byHand !== '' ? `manual result: ${p}-VALIDATION.md: ${e.byHand}` : '',
    ].filter(Boolean);
    say(`${e.id}  ${e.text}`);
    say(`    plan: ${e.plans.length > 0 ? e.plans.join(', ') : 'none'}   ${evidence.join('   ') || 'test evidence: none'}`);
  }
  const testsDue = cov.executed && cov.noTest.length > 0;
  if (cov.noPlan.length > 0) say(`✖ no plan names ${cov.noPlan.join(', ')}: each plan names the examples it builds, with the outcome it expects and the test that will prove it`);
  if (cov.noTest.length > 0) say(`${testsDue ? '✖' : '•'} no test reference or manual result for ${cov.noTest.join(', ')}${testsDue ? '' : ' yet'}`);
  for (const mismatch of cov.mismatches) say(`✖ ${mismatch}`);
  return cov.noPlan.length > 0 || testsDue || cov.mismatches.length > 0 ? 1 : 0;
}

// ── main ────────────────────────────────────────────────────────────────────

function run(argv: string[]): number {
  const sub = argv[0] ?? '';
  if (sub === '' || sub === '-h' || sub === '--help' || sub === 'help') {
    out(HELP);
    return sub === '' ? 64 : 0;
  }
  const args = argv.slice(1);
  let repo = '';
  let n = '';
  const ro: ReviewOpts = { from: '', second: false, reviewer: '', noSecond: '', noSecondSet: false, printBrief: false };
  let asWritten: string | null = null;
  let level: Level | '' = '';
  let by = '';
  let checkSheet = false;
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
      case '--check':
        checkSheet = true;
        break;
      case '--level': {
        const v = need(i++, 'brave or careful');
        if (v !== 'brave' && v !== 'careful') usage(`--level is brave or careful, not ${v}`);
        level = v as Level;
        break;
      }
      case '--by':
        by = need(i++, 'who said it').replace(/\s+/g, ' ').trim();
        if (by === '') usage('--by needs who said it');
        break;
      case '--as-written':
        asWritten = need(i++, 'a reason');
        if (asWritten.trim() === '') usage('--as-written needs a reason: gsdt-reqs approve <N> --as-written "<why>"');
        asWritten = asWritten.trim();
        break;
      case '-h':
      case '--help':
        out(HELP);
        return 0;
      default:
        if (a.startsWith('-')) usage(`unknown option: ${a}`);
        if (n !== '') usage(`one phase number only (got '${n}' and '${a}')`);
        n = a;
    }
  }
  if (checkSheet && sub !== 'sheet-review' && sub !== 'approve') usage('--check goes with sheet-review and approve');
  if (by !== '' && sub !== 'approve') usage('--by goes with approve');
  if (level !== '' && sub !== 'approve') usage('--level goes with approve');
  switch (sub) {
    case 'review': {
      const modes = [ro.printBrief, ro.noSecondSet, ro.from !== ''].filter(Boolean).length;
      if (modes > 1) usage('--print-brief, --from and --no-second do not go together');
      if (asWritten !== null) usage('--as-written goes with approve');
      return doReview(repo, n, ro);
    }
    case 'approve': {
      const no = checkSheet ? '' : ownerOnly('gsdt-reqs approve');
      return no === '' ? doApprove(repo, n, asWritten, by, checkSheet, level) : (err(`✖ ${no}\n`), 1);
    }
    case 'sheet-review':
    case 'examples':
      if (ro.from !== '' || ro.second || ro.reviewer !== '' || ro.noSecondSet || ro.printBrief || asWritten !== null) usage(`${sub} takes only [<N>] and --repo${sub === 'sheet-review' ? ' and --check' : ''}`);
      return sub === 'sheet-review' ? doSheetReview(repo, n, checkSheet) : doExamples(repo, n);
    default:
      return usage(`unknown subcommand: ${sub} (review, sheet-review, approve, examples)`);
  }
}

/** gsdt-foreman ran the repo's own reviewer itself, inside its limits: this is that answer, not a fallback. Throws the reason. */
export function handInReview(top: string, n: string, file: string, reviewer: string): void {
  try {
    doReview(top, n, { from: file, second: false, reviewer, noSecond: '', noSecondSet: false, printBrief: false, ran: true });
  } catch (e) {
    throw new Error(e instanceof Quit ? `the review does not count (exit ${e.code})` : (e as Error).message);
  }
}

export function main(argv: string[]): number | Promise<number> {
  return runCli(() => run(argv));
}
