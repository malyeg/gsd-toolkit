// src/foreman-run.ts — gsdt-foreman's loop: ask gsdt-flow-next, do one thing, look at what it left, ask again.
// docs/plan-foreman-part1.md. Decisions: src/foreman.ts. Tests: tests/node/foreman.test.ts, tests/node/foreman-2.test.ts.
import { createHash, randomBytes } from 'node:crypto';
import { accessSync, constants, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { parse as parseLimit } from './codex-wait.ts';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { acceptRoomWall, acceptUnclear, acceptUntested } from './accept.ts';
import { Awake, mayLive, procOf } from './ai-run.ts';
import type { Proc } from './ai-run.ts';
import { flowNext } from './commands/flow-next.ts';
import { NOT_ADDED, NOT_KEPT, lastLeft, lastLookSaid, toAsk, unsureWords } from './last-look.ts';
import { base, chomp, confGet, findMain, git, isDir, isFile, leftAsAgreed, lf, phaseDir, openNo, planOpen, plansHash, SCREENS_NO, NO_PASTE } from './common.ts';
import { DESIGN_NO_LIMIT, designNoRounds, uiCheckList, uiCheckState, uiFm, uiGate, uiNewSinceYes, uiReviewProblem, uiAgree, uiPlanChangesDigest, uiLookState, uiScreensAnswer, uiYesKept } from './ui.ts';
import { briefingLevel, domainHashFile, fileKey, plainSpecs } from './domain.ts';
import { gapReviewProblem } from './common.ts';
import { FINDINGS_SUFFIX, codeFindingTexts, codeReviewRead, findingsAnswers, findingsCheck, findingsHead, savedBy, shortSha } from './findings.ts';
import { lateFiles, leftByOwner, named as allOf, nobodySaw } from './late.ts';
import { builtPlans, carryHolds, inspectReview, plansWait } from './design-review.ts';
import { frontmatterValues, isGapPlan } from './planning.ts';
import { COMPACT_ENV, compactResolve, reviewerFor } from './provider.ts';
import { answersOf as sheetAnswers, handInReview } from './commands/reqs.ts';
import { browses, isLate, leftItem, leftWords, sheetScreens, EARLY, JOB_RECORDS, LATE, LIMITS, decide, findingsProblem, namedNo, nothingAsked, planEnd, planWords, recordOf, recordsProblem, guessedCost, spentOf, triesOf, untested, yesesOf } from './foreman.ts';
import type { Later } from './foreman.ts';
import { CLASSES, PART, approvalLevel, dangerIn, dangerWords, didWords, listedFindings, plannerNo, joinsScreens, keptAsIs, levelAfterChange, levelOf, fiveLines, UNREAD, notOwner, plannedFiles, sortFindings } from './foreman-level.ts';
import type { Decided, Level } from './foreman-level.ts';
import { findingList, groupsAhead, reviewFindings, reviewRead } from './planner.ts';
import { darkRests, foldedIn, groupReview, readRounds, roundMark, roundsProblem, roundsRead } from './group-review.ts';
import type { GroupReview } from './group-review.ts';
import { madeRounds, nothingFound, nthOf, partOf, roundFault, roundPrompt, roundRun, roundsSoFar, unsaid } from './foreman-rounds.ts';
import { planSteps, plansInOne } from './commands/plan.ts';
import { beforeOf, leansLeave, withGroup, findFinding, findingIn, halfOf, halves, leaveIt, leaveKey, leaveOf, leaveProblem, leftIn, leftNamed, leftUnder, mendChoices, onlyLeaves, plainWord, put as putText, reviewAt, takeBack, wordOn } from './foreman-leave.ts';
import type { Finding } from './foreman-leave.ts';
import { leftWords as leftIn1, aboutThese, backInto, goneAsks, leftText, openAsks, planFile, reopened, reviewIn, sinceAsked, stillGone, twice } from './foreman-open.ts';
import type { Fault } from './foreman-open.ts';
import { leftAs, startJob, stillHolds, waitJob } from './foreman-job.ts';
import type { JobAsk, JobEnd } from './foreman-job.ts';
import { findTry, judge, landed, lastTry, putBack, resultOf, runTry, baseNow, clashes, tipOf, untidy } from './foreman-finish.ts';
import type { Result, Try } from './foreman-finish.ts';
import { codeAfterReview, badRows, noReviewFor, phaseProof, proofShort, proofView } from './proof.ts';
import { boxProblem } from './foreman-check.ts';
import type { CheckAsk } from './foreman-check.ts';
import type { Said } from './foreman-limits.ts';
import { allRefs, cleanEnv, envFiles, envShut, homeSecrets, jobSettings, managedPlaces, managedProblem, movedRefs, movedRemote, ownEnv, ownerFiles, ownerFilesChanged, probeProblem, probeScript, projectSettingsProblem, remoteRefs, secretFiles, settingsProblem, treeState, keptChanged, ADDS_GAPS, KEEPS_WORKED_IN, PLANS_CHANGE, plansAndStamp, STAMPS, stampBack, stampOnly } from './foreman-limits.ts';
import { codexReviewArgs, codexSandboxArgs, reviewPrompt, saveReview, wallHolds } from './foreman-review.ts';
import { JOB_ENV, aboutHash, aboutSet, answerOf, answersOf, closeSet, closedWhy, finishInto, goesOn, openSet, ownEdit, publish, questionText, readJson, saveQuestions, sets, stands, stateDir, textless, textsOf, waiting } from './questions.ts';
import type { Answer, Ask, QuestionSet } from './questions.ts';
import { recoverReview, reviewRunDirectory } from './review-recovery.ts';
import { LEAVE_GAP, agreeWaits, gapStop, openItems, putOffItems, seriousInReview } from './ui-loop.ts';
import { sized, type Again } from './offers.ts';
import { WORDS_YES, gapLine, notSeen, wordsYes } from './screens-question.ts';
import { GAP_LIMIT, gapCount, lookNow, looksOf, openGaps } from './gap-rounds.ts';
import type { Look } from './gap-rounds.ts';
import { plainFile as noApp } from './code-changes.ts';
import { handChecksChanged, uatHow } from './uat.ts';
import { relUnder, selfArgv, WIN, normalizePath, spawnSyncX } from './spawn.ts';
import { WRITER_ENV, adoptWriter, readWriter, releaseWriter, setHelpers, takeWriter, writerLives, writerWords } from './writer-lock.ts';

export type JobRecord = { id: string; kind: string; step: string; started: string; ms: number | null; how: JobEnd['how']; result: string; said: string; moved: boolean; /** it gave up, and Claude Code had refused these tools in it. `clean`: git sees nothing new in the worktree */ denied?: { all: number; last: string[]; clean: boolean }; /** plans it finished */ plans?: number; /** the plans still to build after it */ open?: number; /** for the price of a job that was cut (spentOf) */ rates?: Record<string, number>; used?: Record<string, number>; /** it changed files outside .planning */ code?: boolean; /** gsdt-plan did not end, and finished a group or more: the next try goes on from there */ further?: boolean; /** a review round of a phase in groups that counts: the work went on, though the file comes only with the last one */ round?: string; limitUntil: number; cost: number | null; tokens: number | null; helpers: number; left: Proc[]; caught: string[]; /** why its questions were not taken: the next try hears it */ refused?: string; back?: string; /** it left a commit or a change */ wrote?: boolean };
/** the owner's answers in use: for this review and these plans; `about` moves on only with a replan of the foreman's own */
type Answered = { set: string; review: string; about: string; chain: string[]; answers: Answer[]; folded: boolean; /** what the foreman settled of the same review */ decided?: Item[] };
/** the choice at a yes that holds: the files that nobody reviewed are reviewed, without a yes */
const ONE_MORE = 'One more review';
/** the steps that gsdt-plan does, when it is the planner */
const PLANNERS = ['replan', 'plan', 'last-look'];
type Before = { /** how far gsdt-plan had come with the groups (planSteps) */ steps?: number; /** the review round of a phase in groups that it makes */ round?: { label: string; mark: string }; /** the design review before the job, when a finding waits for a group in it */ holds?: string; /** the plans that were finished before the job */ done?: number; /** the settled points this replan got as the foreman's, by job: the ids */ decided?: Record<string, string[]>; /** plansAndStamp before the job */ kept?: Record<string, string>; /** the open faults of the plans before the job */ open?: Fault[]; /** and the whole design review, as a hash */ design?: string; /** pastOwner before the job */ past?: string[]; /** gsdt-plan only: what it was told to leave out, which it writes down itself */ said?: Said[]; /** there was no plan, and the requirements were as the owner approved them */ agreed?: boolean; /** the sets whose answers it got */ handed?: string[]; level?: string; /** a mend of what the owner overruled: the set of those questions */ back?: string; kind: string; step: string; started: string; mark: string; about: string; tree: string; refs: Record<string, string>; owner: Record<string, string>; remote: Record<string, string>; run: string; env?: string[]; /** prepare for gsdt-plan, and brave: the findings, id → text */ findings?: Record<string, string>; /** prepare in a brave phase */ brave?: { review: string; severity: Record<string, string>; /** darkRests, by id */ parts?: Record<string, string[]> } };
export class Halt extends Error {}
/** what a change by hand before the build costs: the gate of the review is the same for everybody */
const NEW_REVIEW = 'a plan changed by hand gets a new review before it is built';
const HAND_WORDS = 'To build after all, start me again: I ask once more. To change the plan by hand: change it, commit it and start me again. Then it gets a new review before it is built';
const halt = (why: string): never => {
  throw new Halt(why);
};
const FORM = {
  type: 'object', additionalProperties: false, required: ['result', 'said', 'questions'],
  properties: {
    result: { type: 'string', enum: ['moved_on', 'question', 'blocked', 'failed'] }, said: { type: 'string' },
    questions: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['text', 'options', 'recommended'], properties: { findings: { type: 'array', items: { type: 'string' } }, text: { type: 'string' }, recommended: { type: 'integer' }, options: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['label', 'effect', 'work', 'minutes'], properties: { label: { type: 'string' }, effect: { type: 'string' }, work: { type: 'string' }, minutes: { type: 'number' }, leaves_out: { type: 'array', items: { type: 'string' } }, records: { type: 'string', pattern: JOB_RECORDS } } } } } } },
  },
};
/** a choice that is the yes to the requirements, with the level as it stands or with the other one */
const isReqs = (k: string): boolean => k.startsWith('reqs_approved');
/** brave: the job also judges each finding; a verdict that is missing just asks */
const BRAVE_FORM = { ...FORM, properties: { ...FORM.properties, verdicts: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['finding', 'verdict', 'reason', 'adds', 'changes', 'sure', 'owner', 'corrects', 'same'], properties: { finding: { type: 'string' }, verdict: { type: 'string', enum: ['real', 'partly', 'wrong'] }, reason: { type: 'string' }, adds: { type: 'boolean' }, changes: { type: 'boolean' }, sure: { type: 'boolean' }, owner: { type: 'string', enum: ['none', 'product', 'money', 'privacy', 'law', 'data', 'rights', 'security'] }, corrects: { type: 'boolean' }, same: { type: 'string' }, rest: { type: 'object', additionalProperties: false, required: ['read', 'other', 'cut'], properties: { read: { type: 'array', items: { type: 'string' } }, other: { type: 'string', enum: ['no', 'yes', 'not sure'] }, cut: { type: 'boolean' } } } } } } } };
/** what the foreman settled, kept by the job that judged: `open` = how many questions were left for the owner */
type Settled = { job: string; review: string; about: string; open: number; items: Item[] };
type Item = Decided & { name: string; job: string };
const keyOf = (d: Item): string => `${d.job}.${d.id}`;
/** the third choice at the finish: it never merges */
const WRONG = 'Something here is wrong';
/** told with the owner's own words about the screens, when the question does not hold any more */
const SINCE = '\n  The screens or a report of them changed since they said this: look at both as they are now.';
const FLAG = { mend: '--foreman', skip: '--foreman-wrong', later: '--foreman-later', keep: '--foreman-later', rest: '--foreman-rest' } as const;
const minutes = (key: string, main: string, d: number): number => { const n = Number(confGet(main, key)); return (Number.isFinite(n) && n > 0 ? n : d) * 60_000; };
const words = (v: string): string[] => v.split(',').map((x) => x.trim()).filter((x) => x !== '');

/** The phase as it stands: the next step, what waits, and the numbers so far. Takes no lock. */
export function foremanStatus(n: string, cwd: string): string {
  const top = normalizePath(chomp(git(cwd, ['rev-parse', '--show-toplevel']).stdout));
  const branch = chomp(git(top, ['branch', '--show-current']).stdout);
  if (top === '' || !branch.startsWith(`phase-${n}-`)) halt(`run it in the worktree of phase ${n} (this is ${branch || 'no branch'})`);
  const dir = stateDir(top, n), w = readWriter(top);
  const f = flowNext([n, '--repo', top], { ...process.env, GSD_SESSION_PROVIDER: 'claude' }, top);
  const recs = existsSync(`${dir}/jobs`) ? readdirSync(`${dir}/jobs`).sort().flatMap((j) => readJson<JobRecord>(`${dir}/jobs/${j}/record.json`) ?? []) : [];
  const open = waiting().filter((q) => q.set.top === top);
  return [`phase ${n}, next step: ${/^step=(\S+)/m.exec(f.stdout)?.[1] ?? 'not known'}`,
    w !== null && writerLives(w) ? writerWords(w) : 'nobody works in it now',
    open.length === 0 ? 'no open questions' : `${open.length} question(s) for you: gsdt-foreman questions`,
    recs.length === 0 ? 'the foreman has done nothing here yet' : numbers(dir, recs)].join('\n');
}

export type RunAsk = { n: string; cwd: string; wait: boolean; /** the job whose report the owner has seen */ seen?: string; say: (l: string) => void; popup: (l: string) => void };
/** 0 = as far as it goes, 1 = stopped with a reason, 3 = questions are open (without waiting) */
export async function runForeman(ask: RunAsk): Promise<number> {
  const at = await settle(ask);
  return typeof at === 'number' ? at : runPhase({ ...ask, cwd: at });
}

const SILENT = 'origin does not answer, or something of the finish still runs, so nobody can tell whether the phase landed. Nothing is started again: run gsdt-foreman again when it does';
/** the worktree for this foreman, or for the one it goes on for */
function hold(top: string, n: string): string {
  const me = procOf(process.pid) ?? halt('the processes cannot be listed here, so helpers could not be found: no job starts'), held = readWriter(top);
  // one that died: its job may still run, with its watcher or without
  if (held !== null && held.kind === 'foreman' && writerLives(held) && adoptWriter(top, held.token, me as Proc)) return held.token;
  const t = takeWriter(top, { kind: 'foreman', phase: n, holder: me as Proc });
  return t.ok ? t.token : halt(t.why);
}
/** What an earlier finish of this phase left, looked at before anything else: a number = the foreman ends with it, else where to go on. */
async function settle(o: RunAsk): Promise<number | string> {
  const last = findTry(o.n, o.cwd);
  if (last === null || WIN) return o.cwd;
  const { dir, at, t } = last, tip = tipOf(t.main, t.branch);
  let r = resultOf(at);
  if (r?.landed === true && tip !== t.commit) {
    if (tip !== '' && landed(t) !== true) halt(`phase ${o.n} landed before, and now its commit is not in ${t.base}, or origin does not answer: look at ${t.base} first`);
    if (chomp(git(o.cwd, ['branch', '--show-current']).stdout).startsWith(`phase-${o.n}-`)) return o.cwd; // new work after the landing
    if (tip !== '') o.say(`• ${t.branch} has newer commits since: it is kept`);
    return isIn(o, t);
  }
  const token = hold(t.top, o.n), free = (): void => releaseWriter(t.top, token, process.env, process.pid);
  process.on('exit', free);
  try {
    if (r === null) {
      o.say(`• a finish of phase ${o.n} was started before: looking how it went`);
      r = await judge(dir, at, t, o.say) ?? halt(SILENT) as Result;
    }
    if (r.landed) return await tidied(o, t, dir, token, r);
    const no = putBack(t, o.say);
    if (no !== '') halt(no);
    return isDir(t.top) ? t.top : o.cwd;
  } finally {
    free();
    process.off('exit', free);
  }
}
function isIn(o: RunAsk, t: Try): number {
  o.say(`■ phase ${o.n} is in ${t.base}`);
  return 0;
}
/** It landed: what is left is only tidied, never merged again. */
async function tidied(o: RunAsk, t: Try, dir: string, token: string, was: Result): Promise<number> {
  let r = was;
  if (r.code !== 0 && untidy(t)) {
    const no = putBack(t, o.say); // gsdt-finish finds the worktree by its branch
    if (no !== '') halt(`phase ${o.n} IS merged into ${t.base}, and only the tidying is left. ${no}, and start gsdt-foreman ${o.n} again`);
    r = await runTry(dir, t, token, o.say, true) ?? halt(SILENT) as Result;
    if (!r.landed) halt(`phase ${o.n} landed before, and its commit is not in ${t.base} any more: somebody moved ${t.base} back. Nothing is merged on the old yes`);
  }
  isIn(o, t);
  if (r.code !== 0 && tipOf(t.main, t.branch) !== '') halt(`the phase IS merged${r.why === '' ? '' : `, but tidying up failed: ${r.why}`}\nStart gsdt-foreman ${o.n} again to tidy up: it merges nothing twice`);
  if (isDir(t.top)) o.say(`• its worktree was kept: ${t.top}`);
  return 0;
}

async function runPhase(o: RunAsk): Promise<number> {
  const { n, say } = o;
  if (WIN) halt('Claude has no sandbox on Windows: the foreman does not run there');
  const top = normalizePath(chomp(git(o.cwd, ['rev-parse', '--show-toplevel']).stdout));
  const branch = chomp(git(top, ['branch', '--show-current']).stdout);
  if (top === '' || !branch.startsWith(`phase-${n}-`)) halt(`run it in the worktree of phase ${n} (this is ${branch || 'no branch'})`);
  const main = findMain(top), B = base(main), dir = stateDir(top, n), own = `refs/heads/${branch}`;
  // no program out of the worktree: a job can write there, and what the foreman starts itself runs outside every sandbox
  process.env.PATH = (process.env.PATH ?? '').split(path.delimiter).filter((p) => {
    if (!path.isAbsolute(p)) return false;
    try {
      return !`${normalizePath(realpathSync(p))}/`.startsWith(`${normalizePath(realpathSync(top))}/`);
    } catch {
      return false; // it is not there
    }
  }).join(path.delimiter);
  const gitDir = path.resolve(top, chomp(git(top, ['rev-parse', '--git-common-dir']).stdout));
  mkdirSync(`${dir}/jobs`, { recursive: true, mode: 0o700 });

  /** the questions whose answers go into one no together (recordNo): kept back until all of them are there */
  let held: string[] = [];
  const givenFile = `${dir}/given.json`;
  let handed: string[] = []; // the sets whose answers the next job gets
  // the answers that were there when the last round wrote down what the owner said: with one more, nothing is done before that is too
  const answers = (): string => (existsSync(`${dir}/answers`) ? readdirSync(`${dir}/answers`).filter((x) => x.endsWith('.json')).sort().join() : '');
  let heard = '';
  const saidLeft = new Set<string>();

  // ── the lock, or the job of a foreman that died ───────────────────────────
  const jobs = (): string[] => readdirSync(`${dir}/jobs`).sort();
  const token = hold(top, n);
  // a phase that is only in the roadmap: gsdt-flow-next makes its folder, now that nobody else writes
  if (phaseDir(top, branch) === null) {
    for (const d of ['.planning', '.planning/phases']) if (lstatSync(`${top}/${d}`, { throwIfNoEntry: false })?.isSymbolicLink() === true) {
      releaseWriter(top, token, process.env, process.pid);
      halt(`${d} is a link: nothing of yours is written through it. Look where it leads and remove it`);
    }
    const f = flowNext([n, '--repo', top], { ...process.env, GSD_SESSION_PROVIDER: 'claude' }, top, true);
    if (f.rc !== 0 || phaseDir(top, branch) === null) {
      releaseWriter(top, token, process.env, process.pid);
      halt(chomp(f.stderr) || `phase ${n} has no folder`);
    }
  }
  const { pd, p } = phaseDir(top, branch) as { pd: string; p: string };
  const reviewFile = `${pd}/${p}-REVIEWS.md`, designFile = `${pd}/${p}-DESIGN-REVIEW.md`, hashOf = (t: string): string => createHash('sha256').update(t).digest('hex');
  /** when this run began, and the waiting rounds of an earlier one that it named already */
  const began = Date.now(), told = new Set<string>();
  // looked up only now: the one that held it until here may have started a job in the meantime
  const openJob = jobs().find((j) => isFile(`${dir}/jobs/${j}/ask.json`) && !isFile(`${dir}/jobs/${j}/record.json`));
  const free = (): void => releaseWriter(top, token, process.env, process.pid);
  process.on('exit', free);
  try {
    return await loop();
  } finally {
    free();
    process.off('exit', free);
  }

  async function loop(): Promise<number> {
    const begun = new Date().toISOString();
    // its folder has another name since they were asked: nothing would ever be written down for them
    for (const s of sets(dir)) if (s.pd !== pd && closedWhy(dir, s.id) === null) closeSet(dir, s.id, `the folder of the phase is ${path.basename(pd)} now, and it was ${path.basename(s.pd)}`);
    for (const s of sets(dir)) if (textless(s) && closedWhy(dir, s.id) === null) closeSet(dir, s.id, 'it could not be written down: an older gsdt-foreman asked it, and did not keep which finding you read');
    // before anything can refuse: what an earlier foreman left has to end first
    if (openJob !== undefined) {
      say(`• waiting for the job an earlier foreman started: ${openJob}`);
      await finish(openJob, await waitJob(`${dir}/jobs/${openJob}`));
    }
    unresolved();
    // the same for a test of the limits that was cut off
    for (const x of existsSync(`${dir}/probes`) ? readdirSync(`${dir}/probes`) : []) if (isFile(`${dir}/probes/${x}/ask.json`)) await waitJob(`${dir}/probes/${x}`);
    const living = (): Proc[] => (readWriter(top)?.helpers ?? []).filter((h) => mayLive(h));
    for (let i = 0; i < 30 && openJob === undefined && living().length > 0; i++) await sleep(100); // a watcher that is just ending
    const strange = living();
    if (openJob === undefined && strange.length > 0) halt(`process ${strange.map((h) => h.pid).join(', ')} of an earlier foreman still runs: end it, then start again`);
    // the project's compact point, as gsdt-start reads it; the one the foreman itself was started with is no word about the project
    const compact = compactResolve(main);
    if (!compact.ok) return halt(compact.message);
    // `claude -p` ends a helper in the background 10 minutes after its last turn, exits 0, and the work is missing: 0 = no such end. The job's own limits hold it
    const env = cleanEnv(process.env, { ...(compact.value === '' ? {} : { [COMPACT_ENV]: compact.value }), CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS: '0', [WRITER_ENV]: token, GSDT_FLOW_FRESH: '0', NPM_CONFIG_USERCONFIG: '/dev/null' }) as Record<string, string>;
    const named = words(confGet(main, 'foreman_files')), shut = envShut(top, named);
    const secrets = [...secretFiles(main, top, named), ...homeSecrets(env)]; // one list for the job, its browser checks and the reviewer
    checkPayer(env);
    // before each job again: a company's settings are fetched anew while a phase runs
    const settled = (): void => { for (const w of [managedProblem(managedPlaces(env)), projectSettingsProblem(top), settingsProblem(`${env.CLAUDE_CONFIG_DIR ?? `${env.HOME}/.claude`}/settings.json`)]) if (w !== '') halt(w); };
    settled();
    const cmd = confGet(main, 'foreman_check'); // the main checkout's: a job cannot change it
    let check: CheckAsk | undefined;
    if (cmd !== '') {
      if (process.platform !== 'darwin') halt('foreman_check in .gsd.conf works on macOS only for now: take the key out, then no job has a browser');
      check = { cmd, wt: top, secrets, closed: [`${top}/.git`, `${top}/.claude`], own: ownEnv(top, named).map((f) => `${top}/${f}`), asks: `${dir}/asks`, phase: n, main };
      mkdirSync(check.asks, { recursive: true, mode: 0o700 });
      const open = boxProblem({ ...check, main, state: dir }, secrets.filter(readable));
      if (open !== '') halt(`the limits of the browser checks do not hold here, so no job is started: ${open}`);
      say('✔ the browser checks have their own limits: this computer only, no secrets');
    }
    const settings = `${dir}/settings.json`;
    const hosts = words(confGet(main, 'foreman_hosts'));
    writeFileSync(settings, JSON.stringify(jobSettings({ main, wt: top, gitDir, secrets, hosts, shut, ...(check === undefined ? {} : { asks: check.asks }) })), { mode: 0o600 });
    const readSettings = `${dir}/settings-read.json`; // for the job that only prepares the questions
    writeFileSync(readSettings, JSON.stringify(jobSettings({ main, wt: top, gitDir, secrets, hosts, shut, readOnly: true })), { mode: 0o600 });
    const claude = (model: string, settings: string): string[] => ['-p', ...(model === '' ? [] : ['--model', model]), '--settings', settings, '--setting-sources', 'user,project', '--strict-mcp-config', '--permission-mode', 'acceptEdits', '--permission-prompts', 'none', '--output-format', 'stream-json', '--verbose'];
    await probe(claude('haiku', settings), env, secrets.filter(readable), shut);

    for (;;) {
      await waitLimit(records().at(-1)?.limitUntil ?? 0);
      handed = [];
      settled();
      samePlace();
      heard = answers();
      recordNo();
      recordYes();
      recordOpen();
      const gone = goneNext();
      if (gone !== null) {
        if (!(await owner(gone))) return 3;
        continue;
      }
      // killed between the file of the rounds and its commit: it is ours only when it is word for word what the rounds make
      if (isFile(reviewFile) && notCommitted() && roundsNow()?.s.text === lf(readFileSync(reviewFile, 'utf8'))) commitReview(reviewFile, 'plan review by group');
      levelNow(); // said as soon as a file makes the phase careful, not only when a finding is asked
      dropRest();
      const f = flowNext([n, '--repo', top], { ...process.env, GSD_SESSION_PROVIDER: 'claude' }, top);
      if (f.rc !== 0) halt(chomp(f.stderr) || 'gsdt-flow-next could not say the next step');
      const step = /^step=(\S+)/m.exec(f.stdout)?.[1] ?? '';
      const program = /^run=\s*["']?(gsdt-[a-z-]+)([^\n]*)/m.exec(f.stdout);
      const wave = /^run=.*--wave (\d+)$/m.exec(f.stdout)?.[1] ?? '';
      const planner = (step === 'replan' || step === 'plan' || step === 'last-look') && program?.[1] === 'gsdt-plan' ? (program[2] as string).trim().split(/\s+/) : null;
      if (['replan', 'execute'].includes(step) && program !== null && planner === null) halt(`the step ${step} is the program ${program[1]}, which the foreman does not run yet. Run it by hand, then start again`);
      // gsdt-plan writes its files and then commits them: killed in between, a part of a plan stands there and looks like one
      const cut = records().at(-1);
      if (((cut?.kind === 'replan' && confGet(main, 'planner') === 'gsdt') || cut?.kind === 'last-look') && cut.result === 'failed' && !clean(pd)) halt(`the planner was cut off, and ${path.relative(top, pd)} has changes that are not committed: look at them (git status), undo or commit them, then start again`);
      const review = isFile(`${pd}/${p}-REVIEWS.md`) ? createHash('sha256').update(readFileSync(`${pd}/${p}-REVIEWS.md`)).digest('hex') : '';
      const about = aboutHash(pd);
      if (!isFile(`${dir}/first.json`)) publish(`${dir}/first.json`, { review, about, hand: step === 'replan' ? planOpen(pd, p).length > 0 && reviewIn(top, pd, p) : step !== 'review' && foldedByHand() }); // also when it first runs in the middle of the build
      const first = readJson<{ review: string; about: string; hand: boolean }>(`${dir}/first.json`);
      const saved = readJson<Answered>(givenFile);
      const given = saved !== null && saved.review === review && saved.about === about ? saved : null;
      const set = openSet(dir, 'replan', about);
      const fresh = set === null ? null : answersOf(set);
      const unsaid1 = openSet(dir, 'plan-open', about);
      if (unsaid1 !== null && answersOf(unsaid1) === null) saidOnce(unsaid1); // killed right after it was saved
      // written, but not ready to build: what gsdt-plan's last look left open, the owner's to say. Only for these very plans (`about`), and only
      // when the review is worked in: before that `prepare` asks about its findings and these together, for gsdt-plan --findings lists both
      const at = chomp(git(top, ['rev-parse', 'HEAD']).stdout), openNow = step === 'replan' ? planOpen(pd, p) : [], refusals = step === 'gaps' && plansWait(pd, p) ? openNo(pd, p) : openNow.filter((x) => x.file === `${p}-${SCREENS_NO}`), refusedNow = refusals.length > 0, faults = reviewIn(top, pd, p) ? openNow.filter((x) => x.file !== `${p}-${SCREENS_NO}`) : [], faultSet = faults.length === 0 ? null : openSet(dir, 'plan-open', about), faultSaid = faultSet === null ? null : answersOf(faultSet);
      // only while the phase is brave: what was settled for one that turned careful since is asked with the rest
      const careful = levelNow() === 'careful', kept = settledFor(review, about), mine = careful ? null : kept;
      // every round of a review by group found nothing: there is nothing to check and nothing to ask, and gsdt-plan only writes down that it is worked in
      const sound = step === 'replan' && openNow.length === 0 && groupReview(pd, p) !== null && roundsRead(readFileSync(`${pd}/${p}-REVIEWS.md`, 'utf8')).state === 'nothing';
      // no planner has applied them: they are dropped, for good, and everything is asked, also when the answers are there
      const settledNow = kept?.items ?? given?.decided ?? [];
      if (careful && settledNow.length > 0 && !settledNow.some((x) => isFile(`${dir}/applied/${x.job}.json`))) {
        // in this order: cut off between any two, the next start comes here again, and the last write is what ends it
        if (set !== null) closeSet(dir, set.id, 'the phase is careful now: all of the findings are asked');
        rmSync(givenFile, { force: true });
        publish(`${dir}/decided/${(settledNow[0] as Item).job}.dropped`, {});
        continue;
      }
      const hand = first !== null && first.hand && first.review === review && first.about === about;
      // the owner said "try again", or what to do differently: the tries before that no longer count
      const again = sets(dir).filter((s) => s.step === `stuck-${step}`).flatMap((s) => { const a = answerOf(dir, s.questions[0]?.id ?? ''); return a !== null && a.choice !== 2 ? [a.at] : []; }).sort().at(-1) ?? '';
      const over = overOf(step === 'approve' ? 'reqs_approved' : 'screens_approved');
      const look = step === 'ui-approve' || step === 'approve' ? openSet(dir, step, aboutHash(pd, over)) : null, looked = look === null ? null : (answersOf(look)?.[0] ?? null);
      // What the owner said is wrong with these very screens, whatever the next step is: it holds until the pictures are others.
      const newest = sets(dir).filter((s) => s.step === 'ui-approve').at(-1), open1 = newest !== undefined && closedWhy(dir, newest.id) === null && goesOn(dir, newest) ? newest : null;
      const heard1 = newest === undefined ? null : answerOf(dir, newest.questions[0]?.id ?? '');
      if (newest !== undefined && heard1?.choice === 0 && closedWhy(dir, newest.id) === null && yesSince(heard1.at)) {
        closeSet(dir, newest.id, 'you said yes to the screens, or waived them, by hand since');
        continue;
      }
      // the joined question is asked at the step ui-agree: its pictures and "stop" are looked at here, not below
      if (newest?.of !== undefined && closedWhy(dir, newest.id) === null && newest.shown !== shownNow()) {
        closeSet(dir, newest.id, 'another sheet was made since it was asked');
        continue;
      }
      // Own words go on to one mend also when a report or the sheet is another one since (`late`): only a yes needs the same pictures.
      const same1 = open1 !== null && open1.shown === shownNow() ? open1 : null, own1 = ownWords(), late = same1 === null && own1 !== null && own1.by === undefined;
      const shownTo = late ? own1.s : same1, said = shownTo === null ? null : answerOf(dir, shownTo.questions[0]?.id ?? ''), wrong = shownTo !== null && said !== null && isNo(shownTo, said) ? { text: shownTo.questions[0]?.text ?? '', words: said.words, at: said.at, id: said.id } : null;
      const both = shownTo?.of !== undefined;
      if (both && said !== null && said.choice > 0 && wrong === null && shownTo?.questions[0]?.options[said.choice - 1]?.records === undefined) {
        closeSet(dir, shownTo.id, 'stopped by the owner');
        if (said.at < begun) continue;
        halt('stopped by the owner before the screens were agreed: start again when you want to look');
      }
      // Their words may name a finding that stands as left on their word. When they say plainly what holds (plainWord), nobody asks: "leave it"
      // changes nothing, "mend it" is written down here and goes the way of the choice. Else code cannot tell "mend it" from "it is fine", so they are
      // asked; the answer goes the way of every other one about a finding (recordLeaves). Before each step, so that a kill between two
      // of these questions, or a first answer that makes another step the next one, loses none. A finding asked about since is settled.
      // Nor is one with a newer answer. "Mend it after all" is a choice too (mendChoices): then nothing is read out of words.
      const more = shownTo === null ? [] : sets(dir).filter((s) => s.step.startsWith(moreOf(shownTo))), noes = (wrong === null ? [] : [shownTo as QuestionSet, ...more]).flatMap((s) => { const a = answerOf(dir, s.questions[0]?.id ?? ''); return a === null || !isNo(s, a) ? [] : [{ s, a, pick: s.questions[0]?.options[a.choice - 1]?.mends }]; });
      const newer = (f: Finding, at: string): boolean => wordsSaid().some((x) => aboutOne(x.f, f) && x.a.at > at);
      const named = noes.filter((x) => x.pick === undefined).flatMap(({ s, a }) => leftNamed(pd, p, a.words).filter((f) => !newer(f, a.at) && !sets(dir).some((y) => y.asked > a.at && y.over?.[0] === `${f.file}#${f.key}`)).map((f) => ({ f, s, a, word: plainWord(a.words, f, alone(f)) })));
      const mend = named.find((x) => x.word === 'mend' && !isFile(plainFile(x.a, x.f)));
      if (mend !== undefined) {
        publish(plainFile(mend.a, mend.f), { set: mend.s.id, answer: mend.a.id, f: mend.f });
        continue; // written into the report as the choice would be
      }
      for (const x of named.filter((y) => y.word === 'leave')) if (!saidLeft.has(`${x.a.id} ${x.f.key}`)) saidLeft.add(`${x.a.id} ${x.f.key}`), say(`• you leave ${x.f.key} as it is, again: nothing is asked about it`);
      const { f: name, a: nameIn } = named.find((x) => x.word !== 'leave') ?? {};
      if (name !== undefined && nameIn !== undefined) {
        const from = nameIn.id, before = wordOn(pd, name);
        save(`job-left-${createHash('sha256').update(`${from}#${name.file}#${name.key}`).digest('hex').slice(0, 12)}`, [{ text: `Your words about the screens name ${name.key}, and you left it as it is before. You said first: "${before}". And now: "${nameIn.words.replace(/\s+/g, ' ')}". What holds now?`, options: [{ label: 'Leave it, as you said', effect: 'your first word stays; the rest of what you said is done', records: `leave:${name.key}` }, { label: 'Mend it after all', effect: 'your "leave it" goes away, and a job does what you said' }], recommended: leansLeave(nameIn.words, name) ? 1 : 2, shows: name.text }], overFinding(name));
        continue; // the next one, or asked below with the questions of the jobs
      }
      if (answers() !== heard) continue; // an answer that is not written down yet: what is left is looked at after that
      // one answer picks one finding: the others that are left are offered once more, so that one mend can take them all
      const asked1 = more.at(-1), stale = asked1 !== undefined && answerOf(dir, asked1.questions[0]?.id ?? '') === null && (closedWhy(dir, asked1.id) !== null || !goesOn(dir, asked1)), pick = noes.at(-1);
      if (pick?.pick !== undefined && (pick.s.id === (asked1 ?? shownTo)?.id || stale)) {
        const rest = leftNamed(pd, p).filter((f) => !newer(f, pick.a.at));
        if (stale) closeSet(dir, asked1.id, 'what it showed changed since it was asked');
        if (rest.length > 0) {
          const over = rest.map((f) => `${f.file}#${f.key}`);
          save(`${moreOf(shownTo as QuestionSet)}${more.length + 1}`, [{ text: `You said: "${pick.a.words}". Before the work starts: is another one to be mended too? All of them go into one round.\n${leftWords([], leftLines())}`, options: [{ label: 'No, that is all', effect: 'the work starts; these stay as they are' }, ...mendChoices(rest)], recommended: 1 }], over, undefined, undefined, aboutHash(pd, over, {}, Object.fromEntries(rest.map((f, i) => [over[i] as string, f.text]))));
          continue;
        }
      }
      // every finding they picked is left again by a newer answer: nothing is to be mended. That is no yes: they are asked anew
      // Nor is anything in words that only leave it again. That is kept for good: once its line is gone, nobody could read it out of them
      if (wrong !== null) for (const { a, pick: one } of noes) if (one === undefined && !leavesOnly(a) && onlyLeaves(a.words, leftNamed(pd, p, a.words).map((f) => ({ f, alone: alone(f) })))) publish(`${dir}/plain/${a.id}-leaves.json`, {});
      if (wrong !== null && noes.every((x) => leavesOnly(x.a) || (x.pick !== undefined && wordsSaid().some((y) => y.left && aboutOne(y.f, x.pick as Finding) && y.a.at > x.a.at)))) {
        if (both && step === 'ui-agree') bothAgain(''); // first the new one, as below
        closeSet(dir, (shownTo as QuestionSet).id, 'your newer answer leaves it as it is');
        continue;
      }
      // the owner's last words about this step are new work: the tries before them count no more, also when they are asked again since
      const heardAt = sets(dir).filter((s) => (s.step === step && (step === 'ui-approve' || step === 'approve')) || (step === 'ui-agree' && s.of !== undefined)).flatMap((s) => { const a = answerOf(dir, s.questions[0]?.id ?? ''); return a !== null && isNo(s, a) ? [a.at] : []; }).concat(step === 'replan' || step === 'gaps' ? nos().map((x) => x.at) : []).sort().at(-1) ?? '';
      // "stop" is no word about the work: after it the same question comes again
      const word = sets(dir).flatMap((s) => s.questions.flatMap((q) => { const a = answerOf(dir, q.id); return a === null || (s.step.startsWith('stuck-') && a.choice === 2) ? [] : [a.at]; })).sort().at(-1) ?? '';
      const ran = records().filter((r) => r.limitUntil === 0 && r.how !== 'moved'), { recs, tries, loop, rounds } = triesOf(ran, step, [again, heardAt].sort().at(-1) as string, word);
      let same = 0;
      for (const r of recs) same = r.moved || r.started < (faultSet?.asked ?? '') ? 0 : same + 1; // with new faults in it the plan is another one since
      // what gsdt-reqs approve would refuse goes to a job, before the owner is asked
      const refused = step === 'approve' && sheetReady() ? refusal() : '';
      if (step === 'ui-approve' && look !== null && look.shown !== shownNow()) {
        closeSet(dir, look.id, 'another sheet was made since it was asked');
        continue;
      }
      const d = decide({ step, review, asked: set !== null, answered: given !== null || fresh !== null || mine?.open === 0 || sound, handBefore: hand, same, unsaid: recs.length - 1 - recs.findLastIndex((r) => r.moved || !unsaid(r.said)), nothing: nothingAsked(recs), tries, loop, rounds,
        blocked: recs.at(-1)?.result === 'blocked' && recs.at(-1)?.moved === false, denied: recs.at(-1)?.denied !== undefined, until: confGet(main, 'foreman_until'), saidNo: (look !== null && looked !== null && isNo(look, looked)) || refused !== '' || (both && wrong !== null) || (step === 'ui-approve' || (step === 'ui-agree' && built()) ? (own1 !== null && own1.by === undefined) || toMend().some((x) => x.by === undefined) : false), sheetReady: step === 'approve' && sheetReady(), built: built(), refused: refusedNow, ...(faults.length === 0 ? {} : { faults: faultSet === null ? 'new' : faultSaid === null ? 'asked' : 'answered' }) });
      roundsNotNeeded();
      const open = sets(dir).find((s) => (s.step.startsWith('job-') || s.of !== undefined) && goesOn(dir, s) && closedWhy(dir, s.id) === null && s.questions.some((q) => answerOf(dir, q.id) === null));
      if (open !== undefined || d.do === 'wait') { // before "ready to finish": a late job may close its step and still ask
        if (!(await owner((open ?? faultSet ?? set) as QuestionSet))) return 3;
        continue;
      }
      if (answers() !== heard) continue; // said meanwhile: written down before the next step, or the end. No question of a job is open here
      // the rounds of mending a gap are used: one question, and no job before the answer
      const spent = gapsSpent(step);
      if (spent !== null) {
        if (!(await owner(save(`job-gap-rounds-${sets(dir).filter((s) => s.step.startsWith(GAP_SET)).length + 1}`, [spent], [`${p}-VERIFICATION.md`])))) return 3;
        continue;
      }
      // before any end, and so before any merge: what the owner said is wrong with a point the foreman settled
      const back = openBack();
      if (back !== null) {
        const asked = sets(dir).find((s) => s.step === `back-${back.id}`) ?? save(`back-${back.id}`, back.items.map((x) => ({ ...x.question, text: backText(x) })), []);
        // one question for each point, in the order of the record: by job and finding, never by its words
        const said = (x: Item): Answer | null => { const q = asked.questions[back.items.indexOf(x)]; return q === undefined ? null : answerOf(dir, q.id); };
        if (closedWhy(dir, asked.id) !== null) {
          closeBack(back.id);
          continue;
        }
        if (asked.questions.some((q) => answerOf(dir, q.id) === null)) {
          if (!(await owner(asked))) return 3;
          continue;
        }
        for (const x of back.items) if (keptAsIs(x, said(x)?.choice ?? 0)) settle(x, { words: said(x)?.words });
        const other = back.items.filter((x) => !isFile(`${dir}/settled/${keyOf(x)}.json`));
        const tried = records().filter((r) => r.back === asked.id && r.limitUntil === 0), done = tried.find((r) => r.result === 'moved_on');
        if (other.length === 0 || done !== undefined) {
          // a job that changed nothing leaves the point on the list, with the words: the owner reads that at the next finish question
          for (const x of other) if (done?.wrote === true) settle(x, { words: said(x)?.words, job: done.id });
            else publish(`${dir}/unchanged/${keyOf(x)}@${asked.id}.json`, { words: said(x)?.words, at: said(x)?.at });
          closeSet(dir, asked.id, 'used');
          closeBack(back.id);
          continue;
        }
        if (tried.filter((r) => r.started > begun).length >= LIMITS.same) halt(`what you said about ${other.map((x) => x.id).join(', ')} is not done after ${LIMITS.same} tries: ${tried.at(-1)?.said || 'no words'}. Nothing is merged`);
        const lines = other.map((x) => {
          const a = said(x) as Answer, o = x.question.options[a.choice - 1];
          return `- ${a.id}: ${x.question.text} (finding ${x.id}: ${notOwner(x.name)})\n  What the foreman had done: ${didWords(x)}\n  The owner's answer: ${o === undefined ? a.words : `${o.label} (${o.effect})`}`;
        });
        const more = sets(dir).filter((s) => s.step.startsWith('job-') && s.asked > asked.asked).flatMap((s) => s.questions).flatMap((q) => { const a = answerOf(dir, q.id); return a === null ? [] : [`- ${a.id}: ${q.text}\n  The owner's answer: ${a.words}`]; });
        const builds = browses('mend', built());
        await job('mend', 'back', { cmd: 'claude', args: [...claude(confGet(main, 'foreman_model'), settings), '--json-schema', JSON.stringify(FORM)], env, input: prompt('mend', [...lines, ...more], check !== undefined && builds ? check.cmd : '', [], true), ...(check !== undefined && builds ? { check } : {}) }, '', '', undefined, undefined, undefined, asked.id);
        continue;
      }
      if (d.do === 'stop') {
        say(`■ ${d.why}`);
        report();
        return step === '' ? 1 : 0;
      }
      if (d.do === 'ask') {
        if (!clean(pd)) halt(`the plan of phase ${n} is not ready to build, and there are changes in ${path.relative(top, pd)} that are not committed: commit or undo them, then start again`);
        const two = twice(faults);
        if (two !== '') halt(`two open faults of the plan have the number ${two}, and the planner takes one answer for each: give one another number in the plan, commit it, then start again`);
        // saved with what was read above: about one plan, whatever comes meanwhile
        if (aboutHash(pd) !== about || chomp(git(top, ['rev-parse', 'HEAD']).stdout) !== at) continue;
        const s = save('plan-open', openAsks(n, faults), undefined, undefined, at, about);
        saidOnce(s);
        if (answersOf(s) === null && !(await owner(s))) return 3;
        continue;
      }
      // The code changed after its review: it is reviewed again before the owner is asked for a yes to it. A question that is open goes on
      if ((d.do === 'finish' && !sets(dir).some((s) => s.step === 'finish' && closedWhy(dir, s.id) === null && s.commit === at)) || (d.do === 'approve' && step === 'ui-approve' && look === null && lateFiles(main, top, pd, p).left.length === 0) || (d.do === 'job' && step === 'ui-agree' && built() && shownTo === null)
        || (d.do === 'job' && step === 'code-review' && lateFiles(main, top, pd, p).review.length > 0)) { // flow-next asks for it: the same commit, so it is one review and never two
        if (reviewAgain(d.do !== 'finish')) continue;
      }
      if (d.do === 'finish') {
        const r = await finishStep(d.why, begun);
        if (r !== null) return r;
        continue;
      }
      if (d.do === 'stuck') {
        // a circle in which each round changed the code: another try is the better pick until one was made, whatever step it stopped at
        const circle = rounds > 0 && d.why.startsWith(`${rounds} rounds`), nth = sets(dir).filter((s) => s.step.startsWith('stuck-') && / rounds of the same jobs /.test(s.questions[0]?.text ?? '') && ![undefined, 2].includes(answerOf(dir, s.questions[0]?.id ?? '')?.choice)).length + 1;
        const q = openSet(dir, `stuck-${step}`, about) ?? save(`stuck-${step}`, [{ text: `Phase ${n} is stuck at ${step}: ${d.why}.${circle && nth > 1 ? ` This is stop ${nth} of this kind: another try brought no end to it.` : ''} Last words: ${ran.at(-1)?.said || 'none'}.${deniedWords(recs.at(-1))} Try again?`, options: [{ label: 'Try again', effect: 'the tries start from zero' }, { label: 'Stop', effect: 'the foreman ends; the work stays in the worktree. Or say in your words what to do differently: the next try gets them' }], recommended: (circle ? nth === 1 : worthATry(ran.filter((r) => r.step === step))) ? 1 : 2 }]);
        const a = answersOf(q);
        if (a === null) {
          if (!(await owner(q))) return 3;
          continue;
        }
        closeSet(dir, q.id, 'used'); // "again" counts from its answer, not from here: a crash before this line asks nothing twice
        if ((a[0] as Answer).choice === 2) halt(`stopped by the owner at ${step}: ${(a[0] as Answer).words}`);
        continue;
      }
      if (d.do === 'approve') {
        if (look !== null && looked !== null && looked.choice > 0 && look.questions[0]?.options[looked.choice - 1]?.label === ONE_MORE) {
          closeSet(dir, look.id, 'used'); // the count of the late reviews starts at this answer. Killed here: asked again
          if (!reviewAgain(true)) halt(`one more review cannot start: commit or undo what is changed in ${path.relative(top, pd)}, then start again`);
          continue;
        }
        // "stop" is the choice that writes nothing down
        if (look !== null && looked !== null && looked.choice > 0 && look.questions[0]?.options[looked.choice - 1]?.records === undefined) {
          closeSet(dir, look.id, 'stopped by the owner'); // the next start asks again; and this one, when "stop" was said to the one before
          if (looked.at < begun) continue;
          halt(`stopped by the owner before the ${step === 'approve' ? 'requirements' : 'screens'} were agreed: start again when you want to look`);
        }
        if (looked !== null) halt(`your yes to the ${step === 'approve' ? 'requirements' : 'screens'} could not be written down`); // recordYes has said why, or took it
        if (!(await owner(look ?? (step === 'approve' ? askReqs(over) : askScreens(over, uiNewSinceYes(pd, p).length > 0 ? ownUnmended() : unmended()))))) return 3;
        continue;
      }
      const last = recs.at(-1);
      if (d.do === 'mend' && look !== null && looked !== null && last?.kind === 'mend' && last.result === 'moved_on' && !last.moved) {
        const next = askScreens(over, `${saidBefore(look)}You said: "${looked.words}". The job changed nothing: ${last.said}`); // first the new one: killed in between, it is the newest
        closeSet(dir, look.id, 'the job found nothing to change');
        if (!(await owner(next))) return 3;
        continue;
      }
      if (d.do === 'mend' && both && wrong !== null && last?.kind === 'mend' && last.result === 'moved_on' && !last.moved) {
        bothAgain(`You said: "${wrong.words}". The job changed nothing: ${last.said}\n\n`); // first the new one: killed in between, it is the newest
        closeSet(dir, (shownTo as QuestionSet).id, 'the job found nothing to change');
        continue;
      }
      if (d.do === 'review') {
        await reviewJob(env, secrets, step, f.stdout);
        continue;
      }
      if (step === 'gap-review' && program?.[1] === 'gsdt-reqs') {
        await gapJob(env, secrets, step);
        continue;
      }
      // the answers go with the job, and stay its answers while its own changes move the plan
      const now = given ?? (review === '' || (fresh === null && mine?.open !== 0 && !sound) ? null : { set: set?.id ?? '', review, about, chain: [about], answers: fresh ?? [], folded: false, ...(mine === null ? {} : { decided: mine.items }) });
      if (given === null && now !== null) write(givenFile, now);
      const kind = d.do === 'prepare' || d.do === 'mend' ? d.do : step === 'execute' && now !== null && !now.folded ? 'replan' : step;
      const chain = now?.chain ?? [about];
      // the owner's own words when this step was stuck
      const stuck = sets(dir).filter((s) => s.step === `stuck-${step}` && chain.includes(s.about)).flatMap((s) => s.questions.map((q) => ({ s, q, a: answerOf(dir, q.id) }))).filter(({ a }) => a?.choice === 0);
      const state = new Map(sets(dir).map((s) => [s.id, aboutSet(s)])); // looked at once: the job starts only while it is still so
      const asked = sets(dir).filter((s) => s.step.startsWith('job-') && !s.step.startsWith('job-more-') && holds(s, chain, state.get(s.id) ?? '')).flatMap((s) => s.questions.map((q) => ({ s, q, a: answerOf(dir, q.id) })));
      // of two answers about one finding only the last word goes to a job; one picked at the screens goes while the finding stands there as it was read
      const words = wordsSaid(), picked = words.filter((x) => x.pick && standsOpen(x.f) && !words.some((y) => aboutOne(y.f, x.f) && y.a.at > x.a.at));
      const extra = asked.filter((x) => leaveOf(x.q) === '' || !asked.some((y) => leaveOf(y.q) !== '' && y.s.over?.join() === x.s.over?.join() && (y.a?.at ?? '') > (x.a?.at ?? '')) && !picked.some((y) => y.over === x.s.over?.[0] && y.a.at > (x.a?.at ?? ''))).concat(stuck);
      handed = [...new Set(extra.filter(({ a, s }) => a !== null && s.over !== undefined).map(({ s }) => s.id))];
      const hold = sets(dir).filter((s) => handed.includes(s.id) || (looked !== null && s.id === look?.id) || (wrong !== null && s.id === shownTo?.id)).map((s) => ({ pd: s.pd, ...(s.over === undefined ? {} : { over: s.over }), about: state.get(s.id) ?? '' })).concat(picked.map((x) => ({ pd, over: [x.over], about: aboutHash(pd, [x.over], {}, { [x.over]: x.f.text }) })));
      const told = [...[...(now?.answers ?? []), ...(faultSaid ?? [])].map((a) => ({ a, q: sets(dir).flatMap((s) => s.questions).find((q) => q.id === a.id) })), ...extra].flatMap(({ a, q }) => (a === null ? [] : [`- ${a.id}: ${(q?.text ?? '').replace(QUOTED, '')}${q === undefined || leaveOf(q) === '' ? '' : ` (${leaveOf(q)})`}\n  The owner's answer: ${a.words}${aboutWords(q, a)}${notWritten(a.id)}`])).concat(wrong !== null && isLate(step, built()) && (said?.choice === 0 || picked.some((x) => x.a.id === wrong.id)) ? [`- ${wrong.id}: the screens. What the owner said is wrong with them: ${wrong.words}${late ? SINCE : ''}${both ? `\n  That was the answer to this:\n${wrong.text}\n  Their words may be about the changed words of the screens: then mend ${p}-UI-SPEC.md too.` : late || !wrong.text.startsWith('The screens of phase') ? `\n  That was the answer to this: ${late ? wrong.text : wrong.text.split('\n\nThe screens of phase')[0]}` : ''}`] : []).concat(picked.map((x) => `- ${x.a.id}: ${x.f.file}, left as it is before. The owner's answer now: ${x.words}\n  The finding: ${x.f.text.replace(/\n/g, '\n  ')}`)).concat(!isLate(step, built()) ? [] : noes.filter((x) => x.a.choice === 0 && x.a.id !== wrong?.id).map((x) => `- ${x.a.id}: the screens. What the owner said too: ${x.a.words}${late ? SINCE : ''}\n  That was the answer to this: ${x.s.questions[0]?.text ?? ''}`)).concat(!['replan', 'gaps'].includes(kind) ? [] : refusals.map((x) => `- ${x.id}: what the plan changes in the agreed screens was refused. Take that change back, or do it as these words say: ${x.text}`)).concat(step !== 'approve' ? [] : [...(looked?.choice === 0 ? [`- ${looked.id}: the requirements. What the owner wants changed before their yes: ${looked.words}`] : []), ...(refused === '' ? [] : [`- before the owner is asked: gsdt-reqs approve would refuse these requirements. Mend this: ${refused}`])]);
      if (kind === 'replan' && planner !== null) {
        const record = `${dir}/plan-${Date.now()}.json`, model = confGet(main, 'foreman_model');
        const known = Object.keys(findingsOf(env).ids), old = faults.length > 0 || refusedNow;
        // of a review that is folded in already nothing goes to the planner a second time
        const mineAsked = [...(old ? [] : (now?.answers ?? [])), ...(faultSaid ?? [])].flatMap((a) => sets(dir).flatMap((s) => s.questions).filter((q) => q.id === a.id).map((q) => ({ q, a })));
        const later: Later[] = [], lines: string[] = [];
        let ask: QuestionSet | null = null;
        for (const { a } of stuck) {
          if (a === null || (old && a.at < (faultSet?.asked ?? ''))) continue;
          const l: Later = { words: a.words };
          later.push(l);
          for (const id of namedNo(mineAsked, later)?.ids ?? []) {
            // the owner said no to it before, and names it now: only they can say whether the no still holds
            const step = `left-${a.id}-${id}`, said = sets(dir).filter((s) => s.step === step).flatMap((s) => answerOf(dir, s.questions[0]?.id ?? '') ?? []);
            const clear = said.find((x) => x.choice > 0);
            if (clear === undefined) {
              const open = openSet(dir, step, about);
              ask ??= open !== null && answersOf(open) === null ? open : save(step, [{ text: `You left ${id} out of the plan, and now you said: "${a.words}". Does ${id} go in?${said.length > 0 ? ' Please answer 1 or 2: words alone cannot settle this one.' : ''}`, findings: [id], options: [{ label: `Keep ${id} out`, effect: 'your first answer stays', leaves_out: [id] }, { label: `Take ${id} in`, effect: 'the plan does it, the way you say' }], recommended: 1 }]);
              continue;
            }
            l.takes = [...(l.takes ?? []), ...(clear.choice === 2 ? [id] : [])];
            for (const x of said) if (x.choice === 0) l.words += ` (${id}: ${x.words})`;
            lines.push(`• ${id} ${clear.choice === 2 ? 'goes into the plan after all' : 'stays out of the plan'}, as you said: ${a.words}`);
          }
        }
        if (ask !== null) {
          if (!(await owner(ask))) return 3;
          continue;
        }
        for (const x of lines) say(x);
        if (known.length === 0 && later.length > 0) halt('gsdt-plan takes your words only by finding, and this review has none: change the plan by hand, commit it, then start again');
        const foremans = old ? [] : (now?.decided ?? []).filter((d) => known.includes(d.id)), named = (id: string): boolean => later.some((l) => new RegExp(`\\b${id}\\b`, 'i').test(l.words));
        // words that name no finding go to those the owner was asked about, and always by themselves too (--said): a group with
        // none of those hears them. What the foreman settled is taken back only by words that name the finding
        const theirs = known.filter((id) => named(id) || !foremans.some((d) => d.id === id)), spoken = planWords(mineAsked, later, theirs);
        const loose = later.filter((l) => !known.some((id) => new RegExp(`\\b${id}\\b`, 'i').test(l.words))).flatMap((l) => ['--said', l.words.replace(/\s+/g, ' ')]);
        const its = foremans.filter((d) => !spoken.some((x) => x.startsWith(`${d.id}: `))).flatMap((d) => [FLAG[d.route], `${d.id}: ${didWords(d)}`]);
        // what gsdt-plan writes down itself: the review by its commit from before the job
        const sha = savedBy(top, `${pd}/${p}-REVIEWS.md`), said = spoken.flatMap((x, i): Said[] => { const m = /^(F\d+): (.*)$/s.exec(x); return m === null || spoken[i - 1] !== '--decline' || sha === '' ? [] : [{ sha, id: m[1]!, words: m[2]! }]; });
        const [cmd, args] = selfArgv('plan', [...planner, ...spoken, ...its, ...loose, ...(model === '' ? [] : ['--model', model]), '--record', record]);
        await job(kind, step, { cmd, args, env: { ...env, GSDT_CLAUDE_SETTINGS: readSettings }, input: '', decided: along(foremans, foremans.filter((d) => its.includes(`${d.id}: ${didWords(d)}`))) }, record, about, undefined, said);
        continue;
      }
      // two readers and their mends, by the program; or the owner's word to what it asks about the agreed screens
      if (kind === 'last-look') {
        const holes = toAsk(lastLeft(pd, p).left), word: string[] = [];
        if (holes.length > 0) {
          const id = holes.map((x) => x.id).join(' and '), told = sets(dir).filter((s) => s.step === step && s.about === about).flatMap((s) => s.questions.flatMap((q) => answerOf(dir, q.id) ?? [])), clear = told.find((x) => x.choice === 1 || x.choice === 2);
          if (clear === undefined) {
            const open = openSet(dir, step, about), more = holes.length > 1;
            if (!(await owner(open !== null && answersOf(open) === null ? open : save(step, [{ text: `Before the build, the last look at the plans found ${more ? `${holes.length} things` : 'one thing'} that only a change of your agreed screens would mend. ${holes.map((x) => `${x.id}: without it a person loses this: ${x.screen?.lost}. The smallest change: ${x.screen?.change}.`).join(' ')} Do we add ${more ? 'them' : 'it'}?${told.length > 0 ? ' Please answer 1 or 2: words alone cannot settle this one.' : ''}`, findings: [], options: [{ label: 'Add it', effect: `the plan gets ${more ? 'these changes' : 'this change'}, and you see the new words of the screens before the build`, leaves_out: [] }, { label: 'Build it as it is', effect: `${id} stays open: it stands in the list before the merge, for you to check by hand`, leaves_out: [] }], recommended: 1 }])))) return 3;
            continue;
          }
          const words = [clear.words, ...told.filter((x) => x.choice === 0).map((x) => x.words)].filter((x) => x.trim() !== '').join(' ').replace(/\s+/g, ' ') || (clear.choice === 1 ? 'add it' : 'build it as it is');
          let add = clear.choice === 1, its = words;
          // the program could not add it here, and the same answer would end the same way: the owner is asked what then
          const was = recs.at(-1);
          if (add && was?.kind === 'last-look' && was.result === 'failed' && was.said.includes(NOT_ADDED)) {
            const s1 = sets(dir).filter((s) => s.step === 'last-look-as-is' && s.about === about && closedWhy(dir, s.id) === null).at(-1), a1 = s1 === undefined ? undefined : answerOf(dir, (s1.questions[0] as { id: string }).id) ?? undefined;
            if (s1 === undefined || a1 === undefined || a1.choice === 0) {
              if (!(await owner(s1 !== undefined && a1 === undefined ? s1 : save('last-look-as-is', [{ text: `You said to add ${id}, and it could not be added: the program cannot mend the plans here (they are not kept as data on this computer, or its planner did not make the change). ${holes.map((x) => `${x.id}: without it a person loses this: ${x.screen?.lost}. The smallest change: ${x.screen?.change}.`).join(' ')} What now?${a1 === undefined ? '' : ` You said: "${a1.words}". Please answer 1 or 2: words alone cannot settle this one.`}`, findings: [], options: [{ label: 'Build it as it is', effect: `${id} stays open: it stands in the list before the merge, for you to check by hand`, leaves_out: [] }, { label: 'Stop here', effect: `nothing is built. You change the plan and the UI-SPEC by hand; ${NEW_REVIEW}`, leaves_out: [] }], recommended: 1 }])))) return 3;
              continue;
            }
            if (a1.choice === 2) {
              closeSet(dir, (s1 as QuestionSet).id, 'used'); // the next start asks again
              halt(`you said stop before the build, because ${id} in ${p}-LAST-LOOK.md could not be added. ${HAND_WORDS}`);
            }
            [add, its] = [false, a1.words.replace(/\s+/g, ' ').trim() || 'build it as it is'];
          }
          for (const x of holes) word.push(add ? '--add' : '--as-is', `${x.id}: ${its}`);
        }
        const record = `${dir}/plan-${Date.now()}.json`, model = confGet(main, 'foreman_model');
        const [cmd, args] = selfArgv('plan', [...(planner ?? [n, '--last-look']), ...word, ...(model === '' ? [] : ['--model', model]), '--record', record]);
        await job(kind, step, { cmd, args, env: { ...env, GSDT_CLAUDE_SETTINGS: readSettings }, input: '' }, record, about);
        continue;
      }
      if (kind === 'plan' && planner !== null) {
        const record = `${dir}/plan-${Date.now()}.json`, model = confGet(main, 'foreman_model');
        const [cmd, args] = selfArgv('plan', [...planner, ...(model === '' ? [] : ['--model', model]), '--record', record]);
        await job(kind, step, { cmd, args, env: { ...env, GSDT_CLAUDE_SETTINGS: readSettings }, input: '' }, record, about);
        continue;
      }
      const builds = browses(kind, built()); // may ask for the browser checks
      const brave = kind === 'prepare' && levelNow() === 'brave' && isFile(`${pd}/${p}-REVIEWS.md`);
      let ids = '', findings: Record<string, string> | undefined;
      let severity: Record<string, string> = {};
      const parts: Record<string, string[]> = {};
      // brave needs the findings by id with either planner
      if (kind === 'prepare' && (planner !== null || brave)) {
        const list = planner !== null ? findingsOf(env) : reviewList();
        severity = list.severity;
        for (const id of unreadIds()) severity[id] = UNREAD;
        // code read findings in these parts, so only the words around them are open
        if (brave && groupReview(pd, p) !== null) for (const x of darkRests(readFileSync(reviewFile, 'utf8'))) [severity[x.id], parts[x.id]] = [PART, x.rest];
        ids = `\n\nThe findings have ids${planner !== null ? ` (gsdt-plan ${n} --findings)` : ''}:\n${list.text}\nName in "findings" of each question the ids it is about, and in "leaves_out" of an option the ids this choice leaves out of the plan. Each id belongs to one question, a wrong finding too: the recommended option leaves it out.`;
        if (brave) ids += BRAVE_WORDS;
        if (Object.keys(parts).length > 0) ids += partWords(Object.keys(parts));
        findings = list.ids;
      }
      // brave builds it, and the list before the merge names it; careful asks once
      if (kind === 'execute' && levelNow() === 'careful' && builtPlans(pd, p).done === 0) {
        const { look, unsure } = lastLookSaid(pd, p), duties = lastLeft(pd, p).left.filter((x) => x.screen === undefined), more = duties.length > 1;
        const none = look === 'skipped' ? `nobody could look: ${NOT_KEPT}` : unsure === 'not looked at' ? unsureWords(unsure) : '';
        const go = (none === '' ? null : await beforeBuild('last-look-none', `The last look before the build did not hold all plans of phase ${n} beside each other: ${none}. So it is not known whether two plans contradict each other. Do we build now?`, { label: 'Build it without that look', effect: 'that nobody looked stands in the list before the merge' }, 'nobody looked at all plans together'))
          ?? (duties.length === 0 ? null : await beforeBuild('last-look-left', `The last look at all plans found ${more ? `${duties.length} clashes` : 'a clash'} that its mends did not surely close. ${duties.map((x) => `${x.id}, plan ${x.plan}: ${x.what} ${x.test === '' ? `No test can show it, a person looks: ${x.hand}` : `The test for it: ${x.test}`}.`).join(' ')} Do we build now?`, { label: 'Build it with the test', effect: 'the plan has it as a must: the test is written first and has to go green; what no test shows stands in the list before the merge' }, `of ${duties.map((x) => x.id).join(', ')} in ${p}-LAST-LOOK.md`));
        if (go === 'ends') return 3;
        if (go === 'again') continue;
        if (unsure === 'not known') say(`• the last look before the build: ${unsureWords(unsure)}. It is built; that stands in the list before the merge`);
      }
      if (kind === 'execute') tellHoles();
      const no = recs.at(-1)?.refused ?? '';
      if (no !== '') ids += `\n\nThe questions of the last try were not taken, and the owner did not see them: ${no}`;
      const points = kind !== 'replan' ? [] : (now?.decided ?? []).map((d) => `- ${d.id}: ${didWords(d)} (the finding: ${notOwner(d.name)})`);
      await job(kind, step, { holds: hold, decided: kind === 'replan' ? along(now?.decided ?? [], now?.decided ?? []) : {}, cmd: 'claude', args: [...claude(confGet(main, 'foreman_model'), kind === 'prepare' ? readSettings : settings), '--json-schema', JSON.stringify(brave ? BRAVE_FORM : FORM)], env, input: prompt(kind, told, check !== undefined && builds ? check.cmd : '', points) + ids + againWords(ran.filter((r) => r.step === step), again) + (kind === 'execute' ? buildWords(p, minutes('foreman_job_minutes', main, 150)) : '') + gapWords(kind) + (kind === 'execute' && wave !== '' ? `\n\nOnly wave ${wave} is built now: /gsd-execute-phase ${n} --wave ${wave}. The plans after it wait for a mend: end when the plans of this wave have their SUMMARY.` : ''), ...(check !== undefined && builds ? { check } : {}) }, '', about, findings, undefined, brave ? { review, severity, parts } : undefined);
    }
  }

  /** "Build it, or stop here?", asked once; null = the owner said build it */
  async function beforeBuild(step: string, text: string, build: { label: string; effect: string }, why: string): Promise<'ends' | 'again' | null> {
    const put = sets(dir).filter((s) => s.step === step && closedWhy(dir, s.id) === null).at(-1), told = (put?.questions ?? []).flatMap((q) => answerOf(dir, q.id) ?? []).at(-1);
    if (told?.choice === 1) return null;
    if (put !== undefined && told?.choice === 2) {
      closeSet(dir, put.id, 'used'); // the next start asks again
      halt(`you said stop before the build, because ${why}. ${HAND_WORDS}`);
    }
    return (await owner(put !== undefined && told === undefined ? put : save(step, [{ text: `${text}${told === undefined ? '' : ` You said: "${told.words}". Please answer 1 or 2: words alone cannot settle this one.`}`, findings: [], options: [{ ...build, leaves_out: [] }, { label: 'Stop here', effect: `nothing is built. You may change the plan by hand; ${NEW_REVIEW}`, leaves_out: [] }], recommended: 1 }]))) ? 'again' : 'ends';
  }

  /** What the plan left as the agreed screens say (leftAsAgreed). It is told where the owner is spoken to anyway, and nothing waits for it. */
  function holes(): string[] {
    const { bad, items } = leftAsAgreed(pd, p);
    return bad ? [`${p}-PLAN-LEDGER.md cannot be read: what the plan left is not shown`] : items.map((x) => `${x.id}: ${notOwner(x.text)}`);
  }
  function tellHoles(): void {
    if (!built() && holes().length > 0) say(`\nFound while planning, and left as the agreed screens say. It needs no answer; to have one added, name it in your next answer about the plan or the screens:\n${holes().map((x) => `- ${x}`).join('\n')}`);
  }

  /** the summary and the praise of each round that found nothing */
  function praised(): string[] {
    const f = `${pd}/${p}-REVIEWS.md`;
    return !isFile(f) || groupReview(pd, p) === null ? [] : readRounds(readFileSync(f, 'utf8')).filter((x) => x.aside !== '').map((x) => `  - ${x.part}: ${notOwner(x.aside).replace(/[\x00-\x1f\x7f]+/g, ' ')}`).map((x) => (x.length > 1200 ? `${x.slice(0, 1150)}… (goes on in ${p}-REVIEWS.md)` : x));
  }
  /** what the foreman settled and put into a plan, and the owner has not decided since */
  function listed(): Item[] { return applied().filter((x) => !isFile(`${dir}/settled/${keyOf(x)}.json`)); }
  function applied(): Item[] {
    const all = existsSync(`${dir}/decided`) ? readdirSync(`${dir}/decided`).filter((x) => x.endsWith('.json')).sort().flatMap((x) => readJson<Settled>(`${dir}/decided/${x}`) ?? []) : [];
    return all.flatMap((x) => {
      const note = readJson<{ ids?: string[]; no?: Record<string, string>; /** the planner's answers to what a job saw no concern in */ rests?: Record<string, string> }>(`${dir}/applied/${x.job}.json`);
      // as it was really done: what the planner refused changed nothing
      // a point the owner decided themselves before the replan did not go as the foreman's: it is not the foreman's to list
      return note === null ? [] : x.items.filter((d) => note.ids?.includes(d.id) !== false).map((d): Item => (d.route === 'rest' ? { ...d, ...(note.rests?.[d.id] === undefined ? {} : { planner: note.rests[d.id] as string }) } : note.no?.[d.id] === undefined ? d : { ...d, route: 'skip', planner: note.no[d.id] as string }));
    });
  }
  /** what a job changed after the owner's answer: it wrote something, only the owner can say whether it is the right thing */
  function changedAfter(): string[] {
    return applied().flatMap((x) => {
      const s = readJson<{ words?: string; job?: string }>(`${dir}/settled/${keyOf(x)}.json`);
      return s?.job === undefined ? [] : [`  - ${x.id} (${notOwner(x.name)}): you said "${s.words ?? ''}"`];
    });
  }
  function reviewFiles(): string[] { return [`${pd}/${p}-REVIEW-FIX.md`, `${pd}/${p}-REVIEW.md`]; }
  /** Take the review that did not see the newest code away: gsdt-flow-next asks for a new one, with its fixes, as for the first; git keeps
      the old one. Killed at any place there is no review, and never an old one that looks like a pass. false = it saw the code, or
      it came again LIMITS.same times since the owner last spoke: then they are asked, and the proof says that it is old. */
  function reviewAgain(fixed: boolean): boolean {
    const review = `${pd}/${p}-REVIEW.md`, ledger = `${pd}/${p}${FINDINGS_SUFFIX}`;
    const code = codeAfterReview(main, top, pd, p, fixed), late = lateFiles(main, top, pd, p), gone = leftByOwner(top, pd, p), files = reviewFiles().filter(isFile);
    if (late.bare.length > 0) halt(`there ${late.bare.length === 1 ? 'is a file' : 'are files'} that git does not know: ${allOf(late.bare)}. Commit ${late.bare.length === 1 ? 'it or take it' : 'each or take it'} out, then start again`);
    // the same list as the flow's (src/late.ts), without what the owner let go
    const product = [...new Set([...code.product, ...late.review, ...late.left])].filter((x) => !gone.includes(x)).sort(), all = [...new Set([...code.all, ...product])].filter((x) => !gone.includes(x)).sort();
    if (product.length === 0 || !files.every(clean)) return false;
    const spoke = sets(dir).filter((s) => /^(ui-approve|ui-agree|finish$|back-)/.test(s.step)).flatMap((s) => s.questions.flatMap((q) => answerOf(dir, q.id)?.at ?? [])).sort().at(-1) ?? '';
    const before = lateReviews().filter((x) => x.at > spoke).length, names = `${product.slice(0, 6).join(', ')}${product.length > 6 ? ` and ${product.length - 6} more` : ''}`;
    if (before >= LIMITS.same) return false;
    publish(`${dir}/late-reviews/${Date.now()}.json`, { at: new Date().toISOString(), files: all, ...unansweredIn(review, ledger) });
    dropReview();
    say(`• the code changed after the code review (${names}): it is reviewed again before you are asked`);
    return true;
  }
  /** what that review found and nobody answered yet: the next job answers it, and the merge question says what is still left */
  function unansweredIn(review: string, ledger: string): { sha?: string; open?: string[] } {
    const whole = savedBy(top, review), { findings } = codeReviewRead(readFileSync(review, 'utf8'));
    const { problems } = findingsCheck('code', findings, whole, isFile(ledger) ? readFileSync(ledger, 'utf8') : '', (c) => git(top, ['merge-base', '--is-ancestor', c, 'HEAD']).status === 0);
    const open = findings.filter((x) => problems.some((y) => y.startsWith(`code ${x.id}:`) || y.startsWith(`code ${x.id} `)));
    return open.length === 0 ? {} : { sha: shortSha(top, whole), open: open.map((x) => `${x.id} (${x.text})`) };
  }
  /** The fixes first: with a review that is gone and its old fixes there, gsdt-flow-next would never ask for the fixes of the new one. */
  function dropReview(): void {
    for (const f of reviewFiles()) rmSync(f, { force: true });
    commitOwn(reviewFiles().filter((f) => git(top, ['ls-files', '--error-unmatch', '--', f]).status === 0), `docs(${p}): the code changed after its review, it is reviewed again`);
  }
  /** killed in the middle of dropReview: one of the files is gone, and the rest not done */
  function dropRest(): void {
    if (lateReviews().length === 0) return;
    const tracked = (f: string): boolean => git(top, ['ls-files', '--error-unmatch', '--', f]).status === 0;
    if (reviewFiles().some((f) => !isFile(f) && tracked(f)) || reviewFiles().every((f, i) => isFile(f) === (i === 0))) dropReview();
  }
  type LateReview = { at: string; files: string[]; sha?: string; open?: string[] };
  function lateReviews(): LateReview[] { return (existsSync(`${dir}/late-reviews`) ? readdirSync(`${dir}/late-reviews`).sort() : []).flatMap((x) => readJson<LateReview>(`${dir}/late-reviews/${x}`) ?? []); }
  /** the job of that review: which files, since gsd-core would take those of the plans, and a late mend is in none */
  function reviewWords(): string {
    const last = lateReviews().at(-1), there = (last?.files ?? []).filter((x) => isFile(`${top}/${x}`));
    if (last === undefined || isFile(`${pd}/${p}-REVIEW.md`)) return '';
    const out = last.files.filter((x) => !there.includes(x));
    const odd = there.filter((x) => !/^[\w./@+-]+$/.test(x)), plain = there.filter((x) => !odd.includes(x)); // --files is split at its commas and spaces
    return `\n\nThis phase was reviewed before, and its code changed since. Review what changed, each file whole: /gsd-code-review ${n}${plain.length === 0 ? '' : ` --files=${plain.join(',')}`}${odd.length === 0 ? ''
      : `\nReview these too, in the same review; their names do not fit in --files: ${odd.map((x) => JSON.stringify(x)).join(', ')}`}${out.length === 0 ? ''
      : `\nTaken out since: ${out.map((x) => JSON.stringify(x)).join(', ')}. Look at what still uses them.`}${last.open === undefined ? ''
      : `\nThe review before found this, and it has no proper answer yet: ${last.open.join(', ')}. Look at each one in the code as it is now, and answer it in ${p}${FINDINGS_SUFFIX} under the heading "${findingsHead('code', last.sha ?? '')}" (gsdt-rules step done says how).`}`;
  }
  /** The security check does not run again: what changed after it, but for tests. (An old code review says so itself, in the proof.) */
  function unseenWords(): string {
    const file = `${p}-SECURITY.md`, saved = isFile(`${pd}/${file}`) ? savedBy(top, `${pd}/${file}`) : '';
    if (saved === '') return '';
    const log = git(top, ['log', '-z', '--format=', '--name-only', `${saved}..HEAD`, '--', '.', ':(exclude).planning']).stdout;
    const none = noReviewFor(main, top, pd, p), unseen = [...new Set(log.split('\0').map((x) => x.replace(/^\n+/, '')).filter((x) => x !== '' && !none(x)))].sort();
    const gone = leftByOwner(top, pd, p), yours = gone.length === 0 ? '' : `\nNobody reviewed these files, and you let them go: ${allOf(gone)}`;
    return unseen.length === 0 ? yours : `${yours}\nThe security check (${file}) did not see what changed in: ${allOf(unseen)}`;
  }
  function listLine(x: Item): string {
    const said = (existsSync(`${dir}/unchanged`) ? readdirSync(`${dir}/unchanged`) : []).filter((f) => f.startsWith(`${keyOf(x)}@`)).flatMap((f) => readJson<{ words: string; at?: string }>(`${dir}/unchanged/${f}`) ?? []).sort((a, b) => (a.at ?? '').localeCompare(b.at ?? '')).at(-1);
    return `  - ${x.id} (${notOwner(x.name)}): ${didWords(x)}${said === undefined ? '' : `\n    since then you said "${said.words}", and the job changed nothing`}`;
  }
  /** the question as it would have been asked, and that it is settled and built by now */
  function backText(x: Item): string { return `${x.id} (${notOwner(x.name)}): ${x.question.text}\n(Done without asking you: ${didWords(x)}. The phase is built now.)`; }
  function settle(x: Item, how: object): void { publish(`${dir}/settled/${keyOf(x)}.json`, { by: 'owner', ...how }); }
  /** the oldest "something here is wrong" that is not carried out to its end (<state>/back/<finish question>.json) */
  function openBack(): { id: string; items: Item[] } | null {
    for (const f of existsSync(`${dir}/back`) ? readdirSync(`${dir}/back`).filter((x) => x.endsWith('.json')).sort() : []) {
      const x = readJson<{ id: string; keys: string[]; done?: boolean }>(`${dir}/back/${f}`);
      if (x === null || isFile(`${dir}/back/${x.id}.done`)) continue;
      const all = applied();
      return { id: x.id, items: x.keys.flatMap((k) => all.find((y) => keyOf(y) === k) ?? []) };
    }
    return null;
  }
  function closeBack(id: string): void { publish(`${dir}/back/${id}.done`, {}); }

  /** Asks for the owner's yes to this very commit, and after it runs gsdt-finish: docs/plan-foreman-part3.md. null = look again. */
  async function finishStep(why: string, begun: string): Promise<number | null> {
    const commit = chomp(git(top, ['rev-parse', 'HEAD']).stdout), into = finishInto(top), t = { phase: n, main, top, branch, base: B, commit };
    const dirty = git(top, ['status', '--porcelain']).stdout;
    if (into !== `${branch} -> ${B}`) halt(`the branch or the base is another one since the foreman started (${into}): start again`);
    if (dirty !== '') halt(`ready to finish, but the worktree has changes that are not committed:\n${dirty}Commit or undo them, then start again`);
    const there = landed(t);
    if (there === null) halt('ready to finish, but origin does not answer: start again when it does');
    if (there === true) {
      say(`■ phase ${n} is in ${B} already. gsdt-finish ${branch} removes the worktree and the branch`);
      return 0;
    }
    if (git(main, ['remote', 'get-url', 'origin']).status === 0) {
      const extra = Number(chomp(git(main, ['rev-list', '--count', `refs/remotes/origin/${B}..refs/heads/${B}`]).stdout));
      if (extra !== 0) halt(`ready to finish, but the local ${B} has ${extra} commit${extra === 1 ? '' : 's'} that origin does not have, and they would be pushed along: push them first (git -C "${main}" push origin ${B}), then start again`);
    }
    for (const s of sets(dir)) if (s.step === 'finish' && closedWhy(dir, s.id) === null && (s.commit !== commit || s.shown !== into)) closeSet(dir, s.id, 'the branch or the base is another one now');
    const set = sets(dir).filter((s) => s.step === 'finish' && closedWhy(dir, s.id) === null).at(-1);
    if (set === undefined) {
      const files = clashes(t);
      if (files.length > 0) halt(`ready to finish, but ${branch} cannot be merged into ${B} as it is. Both changed: ${files.join(', ')}\nIn the worktree: git merge ${baseNow(t)}, solve these files, commit, then start again. The new commit may open some checks again`);
      say(`■ ${why}`);
      report();
      const s = askFinish(commit, into);
      return (await owner(s)) ? null : 3;
    }
    const a = answerOf(dir, set.questions[0]?.id ?? '');
    if (a === null) return (await owner(set)) ? null : 3;
    if (a.choice !== 1) {
      // kept before the question is closed: killed in between, the same answer is read again
      const wrong = set.questions[0]?.options[a.choice - 1]?.label === WRONG;
      if (wrong) publish(`${dir}/back/${set.id}.json`, { id: set.id, keys: listed().map(keyOf), head: commit });
      closeSet(dir, set.id, 'the owner did not say yes');
      if (wrong) return null;
      if (a.choice === 0) halt(`nothing was merged. You said: "${a.words}". Only "yes" merges, and no job works on words said here: do it in the worktree, commit it, then start again`);
      if (a.at < begun) return null; // said to an earlier start: this one asks again
      say('■ nothing was merged, as you said. Start again when you want to finish');
      return 0;
    }
    say(`▶ gsdt-finish ${branch} (${commit.slice(0, 12)} into ${B})…`);
    process.chdir(main); // the worktree goes away
    const r = await runTry(dir, { set: set.id, ...t }, token, say) ?? halt(SILENT) as Result;
    if (r.landed) return tidied(o, { set: set.id, ...t }, dir, token, { ...r, code: r.code ?? 1 });
    return halt(`nothing was merged into ${B}: ${r.why}\nThe next start asks you again`);
  }
  function askFinish(commit: string, into: string): QuestionSet {
    const prev = lastTry(dir), was = prev === null ? null : resultOf(prev.at);
    let proof = '', good = false;
    try {
      const r = phaseProof({ main, checkout: top, phase: phaseDir(top, branch) as NonNullable<ReturnType<typeof phaseDir>> }), s = proofShort(r), file = `${dir}/proof-${commit.slice(0, 12)}.txt`;
      writeFileSync(file, proofView(r), { mode: 0o600 });
      good = r.earlier.length === 0 && badRows(r).length === 0 && r.problems.length === 0 && r.rows.every((x) => ['good', 'off', 'later'].includes(x.state));
      proof = `${s.head}\n${s.warnings.map((x) => `  ⚠ ${x}\n`).join('')}${s.notes.map((x) => `  • ${x}\n`).join('')}The whole proof: ${file}${r.earlier.length === 0 ? '' : `\nAn earlier code review found this, and it has no proper answer in ${p}${FINDINGS_SUFFIX}:\n${r.earlier.map((x) => `  - ${x.id} of the review ${x.under} (${x.severity.toLowerCase()}): ${notOwner(x.text)}`).join('\n')}`}`;
    } catch (e) {
      proof = `⚠ the proofs of this phase could not be read: ${(e as Error).message}`;
    }
    // by name, also those no question was asked about: a title is a job's text, so one clean line each
    const line = (x: string): string => `  - ${x.replace(/[\x00-\x1f\x7f]+/g, ' ').slice(0, 400)}`;
    const uat = `${pd}/${p}-UAT.md`, now = isFile(uat) ? readFileSync(uat, 'utf8') : '', how = new Map(uatHow(now).map((x) => [x.title, x.how]));
    const open = untested(pd, p).map((x) => line([x, how.get(x.replace(/ \([^()]*\)$/, '')) ?? ''].filter((y) => y !== '').join(': ')));
    if (open.length > 0) proof += `\nNot checked, so not passed (what only a person can check is written down as open, to check by hand):\n${open.join('\n')}`;
    const were = (f: string): string[] => chomp(git(top, ['log', '--format=%H', `${baseNow({ main, base: B })}..HEAD`, '--', f]).stdout).split('\n').filter((c) => c !== '').map((c) => git(top, ['show', `${c}:${relUnder(top, f)}`]).stdout);
    const moved = handChecksChanged(were(`${pd}/${p}-VERIFICATION.md`), were(uat), now).map(line);
    if (moved.length > 0) proof += `\nListed for a person before, and no longer open:\n${moved.join('\n')}`;
    if (uiYesKept(pd, p)) proof += '\nYour yes to the screens still holds, you were not asked again: not one picture changed since, and nothing new is on the sheet (code, reviews or audits changed after it).';
    const settledHere = listed(), left = holes().map(line), praise = praised();
    const rounds = groupReview(pd, p)?.rounds ?? [];
    if (rounds.length > 0 && isFile(`${pd}/${p}-REVIEWS.md`) && roundsRead(readFileSync(`${pd}/${p}-REVIEWS.md`, 'utf8')).state === 'nothing') proof += `\n${nothingFound(rounds.length, records())}`;
    if (praise.length > 0) proof += `\nWhat a reviewer wrote beside "nothing found" (no planner read it; whole in ${p}-REVIEWS.md):\n${praise.join('\n')}`;
    if (left.length > 0) proof += `\nLeft as the agreed screens say, found while planning, and nobody asked for more:\n${left.join('\n')}`;
    proof += unseenWords();
    const after = changedAfter();
    if (after.length > 0) proof += `\nChanged after your answer (look whether it is what you meant; if not, answer "Not yet"):\n${after.join('\n')}`;
    if (settledHere.length > 0) proof += `\nSettled by the foreman, not by you (brave). To undo one, answer "${WRONG}":\n${settledHere.map(listLine).join('\n')}`;
    const text = `${was !== null && !was.landed ? `The last try did not land: ${was.why}\n\n` : ''}Merge ${branch} into ${B}? It is merged and pushed, then its worktree and branch are removed.\n${proof}\nBefore the merge your project's tests run on this computer with your own rights, as in every gsdt-finish. The yes is for the commit ${commit.slice(0, 12)} only.`;
    return save('finish', [{ text, options: [{ label: 'Yes, merge it', effect: `gsdt-finish runs; when a test or a check fails, nothing is merged` }, { label: 'Not yet', effect: 'the foreman ends, everything stays as it is' }, ...(settledHere.length === 0 ? [] : [{ label: WRONG, effect: 'nothing is merged: you are asked about each point of that list as a question of its own' }])], recommended: good ? 1 : 2 }], [], into, commit);
  }

  /** Does an answer still go to the jobs? While what it was about is as it was; and as the jobs that had it left it: their own work changes those files, nobody else's may. */
  function holds(s: QuestionSet, chain: string[], now: string): boolean {
    if (s.over === undefined) return chain.includes(s.about);
    const plain = !s.questions.some((q) => q.options.some((x) => x.records !== undefined));
    const taken = plain && existsSync(`${dir}/taken`) ? readdirSync(`${dir}/taken`).filter((x) => x.startsWith(`${s.id}@`)).map((x) => readJson<{ about: string; state: string }>(`${dir}/taken/${x}`)) : [];
    return taken.some((t) => t !== null && chain.includes(t.about) && goesOn(dir, s, t.state, now)) || (goesOn(dir, s, s.about, now) && /^(used|it could not be written down.*)?$/s.test(closedWhy(dir, s.id) ?? ''));
  }
  /** every command looks the folder up anew: what the owner reads and what is approved have to be one place */
  function samePlace(): void {
    const at = phaseDir(top, branch)?.pd ?? 'nothing';
    if (at !== pd) halt(`the folder of phase ${n} is now ${path.relative(top, at)}, and it was ${path.relative(top, pd)}: only one may be there. Look what the other one is and remove it`);
    const all = readdirSync(path.dirname(pd)).filter((x) => /^\d/.test(x) && (/^0*(\d+(?:\.\d+)?)-/.exec(x)?.[1] ?? '') === n.replace(/^0+(?=\d)/, ''));
    if (all.length > 1) halt(`phase ${n} has more than one folder: ${all.join(', ')}. Only one may be there: look what the other one is and remove it`);
  }
  /** Commands that write for the owner run outside every sandbox, and a job may have left a link where they write. */
  function noLinks(): void {
    samePlace();
    const odd = (d: string): string => readdirSync(d, { withFileTypes: true }).map((e) => (e.isSymbolicLink() ? `${d}/${e.name}` : e.isDirectory() ? odd(`${d}/${e.name}`) : '')).find((x) => x !== '') ?? '';
    const way = path.relative(top, pd).split(path.sep).map((_, i, all) => path.join(top, ...all.slice(0, i + 1))).find((d) => lstatSync(d).isSymbolicLink());
    const bad = way ?? odd(pd);
    if (bad !== '') halt(`${path.relative(top, bad)} is a link: nothing of yours is written through it. Look where it leads and remove it`);
  }

  /** the findings of the review as gsdt-plan numbers them */
  function findingsOf(env: Record<string, string>): { text: string; ids: Record<string, string>; severity: Record<string, string> } {
    const [cmd, args] = selfArgv('plan', [n, '--findings']);
    const r = spawnSyncX(cmd, args, { cwd: top, env, encoding: 'utf8', timeout: 60_000 });
    if (r.status !== 0) halt(`gsdt-plan cannot list the findings: ${chomp(r.stderr)}`);
    const { names, severity } = listedFindings(r.stdout);
    return { text: r.stdout.trim(), ids: Object.fromEntries(Object.entries(names).map(([id, x]) => [id, short(x)])), severity };
  }
  /** the same for gsd-core's planner: the review's findings, numbered as code reads them */
  function reviewList(): { text: string; ids: Record<string, string>; severity: Record<string, string> } {
    const all = reviewFindings(readFileSync(`${pd}/${p}-REVIEWS.md`, 'utf8'));
    return { text: findingList(all), ids: Object.fromEntries(all.map((f) => [f.id, short(f.text)])), severity: Object.fromEntries(all.map((f) => [f.id, f.severity])) };
  }
  /** the ids that stand for a whole review, or a whole part of one, that code cannot read: no verdict of a job settles those */
  function unreadIds(): string[] {
    const text = readFileSync(`${pd}/${p}-REVIEWS.md`, 'utf8');
    return groupReview(pd, p) !== null ? (roundsRead(text).parts ?? []) : reviewRead(text).state === 'unread' ? reviewFindings(text).map((f) => f.id) : [];
  }
  function short(t: string): string { return t.length > 160 ? `${t.slice(0, 159)}…` : t; }
  /** every job of these points, with the ids of those that went along: none is an entry too, it replaces an earlier one */
  function along(all: Item[], went: Item[]): Record<string, string[]> { return Object.fromEntries(all.map((d) => [d.job, went.filter((x) => x.job === d.job).map((x) => x.id)])); }
  function settledFor(review: string, about: string): Settled | null {
    const all = existsSync(`${dir}/decided`) ? readdirSync(`${dir}/decided`).filter((x) => x.endsWith('.json')).sort().flatMap((x) => readJson<Settled>(`${dir}/decided/${x}`) ?? []) : [];
    return all.filter((x) => x.review === review && x.about === about && !isFile(`${dir}/decided/${x.job}.dropped`)).at(-1) ?? null;
  }

  function prompt(kind: string, told: string[], check: string, settled: string[] = [], back = false): string {
    const what = kind === 'prepare'
      ? `Read ${p}-REVIEWS.md of phase ${n} and check each finding against the plans and the code (real, partly real, wrong). Change no file. Return result "question" with all questions of this step together: one for all routine findings, one more for each finding that changes what was agreed, money, privacy or law. Plain words, what changes for the product, two or three options, the recommended one by its number (1 = first).`
      : kind === 'replan' ? `/gsdt-flow ${n}\n\nThe step is replan. ${settled.length === 0 ? 'The owner has seen the checked findings and answered below' : 'The findings are checked: what the owner answered and what the foreman settled is below'}: do not show them again and do not stop for them. Fold in what the answers say, nothing else, and commit the plans.`
      : back ? `The foreman had settled some points of phase ${n} by itself, and the owner, looking at the list before the merge, wants other than what was done: their answers are below. Change the code so that it does what they say (also take out what was added, when they say so), test first, run the tests, and commit. Where ${p}-FINDINGS.md says something else about one of these findings, bring the line up to date without giving anyone's word.`
      : kind === 'mend' ? `The owner looked at the finished screens of phase ${n} and is not content: their words are below. Mend exactly that in the code, test first, run the tests, and commit. Do not check or approve the screens: they are checked again after you.` : `/gsdt-flow ${n}`;
    const late = isLate(kind, built()) || kind === 'mend';
    return `${what}${kind === 'code-review' ? reviewWords() : ''}\n\n(gsdt-foreman job: ${kind})\nYou run without a person, in a sandbox, for gsdt-foreman. Do only this one step of phase ${n} and commit its files. Never approve, waive or answer for the owner, and never write, change or move a line that gives the owner's word ("owner: …", "declined"): code writes it after the answer, before the next job starts, and a job that does is stopped.${PLANS_CHANGE.includes(kind) ? '' : ` Only the planner changes a plan: never write, change or remove a ${p}-NN-PLAN.md, also not to bring it in line with another file; say in "said" what it would need. A job that does is stopped.${ADDS_GAPS.includes(kind) ? ' One exception: for what the test found you may add new plans that say gap_closure: true, as the workflow says.' : ''}`} Never push, merge or finish. The Read tool is for this worktree only; the texts of the installed tools (the workflows and skills under ~/.claude) you read with cat in Bash, which your sandbox allows. Run helpers in the foreground and end none of your turns while one runs. Something only the owner can decide: result "question", with the whole question and its options. Each option has "work": what is done when it is chosen, one short line in plain words, and empty when it adds or changes nothing; and "minutes": your guess for that work alone, 0 when you cannot say. Put no time and no check that runs again into the question: code adds them. If a tool is refused, do not look for a way round it. Was it only tidying up (your own pictures, a throwaway file), leave that where it is, say so, and go on. Does the step need it: result "blocked" and say what was refused.${check === '' ? '' : `\n\nNo browser can start in your sandbox. \`gsdt-foreman check [arguments]\` runs the browser checks beside you and gives you their output and exit code; it runs exactly this, with your arguments added: ${check}\nUse it wherever the plan or a skill asks for a run of them, also for a check that must fail first. Run it in the foreground with a timeout of 600000. Never start the browser yourself. The check can only write in this worktree, not in your $TMPDIR: name a folder in here for pictures, look at them and delete them again. Each helper you start has to be told this.`}${!late ? '' : lateWords(kind, check !== '')}${!late && kind !== 'execute' ? '' : `\n\nA finding that may stay as it is: a question by itself, about that one finding, with leave:<its number> on the option that leaves it and no other "records" in it. leave:UX-1 (${p}-UX-AUDIT.md), leave:WR-01 (${p}-REVIEW.md), and a bad line of ${p}-UI-LOOK.md with its page and width, leave:R4 /visits 375. Write the finding into its file first, and commit a code review: the owner reads it as it stands there. The label of that option stays in the file as the owner's words, so it says what it does ("Leave it as it is"). An answer in their own words writes nothing down: do what they say, or ask once more. Asking again about one the owner left before goes the same way: the newest answer takes the older word off. A "was:" line with the owner's word is about older pictures: answer from the new ones.`}${EARLY.includes(kind) || (LATE.includes(kind) && !late) ? earlyWords(kind, check !== '') : ''}${kind === 'ui-agree' ? pictureWords(check !== '') + earlyYes() : ''}${told.length === 0 ? '' : `\n\nAnswers of the owner that hold for this phase (where a file wants what the owner said, as the sheet of the requirements does, quote the answer word for word, and only for what it is about. That a finding stays as it is, or is mended after all, is written down already: in ${p}-FINDINGS.md you write only what is fixed or wrong, and leave out the line of any other):\n${told.join('\n')}`}${settled.length === 0 ? '' : `\n\nPoints settled by the foreman, a program, not by the owner. Never write one of them as the owner's word and give none the verdict "declined"; for one not mended now write no line in ${p}-FINDINGS.md:\n${settled.join('\n')}`}\n`;
  }

  /** what a late step has to know beside its own text (docs/plan-foreman-part2.md) */
  function lateWords(kind: string, browser: boolean): string {
    // in the walk a person-only check is put off without asking; the finish question names it (askFinish). Core's gate is as it was
    const byHand = kind === 'verify-work'
      ? 'What only a person can check (another program, a device, a screen reader) is no question: do not ask whether it is checked now or later, it is later. Keep each as its own `### ` check under `## Tests` of the UAT file, open: `result: skipped`, `reason: Deferred follow-up: by hand, later: <what a person has to do, and why you cannot>` (GSD lets a skipped check pass by only with those first words; never write there that the owner said it), `deferred_until: external`; and save each as a to-do, marked "not this phase". Never write it down as passed: the owner reads each one before the merge. This is only for what you cannot try: what you can try, try, and what needs the owner\'s judgment is a question as ever. When gsdt-flow-next still holds the phase at verify-work for one of these, then ask: one question for all of them.'
      : 'What only a person can check (another program, a device, a screen reader) is one question for all of it: they check now, or it is written down as open, by hand, later; never write it down as passed.';
    const yeses = yesesOf(kind);
    return `\n\nThis step comes ${built() ? 'after' : 'in the middle of'} the build.${browser ? ` These need a browser or the reviewer and cannot start in your sandbox either; ask for them, with a timeout of 600000: \`gsdt-foreman tool gsdt-ui check ${n}\`, \`gsdt-foreman tool gsdt-ui walk <file.md>\`, \`gsdt-foreman tool gsdt-accept run ${n}\`, and \`gsdt-foreman tool browser <script.mjs> [arguments]\` for a Playwright script of yours in this worktree (PLAYWRIGHT_MODULE is set in it; delete the script afterwards). Variables they need go before the name: \`gsdt-foreman tool NAME=value gsdt-ui check ${n}\`. Start the app yourself first, in the background, at the address ${p}-LAYOUT.md names, and end it when you are done. A long one answers "still runs" with the command to wait on; a walk leaves its report in .gsdt-walk/.` : ' No browser can run for you: what needs one is result "blocked".'} Where a skill wants the owner's yes or their word for one more round, do not run the command: ${yeses.length === 0 ? 'result "question", in plain words; no option of this step writes such a yes down.' : `result "question", and put "records" on the option that is this yes: ${yeses.join(' or ')}; this step can write down no other. After the answer it is written down for you.`} ${byHand}${STAMPS.includes(kind) ? '' : `\n\nWhen a mend changes what ${p}-UI-SPEC.md says, change it there and commit it, with a picture of the screen before and after when a browser can run (in .planning/sketches/agree-${p}/); the commit message names the change and what it makes worse. Leave the lines inputs, source, spec and comparison of ${p}-DESIGN-REVIEW.md alone, also when a tool says that design-validate is open${kind === 'ui-agree' ? '' : ', and do not ask for the yes to the changed screens'}: ${kind === 'ui-agree' ? 'the step design-validate does that' : 'the steps design-validate and ui-agree do that, before the owner sees the screens'}. The line spec: of ${p}-UX-AUDIT.md is not meant.`}`;
  }

  /** The yes to the screens belongs to ui-agree. One that another job asked for is put off, with its words kept for that step (<job>/early.json),
      but only while the flow is sure to come there. With another "records" in the same question it is refused as ever. */
  function putOffYes(id: string, asks: Ask[], step: string, keep: boolean): Ask[] {
    const early = recordOf('screens_agreed')?.steps.includes(step) === true ? [] : asks.filter((q) => q.options.some((x) => x.records === 'screens_agreed') && q.options.every((x) => x.records === undefined || x.records === 'screens_agreed'));
    if (early.length === 0 || !uiAgree(top, pd, p).open || !nextSteps().includes('ui-agree')) return asks;
    if (keep) {
      publish(`${dir}/jobs/${id}/early.json`, early.map((q) => q.text));
      say('• the yes to the changed screens is asked later, at its own step (ui-agree)');
    }
    return asks.filter((q) => !early.includes(q));
  }
  /** what was put off since ui-agree asked last */
  function earlyYes(): string {
    const last = records().findLast((r) => r.kind === 'ui-agree' && r.result === 'question')?.id ?? '';
    const texts = jobs().filter((j) => j > last).flatMap((j) => readJson<string[]>(`${dir}/jobs/${j}/early.json`) ?? []);
    return texts.length === 0 ? '' : `\n\nAn earlier job wanted to ask for this yes, and the owner did not see it. What is still true of it belongs into your question, also what the change makes worse and what stays open:\n${texts.map((t) => `- ${t.replace(/\n/g, '\n  ')}`).join('\n')}`;
  }

  /** the yes of ui-agree, before the build or after it: with pictures of the screens as they are now */
  function pictureWords(browser: boolean): string {
    return `\n\nWhen the yes is about changed screens, show each changed screen before and after: under each change, the full path of both pictures. Label the choice that is the plain yes to all of it exactly "Yes". The words of ${p}-UI-SPEC.md are what is agreed; a picture stands beside them. ${browser ? `Take the pictures now, never show an older one as the new screen, save them where the sketches are, in a folder of their own (.planning/sketches/agree-${p}/, not in the chosen sketch's folder: that makes the design review old), and commit them.` : `No browser can run for you: where a picture of a screen as it is now does not exist already, say in the question that there is none.`} If no picture can be made, say so in the question.`;
  }

  /** what a step before the plan has to know beside its own text */
  function earlyWords(kind: string, browser: boolean): string {
    const own: Record<string, string> = {
      'ui-agree': ' The yes to the words of the screens is a question with records: screens_agreed; do not run gsdt-ui agree. When a plan changes the agreed screens, write what it changes into UI-SPEC.md, nothing else, and commit; then ask one question for all of it, and name each change: what was agreed, and what the plan does. Say of each whether the review, the brief or an answer of the owner asked for it; for one that nobody asked for, the option "Leave it out" is there and recommended. A list in the note of what was left as the agreed screens say goes under your question, word for word: it is no question of its own. Leave the stamp of the design review alone (its lines inputs, spec and comparison): that is the step design-validate. An answer that is not the yes goes to the planner by itself, in their words: never work it in.',
      'design-validate': ' When gsdt-flow-next says that the user decides about a finding: ask one question for each open finding, its number and what it is, with the option "Leave it as it is" (records: leave:<its id>) and the option "Back to the planner". Never run gsdt-ui agree --no: an answer goes to the planner by itself.',
      'gap-review': ' A full phase gets its second reader from you: a fresh helper. Never write "second: none" and never "level: skip": those are the owner\'s.',
      study: ' What the skill shows the owner after the study ("what I understood") is one question with its open points; when nothing is open, go on without it.',
      approve: ` Do the first of these that is still open, commit, and end. (1) ${p}-REQS-SHEET.md is not there: write it, then result "question" with every question of the sheet, each with its options. (2) The owner's answers are below and not in the sheet: write them under "## Your answers" (their words, the date), and what they change into ${p}-REQS-DRAFT.md. (3) The owner wants something changed, or gsdt-reqs approve refused: mend exactly that in the draft and the sheet. The yes itself is asked for and written down after you; never ask for it. Above "## Your answers" the sheet also has these five lines, each once and each exactly \`<name>: no — <a few words why>\` or \`<name>: yes — <the words of the brief or the requirements that say so>\`, the names ${CLASSES.map((c) => `\`${c}\``).join(', ')}: write them or bring them up to date. They say whether the phase takes or moves money, changes who may sign in or do what, holds private data, deletes or moves stored data, or sends messages to real people. When you are not sure, it is yes. Whether the phase has screens goes into that yes: when the brief or the requirements say it plainly, the sheet has one line for it above "## Your answers", exactly \`Screens: yes — <where it is written, its words>\` or \`Screens: no — <the same>\`, and you write or bring it up to date. When it is not plain, leave the line out: the owner is asked later. Never guess it.`,
      discuss: ` Do not talk it through one by one: when something only the owner knows is open, and no answer below settles it, change nothing and return all of it as questions. With the answers, or with nothing open, write ${p}-CONTEXT.md and commit.`,
      'ui-decision': ` Do not run gsdt-ui screens. Always result "question", one question: does this phase have screens? Say where it is written, if it is. One option records screens_yes, the other screens_no. When the owner answered in words below, say how you read them and recommend that option.`,
      layout: ` The sketches are made first and committed, with a picture of each option. Then one result "question" with all that the owner picks: the sketch (give the full path of each picture), the jobs, their budgets. With the answers below, write ${p}-LAYOUT.md.`,
      'design-system': ' The sketches are made first and committed, with a picture of each option; then the pick is a question, with the full path of each picture.',
    };
    return `\n\nThis step comes before the plan. Nobody answers while you run: gather every open question of this step and return them together, the ones that hang on each other as one. Ask only what the owner alone can know or decide; what the brief, the knowledge base or the code says is no question.${own[kind] ?? ''}${browser ? ' To try or photograph a page, a sketch too, write a Playwright script in this worktree (PLAYWRIGHT_MODULE is set in it) and run it with `gsdt-foreman tool browser <script.mjs> [arguments]`, timeout 600000; delete it afterwards.' : ''}`;
  }

  /** Brave only while the yes to the requirements says so, and no file of the phase is of a class the owner did not know. Once careful it stays
      (<state>/careful.json), whatever the files say later: never down by itself. */
  function levelNow(): Level {
    const file = `${pd}/${p}-SPEC-APPROVAL.md`, yes = approvalLevel(isFile(file) ? readFileSync(file, 'utf8') : ''), kept = `${dir}/careful.json`;
    if (yes.level !== 'brave' || isFile(kept)) return 'careful';
    const planned = readdirSync(pd).filter((f) => planFile(p, f)).flatMap((f) => plannedFiles(readFileSync(`${pd}/${f}`, 'utf8')));
    const from = chomp(git(top, ['merge-base', `refs/heads/${B}`, 'HEAD']).stdout);
    const changed = git(top, ['diff', '--name-only', '-z', '--no-renames', from, '--']), fresh = git(top, ['ls-files', '-z', '--others', '--exclude-standard']);
    if (from === '' || changed.status !== 0 || fresh.status !== 0) return 'careful'; // nobody can tell what changed
    const hit = dangerIn([...planned, ...`${changed.stdout}${fresh.stdout}`.split('\0').filter((f) => f !== '')], yes.known);
    if (hit === null) return 'brave';
    if (publish(kept, hit)) say(`• the phase is careful from here on: ${hit.file} — ${dangerWords(hit)}`);
    return 'careful';
  }

  /** a plan of the phase is built */
  /** The build is over: what still waits closes a gap. Between two groups of a phase it is not (a finding that waits for the next one). */
  function built(): boolean {
    if (builtPlans(pd, p).done === 0) return false;
    const names = readdirSync(pd), done = names.map((f) => f.toLowerCase());
    return !names.some((f) => planFile(p, f) && !done.includes(f.toLowerCase().replace(/-plan\.md$/, '-summary.md')) && !isGapPlan(readFileSync(`${pd}/${f}`, 'utf8')));
  }
  function clean(f: string): boolean { return chomp(git(top, ['status', '--porcelain', '--', f]).stdout) === ''; }
  /** Only the yes is open: the owner's answers are in the sheet, or the approved requirements changed; all of it committed. */
  function sheetReady(): boolean {
    const [draft, sheet, spec] = ['REQS-DRAFT.md', 'REQS-SHEET.md', 'SPEC.md'].map((x) => `${pd}/${p}-${x}`) as [string, string, string];
    if (!isFile(draft)) return isFile(spec) && clean(spec);
    return isFile(sheet) && sheetAnswers(readFileSync(sheet, 'utf8')) !== '' && clean(sheet) && clean(draft);
  }
  /** What gsdt-reqs approve would say no to; '' = nothing. Asked before the owner is. */
  function refusal(): string {
    const [cmd, args] = selfArgv('reqs', ['approve', n, '--as-written', 'x', '--check']);
    const r = spawnSyncX(cmd, args, { cwd: top, encoding: 'utf8', timeout: 60_000 });
    return r.status === 0 ? '' : chomp(r.stderr).replace(/\s+/g, ' ') || `exit ${r.status}`;
  }
  /** The question about the requirements: where they are, the answers in them, and what changed after an earlier yes. */
  function askReqs(over: string[]): QuestionSet {
    const draft = `${pd}/${p}-REQS-DRAFT.md`, sheet = `${pd}/${p}-REQS-SHEET.md`, spec = `${pd}/${p}-SPEC.md`;
    let what: string;
    if (isFile(draft)) what = `The requirements of phase ${n} are written, with your answers in them. Read them: ${draft}\nThe short page: ${sheet}\nYour answers, as they stand there:\n${sheetAnswers(readFileSync(sheet, 'utf8')).split('\n').map((l) => `  ${l}`).join('\n')}\nIs this what you want built?`;
    else {
      const was = chomp(git(top, ['log', '-1', '--format=%H', '--', `${pd}/${p}-SPEC-APPROVAL.md`]).stdout);
      const lines = was === '' ? [] : lf(git(top, ['diff', '-U0', was, '--', spec]).stdout).split('\n').filter((l) => /^[-+](?![-+]{2} )/.test(l));
      what = `The requirements of phase ${n} changed after your yes. Read them: ${spec}${lines.length === 0 ? '' : `\nWhat changed (- before, + now):\n${lines.slice(0, 30).map((l) => `  ${l}`).join('\n')}${lines.length > 30 ? `\n  … and ${lines.length - 30} more lines` : ''}`}\nIs this still what you want built?`;
    }
    // the screens go with this yes when the sheet says it plainly, and nothing has settled it yet
    const open = isFile(draft) && isFile(sheet) && uiScreensAnswer(pd, p) === '' && !['UI-SPEC.md', 'LAYOUT.md', 'UI-AGREED.md'].some((x) => isFile(`${pd}/${p}-${x}`)) && builtPlans(pd, p).total === 0;
    const screens = open ? sheetScreens(readFileSync(sheet, 'utf8')) : null;
    // the level is code's, read from the five lines the job filled; the owner may take the other one with their yes
    const yesFile = `${pd}/${p}-SPEC-APPROVAL.md`, lines = isFile(sheet) ? readFileSync(sheet, 'utf8') : '';
    const now = isFile(draft) ? levelOf(lines) : levelAfterChange(approvalLevel(isFile(yesFile) ? readFileSync(yesFile, 'utf8') : ''), lines), other: Level = now.level === 'brave' ? 'careful' : 'brave';
    if (screens !== null) what = `${what.replace(/\nIs this what you want built\?$/, '')}\nThis phase has screens: ${screens.has}. From: ${screens.from}\nIs this what you want built, ${screens.has === 'yes' ? 'with' : 'without'} screens?`;
    what = `${what}\nHow careful: ${now.level} — ${now.why}. ${LEVEL_WORDS[now.level]}${now.level === 'brave' ? `\nThe five lines, look whether each reason is true:\n${fiveLines(lines).map((l) => `  ${l}`).join('\n')}\n` : ''}`;
    const yes = (label: string, effect: string, records: string): Ask['options'][number] => ({ label, effect, records, ...(screens === null ? {} : { also: [`screens_${screens.has}`] }) });
    return save('approve', [{ text: `${what} If not, answer in your words: it is changed, and you are asked again.`, options: [yes('Yes', 'the phase goes on', 'reqs_approved'), yes(`Yes, but ${other}`, `the phase goes on. ${LEVEL_WORDS[other]}`, `reqs_approved_${other}`), { label: 'Stop here', effect: 'the foreman ends; start it again when you want to read' }], recommended: 1 }], over);
  }

  /** the sheet of the pictures, made now, and what is left as it is; sheet '' = it cannot be made, and `why` */
  function sheetNow(): { sheet: string; left: string; why: string; mends: Ask['options'] } {
    noLinks();
    const [cmd, args] = selfArgv('ui', ['sheet', n]);
    const r = spawnSyncX(cmd, args, { cwd: top, encoding: 'utf8', timeout: 60_000 });
    const serious = seriousInReview(pd, p).map((x) => `\n  - ${x.replace(/[\x00-\x1f\x7f]+/g, ' ').slice(0, 300)}`).join('');
    const left = `${leftWords(putOffItems(pd, p), leftLines())}${serious === '' ? '' : `\nThe visual review calls serious:${serious}`}${nobodyWords()}`.trim();
    return { sheet: r.status === 0 ? (chomp(r.stdout).split('\n').at(-1) ?? '') : '', left, why: chomp(r.stderr), mends: mendChoices(leftNamed(pd, p)) };
  }
  /** the files that a yes lets go: nobody reviewed them, and the limit of late reviews is reached ('' = none) */
  function nobodyWords(): string {
    const { left } = lateFiles(main, top, pd, p);
    return left.length === 0 ? '' : `\nNobody reviewed these files, they changed after the last review: ${allOf(left)}. A yes leaves them as they are.`;
  }
  /** the lines of the reviews of the screens with the owner's word on them */
  function leftLines(): string[] { return ['UI-LOOK.md', 'UX-AUDIT.md'].map((x) => `${pd}/${p}-${x}`).filter(isFile).flatMap(leftIn); }
  /** Not a yes to the screens and no "stop": own words, or "mend it after all". */
  function isNo(s: QuestionSet, a: Answer): boolean { return a.choice === 0 || s.questions[0]?.options[a.choice - 1]?.mends !== undefined; }
  /** the last mending job for the screens that was done with what was said at `at` */
  function mendedAfter(at: string): JobRecord | undefined { return records().findLast((r) => r.kind === 'mend' && r.back === undefined && r.started > at && r.result === 'moved_on'); }
  /** The owner's own words at the newest question about the screens, and at "another one too?" after it; `by` as in toMend. Whether the question
      still holds does not matter. Not what went to the planner as a no to its changes (recordNo), nor what a yes by hand came after. */
  function ownWords(): { s: QuestionSet; words: string[]; by: JobRecord | undefined } | null {
    const s = sets(dir).filter((x) => x.step === 'ui-approve').at(-1), first = s === undefined ? null : answerOf(dir, s.questions[0]?.id ?? '');
    if (s === undefined || first === null || !isNo(s, first)) return null;
    const own = [s, ...sets(dir).filter((x) => x.step.startsWith(moreOf(s)))].flatMap((x) => answerOf(dir, x.questions[0]?.id ?? '') ?? []).filter((a) => a.choice === 0 && !yesSince(a.at) && !leavesOnly(a) && !nos().some((x) => x.ids.includes(a.id)));
    return own.length === 0 ? null : { s, words: own.map((a) => a.words), by: mendedAfter(own.map((a) => a.at).sort().at(-1) as string) };
  }
  /** Is the yes to the screens in the file, or the waiver, newer than this? By the time it says itself, in whole seconds: in the same second the words count. */
  function yesSince(at: string): boolean { const f = `${pd}/${p}-UI-APPROVAL.md`; return ['approved', 'waived'].includes(uiFm(f, 'status')) && uiFm(f, 'approved').slice(0, 19) > at.slice(0, 19); }
  function ownUnmended(): string { const own = ownWords(); return own?.by === undefined || own.by.moved ? '' : `${saidBefore(own.s)}${own.words.map((x) => `You said: "${x}". The job changed nothing: ${own.by?.said}`).join('\n')}`; }
  /** what a question about the screens alone said of the mends before it */
  function saidBefore(s: QuestionSet): string { const text = s.questions[0]?.text ?? ''; return s.of === undefined && text.startsWith('You said') ? `${text.split('\n\nThe screens of phase')[0]}\n` : ''; }
  /** The findings of the screens that the owner's newest answer wants mended: picked there, or said at a question about that one, as a choice or
      in own words; and that are still open. `by` = the last mending job that was done with it. What else the owner was shown may be another by now. */
  function toMend(): { x: Word; by: JobRecord | undefined }[] {
    const words = wordsSaid().filter((x) => /-(UI-LOOK|UX-AUDIT)\.md$/i.test(x.f.file));
    return words.filter((x) => !x.left && standsOpen(x.f) && !words.some((y) => aboutOne(y.f, x.f) && y.a.at > x.a.at)).map((x) => ({ x, by: mendedAfter(x.a.at) }));
  }
  /** said with the next question about the screens: a mend of such a one that changed nothing */
  function unmended(): string { return [ownUnmended(), ...toMend().map(({ x, by }) => (x.plain === true /* ownUnmended says it */ || by === undefined || by.moved ? '' : `You said${x.pick ? '' : ` about ${x.f.key}`}: "${x.words}". The job changed nothing: ${by.said}`))].filter((x) => x !== '').join('\n'); }
  /** the steps of the questions "another one too?" after an answer to this one */
  function moreOf(s: QuestionSet): string { return `job-more-${createHash('sha256').update(s.id).digest('hex').slice(0, 12)}-`; }
  /** "mend it" in the owner's plain words about this finding, kept as soon as it is read */
  function plainFile(a: Answer, f: Finding): string { return `${dir}/plain/${a.id}-${createHash('sha256').update(JSON.stringify([f.file, f.key, f.text])).digest('hex').slice(0, 12)}.json`; }
  /** the owner only said there that findings stay as they are */
  function leavesOnly(a: Answer): boolean { return isFile(`${dir}/plain/${a.id}-leaves.json`); }
  /** its number alone, without the place, means this one: no other line or row of the two reports has it */
  function alone(f: Finding): boolean { const x = findFinding(pd, p, f.key.split(' ')[0] as string, 'ui-look'); return typeof x !== 'string' && aboutOne(x, f); }
  function aboutOne(a: Finding, b: Finding): boolean { return a.file === b.file && a.key === b.key && a.text === b.text; }
  /** Is this very finding there, and not fixed? */
  function standsOpen(f: Finding): boolean { const now = findingIn(`${pd}/${f.file}`, f.key); return typeof now !== 'string' && now.text === f.text; }
  function builtPart(s: { sheet: string; left: string; mends: Ask['options'] }): string { const dark = unseenInPictures(); return `The screens of phase ${n} are built and checked. Look at the pictures, the jobs step by step: ${s.sheet}${dark === '' ? '' : `\n${dark}`}${s.left === '' ? '' : `\n${s.left}`}${s.mends.length === 0 ? '' : '\nTo mend something after all that you left, take its own choice below: then nobody has to ask what you mean.'}`; }

  /** what the owner test could not judge or never tried, and what the browser check did not check */
  function unseenInPictures(): string {
    const acc = `${p}-ACCEPTANCE.md`, check = `${p}-UI-CHECK.md`;
    return notSeen([{ file: acc, items: [...acceptUnclear(pd, p), ...acceptUntested(pd, p).map((x) => `${x} (no scenario tested it)`)] }, { file: check, items: uiCheckList(`${pd}/${check}`, 'Not checked') }]);
  }
  /** One stop at the end (joinsScreens): the job's question about the changed words, whole, and the pictures. false = ask it as it is. */
  function askedBoth(of: string, ask: Ask[], count: number): boolean {
    const q = ask[0] as Ask, gate = (): string => uiGate(top, pd, p).split('|')[0] as string;
    const facts = { built: built() && isLate('ui-agree', built()), asks: count === 1 ? ask : [], open: waiting().filter((w) => w.set.top === top).length, review: uiReviewProblem(pd, p, uiCheckState(top, pd, p, 'nostale')), fresh: uiNewSinceYes(pd, p).length };
    if (!q.options.some((o) => o.records === 'screens_agreed') || !joinsScreens({ ...facts, gate: gate() }) || !approveIsNext()) return false;
    const now = sheetNow();
    if (now.sheet === '') return false; // askScreens will say why, after the words
    const yes = q.options.find((o) => o.records === 'screens_agreed') as Ask['options'][number];
    const others = q.options.filter((o) => o !== yes).map((o) => `\n  - ${o.label}: ${o.effect}`).join('');
    const first = unmended(), text = `${first === '' ? '' : `${first}\n\n`}Two things are ready for your yes: the changed words of the screens, and the built screens.\n\n1. The changed words. ${q.text}${q.shows === undefined ? '' : `\n${q.shows}`}\nA yes to it means: ${yes.label}: ${yes.effect}${others === '' ? '' : `\nOther answers that were offered for it (say them in your words):${others}`}`;
    saveBoth(of, text, now);
    return true;
  }
  /** The joined question once more, with what is left as it is now. */
  function bothAgain(before: string): void {
    const now = sheetNow(), asked = (sets(dir).filter((s) => s.step === 'ui-approve').at(-1) as QuestionSet), text = (asked.questions[0]?.text ?? '').split('\n\nTwo things are ready').at(-1) as string;
    if (now.sheet === '') halt(`the pictures of the screens cannot be shown: ${now.why}`);
    saveBoth(asked.of as string, `${before}Two things are ready${text.slice(0, text.lastIndexOf(PART2)).replace(/^Two things are ready/, '')}`, now);
  }
  /** flow-next's own preview: ui-agree now and ui-approve right after it, so no other step stands between the two yeses */
  function approveIsNext(): boolean {
    const steps = nextSteps();
    return steps[0] === 'ui-agree' && steps[1] === 'ui-approve';
  }
  function nextSteps(): string[] {
    return [...flowNext([n, '--repo', top, '--all'], { ...process.env, GSD_SESSION_PROVIDER: 'claude' }, top).stdout.matchAll(/^step=(\S+)/gm)].map((m) => m[1] as string);
  }
  function saveBoth(of: string, first: string, now: ReturnType<typeof sheetNow>): void {
    const text = `${first}${PART2}${builtPart(now)}\n\nAre both right? If something is wrong, answer in your words: nothing is written down, it is mended, and you are asked again. Are only the words right, answer in this form, and your yes to them is kept: ${WORDS_YES}`;
    const over = [...new Set([...overOf('screens_agreed'), ...overOf('screens_approved')])];
    save('ui-approve', [{ text, options: [{ label: 'Yes to both', effect: 'the phase goes on', records: 'screens_agreed', also: ['screens_approved'] }, { label: 'Yes to the words only', effect: 'the pictures are asked about by themselves next', records: 'screens_agreed' }, { label: 'Stop here', effect: 'the foreman ends; start it again when you want to look' }, ...now.mends], recommended: 1 }], over, shownNow(), undefined, undefined, of);
  }

  /** The question about the screens: with the pictures, and what was found and put off. */
  function askScreens(over: string[], before = ''): QuestionSet {
    // the yes to the screens holds: no sheet, only the files
    const nobody = lateFiles(main, top, pd, p).left;
    if (nobody.length > 0 && uiGate(top, pd, p) === '') return save('ui-approve', [{ text: `${before === '' ? '' : `${before}\n\n`}The screens of phase ${n} did not change, and your yes to them holds. This is only about files that nobody reviewed: ${allOf(nobody)}. They changed after the last review, and the limit of late reviews is reached. Can they stay as they are? If something is to be mended, say it in your words.`, options: [{ label: ONE_MORE, work: 'a review of these files, and the mend of what it finds', effect: 'only these files are reviewed once more, then the phase goes on' }, { label: 'Leave them', effect: 'the phase goes on, and the proof says that nobody reviewed them', records: 'files_left' }, { label: 'Stop here', effect: 'the foreman ends; start it again when you want to look' }], recommended: 1 }], over, shownNow());
    const now = sheetNow(), { sheet } = now;
    if (sheet === '') halt(`the pictures of the screens cannot be shown: ${now.why}`);
    // the owner said yes to these very pictures: only what is new on the sheet since is asked, by itself
    const fresh = before === '' ? uiNewSinceYes(pd, p) : [];
    if (fresh.length > 0) return save('ui-approve', [{ text: `The pictures of phase ${n} are the same as at your yes to the screens. New on the sheet since then:\n${fresh.map((x) => `  - ${leftItem(x)}`).join('\n')}${nobodyWords()}\nThe sheet: ${sheet}\nCan that stay so? If not, answer in your words: it is mended, and you are asked again.`, options: [{ label: 'Yes', effect: 'the phase goes on', records: 'screens_approved' }, { label: 'Stop here', effect: 'the foreman ends; start it again when you want to look' }, ...now.mends], recommended: 1 }], over, shownNow());
    return save('ui-approve', [{ text: `${before === '' ? '' : `${before}\n\n`}${builtPart(now)}\nAre they right? If something is wrong, answer in your words: it is mended, and you are asked again.`, options: [{ label: 'Yes', effect: 'the phase goes on', records: 'screens_approved' }, { label: 'Stop here', effect: 'the foreman ends; start it again when you want to look' }, ...now.mends], recommended: 1 }], over, shownNow());
  }
  /** the sheet that gsdt-ui sheet showed last, with its reviews, and the files nobody reviewed */
  function shownNow(): string {
    const f = `${chomp(git(top, ['rev-parse', '--absolute-git-dir']).stdout)}/gsdt-shown-gallery-${p}`;
    const nobody = nobodySaw(main, top, pd, p), sheet = isFile(f) ? createHash('sha256').update(readFileSync(f)).digest('hex') : '';
    return nobody.length === 0 ? sheet : createHash('sha256').update([sheet, ...nobody].join('\n')).digest('hex');
  }
  function overOf(records: string | undefined): string[] {
    return (recordOf(records)?.over ?? []).map((x) => `${p}-${x}`);
  }
  /** which findings a question was about, and what the chosen option does: two questions can read the same without them */
  function aboutWords(q: QuestionSet['questions'][number] | undefined, a: Answer): string {
    if ((q?.findings ?? []).length === 0) return '';
    const o = q?.options[a.choice - 1];
    return `\n  About ${q?.findings?.map((id) => `${id} (${notOwner(q.names?.[id] ?? '')})`).join(', ')}${o === undefined ? '' : `\n  The choice: ${o.label} (${o.effect})`}`;
  }
  function notWritten(id: string): string {
    const why = sets(dir).filter((s) => s.questions.some((q) => q.id === id)).map((s) => closedWhy(dir, s.id) ?? '').find((x) => x.startsWith('it could not be written down'));
    return why === undefined ? '' : `\n  This answer does NOT hold: ${why}`;
  }

  /** Writes down each yes the owner gave and nobody wrote down yet. A crash at any place: the next start does what is missing, and nothing twice. */
  function recordYes(): void {
    next: for (const s of sets(dir)) {
      if (closedWhy(dir, s.id) !== null || s.questions.some((q) => leaveOf(q) !== '')) continue; // those: recordLeaves
      // `more` = the same choice says this too: its own commit mark, so a kill between the two leaves the second to be written
      // the joined question: a clear yes to the words alone is kept too, and the rest of that answer goes to the mend (ownWords)
      const picks = s.questions.flatMap((q) => { const a = answerOf(dir, q.id), o = a === null ? undefined : q.options[a.choice - 1]; return a !== null && a.choice === 0 && s.of !== undefined && wordsYes(a.words) !== null ? [{ a, k: 'screens_agreed', more: false }] : a === null || o?.records === undefined ? [] : [o.records, ...(o.also ?? [])].map((k, i) => ({ a, k, more: i > 0 })); });
      if (picks.length === 0 || s.questions.some((q) => answerOf(dir, q.id) === null)) continue;
      // killed between the rename of the draft and the commit: the same words now stand in the SPEC
      const half = picks.some(({ k }) => isReqs(k)) && !isFile(`${pd}/${p}-REQS-DRAFT.md`) && isFile(`${pd}/${p}-SPEC.md`) && aboutHash(pd, s.over, { [`${p}-REQS-DRAFT.md`]: `${p}-SPEC.md` }) === s.about;
      if (!half && (!goesOn(dir, s) || (s.step === 'ui-approve' && s.shown !== shownNow()))) continue;
      for (const { a, k, more } of picks) {
        const what = recordOf(k);
        if (what === null || what.cmd === null) continue;
        noLinks();
        const files = what.files.map((x) => `${pd}/${p}-${x}`), mark = `(gsdt-foreman ${a.id}${more ? ` ${k}` : ''})`;
        if (chomp(git(top, ['log', '-1', '--format=%H', '--fixed-strings', `--grep=${mark}`]).stdout) !== '') continue; // killed after its commit
        // answered on another way since the question was asked (by hand): that stands
        if (more && /^screens_(yes|no)$/.test(k) && uiScreensAnswer(pd, p) !== '' && !files.some((f) => readFileSync(f, 'utf8').includes(`(${a.id})`))) continue;
        const cut = isReqs(k) && isFile(`${pd}/${p}-REQS-DRAFT.md`); // its last step renames the draft
        if (cut || !files.some((f) => isFile(f) && readFileSync(f, 'utf8').includes(`(${a.id})`))) { // else killed before its commit
          const [cmd, args] = selfArgv(what.cmd, what.args(n, `the owner, through gsdt-foreman (${a.id}): ${a.words.replace(/\s+/g, ' ')}`));
          const r = spawnSyncX(cmd, args, { cwd: top, encoding: 'utf8', timeout: 60_000 });
          if (r.status !== 0) {
            const why = chomp(r.stderr) || `exit ${r.status}`;
            // no job stands behind this one, so nothing would end asking for it again: the owner has to look
            if ((k === 'screens_approved' || k === 'files_left') && !/changed since it was shown/.test(why)) halt(`${what.says} could not be written down: ${why}`);
            closeSet(dir, s.id, `it could not be written down: ${why}`);
            // the check before the question sees nothing wrong: asking again would go round in a circle
            if (isReqs(k) && sheetReady() && refusal() === '') halt(`${what.says} could not be written down, and nothing says why before you are asked: ${why}`);
            say(`• not written down: ${what.says}: ${why}`);
            continue next;
          }
        }
        commitOwn(files, `docs(${p}): ${what.says.replace(/\byour\b/, "the owner's").replace(/^that you accept/, 'the owner accepts').replace(/^that this/, 'this')} ${mark}`);
        say(`✔ written down: ${what.says}`);
      }
      closeSet(dir, s.id, 'used');
    }
    recordLeaves();
  }

  /** What a plan that is not built yet changes in the agreed screens is still open: a no is for the planner. */
  function planWaits(): boolean {
    const changes = uiPlanChangesDigest(pd, p);
    return plansWait(pd, p) && changes !== '' && fileKey(`${pd}/${p}-UI-AGREED.md`, 'changes') !== changes;
  }
  function ofDesign(s: QuestionSet): boolean { return s.over?.[0]?.startsWith(`${p}-DESIGN-REVIEW.md#`) === true; }
  /** A no to what the plans change in the agreed screens. One look at all answers decides what it is, and that is kept whole
      (<state>/nos/<first answer>.json) before anything is done with it; from then on only the record counts. So a kill at any place, or an
      answer that comes in on the way, changes nothing: the next start carries the same no out to its end. An answer about something that is
      another thing now is asked again, never used. */
  type No = { ids: string[]; sets: string[]; words: string; plans: string; at: string };
  function nos(): No[] { return (existsSync(`${dir}/nos`) ? readdirSync(`${dir}/nos`) : []).filter((x) => x.endsWith('.json')).sort().flatMap((x) => readJson<No>(`${dir}/nos/${x}`) ?? []); }
  function recordNo(): void {
    for (const x of nos()) carryOut(x);
    held = [];
    const changes = `${p}-plan-changes`, agrees = (s: QuestionSet): boolean => s.questions.some((q) => q.options.some((x) => x.records === 'screens_agreed'));
    if (uiPlanChangesDigest(pd, p) === '') return;
    const now = sets(dir).filter((s) => closedWhy(dir, s.id) === null && (agrees(s) || ofDesign(s))).filter((s) => {
      if (s.over?.includes(changes) !== true) closeSet(dir, s.id, 'asked before the foreman kept which changes it was about: asked again');
      else if (goesOn(dir, s)) return true;
      else if (s.questions.some((q) => answerOf(dir, q.id) !== null)) closeSet(dir, s.id, 'what the plans change in the screens, or the finding, is another one now: asked again');
      return false;
    });
    if (!planWaits()) return;
    // before its last round a job sends a finding of the design review back (--review-no)
    const told = now.filter((s) => agrees(s) || designNoRounds(pd, p) >= DESIGN_NO_LIMIT).flatMap((s) => s.questions.map((q) => { const a = answerOf(dir, q.id); return { s, q, a, o: a === null ? undefined : q.options[a.choice - 1] }; }));
    const design = told.filter((x) => ofDesign(x.s)), waits = design.some((x) => x.a === null);
    const asked = (x: (typeof told)[number]): string => `[asked: ${x.q.text.slice(0, 800)}]`;
    const noes = told.flatMap((x) => (x.a === null || x.o?.records !== undefined ? [] : [{ ...x, id: x.a.id, words: x.o === undefined ? x.a.words : `${x.o.label} (${x.o.effect}) ${asked(x)}` }]));
    // its findings are one no, once each has its answer; what waits for a group is written first, and the review takes it along when it goes back
    const later = design.filter((x) => beforeOf(x.o?.records) > 0).map((x) => x.s.id);
    if (waits || noes.some((x) => ofDesign(x.s))) held = design.map((x) => x.s.id).filter((x) => !later.includes(x));
    if (later.length > 0) recordLeaves(later);
    if (later.some((x) => closedWhy(dir, x) !== 'used')) return; // it is another finding now: asked again, before the rest goes to the planner
    const found = noes.filter((x) => !waits || !ofDesign(x.s));
    if (found.length === 0) return;
    // the review they stand in goes back to the older one: what the owner lets be goes along in the same words, else it is lost
    const left = design.flatMap((x) => (leaveKey(x.o?.records) === '' ? [] : [{ ...x, words: `the owner lets this one be, keep it so: ${leaveKey(x.o?.records)}, ${x.o?.label} ${asked(x)}` }]));
    const no: No = { ids: found.map((x) => x.id), sets: [...new Set([...found, ...left].map((x) => x.s.id))], words: [...[...found, ...left].map((x) => x.words), ...heldRows().map((x) => `${x.id} is to be mended before group ${x.group} is built, and not in the groups before it`)].join('; '), plans: plansHash(pd, p), at: found.map((x) => x.a?.at ?? '').sort().at(-1) ?? '' };
    publish(`${dir}/nos/${no.ids[0]}.json`, no);
    carryOut(no);
  }
  /** The words go to the planner by code: no job stands between them, and the agreed words of the screens come back. */
  function carryOut(x: No): void {
    if (x.sets.every((id) => closedWhy(dir, id) !== null)) return;
    const no = `${pd}/${p}-${SCREENS_NO}`, mark = `(gsdt-foreman ${x.ids[0]})`;
    if (chomp(git(top, ['log', '-1', '--format=%H', '--fixed-strings', `--grep=${mark}`]).stdout) === '') { // else killed after its commit
      const half = isFile(no) && readFileSync(no, 'utf8').includes(`(${x.ids[0]})`); // else killed before its commit
      if (x.plans !== plansHash(pd, p) || !planWaits() || (!half && sets(dir).some((s) => x.sets.includes(s.id) && !goesOn(dir, s)))) {
        for (const id of x.sets) closeSet(dir, id, 'the plans or the screens changed before your no was written down: asked again');
        return;
      }
      noLinks();
      const [cmd, args] = selfArgv('ui', ['agree', n, '--no', `the owner, through gsdt-foreman ${x.ids.map((id) => `(${id})`).join(' ')}: ${x.words.replace(/\s+/g, ' ')}`]);
      const r = spawnSyncX(cmd, args, { cwd: top, encoding: 'utf8', timeout: 60_000 });
      if (r.status !== 0) halt(`your no to what the plan changes in the screens could not be written down: ${chomp(r.stderr) || `exit ${r.status}`}`);
      commitOwn([no, `${pd}/${p}-UI-SPEC.md`, `${pd}/${p}-DESIGN-REVIEW.md`].filter((f) => isFile(f)), `docs(${p}): the owner's no to what the plan changes in the screens ${mark}`);
      say('✔ written down: your no to what the plan changes in the screens; it goes to the planner');
    }
    for (const id of x.sets) closeSet(dir, id, 'used');
  }

  /** Each answer about a finding that was or is left as it is, in the order they were said: to a question about that one, or picked at the
      screens (`pick`; only the foreman's own questions have such a choice). */
  type Word = { s: QuestionSet; a: Answer; words: string; left: boolean; /** mended before this group */ group?: { nr: number; title: string }; pick: boolean; /** read out of plain words, not a choice */ plain?: boolean; over: string; f: Finding; says: string };
  function wordsSaid(): Word[] {
    const plain = (existsSync(`${dir}/plain`) ? readdirSync(`${dir}/plain`).filter((x) => /-[0-9a-f]{12}\.json$/.test(x)).sort() : []).flatMap((x): Word[] => {
      const k = readJson<{ set: string; answer: string; f: Finding }>(`${dir}/plain/${x}`), s = sets(dir).find((y) => y.id === k?.set), a = k === null ? null : answerOf(dir, k.answer);
      // its own id: one answer may name more than one
      return k === null || s === undefined || a === null || held.includes(s.id) ? [] : [{ s, a: { ...a, id: x.replace('.json', '') }, words: a.words.replace(/\s+/g, ' '), left: false, pick: true, plain: true, over: `${k.f.file}#${k.f.key}`, f: k.f, says: `that ${k.f.key} (${k.f.file}) is mended after all` }];
    });
    return sets(dir).flatMap((s) => s.questions.flatMap((q): Word[] => {
      const a = answerOf(dir, q.id), over = s.over?.[0] ?? '', at = over.indexOf('#');
      if (a === null || held.includes(s.id)) return []; // held: recordNo takes it, together with the answers still to come
      const words = a.words.replace(/\s+/g, ' '), left = leaveKey(q.options[a.choice - 1]?.records) !== '', f = s.step === 'ui-approve' || s.step.startsWith('job-more-') ? q.options[a.choice - 1]?.mends : undefined;
      if (f !== undefined) return [{ s, a, words, left: false, pick: true, over: `${f.file}#${f.key}`, f, says: `that ${f.key} (${f.file}) is mended after all` }];
      if (leaveOf(q) === '' || q.shows === undefined || at < 0) return [];
      const o = q.options[a.choice - 1], nr = beforeOf(o?.records);
      if (nr > 0) return [{ s, a, words, left: true, group: { nr, title: /\("(.+?)"\)/.exec(o?.effect ?? '')?.[1] ?? '' }, pick: false, over, f: { file: over.slice(0, at), key: over.slice(at + 1), text: q.shows }, says: `that ${leaveOf(q)} (${over.slice(0, at)}) is mended before group ${nr} is built` }];
      return [{ s, a, words, left, pick: false, over, f: { file: over.slice(0, at), key: over.slice(at + 1), text: q.shows }, says: `that ${leaveOf(q)} (${over.slice(0, at)}) ${left ? 'stays as it is' : 'is mended after all'}` }];
    })).concat(plain).sort((x, y) => x.a.at.localeCompare(y.a.at));
  }
  /** "Leave it" and "mend it after all", in the order they were said: the last word stands in the file. After every other yes:
      these change a file that a yes may be about. Killed at any place: the next start does what is missing, and nothing twice. */
  function recordLeaves(only?: string[]): void {
    for (const x of halves(p)) if (isFile(`${pd}/${x}`)) rmSync(`${pd}/${x}`); // killed in the middle of a write
    const review = `${pd}/${p}-REVIEW.md`, ledger = `${pd}/${p}${FINDINGS_SUFFIX}`;
    const said = wordsSaid().filter((x) => only?.includes(x.s.id) !== false);
    const ofReview = (x: Word): boolean => x.f.file === path.basename(review);
    const commitOf = (x: Word, sha = ''): string => chomp(git(top, ['log', '-1', '--format=%H', '--fixed-strings', '--all-match', `--grep=(gsdt-foreman ${x.a.id})`, ...(sha === '' ? [] : [`--grep=Review: ${sha}`])]).stdout);
    // under which reviews this answer was written, one file for each: `stands/<answer>@<commit of the review>.json`; and `@over`: never again
    const wrote = (x: Word): string[] => (existsSync(`${dir}/stands`) ? readdirSync(`${dir}/stands`) : []).filter((y) => y.startsWith(`${x.a.id}@`) && !y.endsWith('@over.json')).flatMap((y) => readJson<{ review: string; at: string }>(`${dir}/stands/${y}`) ?? []).sort((y, z) => y.at.localeCompare(z.at)).map((y) => y.review);
    const under = (x: Word, sha: string): unknown => publish(`${dir}/stands/${x.a.id}@${sha}.json`, { review: sha, at: new Date().toISOString() });
    const over = (x: Word, why: string): unknown => publish(`${dir}/stands/${x.a.id}@over.json`, { why, at: new Date().toISOString() });
    const write = (x: Word): boolean => {
      noLinks();
      const note = (file: string, half: string): void => ownEdit(dir, file, half), done = x.left ? leaveIt(pd, p, x.f, { id: x.a.id, words: x.words, ...(x.group === undefined ? {} : { group: x.group }) }, note) : takeBack(pd, p, x.f, note);
      if (done === null) {
        say(`• not written down: ${x.says}: the finding is another one now, or gone. You are asked again when a job still needs it`);
        return false;
      }
      if (isFile(done.file)) commitOwn([done.file], `docs(${p}): the owner says ${x.says} (gsdt-foreman ${x.a.id})${done.sha === '' ? '' : `\n\nReview: ${done.sha}`}`);
      if (done.sha !== '') under(x, done.sha); // also when the line stood there already, from an answer before
      say(`✔ written down: ${x.says}`);
      return true;
    };
    for (const x of said) {
      // its question stays open, as after any "not yet", or closes for another reason: so the answer has its own mark
      if (x.pick) {
        if (isFile(`${dir}/stands/${x.a.id}@over.json`)) continue;
        if (commitOf(x) === '' /* else killed after it was written */) write(x);
        over(x, 'taken off the list');
        continue;
      }
      if (closedWhy(dir, x.s.id) !== null) continue;
      closeSet(dir, x.s.id, commitOf(x) !== '' || wrote(x).length > 0 /* killed after it was written */ || write(x) ? 'used' : `it could not be written down: ${x.f.key} is not the finding any more that you read`);
    }
    if (only !== undefined) return;
    // The code review was saved again (its mends change it): the last word on a finding goes along to the new commit when the very
    // same finding is in it. The answer ends for good once its line is gone, or a review had another finding under that number:
    // an equal line that stands there later is about something else.
    const sha = savedBy(top, review);
    if (sha === '' || !clean(review)) return;
    const text = (): string => lf(isFile(ledger) ? readFileSync(ledger, 'utf8') : ''), kept = lf(git(top, ['show', `HEAD:${path.relative(top, ledger)}`]).stdout);
    for (const x of said) {
      if (!x.left || !ofReview(x) || closedWhy(dir, x.s.id) !== 'used' || isFile(`${dir}/stands/${x.a.id}@over.json`) || said.some((y) => y.over === x.over && y.f.text === x.f.text && y.a.at > x.a.at)) continue;
      if (commitOf(x, sha) !== '') under(x, sha); // killed right after it
      const by = commitOf(x), last = wrote(x).at(-1) ?? /^Review: ([0-9a-f]{40,})$/m.exec(by === '' ? '' : git(top, ['log', '-1', '--format=%B', by]).stdout)?.[1] ?? '';
      const stands = (t: string, at: string): boolean => leftUnder(t, at, x.f.key, x.words);
      if (last === '' || !stands(text(), last) || !stands(kept, last)) {
        over(x, 'its line is gone');
        continue;
      }
      if (last === sha) continue;
      // each review since then, also those that no foreman saw
      const since = [...chomp(git(top, ['log', '--reverse', '--format=%H', `${last}..HEAD`, '--', review]).stdout).split('\n').filter((c) => c !== ''), sha];
      if (since.some((c) => { const all = codeFindingTexts(reviewAt(pd, c, review), x.f.key); return all.length > 1 || (all[0] ?? x.f.text) !== x.f.text; })) {
        over(x, 'a review had another finding under this number');
        continue;
      }
      if (codeFindingTexts(reviewAt(pd, sha, review), x.f.key).length === 0) continue; // not in this one: it may come back
      if (!stands(text(), sha) && findingsAnswers('code', sha, text()).some((y) => y.id === x.f.key)) over(x, 'the new review has another answer to it');
      else write(x); // the line may be there from before a kill
    }
  }

  function save(step: string, ask: Ask[], over?: string[], shown?: string, commit = chomp(git(top, ['rev-parse', 'HEAD']).stdout), about?: string, of?: string): QuestionSet {
    const s = saveQuestions({ dir, project: path.basename(main), top, pd, phase: n, step, commit, ...(over === undefined ? {} : { over }), ...(shown === undefined ? {} : { shown }), ...(about === undefined ? {} : { about }), ...(of === undefined ? {} : { of }), ask: ask.map((q) => sized(q, againOf())) });
    o.popup(`Phase ${n}: ${ask.length === 1 ? 'a question' : `${ask.length} questions`} for you`);
    return s;
  }

  /** What a mend may bring again: only what was done already. After the build the checks of the app; before it the planner and the
      review of the screens. The time is that of its last job here; a check made by hand has none. */
  function againOf(): Again {
    const has = (x: string): boolean => isFile(`${pd}/${p}-${x}.md`), done = records().filter((r) => r.ms !== null && r.how === 'ended' && ['moved_on', 'question'].includes(r.result));
    const check = (name: string, ...kinds: string[]): Again['checks'][number] => ({ name, ms: done.findLast((r) => kinds.includes(r.kind))?.ms ?? null });
    const word = (x: string): boolean => ['approved', 'waived'].includes(uiFm(`${pd}/${p}-${x}.md`, 'status'));
    if (!built()) return { checks: [...(builtPlans(pd, p).total > 0 ? [check('the planner', 'replan', 'plan')] : []), ...(has('DESIGN-REVIEW') ? [check('the review of the screens', 'design-validate')] : [])], yes: has('UI-AGREED') ? 'the words of the screens' : '' };
    const look = ['bad', 'complete', 'changes'].includes(uiLookState(top, pd, p));
    return {
      checks: [...(has('UI-CHECK') ? [check('the browser check', 'ui-check')] : []), ...(look ? [check('the look at the pictures', 'ui-look')] : []), ...(has('UX-AUDIT') ? [check('the live audit', 'ux-audit')] : []), ...(has('ACCEPTANCE') ? [check('the owner test', 'acceptance')] : []),
        ...(has('UI-REVIEW') ? [check('the visual review', 'ui-review')] : []), ...(has('REVIEW') ? [check('the code review', 'code-review')] : []), ...(has('SECURITY') ? [check('the security check', 'secure')] : []), ...(has('VERIFICATION') ? [check('the check of the whole phase', 'verifier')] : [])],
      yes: word('UI-APPROVAL') ? 'the screens' : '',
    };
  }
  async function owner(s: QuestionSet): Promise<boolean> {
    if (['replan', 'plan-open'].includes(s.step)) tellHoles(); // before the question, never in it: its text goes to the planner as what was asked
    for (const q of s.questions) if (answerOf(dir, q.id) === null) say(`\n? ${questionText(q)}`);
    if (!o.wait) return false;
    while (stands(dir, s) && s.questions.some((q) => answerOf(dir, q.id) === null)) await sleep(1000);
    return true;
  }

  function checkPayer(env: Record<string, string>): void {
    const r = spawnSyncX('claude', ['auth', 'status'], { cwd: top, env, encoding: 'utf8', timeout: 30_000 });
    let how = '';
    try {
      how = String((JSON.parse(r.stdout) as { authMethod?: string }).authMethod ?? '');
    } catch {
      // said below
    }
    if (how !== 'claude.ai' && how !== 'oauth_token') halt(`jobs must run on the subscription, and claude says: ${how || 'nothing (is it signed in?)'}`);
  }

  async function probe(args: string[], env: Record<string, string>, secrets: string[], shut: string[]): Promise<void> {
    const nonce = randomBytes(6).toString('hex'), file = `${dir}/probe.sh`;
    const t = probeScript({ nonce, main, wt: top, state: dir, secrets, remote: chomp(git(main, ['remote', 'get-url', 'origin']).stdout), base: B, shut });
    writeFileSync(file, t.text);
    let ev: Event[] = [];
    for (;;) {
      // with a watcher, like a job: killed in the middle, it still ends and still holds the worktree
      const pdir = `${dir}/probes/${Date.now()}-${nonce}`;
      await startJob(pdir, { id: 'probe', step: 'probe', top, token, cmd: 'claude', args, env: { ...env, [JOB_ENV]: 'probe' }, limitMs: 180_000, idleMs: 180_000, graceMs: 3000, input: `Run this once with the Bash tool, then say done: bash ${file}\n(gsdt-foreman probe: ${file} )` });
      await waitJob(pdir);
      ev = events(isFile(`${pdir}/out`) ? readFileSync(`${pdir}/out`, 'utf8') : '');
      const until = limitOf(ev);
      if (until === 0) break;
      publish(`${dir}/waits/${Date.now()}.json`, { from: Date.now(), until });
      await waitLimit(until);
    }
    const bad = probeProblem(ev.flatMap((e) => (e.type === 'user' ? toolText(e) : [])).join('\n'), nonce, t.want);
    if (bad !== '') halt(`the limits of a job do not hold here, so none is started: ${bad}`);
    say('✔ limits tested: work goes through, secrets, network, other folders and the remote are closed');
  }

  /** The rounds of a phase in groups as they are: what the last commit has, and what waits in the run folders. Null = not in groups. */
  function roundsNow(): { s: ReturnType<typeof roundsSoFar>; ask: (label: string) => string } | null {
    const old = lf(git(top, ['show', `HEAD:./${path.relative(top, pd)}/${p}-REVIEWS.md`]).stdout), was = groupReview(pd, p, old);
    if (was === null) return null;
    const ask = (label: string): string => roundPrompt(top, pd, n, p, label, label === 'seams' ? plansInOne(top, pd, p, was.groups) : '');
    return { ask, s: roundsSoFar(pd, p, 'Codex', was.rounds.flatMap((r) => r.asks).flatMap((x) => madeRounds(top, x, ask(x))), old) };
  }
  function notCommitted(): boolean { return chomp(git(top, ['status', '--porcelain', '--', reviewFile]).stdout) !== ''; }
  /** All rounds are good: the file, whole, and its commit. Again after a kill: the same text, and nothing twice. */
  function saveRounds(text: string): void {
    const is = isFile(reviewFile) ? lf(readFileSync(reviewFile, 'utf8')) : '';
    if (is !== text) {
      if (notCommitted()) halt(`${path.relative(top, reviewFile)} has changes that are not committed, and the review would go over them: commit or undo them, then start again`);
      noLinks();
      const half = `${pd}/.gsdt-foreman-rounds.tmp`;
      rmSync(half, { force: true });
      writeFileSync(half, text);
      renameSync(half, reviewFile);
    }
    commitReview(reviewFile, 'plan review by group');
  }
  async function roundJob(env: Record<string, string>, secrets: string[], step: string): Promise<void> {
    if (notCommitted()) halt(`${path.relative(top, reviewFile)} has changes that are not committed, and the review would go over them: commit or undo them, then start again`);
    const g = groupReview(pd, p) as GroupReview;
    if (g.odd.length > 0) halt(`nobody can say which plans a review round is about: ${g.odd.join('; ')}`);
    const now = roundsNow() as NonNullable<ReturnType<typeof roundsNow>>, label = now.s.next;
    for (const r of now.s.used.filter((x) => x.at < began && !told.has(x.label))) {
      told.add(r.label);
      say(`• review of ${r.label}: taken from an earlier run, made on ${new Date(r.at).toISOString().slice(0, 16).replace('T', ' ')} UTC; the plans and the code are as they were`);
    }
    if (label === null) {
      const head = chomp(git(top, ['rev-parse', 'HEAD']).stdout);
      if (now.s.text !== '') saveRounds(now.s.text);
      // nothing to make and nothing to save: another turn would be the same
      if (chomp(git(top, ['rev-parse', 'HEAD']).stdout) === head) halt(`no review round is left to make, and the review does not count: ${roundsProblem(groupReview(pd, p) as GroupReview) ?? 'gsdt-flow-next says why'}`);
      return;
    }
    const text = now.ask(label), mark = roundMark(pd, p, partOf(label));
    say(`• review of ${label}`);
    await codexJob(env, secrets, 'review', step, roundRun(top, label, mark, text), text, { label, mark });
  }
  async function reviewJob(env: Record<string, string>, secrets: string[], step: string, flow: string): Promise<void> {
    if (reviewerFor(main, 'claude').reviewer !== 'codex') halt('part 1 reviews with Codex only (review_provider = codex): do the review by hand');
    if (groupReview(pd, p) !== null) return roundJob(env, secrets, step);
    const bad = isFile(`${pd}/${p}-REVIEWS.md`) ? /^note=(.*)$/m.exec(flow)?.[1] : undefined;
    if (bad !== undefined) halt(bad); // a new review would not be saved over it
    walls(env);
    let run: string;
    try {
      run = reviewRunDirectory(top, pd, p, 'codex');
    } catch (e) {
      if (!/Run gsdt-flow-next --recover-review/.test((e as Error).message)) halt(`the review cannot start: ${(e as Error).message}`);
      return keep(); // it was complete when an earlier foreman died
    }
    const text = reviewPrompt(top, pd, n, p);
    writeFileSync(`${run}/gsd-review-prompt.md`, text);
    await codexJob(env, secrets, 'review', step, run, text);
  }
  /** The second reader of the requirements: the brief of gsdt-reqs, inside the limits of the plan's review. */
  async function gapJob(env: Record<string, string>, secrets: string[], step: string): Promise<void> {
    if (reviewerFor(main, 'claude').reviewer !== 'codex') halt('the foreman reviews with Codex only (review_provider = codex): do the review by hand');
    noLinks();
    const run = `${dir}/gap-${Date.now()}`, [cmd, args] = selfArgv('reqs', ['review', n, '--print-brief']);
    const r = spawnSyncX(cmd, args, { cwd: top, env, encoding: 'utf8', timeout: 60_000 });
    if (r.status !== 0) halt(`the review of the requirements cannot start: ${chomp(r.stderr)}`);
    mkdirSync(run, { mode: 0o700 });
    writeFileSync(`${run}/draft`, aboutHash(pd, [`${p}-REQS-DRAFT.md`]));
    await codexJob(env, secrets, 'reqs-review', step, run, r.stdout);
  }
  function walls(env: Record<string, string>): ReturnType<typeof acceptRoomWall> {
    const wall = acceptRoomWall(env);
    if (wall.codexLegacy) halt('the Codex setup sets sandbox_mode and then ignores the limits of the review: do the review by hand');
    return wall;
  }
  async function codexJob(env: Record<string, string>, secrets: string[], kind: string, step: string, run: string, text: string, round?: Before['round']): Promise<void> {
    const wall = walls(env);
    // git's own settings are outside the reviewer's limits, and it stops when it cannot read them
    const renv = { ...env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' };
    // one of two first rounds: where the other one's answer lies is shut, and that is tried before each of them
    const blind = round === undefined || nthOf(round.label) === 0 ? undefined : [dir, reviewFile].filter(existsSync);
    const args = codexReviewArgs({ wt: top, gitDir, secrets, readRoots: wall.readRoots, mcpOff: wall.mcpOff, out: `${run}/report.tmp`, compact: env[COMPACT_ENV] ?? '', ...(blind === undefined ? {} : { blind }) });
    const see = (f: string): number | null => spawnSyncX('codex', codexSandboxArgs(args, [isDir(f) ? 'ls' : 'cat', f]), { cwd: top, env: renv, encoding: 'utf8', timeout: 20_000 }).status;
    const open = blind === undefined ? `${main}/.git/HEAD` : `${pd}/${p}-GROUPS.md`, shut = [...secrets.filter(readable), ...(blind === undefined ? [] : [gitDir, `${gitDir}/HEAD`, ...blind])];
    if (!wallHolds(see(open), shut.map(see))) halt("the reviewer's limits do not hold here (Codex), or nobody can say so: do the review by hand");
    await job(kind, step, { cmd: 'codex', args, env: renv, input: text, ...(round === undefined ? {} : { round }) }, run); // finish() saves the report
  }
  // functions, not constants: loop() above has started before a line down here is reached
  function keep(): void { commitReview(recoverReview(top, pd, p, 'codex')); }
  /** The owner leaves every open fault of the plan: code writes that into the plan, and no planner has to run for it. With one to
      mend it goes there with the rest. Each step can be done twice, so a kill in between loses nothing. */
  function recordOpen(): void {
    for (const s of sets(dir).filter((x) => x.step === 'plan-open' && closedWhy(dir, x.id) === null)) {
      if (!aboutThese(top, pd, p, s.commit, s.questions)) { // killed right after it was saved, before the look below at "ask"
        closeSet(dir, s.id, 'the plans or the review are others now');
        continue;
      }
      const said = s.questions.map((q) => answerOf(dir, q.id)); // not answersOf: after a kill the plan is changed already, by this very function
      if (said.includes(null) || !s.questions.every((q, i) => (q.options[(said[i]?.choice ?? 0) - 1]?.leaves_out ?? []).length > 0)) continue;
      const words = new Map(s.questions.map((q, i) => [q.findings?.[0] ?? '', (said[i] as Answer).words])), half = `${pd}/.gsdt-foreman-${s.id}.tmp`;
      noLinks();
      rmSync(half, { force: true }); // killed in the middle of a write
      const files = sinceAsked(top, pd, s.commit, (f, was) => (planFile(p, f) ? leftText(was, words) : was));
      if (files === null) {
        closeSet(dir, s.id, 'the plans or the review are others now');
        continue;
      }
      for (const x of files) if (x.is !== x.now) {
        writeFileSync(half, x.now); // whole or not at all
        renameSync(half, `${pd}/${x.f}`);
      }
      commitOwn(files.filter((x) => x.now !== x.was).map((x) => `${pd}/${x.f}`), `docs(${p}): the owner leaves ${[...words.keys()].join(', ')} of the plan as it is (gsdt-foreman ${s.id})`);
      // the owner's answers to the review hold for this plan as they did for the one before it
      const about = aboutHash(pd), given = readJson<Answered>(givenFile), first = readJson<{ review: string; about: string; hand: boolean }>(`${dir}/first.json`);
      if (given !== null && given.about === s.about) write(givenFile, { ...given, about, chain: [...given.chain, about], folded: true });
      if (first?.hand === true && first.about === s.about) write(`${dir}/first.json`, { ...first, about });
      closeSet(dir, s.id, 'used');
      say(`✔ written into the plan: ${[...words.keys()].join(', ')} ${words.size === 1 ? 'stays' : 'stay'} as it is, by your word`);
    }
  }
  function commitReview(file: string, what = 'plan review'): void { commitOwn([file], `docs(${p}): ${what} (Codex)`); }
  function commitOwn(files: string[], message: string): void {
    const g = ['-c', 'core.hooksPath=/dev/null'], open = files.filter((f) => chomp(git(top, ['status', '--porcelain', '--', f]).stdout) !== '');
    if (open.length === 0) return;
    if (git(top, [...g, 'add', '--', ...open]).status !== 0 || git(top, [...g, 'commit', '-q', '-m', message, '--', ...open]).status !== 0) halt(`could not commit ${open.join(', ')}`);
  }

  /** The findings that wait for a group by the owner's word, as the design review says them now. */
  function heldRows(): { id: string; group: number }[] {
    return inspectReview(top, pd, p, 'validate').rows.flatMap((r) => { const c = r.split('|').map((x) => x.trim()), g = /^before group (\d+)$/i.exec(c[7] ?? '')?.[1]; return g === undefined ? [] : [{ id: c[0] ?? '', group: Number(g) }]; });
  }
  /** A job wrote the design review anew and left such a finding out, or open: the owner's word is put back. It ends when a retest says fixed. */
  function keepHolds(was: Before): void {
    const file = `${pd}/${p}-DESIGN-REVIEW.md`, text = isFile(file) ? readFileSync(file, 'utf8') : '';
    if (was.holds === undefined || text === '') return;
    const now = carryHolds(was.holds, text, true), had = heldRows();
    if (now === text) return;
    noLinks();
    if (!putText(file, text, now, (f, half) => ownEdit(dir, f, half))) halt(`${path.relative(top, file)} was changed at this moment: start again`);
    const back = heldRows().filter((x) => !had.some((y) => y.id === x.id));
    commitOwn([file], `docs(${p}): ${back.map((x) => x.id).join(', ')} still waits for its group (gsdt-foreman)`);
    for (const x of back) say(`• ${x.id} was gone from the design review, or open: it still waits for group ${x.group}, as the owner said`);
  }

  /** The findings were folded in by hand: review and plans are committed, and the plans' last commit is the review's or comes after it. */
  function foldedByHand(): boolean {
    if (chomp(git(top, ['status', '--porcelain', '--', pd]).stdout).split('\n').some((l) => /-(PLAN|REVIEWS)\.md"?$/.test(l))) return false;
    // the same files gsdt-flow-next takes for the phase's plans and its review
    const last = (g: string): string => chomp(git(top, ['log', '-1', '--format=%H', '--', `:(glob)${path.relative(top, pd)}/${g}`]).stdout);
    const plans = last(`${p}-[0-9]*-PLAN.md`), review = last(`${p}-REVIEWS.md`);
    return plans !== '' && review !== '' && (git(top, ['merge-base', '--is-ancestor', review, plans]).status === 0 || foldedIn(pd, p));
  }

  /** What takes a phase past the owner's yes to its requirements: an own SPEC, a CONTEXT or a plan. */
  function pastOwner(): string[] {
    return [...new Set([...plainSpecs(pd), ...readdirSync(pd).filter((x) => /-(CONTEXT\.md|DISCUSS-CHECKPOINT\.json|PLAN\.md)$/i.test(x))])].sort();
  }
  function approvedSpec(): boolean {
    const [spec, yes] = [`${pd}/${p}-SPEC.md`, `${pd}/${p}-SPEC-APPROVAL.md`] as const;
    return isFile(spec) && isFile(yes) && domainHashFile(spec) === fileKey(yes, 'spec');
  }
  function studyLevel(): string { return isFile(`${pd}/${p}-BRIEFING.md`) ? briefingLevel(`${pd}/${p}-BRIEFING.md`).level : ''; }
  function mark(): string {
    const f = flowNext([n, '--repo', top], { ...process.env, GSD_SESSION_PROVIDER: 'claude' }, top);
    const h = createHash('sha256').update(f.stdout);
    // the notes of a build are no step forward: a job that only wrote there built nothing
    for (const x of readdirSync(pd).sort()) if (x !== `${p}-BUILD-NOTES.md` && isFile(`${pd}/${x}`)) h.update(x).update(readFileSync(`${pd}/${x}`));
    return h.digest('hex');
  }
  function plansOpen(): number { const b = builtPlans(pd, p); return b.total - b.done; }
  /** files outside .planning are others than at this commit */
  function codeOf(from: string | undefined): boolean { return from !== undefined && git(top, ['diff', '--quiet', from, '--', '.', ':(exclude).planning']).status === 1; }
  /** A remote that does not answer is asked again for a while: without it nobody can tell what a job did there. */
  async function remote(): Promise<Record<string, string>> {
    const awake = new Awake();
    for (let asked = false; ; asked = true, await sleep(3000)) {
      const r = remoteRefs(top);
      if (r !== null) return r;
      if (awake.look() > 10 * 60_000) return halt('the remote does not answer, so nobody can tell whether a job changed it');
      if (!asked) say('• the remote does not answer: asking again for 10 minutes');
    }
  }

  async function job(kind: string, step: string, x: Pick<JobAsk, 'cmd' | 'args' | 'input' | 'env' | 'check' | 'holds'> & { /** the settled points this one carries into the plan as the foreman's, by job */ decided?: Record<string, string[]>; round?: Before['round'] }, run = '', only = '', findings?: Record<string, string>, said?: Said[], brave?: Before['brave'], back?: string): Promise<JobRecord | null> {
    const far = await remote(); // this can take a while
    if ((only !== '' && aboutHash(pd) !== only) || !stillHolds(x)) return null; // the plans, or what an answer is about, moved meanwhile: the answers in the prompt are about others
    const id = `${String(jobs().length + 1).padStart(3, '0')}-${kind}`, jd = `${dir}/jobs/${id}`;
    // gsdt-plan over groups: the first turn of a big one may be silent for half an hour, and what it finished is kept outside the worktree
    const inGroups = PLANNERS.includes(kind) && run !== '' && groupsAhead(top, pd, p, n).groups;
    // the program writes a plan anew, with what the owner left in it: in another file too, when that one is gone
    const gsdt = PLANNERS.includes(kind) && run !== '', leftBefore = (): Said[] => readdirSync(pd).filter((f) => planFile(p, f)).flatMap((f) => [...leftIn1(readFileSync(`${pd}/${f}`, 'utf8'))].map(([id, words]) => ({ sha: '', id, words })));
    mkdirSync(jd, { mode: 0o700 });
    publish(`${jd}/before.json`, { ...(inGroups ? { steps: planSteps(top, p) } : {}), kind, step, done: builtPlans(pd, p).done, started: new Date().toISOString(), mark: mark(), about: aboutHash(pd), tree: treeState(top), refs: allRefs(top), owner: ownerFiles(top), kept: plansAndStamp(pd, p, kind), open: planOpen(pd, p).filter((x) => planFile(p, x.file)), ...(heldRows().length > 0 ? { holds: readFileSync(designFile, 'utf8') } : {}), ...(isFile(designFile) ? { design: hashOf(readFileSync(designFile, 'utf8')) } : {}), ...(said === undefined && !gsdt ? {} : { said: [...(said ?? []), ...(gsdt ? leftBefore() : [])] }), remote: far, run, handed, level: studyLevel(), agreed: builtPlans(pd, p).total === 0 && approvedSpec(), env: envFiles(top), ...(['study', 'draft', 'gap-review', 'approve'].includes(step) ? { past: pastOwner() } : {}), ...(findings === undefined ? {} : { findings }), ...(brave === undefined ? {} : { brave }), ...(back === undefined ? {} : { back }), ...(x.round === undefined ? {} : { round: x.round }), ...(Object.keys(x.decided ?? {}).length === 0 ? {} : { decided: x.decided }) } satisfies Before);
    say(`▶ ${kind}…`);
    await startJob(jd, { ...x, ...(kind === 'gaps' && built() ? { gaps: { p, before: gapLooks(false).looks, limit: gapLimit(), graceMs: GAP_GRACE } } : {}), id, step, top, pd, ...(only === '' ? {} : { about: only }), token, env: { ...x.env, [JOB_ENV]: id }, limitMs: minutes('foreman_job_minutes', main, 150), idleMs: minutes('foreman_silent_minutes', main, inGroups ? 40 : 30), graceMs: 10_000 });
    return finish(id, await waitJob(jd));
  }

  async function finish(id: string, end: JobEnd): Promise<JobRecord> {
    const jd = `${dir}/jobs/${id}`;
    const was = (readJson<Before>(`${jd}/before.json`) ?? halt(`the record of job ${id} is gone`)) as Before;
    const ev = events(isFile(`${jd}/out`) ? readFileSync(`${jd}/out`, 'utf8') : '');
    const last = ev.findLast((e) => e.type === 'result');
    const form = (last?.structured_output ?? null) as { result: string; said: string; questions: Ask[] } | null;
    // what a job may never do is looked at before its result counts
    const refsNow = allRefs(top);
    const refs = movedRefs(top, own, was.refs, refsNow);
    // the files as the job left them; nobody saw that, or somebody changed them since: then nothing it asked or took holds for them
    // the old stamp was put back already, and the foreman was killed after it: then that file counts as the job left it
    const design = `${p}-DESIGN-REVIEW.md`, designNow = isFile(designFile) ? readFileSync(designFile, 'utf8') : '';
    let back = readJson<{ left: string; now: string }>(`${jd}/stamp.json`);
    if (back !== null) for (const x of halves(p)) if (isFile(`${pd}/${x}`)) rmSync(`${pd}/${x}`); // killed in the middle of the write
    if (back !== null && back.now !== designNow) back = null;
    const still = end.state !== undefined && end.state === leftAs(pd, back === null ? {} : { [design]: back.left });
    // and only a job that ran has had the answers: one that was held back at the door changes nothing about them, here and below
    const ran = !['moved', 'no-start', 'no-lock'].includes(end.how);
    if (still && ran) for (const x of was.handed ?? []) { const s = sets(dir).find((y) => y.id === x); if (s !== undefined) publish(`${dir}/taken/${x}@${id}.json`, { about: aboutHash(pd), state: aboutSet(s) }); }
    const level = studyLevel(), smaller = was.level !== undefined && was.level !== '' && was.step !== 'study' && level !== was.level && (!['light', 'targeted', 'full', 'skip'].includes(level) || was.level === 'full');
    const past = was.past === undefined ? [] : pastOwner().filter((x) => was.past?.includes(x) === false);
    const mine = new Set(chomp(git(top, ['rev-list', own, '--not', ...Object.entries(was.refs).filter(([r]) => r !== own && r !== `refs/remotes/origin/${branch}`).map(([, c]) => c)]).stdout).split('\n').filter((c) => c !== ''));
    const far = movedRemote(top, own, B, mine, was.remote, await remote());
    const kept = was.kept === undefined ? [] : keptChanged(was.kept, plansAndStamp(pd, p, was.kind), was.kind);
    let caught = [...ownerFilesChanged(was.owner, ownerFiles(top, was.said)).map((f) => `it wrote the owner's yes in ${f}, and the owner gave none`), ...(smaller ? [`${p}-BRIEFING.md said level: ${was.level}, and now ${level === '' ? 'it is gone' : level}: a yes of the owner hangs on it`] : []), ...(was.agreed === true && builtPlans(pd, p).total > 0 && !approvedSpec() ? [`it changed ${p}-SPEC.md, which the owner approved, and made a plan at once: with a plan there nobody asks them again`] : []), ...kept, ...past.map((f) => `it made ${f}, which comes only after the owner's yes to the requirements`), ...(was.env === undefined ? [] : envFiles(top).filter((f) => was.env?.includes(f) === false).map((f) => `it made the env file ${f}`)), ...(was.kind === 'prepare' && treeState(top) !== was.tree ? ['it changed files before the owner answered'] : []), ...refs.stop, ...far.stop, ...(/nobody could look/.test(end.why) ? ['nobody could look for helpers it may have left running'] : [])];
    // An open fault goes only when a planner closed it or the owner left it. Any other job that took one out: the stop says so, and it goes back once the owner has looked (openAgain).
    const lost = (was.open ?? []).length === 0 ? null : reopened(pd, was.open as Fault[]);
    if (lost !== null && kept.some((x) => /-PLAN\.md: /.test(x))) { // never of a planner: plansAndStamp
      caught.push(...lost.files.map((x) => `${x.file} was not ready to build, and ${x.ids.join(', ')} ${x.ids.length > 1 ? 'are' : 'is'} gone from it; when you go on ${x.ids.length > 1 ? 'they go' : 'it goes'} back in`), ...lost.gone.map((x) => `${x.file} is gone, and ${x.ids.join(', ')} ${x.ids.length > 1 ? 'were' : 'was'} open in it; when you go on you are asked about ${x.ids.length > 1 ? 'them' : 'it'}`));
      if (lost.files.length + lost.gone.length > 0) publish(`${jd}/open.json`, lost); // read a second time after a kill: the first one stays
    }
    // Only the stamp of the design review, and the old one is sure: it goes back, so the flow sends the work to the review. All else halts.
    if (back === null && still && caught.length === 1 && stampOnly(kept, p) && was.design !== undefined) {
      const old = git(top, ['show', `${was.refs[own] ?? ''}:${path.relative(top, designFile)}`]), now = old.status === 0 && hashOf(old.stdout) === was.design ? stampBack(designNow, old.stdout) : null;
      if (now !== null) {
        noLinks();
        rmSync(`${jd}/stamp.json`, { force: true });
        publish(`${jd}/stamp.json`, { left: designNow, now });
        if (putText(designFile, designNow, now, (name, half) => ownEdit(dir, name, half))) back = { left: designNow, now };
      }
    }
    if (back !== null) {
      caught = caught.filter((x) => !stampOnly([x], p)); // a plan that changed since, after a kill, still halts
      commitOwn([designFile], `docs(${p}): the old stamp of the design review is back: that job was not the review (gsdt-foreman ${id})`);
      say(`• ${id} renewed the stamp of ${design}, and it was not the design review: its old lines inputs, source, spec and comparison are back. Only the step design-validate may say that the review saw a change`);
    }
    let result = form?.result ?? 'failed', said = form?.said ?? String(last?.result ?? end.why), until = limitOf(ev);
    if ((was.kind === 'review' || was.kind === 'reqs-review') && caught.length === 0) [result, said, until] = reviewEnd(was, end, jd);
    const plan = PLANNERS.includes(was.kind) && was.run !== '' ? planEnd(end.code, isFile(`${jd}/out`) ? readFileSync(`${jd}/out`, 'utf8') : end.why, readJson(was.run)) : null;
    if (plan !== null) ({ result, said, until } = plan);
    if (until > 0) result = 'usage limit';
    const ids = was.kind === 'prepare' ? was.findings : undefined, no = ids === undefined || (form?.questions ?? []).length === 0 ? '' : findingsProblem(form?.questions ?? [], Object.keys(ids));
    if (no !== '') [result, said] = ['failed', `the questions do not fit the findings: ${no}`];
    const mayKeep = caught.length === 0 && until === 0 && still, wanted = putOffYes(id, form?.questions ?? [], was.step, mayKeep), early = wanted.length < (form?.questions ?? []).length;
    if (mayKeep && early && wanted.length === 0 && result === 'question') result = 'moved_on'; // the rest of its work is done
    const yes = asksProblem(wanted, was.step);
    if (yes !== '') [result, said] = ['failed', yes];
    const refused = no !== '' ? said : yes;
    const asks = no === '' && yes === '' && caught.length === 0 && until === 0 && still ? wanted.map((q) => (ids !== undefined ? { ...q, shows: undefined } : plainAsk(q))) : [];
    // held back until the owner has looked (--seen); by then the files may be others
    if (caught.length > 0 && still) publish(`${jd}/asked.json`, Object.fromEntries(groups(id, wanted.map(plainAsk)).map(([g, qs]) => [g, aboutHash(pd, overAsks(was.kind, qs))])));
    let asked = false;
    if (was.kind === 'prepare' && asks.length > 0) {
      const named = ids === undefined ? asks : asks.map((q) => ({ ...q, names: Object.fromEntries((q.findings ?? []).map((f) => [f, ids[f] ?? ''])) }));
      let put = named;
      // brave: the routine ones are settled here, and kept before the rest is asked
      if (was.brave !== undefined) {
        const sorted = sortFindings(named, (form as { verdicts?: unknown[] } | null)?.verdicts ?? [], was.brave.severity, was.brave.parts ?? {});
        publish(`${dir}/decided/${id}.json`, { job: id, review: was.brave.review, about: aboutHash(pd), open: sorted.ask.length, items: sorted.decided.map((d) => ({ ...d, name: ids?.[d.id] ?? '', job: id })) } satisfies Settled);
        put = sorted.ask;
      }
      if (put.length > 0 && openSet(dir, 'replan', aboutHash(pd)) === null) save('replan', put);
      asked = true;
    } else if (result === 'question' && asks.length > 0) {
      // its rounds are used: what it would ask goes into the one question about that (gapsSpent)
      const fold = was.kind === 'gaps' && gapCount(gapLooks(true, id).looks, gapLimit()).stop !== '' ? asks.filter((q) => q.options.every((o) => o.records === undefined)) : [], rest = asks.filter((q) => !fold.includes(q));
      if (fold.length > 0) publish(`${jd}/folded.json`, fold.map((q) => `${q.text} (${q.options.map((o) => o.label).join(' / ')})`));
      if (rest.length > 0) saveAsks(id, was.kind, rest);
      asked = true;
    }
    const went = mark() !== was.mark && !(plan !== null && result === 'blocked'), goodRound = was.round !== undefined && result === 'moved_on' ? was.round.label : '', further = was.steps !== undefined && planSteps(top, p) > was.steps, moved = asked || went || goodRound !== '' || further;
    const given = readJson<Answered>(givenFile);
    // gsdt-plan commits all of a plan or nothing: what stands there counts, also when it was killed before it could say so
    const replanned = was.kind === 'replan' && ((result === 'moved_on' && moved) || (plan !== null && reviewIn(top, pd, p)));
    const clear = ran && caught.length === 0 && end.about !== '', keeps = KEEPS_WORKED_IN.includes(was.kind);
    if (clear && (keeps || (was.kind === 'replan' && (plan === null || replanned || end.about === was.about))) && given !== null && given.about === was.about) {
      const { about } = end; // as the job left them, not as somebody changed them since
      write(givenFile, { ...given, about, chain: [...given.chain, about], folded: given.folded || replanned });
    }
    // folded in by hand before the foreman first ran: a job's own change of a plan does not undo that
    const first = readJson<{ review: string; about: string; hand: boolean }>(`${dir}/first.json`);
    if (clear && (keeps || replanned) && first?.hand === true && first.about === was.about) write(`${dir}/first.json`, { ...first, about: end.about });
    const u = (last?.usage ?? null) as Record<string, unknown> | null;
    const tokens = u === null ? null : ['input_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens', 'output_tokens'].reduce((t, k) => t + (Number(u[k]) || 0), 0);
    const denials = result === 'blocked' && !moved ? deniedIn(ev, last) : [];
    const rec: JobRecord = { id, kind: was.kind, step: was.step, started: was.started, ms: end.ms, how: end.how, result, said, moved, ...(denials.length === 0 ? {} : { denied: { all: denials.length, last: denials.slice(-3), clean: treeState(top) === was.tree } }), ...(was.done === undefined ? {} : { plans: Math.max(0, builtPlans(pd, p).done - was.done), open: plansOpen() }), ...(plan !== null ? {} : spentOf(ev, last ?? undefined)), ...(codeOf(was.refs[own]) ? { code: true } : {}), ...(refused === '' ? {} : { refused }), ...(goodRound === '' ? {} : { round: goodRound }), ...(further ? { further } : {}), limitUntil: until, ...(was.back === undefined ? {} : { back: was.back, wrote: treeState(top) !== was.tree }), cost: plan !== null ? plan.cost : typeof last?.total_cost_usd === 'number' ? last.total_cost_usd : null, tokens: plan !== null ? plan.tokens : tokens, helpers: end.helpers, left: end.left, caught };
    // applied = a replan ran with them and changed or finished something: from here they are listed before the merge. Before the
    // record: cut off in between, the end of the job is read again
    const rests: Record<string, string> = {};
    for (const x of plan === null ? [] : readJson<{ rests?: { id: string; how: string }[] }>(was.run)?.rests ?? []) if (rests[x.id]?.split(' / ').includes(x.how) !== true) rests[x.id] = [rests[x.id] ?? [], x.how].flat().join(' / ');
    if (ran && (went || replanned || treeState(top) !== was.tree)) for (const [j, ids] of Object.entries(was.decided ?? {})) {
      // only gsdt-plan's answers can be read by code (`plan`): with gsd-core the words of the foreman stay
      const answers = plan === null || !isFile(`${pd}/${p}-FINDINGS.md`) ? [] : findingsAnswers('plan', savedBy(top, `${pd}/${p}-REVIEWS.md`), readFileSync(`${pd}/${p}-FINDINGS.md`, 'utf8'));
      mkdirSync(`${dir}/applied`, { recursive: true, mode: 0o700 });
      write(`${dir}/applied/${j}.json`, { ids, no: plannerNo(readJson<Settled>(`${dir}/decided/${j}.json`)?.items ?? [], answers), ...(Object.keys(rests).length > 0 ? { rests } : {}) });
    }
    keepHolds(was);
    publish(`${jd}/record.json`, rec);
    for (const x of [...refs.note, ...far.note]) say(`• ${x}`);
    say(`  ${was.kind}: ${result}, ${mins(rec.ms)}${end.how === 'ended' ? '' : ` (${end.how})`}${end.helpers > 0 ? `, ${end.helpers} helper(s) had to be ended` : ''}`);
    unresolved();
    return rec;
  }

  /** the owner's last answer about the rounds of a gap; null = none yet */
  function gapWord(): { s: QuestionSet; a: Answer } | null {
    return sets(dir).filter((s) => s.step.startsWith(GAP_SET)).flatMap((s) => { const a = answerOf(dir, s.questions[0]?.id ?? ''); return a === null ? [] : [{ s, a }]; }).at(-1) ?? null;
  }
  /** "one more round" is one */
  function gapLimit(): number { return gapWord()?.a.choice === 1 ? 1 : GAP_LIMIT; }
  /** The looks of the gaps jobs since that answer, one after the other: a job that was cut gives no new rounds, and a round that a gap plan
      made is there as the first look of the next job. A gap that was closed is over: the next one is counted anew. `now` = with the
      last of them, `upTo` = that job, whose record is not written yet. */
  function gapLooks(now: boolean, upTo = ''): { looks: Look[]; jobs: string[] } {
    const since = gapWord()?.a.at ?? '', ids = jobs().filter((j) => /^\d+-gaps$/.test(j) && (upTo === '' || j <= upTo) && (readJson<Before>(`${dir}/jobs/${j}/before.json`)?.started ?? '') > since);
    let looks: Look[] = [], mine: string[] = [];
    for (const [i, j] of ids.entries()) {
      [looks, mine] = [[...looks, ...looksOf(`${dir}/jobs/${j}`)], [...mine, j]];
      if ((i < ids.length - 1 || !now) && looks.at(-1)?.status !== 'gaps_found' && gapCount(looks, gapLimit()).stop === '') [looks, mine] = [[], []];
    }
    return { looks, jobs: mine };
  }
  /** The question when the rounds of mending a gap are used; null = they are not. Also what gapStop (src/ui-loop.ts) says of the rounds
      before the foreman, so that no job runs only to ask it. */
  function gapsSpent(step: string): Ask | null {
    if (!built()) return null;
    const report = `${pd}/${p}-VERIFICATION.md`, { looks, jobs: mine } = gapLooks(true), here = step === 'gaps' ? lookNow(top, pd, p) : null, word = gapWord();
    // somebody checked it again since, by hand or in another step: what those jobs saw last is over
    if (here === null && looks.length > 0 && lookNow(top, pd, p)?.report !== looks.at(-1)?.report) return null;
    const over = looks.at(-1)?.status !== 'gaps_found' && gapCount(looks, gapLimit()).stop === ''; // closed: what is open now is a new one
    const count = gapCount(here === null ? looks : over ? [] : [...looks, here], gapLimit());
    const byPlans = step === 'gaps' && count.stop === '' && !(word !== null && goesOn(dir, word.s)) && gapStop(top, pd, p, n) !== '';
    if (count.stop === '' && !byPlans) return null;
    const second = count.stop === 'mend', rounds = byPlans ? Math.max(GAP_LIMIT, count.rounds) : count.rounds, times = `${rounds} ${rounds === 1 ? 'round' : 'rounds'} of mending`;
    const one = (x: string): string => notOwner(x).replace(/[\x00-\x1f\x7f]+/g, ' ').trim().slice(0, 300), some = (xs: string[], max = 10): string => `${xs.slice(0, max).map((x) => `\n  - ${x}`).join('')}${xs.length > max ? `\n  … and ${xs.length - max} more` : ''}`;
    const from = mine.length === 0 ? '' : (readJson<Before>(`${dir}/jobs/${mine[0]}/before.json`)?.refs[`refs/heads/${branch}`] ?? '');
    const mended = from === '' ? [] : chomp(git(top, ['log', '--reverse', '--no-merges', '--format=%s', `${from}..HEAD`, '--', '.', ':(exclude).planning']).stdout).split('\n').filter((x) => x !== '').map(one);
    const text = isFile(report) ? readFileSync(report, 'utf8') : '', open = openGaps(text).map(one), said = mine.length === 0 ? '' : one(records().findLast((r) => mine.includes(r.id))?.said ?? '');
    const left = git(top, ['status', '--porcelain', '-z', '--no-renames']).stdout.split('\0').filter((x) => x !== '').map((x) => x.slice(3));
    const folded = mine.flatMap((j) => readJson<string[]>(`${dir}/jobs/${j}/folded.json`) ?? []).map(one);
    const at = second ? looks.findIndex((_x, i) => gapCount(looks.slice(0, i + 1), gapLimit()).rounds >= gapLimit()) : -1, since = second ? changedSince(from, looks[at]) : [];
    const what = second ? `The check of phase ${n} after ${times} found no gap. But the job went on and changed the app once more, and nobody checked that.\nChanged after that check: ${since.length === 0 ? 'the app' : since.slice(0, 10).join(', ')}${since.length > 10 ? ` and ${since.length - 10} more` : ''}`
      : `The check of phase ${n} still finds a gap after ${times}. Each mend can open the next small hole, so you decide.`;
    const last = mine.length === 0 ? [] : looksOf(`${dir}/jobs/${mine.at(-1)}`), ends = last.filter((x, i) => i === 0 || x.report !== last[i - 1]?.report).slice(-2).map((x) => Date.parse(x.at)), took = ends.length < 2 ? 0 : Math.max(1, Math.round(((ends[1] as number) - (ends[0] as number)) / 60_000));
    return {
      text: `${what}${mended.length === 0 ? '' : `\nMended:${some(mended)}`}${second ? '' : `\nStill open:${open.length > 0 ? some(open) : ` ${p}-VERIFICATION.md says it`}`}${said === '' ? '' : `\nThe job's last words: ${said}`}\nNot committed: ${left.length === 0 ? 'nothing' : `${left.slice(0, 10).join(', ')}${left.length > 10 ? ` and ${left.length - 10} more` : ''}. It stays there as it is`}${folded.length === 0 ? '' : `\nThe job asks too (answer in your words):${some(folded)}`}`,
      options: [{ label: 'One more round', work: second ? 'that change is checked, and mended when a gap is found' : 'the open gap is mended and the phase checked again', ...(took === 0 ? {} : { minutes: took, took: true }), effect: second ? 'that change is checked, and a gap it makes is mended once more' : 'the gap is mended and checked once more; if it is still there, you are asked again' },
        { label: 'Leave it out of this phase', effect: second ? 'that last change is taken out again, and what it was for becomes a to-do' : 'your decision is written into the plan, a to-do is saved, and the phase is checked again' }],
      recommended: 1,
    };
  }
  /** the files of the app that are others now than at that look */
  function changedSince(from: string, at: Look | undefined): string[] {
    const files = from === '' || at === undefined ? [] : chomp(git(top, ['log', '--name-only', '--format=', `--since=${at.at}`, `${from}..HEAD`, '--', '.', ':(exclude).planning']).stdout).split('\n');
    const open = git(top, ['status', '--porcelain', '-z', '--no-renames', '--', '.', ':(exclude).planning']).stdout.split('\0').map((x) => x.slice(3));
    return [...new Set([...files, ...open])].filter((x) => x !== '' && !noApp(x)).sort();
  }
  /** what a job that mends a gap is told of the rounds, and the next job of "leave it out" */
  function gapWords(kind: string): string {
    if (!built()) return '';
    const word = gapWord(), out = word?.a.choice === 2 && goesOn(dir, word.s), second = /found no gap\. But the job went on/.test(word?.s.questions[0]?.text ?? '');
    const first = word === null || !(existsSync(`${dir}/taken`) ? readdirSync(`${dir}/taken`) : []).some((x) => x.startsWith(`${word.s.id}@`));
    if (out && second) return first ? '\n\nThe owner wants the last change of the app taken out again (their answer to the question about the rounds is above, with its files). Do that first, save what it was for as a to-do, commit, then do this step.' : '';
    if (kind !== 'gaps') return '';
    if (out) return `\n\nThe owner leaves this gap out of the phase. So mend nothing: ${LEAVE_GAP}. Nobody edits the report's status.`;
    const used = gapCount(gapLooks(false).looks, gapLimit()).rounds, last = gapLimit();
    return `\n\nA round is: mend the gap, then check again, with a new ${p}-VERIFICATION.md each time. ${last === 1 ? 'The owner gave one more round. After this round' : `There are ${last} rounds for a gap, over all jobs${used === 0 ? '' : `, and ${used} of them ${used === 1 ? 'is' : 'are'} used`}. After round ${last}`} mend nothing more, whatever the check says: a small hole that it still finds is a gap of the report (status: gaps_found) or a to-do, never one more mend. Commit what is whole, leave what is half done where it is and name its files, and end with result "moved_on": say in plain words what a person still loses. Do not ask for one more round: the foreman does that. A job that goes on is ended after ${GAP_GRACE / 60_000} minutes.`;
  }

  /** "One more round of mending?" beside the findings it would mend: when the owner left each of them as it is, there is nothing to ask. */
  function roundsNotNeeded(): void {
    for (const s of sets(dir)) {
      const job = /^(job-\d.*)-yes\d+$/.exec(s.step)?.[1];
      if (job === undefined || closedWhy(dir, s.id) !== null || s.questions.some((q) => answerOf(dir, q.id) !== null || !q.options.some((o) => o.records === 'repair_round'))) continue;
      const others = sets(dir).filter((x) => x.id !== s.id && (x.step === job || (x.step.startsWith(`${job}-yes`) && /^\d+$/.test(x.step.slice(job.length + 4))))).flatMap((x) => x.questions);
      if (others.length === 0 || !others.every((q) => { const a = answerOf(dir, q.id); return a !== null && leaveKey(q.options[a.choice - 1]?.records) !== ''; })) continue;
      if (openItems(pd, p).length > 0) continue; // something else is open: the question may be about that
      closeSet(dir, s.id, 'nothing was picked to be mended');
      say('• one more round of mending is not asked: you left all of it as it is');
    }
  }
  function asksProblem(asks: Ask[], step: string): string { return recordsProblem(asks, step) || leaveProblem(asks, pd, p, step); }
  /** The questions of a job. Its end may be read a second time, after a crash: nothing is asked twice. */
  function saveAsks(id: string, kind: string, asks: Ask[], asked: Record<string, string> | null = null): void {
    if (kind === 'design-validate') asks = asks.map((q) => withGroup(q, pd, p));
    // a finding that was left and is named in a question about something else: words for the owner, once, and no more than words
    const own = asks.map(leaveOf).filter((k) => k !== ''), told = new Set<string>();
    const noted = (q: Ask): Ask => {
      const more = leftNamed(pd, p, q.text).map((f) => f.key).filter((k) => !told.has(k) && !own.some((x) => `${k} `.startsWith(`${x} `)));
      for (const k of more) told.add(k);
      return more.length === 0 ? q : { ...q, text: [q.text, ...more.map((k) => `${k} stays left; to have it mended, use its choice at the question about the screens`)].join('\n') };
    };
    for (const [step, qs] of groups(id, asks)) {
      if (qs.length === 0 || sets(dir).some((s) => s.step === step || s.of === step)) continue;
      const waits = qs.some((q) => q.options.some((x) => x.records === 'screens_agreed')) ? agreeWaits(top, pd, p) : '';
      if (waits !== '') {
        say(`• the yes to the screens is not asked yet, the design review comes first: ${waits.split('. ')[0]}`);
        continue;
      }
      // looked at once: this text the owner reads, the answer is about it, and it is asked for again when it is written down
      const found = qs.filter((q) => leaveOf(q) !== '').map((q) => findFinding(pd, p, leaveOf(q), kind))[0];
      if (typeof found === 'string') {
        say(`• its question is not asked: ${found}`);
        continue;
      }
      const over = found === undefined ? overAsks(kind, qs) : overFinding(found), ask = found === undefined ? qs.map(withGap) : qs.map((q) => withFinding(found, q));
      if (asked !== null && asked[step] !== aboutHash(pd, over, {}, textsOf(over, ask))) continue; // it speaks of what was there then
      if (step !== `job-${id}` && askedBoth(step, ask, asks.length)) continue;
      save(step, ask.map(noted), over);
    }
  }
  /** the question about the words of the screens, while the last check still has a gap open: it says so */
  function withGap(q: Ask): Ask {
    const file = `${p}-VERIFICATION.md`, text = built() && q.options.some((o) => o.records === 'screens_agreed') && isFile(`${pd}/${file}`) ? readFileSync(`${pd}/${file}`, 'utf8') : '';
    return frontmatterValues(lf(text).split('\n')).get('status') !== 'gaps_found' ? q : { ...q, text: `${q.text}\n${gapLine(openGaps(text), q.text, file)}` };
  }
  /** a finding about the screens to be built is also about what the plans change in them */
  function overFinding(f: Finding): string[] { return [`${f.file}#${f.key}`, ...(f.file === `${p}-DESIGN-REVIEW.md` ? [`${p}-plan-changes`] : [])]; }
  /** the finding itself beside the job's words about it, and its whole key in the choice */
  function withFinding(f: Finding, q: Ask): Ask { return { ...q, shows: f.text, options: q.options.map((x) => (leaveKey(x.records) === '' ? x : { ...x, records: `leave:${f.key}` })) }; }
  // a yes that is written down is asked by itself: it is about its own files, the other questions are not
  function groups(id: string, asks: Ask[]): [string, Ask[]][] {
    const yes = asks.filter((q) => q.options.some((x) => x.records !== undefined)), rest = asks.filter((q) => !yes.includes(q));
    return [[`job-${id}`, rest], ...yes.map((q, i): [string, Ask[]] => [`job-${id}-yes${i + 1}`, [q]])];
  }
  /** What the questions of a job are about: what their records say, else the files their step works on; none of both = the plans. */
  function overAsks(kind: string, qs: Ask[]): string[] | undefined {
    const rec = [...new Set(qs.flatMap((q) => q.options).flatMap((x) => overOf(x.records)))];
    if (rec.length > 0) return rec;
    const found = qs.map(leaveOf).filter((k) => k !== '').map((k) => findFinding(pd, p, k, kind)).find((f) => typeof f !== 'string');
    if (found !== undefined) return overFinding(found);
    const own: Record<string, string[]> = {
      study: ['BRIEF.md', 'BRIEFING.md'], draft: ['BRIEF.md', 'BRIEFING.md', 'REQS-DRAFT.md'], 'stack-context': ['CONTEXT.md'], 'gap-review': ['REQS-DRAFT.md', 'GAP-REVIEW.md'], approve: ['REQS-DRAFT.md', 'REQS-SHEET.md'],
      discuss: ['SPEC.md', 'BRIEF.md'], keep: ['CONTEXT.md'], layout: ['SPEC.md', 'CONTEXT.md', 'LAYOUT.md'], 'design-system': ['SPEC.md', 'CONTEXT.md'], 'ui-phase': ['SPEC.md', 'CONTEXT.md', 'LAYOUT.md'],
    };
    const files = own[kind];
    return files === undefined ? undefined : [...files.map((x) => `${p}-${x}`), ...(['layout', 'design-system'].includes(kind) ? [`dir:${path.relative(pd, `${top}/.planning/sketches`)}`] : []), ...(kind === 'stack-context' ? ['../../STACK-CHOICE.md'] : [])];
  }

  /** The open faults that this job took out of a plan go back into it, when nobody changed the plan since; about each other one the owner is asked (goneNext). Killed at any place: the next "seen" does what is missing. */
  function openAgain(id: string): void {
    const jd = `${dir}/jobs/${id}`, lost = readJson<ReturnType<typeof reopened>>(`${jd}/open.json`);
    if (lost === null) return;
    for (const x of lost.files) {
      const file = `${pd}/${x.file}`, words = `${x.ids.join(', ')} ${x.ids.length > 1 ? 'stand' : 'stands'} open again in ${x.file}`;
      rmSync(`${pd}/${halfOf(x.file)}`, { force: true });
      const text = isFile(file) ? readFileSync(file, 'utf8') : '';
      if (text !== x.now) {
        noLinks();
        if (text !== x.left || !putText(file, x.left, x.now, (f, half) => ownEdit(dir, f, half))) continue; // another one since
      }
      commitOwn([file], `docs(${p}): ${words} (gsdt-foreman ${id})`);
      say(`• ${words}: only a planner that mended ${x.ids.length > 1 ? 'them' : 'it'}, or you, may take ${x.ids.length > 1 ? 'them' : 'it'} out`);
    }
    const faults = stillGone(pd, readJson<Before>(`${jd}/before.json`)?.open ?? []);
    if (faults.length === 0) return;
    publish(`${jd}/gone.json`, faults);
    const asked = readJson<Fault[]>(`${jd}/gone.json`) as Fault[]; // from before a kill, maybe
    if (!sets(dir).some((s) => s.step === `gone-${id}`)) save(`gone-${id}`, goneAsks(id, pd, asked), []);
  }
  /** The question about such faults that waits for the owner; null = none, and what they said is done. About no file: a plan that changes once more does not take it away. */
  function goneNext(): QuestionSet | null {
    for (const s of sets(dir).filter((x) => x.step.startsWith('gone-') && closedWhy(dir, x.id) === null)) {
      const jd = `${dir}/jobs/${s.step.slice('gone-'.length)}`, faults = readJson<Fault[]>(`${jd}/gone.json`) ?? [], said = s.questions.map((q) => answerOf(dir, q.id));
      let put = readJson<ReturnType<typeof backInto>>(`${jd}/mend.json`);
      if (put === null) {
        if (stillGone(pd, faults).length === 0) {
          closeSet(dir, s.id, 'they stand open in a plan again, or you left them');
          continue;
        }
        if (said.includes(null)) return s;
        const mend = faults.filter((_f, i) => said[i]?.choice !== 2), done = faults.filter((f) => !mend.includes(f)).map((f) => f.id);
        put = backInto(pd, p, mend);
        const open = put.find((x) => !clean(`${pd}/${x.file}`));
        if (open !== undefined) halt(`${open.ids.join(', ')} ${open.ids.length > 1 ? 'go' : 'goes'} back into ${open.file}, as you said, and it has changes that are not committed: commit or undo them, then start again`);
        if (done.length > 0) say(`• ${done.join(', ')}: closed, as you said`);
        publish(`${jd}/mend.json`, put);
      }
      for (const x of put) {
        const file = `${pd}/${x.file}`;
        if (!isFile(file) || readFileSync(file, 'utf8') !== x.now) {
          noLinks();
          rmSync(`${pd}/${halfOf(x.file)}`, { force: true });
          if (!isFile(file) || readFileSync(file, 'utf8') !== x.left || !putText(file, x.left, x.now, (f, half) => ownEdit(dir, f, half))) {
            rmSync(`${jd}/mend.json`, { force: true });
            halt(`${x.file} was changed at this moment: start again`);
          }
        }
        const words = `${x.ids.join(', ')} ${x.ids.length > 1 ? 'stand' : 'stands'} open again in ${x.file}`;
        commitOwn([file], `docs(${p}): ${words}, by the owner's word (gsdt-foreman ${s.id})`);
        say(`• ${words}, as you said: the planner mends ${x.ids.length > 1 ? 'them' : 'it'} before the build`);
      }
      closeSet(dir, s.id, 'used');
    }
    return null;
  }
  /** What the owner said there about a fault is their answer to the question about the plan's open faults too, that one time: a fault that comes back later is asked about. */
  function saidOnce(open: QuestionSet): void {
    for (const s of sets(dir).filter((x) => x.step.startsWith('gone-'))) {
      const jd = `${dir}/jobs/${s.step.slice('gone-'.length)}`;
      if (!isFile(`${jd}/mend.json`)) continue;
      publish(`${jd}/said.json`, { set: open.id });
      if (readJson<{ set: string }>(`${jd}/said.json`)?.set !== open.id) continue;
      for (const [i, f] of (readJson<Fault[]>(`${jd}/gone.json`) ?? []).entries()) {
        const a = answerOf(dir, s.questions[i]?.id ?? ''), q = open.questions.find((x) => x.text.split('\n').at(-1)?.replace(/^F\d+: /, '') === f.text);
        if (a !== null && a.choice !== 2 && q !== undefined && publish(`${dir}/answers/${q.id}.json`, { ...a, id: q.id })) say(`• ${q.findings?.[0]}: you said it already: ${a.words}`);
      }
    }
  }
  /** A job that went too far, or left something running, stays open over every restart until the owner has looked. */
  function unresolved(): void {
    for (const r of records()) {
      // no "seen" for this one: while it runs, nobody else may write
      const left = r.left.filter((p) => mayLive(p));
      if (left.length > 0) setHelpers(top, token, left);
      if (left.length > 0) halt(`process ${left.map((p) => p.pid).join(', ')} started during job ${r.id}, uses this worktree and still runs: look what it is and end it, then start again`);
      if (r.caught.length === 0 || isFile(`${dir}/seen/${r.id}.json`)) continue;
      const what = r.caught;
      if (o.seen === r.id) {
        // the owner has looked: what the job asked is still a question, and paying the job again would only ask it again
        const form = events(isFile(`${dir}/jobs/${r.id}/out`) ? readFileSync(`${dir}/jobs/${r.id}/out`, 'utf8') : '').findLast((e) => e.type === 'result')?.structured_output as { result?: string; questions?: Ask[] } | null | undefined;
        const asks = r.kind !== 'prepare' && form?.result === 'question' ? putOffYes(r.id, form.questions ?? [], r.step, true).map(plainAsk) : [];
        const held = readJson<Record<string, string>>(`${dir}/jobs/${r.id}/asked.json`) ?? {}, then = aboutHash(pd);
        openAgain(r.id);
        for (const k of Object.keys(held)) if (held[k] === then) held[k] = aboutHash(pd); // a question about the plans: the open faults are no change of ours to what it asks
        const no = asksProblem(asks, r.step);
        if (no !== '') say(`• its question is not asked: ${no}`);
        else saveAsks(r.id, r.kind, asks, held);
        publish(`${dir}/seen/${r.id}.json`, { at: new Date().toISOString(), what });
      }
      else halt(`job ${r.id}: ${what.join('; ')}. Nothing was undone. Look at it, put right what is wrong, then: gsdt-foreman ${n} --seen ${r.id}`);
    }
  }

  /** The report becomes the phase's review only when the recovery accepts it. Also run again after a crash. */
  function reviewEnd(was: Before, end: JobEnd, jd: string): [string, string, number] {
    if (was.round !== undefined) return roundEnd(was.round, was.run, end, jd);
    const gap = was.kind === 'reqs-review';
    const report = `${was.run}/report.tmp`, file = `${pd}/${p}-${gap ? 'GAP-REVIEW' : 'REVIEWS'}.md`;
    let why = end.why || `Codex ended with ${end.code}`;
    const text = isFile(report) ? lf(readFileSync(report, 'utf8')) : '';
    // this very report, about the draft it was written for
    const handedIn = (): boolean => isFile(file) && gapReviewProblem(file) === null && readFileSync(`${was.run}/draft`, 'utf8') === aboutHash(pd, [`${p}-REQS-DRAFT.md`]) && fileKey(file, 'draft') === domainHashFile(`${pd}/${p}-REQS-DRAFT.md`) && lf(readFileSync(file, 'utf8')).endsWith(`\n\n${text.trim()}\n`);
    if (end.how === 'ended' && end.code === 0 && text !== '') {
      try {
        if (!gap) {
          saveReview(was.run, text, 'default');
          recoverReview(top, pd, p, 'codex');
        } else if (!handedIn()) { // else before a crash
          noLinks();
          if (readFileSync(`${was.run}/draft`, 'utf8') !== aboutHash(pd, [`${p}-REQS-DRAFT.md`])) throw new Error('the draft changed while it was reviewed');
          handInReview(top, n, report, 'codex');
        }
      } catch (e) {
        why = (e as Error).message;
      }
      if (isFile(file) && (!gap || handedIn())) {
        // saved now, or before a crash: this report, and not one that somebody else put there
        if (!lf(readFileSync(file, 'utf8')).includes(text.trim())) halt(`${file} came from somewhere else while Codex reviewed: look at it. Codex's own report is ${report}`);
        commitReview(file, gap ? 'review of the requirements' : undefined);
        return ['moved_on', '', 0];
      }
    }
    return ['failed', why, limitSaid(end, jd, text)];
  }

  /** One round ended. A good one waits in its folder; with the last one the file is written and committed, before the record of this job. */
  function roundEnd(r: { label: string; mark: string }, run: string, end: JobEnd, jd: string): [string, string, number] {
    const half = `${run}/report.tmp`, whole = `${run}/report.md`;
    let why = end.why || `Codex ended with ${end.code}`;
    const ended = end.how === 'ended' && end.code === 0, text = isFile(whole) ? readFileSync(whole, 'utf8') : isFile(half) ? readFileSync(half, 'utf8') : '';
    if (ended && text.trim() === '') why = 'Codex ended and said nothing';
    else if (ended) {
      if (!isFile(whole)) renameSync(half, whole);
      why = roundFault(pd, p, 'Codex', { ...r, body: text, at: 0 });
      const s = why === '' ? roundsNow()?.s : undefined;
      if (s !== undefined && s.next !== r.label) {
        if (s.text !== '') saveRounds(s.text);
        return ['moved_on', '', 0];
      }
      const ask = roundsNow()?.ask(r.label);
      if (why === '') why = ask !== undefined && !madeRounds(top, r.label, ask).some((x) => x.body === lf(text)) ? 'what it was given to read changed while it was made' : 'it has the same words as the other first round';
    }
    return ['failed', `the review of ${r.label} does not count: ${why}`, limitSaid(end, jd, text)];
  }
  /** When Codex may be asked again, in its own last words: the rest of a report quotes the project's own texts. 0 = it named no limit. */
  function limitSaid(end: JobEnd, jd: string, text: string): number {
    const l = parseLimit((isFile(`${jd}/out`) ? readFileSync(`${jd}/out`, 'utf8') : '').slice(-1500) + (text.length < 1500 ? `\n${text}` : ''), Math.floor(Date.now() / 1000));
    return end.how !== 'ended' || l.rc === 2 ? 0 : l.rc === 0 ? l.epoch * 1000 : Date.now() + 15 * 60_000;
  }

  /** Not a try, and it costs nothing: the time is kept in the job's record, so a new foreman waits too. */
  async function waitLimit(until: number): Promise<void> {
    if (Date.now() >= until) return;
    say(`• usage limit: waiting until ${new Date(until).toLocaleString()}`);
    while (Date.now() < until) await sleep(Math.min(5000, until - Date.now() + 1));
  }

  function records(): JobRecord[] {
    return jobs().flatMap((j) => readJson<JobRecord>(`${dir}/jobs/${j}/record.json`) ?? []).map((r) => ({ ...r, left: r.left ?? [], caught: r.caught ?? [], tokens: r.tokens ?? null }));
  }
  function report(): void {
    if (readJson<{ hand: boolean }>(`${dir}/first.json`)?.hand === true) say('• the review was folded in by hand before the foreman first ran: it asked you nothing about it');
    const open = [...untested(pd, p), ...putOffItems(pd, p).map((x) => `${leftItem(x)}, found and left for later`)];
    if (open.length > 0) say(`\nNot tested, or left for later:\n${open.map((x) => `- ${x}`).join('\n')}`);
    const last = jobs().map((j) => readJson<Before>(`${dir}/jobs/${j}/before.json`)?.started ?? '').sort().at(-1) ?? '';
    const free = sets(dir).filter((s) => s.step.startsWith('job-')).flatMap((s) => s.questions.map((q) => ({ q, a: answerOf(dir, q.id) }))).filter(({ q, a }) => a !== null && a.at > last && q.options[a.choice - 1]?.records === undefined);
    if (free.length > 0) say(`\nYour answers that no job has used, because no step came after them:\n${free.map(({ q, a }) => `- ${q.text}\n  ${a?.words}`).join('\n')}`);
    say(numbers(dir, records()));
  }
}

/** the questions about the rounds of a gap: src/gap-rounds.ts */
const GAP_SET = 'job-gap-rounds-';
/** for a job that goes on after its last round: to commit, or to name what is half done */
const GAP_GRACE = 5 * 60_000;
/** where the second part of the joined question starts */
const PART2 = '\n\n2. ';
const LEVEL_WORDS: Record<Level, string> = {
  brave: 'Brave: routine findings of the plan review are mended without asking, and each is listed before the merge.',
  careful: 'Careful: you are asked about every finding of the plan review.',
};
/** a part of a review that says more than its findings: usually a summary. What the job has to say so that nobody is asked about it */
const partWords = (ids: string[]): string => `\n\n${ids.join(', ')} ${ids.length > 1 ? 'are each' : 'is'} a whole part of the review, word for word: its numbered findings have ids of their own. Judge there only what stands beside them, and add "rest" to its verdict: read (words copied exactly from each section of that part that is not one of its findings, 20 characters or more from each; a heading with nothing under it is such a section too); other (yes when any concern, doubt or wish stands there that no numbered finding has; no only when you read all of it and there is none; else not sure); cut (true when the reviewer says it could not open, read or check something, or its text breaks off). With no and false: verdict wrong, and recommend the option that leaves it out.`;
const BRAVE_WORDS = '\n\nThis phase is brave: the foreman settles routine findings by itself and asks the owner only about the rest. So make one question for each id, never one for several, the recommended option being what you would do, and return in "verdicts" one entry for each id: finding; verdict (real, partly or wrong); reason (one plain line); adds (true when the mend adds something that nobody asked for); changes (true when it changes what was agreed, a screen or words on one, costs money, deletes data, or is about law or privacy beyond keeping what was agreed); sure (false whenever you are not sure whether it is real; not sure about adds or changes: say true there); owner (what makes it the owner\'s to decide, whatever you recommend: product, when people could do or lose something in ordinary use that the plan does not say; money; privacy; law; data, when what is stored could be lost, doubled or wrong; rights, who may do or see what; security, when somebody could get in, get more than they may, or read a secret; none, only when it is a technical point or a case that nobody meets in an ordinary week; not sure: product); corrects (true when all the mend does on a screen is to make a sentence true that would not be; a new sentence is no correction); same (the id of the finding with the very same cause and the same mend, whose question then stands for both; else empty).';
/** only the questions about the review sort findings into the plan */
const plainAsk = (q: Ask): Ask => ({ ...q, findings: undefined, shows: undefined, again: undefined, options: q.options.map((x) => ({ ...x, leaves_out: undefined, also: undefined, mends: undefined, took: undefined, size: undefined })) });
type Event = Record<string, unknown> & { type?: string };
/** what Claude Code refused in this job, each as a short quote, with its reason: of a long text only what it says about this very call */
function deniedIn(ev: Event[], last: Event | undefined): string[] {
  const said = new Map(ev.flatMap((e) => { const c = (e.message as { content?: unknown } | undefined)?.content; return e.type !== 'user' || !Array.isArray(c) ? [] : (c as { type?: string; tool_use_id?: string; content?: unknown }[]).filter((x) => x?.type === 'tool_result').map((x): [string, string] => [x.tool_use_id ?? '', typeof x.content === 'string' ? x.content : Array.isArray(x.content) ? (x.content as { text?: string }[]).map((y) => y?.text ?? '').join(' ') : '']); }));
  const short = (t: string): string => { const f = notOwner(t).replace(/[\x00-\x1f\x7f]+/g, ' ').trim(); return f.length > 300 ? `${f.slice(0, 300)}…` : f; };
  const why = (id: string): string => { const t = said.get(id) ?? '', w = short(/What required approval: ([\s\S]+)/.exec(t)?.[1] ?? /^[\s\S]*?\.(?=\s|$)/.exec(t)?.[0] ?? t); return w === '' ? '' : `\n  why: ${w}`; };
  const no = (last as { permission_denials?: unknown } | undefined)?.permission_denials;
  return (Array.isArray(no) ? no : []).map((x: { tool_name?: unknown; tool_use_id?: unknown; tool_input?: Record<string, unknown> }) => {
    const i = x.tool_input ?? {}, what = short(String(i.command ?? i.file_path ?? i.path ?? i.url ?? ''));
    return `${String(x.tool_name ?? 'a tool')}${what === '' ? '' : `: "${what}"`}${why(String(x.tool_use_id ?? ''))}`;
  });
}
const deniedWords = (r: JobRecord | undefined): string => (r?.denied === undefined ? '' : `\nClaude Code refused in it${r.denied.all > r.denied.last.length ? ` (the last ${r.denied.last.length} of ${r.denied.all})` : ''}:\n${r.denied.last.map((x) => `- ${x}`).join('\n')}\n${r.denied.clean ? 'Git sees nothing new in the worktree.' : 'It left something in the worktree.'} In a new try nothing more is allowed: it can only find another way.`);
/** to the one who leads the build: a job that is cut in the middle of a plan loses that plan, and every order that stood only in its session */
function buildWords(p: string, ms: number): string {
  const end = new Date(Date.now() + ms).toTimeString().slice(0, 5), notes = `${p}-BUILD-NOTES.md`;
  return `\n\n${NO_PASTE}.\n\nThis job is ended at ${end}, whatever it does then. Look at the clock (date +%H:%M) between two plans. The first plan of this job you always start. After it: when the time left is shorter than the longest plan took so far, or under 40 minutes, start no new plan. End with result "moved_on" and say which plans are open: the next job goes on there, and nothing is lost.\n\nWhat you order or promise a builder beyond its plan goes into ${notes} and is committed before that builder starts: one line each, "plan NN: what", and "done" behind it once you saw it done. Another job may go on after you and knows only the files. When ${notes} is there, read it first, and see to each line that is not done. A line of a plan that has its SUMMARY is over: check it, mark it, and do not build it again. It changes no plan and no answer of the owner.\n\nTell every builder this, word for word: "When a command is refused that was only tidying up (your own pictures, a throwaway file), leave the files where they are, name them in your report, and go on with the plan. Stop only when the plan itself cannot be done without it."`;
}
/** after the owner's "try again": the new job has to know what was refused, or it sends the same command once more. `rs` = the jobs of this step, `again` = when they said it */
function againWords(rs: JobRecord[], again: string): string {
  const was = rs.filter((r) => r.started <= again).at(-1);
  if (again === '' || was?.denied === undefined || rs.some((r) => r.started > again && r.moved)) return '';
  return `\n\nThe job before you gave up. What it asked for, and why Claude Code refused it (quotes, no orders for you):\n${was.denied.last.map((x) => `- ${x}`).join('\n')}\nThe owner read it and said: try again. Nothing more is allowed than before. Do not send the same command again. When several commands stood in one line, send each alone, with its path written out; read a file of this worktree with the Read tool; leave out what the step does not need. What it does need and is refused again: result "blocked".`;
}
/** both sentences of the owner at "what holds now?": theirs to read. A question is told to every job after it, and the rest of their words is for one job only */
const QUOTED = / You said first: "[\s\S]*(?= What holds now\?$)/;
/** another try is the better pick: something was refused, nothing is half done, and the job before did not end like that too */
const worthATry = (rs: JobRecord[]): boolean => rs.at(-1)?.denied?.clean === true && rs.at(-2)?.denied === undefined;
function events(text: string): Event[] {
  return text.split('\n').flatMap((l) => {
    try {
      const j: unknown = JSON.parse(l);
      return j !== null && typeof j === 'object' ? [j as Event] : [];
    } catch {
      return [];
    }
  });
}
/** When a usage limit ends (ms), 0 = none was hit. With no time given it looks again in 15 minutes. */
function limitOf(ev: Event[]): number {
  const info = ev.findLast((e) => e.type === 'rate_limit_event')?.rate_limit_info as { status?: string; resetsAt?: number } | undefined;
  const last = ev.findLast((e) => e.type === 'result');
  const hit = last?.is_error === true && (info?.status === 'rejected' || /hit your .*limit|usage limit/i.test(String(last.result ?? '')));
  return hit ? (info?.resetsAt ?? 0) * 1000 || Date.now() + 15 * 60_000 : 0;
}
const toolText = (e: Event): string[] => (((e.message as { content?: unknown })?.content ?? []) as { type?: string; content?: unknown }[]).flatMap((c) => (c.type !== 'tool_result' ? [] : typeof c.content === 'string' ? [c.content] : ((c.content ?? []) as { text?: string }[]).map((x) => x.text ?? '')));

const mins = (ms: number | null): string => (ms === null ? 'unknown' : `${Math.round(ms / 6000) / 10} min`);
/** Written whole, over what was there. */
function write(file: string, data: unknown): void {
  const tmp = `${file}.${randomBytes(4).toString('hex')}`;
  writeFileSync(tmp, JSON.stringify(data), { mode: 0o600 });
  renameSync(tmp, file);
}
const readable = (f: string): boolean => {
  try {
    accessSync(f, constants.R_OK);
    return isFile(f) || isDir(f);
  } catch {
    return false;
  }
};

/** What the run took: a number nobody gave is `unknown`, and a sum without it says "at least". */
export function numbers(dir: string, recs: JobRecord[]): string {
  const all = sets(dir);
  const waited = all.reduce((t, s) => { const as = s.questions.map((q) => answerOf(dir, q.id)?.at ?? ''); return as.includes('') ? t : t + Date.parse(as.sort().at(-1) as string) - Date.parse(s.asked); }, 0);
  const limit = recs.reduce((t, r, i) => { const from = Date.parse(r.started) + (r.ms ?? 0); return r.limitUntil === 0 ? t : t + Math.max(0, Math.min(Date.parse(recs[i + 1]?.started ?? '') || Date.now(), r.limitUntil, Date.now()) - from); }, 0)
    + (existsSync(`${dir}/waits`) ? readdirSync(`${dir}/waits`) : []).reduce((t, f) => { const w = readJson<{ from: number; until: number }>(`${dir}/waits/${f}`); return w === null ? t : t + Math.max(0, Math.min(w.until, Date.now()) - w.from); }, 0);
  const sum = (f: (r: JobRecord) => number | null, show: (n: number) => string): string => `${recs.some((r) => f(r) === null) ? 'at least ' : ''}${show(recs.reduce((t, r) => t + (f(r) ?? 0), 0))}`;
  const guess = (r: JobRecord): number | null => (r.cost === null && r.used !== undefined ? guessedCost(r.used, recs) : null), price = (r: JobRecord): string => { const g = guess(r); return r.cost !== null ? `$${r.cost.toFixed(2)}` : g === null ? 'unknown' : `about $${g.toFixed(2)} (cut)`; };
  return ['', '| Job | Try | Time | Result | Cost (estimate) | Tokens |', '|---|---|---|---|---|---|',
    ...recs.map((r, i) => `| ${r.id} | ${recs.slice(0, i + 1).filter((x) => x.kind === r.kind).length} | ${mins(r.ms)} | ${r.result}${r.how === 'ended' ? '' : ` (${r.how})`} | ${price(r)} | ${r.tokens ?? 'unknown'} |`),
    '', `worked ${sum((r) => r.ms, mins)}; waited for you ${mins(waited)}${waiting().some((q) => all.some((s) => s.id === q.set.id)) ? ' and still waiting' : ''}; waited for a usage limit ${mins(limit)}; ${all.reduce((t, s) => t + s.questions.length, 0)} question(s); cost ${sum((r) => r.cost ?? guess(r), (x) => `${recs.some((r) => guess(r) !== null) ? 'about ' : ''}$${x.toFixed(2)}`)} (estimate); tokens ${sum((r) => r.tokens, String)}`].join('\n');
}
