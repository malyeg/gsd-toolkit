// gsdt-flow-next — which phase-flow step comes next, read from the phase folder
// (port of bin/gsdt-flow-next; the old script is kept as the parity oracle in
// tests/fixtures/p3-old-bins/, see tests/ts/p3-flow-next.test.ts).
// Launcher: bin/gsdt-flow-next -> src/launch.mjs flow-next. The help text is HELP
// below (the header comment of the old script, "# " stripped).
//
// Bash quirks reproduced on purpose:
//  - jstr only escapes `\` and `"` (a newline in a field stays a raw newline);
//  - fm() reads the frontmatter with `sed -n '/^---$/,/^---$/p'`: a SECOND ---
//    pair later in the file starts a new range, and an unterminated one runs to
//    the end; the first `key:` line wins and ALL whitespace is dropped from it;
//  - a phase branch that does not match phase-<N> keeps its whole name as N
//    (sed does not substitute), which then fails the "invalid phase number" check;
//  - globs ($pd/$P-[0-9]*-PLAN.md, $P-*UAT.md, $P-*) list in BYTE order here; bash
//    sorts by the locale's collation (same order for the usual 07-01-PLAN.md names).
import { lastLeft, lastLook, toAsk } from '../last-look.ts';
import { FINDINGS_SUFFIX, unanswered } from '../findings.ts';
import { mkdirSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { chomp, commitTime, confGet, findMain, flowPlanner, git, GsdExit, isDir, isFile, leftWords, lf, migrateRefuse, NO_PASTE, phaseCompletionProblem, phaseDir, openNo, planOpen, planReviewPast, PLAN_OPEN, REVIEW_LOGIN_HELP, REVIEW_SIGNED_OUT, REVIEWS_NO_SECTION, reviewReplanned, reviewsProblem, SCREENS_NO, screensNo, validationPast, validationProblem, workflowFlag } from '../common.ts';
import { matchingSummaries, roadmapPhaseTitle, titleSlug } from '../roadmap.ts';
import { phaseSizes, phaseStrays, planningSize, planningSizeNotice, sizeLines, sizesNotSaid, straysNotSaid } from '../context.ts';
import { strayLines } from '../phase-files.ts';
import type { SizeLine } from '../context.ts';
import { legacyInstructionProblem } from '../instruction-files.ts';
import { guardArgv } from '../guard.ts';
import { normalizePath, relUnder } from '../spawn.ts';
import { GSD_GEMINI_GONE, REVIEWER_CHOICES, REVIEW_PROVIDER_AMBIGUOUS, providerGone, providerReviewFlag, reviewerFor, reviewerKnown, reviewerReadiness, sessionProvider } from '../provider.ts';
import { builtPlans, inspectReview, openRow, plansWait, reviewRequired } from '../design-review.ts';
import { DESIGN_NO_LIMIT, noIsAbout, designNoHalf, designNoRounds, uiPlanDeviationProblem, uiSaidNo, uiAgree, uiAgreeState, uiPlanChangeWords, uiCheckState, uiDesignState, uiExempt, uiGate, uiGates, uiLayoutState, uiReviewProblem, uiScreensAnswer, uiTasks } from '../ui.ts';
import { fixesOlder, lateReviews, lateScreens, named } from '../late.ts';
import { designPutOff, designReviewLate, gapStop, putOffItems, repairStop, uiAgreeLate } from '../ui-loop.ts';
import { unseenChanges } from '../ui-changes.ts';
import { domainBeforeDiscuss, domainGate, exampleCoverage } from '../domain.ts';
import type { DomainStep, ExampleCoverage } from '../domain.ts';
import { STACK_FILE, stackCarry, stackStep, stackWhat } from '../stack.ts';
import { acceptCoverageOf, acceptNewUnclear, acceptStep } from '../accept.ts';
import { FILM_RESULT_SUFFIX, FILM_SUFFIX, filmStep } from '../film.ts';
import { PERSONAS_FILE, personasState } from '../personas.ts';
import { summaryCoverageProblems, uatChecksAfterReviewFix } from '../uat.ts';
import { freshFor, freshStop } from '../flow-fresh.ts';
import { sessionTakes } from '../writer-lock.ts';
import { groupReview, roundMark } from '../group-review.ts';
import { GROUPS_SUFFIX, plannedGroups } from '../plan-groups.ts';
import { headings, recoverReview, reviewRecoveryState, reviewRunDirectory } from '../review-recovery.ts';

export const HELP = `
gsdt-flow-next — which phase-flow step comes next, read from the phase folder.

The step engine behind the /gsdt-flow skill. Looks at .planning/phases/<P>-*/
in the checkout you are standing in (a phase worktree) and prints the FIRST
step whose artifact is missing, in the agreed order. It runs nothing: the
skill (or you) runs the printed command, then calls this again. Because it
reads artifacts, it is resumable — after a crash or a /clear it simply says
where you are. A new phase that is in ROADMAP.md but has no folder yet starts
at its first step; the folder is made then (not with --checkpoint or --all). The same artifact list drives the guard's \`flow = strict\`
rule and a repo's pre-merge gate, so what this considers done, they accept.

Order:
  study        <P>-BRIEFING.md (level: light|targeted|     the gsdt-domain skill
               full|skip)
  draft        <P>-REQS-DRAFT.md                          the gsdt-domain skill
  gap-review   <P>-GAP-REVIEW.md counts, every finding    gsdt-reqs review
               answered (two reviews on a full phase)
  approve      <P>-SPEC.md + <P>-SPEC-APPROVAL.md          the user's yes, then
               (the owner's yes to <P>-REQS-SHEET.md)     gsdt-reqs approve
  stack        .planning/STACK-CHOICE.md approved by the   the gsdt-stack skill,
               owner (the Foundation phase of a repo     the owner's yes, then
               with no code; before the plan)            gsdt-stack approve
  discuss      <P>-CONTEXT.md                             /gsd-discuss-phase
  keep         <P>-DOMAIN.md (the facts to keep)          the gsdt-domain skill
  stack-context <P>-CONTEXT.md has the line "Stack:          the line, then the
               .planning/STACK-CHOICE.md @ <first 12 of   approved parts as
               hash:>" for the current approval (the     locked decisions
               Foundation phase, before the plan)
  ui-decision  no UI-SPEC and no PLAN yet → the skill asks "screens?",  gsdt-ui screens
               then records it in <P>-SCREENS.md
  design-system .planning/design/DESIGN.md filled (screens,   gsdt-ui design
               before the UI-SPEC; one per project)
  layout       <P>-LAYOUT.md: chosen /gsd-sketch + pages    gsdt-ui layout, /gsd-sketch
               (screens, before the UI-SPEC)
  design-validate independent prototype review            gsdt-screens validate
               and comparison after the UI-SPEC
  ui-phase     <P>-UI-SPEC.md (screens only)              /gsd-ui-phase
  ui-agree     <P>-UI-AGREED.md: the user's yes to the    the user's yes, then
               screens of that UI-SPEC (before the plan;  gsdt-ui agree
               a recorded screens yes needs the UI-SPEC
               first)
  plan         a <P>-NN-PLAN.md                           /gsd-plan-phase (.gsd.conf
                                                          planner = gsdt: gsdt-plan)
  review       <P>-REVIEWS.md                             configured independent reviewer
                                                          + /gsd-plan-phase --reviews
  replan       a PLAN committed after REVIEWS.md, with      /gsd-plan-phase --reviews
               no "Open: not ready to build" in it
               (a REVIEWS.md with no reviewer section counts
               once a plan ran or the replan happened)
  execute      a SUMMARY for every PLAN                   /gsd-execute-phase
  summary-coverage repair malformed SUMMARY coverage       GSD Core UAT classifier
  verifier     <P>-VERIFICATION.md exists                  (execute-phase re-run)
  gaps         <P>-VERIFICATION.md status gaps_found      --gaps / --gaps-only
  ui-check     <P>-UI-CHECK.md passed, code unchanged     gsdt-ui check
               since (screens only)
  ui-look      <P>-UI-LOOK.md: every picture and rule     gsdt-ui look
               answered, for that capture
  ux-audit     <P>-UX-AUDIT.md for the current build      gsdt-screens audit
               and capture, significant findings resolved
  acceptance   <P>-ACCEPTANCE.md for that capture and     gsdt-accept run
               the requirements, no fail left (screens;
               the owner test, by the reviewer)
  verify-work  a <P>-*UAT.md not pending/partial          /gsd-verify-work
               (the pages are checked before the user is asked to try them;
               an owner test committed after the last UAT with unclear
               lines opens it again for those lines)
  code-review  <P>-REVIEW.md; not clean → <P>-REVIEW-FIX  /gsd-code-review [--fix]
  uat-refresh  deferred local checks after review fixes   targeted checks and updated UAT
  ui-review    <P>-UI-REVIEW.md names the final capture  /gsd-ui-review
  validate     <P>-VALIDATION.md nyquist_compliant: true,  /gsd-validate-phase
               or a "## Validation Audit" with its result
               under it (manual-only left)
               — not with workflow.nyquist_validation false
  secure       <P>-SECURITY.md, threats_open: 0           /gsd-secure-phase
               (screens: when only code changed since the pages were judged,
               verify-work to secure come first, then ui-check to
               acceptance once for all of it. Files changed after their
               review or after secure are named again, only those)
  ui-approve   <P>-UI-APPROVAL.md names that capture      gsdt-ui sheet, gsdt-ui approve
  film         <P>-FILM.md and <P>-FILM-RESULT.md: the    the gsdt-film skill,
               phase's video for the client (screens;     gsdt-film run
               only while never filmed; the last step)
  done         → gsdt-finish
               Before done, GSD Core checks verification and UAT evidence.
               A stale report returns to verifier. A blocking UAT
               result returns to verify-work even in a complete UAT file.

Usage:
  gsdt-flow-next [<N>] [--repo <dir>] [--no-ui] [--all] [--json]
  gsdt-flow-next <N> --reviewer
    <N>       phase number; default: from the current phase-<N>-* branch
    --no-ui   this phase has no screens (skips ui-decision/ui-phase/ui-review)
    --ui      this phase has screens (settles ui-decision without a UI-SPEC)
              With neither, the answer recorded in <P>-SCREENS.md (gsdt-ui
              screens) is used; a flag wins over it.
    --checkpoint  include plan and summary counts and the last phase commit
    --auto    permit a fresh-session handoff during an automatic flow
    --research  request a technical research pass for this plan if enabled by the project
    --review-run-dir  prepare a review unless one can be recovered
    --fresh-review-run-dir  explicitly prepare another review
    --recover-review  save a matching completed review
    --all     print every remaining step, not just the next one
    --json    one JSON object per step
    --reviewer  only say who reviews and whether it is signed in here, now:
              reviewer=, state= (ready|not-ready|unknown), why=. A local
              check (claude and codex only); no step, nothing written.
              Not with --auto, --all, --json, --checkpoint or a review action.

stack is the owner's choice of the tech stack (src/stack.ts stackStep): only
in the roadmap's "Foundation" phase, while the main checkout has no code and
the phase has run nothing (no SUMMARY). Every other phase has none.

Planning reuses existing phase research and otherwise starts from the agreed
context and requirements. Use --research for a consequential technical unknown
that needs a separate research pass. workflow.research = false in
.planning/config.json disables separate research passes.

study, draft, gap-review, approve and keep are the business-analyst steps
(src/domain.ts domainGate); they run only in a repo whose base branch has
.planning/domain/INDEX.md (gsdt-domain seed), in a worktree branched after
it, and not with \`study = off\` in .gsd.conf. A phase whose discuss started
before a briefing, or whose briefing says level: skip, has none.

The UI gates cover design-system, layout, ui-check, ui-look and ui-approve.
New layouts add design-validate and ux-audit. Existing layouts can opt in
with \`design-review: required\`. Set \`ui_gates = off\` in .gsd.conf to drop
the UI gates. A phase whose UI-REVIEW.md is already on the base branch
skips checks of the rendered pages.

acceptance is the owner test (src/accept.ts acceptStep): the repo's reviewer
plays the business owner who never saw the code, writes test scenarios from
the requirements, they are walked in a browser, it judges the pictures. Only
for a phase with screens after the look and any required audit. \`acceptance = off\` in .gsd.conf, a
skipped UI check, or the UI exemption above drops it. Its unclear lines are
what verify-work asks the user.

film is the phase's video for the client (src/film.ts filmStep), played by
the people of .planning/PERSONAS.md. The last step before done, so no code
changes after it. Only for a phase with screens, and only while it was never
filmed: a film with scenes left out, one that could not run, or one out of
date does not hold the phase (gsdt-film status, the finish's warning and
gsdt-doctor name it). \`film = off\` in .gsd.conf, \`ui_gates = off\` or the
UI exemption drops it.

review_provider = claude|codex|agy|custom selects the independent reviewer
(agy = Antigravity, Gemini models). Not set: the other agent than the one
that runs this session (claude for Codex, codex for Claude or when not known).
Set to the session's own agent: used, and the notes of gap-review, review and
acceptance say first that the reviewer is the same AI as the builder.
The external gsd-review skill performs delegation, not this shell command.
Missing capabilities require a separate review session, never a skipped gate.
A REVIEWS.md whose reviewer failed (a Codex or Claude usage limit) does not
count; with Codex the note points at gsdt-codex-wait --wait-only.

Output (text): key=value lines — step, run, then (optional second command),
stop (why the skill must pause for the user after this step), note.

fresh=<step> [model=<model>] [ui=<yes|no>] (right after step=; "fresh", "fresh_model" and "fresh_ui" in
--json) only with --auto in a Codex session opened by gsdt-start --auto:
this step starts in a fresh session. End the turn now and do not run run=;
gsdt-start closes the window and opens a new one on this step (src/flow-fresh.ts).
`;

const SPACE = /[ \t\n\v\f\r]/g;

type Out = { rc: number; stdout: string; stderr: string; /** files over the limit and files not on the list, for the command itself to say */ big?: { repo: string; sizes: SizeLine[]; strays: ReturnType<typeof phaseStrays> } };
/** a bash `exit N` inside emit() / the main body */
class Stop extends Error {
  rc: number;
  constructor(rc: number) {
    super(`exit ${rc}`);
    this.rc = rc;
  }
}

/** bash $PWD: the logical cwd when the environment's PWD still names this directory */
function bashPwd(env: NodeJS.ProcessEnv, cwd: string): string {
  const p = env.PWD;
  if (p !== undefined && p.startsWith('/')) {
    try {
      if (realpathSync(p) === realpathSync(cwd)) return p;
    } catch {
      /* fall through */
    }
  }
  return cwd;
}

/** the lines `sed`/`grep` see: split on \n, no empty last piece for a final newline */
function fileLines(text: string): string[] {
  const l = text.split('\n');
  if (l[l.length - 1] === '') l.pop();
  return l;
}

function readText(file: string): string | null {
  try {
    return lf(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

/**
 * the frontmatter range of sed, the first `KEY:` line, whitespace dropped (bash: sed | sed | head -1 | tr -d)
 * (fm() and the UAT loop). '' for a missing file or key.
 */
function frontmatterValue(file: string, key: string): string {
  const text = readText(file);
  if (text === null) return '';
  const re = new RegExp(`^${key}:[ \\t\\n\\v\\f\\r]*`);
  let inRange = false;
  for (const line of fileLines(text)) {
    let print = false;
    if (!inRange) {
      if (line === '---') {
        inRange = true;
        print = true;
      }
    } else {
      print = true;
      if (line === '---') inRange = false;
    }
    if (!print) continue;
    const m = re.exec(line);
    if (m) return line.slice(m[0].length).replace(SPACE, '');
  }
  return '';
}

/** bash `printf %02d "$((10#$N))"` (64-bit wraparound like the shell) */
function pad2(n: string): string {
  return String(BigInt.asIntN(64, BigInt(n))).padStart(2, '0');
}

/** the sentence a step note starts with when the step names a toolkit skill split into parts
 * (gsdt-domain, gsdt-ux): print the step's part, never the whole skill */
const partLoadText = (skill: string, part: string): string => `run gsdt-rules skill ${skill} --part ${part} and follow what it prints (run it again after a compact or a /clear)`;
/** the domain skill's part for a step */
const dLoad = (part: string): string => partLoadText('gsdt-domain', part);
/** the ux skill's part for a step */
const uxLoad = (part: string): string => partLoadText('gsdt-ux', part);
/** the sentence a step note starts with when the step names a toolkit skill: load it first, whole */
const skillLoadText = (skill: string): string => `check gsdt-rules skill ${skill} --version. Reuse the whole skill only if that version is still available in your current session context. On first use, a version change, a new session or lost context, read the whole file from gsdt-rules skill ${skill} before working on this step`;
/** gsdt-flow-next's jstr: the inside of a JSON string (a note can carry a person's text, with a tab in it); trailing newlines dropped */
const jstr = (s: string): string => JSON.stringify(chomp(s)).slice(1, -1);

/** names in a directory, byte order ('' on error) */
function names(dir: string): string[] {
  try {
    return readdirSync(dir).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  } catch {
    return [];
  }
}

/** makeFolder: only the command itself makes a new phase's folder; its in-process readers (gsdt-list, --recover, gsdt-start) write nothing. */
export function flowNext(argv: string[], env: NodeJS.ProcessEnv = process.env, cwd: string = process.cwd(), makeFolder = false): Out {
  const so: string[] = [];
  const se: string[] = [];
  const big: NonNullable<Out['big']> = { repo: '', sizes: [], strays: [] };
  try {
    return { ...flowNextRun(argv, env, cwd, so, se, makeFolder, big), big };
  } catch (e) {
    if (e instanceof Stop) return { rc: e.rc, stdout: so.join(''), stderr: se.join(''), big };
    if (e instanceof GsdExit) {
      se.push(e.message);
      return { rc: e.code, stdout: so.join(''), stderr: se.join('') };
    }
    throw e;
  }
}

function flowNextRun(argv: string[], env: NodeJS.ProcessEnv, cwd: string, so: string[], se: string[], makeFolder: boolean, big: NonNullable<Out['big']>): Out {
  const fail = (rc: number, msg: string): never => {
    se.push(`${msg}\n`);
    throw new Stop(rc);
  };
  let N = '';
  let REPO = '';
  let UI = '';
  let ALL = false;
  let auto = false;
  let planResearch = false;
  let JSON_ = false;
  let checkpoint = false;
  let reviewAction: 'prepare' | 'fresh' | 'recover' | undefined;
  let reviewerCheck = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i] as string;
    switch (a) {
      case '--repo': {
        const v = argv[i + 1];
        // set -u: `$2` unbound is a fatal shell error (status 1)
        if (v === undefined) fail(1, 'gsdt-flow-next: line 82: $2: unbound variable');
        REPO = v as string;
        i++;
        break;
      }
      case '--no-ui':
        UI = 'no';
        break;
      case '--ui':
        UI = 'yes';
        break;
      case '--all':
        ALL = true;
        break;
      case '--auto':
        auto = true;
        break;
      case '--research':
        planResearch = true;
        break;
      case '--checkpoint':
        checkpoint = true;
        break;
      case '--review-run-dir':
      case '--fresh-review-run-dir':
      case '--recover-review':
        if (reviewAction) fail(64, 'choose one review action');
        reviewAction = a === '--recover-review' ? 'recover' : a === '--fresh-review-run-dir' ? 'fresh' : 'prepare';
        break;
      case '--json':
        JSON_ = true;
        break;
      case '--reviewer':
        reviewerCheck = true;
        break;
      case '-h':
      case '--help':
        so.push(HELP);
        throw new Stop(0);
      default:
        if (a.startsWith('-')) fail(64, `unknown option: ${a}`);
        N = a;
    }
  }
  if (reviewerCheck) {
    const other = [auto && '--auto', ALL && '--all', JSON_ && '--json', checkpoint && '--checkpoint', reviewAction === 'recover' && '--recover-review', reviewAction === 'prepare' && '--review-run-dir', reviewAction === 'fresh' && '--fresh-review-run-dir'].filter((x) => x !== false);
    if (other.length > 0) fail(64, `--reviewer is a diagnostic on its own: not with ${other.join(', ')}`);
  }
  const uiOverride = UI;
  if (REPO === '') {
    REPO = bashPwd(env, cwd);
    // from a subfolder of a worktree the phase folders are at the top level, not under cwd
    const top = git(REPO, ['rev-parse', '--show-toplevel']);
    const t = top.status === 0 ? chomp(top.stdout) : '';
    if (t !== '') REPO = normalizePath(t);
  }
  const main = findMain(REPO);
  const instructionProblem = legacyInstructionProblem(REPO, main);
  if (instructionProblem) fail(1, instructionProblem);
  migrateRefuse(main);
  // the reviewer: reviewerFor is the one answer (the other agent when review_provider is not set)
  const REV = reviewerFor(REPO, sessionProvider(env));
  const RP = REV.reviewer;
  if (providerGone(RP)) fail(64, `review_provider = gemini: ${GSD_GEMINI_GONE}; set review_provider to ${REVIEWER_CHOICES} in .gsd.conf (agy = Gemini models)`);
  if (RP !== '' && !reviewerKnown(RP)) fail(64, `invalid review_provider '${RP}'; use ${REVIEWER_CHOICES}`);
  if (N === '') {
    const r = git(REPO, ['rev-parse', '--abbrev-ref', 'HEAD']);
    const br = chomp(r.stdout);
    if (br.startsWith('phase-')) {
      const m = /^phase-([0-9]+(?:\.[0-9]+)?).*/.exec(br);
      N = m ? (m[1] as string) : br;
    }
    if (N === '') fail(64, `no phase number given and '${br}' is not a phase-<N>-* branch`);
  }
  // grep -qE is line-based: any line that is a number passes
  if (!N.split('\n').some((l) => /^[0-9]+(\.[0-9]+)?$/.test(l))) fail(64, `invalid phase number: ${N}`);
  // the reviewer diagnostic (docs/plan-phase-speed.md §2): who reviews and whether it is signed in
  // here, now. No step, no review prepared, nothing written.
  if (reviewerCheck) {
    const rr = reviewerReadiness(REPO, sessionProvider(env), { env, cwd });
    so.push(`reviewer=${rr.reviewer}\nstate=${rr.state}\nwhy=${rr.why}\n`);
    throw new Stop(0);
  }
  let P = N.includes('.') ? N : pad2(N);
  const g = guardArgv(['--command', 'gsdt-flow', '--phase', N, '--repo', REPO], { env, cwd, reads: true });
  so.push(g.stdout);
  se.push(g.stderr);
  if (g.rc !== 0) throw new Stop(g.rc);
  // Planning files over planning_max_kib: a warning only (stopping a phase half-way helps nobody;
  // planning_size = strict stops gsdt-start, before a new phase is claimed).
  for (const l of planningSizeNotice(planningSize(REPO))) se.push(`${l}\n`);
  let pd = '';
  // the same lookup as the guard: dirs come padded (02.1-) or not (2.1-)
  const found = phaseDir(REPO, `phase-${N}-x`);
  if (found !== null) {
    pd = found.pd;
    P = found.p;
  }
  if (pd === '') {
    // A new phase: git keeps no empty folder, so a fresh worktree has none. The ROADMAP says whether the phase exists.
    const roadmap = `${REPO}/.planning/ROADMAP.md`;
    if (!isFile(roadmap)) fail(1, `phase ${N} has no folder in .planning/phases/, and there is no ${roadmap} to look it up in`);
    const title = roadmapPhaseTitle(lf(readFileSync(roadmap, 'utf8')), N);
    if (title === null) {
      fail(1, `phase ${N} is not in ${roadmap} and has no folder in .planning/phases/ — check the number with gsdt-list; if the phase was added on another branch or machine, bring this branch up to date with the base branch first`);
    }
    if (reviewAction) fail(1, `phase ${N} has no folder yet, so no plan to review — run gsdt-flow-next ${N} for its first step`);
    // the name gsd-core gives it: the padded number and the title, at most 60 characters
    const [major, minor] = N.split('.');
    P = String(parseInt(major as string, 10)).padStart(2, '0') + (minor === undefined ? '' : `.${minor}`);
    pd = `${REPO}/.planning/phases/${P}-${titleSlug(title as string).slice(0, 60).replace(/-+$/, '') || 'phase'}`;
    if (makeFolder && !checkpoint && !ALL) {
      try {
        mkdirSync(pd, { recursive: true });
      } catch (error) {
        fail(1, `could not make ${pd}: ${(error as Error).message}`);
      }
    }
  }
  if (reviewAction) {
    try {
      const result = reviewAction === 'recover'
        ? recoverReview(REPO, pd, P, RP)
        : reviewRunDirectory(REPO, pd, P, RP, reviewAction === 'fresh');
      so.push(result + '\n');
    } catch (error) {
      fail(1, (error as Error).message);
    }
    throw new Stop(0);
  }

  // ── helpers (bash: has, fm, jstr, emit) ───────────────────────────────────
  const has = (suffix: string): boolean => isFile(`${pd}/${P}-${suffix}`);
  const fm = (suffix: string, key: string): string => frontmatterValue(`${pd}/${P}-${suffix}`, key);
  /** ${pd#"$REPO"/} */
  const relPd = relUnder(REPO, pd);
  const phasePlanPattern = new RegExp(`^${P.replace(/\./g, '\\.')}-[0-9].*-PLAN\\.md$`);
  const artifacts = names(pd).filter(name => (phasePlanPattern.test(name) || /-SUMMARY\.md$/i.test(name)) && isFile(`${pd}/${name}`));
  const plans = artifacts.filter(name => phasePlanPattern.test(name));
  const summaries = matchingSummaries(plans, artifacts).map(name => `${pd}/${name}`);
  let emitted = 0;
  if (!reviewAction) Object.assign(big, { repo: REPO, sizes: phaseSizes(REPO, pd), strays: phaseStrays(REPO, pd) });
  const emit = (step: string, run: string, then: string, stop: string, note0: string): void => {
    // the steps a reviewer does: a reviewer that is the builder's own AI is said first (words, never a gate)
    const needsReviewer = run !== '' && RP === '' && (step === 'gap-review' || step === 'review');
    if (needsReviewer) {
      run = '';
      then = '';
      stop = REVIEW_PROVIDER_AMBIGUOUS;
      if (step === 'gap-review') note0 = '';
    }
    const note = REV.warning !== '' && (step === 'gap-review' || step === 'review' || step === 'acceptance') ? `${REV.warning} (review_provider = ${RP}, and ${RP} runs this session): name another reviewer in .gsd.conf, or remove the key.${note0 !== '' ? ` ${note0}` : ''}` : note0;
    // --all is a preview, not authorization to execute future steps. Location
    // was checked above; the current executable step is checked on normal calls.
    // gsdt-plan is held to what /gsd-plan-phase is held to.
    const held = run.startsWith('gsdt-plan ') ? `/gsd-plan-phase ${N}${run.includes(' --replan') ? ' --reviews' : ''}` : run;
    if (!ALL && held.split('\n').some((l) => l.startsWith('/gsd-'))) {
      const sp = held.indexOf(' ');
      const gcmd = (sp >= 0 ? held.slice(0, sp) : held).replace(/^\//, '');
      const gargs = sp >= 0 ? held.slice(sp + 1) : held;
      const r = guardArgv(['--command', gcmd, '--args', gargs, '--repo', REPO], { env, cwd, reads: true });
      so.push(r.stdout);
      se.push(r.stderr);
      if (r.rc !== 0) throw new Stop(r.rc);
    }
    emitted++;
    // a Codex session that gsdt-start watches: a new step in a big context (or `execute` on
    // another model) starts in a fresh session (src/flow-fresh.ts freshNeed, the one answer).
    // No launch record, not Codex, or any read failing: null, and the output is as it always was.
    // An explicit plan research request belongs to this session. A relaunch would lose the flag.
    const fr = auto && !ALL && !checkpoint && !reviewAction && !needsReviewer && !(step === 'plan' && planResearch) ? freshFor(REPO, step, env) : null;
    const fresh = fr !== null && fr.fresh ? fr : null;
    const stopOut = fresh !== null ? freshStop(step) : stop;
    let progress: { plans: number; summaries: number; lastPhaseCommit: string | null } | undefined;
    if (checkpoint && emitted === 1) {
      const last = git(REPO, ['log', '-1', '--format=%h %s', '--', relPd], { env });
      progress = { plans: plans.length, summaries: summaries.length, lastPhaseCommit: last.status === 0 ? chomp(last.stdout) || null : null };
    }
    if (JSON_) {
      const ui = uiOverride !== '' ? `,"fresh_ui":"${uiOverride}"` : '';
      const fj = fresh !== null ? `,"fresh":"${step}","fresh_model":"${jstr(fresh.model)}"${ui}` : '';
      const details = progress ? `,"checkpoint":${JSON.stringify(progress)}` : '';
      const sizesJson = big.sizes.length > 0 && emitted === 1 ? `,"sizes":${JSON.stringify(big.sizes.map(({ rel, size, limit, unit }) => ({ file: rel, size, limit, unit })))}` : '';
      const extraJson = big.strays.length > 0 && emitted === 1 ? `,"extra":${JSON.stringify(big.strays.map(({ rel, home }) => ({ file: rel, home })))}` : '';
      so.push(`{"phase":"${N}","step":"${step}","run":"${jstr(run)}","then":"${jstr(then)}","stop":"${jstr(stopOut)}","note":"${jstr(note)}"${fj}${details}${sizesJson}${extraJson}}\n`);
    } else {
      if (progress) {
        so.push(`checkpoint=phase ${N}, ${progress.summaries}/${progress.plans} plans have summaries; next: ${step}\n`);
        if (progress.lastPhaseCommit) so.push(`last_phase_commit=${progress.lastPhaseCommit}\n`);
      }
      if (emitted > 1) so.push('--\n');
      so.push(`step=${step}\n`);
      if (fresh !== null) so.push(`fresh=${step}${fresh.model !== '' ? ` model=${fresh.model}` : ''}${uiOverride !== '' ? ` ui=${uiOverride}` : ''}\n`);
      if (run !== '') so.push(`run=${run}\n`);
      if (then !== '') so.push(`then=${then}\n`);
      if (stopOut !== '') so.push(`stop=${stopOut}\n`);
      if (note !== '') so.push(`note=${note}\n`);
    }
    if (!ALL) throw new Stop(0);
  };

  // screens? A UI-SPEC or LAYOUT on disk settles it; otherwise --ui/--no-ui, then the answer
  // recorded in <P>-SCREENS.md (gsdt-ui screens).
  if (has('UI-SPEC.md') || has('LAYOUT.md') || has('UI-AGREED.md')) UI = 'yes';
  else if (UI === '') UI = uiScreensAnswer(pd, P);
  const GATES = uiGates(REPO);

  // 1 the business-analyst steps (study → draft → gap-review → approve), then
  // discuss, then keep. domainGate (src/domain.ts) is the one answer; --all
  // lists every domain step still to come by the same table.
  const DG = domainGate(REPO, pd, P, env);
  const domainEmit = (s: DomainStep, open: boolean): void => {
    const why = open ? `${DG.why}. ` : '';
    const rel = (suffix: string): string => `${relPd}/${P}-${suffix}`;
    switch (s) {
      case 'study':
        emit('study', '', `commit ${rel('BRIEFING.md')}`, '', `${why}${dLoad('study')}. It writes ${rel('BRIEFING.md')} (level: light, targeted or full is your pick, on its first lines; skip only on the user's word, with a reason: line that says who said it; the ask under ## The ask). It runs alone; then a five-line "what I learned"`);
        break;
      case 'draft':
        emit('draft', '', `commit ${rel('REQS-DRAFT.md')}`, '', `${why}${dLoad('draft')}. It writes ${rel('REQS-DRAFT.md')} (never named ${P}-SPEC.md)`);
        break;
      case 'gap-review': {
        let note = `Exit 3 = the reviewer could not run: a fresh helper reviews at once (how to start one: gsdt-rules helper): gsdt-reqs review ${N} --print-brief, then --from <file> --reviewer "<agent> (fallback: <why>)". The writer never reviews its own draft: if no helper can run, tell the user and stop.`;
        if (open && DG.needSecond) note = `Then a second review by a fresh helper (how to start one: gsdt-rules helper) that has not seen the draft being made, on the strong model, with the brief of gsdt-reqs review ${N} --print-brief, handed in with gsdt-reqs review ${N} --from <file> --second --reviewer "<who>" (or, only on the user's word, --no-second "<who said it: their words>"). Do not touch the draft until both are in.`;
        if (!open && DG.level === 'full') note += ' A full phase gets two reviewers (the gsdt-domain skill says how).';
        emit('gap-review', open && DG.reviewCounts ? '' : `gsdt-reqs review ${N}`, `check each finding against its source, fix ${rel('REQS-DRAFT.md')}, write one line per finding under ## Answers in ${rel('GAP-REVIEW.md')}, commit`, '', `${why}${dLoad('review')}. ${note}`);
        break;
      }
      case 'approve': {
        // the sheet is written (and committed) before it is shown; the answers reach the draft before the approval
        const show = has('REQS-SHEET.md') ? `show ${rel('REQS-SHEET.md')} to the user` : `write ${rel('REQS-SHEET.md')} first (the gsdt-domain skill, "The sheet and the yes") and commit it; then show it to the user`;
        const toDraft = has('REQS-DRAFT.md') ? `; then update ${rel('REQS-DRAFT.md')} with what the answers change, and commit both before gsdt-reqs approve (answers that change nothing, e.g. every answer the recommended one: gsdt-reqs approve ${N} --as-written "<why>")` : ', and commit before gsdt-reqs approve';
        emit('approve', '', `gsdt-reqs approve ${N}, then commit`, `${show} and wait for the yes; write the answers under ## Your answers in the sheet, in their words with the date${toDraft}. Never take a yes from memory`, `${why}${dLoad('sheet')}: the one page with one answer line is the exception to one question at a time`);
        break;
      }
      case 'keep':
        emit('keep', '', `commit ${rel('DOMAIN.md')}`, '', `${why}${dLoad('keep')}. It writes ${rel('DOMAIN.md')}: the lasting facts (read gsdt-domain facts --base first and reuse its keys), or nothing: <why>. Never write .planning/domain/ from a phase`);
        break;
    }
  };
  if (ALL) {
    for (const s of DG.rest) if (domainBeforeDiscuss(s)) domainEmit(s, s === DG.step);
  } else if (domainBeforeDiscuss(DG.step)) domainEmit(DG.step as DomainStep, true);
  // 1c stack — the Foundation phase of a repo with no code starts with the owner's choice of the
  // tech stack (.planning/STACK-CHOICE.md, src/stack.ts stackStep), before discuss; with a
  // CONTEXT.md already there it is still open, before the plan.
  const SS = stackStep(REPO, pd, N);
  if (SS.open) {
    const sf = STACK_FILE;
    const sload = skillLoadText('gsdt-stack');
    const snote = `${sload}. Then: the Foundation phase builds the stack; the owner chooses it, part by part, before discuss and the plan. .planning/research/STACK.md is a proposal, never the decision; where they differ, ${sf} wins`;
    const givens = `first ask the owner for their givens in one question (accounts and clouds they already pay for, what they or their team can maintain, budget per month, deadline, where the data must live); then for each part 2–3 options in plain words with your pick first, the hard-to-change parts one question at a time; write one line per part in ${sf}`;
    switch (SS.state) {
      case 'missing':
        emit('stack', 'gsdt-stack init', `commit ${sf}`, `the owner chooses the stack — ${givens}, then delete its stub line`, snote);
        break;
      case 'stub':
        emit('stack', '', `commit ${sf}`, `${sf} is ${stackWhat(SS.state)}; the owner chooses the stack — ${givens}, then delete its stub line`, snote);
        break;
      case 'unapproved':
        emit('stack', '', `gsdt-stack approve --by "<who / the owner's words>", then commit ${sf}`, `show the owner the filled choices in ${sf} (each part, the pick, why, what is still open) and wait for the yes; never take a yes from memory, never approve for the owner`, `${snote}. After the yes, record the choice in this phase's CONTEXT.md (discuss): the line "Stack: ${sf} @ <the first 12 characters of hash:>", then each part as a locked decision`);
        break;
      case 'changed':
        emit('stack', '', `gsdt-stack approve, then commit ${sf}`, `${sf} changed after the owner approved it: show the owner what changed (git diff -- ${sf}: old → new, and what switching costs) and wait for the yes`, snote);
        break;
    }
  }
  // 2 discuss
  // a phase that studied: discuss starts from the briefing and the approved SPEC
  const reads = DG.level === '' ? [] : [`${relPd}/${P}-BRIEFING.md`, ...(has('SPEC.md') || DG.rest.includes('approve') ? [`${relPd}/${P}-SPEC.md (gsd-core takes it as the locked requirements and asks only what is left)`] : [])];
  // the Foundation phase builds the owner's approved stack: it reaches CONTEXT.md (the planner never reads the choice file)
  const SC = stackCarry(REPO, pd, N, P);
  const research = '.planning/research/STACK.md';
  const stackLocked = `the line "${SC.line}" (the file and its approved hash:), then each of its parts as a locked decision; where ${research} differs, the choice file wins`;
  const stackRead = SC.applies ? `. ${STACK_FILE} is the owner's approved stack: write into ${P}-CONTEXT.md ${stackLocked}` : '';
  // the agreed brief of the work (gsdt-start --brief) is the scope: read first
  if (has('BRIEF.md')) reads.unshift(`${relPd}/${P}-BRIEF.md (the agreed brief: the scope; do not ask again what it answers)`);
  const discussNote = `run it live — never auto-answer owner decisions. Resolve routine engineering and UX choices without asking${reads.length > 0 ? `. First read ${reads.join(' and ')}` : ''}${stackRead}`;
  if (!has('CONTEXT.md')) emit('discuss', `/gsd-discuss-phase ${N}`, '', 'ask only for unresolved business or domain decisions and facts only the owner knows', discussNote);
  // 2b keep — right after discuss, its own checked step (a then= line would disappear with CONTEXT.md)
  if (DG.rest.includes('keep')) domainEmit('keep', DG.step === 'keep');
  // 2c stack-context — a CONTEXT.md written without the approved stack (src/stack.ts stackCarry): before the plan
  if (SC.open) emit('stack-context', '', `commit ${relPd}/${P}-CONTEXT.md`, '', `${SC.why}. Write into ${relPd}/${P}-CONTEXT.md ${stackLocked}. After a new approval, replace the old stack line and parts there, never add to them`);
  // 3 screens?
  const PLANS = plans.length > 0 ? 'yes' : '';
  if (UI === '' && PLANS === '') {
    emit('ui-decision', '', `gsdt-ui screens ${N} yes|no --by "<who: their words, or where it is written>", then commit ${relPd}/${P}-SCREENS.md`, `does phase ${N} have screens? if ${P}-SPEC.md, discuss or this session already says it, use that and name where it is written; otherwise ask once. Then record it with gsdt-ui screens ${N} yes|no --by "…", commit, and run gsdt-flow-next again (no --ui or --no-ui needed then)`, 'UI is agreed BEFORE planning; plan-phase would otherwise auto-generate an un-agreed UI-SPEC');
  }
  // 3b design system + layout — decided before the UI-SPEC, so the spec (and
  // ui-review, which checks code against it) has a layout to hold the screens to.
  if (UI === 'yes' && GATES !== 'off' && !has('UI-SPEC.md')) {
    // The look is chosen by eye first (three built style options, one winner), then written down.
    const dnote = `${uxLoad('style')}: one design system for every phase with screens; it is filled once, usually by the first such phase. ui_gates = off in .gsd.conf turns the UI gates off`;
    const dfile = '.planning/design/DESIGN.md';
    const styleRun = '/gsd-sketch <one sample screen of this product, in three clearly different styles>';
    const styleStop = `the user picks the look by eye before anything is written down: build the product's main screen, with real words, three times in three clearly different styles (each its own colors, type, spacing, shape and feel — not three shades of one; start each from a real system on styles.refero.design, with chosen fonts, not the default); the user opens them and picks one, or names the parts to mix (build the mix as a new option and show it again); then write the sketch folder in style: of ${dfile}. A look the project already has (a brand book, a UI kit, screens in the code): style: existing <where it is>, only on the user's word, and the reason says who said it`;
    switch (uiDesignState(REPO)) {
      case 'missing':
        emit('design-system', 'gsdt-ui design', '', `it makes ${dfile}; then ${styleStop}`, dnote);
        break;
      case 'nostyle':
        emit('design-system', styleRun, '', styleStop, dnote);
        break;
      case 'badstyle':
        emit('design-system', '', '', `style: in ${dfile} does not name a sketch folder — fix it (e.g. .planning/sketches/001-style), or style: existing <where it is> for a look the project already has (only on the user's word; the reason says who said it)`, dnote);
        break;
      case 'fewstyles':
        emit('design-system', '', '', `the style sketch named in ${dfile} shows fewer than three options (its README lists them under ## Variants): add clearly different ones until the user has three to choose from`, dnote);
        break;
      case 'nowinner':
        emit('design-system', '', '', `the style sketch named in ${dfile} has no winner yet — ask the user to open the three options and pick one (or name the parts to mix), and mark winner: in its README.md`, dnote);
        break;
      case 'stub':
        emit('design-system', 'gsdt-ui design', '', `fill ${dfile} with the user from the chosen style (references, tokens, components, page templates), name the page that will show it all in style_page: (this phase, or the first one with screens, builds that page), then delete its stub line`, dnote);
        break;
    }
    const lrel = `${relPd}/${P}-LAYOUT.md`;
    // The job comes before the screen (docs/plan-ux.md): who the user is and what
    // they come to do, then a sketch of that job, then the pages.
    const sketchRun = '/gsd-sketch <the main job of this phase, as a click-through>';
    const sketchStop = `first choose the pattern for each part of the job (a popup or its own page, a dropdown or a search, undo or a confirm: the gsdt-ux skill, "Pick the pattern") and sketch only what that leaves open; each sketch variant is the whole job from its start to done, and the variants differ in the steps, not only in looks; before the user is asked, a fresh helper tries the hardest job on the two best ones (the skill, "Try the hardest job first"; how to start one: gsdt-rules helper); then the user tries each one and picks the winner; then write its folder in sketch: of ${lrel}`;
    switch (uiLayoutState(REPO, pd, P)) {
      case 'missing':
        emit('layout', `gsdt-ui layout ${N}`, '', `take who uses these screens from ${PERSONAS_FILE} (gsdt-personas show) and agree with the user the 1–3 jobs they come to do, one of them the way the main job most often goes wrong; write them in user: and under ## Tasks of ${lrel} (the gsdt-ux skill says how). Start from what ${P}-SPEC.md and ${P}-BRIEFING.md (when they are there) already say about who does what, and name the file; never ask the user to confirm a guess`, `the job is designed before the screen. ${uxLoad('design')}: the sketch comes next. sketch: skip <reason> only when the user agrees (e.g. a small change on an existing page), and the reason says who said it`);
        break;
      case 'nouser':
        emit('layout', '', '', `${lrel} does not say who uses these screens: take that person from ${PERSONAS_FILE} (gsdt-personas show; do not ask the user) and write one line in user: (who, how often, on what, what they already know) — the gsdt-ux skill says how`, `the job is designed before the screen. ${uxLoad('design')}. sketch: skip <reason> only when the user agrees, and the reason says who said it`);
        break;
      case 'notasks':
        emit('layout', '', '', `${lrel} names no job: agree with the user the 1–3 jobs people come to these screens to do, one of them the way the main job most often goes wrong, and write each under ## Tasks (### T1: <the job>, then its steps) — the gsdt-ux skill says how`, `${uxLoad('design')}: tasks: none <reason> only when these screens have no job and the user agrees, and the reason says who said it`);
        break;
      case 'nosketch':
        emit('layout', sketchRun, '', sketchStop, `${uxLoad('design')}: sketch: skip <reason> only when the user agrees, and the reason says who said it`);
        break;
      case 'badsketch':
        emit('layout', '', '', `sketch: in ${lrel} does not name a sketch folder — fix it (e.g. .planning/sketches/003-catalog)`, uxLoad('design'));
        break;
      case 'nowinner':
        emit('layout', '', '', `the sketch in ${lrel} has no winner yet — first a fresh helper tries the hardest job, with one mistake to recover from, on the two best variants, and the user sees what happened next to the options (the gsdt-ux skill, "Try the hardest job first"; how to start one: gsdt-rules helper); then ask the user to try each variant and pick one, and mark winner: in its README.md`, uxLoad('design'));
        break;
      case 'nopages':
        emit('layout', '', '', `list the pages this phase builds (URL paths) in pages: of ${lrel} and each page's main button in main_button: — gsdt-ui check opens them`, uxLoad('design'));
        break;
      case 'badtasks': {
        const probs = uiTasks(`${pd}/${P}-LAYOUT.md`).problems;
        emit('layout', '', '', `make the jobs under ## Tasks of ${lrel} exact, as the winning sketch has them, so gsdt-ui check can walk them: ${probs[0] ?? ''}${probs.length > 1 ? ` (and ${probs.length - 1} more)` : ''}`, `${uxLoad('design')}. Then: budget: is the number of actions the user agreed to by picking that sketch; raising it later needs their yes`);
        break;
      }
    }
  }
  const independent = UI === 'yes' && GATES !== 'off' && reviewRequired(pd, P);
  // the words changed after the build and nothing else is open: compared and agreed once, just before the user's yes
  const agreeLate = UI === 'yes' && uiAgreeLate(REPO, pd, P);
  // DESIGN.md changed by the build waits for the same place, also while the build runs
  const reviewLate = agreeLate || (independent && designReviewLate(REPO, pd, P));
  // findings that wait for a later group: the build goes wave by wave up to it, and stops at its turn. Asked here once, also when the review itself can wait
  const { held, stopped } = independent ? inspectReview(REPO, pd, P, 'validate') : { held: null, stopped: '' };
  let sentBack = false; // the plan goes to the planner once more: --all names that too
  const designValidate = (): void => {
    if (!independent) return;
    const review = inspectReview(REPO, pd, P, 'validate');
    // the turn of a group that waits for a mend: first the planner takes the finding up, in the plans that are not built; then the review looks again
    const due = (review.finding || review.late === 'design') && plansWait(pd, P) && !review.open.some(openRow) ? review.due : [];
    if (due.length > 0) {
      const last = screensNo(pd, P).at(-1), planned = noIsAbout(last, due);
      if (planned && openNo(pd, P).length > 0) return; // the planner has it: the step gaps or replan names it
      if (!planned) return void emit('design-validate', '', `commit ${relPd}/${P}-DESIGN-REVIEW.md, then gsdt-ui agree ${N} --review-no, then commit ${relPd}`, '', `${review.stopped}. The planner takes it up in the plans that are not built yet: never mend ${P}-UI-SPEC.md first`);
      const lastTry = designNoRounds(pd, P, due) >= DESIGN_NO_LIMIT;
      return void emit('design-validate', `gsdt-screens validate ${N}`, `commit ${relPd}/${P}-DESIGN-REVIEW.md`, lastTry ? `the planner had ${due.join(', ')} ${DESIGN_NO_LIMIT} times: when the retest still finds it, show it to the user and wait. When they want it as it is, their word goes into the finding's last cell (state accepted, owner: name: reason); when they want it mended, gsdt-ui agree ${N} --no "<who: their words>" gives it to the planner again` : '',
        `${review.stopped}. The planner changed the plans for it: write into ${P}-UI-SPEC.md what they change in the screens, nothing else, and retest that. Mended: its row says fixed, with what the retest found, and the user is asked for the yes to the changed screens. ${lastTry ? '' : `Not mended: gsdt-ui agree ${N} --review-no sends it back once more. `}${partLoadText('gsdt-design', 'validate')}`);
    }
    // what a plan changes in the agreed screens stands in the UI-SPEC and waits for the yes: a finding about it is the planner's, else the plan builds something else than the UI-SPEC says
    const ofPlan = plansWait(pd, P) && uiAgreeState(REPO, pd, P) === 'changed' && uiAgree(REPO, pd, P).state === 'deviation';
    const first = stopped === '' || review.problem.startsWith(stopped) ? '' : `${stopped}. `; // no other problem of the review hides it
    if (ofPlan && review.finding) {
      sentBack = true;
      const again = designNoRounds(pd, P) < DESIGN_NO_LIMIT || designNoHalf(pd, P);
      emit('design-validate', '', again ? `commit ${relPd}/${P}-DESIGN-REVIEW.md, then gsdt-ui agree ${N} --review-no, then commit ${relPd}` : `gsdt-ui agree ${N} --no "<who: their words>", then commit ${relPd}`,
        again ? '' : `the design review sent this plan back ${DESIGN_NO_LIMIT} times and still finds something: show the user the open findings of ${P}-DESIGN-REVIEW.md and wait. Their no goes to the planner; when they want it as it is, their word goes into the finding's last cell (owner: name: reason)`,
        `${review.problem}. It is about what the plan changes in the agreed screens: do not mend ${P}-UI-SPEC.md for it, ${again ? 'the planner takes it up' : 'the user decides'}`);
    } else if (review.problem) emit('design-validate', `gsdt-screens validate ${N}`, `commit ${relPd}/${P}-DESIGN-REVIEW.md`, '',
      review.late === 'design' || review.late === 'both' ? `${first}${review.problem}. Read what changed since the review, not committed lines too: git diff "$(git log -1 -G'^inputs:' --format=%h -- ${relPd}/${P}-DESIGN-REVIEW.md)" -- .planning/design/DESIGN.md. Write the result under comparison: in ${P}-DESIGN-REVIEW.md and a finding for a line that breaks a reviewed choice, then copy the lines gsdt-screens validate ${N} prints` :
      `${first}${review.problem}. ${partLoadText('gsdt-design', 'validate')}. ${ofPlan ? `The plan changes these screens: leave a finding of medium or worse about that open, never mend ${P}-UI-SPEC.md for it; the next step sends it to the planner. ` : review.roundsUsed ? '' : 'Fix and retest medium or worse, then rerun validation. '}When only low or suggestion findings are open, stop changing the sketch: they stay on the review's list, not in the UI spec; go on.`);
  };
  if (!reviewLate || stopped !== '') designValidate();
  // 4 ui-phase
  if (UI === 'yes' && !has('UI-SPEC.md')) {
    const uiNote = GATES === 'off' ? '' : `follow .planning/design/DESIGN.md and ${relPd}/${P}-LAYOUT.md (the user, the jobs under ## Tasks, the chosen sketch); add the layout: sections top to bottom, the one main focus, the main button; the words on the screens are the user's own words for the job`;
    const afterSpec = independent
      ? `run it now, then run gsdt-screens validate ${N} and compare the spec with the reviewed design before ui-agree`
      : 'run it now, without asking first; the next step (ui-agree) asks the user to agree the screens';
    emit('ui-phase', `/gsd-ui-phase ${N}`, '', afterSpec, uiNote);
  }
  // 4b ui-agree — the agreed screen spec stays current through planning and execution.
  const agreeScreens = (): void => {
    if (UI !== 'yes') return;
    const UA = uiAgree(REPO, pd, P);
    if (UA.state === 'deviation') {
      const said = uiSaidNo(pd, P), words = `${uiPlanChangeWords(pd, P)}${leftWords(pd, P, N)}${said === '' ? '' : `The user said no to this very change before: ${said}. `}`;
      // the UI-SPEC says it already: only the answer is open
      if (uiPlanDeviationProblem(pd, P, true) === '' && plansWait(pd, P)) {
        emit('ui-agree', '', `gsdt-ui agree ${N} --by "<who: their words>" for a yes to all of it, else gsdt-ui agree ${N} --no "<who: their words>"; then commit ${relPd}`, 'show the user each change and wait: a yes is never taken from memory',
          `${P}-UI-SPEC.md says what the plan changes in the agreed screens, and nobody agreed to it yet. ${words}A no goes to the planner in the user's words, and ${P}-UI-SPEC.md says again what was agreed; what the plan still changes after that is asked once more`);
      // the design review has to look at the new words before the user does: one step for both, or ui-agree writes them and only sends the work back
      } else if (independent && !reviewLate && plansWait(pd, P)) {
        emit('design-validate', `gsdt-screens validate ${N}`, `commit ${relPd}/${P}-UI-SPEC.md and ${relPd}/${P}-DESIGN-REVIEW.md`, '',
          `${UA.why}. ${words}First write into ${P}-UI-SPEC.md what the plan changes in the screens, nothing else; never edit a plan for this. Then a fresh helper that did not write it (gsdt-rules helper) reviews that change: give it the screens, what was agreed and what the spec says now, nothing of why. Under comparison: say what was changed, from which plan, who wrote it, and that the user has not agreed to it yet. ${partLoadText('gsdt-design', 'validate')}. Leave a finding of medium or worse about it open, never mend ${P}-UI-SPEC.md for it: the next step sends it to the planner. Ask for no yes here: that is the next step, ui-agree`);
      } else emit('ui-agree', '', '', '', `${UA.why}. ${words}Compare the prototype or research with what was approved, and change only the UI-SPEC: write into it what the plan changes. Never edit a plan for this; the yes settles the change (gsdt-ui agree keeps what the plans change). A no of the user goes to the planner: gsdt-ui agree ${N} --no "<who: their words>". Then run gsdt-flow-next again`);
    } else if (UA.open || (ALL && PLANS === '' && !has('UI-SPEC.md'))) {
      const arel = `${relPd}/${P}-UI-AGREED.md`;
      const stop = PLANS === '' ? `show the user the screens ${P}-UI-SPEC.md describes — per page: what is on it top to bottom, the main button, and what differs from the chosen sketch — and wait for the yes; never take a yes from memory` : 'show what changed and how it affects the planned acceptance checks. Cite existing owner authorization if it explicitly covers the change. Otherwise get the owner’s approval';
      const next = PLANS === '' ? 'The plan comes after the yes' : agreeLate ? `One yes for all changed words, together with the final pictures (gsdt-ui sheet ${N})` : 'Update the agreement before executing the plan';
      const found = designPutOff(pd, P).map((r) => { const c = r.split('|').map((x) => x.trim()); return `${c[0]}, ${c[1]}, ${c[2]}: ${c[5]}`; });
      const putOff = found.length === 0 ? '' : `. Not this phase's work, and left out; the owner has to see: ${found.join('; ')}`;
      emit('ui-agree', '', `gsdt-ui agree ${N} --by "<who: their words>", then commit ${arel}`, stop, UA.open && has('UI-SPEC.md') ? `${UA.why}. ${next}${putOff}` : 'after the UI-SPEC: the plan comes after the yes');
    }
  };
  // What a plan itself changes in the agreed screens is asked once: after its review and replan, right before the build (below). Until then
  // the UI-SPEC stays what the plan was made from. A UI-SPEC that somebody changed is asked about here, at once.
  const planChanges = UI === 'yes' && uiAgreeState(REPO, pd, P) === 'ok' && uiAgree(REPO, pd, P).state === 'deviation';
  if (!agreeLate && !planChanges && !sentBack) agreeScreens();
  // who plans before the build: `.gsd.conf` planner (gaps stay with gsd-core: gsdt-plan plans only before it)
  const OURS = flowPlanner(REPO, main || REPO) === 'gsdt';
  const oursRun = `gsdt-plan ${N}${uiOverride === 'yes' ? ' --ui' : uiOverride === 'no' ? ' --no-ui' : ''}`;
  const oursNote = (back: string): string => `planner = gsdt: this project plans with gsdt-plan. It takes 15 to 25 minutes: start it as a background job and wait for its end. Exit 0: go on. Exit 1 with "no plan for phase ${N}": nothing was changed; tell the user the reason in one line, then run ${back} for this step. Any other refusal, or exit 3 (the plans are written, the step is still open): stop and tell the user; never commit or undo a plan to get past it.`;
  // 5 plan — pass an explicit flag when phase research is missing so plan-phase
  // does not pause to ask. Upstream seeds workflow.research=true, so a true
  // value alone does not imply this phase needs a separate research pass.
  // Never forward --auto to plan-phase: it also chains into execution.
  // the worked examples of the SPEC (EX-<n>): exampleCoverage (src/domain.ts) is the one answer.
  // Words only here (the guard holds execute under flow = strict); a SPEC with no id says nothing.
  let exCov: ExampleCoverage | null = null;
  const EXC = (): ExampleCoverage => (exCov ??= exampleCoverage(REPO, pd, P));
  const exNoPlan = (): string => (EXC().noPlan.length > 0 ? `no plan names ${EXC().noPlan.join(', ')} of ${P}-SPEC.md: name each in the plan that builds it, with the outcome it expects (gsdt-reqs examples ${N}). ` : '');
  const exNoTest = (): string => (EXC().noTest.length > 0 ? `no test reference or manual result for ${EXC().noTest.join(', ')} of ${P}-SPEC.md: write a test that names the id it proves, or record "- EX-<n>: checked by hand by <name>" in ${P}-VALIDATION.md (gsdt-reqs examples ${N}). ` : '');
  const exMismatches = (): string => (EXC().mismatches.length > 0 ? `Worked example outcome mismatches in ${P}-SPEC.md coverage: ${EXC().mismatches.join(' | ')}. Run gsdt-reqs examples ${N} and align the outcomes with the SPEC. ` : '');
  if (PLANS === '') {
    const phaseResearch = readText(`${pd}/${P}-RESEARCH.md`)?.trim();
    const reuseResearch = !!phaseResearch && !phaseResearch.includes('<!-- gsd:write-continue -->');
    const researchOff = workflowFlag(REPO, 'research') === 'false';
    const researchFlag = planResearch && !researchOff ? ' --research' : reuseResearch ? '' : ' --skip-research';
    const corePlan = `/gsd-plan-phase ${N}${researchFlag}`;
    const ours = OURS && researchFlag !== ' --research';
    const planRun = ours ? oursRun : corePlan;
    const planNotes: string[] = [];
    if (ours) planNotes.push(oursNote(corePlan));
    else if (OURS) planNotes.push('planner = gsdt, but gsdt-plan makes no research pass: gsd-core plans this phase.');
    if (planResearch && researchOff) {
      planNotes.push('This project has workflow.research set to false in .planning/config.json. Use a focused probe. A separate research pass requires workflow.research to be enabled.');
    }
    if (researchFlag === ' --skip-research') {
      planNotes.push(`Plan from the agreed scope and existing project evidence. If a technical unknown could materially change the design, implementation, or verification, name the question and run a focused probe${researchOff ? '' : ` or rerun gsdt-flow-next ${N} --research for a separate research pass`}.`);
      if (!ours && !researchOff && workflowFlag(REPO, 'nyquist_validation') !== 'false') {
        planNotes.push(`Before running plan-phase, ensure ${P}-VALIDATION.md captures the test strategy, commands, and acceptance checks from the agreed scope. Use the upstream validation template for a missing file and carry those checks into the plans.`);
      }
    } else if (researchFlag === ' --research') {
      planNotes.push('Give the researcher the specific technical question and the decision its answer will inform. Carry forward prior findings that still apply.');
    }
    const exIds = EXC().examples.map((e) => e.id);
    const exPlan = exIds.length > 0 ? `each worked example of ${P}-SPEC.md (${exIds.join(', ')}) is named in a plan, with the outcome it expects and the test that will prove it (gsdt-reqs examples ${N} shows what is missing)` : '';
    const stackPlan = SC.applies ? `the plan follows ${STACK_FILE}, the owner's approved stack (locked in ${P}-CONTEXT.md); where ${research} differs, the choice file wins` : '';
    const planConstraints = [exPlan, stackPlan].filter((x) => x !== '').join('. ');
    emit('plan', planRun, '', '', [...planNotes, planConstraints].filter((x) => x !== '').join(' '));
  }
  // 6 cross-AI review — a REVIEWS.md whose reviewer failed (e.g. hit the Codex
  // usage limit) is no review: same test as the guard (gsd_reviews_problem).
  const reviewsFile = `${pd}/${P}-REVIEWS.md`;
  // a phase planned in groups: gsdt-plan made them, and only its replan leaves the word that the plans changed for the review
  const groups = plannedGroups(has('GROUPS.md') ? readFileSync(`${pd}/${P}${GROUPS_SUFFIX}`, 'utf8') : ''), oursAgain = OURS || groups.length > 0;
  let revBad = '';
  // a phase past the review (a plan ran, or the replan happened: planReviewPast, src/common.ts) keeps
  // the old answer for a file with no reviewer section (never pulled back)
  if (has('REVIEWS.md')) revBad = chomp(reviewsProblem(reviewsFile, RP || confGet(REPO, 'review_provider'), planReviewPast(REPO, pd, P)) ?? '');
  if (!has('REVIEWS.md') || revBad !== '') {
    const flag = providerReviewFlag(RP);
    // a saved run holds one round over all plans: nothing to recover for a phase that is reviewed by group
    const saved = has('REVIEWS.md') ? 'none' : reviewRecoveryState(REPO, pd, P, RP), recovery = groups.length > 0 && saved === 'ready' ? 'none' : saved;
    // /gsd-review as it is reads all plans, and writes a new file over the rounds that are done
    let reviewRun = groups.length > 0 ? `one review round for each group (two for a big one, as note= says) and one for the seams, with the first steps of gsd-review only: the step text of review says how, note= names the rounds` : flag !== null ? `/gsd-review --phase ${N} ${flag}` : `request an independent custom-provider review of ${pd} and save verified findings to ${P}-REVIEWS.md, under a ## <Reviewer> Review heading`;
    let reviewNote = RP === '' ? '' : `independent reviewer: ${RP}; external gsd-review capability required for automatic delegation. If unavailable, hand off the plans to a separate reviewer session and record ${P}-REVIEWS.md; never skip the gate.`;
    // A rerun costs a full review, and a large file may be a real one this check
    // misread: have it looked at first.
    if (recovery === 'signed-out' || revBad.endsWith(REVIEW_SIGNED_OUT)) {
      reviewNote = (revBad || 'Claude returned a login prompt') + '. ' + REVIEW_LOGIN_HELP;
    } else if (revBad !== '' && groups.length > 0) {
      reviewNote = `${P}-REVIEWS.md is not complete (${revBad}): keep the good parts in it, run only the rounds that are missing, failed or older than their plans, and add them. ${reviewNote}`;
    } else if (revBad !== '') {
      const revLines = (readFileSync(reviewsFile, 'latin1').match(/\n/g) ?? []).length; // wc -l
      if (revLines > 40) {
        reviewNote = `${P}-REVIEWS.md is not a usable review (${revBad}), but it has ${revLines} lines: open it and check before you delete it, because a rerun costs a full review. If it holds a real review, show the user and do not rerun. If the reviewer really failed, delete it and run again. ${reviewNote}`;
      } else {
        reviewNote = `${P}-REVIEWS.md is not a usable review (${revBad}): delete it and run the review again. ${reviewNote}`;
      }
      // a hand-written file: say what a review looks like (gsd-core writes one section per reviewer)
      if (revBad === REVIEWS_NO_SECTION) reviewNote = `${reviewNote} A review made by hand puts its findings under a ## <Reviewer> Review heading (e.g. ## Claude Review), as gsd-core writes one per reviewer.`;
    }
    if (RP === 'codex') reviewNote = `${reviewNote} On a Codex usage limit: run gsdt-codex-wait --wait-only as a background job (it waits for the reset Codex gave, without calling Codex), ${groups.length > 0 ? 'take out only the failed part' : `delete ${P}-REVIEWS.md if one was written`}, then run this step again.`;
    if (groups.length > 0) {
      const head = (part: string): string => `"## ${headings.get(RP) ?? '<Reviewer>'} Review (${part})"`;
      // only what is still to be made: a round that is good is never paid again
      const rounds = groupReview(pd, P)?.rounds ?? [], todo = rounds.filter((r) => r.asks.length > 0).map((r) => {
        const g = groups.find((x) => r.part === `group ${x.nr}`), two = r.asks.length > 1;
        const who = two ? ', read twice at the same time, each time by a fresh reviewer that does not see the other round,' : / of 2$/.test(r.asks[0] as string) ? ', by a fresh reviewer that does not see the other round (that one stands in the file: take it out before and put it back after, as the step text of review says),' : '';
        return `${r.part} (${g === undefined ? 'where the groups meet' : g.plans.join(', ')})${who} under ${r.asks.map(head).join(' and ')}, first line ${two ? 'of both ' : ''}"${roundMark(pd, P, r.part)}"`;
      });
      reviewNote = `${reviewNote} The phase is planned in groups (${relPd}/${P}${GROUPS_SUFFIX}).${todo.length === 0 ? (rounds.some((r) => r.state !== 'good') ? ' No round has to be made: take the named part out.' : '') : ` The rounds to make now, each saved in ${P}-REVIEWS.md under its own heading: ${todo.join('; ')}. The first line says which plans the round read: copy it as it stands here, from the run of this command before the round.`}`;
    }
    // gsd-core gives the reviewer the plan files only, and the answers no longer stand in them
    if (has('PLAN-LEDGER.md')) reviewNote = `${reviewNote} Give the reviewer ${relPd}/${P}-PLAN-LEDGER.md too: it says how the findings of earlier reviews were answered, so that one that was turned down does not come back as new.`;
    if (recovery === 'ready') {
      reviewRun = `gsdt-flow-next ${N} --recover-review`;
      reviewNote = `A completed ${RP} review matches the current phase inputs. Recover it locally, read and verify the findings, and commit ${P}-REVIEWS.md before presenting the findings to the user.`;
    }
    emit('review', reviewRun, oursAgain ? `${oursRun} --replan` : `/gsd-plan-phase ${N} --reviews`, 'show the user the independent findings before the replan; verify each against the plans, never accept on trust', `${exMismatches()}${RP === '' ? '' : reviewNote}`.trim());
  }
  // the replan is over once a plan is built: then the job that plans the gaps takes a no up, also when the review is newer than the plans
  const no = builtPlans(pd, P).done > 0 && plansWait(pd, P) ? openNo(pd, P) : [];
  if (no.length > 0) {
    const open = plans.filter((x) => matchingSummaries([x], names(pd)).length === 0);
    emit('gaps', `/gsd-plan-phase ${N} --gaps`, '', '', `what a plan changes in the agreed screens was refused (${P}-${SCREENS_NO}): ${no.map((x) => `${x.id}: ${x.text}`).join(' | ')}. Give the planner these words. It changes only what is not built yet: ${open.join(', ')}. What that still changes in the screens is asked once more. When no plan changed: stop and tell the user, never run it again`);
  }
  // 6b replan — the --reviews replan leaves no artifact of its own, so use git:
  // a plan committed after REVIEWS.md means it happened (commit_docs is on in a
  // GSD repo). Same commit counts as done; REVIEWS.md uncommitted = not yet.
  // reviewReplanned (src/common.ts) is the one definition.
  if (has('REVIEWS.md') && revBad === '' && PLANS !== '') {
    // the last look of gsdt-plan left a serious fault open (planOpen): written, but not ready to build
    const left = planOpen(pd, P);
    if (left.length > 0 && left.every((x) => x.file === `${P}-${SCREENS_NO}`) && reviewReplanned(REPO, pd, P)) {
      emit('replan', oursAgain ? `${oursRun} --replan` : `/gsd-plan-phase ${N} --reviews`, '', '', `what the plan changes in the agreed screens was refused (${P}-${SCREENS_NO}): ${left.map((x) => `${x.id}: ${x.text}`).join(' | ')}. The planner takes it up${oursAgain ? '' : ': give it these words, they are not in the review'}; what the plan still changes after that is asked once more. A replan that leaves every plan as it was: stop and tell the user, never run it again`);
    } else if (reviewReplanned(REPO, pd, P) && left.length > 0) {
      emit('replan', oursAgain ? `${oursRun} --replan` : `/gsd-plan-phase ${N} --reviews`, '', 'before this replan the user sees what is still open in the plan: if this session has not shown it, show it now and wait', `the plan is written but NOT ready to build; its part "${PLAN_OPEN.slice(3)}" says: ${left.map((x) => x.text).join(' | ')}. ${oursAgain ? `gsdt-plan ${N} --findings lists these with their ids; --decline "${left[0]?.id}: <the user's words>" only when the user says one may stay. ${oursNote(`/gsd-plan-phase ${N} --reviews`)} ` : ''}A plan that is changed by hand or by gsd-core loses that part only when each line of it is closed. ${leftWords(pd, P, N)}`.trim());
    }
    if (sentBack && left.length === 0 && reviewReplanned(REPO, pd, P)) emit('replan', oursAgain ? `${oursRun} --replan` : `/gsd-plan-phase ${N} --reviews`, '', '', 'the finding of the design review is the planner\'s');
    if (!reviewReplanned(REPO, pd, P)) {
      emit('replan', oursAgain ? `${oursRun} --replan` : `/gsd-plan-phase ${N} --reviews`, '', `before the replan the user sees the findings of ${P}-REVIEWS.md, each checked against the plans (real, partly real, wrong): if this session has not shown them, show them now and wait; never fold a finding in on trust`, `${exNoPlan()}${exMismatches()}REVIEWS.md exists but no plan was committed after it — the review was not folded into the plans${oursAgain ? `. gsdt-plan does not see this chat: gsdt-plan ${N} --findings lists the findings with their ids; add --decline "F2: <the user's words>" for each one the user said no to, and --owner "F3: <the user's words>" where they said how, or said yes to one that changes an agreed screen. Only what the user really said. ${oursNote(`/gsd-plan-phase ${N} --reviews`)}` : ''}${leftWords(pd, P, N) === '' ? '' : ` ${leftWords(pd, P, N).trim()}`}`);
    }
  }
  if ((planChanges || sentBack) && (no.length === 0 || ALL)) agreeScreens();
  if (PLANS !== '' && !names(pd).some((name) => name.startsWith(P + '-') && name.endsWith('UAT.md'))) {
    const problems = summaryCoverageProblems(REPO, summaries);
    if (problems.length > 0) {
      emit('summary-coverage', '', '', '', `repair coverage in ${problems.join(', ')}. Check each corrected summary with gsd_run query uat.classify-coverage --summary <file> before UAT`);
    }
  }
  // 6d the last look at all plans of a phase in groups, once: after the review, the screens and every yes, before anything is built
  const lastLooked = lastLook(pd, P);
  if (lastLooked.state === 'ask') {
    const open = toAsk(lastLeft(pd, P).left), id = open[0]?.id ?? 'L1';
    emit('last-look', '', `gsdt-plan ${N} --last-look, with --add "${id}: <their words>" or --as-is "${id}: <their words>" for each`, 'ask the user all of it in one question and wait: only they change an agreed screen',
      `the last look found what only a change of an agreed screen mends: ${open.map((x) => `${x.id} (plan ${x.plan}) ${x.what}. A person loses: ${x.screen?.lost}. The smallest change that mends it: ${x.screen?.change}`).join(' | ')}. For each: add it (recommended: one small replan for it alone, and no new look), or build it as it is (then it stays open in the proof and is checked by hand)`);
  }
  if (lastLooked.state === 'missing' || lastLooked.state === 'part') emit('last-look', `gsdt-plan ${N} --last-look`, '', '', `${lastLooked.state === 'part' ? 'the last look was cut off: it goes on where it was, and a reader that is done is not paid again. ' : ''}two fresh readers hold all plans of the groups beside each other, once before the build, and what they find is mended on the spot: about 20 to 40 minutes. It never leads back to the review or to a replan`);
  // 7 execute
  const missing = plans.length - summaries.length;
  const top0 = (f: string): string => /^---\n([\s\S]*?)\n---/.exec(lf(readText(`${pd}/${f}`) ?? ''))?.[1] ?? '';
  const ours = plans.filter((f) => !summaries.includes(`${pd}/${f.replace(/PLAN\.md$/, 'SUMMARY.md')}`) && /^agent_hint:[ \t]*["']?gsdt-builder["']?[ \t]*$/m.test(top0(f))).map((f) => f.replace(/-PLAN\.md$/, ''));
  const ownBuilder = ours.length === 0 ? '' : `. Plan ${ours.join(', ')} names our own builder: when gsd-core's routing says EXECUTOR_TYPE=gsdt-builder for it, read and paste none of the files that execute-phase.md lists under <execution_context>; that block then holds only the line "Your rules stand in your own page." All the rest of the order stays as execute-phase.md writes it. Any other EXECUTOR_TYPE: the whole order, as always`;
  if (missing !== 0) emit('execute', `/gsd-execute-phase ${N}${held === null ? '' : ` --wave ${held.wave}`}`, '', '', `${exNoPlan()}${exMismatches()}${lastLooked.byHand ? 'plans were changed by hand after the last look at all of them. ' : ''}${missing} plan(s) without a SUMMARY; ${held === null ? 'execute-phase runs code review and the verifier itself' : `group ${held.group} waits for ${held.ids.join(', ')}, so only this wave is built now; run gsdt-flow-next ${N} again after it`}${summaries.length > 0 || leftWords(pd, P, N) === '' ? '' : `. ${leftWords(pd, P, N).trim()}`}. ${NO_PASTE}${ownBuilder}`);
  // 7b verifier — all plans done but the verifier never wrote its report
  if (PLANS !== '' && missing === 0 && !has('VERIFICATION.md')) {
    emit('verifier', `/gsd-execute-phase ${N}`, '', '', `${exMismatches()}every plan has a SUMMARY but there is no VERIFICATION.md; with all plans complete, execute-phase only runs the verifier`);
  }
  // 8 gaps
  if (fm('VERIFICATION.md', 'status') === 'gaps_found') {
    const stop = gapStop(REPO, pd, P, N);
    emit('gaps', stop ? '' : `/gsd-plan-phase ${N} --gaps`, stop ? '' : `/gsd-execute-phase ${N} --gaps-only`, stop, `VERIFICATION.md reports gaps${stop ? '' : `. ${NO_PASTE}`}`);
  }
  // 8b the rendered pages, checked by the machine and looked at by the agent
  // BEFORE anyone asks the user to try them (verify-work) or to approve them.
  // gsd_ui_gate (src/ui.ts uiGate) names the first open one; the guard and
  // gsdt-finish ask it too. ui-approve, the user's yes, comes last, after validate and secure.
  let gstep = '';
  let gwhy = '';
  let gstate = '';
  let rstop = '';
  if (UI === 'yes' && GATES !== 'off' && !uiExempt(REPO, pd, P)) {
    const gate = uiGate(REPO, pd, P);
    gstep = gate.includes('|') ? gate.slice(0, gate.indexOf('|')) : gate;
    gwhy = gate.slice(gate.lastIndexOf('|') + 1);
    gstate = gate.includes('|') ? gate.slice(gate.indexOf('|') + 1) : gate;
    if (gstate.includes('|')) gstate = gstate.slice(0, gstate.indexOf('|'));
    // two repair rounds are used and something judged is open: the owner chooses (the gate itself stays open)
    if ((gstep === 'ui-look' && gstate === 'bad') || gstep === 'ux-audit') rstop = repairStop(REPO, pd, P, N);
  }
  const AS = acceptStep(REPO, pd, P, findMain(REPO, env) || REPO, env);
  const lookOpen = gstep === 'ui-check' || gstep === 'ui-look' || gstep === 'ux-audit';
  // everything was judged once and since then only code changed: the steps up to secure come first, then one round of the screens
  // for all late mends, then the yes (src/late.ts, THE answer; the guard asks it too)
  const waits = gstep === 'ui-check' && gstate === 'stale' && lateScreens(REPO, pd, P, findMain(REPO, env) || REPO, env);
  const screensRound = (): void => {
    const crel = `${relPd}/${P}-UI-CHECK.md`;
    if (gstep === 'ui-check') {
      switch (gstate) {
        case 'failed':
          emit('ui-check', `gsdt-ui check ${N}`, '', '', `${gwhy}: fix the pages, then check again. A finding the user accepts becomes a waive: line in ${P}-LAYOUT.md — never waive without asking`);
          break;
        case 'stale':
          emit('ui-check', `gsdt-ui check ${N}`, '', '', `${gwhy}; start the app in this worktree first. Pages that look the same keep their look and approval`);
          break;
        default:
          emit('ui-check', `gsdt-ui check ${N}`, '', '', `${gwhy}; start the app in this worktree first. It opens each page at 3 widths, measures it, then walks every job in ${P}-LAYOUT.md step by step, and writes ${crel} and the pictures. If the pages cannot be checked, ask the user, then: gsdt-ui check ${N} --skip "<reason>" (only on the user's word; the reason says who said it)`);
      }
    }
    if (gstep === 'ui-check' || gstep === 'ui-look') {
      let why = gstep === 'ui-look' ? gwhy : 'after the check';
      // a required live audit not yet current: collect it on the same build as the look (docs/plan-phase-speed.md §4).
      // Timing words only: uiGate still opens ux-audit after the look, and every gate keeps its order.
      // --all previews this while the check is open, so it says "after a passed check".
      const auditOpen = independent ? inspectReview(REPO, pd, P, 'audit') : null;
      const auditWords = auditOpen === null || auditOpen.problem === '' ? ''
        : isFile(auditOpen.file) ? `bring the live audit up to date on this same build (gsdt-screens audit ${N}; its part says when it must be a full one)`
        : `a fresh reviewer's full independent live audit of this same build (gsdt-screens audit ${N})`;
      // a bad look line: uiGate's words say "fix the page, then check again"; with the audit sentence the note gives
      // one order instead (here only: uiGate's answer keeps its words for the finish gate and gsdt-ui status)
      if (auditWords !== '' && gstep === 'ui-look' && gstate === 'bad') {
        why = `${P}-UI-LOOK.md has a line marked bad — record the bad lines, finish the look and the live audit on this build, then fix the page and check again`;
      }
      if (gstate === 'changes') why = `${gwhy}. For each open line: read git diff <the commit of its heading> -- <file>, and write what a user sees of it. Then a fresh helper that did not make the change holds the words against it and ends the line (how to start one: gsdt-rules helper); if no helper can run, tell the user and stop`;
      const badLine = auditWords === '' ? `A bad line means: gsdt-ui repair ${N} first (it counts the round, or says to stop), then fix the page and check again`
        : `A bad line means: record it, finish both reports, run gsdt-ui repair ${N} (it counts the round, or says to stop), then fix the page and check again. This phase also needs a live audit: after a passed check, collect this look and ${auditWords} before changing the build; for the audit, ${partLoadText('gsdt-design', 'audit')}`;
      emit('ui-look', `gsdt-ui look ${N}`, '', rstop, `${why}: ${uxLoad('review')}: open every picture in ${P}-SHOTS/ and answer each line of ${P}-UI-LOOK.md (ok / fixed / bad / n/a — what you saw), then commit it. A walked job has ease lines (E1…): judge them from its pictures in order; E1 comes from a fresh helper that saw only the user, the job and the pictures (the file says what it gets; how to start one: gsdt-rules helper), never from you: if no helper can run, tell the user and stop. ${badLine}`);
    }
  if (gstep === 'ux-audit' || (independent && (gstep === 'ui-check' || gstep === 'ui-look'))) {
    emit('ux-audit', `gsdt-screens audit ${N}`, `commit ${relPd}/${P}-UX-AUDIT.md`, rstop,
      `${gstep === 'ux-audit' ? gwhy : 'after the look'}. ${partLoadText('gsdt-design', 'audit')}. A fresh reviewer tries unscripted tasks in the running app. Before changing anything for a finding: gsdt-ui repair ${N} (it counts the round, or says to stop). Fix and retest findings before acceptance; one this phase did not cause can be later.`);
  }
  // 8c acceptance — the owner test (src/accept.ts acceptStep, THE answer): the repo's reviewer, who
  // never saw the code, tests the phase against what was agreed, on the pictures of the checked
  // pages. It opens once the look is done for the current capture; --all previews it while the
  // check or the look is open (a new check is a new capture).
  if (AS.state !== 'none' && (AS.open || lookOpen)) {
    const arel = `${relPd}/${P}-ACCEPTANCE.md`;
    const commitBoth = `commit ${arel} and ${relPd}/${P}-ACCEPTANCE-TESTS.md`;
    const fallback = `Exit 3 = it could not run (${arel} says why: status: error). A reviewer with no run of its own (agy, custom), or one that cannot run here: a fresh helper that has not seen the code takes the room (how to start one: gsdt-rules helper): gsdt-accept run ${N} --print-brief, then gsdt-accept run ${N} --from <file> --reviewer "<agent> (fallback: <why>)", once per reviewer stage; if no helper can run, tell the user and stop`;
    const aLoad = dLoad('accept');
    const what = `the owner test: the reviewer${RP === '' ? '' : ` (${RP})`} plays the business owner who never saw the code — it writes test scenarios from the requirements, they are walked in a browser in this worktree (start the app first), and it judges the pictures`;
    const overrule = `take the line to the owner and, after the owner's yes, record it: gsdt-accept overrule ${N} <A-id> --by "<who>: <why>". Never argue with the reviewer in the file`;
    if (lookOpen && !AS.open) emit('acceptance', `gsdt-accept run ${N}`, commitBoth, '', `after the look: ${aLoad}: ${what}`);
    else if (lookOpen) emit('acceptance', `gsdt-accept run ${N}`, commitBoth, '', `after the look — ${AS.why}: ${aLoad}: ${what}`);
    else if (AS.state === 'missing') emit('acceptance', `gsdt-accept run ${N}`, commitBoth, '', `${AS.why}: ${aLoad}: ${what}. A fail line exits 1: fix the screen (then gsdt-ui check ${N} and this again), or ${overrule}. ${fallback}`);
    else if (AS.state === 'stale') emit('acceptance', `gsdt-accept run ${N}`, commitBoth, '', `${AS.why}: ${aLoad}: run it again — a new capture or changed code walks the kept scenarios again and asks the reviewer only about those whose screens changed (none changed: no reviewer call), changed requirements start over. ${fallback}`);
    else if (AS.error) emit('acceptance', `gsdt-accept run ${N}`, commitBoth, '', `${AS.why}: ${aLoad}: fix what could not run (start the app, the sign-in, the reviewer), then run it again. ${fallback}`);
    else emit('acceptance', '', `gsdt-ui check ${N}, gsdt-ui look ${N}, then gsdt-accept run ${N}`, '', `${AS.why} (see ${arel}). ${aLoad}: fix the screen, then check and look again and re-run the test; or, when the line is the owner's call, ${overrule}`);
  }
  };
  if (!waits) screensRound();
  // the unclear lines of a passed owner test are all verify-work asks the user about what was agreed
  // and how much was really judged on a screen: "passed" with most lines unclear says so plainly
  // (a file with the record per requirement counts requirements, and its untested ones are asked too)
  const askList = AS.state === 'ok' ? [...AS.unclear, ...(AS.untested ?? []).map((x) => `${x} (no scenario tested it)`)] : [];
  const cov = askList.length > 0 ? acceptCoverageOf(pd, P) : null;
  const judged = cov === null ? '' : cov.byReq ? ` — ${cov.line}${cov.warning !== '' ? `; ⚠ ${cov.warning}` : ''}` : ` — ${cov.judged} of ${cov.total} judged on a screen, ${cov.unclear} not${cov.warning !== '' ? `; ⚠ ${cov.warning}` : ''}`;
  const askOnly = askList.length > 0 ? `. The owner test (${P}-ACCEPTANCE.md) passed${judged}. Of what was agreed, ask the user only these: ${askList.join('; ')}` : '';
  // 9 verify-work
  let uats = '';
  let open = '';
  const uatPrefix = `${P}-`;
  /** the newest commit time of a complete UAT file; -1n = one is not committed (it is current) */
  let uatTime = 0n;
  let uatFile = '';
  for (const n of names(pd)) {
    // "$pd/$P"-*UAT.md: P- then anything (even nothing) then UAT.md
    if (!(n.startsWith(uatPrefix) && n.endsWith('UAT.md') && n.length >= uatPrefix.length + 6)) continue;
    if (!isFile(`${pd}/${n}`)) continue;
    uats = 'yes';
    const st = frontmatterValue(`${pd}/${n}`, 'status');
    if (st === 'pending' || st === 'partial') open += ` ${n}(${st})`;
    else if (uatTime >= 0n) {
      const t = commitTime(REPO, `${pd}/${n}`);
      if (t > uatTime) uatFile = `${pd}/${n}`;
      uatTime = t === 0n ? -1n : t > uatTime ? t : uatTime;
    }
  }
  // the owner test ran again after verify-work was complete and has unclear lines: those are asked
  // again, but only when one is there that the test did not have at that UAT. By commit times: <P>-ACCEPTANCE.md committed after the newest complete UAT file. An
  // uncommitted ACCEPTANCE.md or UAT file is taken as current: nothing reopens.
  let accNewer = false;
  if (uats === 'yes' && open === '' && askOnly !== '' && uatTime > 0n) {
    accNewer = commitTime(REPO, `${pd}/${P}-ACCEPTANCE.md`) > uatTime && acceptNewUnclear(REPO, pd, P, uatFile);
  }
  if (uats === '') {
    emit('verify-work', `/gsd-verify-work ${N}`, '', '', `agent-driven UAT walk (Playwright/screenshots), recorded as agent-verified: start the app in this worktree first and try every item yourself; ask the user only what you could not check, and say what you already saw. Use headless Playwright (no window) — never the user's own browser (Claude in Chrome, the browser pane, open <url>)${UI === 'yes' && workflowFlag(REPO, 'deep_verify') !== 'true' ? '. Deep verify is off (workflow.deep_verify): turn it on in .planning/config.json so an agent clicks through the new screens before the walk' : ''}${askOnly}`);
  } else if (open !== '') {
    emit('verify-work', `/gsd-verify-work ${N}`, '', '', `open UAT items:${open}${askOnly}`);
  } else if (accNewer) {
    emit('verify-work', `/gsd-verify-work ${N}`, '', '', `${P}-ACCEPTANCE.md was committed after the last complete UAT: the owner test ran again and has unclear lines the user was not asked about${askOnly}`);
  }
  // 10 code review
  if (!has('REVIEW.md')) {
    emit('code-review', `/gsd-code-review ${N}`, '', '', 'execute-phase normally produces this; missing means it errored');
  } else {
    const st = fm('REVIEW.md', 'status');
    if (!(st === '' || st === 'clean' || st === 'skipped') && (!has('REVIEW-FIX.md') || fixesOlder(REPO, pd, P))) {
      emit('code-review', `/gsd-code-review ${N} --fix`, '', '', `REVIEW.md status: ${st}`);
    }
  }
  const rechecks = uatChecksAfterReviewFix(REPO, pd, P);
  if (rechecks.length > 0) {
    emit('uat-refresh', '', '', '', `review fixes are recorded for deferred local checks. Rerun only these checks and update the UAT evidence: ${rechecks.join('; ')}`);
  }
  if (UI === 'yes') {
    const check = uiCheckState(REPO, pd, P, 'nostale');
    const review = GATES === 'off' || uiExempt(REPO, pd, P) ? '' : uiReviewProblem(pd, P, check);
    if (review !== '' || !has('UI-REVIEW.md')) {
      let rvNote = 'phase has screens';
      if (GATES !== 'off' && check === 'passed') {
        rvNote = `${review || rvNote}: hold the pictures in ${P}-SHOTS/ and ${P}-UI-LOOK.md against the chosen sketch and the layout rules in ${P}-LAYOUT.md / DESIGN.md, and the walked jobs against the ease rules. Record the reviewed capture in the frontmatter of ${P}-UI-REVIEW.md only after any visual fixes and rechecks`;
      }
      emit('ui-review', `/gsd-ui-review ${N}`, '', '', rvNote);
    }
  }
  // 11b validate — every requirement gets a test (/gsd-validate-phase), after
  // all code fixes so the tests see the final code; before secure, the last
  // gate. Same test as the guard and doctor (gsd_validation_problem).
  const valBad = validationProblem(pd, P, REPO, validationPast(pd, P));
  if (valBad !== null) {
    emit('validate', `/gsd-validate-phase ${N}`, '', '', `${exNoTest()}${exMismatches()}${valBad}: find requirements without a test and write the missing tests (implementation files stay read-only). A gap the user leaves to a person is recorded as manual-only`);
  }
  // 12 secure — the last code gate
  if (!has('SECURITY.md')) {
    emit('secure', `/gsd-secure-phase ${N}`, '', '', 'last code gate — after every --fix has landed');
  } else {
    const o = fm('SECURITY.md', 'threats_open');
    if ((o === '' ? '0' : o) !== '0') emit('secure', `/gsd-secure-phase ${N}`, '', '', `${o} open threat(s)`);
  }
  // 12a code that changed after its review or after secure: both see these files again, before the round and the yes (src/late.ts)
  const late = UI === 'yes' && GATES !== 'off' && !uiExempt(REPO, pd, P) ? lateReviews(findMain(REPO, env) || REPO, REPO, pd, P) : { review: [], secure: [], left: [], bare: [], loose: '' as const };
  const some = named; // all of them: a yes lets each of them go
  if (late.loose !== '') {
    emit(late.loose === 'REVIEW' ? 'code-review' : 'secure', '', `commit ${relPd}/${P}-${late.loose}.md`, '', `${P}-${late.loose}.md is written but not committed: commit it, by itself and not together with code, so that it can be said which code it saw`);
  }
  // one word about the file may be all it needs: no review, and no question to the owner, before that
  if (late.bare.length > 0) emit('code-review', '', `${some(late.bare.map((x) => JSON.stringify(x)))}: for each one, commit it or take it out`, '', 'files that git does not know: what belongs to the phase is committed, a note or a leftover goes out of the checkout (or into .gitignore). Nothing is reviewed before that');
  // only names that a shell takes as they are
  const forReview = (files: string[]): { arg: string; rest: string } => {
    const there = files.filter((x) => isFile(`${REPO}/${x}`) && /^[\w./@+-]+$/.test(x)), rest = files.filter((x) => !there.includes(x));
    return { arg: there.length === 0 ? '' : ` --files=${there.join(',')}`, rest: rest.length === 0 ? '' : `. Not in --files, look at them too (taken out, or a name that does not fit): ${some(rest.map((x) => JSON.stringify(x)))}` };
  };
  if (late.review.length > 0) {
    const { arg, rest } = forReview(late.review);
    emit('code-review', `/gsd-code-review ${N}${arg}`, `commit ${relPd}/${P}-REVIEW.md`, '',
      `the code changed after its review (${some(late.review)}): only these files are reviewed again, once for all mends, before the user is asked for the yes${rest}. Write a new date and time in its reviewed: line, and commit it by itself: code in the same commit counts as not seen. Do not write over what ${P}-REVIEW.md found before and nobody mended or answered`);
  }
  if (late.secure.length > 0) emit('secure', `/gsd-secure-phase ${N}`, `commit ${relPd}/${P}-SECURITY.md`, '', `the code changed after the security check: look only at ${some(late.secure)} and say in ${P}-SECURITY.md what you saw there, with a new date and time: with the same words there is nothing to commit, and ${P}-SECURITY.md stays older than the code`);

  // Review and security fixes can invalidate the verifier after the first UAT walk. Before the screens' late round and
  // the yes: a gap it finds is mended in code.
  const issue = phaseCompletionProblem(REPO, found);
  if (issue) {
    const note = issue.note.replace(/\s+/g, ' ');
    if (issue.step === 'unavailable') fail(1, note);
    const stop = issue.step === 'gaps' ? gapStop(REPO, pd, P, N) : '';
    emit(issue.step, stop ? '' : issue.run, issue.step === 'gaps' && !stop ? `/gsd-execute-phase ${N} --gaps-only` : '', stop, note);
  }
  // 12b the screens, when they waited for the steps above: one round for all of it
  if (waits) screensRound();
  // 10b the changed words and DESIGN.md, compared and agreed once (agreeLate, reviewLate above)
  if (reviewLate) designValidate();
  if (agreeLate) agreeScreens();
  // 12c ui-approve — the user sees the sheet only after the agent checked, looked at, walked and reviewed the
  // pages, and after validate and secure: their fixes may change a screen, and the user is asked once.
  const more = forReview(late.left), again = `/gsd-code-review ${N}${more.arg}`;
  if (gstep === '' && late.left.length > 0) {
    emit('ui-approve', '', `gsdt-ui approve ${N} --left "<who: their words>"`, `the yes to the screens holds and the screens did not change: do not show them again. Ask the user only about these files: nobody reviewed ${some(late.left)}, they changed after the last review and the limit of late reviews is reached. Either they stay as they are (then the command after this, with the user's words; commit ${P}-UI-APPROVAL.md), or one more review: ${again}, and commit it${more.rest}`, 'files that nobody reviewed');
  }
  if (lookOpen || gstep === 'ui-approve') {
    const why = gstep === 'ui-approve' ? gwhy : 'after the look';
    const off = putOffItems(pd, P);
    const unseen = unseenChanges(pd, P);
    const unseenWords = unseen.length ? `. Changed since the last yes and in no picture, so say it in words: ${unseen.map((x) => x.words).join('; ')}` : '';
    const leftOut = late.left.length ? `. Nobody reviewed ${some(late.left)}: changed after the last review, and the limit of late reviews is reached. Tell the user before the yes, which lets these files go as they are; if they want one more review instead: ${again}${more.rest}, commit it, then ask` : '';
    const offWords = off.length ? `. Name these to the user too, in plain words: they were found and left out of this phase — ${off.join('; ')}` : '';
    emit('ui-approve', `gsdt-ui sheet ${N}`, `gsdt-ui approve ${N}`, `show the user the sheet (the jobs come first, step by step, each with a link to try it) and ask for a yes BEFORE gsdt-ui approve; if the user does not want to look (or there are no pictures): gsdt-ui approve ${N} --waive "<reason>" (only on the user's word; the reason says who said it)${unseenWords}${offWords}${leftOut}. On a no: gsdt-ui repair ${N} --by "<who: their words>" first (it counts as a repair round), then mend all of it in one go`, why);
  }
  if (issue) throw new Stop(0);
  // 13 film — a video of the phase for the client (src/film.ts filmStep, THE answer; docs/plan-film.md
  // §4): the last step before done, after validate, secure and any return to an earlier step, so no
  // code changes after the video (its code: would no longer match). Named only while
  // missing: a film that ran with scenes left out, could not run or went stale is debt (gsdt-film
  // status, the finish's warning, doctor), never this step again. No guard rule, no owner's yes.
  const FS = UI === 'yes' ? filmStep(REPO, pd, P, { env }) : null;
  if (FS !== null && FS.open) {
    const people = personasState(REPO) === 'ok' ? '' : `first the people: gsdt-personas init, then fill ${PERSONAS_FILE} from the knowledge base and the requirements (nobody approves it); then `;
    emit('film', `gsdt-film run ${N}`, `commit ${relPd}/${P}${FILM_SUFFIX} and ${relPd}/${P}${FILM_RESULT_SUFFIX} (and ${PERSONAS_FILE} and the seed script when they are new) — never a video`, '',
      `${FS.why}: ${skillLoadText('gsdt-film')}. A video of the phase for the client, played by the people of ${PERSONAS_FILE}: ${people}gsdt-film init ${N}, write the scenes in ${P}${FILM_SUFFIX}, gsdt-film check ${N}, then gsdt-film run ${N} with the app running in this worktree. Scenes left out, or a run that could not film (exit 3; ${P}${FILM_RESULT_SUFFIX} says why), do not hold the phase: tell the user which and go on. Nobody approves the video`);
  }
  const noAnswer = unanswered(REPO, pd, P);
  const answer = noAnswer === '' ? '' : `review findings without a proper answer in ${P}${FINDINGS_SUFFIX}: ${noAnswer}. gsdt-list ${N} shows them and the heading they need; gsdt-rules step done says how`;
  emit('done', 'gsdt-finish', '', 'gsdt-finish deletes the worktree the session is standing in — it must be the LAST action', `${exNoTest()}${exMismatches()}${answer}`.trim());
  return { rc: 0, stdout: so.join(''), stderr: se.join('') };
}

/** Only the command itself takes the worktree for its session (src/writer-lock.ts); gsdt-list and others that call flowNext only read. */
function writerBusy(argv: string[]): string {
  const writes = argv.some((a) => ['--review-run-dir', '--fresh-review-run-dir', '--recover-review'].includes(a));
  if (process.env.GSD_SKIP_GUARD === '1' || (!writes && argv.some((a) => ['--all', '--reviewer', '-h', '--help'].includes(a)))) return '';
  const at = argv.indexOf('--repo');
  const dir = at >= 0 ? (argv[at + 1] ?? '') : process.cwd();
  const r = git(dir, ['rev-parse', '--show-toplevel', '--abbrev-ref', 'HEAD']);
  const [top = '', branch = ''] = chomp(r.stdout).split('\n');
  const phase = /^phase-([0-9]+(?:\.[0-9]+)?)-/.exec(branch)?.[1];
  return r.status === 0 && phase !== undefined ? sessionTakes(normalizePath(top), phase, writes) : '';
}

export function main(argv: string[]): number {
  process.stdout.on('error', () => {});
  const busy = writerBusy(argv);
  if (busy !== '') {
    process.stderr.write(`${busy}\n`);
    return 2;
  }
  const r = flowNext(argv, process.env, process.cwd(), true);
  if (r.stdout !== '') process.stdout.write(r.stdout);
  if (r.stderr !== '') process.stderr.write(r.stderr);
  // Said here and not in flowNext: what gsdt-list, gsdt-start or the foreman ask must not use up a line nobody sees.
  // --json has it as a field each time.
  if (r.rc === 0 && r.big !== undefined && !argv.includes('--json') && !argv.includes('--all')) {
    const lines = [...sizeLines(r.big.repo, sizesNotSaid(r.big.repo, r.big.sizes)), ...strayLines(straysNotSaid(r.big.repo, r.big.strays))];
    for (const l of lines) process.stderr.write(`⚠ ${l}\n`);
  }
  return r.rc;
}
