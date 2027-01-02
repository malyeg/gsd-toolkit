// gsdt-plan — EXPERIMENTAL: plan one phase. Code runs the steps, the AI does small bounded jobs with short
// prompts (src/planner.ts, the engine). This file: the arguments, the inputs, the order of the steps, the
// checks that need gsd-core, what is written into the repo (all of it or nothing) and the run record.
// Launcher: bin/gsdt-plan -> src/launch.mjs plan. gsdt-flow-next names it only with `planner = gsdt` in
// .gsd.conf (flowPlanner, src/common.ts); else the flow's planner is /gsd-plan-phase.
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { chomp, cli as gsdCli, cliMissing, confProviders, flowBuilder, git, isFile, leftAsAgreed, lf, PLAN_OPEN, planOpen, run as sh, SCREENS_NO, screensNo, testCmd, wordCount, workflowFlag, plansHash } from '../common.ts';
import { layoutPagesOf } from '../accept.ts';
import { planWordsMost, specPages } from '../context.ts';
import { cutLong, trueHeads } from '../plan-cut.ts';
import { coreVersion } from '../core.ts';
import { throughLink } from '../local-files.ts';
import { DOMAIN_DIR, domainRead, exampleCoverage, fileKey } from '../domain.ts';
import { cli, phasePlace, readText, runCli, say } from '../domain-cli.ts';
import type { PhasePlace } from '../domain-cli.ts';
import { flat, LAST_MENDS, LEFT, keepScreensPrompt, leftList, leftNote, newScreens, otherScreens, screensNote, planProblems, CHANGE_SCHEMA, LAST_KINDS, LAST_SCHEMA, MAX, MINUTES, findingsMost, firstMinutes, PLAN_SCHEMA, READERS, READER_ORDER, answerEffort, answerPrompt, arrange, askClaude, bothWays, changeForm, changeHidden, changeReaderPrompt, changedFor, changedText, checkPlan, fileList, findingList, fixPrompt, forCritic, insideRepo, lastCommit, lastPrompt, planNamed, plansTogether, TOGETHER_KINDS, LAST_TOGETHER_SCHEMA, RULES_SCHEMA, rulesPrompt, TOGETHER_SCHEMA, TOGETHER_WHOLE, togetherMendPrompt, togetherPrompt, LEDGER_SUFFIX, ledgerOf, ledgerRounds, longFiles, lookPrompt, mendPrompt, mergePlan, oldLedger, overWords, packFiles, plannerPrompt, readerPrompt, renderLedgerFile, renderPlans, repoFacts, requirementsOf, reviewFindings, roadmapSection, roadmapWithPlans, samePlan, secondLook, sizeProblems, threatIds, typecheckCmd, usesChanged, withPages, groupsStart, phaseItemsOn, PLAN_RE, changeStart, togetherGonePrompt, OWNERS, ownersAsk, sameAsk } from '../planner.ts';
import type { AiAsk, AiRun, Finding, Item, Left, OwnerWord, PlanCtx, PlanData, Reader, RenderMeta, Seen } from '../planner.ts';
import { answeredRounds, readTwice, GROUPS_SCHEMA, GROUPS_SUFFIX, checkGroups, groupNote, homesOf, oneAnswer, openId, madeWhere, groupText, groupsFixPrompt, bigGroups, biggest, GROUP_IDS, groupsFrom, groupsOf, groupsPrompt, idsIn, joinParts, plannedGroups, readGroups, renderGroups, splitParts, goneHits, goneNames } from '../plan-groups.ts';
import type { GoneHit, Group, InGroups, Problem } from '../plan-groups.ts';
import { FINDINGS_SUFFIX, findingsWith, planAnswerLines } from '../findings.ts';
import { beforeLeft, faultWords, keepLeft, leftFaults } from '../foreman-open.ts';
import type { Fault } from '../foreman-open.ts';
import { matchingSummaries, roadmapPhaseTitle } from '../roadmap.ts';
import { COMPACT_ENV, compactEnv, compactResolve, roomEnv, tokensOf } from '../provider.ts';
import { claudeHome, compactions } from '../compactions.ts';
import { joinSaid, rulesLook } from '../plan-rules.ts';
import type { Rules } from '../plan-rules.ts';
import type { Left as Open, Unsure } from '../last-look.ts';
import { LAST_LOOK_SUFFIX, NOT_ADDED, builtLast, lastLeft, lastLook, lastLookText, lookHead, mustHaves, toAsk, unsureWords, waiting } from '../last-look.ts';
import { selfArgv, spawnSyncX, normalizePath } from '../spawn.ts';
import { err } from '../stdio.ts';
import { putWhole } from '../foreman-leave.ts';
import { foldedIn, readRounds } from '../group-review.ts';
import { DESIGN_NO, uiAgreeState, uiChangingPlans } from '../ui.ts';
import { gsdVersion } from '../version.ts';
import { borrowSession, writerProblem } from '../writer-lock.ts';

export const HELP = `
gsdt-plan — EXPERIMENTAL: plan one phase, in its phase-<N>-* worktree, when
gsdt-flow-next <N> says step=plan (with --replan: step=replan). The flow runs it
by itself in a project with "planner = gsdt" in .gsd.conf.

Code runs the steps; the AI does small bounded jobs with short prompts:
  1. code collects the inputs (the phase's files, the ids to prove, the facts,
     the repo's files and commands)
  2. Claude studies the code (read-only) and returns the plan as data
  3. code checks it: every id is proved, every path is real, the order works,
     every task has a check, every risk is handled, no plan has far more words
     than one builder can hold (8,000 at a compact point of 300,000; no limit
     below 260,000); problems go back to the same session, at most twice. Up to
     a quarter over the limit, or still over it after that: code cuts the plan in
     two between two tasks; one that cannot be cut is saved whole, with a warning
  4. three fresh readers look for what would break; their findings go back once,
     and they look once more at what the answers changed
  5. when the planner's last answer changed the plan, one fresh reader looks at
     that change: did it bring a serious fault, or drop a condition? One mend,
     one look at the mend, no more
  6. code writes the PLAN.md files, ROADMAP.md and STATE.md and commits them
     as gsd-core does. All of it or nothing. A serious fault that is left is
     written into the plan ("${PLAN_OPEN.slice(3)}"): the replan step stays
     open, and gsdt-plan <N> --replan takes it up

A phase that is too big for one run is planned in groups: Claude first splits it
into <P>${GROUPS_SUFFIX} (2 to 8 groups, each id in exactly one), then steps 1 to 5
run once for each group. The plans are written when all groups are planned. After a
stop, the same command goes on with the first group that is not planned.
Code decides by the number of ids, before any AI runs: from ${groupsFrom(0, MAX.plans, MAX.tasks)} on. You may change <P>${GROUPS_SUFFIX} by hand and commit it.

Usage:
  gsdt-plan <N> [options]

  --model <m>       the model for every run but the reader of the rules, which is
                    always Sonnet (default: what your Claude uses)
  --replan          fold in <P>-REVIEWS.md: the current plans + its findings;
                    each finding's answer goes into <P>-FINDINGS.md, the rounds
                    with the answers in full into <P>-PLAN-LEDGER.md
                    Only what the findings change is written again when the last
                    plan is kept (gsdt-plan/ in .git) and nobody edited its files
  --last-look       right before the build of a phase in groups, once: two fresh
                    readers look at all plans beside each other
  --add "L1: ..."   with --last-look: the owner wants the change of a screen that
                    L1 of <P>-LAST-LOOK.md asks about; one small mend, no new look
  --as-is "L1: ..." with --last-look: they want it built as it is
  --findings        only list the findings of <P>-REVIEWS.md with their ids
  --decline "F2: <the owner's words>"   (--replan) the owner said no to this
                    finding: the plan leaves it out. Once for each finding
  --owner "F3: <the owner's words>"     (--replan) how the owner wants it done.
                    With the number of a fault that a plan holds as left as it
                    is: it is mended after all, as long as nothing is built
  --foreman, --foreman-wrong, --foreman-later "F4: <why>"
                    (--replan) what gsdt-foreman settled itself; never written
                    as the owner's word
  --foreman-rest "F5: <why>"   (--replan) the words of a review by group beside
                    its findings, in which a job saw no concern: the planner
                    reads and answers them, and says what only the owner decides
  --said "<words>"  (--replan) what the owner said about no finding in
                    particular
  --groups          plan it in groups, whatever its size; --no-groups: in one run.
                    A <P>${GROUPS_SUFFIX} that is there always means groups
  --ui, --no-ui     has the phase screens? as for gsdt-flow-next
  --dry-run         do everything, but write the plans to a folder outside the
                    repo and change nothing in it
  --record <file>   where the run record (JSON) goes; outside the repo's files
                    (default: gsdt-plan/ in the repo's .git folder)
  --timeout <min>   the most one AI run may take (default ${MINUTES.run}; ${MINUTES.slow} for the first
                    turn of a group over ${GROUP_IDS.slow} ids); then it is killed
  --allow-api-key   run although ANTHROPIC_API_KEY is set (it is then billed)
  --repo <dir>      the worktree (default: the current one)

Exit: 0 planned; 1 not planned (nothing was changed, the reason is said; of a phase
in groups the planned ones are kept);
3 the plans are written, but gsdt-flow-next still names the same step, or
--replan left a serious fault open: not ready to build;
64 usage.
`;

const C = cli('gsdt-plan');
const { die, usage } = C;
/** the reason a run stopped after it began: it goes into the record */
class Failed extends Error {}
const fail = (why: string): never => {
  throw new Failed(why);
};

type Args = { n: string; model: string; replan: boolean; /** the look at all plans right before the build: a replan with no review behind it */ last: boolean; /** what the owner says to its questions about screens */ looks: { id: string; add: boolean; words: string }[]; dry: boolean; record: string; /** of one AI run */ minutes: number; /** --timeout was given */ timed: boolean; allowKey: boolean; repo: string; list: boolean; ui: string[]; owner: OwnerWord[]; said: string[]; groups: '' | 'yes' | 'no' };
function parse(argv: string[]): Args {
  const a: Args = { n: '', model: '', replan: false, last: false, looks: [], dry: false, record: '', minutes: MINUTES.run, timed: false, allowKey: false, repo: '', list: false, ui: [], owner: [], said: [], groups: '' };
  for (let i = 0; i < argv.length; i++) {
    const x = argv[i] as string;
    const val = (): string => {
      const v = argv[++i];
      if (v === undefined || v === '') return usage(`${x} needs a value`);
      return v;
    };
    if (x === '--model') a.model = val();
    else if (x === '--replan') a.replan = true;
    else if (x === '--last-look') a.last = true;
    else if (x === '--add' || x === '--as-is') {
      const v = val(), m = /^\s*(L\d+)\s*:\s*(\S[\s\S]*)$/i.exec(v) ?? usage(`${x} ${v}: write it as "L1: <their words>"`), id = (m[1] as string).toUpperCase();
      if (a.looks.some((o) => o.id === id)) usage(`${id} is answered twice (--add, --as-is)`);
      a.looks.push({ id, add: x === '--add', words: (m[2] as string).trim().replace(/\s+/g, ' ').replace(/"/g, "'") });
    }
    else if (x === '--findings') a.list = true;
    else if (x === '--ui' || x === '--no-ui') a.ui = [x];
    else if (x === '--groups' || x === '--no-groups') a.groups = x === '--groups' ? 'yes' : 'no';
    else if (['--decline', '--owner', '--foreman', '--foreman-wrong', '--foreman-later', '--foreman-rest'].includes(x)) {
      const v = val();
      const m = /^\s*(F\d+)\s*:\s*(\S[\s\S]*)$/i.exec(v) ?? usage(`${x} ${v}: write it as "${/^\s*F\d+/i.exec(v)?.[0].trim() ?? 'F1'}: <their words>" (gsdt-plan <N> --findings lists the ids)`);
      const finding = (m[1] as string).toUpperCase();
      if (a.owner.some((o) => o.finding === finding)) usage(`${finding} is answered twice (--owner, --decline)`);
      // --foreman*: what gsdt-foreman settled itself; never written as the owner's word
      const by = x.startsWith('--foreman') ? { by: 'foreman' as const, ...(x === '--foreman-later' ? { later: true } : {}), ...(x === '--foreman-rest' ? { rest: true } : {}) } : {};
      a.owner.push({ finding, declined: ['--decline', '--foreman-wrong', '--foreman-later'].includes(x), words: (m[2] as string).trim().replace(/\s+/g, ' '), ...by });
    }
    else if (x === '--said') a.said.push(val().trim().replace(/\s+/g, ' '));
    else if (x === '--dry-run') a.dry = true;
    else if (x === '--record') a.record = path.resolve(val());
    else if (x === '--timeout') {
      a.minutes = Number(val());
      a.timed = true;
      if (!(a.minutes > 0)) usage('--timeout needs a number of minutes');
    } else if (x === '--allow-api-key') a.allowKey = true;
    else if (x === '--repo') a.repo = val();
    else if (x.startsWith('-')) usage(`unknown option: ${x} (see gsdt-plan --help)`);
    else if (a.n === '') a.n = x;
    else usage(`one phase at a time: ${x}`);
  }
  if (a.last && (a.replan || a.list || a.said.length > 0 || a.owner.length > 0 || a.groups !== '')) usage('--last-look stands alone: it answers no review');
  if (a.looks.length > 0 && !a.last) usage('--add and --as-is answer the last look: they need --last-look');
  if (a.last) a.replan = true;
  if (a.said.length > 0 && !a.replan) usage('--said answers the review: it needs --replan');
  if (a.owner.length > 0 && !a.replan) usage('--owner and --decline answer the review: they need --replan');
  if (a.groups !== '' && a.replan) usage(`--groups and --no-groups are for the first plan: a replan goes by <P>${GROUPS_SUFFIX}`);
  if (a.model.startsWith('-')) usage(`--model: not a model name: ${a.model}`);
  return a;
}

const WANTED = '(the owner wants this change of an agreed screen)';
const REFUSED = '(what this plan changes in the agreed screens was refused)';
/**
 * What this round is about: the findings of the review, and after them what the last look at the plan left open.
 * A review that is folded in already does not come back: then only what is open. In groups each has the ones that answer it (`to`):
 * its own round goes to a group, the seams and what stands outside the rounds to every one, a no of the owner to each that changes a screen.
 * What the owner left as it is (`left`) comes back when they name it now (`back`): then it is open like the rest. They name it by its number, so each has one here that nobody else has:
 * a line written by hand may hold the number of a finding, and then the number means the finding.
 */
function roundFindings(top: string, pd: string, P: string, owner: OwnerWord[]): { review: Finding[]; open: Finding[]; /** in groups: a part of the review, whole */ dark: Finding[]; to: Map<string, number[]>; /** the groups that the review read twice */ twice: number[]; left: Fault[]; back: Fault[] } {
  const waits = planOpen(pd, P);
  const file = `${pd}/${P}-REVIEWS.md`, saw = lastCommit(top, file);
  // folded in: the ledger of a plan names the commit of this very review; a date or a later commit of the plan proves nothing
  const folded = saw !== '' && notInGit(top, path.relative(top, file)) === '' && (foldedIn(pd, P) || readdirSync(pd).some((f) => PLAN_RE(P).test(f) && ledgerOf(readText(`${pd}/${f}`)).split('\n').some((l) => /^### Round \d+ — /.test(l) && l.endsWith(` ${saw}`))));
  const gs = plannedGroups(readText(`${pd}/${P}${GROUPS_SUFFIX}`)), every = gs.map((g) => g.nr), to = new Map<string, number[]>();
  const said = { parts: gs.length > 0 ? readRounds(readText(file)) : [], one: gs.length > 0 ? [] : reviewFindings(readText(file)) };
  // what is open keeps its number, unless a finding of this review has it: no two with one number
  const others = new Set(folded ? [] : [...said.one, ...said.parts.flatMap((x) => [...x.findings, ...x.dark])].map((f) => f.id)), free = (x: Fault): Fault => { const id = freeId(x.id, others); others.add(id); return { ...x, id }; };
  const open = gs.length === 0 ? waits : waits.map(free);
  for (const x of open) others.add(x.id);
  const left = leftIn(pd, P).map(free), back = left.filter((x) => owner.some((o) => o.by === undefined && !o.declined && o.finding === x.id)), from = [...open, ...back];
  const past = folded && from.length > 0, parts = past ? [] : said.parts;
  for (const x of parts) for (const f of [...x.findings, ...x.dark]) to.set(f.id, every.filter((nr) => x.part === `group ${nr}` || !every.some((n) => x.part === `group ${n}`)));
  const review = past ? [] : gs.length > 0 ? parts.flatMap((x) => x.findings) : said.one;
  // the owner's words may name a hole that was left (leftAsAgreed): its text goes along, and in groups the one that left it is asked too
  const holes = leftAsAgreed(pd, P).items;
  const changing = gs.filter((g) => g.plans.some((p) => uiChangingPlans(pd, P).includes(p))).map((g) => g.nr);
  const asked = (words: string): number[] => every.filter((nr) => changing.includes(nr) || holesIn(holes, words).some((h) => gs.find((g) => g.nr === nr)?.plans.includes(`${P}-${h.plan}-PLAN.md`)));
  for (const x of from) to.set(x.id, x.file === `${P}-${SCREENS_NO}` ? (asked(x.text).length > 0 ? asked(x.text) : every) : [gs.find((g) => g.plans.includes(x.file))?.nr ?? 1]);
  return { to, left, back, twice: every.filter((nr) => parts.filter((x) => x.part === `group ${nr}`).length > 1), dark: parts.flatMap((x) => x.dark), review, open: from.map((x) => ({ id: x.id, severity: 'high', text: x.file === `${P}-${SCREENS_NO}` ? `${REFUSED} ${withHoles(holes, x.text)}` : `(left open by the last look at the plan) ${x.text.replace(/^\(left open by the last look at the plan\) /, '')}` })) };
}

/** what the owner left as it is, in the plans as they are */
const leftIn = (pd: string, P: string): Fault[] => readdirSync(pd).filter((f) => PLAN_RE(P).test(f)).sort().flatMap((f) => leftFaults(f, readText(`${pd}/${f}`)));

/** what the program adds to words of the owner; it is never quoted as theirs */
const FROM_US = ' [the program: ';
type Hole = { id: string; plan: string; text: string };
const holesIn = (holes: Hole[], words: string): Hole[] => holes.filter((h) => new RegExp(`\\b${h.id}\\b`, 'i').test(words));
/** words of the owner with the text of each hole they name */
const withHoles = (holes: Hole[], words: string): string => `${words}${holesIn(holes, words).map((h) => `${FROM_US}${h.id} is a hole that was left as the agreed screens say: ${h.text}. When these words ask for it, mend it, also when an agreed screen has to change for that: an entry in screen_changes]`).join('')}`;

/** this number, or the next one that nobody has */
function freeId(id: string, taken: Set<string>): string {
  let n = Number(id.slice(1));
  while (taken.has(`F${n}`)) n++;
  return `F${n}`;
}
/** The step gsdt-flow-next names now ('' = it gave none, with its words). With --json: the plain form says a line about
 *  a big file once, for a person to see, and nobody reads it here. */
function flowStep(top: string, n: string, ui: string[]): { step: string; words: string } {
  const [cmd, args] = selfArgv('flow-next', [n, '--json', ...ui]);
  const r = sh(cmd, args, { cwd: top, env: { ...process.env, GSDT_FLOW_FRESH: '0' } });
  let step = '';
  try {
    step = (JSON.parse(r.stdout.split('\n')[0] ?? '') as { step?: string }).step ?? '';
  } catch {
    /* no step: its words say why */
  }
  return { step, words: chomp(r.stderr || r.stdout) };
}

type Json = Record<string, unknown>;
type Gsd = (args: string[], cwd?: string) => { ok: boolean; json: Json | null; words: string };
function gsdRunner(program: string, top: string): Gsd {
  return (args, cwd = top) => {
    const r = spawnSyncX(program, args, { cwd, encoding: 'utf8', input: '', maxBuffer: 64 * 1024 * 1024 });
    let json: Json | null = null;
    try {
      json = JSON.parse(r.stdout) as Json;
    } catch {
      // no JSON: the words say why
    }
    return { ok: r.status === 0, json, words: chomp(r.stderr || r.stdout || r.error?.message || '').slice(0, 800) };
  };
}

// ── 1. the inputs ───────────────────────────────────────────────────────────

type Inputs = {
  place: PhasePlace; dir: string; title: string; items: Item[]; read: string[]; reference: string[]; facts: string[];
  planNames: string[]; findings: Finding[]; meta: RenderMeta; ctx: PlanCtx; files: string[]; prompt: string;
  /** a replan: the plan as data, when it was kept */
  prev: PlanData | null;
  /** what the plan rests on, as a hash: the ids with their texts, the phase's documents */
  basis: string;
  /** a replan: those of the findings that the last look at the plan left open, not the review */
  leftOpen: Finding[];
  /** in groups: also what the program itself asks, and a whole part of the review: no line of <P>-FINDINGS.md, but for a part the owner answered */
  apart: Finding[];
  /** one group of a phase planned in groups */
  job: Job | null;
  /** the ids and the pages of the whole phase */
  phase: { items: Item[]; pages: string[] };
};
/** One group's run: `parts` = the plans of every group so far, null = not planned */
type Job = { groups: Group[]; at: number; /** the review read this group twice */ twice?: boolean; parts: (PlanData | null)[]; findings: Finding[]; leftOpen: Finding[]; apart: Finding[]; /** findings that another group mended, or that a later one still gets */ elsewhere?: Set<string>; /** what the groups before this one answered to a finding they all got */ others?: Map<string, { nr: number; how: string }[]>; /** only the mend of what the look at all plans together found: that reader looks at it, no other */ mend?: boolean };

/** where the last plan is kept as data: a replan changes that, and does not write the whole plan again */
const keptFile = (top: string, P: string): string => path.join(path.resolve(top, chomp(git(top, ['rev-parse', '--git-common-dir']).stdout)), 'gsdt-plan', `${P}-plan.json`);
const hashOf = (t: string): string => createHash('sha256').update(lf(t)).digest('hex');
type Kept = { schema?: number; files?: Record<string, string>; basis?: string; data?: PlanData; sum?: string; parts?: PlanData[]; groups?: string };
/** The kept plans of a phase in groups, one for each: `part` only when nobody edited its files or its entry in GROUPS.md and the agreement is the same; `was` = what it said then, for what uses it. */
function keptParts(top: string, pd: string, P: string, gs: Group[], /** null = any: the last look mends these very plans, and after the last replan the agreed screens got the plans' own words */ basis: string | null): { part: PlanData | null; was: PlanData | null }[] {
  const none = gs.map(() => ({ part: null, was: null }));
  try {
    const k = JSON.parse(readFileSync(keptFile(top, P), 'utf8')) as Kept;
    if (k.schema !== 1 || k.parts === undefined || k.parts.length !== gs.length || k.sum !== hashOf(JSON.stringify([k.files, k.basis, k.parts, k.groups]))) return none;
    const then = (JSON.parse(k.groups ?? '[]') as Group[]).map((g) => JSON.stringify(g));
    const all = splitParts(arrange(joinParts(k.parts)).data, k.parts.map((p) => ({ ...p, answers: [] })));
    return gs.map((g, i) => {
      const was = all[i] ?? null;
      const same = (basis === null || k.basis === basis) && then[i] === JSON.stringify(g) && g.plans.length > 0 && g.plans.every((f) => k.files?.[f] !== undefined && [(t: string): string => t, beforeLeft, (t: string): string => beforeLeft(t, true)].some((as) => hashOf(as(readText(`${pd}/${f}`))) === k.files?.[f]));
      return { was, part: same ? was : null };
    });
  } catch {
    return none;
  }
}
/** All plans of a phase in groups in one text that a reviewer can hold, without what is only for their builder; '' = it is too long, or they are not here as data as they stand in the phase. */
export function plansInOne(top: string, pd: string, P: string, gs: Group[]): string {
  const parts = keptParts(top, pd, P, gs, null).map((k) => k.part);
  if (gs.length === 0 || parts.includes(null)) return '';
  const all = plansTogether(joinParts(parts), (id) => parts.findIndex((d) => d?.plans.some((x) => Number(x.id) === Number(id))) + 1);
  return typeof all !== 'string' && all.length === 1 ? all[0]?.text ?? '' : '';
}
/** every group's plans are here as data, byte for byte the ones that the program wrote */
const allKept = (top: string, pd: string, P: string, gs: Group[]): boolean => gs.length > 0 && keptParts(top, pd, P, gs, null).every((k) => k.part !== null);
/** The kept plan, only when nobody edited it, the plan files are byte for byte the ones it wrote, and the agreement (`basis`) says what it said then; else null, and the plan is made whole. */
function keptPlan(top: string, pd: string, P: string, now: string[], basis: string): PlanData | null {
  try {
    const k = JSON.parse(readFileSync(keptFile(top, P), 'utf8')) as { schema?: number; files?: Record<string, string>; basis?: string; data?: PlanData; sum?: string };
    const names = Object.keys(k.files ?? {}).sort();
    if (k.schema !== 1 || k.data === undefined || names.length === 0 || names.join() !== [...now].sort().join()) return null;
    if (k.basis !== basis || k.sum !== hashOf(JSON.stringify([k.files, k.basis, k.data]))) return null;
    if (names.some((f) => hashOf(readText(`${pd}/${f}`)) !== k.files?.[f])) return null;
    const d = arrange(k.data).data;
    return d.shape === undefined ? { ...d, answers: [] } : null;
  } catch {
    return null; // none kept (another clone, an older version, a plan written by hand)
  }
}

const ALL_ANSWER = '\n\nThe findings about where the groups meet go to every group. Answer each for your own plans. When it is for another group to mend, or your plans cover it already: real false, say why (begin with "another group: " when another one has to mend it), and change nothing for it.';
const TWICE_ANSWER = '\n\nReviewers read this group twice, and neither saw what the other found. So one thing may stand there under two numbers. Mend it once, and answer both numbers: say what you did at the one with the higher severity, and at the other "the same as F<that number>", with the same real and task.';
function collect(pl: PhasePlace, a: Args, gsd: Gsd, job: Job | null = null, kept: PlanData | null = null): Inputs {
  const { top, pd, p: P, n } = pl;
  const rel = pl.rel(pd);
  const dir = path.basename(pd);
  const text = (s: string): string => readText(`${pd}/${P}-${s}`);
  const has = (f: string): boolean => isFile(`${top}/${f}`);
  const roadmap = readText(`${top}/.planning/ROADMAP.md`);
  const sectionText = roadmapSection(roadmap, n);
  if (sectionText === '') fail(`phase ${n} has no section in .planning/ROADMAP.md`);
  const title = roadmapPhaseTitle(lf(roadmap), n) ?? dir;
  const allItems = phaseItemsOn(top, pd, P, n);
  const allPages = layoutPagesOf(`${pd}/${P}-LAYOUT.md`);
  const g = job?.groups[job.at];
  const items = g === undefined ? allItems : allItems.filter((i) => g.ids.includes(i.id));
  const pages = g === undefined ? allPages : allPages.filter((p) => g.pages.includes(p));
  const mine = (suffixes: string[]): string[] => suffixes.map((s) => `${rel}/${P}-${s}`).filter(has);
  // what binds the plan; without a SPEC the drafts it would have come from
  const read = mine(['SPEC.md', 'CONTEXT.md', 'UI-SPEC.md', 'LAYOUT.md', 'AI-SPEC.md', 'DOMAIN.md']);
  if (!has(`${rel}/${P}-SPEC.md`)) read.push(...mine(['REQS-DRAFT.md', 'BRIEFING.md']));
  const ui = has(`${rel}/${P}-UI-SPEC.md`) || has(`${rel}/${P}-LAYOUT.md`);
  read.push(...['.planning/STACK-CHOICE.md', ...(ui ? ['.planning/design/DESIGN.md'] : []), 'AGENTS.md', 'CLAUDE.md', '.claude/CLAUDE.md'].filter(has));
  const reference = [...mine(['SCREENS.md', 'RESEARCH.md', 'PATTERNS.md', 'VALIDATION.md']), ...['.planning/PROJECT.md', '.planning/REQUIREMENTS.md', 'README.md'].filter(has)];

  // the facts everyone agreed; many of them: the files, not the lines
  const st = domainRead(top);
  const sure = st.facts.filter((f) => f.state === 'confirmed').map((f) => `${f.key} — ${f.text}`);
  const facts = sure.join('\n').length <= 7000 ? sure : [`${sure.length} facts in ${[...new Set(st.facts.map((f) => f.file))].join(', ')} (${DOMAIN_DIR}/INDEX.md says which holds what): read the ones this phase touches`];

  const repo = repoFacts(top);
  const init = gsd(['query', 'init.plan-phase', P]).json;
  const prior = Array.isArray(init?.prior_verify_commands) ? (init.prior_verify_commands as Json[]).map((x) => (typeof x.command === 'string' ? x.command : '')) : [];
  const proven = [...new Set(prior.filter((x) => x !== '' && !/^missing\b/i.test(x)))].slice(-6);
  const planNames = readdirSync(pd).filter((f) => PLAN_RE(P).test(f) && (g === undefined || g.plans.includes(f))).sort();
  let findings: Finding[] = [], leftOpen: Finding[] = [], apart: Finding[] = [];
  const owner = job === null ? a.owner : a.owner.filter((o) => job.findings.some((f) => f.id === o.finding));
  let ledger: RenderMeta['ledger'] = null;
  if (a.replan && !(a.last && job === null)) {
    const now = job === null ? roundFindings(top, pd, P, a.owner) : null;
    leftOpen = now?.open ?? job?.leftOpen ?? [];
    findings = job?.findings ?? [...(now?.review ?? []), ...(now?.dark ?? []), ...(now?.open ?? [])];
    apart = job?.apart ?? [...leftOpen, ...(now?.dark ?? [])];
    // the owner's own no, in their words: said once, to gsdt-ui agree --no
    if (now !== null && screensNo(pd, P).at(-1)?.by !== DESIGN_NO) for (const f of now.open) if (f.text.startsWith(REFUSED) && !a.owner.some((o) => o.finding === f.id)) a.owner.push({ finding: f.id, declined: false, words: f.text.slice(REFUSED.length + 1).split(FROM_US)[0] as string });
    if (!a.last) ledger = { sha: lastCommit(top, `${rel}/${P}-REVIEWS.md`) || 'not committed', findings, owner };
  }
  const basis = hashOf(JSON.stringify([allItems, lf(readText(`${top}/.planning/REQUIREMENTS.md`)), read.filter((f) => f.startsWith('.planning/')).map((f) => [f, lf(readText(`${top}/${f}`))])]));
  const plansNow = Object.fromEntries(planNames.map((f) => [f, readText(`${pd}/${f}`)]));
  const prev = job !== null ? kept : a.replan ? keptPlan(top, pd, P, planNames, basis) : null;
  const tdd = workflowFlag(top, 'tdd_mode') === 'true';
  const agreed = uiAgreeState(top, pd, P) === 'ok' ? fileKey(`${pd}/${P}-UI-AGREED.md`, 'spec') : '';
  const security = workflowFlag(top, 'security_enforcement') !== 'false';
  const agent = (confProviders(pl.main).split(/[\s,]+/).find((x) => (x === 'claude' || x === 'codex') && coreVersion(x) !== '')) ?? 'claude';
  const context = ['.planning/PROJECT.md', '.planning/ROADMAP.md', '.planning/STATE.md'].filter(has).concat(read.filter((f) => f.startsWith('.planning/')));
  const prompt = plannerPrompt({
    n, title, roadmap: sectionText, read, reference, items, facts, files: repo.files, pages, ...(job === null ? {} : { group: groupText(job.groups, job.at, job.parts) + (a.replan ? ALL_ANSWER : '') + (job.twice === true ? TWICE_ANSWER : '') }), testCmd: testCmd(top), typecheck: typecheckCmd(top, repo), proven, tdd, agreed: agreed !== '',
    replan: a.replan ? { plans: planNames.map((f) => `${rel}/${f}`), reviews: `${rel}/${P}-REVIEWS.md`, ledger: has(`${rel}/${P}${LEDGER_SUFFIX}`) ? `${rel}/${P}${LEDGER_SUFFIX}` : '', findings, owner: owner.map((o) => (o.declined || o.by !== undefined || findings.some((f) => f.id === o.finding && f.text.startsWith(REFUSED)) ? o : { ...o, words: withHoles(leftAsAgreed(pd, P).items, o.words) })), said: a.said.map((x) => withHoles(leftAsAgreed(pd, P).items, x)), data: prev } : null,
  });
  const uiPages = specPages(text('UI-SPEC.md'));
  const meta: RenderMeta = {
    ...(uiPages.length > 0 ? { uiPages } : {}), P, dir, phaseTitle: title, builder: flowBuilder(top, pl.main), core: `~/.${agent}/gsd-core`, tdd, security, context,
    agreedPackages: [readText(`${top}/.planning/STACK-CHOICE.md`), text('SPEC.md'), text('CONTEXT.md')].join('\n'),
    agreedScreens: agreed, ledger, ...(g === undefined ? {} : { group: g.nr }), ...oldLedger(g === undefined ? plansNow : Object.fromEntries(readdirSync(pd).filter((f) => PLAN_RE(P).test(f)).map((f) => [f, readText(`${pd}/${f}`)])), ledgerNow(`${pd}/${P}${LEDGER_SUFFIX}`)),
  };
  // a plan that was too big before this replan is no reason to stop a phase that is under way: the flow warns of it
  const most = planWordsMost(top), over = planNames.filter((f) => wordCount(plansNow[f] ?? '') - wordCount(ledgerOf(plansNow[f] ?? '')) > most);
  return {
    prev, basis, leftOpen, apart, meta, job, phase: { items: allItems, pages: allPages },
    place: pl, dir, title, items, read, reference, facts, planNames, findings, files: repo.files, prompt,
    ctx: { items, tdd, security, agreed, replan: a.replan, ask: findings.map((f) => f.id), severity: Object.fromEntries(findings.map((f) => [f.id, f.severity])), must: findings.filter((f) => f.text.startsWith(REFUSED)).map((f) => f.id), wanted: findings.filter((f) => f.text.startsWith(WANTED)).map((f) => f.id), declined: owner.filter((o) => o.declined).map((o) => o.finding), foreman: owner.filter((o) => o.declined && o.by !== undefined).map((o) => o.finding), pages, exists: repo.exists, lines: repo.lines, ignored: repo.ignored, scripts: repo.scripts, ...(most > 0 ? { size: { most, over, meta } } : {}) },
  };
}

// ── 3. the checks that need files: a copy of the planning folder beside the repo ─

/**
 * What gsd-core and the toolkit say about the files as they would be: a throwaway folder that holds the
 * planning files with the new plans in place, the rest of the repo by link. Nothing in the repo is touched.
 * `planned`: the ids of the groups that have plans, while others wait for theirs. `by`: a phase in groups, to say whose each problem is.
 */
function fileProblems(inp: Inputs, files: Map<string, string>, gsd: Gsd, planned: Item[] | null = null, by: InGroups = { nr: 0, groups: [], parts: [] }): Problem[] {
  const { top, pd, p: P } = inp.place;
  const out: Problem[] = [], home = homesOf(by);
  const bad = (text: string, group = 0): void => { if (!out.some((x) => x.text === text && x.group === group)) out.push({ text, group }); };
  const stage = mkdtempSync(path.join(tmpdir(), 'gsdt-plan-'));
  try {
    for (const e of readdirSync(top, { withFileTypes: true })) {
      if (e.name === '.git' || e.name === '.planning') continue;
      try {
        if (process.platform === 'win32' && !e.isDirectory()) cpSync(`${top}/${e.name}`, `${stage}/${e.name}`);
        else symlinkSync(`${top}/${e.name}`, `${stage}/${e.name}`, process.platform === 'win32' ? 'junction' : null);
      } catch {
        // one entry less to look at: the checks on paths ran on the repo itself
      }
    }
    const dir = `${stage}/.planning/phases/${inp.dir}`;
    mkdirSync(dir, { recursive: true });
    for (const f of ['config.json', 'ROADMAP.md', 'STATE.md', 'REQUIREMENTS.md', 'PROJECT.md']) if (isFile(`${top}/.planning/${f}`)) cpSync(`${top}/.planning/${f}`, `${stage}/.planning/${f}`);
    for (const f of readdirSync(pd)) if (isFile(`${pd}/${f}`) && f.endsWith('.md') && !PLAN_RE(P).test(f)) cpSync(`${pd}/${f}`, `${dir}/${f}`);
    for (const [f, t] of files) writeFileSync(`${dir}/${f}`, t);

    const could = (what: string, r: { json: Json | null; words: string }): Json => r.json ?? fail(`gsd-core could not check the plans (${what}): ${r.words}`);
    const words = (v: unknown): string[] => (Array.isArray(v) ? v.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))) : []);
    for (const f of files.keys()) {
      const s = could('verify.plan-structure', gsd(['query', 'verify.plan-structure', `${dir}/${f}`], stage));
      if (s.valid !== true) for (const e of words(s.errors)) bad(`${f}: ${e}`, home.file(f));
      const m = could('frontmatter.validate', gsd(['query', 'frontmatter.validate', `${dir}/${f}`, '--schema', 'plan'], stage));
      if (m.valid !== true) bad(`${f}: the header misses ${[...words(m.missing), ...words(m.invalidValue)].join(', ')}`, home.file(f));
    }
    for (const q of ['verify-command-paths', 'verify-failure-directions']) {
      const r = could(q, gsd(['check', q, P, '--raw'], stage));
      for (const x of Array.isArray(r.commands) ? (r.commands as Json[]) : []) if (x.severity === 'blocker') bad(`${String(x.plan)}: the check "${String(x.command)}": ${String(x.reason ?? x.status)}`, home.file(String(x.plan)));
    }
    if (planned === null && isFile(`${dir}/${P}-CONTEXT.md`) && workflowFlag(top, 'context_coverage_gate') !== 'false') {
      const r = could('check.decision-coverage-plan', gsd(['query', 'check.decision-coverage-plan', dir, `${dir}/${P}-CONTEXT.md`], stage));
      if (r.passed !== true) bad(String(r.message ?? 'a decision of CONTEXT.md is in no plan'));
    }
    const ex = exampleCoverage(stage, dir, P);
    for (const id of ex.noPlan) if (planned === null || planned.some((i) => i.id === id)) bad(`${id}: no plan names it`, home.id(id));
    for (const x of ex.planMismatches) bad(`a plan gives another outcome than the SPEC: ${x}`, home.file(ex.mismatchFile.get(x) ?? ''));
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
  return out;
}
const textsOf = (xs: Problem[]): string[] => [...new Set(xs.map((x) => x.text))];

/** gsd-core's per-phase test strategy, as a draft: only where the test audit is on and there is none. */
const TASK_ROW = /^\| [\d.]+-\d+-\d+ \|.*$/gm;
/** The draft of the checks with the rows of these plans; null = somebody worked in it (a row is no longer pending, or it is no draft), so it stays as it is. */
function draftAgain(text: string, fresh: string): string | null {
  const rows = text.match(TASK_ROW) ?? [], now = (fresh.match(TASK_ROW) ?? []).join('\n');
  if (!/^status: draft$/m.test(text) || rows.length === 0 || !text.includes(rows.join('\n')) || rows.some((r) => !r.endsWith('| ⬜ pending |'))) return null;
  return text.replace(rows.join('\n'), () => now);
}
function validationDraft(inp: Inputs, d: PlanData, threats: ReturnType<typeof threatIds>): string {
  const { P } = inp.meta;
  const test = testCmd(inp.place.top);
  const rows = d.plans.flatMap((p) => p.tasks.map((t) => {
    const cmd = t.checks.map((k) => `\`${k.command.replace(/\|/g, '\\|')}\``).join('<br>');
    const th = threats.filter((x) => x.task === t.id);
    return `| ${P}-${p.id}-${(t.id.split('.')[1] ?? '').padStart(2, '0')} | ${p.id} | ${p.wave} | ${requirementsOf([t], inp.items).join(', ') || '—'} | ${th.map((x) => x.id).join(', ') || '—'} | ${th.map((x) => x.mitigation.replace(/\|/g, '\\|')).join('; ') || 'N/A'} | automated | ${cmd} | ${t.files.some((f) => f.change === 'create') ? '❌ made by the task' : '✅'} | ⬜ pending |`;
  }));
  const hand = d.plans.flatMap((p) => p.tasks.flatMap((t) => t.by_hand));
  return `---
phase: "${P}"
slug: "${inp.dir.replace(/^[0-9.]+-/, '')}"
status: draft
nyquist_compliant: false
wave_0_complete: false
created: "${new Date().toISOString().slice(0, 10)}"
---

# Phase ${P} — Validation Strategy

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Full suite command** | ${test === '' ? 'none found' : `\`${test}\``} |

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
${rows.join('\n')}

## Manual-Only Verifications

${hand.length > 0 ? hand.map((h) => `- ${h.replace(/\s+/g, ' ')}`).join('\n') : 'All phase behaviors have automated verification.'}
`;
}

/** What a run made, ready to be written. */
type Made = { data: PlanData; files: Map<string, string>; open: Finding[]; /** the text of the ledger file, '' = none */ rounds: string; threats: ReturnType<typeof threatIds>; /** the text of GROUPS.md, '' = one run */ groups: string; /** in groups: the plans of each */ parts?: PlanData[]; /** the last look: what it leaves, and whether it held all of it */ last?: { left: Open[]; unsure: Unsure } };

// ── 6. into the repo: all of it or nothing ──────────────────────────────────

/** A file with words that no commit has, as `git status` lists it ('' = none, or no such file). */
/** The answers to earlier reviews ('' = none yet). A file that cannot be read is never "none": it would be written over. */
function ledgerNow(file: string): string {
  try {
    return readFileSync(file, 'utf8');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return '';
    return die(`${file} is there and cannot be read (${(e as Error).message}): it holds the answers to earlier reviews, and this command writes it again`);
  }
}

function notInGit(top: string, file: string): string {
  if (isFile(`${top}/${file}`) && git(top, ['ls-files', '--error-unmatch', '--', file]).status !== 0) return `?? ${file}\n`;
  return git(top, ['status', '--porcelain', '--', file]).stdout;
}

function land(inp: Inputs, { data: d, files, rounds: roundsText, threats, groups: groupsText, last }: Made, a: Args, gsd: Gsd): string {
  const { top, pd, p: P, n } = inp.place;
  const rel = inp.place.rel(pd);
  const PLANNING = ['.planning/ROADMAP.md', '.planning/STATE.md', '.planning/state.json'];
  const validation = `${rel}/${P}-VALIDATION.md`;
  const makeValidation = workflowFlag(top, 'nyquist_validation') !== 'false' && !isFile(`${top}/${validation}`);
  // after a replan the draft of the first plan names tasks and waves that are others now
  const draft = makeValidation || !isFile(`${top}/${validation}`) ? '' : readText(`${top}/${validation}`), again = draft === '' ? '' : notInGit(top, validation) !== '' ? null : draftAgain(draft, validationDraft(inp, d, threats));
  if (again === null) say(`  ⚠ ${P}-VALIDATION.md was worked in, so it stays as it is: its rows may have old numbers and waves of the plans`);
  // the review's findings with their answers, for the proof of the phase (src/proof.ts)
  const ledger = inp.meta.ledger;
  const answers = `${rel}/${P}${FINDINGS_SUFFIX}`;
  // a whole part of the review has a line only when the owner answered it
  const owned = (f: Finding): boolean => !inp.leftOpen.includes(f) && (ledger?.owner ?? []).some((o) => o.by === undefined && o.finding === f.id);
  const lines = ledger === null ? [] : planAnswerLines(inp.findings.filter((f) => !inp.apart.includes(f) || owned(f)), d.answers, ledger.owner ?? []);
  const rounds = `${rel}/${P}${LEDGER_SUFFIX}`, groups = `${rel}/${P}${GROUPS_SUFFIX}`, looked = `${rel}/${P}${LAST_LOOK_SUFFIX}`, side = [...(last !== undefined ? [looked] : []), ...(lines.length > 0 ? [answers] : []), ...(roundsText !== '' ? [rounds] : []), ...(groupsText !== '' ? [groups] : [])];
  const old = inp.planNames.map((f) => `${rel}/${f}`);
  const fresh = [...files.keys()].map((f) => `${rel}/${f}`);
  const gone = old.filter((f) => !fresh.includes(f));
  const touched = [...new Set([...PLANNING, validation, ...side, ...old, ...fresh])];
  for (const f of side) if (notInGit(top, f) !== '') die(`${f} was changed while the planner ran: commit it, then run this again`);
  // also before the undo, which writes the same files
  const linked = touched.filter((f) => throughLink(top, f));
  if (linked.length > 0) die(`a symbolic link is in the way, and what is written there could land outside of the worktree: ${linked.join(', ')}`);
  const before = new Map(touched.map((f) => [f, isFile(`${top}/${f}`) ? readFileSync(`${top}/${f}`) : null]));
  const head = chomp(git(top, ['rev-parse', 'HEAD']).stdout);
  const undo = (): void => {
    // the index too (gsd-core stages before it commits); never a commit
    if (chomp(git(top, ['rev-parse', 'HEAD']).stdout) !== head) return;
    git(top, ['reset', '-q', '--', ...touched.filter((f) => before.get(f) !== null || git(top, ['ls-files', '--', f]).stdout !== '')]);
    for (const [f, b] of before) if (b === null) rmSync(`${top}/${f}`, { force: true }); else writeFileSync(`${top}/${f}`, b);
  };
  try {
    const roadmap = roadmapWithPlans(readFileSync(`${top}/.planning/ROADMAP.md`, 'utf8'), n, d.plans.map((p) => ({ file: `${P}-${p.id}-PLAN.md`, title: p.title })));
    if (roadmap === null) return fail(`phase ${n} has no section in .planning/ROADMAP.md`);
    // first of all: the old plans may hold these answers, and nobody else does
    if (roundsText !== '') writeFileSync(`${top}/${rounds}`, roundsText);
    for (const f of gone) rmSync(`${top}/${f}`, { force: true });
    for (const [f, t] of files) writeFileSync(`${pd}/${f}`, t);
    if (last !== undefined) writeFileSync(`${top}/${looked}`, lastLookText(P, 'done', plansHash(pd, P), last.left, last.unsure));
    writeFileSync(`${top}/.planning/ROADMAP.md`, roadmap);
    if (makeValidation) writeFileSync(`${top}/${validation}`, validationDraft(inp, d, threats));
    if (again !== null && again !== '' && again !== draft) writeFileSync(`${top}/${validation}`, again);
    if (lines.length > 0) writeFileSync(`${top}/${answers}`, findingsWith(readText(`${top}/${answers}`), P, 'plan', ledger?.sha ?? '', lines, chomp(git(top, ['rev-parse', '--verify', '--quiet', `${ledger?.sha}^{commit}`]).stdout) || undefined));
    if (groupsText !== '') writeFileSync(`${top}/${groups}`, groupsText);
    const must = (what: string, args: string[]): Json => {
      const r = gsd(args);
      if (!r.ok) fail(`gsd-core: ${what} failed: ${r.words}`);
      return r.json ?? {};
    };
    if (isFile(`${top}/.planning/STATE.md`)) must('state.planned-phase', ['query', 'state.planned-phase', '--phase', P, '--name', inp.title, '--plans', String(files.size)]);
    must('roadmap.annotate-dependencies', ['query', 'roadmap.annotate-dependencies', P]);
    if (!a.replan) {
      const f = flowStep(top, n, a.ui);
      if (f.step !== 'review' && !(f.step === 'ui-agree' && (d.screen_changes ?? []).length > 0)) fail(`the plans are written, but gsdt-flow-next ${n} says ${f.step === '' ? f.words : `step=${f.step}`}, not step=review`);
    }
    const dirty = (f: string): boolean => git(top, ['status', '--porcelain', '--', f]).stdout !== '';
    const add = [...fresh, ...PLANNING, ...(makeValidation || (again !== null && again !== draft) ? [validation] : []), ...side].filter((f) => isFile(`${top}/${f}`) && dirty(f));
    const c = must('commit', ['query', 'commit', `docs(${P}): ${a.last ? 'the last look at all plans before the build' : a.replan ? 'fold the plan review into the plans' : 'create phase plan'}`, '--files', ...add, ...(gone.length > 0 ? ['--files-removed', ...gone] : [])]);
    if (c.committed === true) return 'committed';
    if (c.skipped === true) return `not committed: ${String(c.reason)}`;
    return fail(`gsd-core did not commit the plans: ${String(c.reason ?? '')} ${String(c.error ?? '')}`.trim());
  } catch (e) {
    undo();
    throw e;
  }
}

// ── a phase in groups ───────────────────────────────────────────────────────

const idsOf = (inp: Inputs, gs: Group[], i: number): Item[] => inp.phase.items.filter((x) => gs[i]?.ids.includes(x.id));
/** What is wrong when the plans of these groups are put together. The files are looked at afresh, as for each group: `whole` was collected before this run saved GROUPS.md. */
function togetherProblems(whole: Inputs, gs: Group[], parts: (PlanData | null)[]): Problem[] {
  const { exists, lines, ignored, scripts } = repoFacts(whole.place.top);
  const on = (i: number): boolean => (parts[i] ?? null) !== null;
  return planProblems(arrange(joinParts(parts)).data, {
    ...whole.ctx, exists, lines, ignored, scripts, size: undefined, ask: [], items: gs.flatMap((_g, i) => (on(i) ? idsOf(whole, gs, i) : [])), pages: whole.phase.pages.filter((x) => gs.some((g, i) => on(i) && g.pages.includes(x))),
    group: { nr: 0, groups: gs, parts },
  });
}
/** The groups that are planned while others are not: beside the kept plan in git's folder, so that nothing in the repo looks like a plan before all of it is one. */
type Done = { key: string; findings: Finding[]; open: Finding[]; /** the holes it left as the agreed screens say */ left?: Left[]; /** its readers that named all they may: a run that goes on says it too */ full?: Full[] };
type Full = { group: number; reader: Reader; look: number; named: number };
/** One finding of that look: `by` = which of its readers said it, `plans` = the plans it is about, as far as it names them. */
type Clash = { group: number; f: Finding; by: number; plans: number[]; hold?: Hold };
/** The look at all plans together after a replan, as far as it is: the plans as it found them, its findings, the answers to them, the next group to ask; `open` null = its last look is not done. */
type Look = { first: { done: Done[]; parts: (PlanData | null)[] }; found: Clash[]; answers: PlanData['answers']; next: number; open: Clash[] | null; /** the last look: the small mend after its second look, as far as it is */ end?: Round; /** did a reader hold all plans to the end? '' = yes */ unsure?: Unsure;
  /** the last look: what code itself asked a later group; the findings whose mend was taken: every other one is open (unmended); the last try of a finding that only came with other screens: which */
  tried?: string[]; asks?: Clash[]; mended?: string[]; screens?: Record<string, string> };
/** one round of mends: the next group, the plans before it, the findings that had their turn */
type Round = { next: number; first: { done: Done[]; parts: (PlanData | null)[] }; tried?: string[] };
/** how the build can hold what is still open after the last look */
type Hold = { test: string; hand: string; change: string; lost: string };
type Said = { group: number; serious: boolean; text: string; by: number; plans: number[]; hold?: Hold };
type Heard = { said: Said[]; unsure: Unsure };
type Progress = { done: Done[]; parts: (PlanData | null)[]; look?: Look; /** the last look: what each reader said that is through, null = it gave no good answer twice */ readers?: (Heard | null)[] };
/** How far a run over groups came that did not end: each group, each reader and each turn after the look at all plans is one step. 0 = nothing is kept. */
export function planSteps(top: string, P: string): number {
  const p = readProgress(keptFile(top, P).replace(/-plan\.json$/, '-groups.json'));
  return p === null ? 0 : p.done.length + (p.readers ?? []).filter((x) => x !== null).length + (p.look === undefined ? 0 : 1 + p.look.next + (p.look.open === null ? 0 : 1));
}
const progressSum = (p: Progress): string => hashOf(JSON.stringify([p.done, p.parts, ...(p.look === undefined ? [] : [p.look]), ...(p.readers === undefined ? [] : [p.readers])]));
function readProgress(file: string): Progress | null {
  try {
    const p = JSON.parse(readFileSync(file, 'utf8')) as Progress & { schema?: number; sum?: string };
    return p.schema === 1 && p.sum === progressSum(p) ? { done: p.done, parts: p.parts, ...(p.look === undefined ? {} : { look: p.look }), ...(p.readers === undefined ? {} : { readers: p.readers }) } : null;
  } catch {
    return null;
  }
}

// ── the steps ───────────────────────────────────────────────────────────────

const TRIES = 2;
/** the compact point of the readers of the last look: they hold all plans and open code beside them. The models hold 1,000,000 (Anthropic's page of each model, 31 December 2026) */
const LAST_ROOM = 600_000;
/** where older words of these plans stand: the records of Claude's sessions, and the plans kept as data */
const OLD_WORDS = (top: string): string[] => [path.join(claudeHome(), 'projects'), path.join(path.resolve(top, chomp(git(top, ['rev-parse', '--git-common-dir']).stdout)), 'gsdt-plan')].map((x) => normalizePath(path.resolve(x)));
const notReady = (open: Finding[]): string => {
  const list = (fs: Finding[]): string => fs.map((f) => `\n  - ${f.text}`).join(''), yours = open.filter((f) => OWNERS.test(f.text)), faults = open.filter((f) => !yours.includes(f));
  return `NOT ready to build: ${[...(faults.length > 0 ? [`the last look found what the mends after it did not close:${list(faults)}`] : []), ...(yours.length > 0 ? [`the planner says that this is yours to decide:${list(yours)}`] : [])].join('\n')}`;
};

async function plan(a: Args): Promise<number> {
  const pl = phasePlace(C, a.repo, a.n, '<N>');
  const { top, pd, p: P, n } = pl;
  const inParts = plannedGroups(readText(`${pd}/${P}${GROUPS_SUFFIX}`));
  if (a.list || a.owner.length > 0) {
    const review = readText(`${pd}/${P}-REVIEWS.md`);
    if (review === '') die(`there is no ${P}-REVIEWS.md`);
    const now = roundFindings(top, pd, P, a.owner), found = [...now.review, ...now.dark, ...now.open];
    if (a.list) {
      say(findingList(found));
      for (const x of now.left) err(`left as it is, as the owner said (--replan --owner "${x.id}: <their words>" takes it back): ${x.id}: ${x.text}\n`);
      return 0;
    }
    for (const o of a.owner) if (!found.some((f) => f.id === o.finding)) usage(`${P}-REVIEWS.md has no finding ${o.finding} (gsdt-plan ${n} --findings lists them)`);
  }
  if (a.record !== '' && insideRepo(top, a.record)) usage(`--record: ${a.record} is inside the repo; name a file outside it`);
  if ((process.env.ANTHROPIC_API_KEY ?? '') !== '' && !a.allowKey) die('ANTHROPIC_API_KEY is set, so every run would be billed to that key. Unset it, or say --allow-api-key');
  const compact = compactResolve(pl.main);
  if (!compact.ok) return die(compact.message);
  const program = gsdCli();
  if (program === null) return die(cliMissing());
  const gsd = gsdRunner(program, top);
  const want = a.last ? 'last-look' : a.replan ? 'replan' : 'plan';
  borrowSession(top);
  const f0 = flowStep(top, n, a.ui);
  // the owner takes a "leave it" back: nothing is open, so the flow is past the replan, and it may start all the same while nothing is built (below)
  const takesBack = a.replan && !a.last && ['execute', 'last-look'].includes(f0.step) && roundFindings(top, pd, P, a.owner).back.length > 0;
  const busy = takesBack ? writerProblem(top) : '';
  if (busy !== '') die(`a job still runs here, and its plan would change under it, so no "leave it" is taken back now: ${busy}`);
  if (f0.step !== want && !takesBack) die(f0.step === '' ? `gsdt-flow-next ${n} gives no step: ${f0.words}` : `gsdt-flow-next ${n} says step=${f0.step}, not step=${want}${f0.step === 'replan' ? ' (add --replan)' : ''}`);
  const lookFile = `${pd}/${P}${LAST_LOOK_SUFFIX}`, asked = a.last && lastLook(pd, P).state === 'ask' ? lastLeft(pd, P).left : [], openLooks = toAsk(asked).map((x) => x.id);
  const given0 = a.looks.length;
  // written down by a run that stopped after it
  a.looks = a.looks.filter((o) => o.add || openLooks.includes(o.id) || asked.find((x) => x.id === o.id)?.screen?.owner !== `as it is: "${o.words}"`);
  // the one rule: while the file asks the owner anything, no look starts. Past here the command mends what they want (--add), writes their word (--as-is), or looks at plans that wait for no answer
  const waits = a.last ? waiting(pd, P) : { open: [], broken: [] };
  if (waits.broken.length > 0 || (waits.open.length > 0 && a.looks.length === 0)) {
    const over = 'the last look is over, and nobody looks again: ', file = `${P}${LAST_LOOK_SUFFIX}`, first = waits.open[0];
    if (waits.broken.length > 0) die(`${over}${waits.broken.join(', ')} of ${file} cannot be read, and the file asks the owner something. Repair the entry or put it back (git log -p -- ${pl.rel(lookFile)}), then run this again`);
    const words = `${over}the owner has to answer ${waits.open.join(', ')} of ${file} (--add "${first}: <their words>" or --as-is "${first}: <their words>")`;
    if (given0 === 0) die(words);
    say(`What you gave is written down already. ${words.charAt(0).toUpperCase()}${words.slice(1)}\n  next: step=${f0.step} (gsdt-flow-next ${n})`);
    return 0;
  }
  for (const o of a.looks) if (!openLooks.includes(o.id)) usage(`${P}${LAST_LOOK_SUFFIX} asks nothing about ${o.id}${openLooks.length > 0 ? `: ${openLooks.join(', ')}` : ''}`);
  const said1 = asked.map((x) => { const o = a.looks.find((y) => y.id === x.id && !y.add); return o === undefined || x.screen === undefined ? x : { ...x, screen: { ...x.screen, owner: `as it is: "${o.words}"` } }; });
  const adds = a.looks.filter((o) => o.add), leftNow = said1.filter((x) => !adds.some((o) => o.id === x.id));
  const seen0: Unsure = asked.length > 0 ? lookHead(readFileSync(lookFile, 'utf8')).unsure : '';
  if (a.looks.length > 0) {
    const f = pl.rel(lookFile), was1 = readFileSync(lookFile, 'utf8'), asIs = a.looks.filter((o) => !o.add);
    // the mend of a screen needs the plans as data; without them nothing is mended, and the question stays
    const cannot = adds.length > 0 && !allKept(top, pd, P, readGroups(readText(`${pd}/${P}${GROUPS_SUFFIX}`)).groups);
    // the owner's word stays, whatever becomes of an --add beside it
    if (asIs.length > 0 && notInGit(top, f) !== '') die(`${f} changed and is not committed: commit it first`);
    if (a.dry && asIs.length > 0) say(`would write into ${f}: ${asIs.map((o) => `${o.id} as it is`).join(', ')}`);
    else if (asIs.length > 0) {
      writeFileSync(lookFile, lastLookText(P, 'done', lookHead(was1).plans, said1, seen0));
      const c = gsd(['query', 'commit', `docs(${P}): the owner's word to the last look`, '--files', f]);
      if (!c.ok || (c.json?.committed !== true && c.json?.skipped !== true)) { writeFileSync(lookFile, was1); die(`gsd-core did not commit ${f}: ${c.words}`); }
      say(`✔ ${asIs.map((o) => o.id).join(', ')}: built as it is`);
    }
    if (cannot) {
      const ids = adds.map((o) => o.id).join(', ');
      err(`✖ gsdt-plan: ${ids} ${NOT_ADDED}: the plans are not kept as data on this computer (planned or changed by hand, or elsewhere), so no planner can mend them here. ${P}${LAST_LOOK_SUFFIX} keeps every entry, and the question stays open\n  either gsdt-plan ${n} --last-look --as-is "${adds[0]?.id}: <the owner's words>", or change the plan and the UI-SPEC by hand: then a new review of the plans comes first\n`);
      return 1;
    }
    if (adds.length === 0) {
      if (!a.dry) { const next = flowStep(top, n, a.ui); say(`  next: step=${next.step || '?'} (gsdt-flow-next ${n})`); }
      return 0;
    }
  }
  const names = readdirSync(pd);
  const plansNow = names.filter((f) => PLAN_RE(P).test(f));
  if (matchingSummaries(plansNow, names.filter((f) => isFile(`${pd}/${f}`))).length > 0) die('a plan of this phase already ran (it has a SUMMARY): this command plans only before the build');
  if (!a.dry) {
    const open = git(top, ['status', '--porcelain', '--untracked-files=no', '--', '.planning/ROADMAP.md', '.planning/STATE.md', '.planning/state.json', ...plansNow.map((f) => `${pl.rel(pd)}/${f}`)]).stdout;
    // untracked and ignored too: what is written by hand there must not be replaced or committed along
    const own = [GROUPS_SUFFIX, ...(a.replan ? [FINDINGS_SUFFIX, LEDGER_SUFFIX] : [])].map((x) => notInGit(top, `${pl.rel(pd)}/${P}${x}`)).join('');
    const review = `${pl.rel(pd)}/${P}-REVIEWS.md`, ignored = (f: string): boolean => git(top, ['check-ignore', '-q', '--', f]).status === 0;
    if (a.replan && (planOpen(pd, P).length > 0 || (inParts.length > 0 && !ignored(review))) && notInGit(top, review) !== '') die(`${review} changed and is not committed: commit it first, else its answers take the place of those to the review before it`);
    // the plans go into git without the answers (or, in groups, without the review they answer), and the next replan cannot start; where git ignores the plans too, nothing is committed at all
    const lost = [`${pl.rel(pd)}/${P}${LEDGER_SUFFIX}`, ...(inParts.length > 0 ? [review] : [])].find(ignored);
    if (a.replan && lost !== undefined && plansNow.some((f) => !ignored(`${pl.rel(pd)}/${f}`))) die(`git ignores ${lost}, and the answers to the review are written ${lost === review ? 'for it' : 'there'}: take the rule out of .gitignore, then run this again`);
    if (open + own !== '') die(`uncommitted changes in files this command writes: commit them or put them back first\n${chomp(open + own)}`);
  }

  if (a.groups === 'no' && isFile(`${pd}/${P}${GROUPS_SUFFIX}`)) die(`${P}${GROUPS_SUFFIX} is there, so the phase is planned in groups: delete it to plan in one run`);

  /** what the user said has to be said again when a run that stopped goes on */
  const words = a.owner.length > 0 ? ', with the same --owner and --decline,' : '';
  const started = new Date();
  const progressFile = keptFile(top, P).replace(/-plan\.json$/, '-groups.json');
  const recordFile = a.record !== '' ? a.record : path.join(path.resolve(top, chomp(git(top, ['rev-parse', '--git-common-dir']).stdout)), 'gsdt-plan', `${P}-${started.toISOString().replace(/[:.]/g, '-')}.json`);
  const record: Json & { runs: AiRun[]; critic: Json[]; critic_checked: Partial<Record<Reader, unknown[]>>; /** the readers that named all that they may */ at_the_limit: Full[] } = {
    schema: 2, command: 'gsdt-plan', toolkit: gsdVersion(), phase: P, mode: want, dry_run: a.dry, model_asked: a.model === '' ? 'default' : a.model,
    head: chomp(git(top, ['rev-parse', 'HEAD']).stdout), started: started.toISOString(), ended: null, seconds: null, outcome: 'running', reason: '', runs: [], totals: null, ordered: [], critic: [], critic_checked: {}, at_the_limit: [], answers: [], owner: a.owner, plans: [], commit: '',
  };
  /** the group that is planned now, 0 = none */
  let nowGroup = 0;
  const save = (): void => {
    const sum = <T extends number>(xs: (T | 'unknown')[]): number | 'unknown' => (xs.includes('unknown') ? 'unknown' : Math.round((xs as number[]).reduce((s, x) => s + x, 0) * 1e6) / 1e6);
    const tok = (k: 'input' | 'output' | 'cache_read' | 'cache_write'): number | 'unknown' => sum(record.runs.map((r) => (r.tokens === 'unknown' ? 'unknown' : r.tokens[k])));
    record.totals = { runs: record.runs.length, ai_seconds: sum(record.runs.map((r) => r.seconds)), cost_usd: sum(record.runs.map((r) => r.cost_usd)), tokens: { input: tok('input'), output: tok('output'), cache_read: tok('cache_read'), cache_write: tok('cache_write') } };
    mkdirSync(path.dirname(recordFile), { recursive: true });
    writeFileSync(recordFile, `${JSON.stringify(record, null, 2)}\n`);
  };
  const close = (outcome: string, reason = ''): void => {
    const end = new Date();
    Object.assign(record, { ended: end.toISOString(), seconds: Math.round((end.getTime() - started.getTime()) / 100) / 10, outcome, reason });
    save();
  };
  try {
    save();
  } catch (e) {
    die(`--record: cannot write ${recordFile}: ${(e as Error).message}`);
  }

  /** a phase in groups: what is kept when this run ends too early */
  let stays = '';
  /** what stops each AI program that runs now */
  const kills = new Set<() => void>();
  const onSignal = (): void => {
    for (const k of kills) k();
    if (startDir !== '') rmSync(startDir, { recursive: true, force: true });
    close('stopped', `stopped by a signal; ${stays === '' ? 'nothing was changed' : stays}`);
    process.exit(130);
  };
  process.on('SIGINT', onSignal);
  process.on('SIGTERM', onSignal);
  process.on('SIGHUP', onSignal);

  const room = roomEnv(String(Math.max(LAST_ROOM, Number(compact.value || 0))));
  /** the user exported a smaller point, and it wins: a fresh reader of all plans would hit the same wall */
  const wall = room[COMPACT_ENV] === undefined && tokensOf(process.env[COMPACT_ENV] ?? '') < LAST_ROOM ? `CLAUDE_CODE_AUTO_COMPACT_WINDOW is set to ${process.env[COMPACT_ENV]} here, and a fresh reader would hit the same wall` : '';
  const start = (o: Pick<AiAsk, 'role' | 'prompt' | 'schema' | 'resume' | 'seen' | 'model' | 'system' | 'effort' | 'onBegin' | 'dirs'> & { minutes?: number; /** it must hold all plans to the end: more room */ room?: boolean; /** … and no old plans or records of other sessions */ wide?: boolean }): ReturnType<typeof askClaude> => {
    let mine: (() => void) | null = null;
    const minutes = o.minutes ?? a.minutes;
    const wide = o.wide === true ? { refuse: ['Read', 'Grep', 'Glob'].flatMap((t) => OLD_WORDS(top).map((d) => `${t}(/${d}/**)`)), env: room } : { env: o.room === true ? room : compactEnv(compact.value) };
    return askClaude({ ...o, cwd: top, ...wide, timeoutMs: minutes * 60_000 }, (k) => {
      if (mine !== null) kills.delete(mine);
      mine = k;
      if (k !== null) kills.add(k);
    }).then((r) => {
      if (nowGroup > 0) r.run.group = nowGroup;
      r.run.minutes_most = minutes;
      return r;
    });
  };
  const tell = (r: AiRun, who = ''): void => say(`  ${r.result === 'ok' ? '✔' : '✖'} ${who === '' ? '' : `${who}: `}${Math.round(r.seconds)} s, ${r.cost_usd === 'unknown' ? 'cost unknown' : `$${r.cost_usd.toFixed(2)}`}`);
  const ask = async (o: Pick<AiAsk, 'role' | 'prompt' | 'schema' | 'resume' | 'seen' | 'effort'> & { minutes?: number }): Promise<{ run: AiRun; data: unknown; seen: Seen | null }> => {
    say(`▶ ${{ groups: 'Claude splits the phase into groups', planner: 'Claude studies the code and plans', fix: 'the problems go back to the planner', critic: '', answer: 'the planner answers the findings' }[o.role]}…`);
    const r = await start({ ...o, model: a.model });
    record.runs.push(r.run);
    save();
    tell(r.run);
    if (r.data === null) fail(`the ${o.role} run gave no plan data: ${r.run.reason}${r.run.result === 'timeout' && tooLong !== '' ? `. ${tooLong}` : ''}`);
    return r;
  };

  /** what to say when the planner runs out of time */
  let tooLong = '';
  /** a replan of a kept plan: the file with the start that all readers share */
  /** startAgain: for a reader whose session is lost, the start with the plan as it is at the second look */
  let startFile = '', startAgain = '', startDir = '', over = false;
  /** the ids of the group in hand, null = no groups: how much a reader may name */
  let groupIds: number | null = null;
  /** each reader's session, to go on in the second look */
  const sessions: Partial<Record<Reader, { id: string; seen: Seen | null }>> = {};
  /**
   * One look of all readers at the same time. One without a usable answer is asked once more; when that
   * fails too, or its time is over, the others are stopped and waited for, and the run fails: what was not
   * looked at is never "nothing found". The findings come in the order of the readers, not of their ends.
   */
  /** What the owner left as it is, and no finding of this round says again: a reader that finds it once more finds nothing new. Their word stays, and no mend of it is paid. */
  const leftStill = ((): Set<string> => {
    const r = a.last ? null : roundFindings(top, pd, P, a.owner), again = r === null ? [] : [...r.review, ...r.dark, ...r.open].map((f) => faultWords(f.text));
    return new Set(!a.replan ? [] : leftIn(pd, P).map((x) => faultWords(x.text)).filter((x) => !again.includes(x)));
  })();
  /** the number of a fault that stays open: also none that a fault has which the owner left, before or in this very run, for they name that one by it */
  const openNr = (id: string, group: number, open: Finding[]): string => freeId(openId(id, group), new Set([...(a.replan ? leftIn(pd, P) : []), ...open].map((x) => x.id).concat(a.owner.filter((o) => o.declined).map((o) => o.finding))));
  const news = <T extends { text: string }>(fs: T[]): T[] => fs.filter((f) => {
    const was = leftStill.has(faultWords(f.text));
    if (was) say(`  left as it is, as the owner said: ${f.text}`);
    return !was;
  });
  const look = async (nr: 1 | 2, kinds: Reader[], prompt: (k: Reader) => string, from: number): Promise<(Finding & { reader: Reader; look: number })[]> => {
    const small = startFile !== '';
    say(nr === 1 ? '▶ three readers look for what would break…' : small ? `▶ ${kinds.join(', ')}: a look at what the answers changed…` : '▶ the readers look at what changed…');
    let dead = '';
    // the reader of tests starts when the one of promises got its first sign: only then can it read the same start from the cache
    let begin = (): void => {};
    const begun = new Promise<void>((ok) => { begin = ok; });
    const share = nr === 1 && small;
    const one = async (kind: Reader): Promise<Json[]> => {
      if (share && kind === 'tests') {
        let t: NodeJS.Timeout | undefined;
        await Promise.race([begun, new Promise<void>((ok) => { t = setTimeout(ok, Number(process.env.GSDT_PLAN_SIGN_MS) || 60_000); })]);
        clearTimeout(t);
        if (dead !== '' || over) return [];
      }
      for (const attempt of [1, 2] as const) {
        const s = nr === 2 ? sessions[kind] : undefined;
        const r = await start({ role: 'critic', prompt: prompt(kind), schema: small ? changeForm(kind) : READERS[kind].schema, model: READERS[kind].model || a.model, resume: s?.id ?? '', seen: s?.seen ?? null, system: nr === 2 && s === undefined && startAgain !== '' ? startAgain : startFile, dirs: startDir === '' ? [] : [startDir], ...(share && kind === 'promises' ? { onBegin: begin } : {}) });
        if (kind === 'promises') begin(); // ended without a sign: nobody waits for it
        const data = r.data as Json | null;
        Object.assign(r.run, { reader: kind, look: nr, attempt });
        const its = READERS[kind].list, other = its === 'proofs' ? 'promises' : 'proofs';
        if (data !== null && small && Array.isArray(data[other]) && (data[other] as unknown[]).length > 0 && !((data[its] as unknown[] | undefined)?.length)) Object.assign(r.run, { result: 'error', reason: `the reader of ${kind} did the job of another one` });
        if (data !== null && !Array.isArray(data.findings)) Object.assign(r.run, { result: 'error', reason: 'the answer has no list of findings' });
        record.runs.push(r.run);
        save();
        tell(r.run, kind);
        if (r.run.result === 'ok' && data !== null) {
          if (r.run.session !== 'unknown') sessions[kind] = { id: r.run.session, seen: r.seen };
          const l = data[READERS[kind].list];
          record.critic_checked[kind] = [...(record.critic_checked[kind] ?? []), ...(Array.isArray(l) ? l : [])];
          const most = nr === 1 ? findingsMost(groupIds) : MAX.again, named = (data.findings as Json[]).slice(0, most);
          if (named.length === most) {
            record.at_the_limit.push({ group: nowGroup, reader: kind, look: nr, named: most });
            save();
            say(`  ⚠ the reader of ${kind} named ${most} finding(s), all that it may: there may be more`);
          }
          return named;
        }
        if (s !== undefined) s.seen = r.seen;
        if (dead !== '') return [];
        if (attempt === 2 || r.run.result === 'timeout') {
          dead = `the reader "${kind}" gave no usable answer, so it is not known whether the plan holds: ${r.run.reason}`;
          for (const k of kills) k();
        }
        if (dead !== '') return [];
      }
      return [];
    };
    const got = await Promise.all(kinds.map(one));
    if (dead !== '') fail(dead);
    const found = news(got.flatMap((xs, i) => xs.map((x) => ({ severity: String(x.severity ?? ''), text: `${String(x.what ?? '')} [${String(x.where ?? '')}]${x.fix ? ` Proposed: ${String(x.fix)}` : ''}`, reader: kinds[i] as Reader, look: nr }))))
      .map((x, i) => ({ id: `F${from + i + 1}`, ...x }));
    record.critic.push(...found);
    save();
    say(`  ${found.length} finding(s)`);
    return found;
  };

  try {
    const whole = collect(pl, a, gsd);
    say(`Phase ${n}: ${whole.title} — ${whole.items.length} ids to prove${a.replan ? `, ${whole.findings.length} review finding(s)` : ''}`);
    const standing = (): string => readdirSync(pd).filter((f) => PLAN_RE(P).test(f) || f === `${P}-REVIEWS.md` || f === `${P}${LEDGER_SUFFIX}` || f === `${P}${GROUPS_SUFFIX}`).sort().map((f) => `${f} ${hashOf(readText(`${pd}/${f}`))}`).join('\n');
    let was = standing();
    const reviewed = whole.findings.filter((f) => !whole.leftOpen.includes(f));

    /** One run: the planner, the checks, the readers. In groups: for one group, and `parts` comes back with what the order of the plans changed in the others. */
    const make = async (inp: Inputs): Promise<{ data: PlanData; files: Map<string, string>; open: Finding[]; left: Left[]; parts: (PlanData | null)[]; /** the changes of screens (by their `was`) that the planner named for one of these findings */ named: string[]; /** those that were sent back and are gone */ sentBack: string[] }> => {
      const sentBack: string[] = [];
      const job = inp.job;
      /** a reader of one group is told what the others do */
      const note = `${job === null ? '' : groupNote(job.groups, job.at, job.parts)}${(inp.ctx.agreed ?? '') === '' ? '' : screensNote(inp.meta.ledgerHead ?? '')}`;
      // a plan that is made whole: the planner's own questions are those of 0.45.0, word for word; its three readers share a start since the release after 0.48.0. Only a replan of a kept plan sends and reads just what changes
      const prev = inp.prev;
      startFile = '';
      groupIds = job === null ? null : (job.groups[job.at] as Group).ids.length;
      for (const k of READER_ORDER) delete sessions[k];
      let session = '';
      let seen: Seen | null = null;
      const named = new Set<string>();
      // the changes of the agreed screens (by their `was`) that somebody asked for, as the planner names who (`for`) and as the program knows it; and those that nobody did
      const yes = new Set([...(inp.meta.ledger?.owner ?? []).filter((o) => !o.declined && !o.rest).map((o) => o.finding), ...(inp.ctx.must ?? []), ...(inp.ctx.wanted ?? []), ...(a.said.length > 0 ? ['OWNER'] : [])]);
      const askedFor = new Set<string>(), namedNow = new Set<string>(), unasked = new Set((prev?.screen_changes ?? []).filter((x) => x.unasked).map((x) => x.was));
      const turn = async (role: AiRun['role'], prompt: string, effort = ''): Promise<{ data: PlanData; run: AiRun }> => {
        const form = prev === null ? PLAN_SCHEMA : CHANGE_SCHEMA;
        const r = await ask({ role, prompt, schema: inp.meta.uiPages === undefined ? form : withPages(form), resume: session, seen, effort, ...(role === 'planner' ? { minutes: firstMinutes(groupIds, a.timed ? a.minutes : 0) } : {}) }); // a failed one goes on as 'fix', at the normal effort
        seen = r.seen;
        if (r.run.session !== 'unknown') session = r.run.session;
        const d = arrange(r.data as PlanData).data, rows: unknown = (r.data as Json | null)?.screen_changes;
        for (const x of Array.isArray(rows) ? rows as (Json | null)[] : []) if (String(x?.for ?? '').toUpperCase().split(/[^A-Z0-9]+/).some((w) => yes.has(w))) askedFor.add(flat(String(x?.was ?? '')));
        if (a.last) for (const x of Array.isArray(rows) ? rows as (Json | null)[] : []) {
          const was = flat(String(x?.was ?? '')), now = flat(String(x?.now ?? '')), ids = String(x?.for ?? '').toUpperCase().split(/[^A-Z0-9]+/);
          const mine = inp.findings.map((f) => f.id).filter((id) => ids.includes(id));
          if (mine.length === 0 || now === '') continue;
          namedNow.add(was);
          if (prev?.screen_changes?.some((y) => y.was === was && y.now === now) === true) inp.ctx.held = [...(inp.ctx.held ?? []), ...mine];
        }
        for (const id of [...(d.changes ?? []).map((c) => c.task), ...(d.tasks ?? []).map((t) => t.id), ...d.plans.flatMap((p) => p.tasks.map((t) => t.id))]) named.add(id);
        return { data: r.data as PlanData, run: r.run };
      };
      let parts = job?.parts ?? [];
      /** All checks of one state of the plan. In groups the others stand beside it, so that what it uses of them is there and the order holds. */
      const judge = (raw0: PlanData): { data: PlanData; ordered: string[]; files: Map<string, string>; problems: string[]; long: string[] } => {
        const raw = raw0.screen_changes === undefined ? raw0 : { ...raw0, screen_changes: raw0.screen_changes.map((x) => (unasked.has(x.was) && !askedFor.has(x.was) ? { ...x, unasked: true as const } : x)) };
        const files = new Map<string, string>();
        if (job === null) {
          const { data, ordered } = arrange(raw);
          const long = sizeProblems(data, inp.ctx);
          let problems = checkPlan(data, inp.ctx);
          if (problems.every((x) => long.includes(x))) {
            for (const [f, t] of renderPlans(data, inp.items, inp.meta)) files.set(f, t);
            problems = [...problems, ...textsOf(fileProblems(inp, files, gsd))];
          }
          return { data, ordered, files, problems, long };
        }
        const own = arrange(raw).data, all = parts.map((p, i) => (i === job.at ? own : p));
        const { data: full, ordered } = arrange(joinParts(all, job.at));
        const next = splitParts(full, all), data = next[job.at] as PlanData;
        const others = new Set(parts.flatMap((p, i) => (p === null || i === job.at ? [] : p.plans.map((x) => x.id))));
        const taken = own.plans.filter((p) => others.has(p.id)).map((p) => `plan ${p.id}: another group has this number: number the plans of this group as you were told`);
        if (taken.length > 0) return { data, ordered, files, problems: taken, long: [] };
        const long = sizeProblems(data, inp.ctx), planned = next.flatMap((p, i) => (p === null ? [] : idsOf(inp, job.groups, i)));
        // what this group breaks in a later one is for that one to mend: it is asked in its turn (broken)
        const by: InGroups = { nr: job.at + 1, groups: job.groups, parts: next }, here = (xs: Problem[]): string[] => textsOf(xs.filter((x) => x.group <= by.nr));
        let problems = [...here(planProblems(full, { ...inp.ctx, size: undefined, items: planned, pages: inp.phase.pages.filter((x) => job.groups.some((g, i) => next[i] !== null && g.pages.includes(x))), group: by,
          ...(inp.ctx.before === undefined ? {} : { before: joinParts(parts.map((p, i) => (i === job.at ? inp.ctx.before as PlanData : p)), job.at) }) })), ...long];
        if (problems.every((x) => long.includes(x))) {
          const beside = new Map<string, string>();
          next.forEach((p, i) => { if (p !== null) for (const [f, t] of renderPlans(p, idsOf(inp, job.groups, i), i === job.at ? inp.meta : { ...inp.meta, group: i + 1, ledger: null })) (i === job.at ? files : beside).set(f, t); });
          problems = [...problems, ...here(fileProblems(inp, new Map([...beside, ...files]), gsd, next.includes(null) ? planned : null, by))];
        }
        if (problems.every((x) => long.includes(x))) parts = next;
        return { data, ordered, files, problems, long };
      };
      /** the checks; what is wrong goes back to the same session, at most TRIES times */
      const settle = async (first: PlanData, run0: AiRun, before: PlanData | null = null): Promise<{ data: PlanData; files: Map<string, string> }> => {
        let raw = first;
        let run = run0;
        let base = before; // a replan: the plan under the last revision
        for (let tries = 0; ; tries++) {
          const { data, ordered, files, problems, long } = judge(raw);
          record.ordered = ordered;
          run.problems = problems;
          save();
          // a paid plan is not thrown away for its size alone, and nobody asks for that again in this run
          if (problems.length === long.length && (tries === TRIES || session === '')) {
            inp.ctx.size?.over.push(...overWords(data, inp.ctx).map((x) => x.file));
            return { data, files };
          }
          if (problems.length === 0) return { data, files };
          say(`  ${problems.length} problem(s) found by the checks`);
          const listed = problems.map((x) => `  - ${x}`).join('\n');
          if (tries === TRIES) fail(`the plan still fails the checks after ${TRIES} tries:\n${listed}`);
          if (session === '') fail(`the plan fails the checks and Claude named no session to go back to:\n${listed}`);
          const fixed = await turn('fix', fixPrompt(problems, prev !== null, prev !== null && data.shape !== undefined));
          // a small change that does not fit is not taken in part: the next one goes over the plan before it
          if (prev === null || data.shape === undefined) base = data;
          raw = mergePlan(base ?? data, fixed.data, prev !== null);
          run = fixed.run;
        }
      };

      if (a.replan) say(prev === null ? '  the last plan is not kept as data here: the whole plan is made again' : '  only what the review changes is written again');
      if (prev !== null) Object.assign(inp.ctx, { before: prev, fresh: inp.findings.map((f) => f.id) });
      const first = await turn('planner', inp.prompt);
      const mending = job?.mend === true;
      let done = await settle(prev === null ? first.data : mergePlan(prev, first.data, true), first.run, prev);

      /** the findings of one look go to the planner in one turn; the plan before it says whether a real one changed it */
      /** the findings of the last answer: the last look reads them beside what it changed */
      let asked: Finding[] = [];
      /** what this run left as the agreed screens say; `raised` = every finding of this run's readers that went to the planner; `judged` = the answers that a reader was asked to judge, by finding */
      let left: (Left & { reader?: Reader })[] = [];
      const raised: Finding[] = [], judged = new Map<string, string>();
      /**
       * A new change of the agreed screens that nobody asked for goes back once: the planner takes it out, or keeps it for something serious; then it is marked,
       * and the owner is asked as always. `may`: the findings of this turn that may be left for the owner instead (checkPlan holds it): only what its reader
       * called low or medium, never one that the last look, the owner or the foreman wants closed. A reader looks at each that is left.
       */
      const keepScreens = async (before: PlanData, its: Finding[]): Promise<void> => {
        if ((inp.ctx.agreed ?? '') === '') return;
        const news = (): string[] => newScreens(before, done.data).map((x) => x.was).filter((x) => !unasked.has(x) && !askedFor.has(x));
        const sent = news(), rows = (done.data.screen_changes ?? []).filter((x) => sent.includes(x.was));
        if (rows.length === 0) return;
        for (const x of sent) unasked.add(x);
        if (session !== '') {
          say(`  ${rows.length} change(s) of the agreed screens that nobody asked for: back to the planner, once`);
          const may = mending ? [] : its.filter((x) => /^(low|medium)$/i.test(x.severity) && !yes.has(x.id) && !inp.leftOpen.includes(x) && !inp.ctx.declined?.includes(x.id)).map((x) => x.id);
          inp.ctx.mayLeave = [...(inp.ctx.mayLeave ?? []), ...may];
          const base = done.data, back = await turn('fix', keepScreensPrompt(rows, may, prev !== null));
          // only a row that comes back empty goes: one that this answer does not name was no question
          const its2 = back.data.screen_changes, had = (base.screen_changes ?? []).filter((x) => Array.isArray(its2) && !its2.some((y) => flat(String(y?.was ?? '')) === x.was));
          done = await settle(mergePlan(base, Array.isArray(its2) && its2.length > 0 ? { ...back.data, screen_changes: [...had, ...its2] } : back.data, prev !== null), back.run, base);
          for (const x of its as (Finding & { reader?: Reader })[]) {
            const a = done.data.answers.find((y) => y.finding === x.id);
            if (a !== undefined && !a.real && LEFT.test(a.how)) left.push({ finding: x.id, how: a.how.replace(LEFT, ''), rows, ...(x.reader === undefined ? {} : { reader: x.reader }) });
          }
          sentBack.push(...rows.filter((x) => !(done.data.screen_changes ?? []).some((y) => y.was === x.was)).map((x) => `"${x.was}" to "${x.now}"`));
          record.screens_sent_back = [...((record.screens_sent_back as Json[] | undefined) ?? []), ...rows.map((x) => ({ was: x.was, now: x.now, kept: (done.data.screen_changes ?? []).some((y) => y.was === x.was) }))];
          save();
        }
        // one that comes back in other words is marked too, and is not sent back again
        for (const x of news()) unasked.add(x);
        const { data, files } = judge(done.data);
        done = { data, files };
      };
      /** a later finding about a hole that is left begins with the id of its finding (leftNote) */
      const names = (f: Finding, id: string): boolean => new RegExp(`^\\W*(?:finding )?${id}\\b`, 'i').test(f.text), isReal = (f: Finding): boolean => done.data.answers.some((x) => x.finding === f.id && x.real);
      const answerOf = (f: Finding): string => JSON.stringify(done.data.answers.find((x) => x.finding === f.id) ?? null);
      const showed = (fs: Finding[]): void => { for (const f of fs) judged.set(f.id, answerOf(f)); };
      /**
       * THE rule for a serious finding (all but low and medium, for not rated is not known): it ends as mended, or a reader who is not the planner was shown the
       * very answer that refuses it, or the owner (of a finding of the review: also the foreman) declined it. This names each one whose answer nobody judged, whatever
       * way it came to it: a turn, a send-back, a later answer that turns a yes into a no. The last look gets them, also when the plan is as it was, and what is
       * here after that look is an open fault. The same holds for what an earlier run left open, for a hole that is left, and for a finding against such a hole.
       */
      const serious = (f: Finding): boolean => !/^(low|medium)$/i.test(f.severity) && !f.text.startsWith('(from the program)');
      const declined = (f: Finding): boolean => a.owner.some((o) => o.declined && o.finding === f.id && (o.by === undefined || !inp.leftOpen.includes(f)));
      /** every group that got it says that another one has to mend it: then nobody does. A serious one, or one that an earlier run left open, no reader's silence closes; a small one is only said */
      const nobodys = (f: Finding): boolean => job !== null && !mending && inp.findings.includes(f) && [...(job.others?.get(f.id) ?? []).map((x) => x.how), done.data.answers.find((x) => x.finding === f.id)?.how ?? ''].every((x) => /^another group\b/i.test(x));
      /** the planner says that words of the review hold something for the owner: nobody else judges that. Said by an earlier group in the same words, it is asked once; in others it may be another matter, so both are asked */
      const askOf = (f: Finding): string => ownersAsk(done.data.answers.find((x) => x.finding === f.id)?.how ?? '');
      const owners = (f: Finding): '' | 'said' | 'new' => {
        if (!a.owner.some((o) => o.rest === true && o.finding === f.id)) return '';
        const ask = askOf(f);
        return ask === '' ? '' : (job?.parts ?? []).slice(0, job?.at ?? 0).some((p) => (p?.answers ?? []).some((x) => x.finding === f.id && sameAsk(ownersAsk(x.how), ask))) ? 'said' : 'new';
      };
      const unsettled = (): Finding[] => {
        const holes = left.map((x) => x.finding), against = raised.filter((f) => !isReal(f) && holes.some((id) => names(f, id)) && judged.get(f.id) !== answerOf(f));
        // the findings of the look at all plans together are judged by that look itself; one of several groups, in the last of them, when none mended it
        return [...(mending ? [] : inp.findings), ...raised].filter((f) => {
          if (isReal(f) || job?.elsewhere?.has(f.id) === true || declined(f) || owners(f) !== '') return false;
          if (against.some((x) => names(x, f.id))) return true;
          const heavy = serious(f) || inp.leftOpen.includes(f);
          if (heavy && nobodys(f)) return true;
          return (heavy || holes.includes(f.id) || against.includes(f)) && judged.get(f.id) !== answerOf(f);
        });
      };
      const answer = async (found: Finding[]): Promise<void> => {
        if (found.length === 0) return;
        asked = found;
        const ids = found.map((f) => f.id);
        inp.ctx.ask.push(...ids);
        Object.assign(inp.ctx, { before: done.data, fresh: ids });
        const answered = await turn('answer', answerPrompt(found, prev !== null, (inp.ctx.agreed ?? '') !== ''), prev === null ? '' : answerEffort(found));
        const before = done.data;
        raised.push(...found);
        done = await settle(mergePlan(before, answered.data, prev !== null), answered.run, before);
        await keepScreens(before, found);
      };
      if (prev !== null) await keepScreens(prev, inp.findings);
      const read1 = done;
      const planText = (d: PlanData, files: Map<string, string>): string => forCritic(files, ledgerRounds(d, inp.meta)) + note;
      /** a first plan: it stands whole in the start that the readers share */
      const whole = (k: Reader): string => readerPrompt(k, { n, title: inp.title, read: inp.read.filter((f) => f.startsWith('.planning/')), facts: inp.facts, plans: 'The whole plan stands at the end of the text you began with.', most: findingsMost(groupIds) });
      /** a replan of a kept plan: the readers get what changed, and the tasks that use it */
      const touched = prev === null ? null : usesChanged(prev, read1.data);
      const opening = (k: Reader): string => (prev === null ? whole(k) : some(k));
      const some = (k: Reader): string => changeReaderPrompt(k, { n, title: inp.title, read: inp.read.filter((f) => f.startsWith('.planning/')), facts: inp.facts, plans: inp.planNames.map((f) => `${pl.rel(pd)}/${f}`), most: findingsMost(groupIds) });
      /** … which stands in the start that they share */
      /** the plans of the groups before this one, as this run left them */
      const renderEarlier = (j: Job): Map<string, string> => new Map(j.parts.slice(0, j.at).flatMap((p, i) => (p === null ? [] : [...renderPlans(p, inp.phase.items.filter((x) => j.groups[i]?.ids.includes(x.id)), { ...inp.meta, group: i + 1, ledger: null })])));
      const shared = (d: PlanData, touched: { changed: string[]; uses: string[] }): string => {
        const its = (ids: string[]): string => d.plans.flatMap((p) => p.tasks).filter((t) => ids.includes(t.id)).map((t) => JSON.stringify(t)).join('\n');
        // the plans of the earlier groups as they are now, whole: the ones in the repo are from before this run
        const earlier = job === null ? [] : [...renderEarlier(job)].map(([f, t]) => { const to = path.join(startDir, f); writeFileSync(to, t, { mode: 0o600 }); return to; });
        const findings = inp.findings.map((f) => { const x = d.answers.find((y) => y.finding === f.id); return `- ${f.id}: ${f.text}\n  ${x?.real === true ? `real, task ${x.task}` : 'not real'}: ${x?.how ?? ''}${leftNote(x)}`; }).join('\n');
        return changeStart({ earlier, findings, changed: changedText(prev as PlanData, d, true), now: its(touched.changed), uses: its(touched.uses) }) + note;
      };
      const writeStart = ({ data: d, files }: typeof done, name: string): string => {
        const its = prev === null ? null : usesChanged(prev, d), docs = inp.read.filter((f) => f.startsWith('.planning/')), file = path.join(startDir, name);
        const part: PlanData = its === null ? d : { ...d, plans: d.plans.map((p) => ({ ...p, tasks: p.tasks.filter((t) => its.changed.includes(t.id) || its.uses.includes(t.id)) })) };
        writeFileSync(file, `You check a plan for one phase of a software project. Nobody has built it yet. You only read. Here stand the agreement (binding) and the code that the plan names, with line numbers. Do not open these again; look with Read, Grep and Glob for what is not here.\n\n${packFiles(top, part, docs)}\n\n${its === null ? planText(d, files) : shared(d, its)}\n`, { mode: 0o600 });
        return file;
      };
      const idle = prev !== null && (mending || samePlan(prev, read1.data));
      if (idle) { if (!mending) say(`  the review changed nothing in the plan${unsettled().length > 0 ? '' : ': no reader is needed'}`); }
      else {
        startDir = mkdtempSync(path.join(tmpdir(), 'gsdt-plan-start-'));
        startFile = writeStart(read1, 'start.md');
      }
      // in groups: no number that a finding of another group has. The numbers of a no (F201 on) go on by themselves
      let count = Math.max(0, ...[...inp.findings, ...(job === null ? [] : reviewed)].filter((f) => !f.text.startsWith(REFUSED)).map((f) => Number(f.id.slice(1))));
      const found = idle ? [] : await look(1, READER_ORDER, opening, count);
      await answer(found);
      // the last plan that the readers know whole; what comes after it nobody has looked at
      let known = mending ? read1.data : prev !== null && changeHidden(prev, read1.data, true) ? prev : read1.data;
      count += found.length;
      const changed = changedText(read1.data, done.data, prev !== null);
      // a hole that is left has to be looked at by the reader who found it, also when the plan is then as it was
      const owes = READER_ORDER.filter((k) => left.some((x) => x.reader === k));
      if (changed !== '' || owes.length > 0) {
        const answers = done.data.answers;
        const again = (k: Reader): string => lookPrompt(found.filter((f) => f.reader === k).map((f) => ({ finding: f, answer: answers.find((x) => x.finding === f.id) })), changed === '' ? 'nothing: the answers alone' : changed);
        const read2 = done;
        // a reader whose session Claude did not name reads the whole plan again
        const second = changed === '' ? [] : prev === null ? READER_ORDER : secondLook(found, answers, read1.data, done.data), kinds = READER_ORDER.filter((k) => second.includes(k) || owes.includes(k));
        showed(found.filter((f) => kinds.includes(f.reader)));
        if (prev !== null) record.second_look = kinds;
        if (startDir !== '' && kinds.some((k) => sessions[k] === undefined)) startAgain = writeStart(read2, 'start-again.md');
        const more = await look(2, kinds, (k) => (sessions[k] === undefined ? `${opening(k)}\n${again(k)}` : again(k)), count);
        count += more.length;
        // a first plan's second look has the words of 0.45.0, which leave out a new plan's frame and one of two entries with one name
        if (known === read1.data && !changeHidden(read1.data, read2.data, prev !== null)) known = read2.data;
        await answer(more);
      }
      const doubt = unsettled();
      const mine = (fs: Finding[]): { finding: Finding; answer: PlanData['answers'][number] | undefined }[] => fs.map((f) => {
        const own = done.data.answers.find((x) => x.finding === f.id), others = job?.others?.get(f.id) ?? [];
        return { finding: f, answer: own === undefined || others.length === 0 ? own : { ...own, how: `${own.how}\n${others.map((x) => `  group ${x.nr} said: not real: ${x.how}`).join('\n')}\n  (Every group got this finding, and none mended it. Judge each of these answers. When each says that another one has to mend it, nobody does: then it is open.)` } };
      });
      const open: Finding[] = [];
      if (!samePlan(known, done.data) || doubt.length > 0) {
        record.plan = done.data;
        let s: { id: string; seen: Seen | null } | null = null;
        /** one look; an answer that is cut, unreadable or compared nothing is asked for once more, then the run fails: never "nothing found" */
        const lastLook = async (nr: number, changed: string, prompt: string): Promise<Finding[]> => {
          say(nr === 1 ? "▶ a fresh reader looks at what the planner's last answer changed…" : '▶ the same reader looks at the mend…');
          for (const attempt of [1, 2] as const) {
            const r = await start({ role: 'critic', prompt, schema: LAST_SCHEMA, model: a.model, resume: s?.id ?? '', seen: s?.seen ?? null });
            const data = r.data as Json | null, xs = data?.findings;
            Object.assign(r.run, { reader: 'last', look: nr, attempt });
            if (data !== null) {
              const bad = !Array.isArray(xs) ? 'the answer has no list of findings' : xs.some((x: Json) => !(LAST_KINDS as readonly unknown[]).includes(x?.kind) || String(x?.what ?? '').trim() === '') ? 'a finding says no kind or no words'
                : !Array.isArray(data.compared) || data.compared.some((x: Json | null) => typeof x?.old !== 'string' || typeof x.now !== 'string') ? 'the answer does not say what it compared'
                : changed !== '' && !data.compared.some((x: Json | null) => `${String(x?.old ?? '')}${String(x?.now ?? '')}`.trim() !== '') ? 'it compared nothing of what changed' : '';
              if (bad !== '') Object.assign(r.run, { result: 'error', reason: bad });
            }
            record.runs.push(r.run);
            save();
            tell(r.run);
            if (r.run.result === 'ok') {
              s = r.run.session !== 'unknown' ? { id: r.run.session, seen: r.seen } : null;
              const small = (xs as Json[]).filter((x) => x.kind === 'small').slice(0, MAX.again); // of the serious ones none is cut
              const all = [...(xs as Json[]).filter((x) => x.kind !== 'small'), ...small].map((x, i) => ({ id: `F${count + i + 1}`, severity: x.kind === 'small' ? 'low' : 'high', text: `${String(x.what)} [${String(x.where ?? '')}]${x.fix ? ` Proposed: ${String(x.fix)}` : ''}`, reader: 'last', look: nr, kind: String(x.kind) }));
              count += all.length;
              record.critic.push(...all);
              const bad = news(all.filter((x) => x.kind !== 'small'));
              say(`  ${bad.length === 0 ? 'nothing serious' : `${bad.length} serious finding(s)`}`);
              for (const x of all) if (x.kind === 'small') say(`  small, not changed: ${x.text}`);
              return bad;
            }
            if (s !== null) s.seen = r.seen;
            if (attempt === 2 || r.run.result === 'timeout') fail(`nobody could look at the planner's last answer, so it is not known whether the plan holds: ${r.run.reason}`);
          }
          return [];
        };
        const text = bothWays(known, done.data);
        const fresh = (fs: Finding[], t: string): string => lastPrompt({ n, title: inp.title, read: inp.read.filter((f) => f.startsWith('.planning/')), facts: inp.facts, mine: mine(fs), changed: t, plans: forCritic(done.files, ledgerRounds(done.data, inp.meta)) + (job !== null && fs.some((f) => (job.others?.get(f.id) ?? []).length > 0) ? `\nThe plans of the groups before this one:\n${forCritic(renderEarlier(job))}` : '') + note });
        // a replan has no review after it: it may mend again, as long as each mend leaves fewer serious faults than there were. The look at all plans together has its own end
        const most = a.replan && !mending ? LAST_MENDS : 1;
        const first1 = [...new Set([...doubt, ...asked])];
        let bad = await lastLook(1, text, fresh(first1, text)), looks = 1;
        showed(first1);
        for (let fewer = true; bad.length > 0 && fewer && looks <= most;) {
          const before = done.data, were = bad;
          await answer(were);
          record.plan = done.data;
          const mend = bothWays(before, done.data);
          const its = [...new Set([...were, ...unsettled()])];
          bad = await lastLook(++looks, mend, s === null ? fresh(its, mend) : mendPrompt(mine(its), mend, looks > most));
          showed(its);
          fewer = bad.length < were.length;
        }
        for (const f of new Set([...bad, ...unsettled()])) open.push({ ...f, id: openNr(f.id, (job?.at ?? 0) + 1, open) });
        record.last_look = { looks, open };
      }
      if (!mending) for (const f of inp.findings) if (owners(f) === 'new') open.push({ id: openNr(f.id, (job?.at ?? 0) + 1, open), severity: 'high', text: askOf(f) });
      if (open.length > 0) {
        done = { ...done, files: renderPlans(done.data, inp.items, { ...inp.meta, open }) };
        const wrong = textsOf(fileProblems(inp, done.files, gsd, job === null ? null : inp.items));
        if (wrong.length > 0) fail(`the plan does not pass the checks with what is left open written into it:\n${wrong.map((x) => `  - ${x}`).join('\n')}`);
      }
      // a hole that a later finding names (leftNote) is mended now, or stands as an open fault: no longer on the list
      left = left.filter((x) => done.data.answers.some((y) => y.finding === x.finding && !y.real && LEFT.test(y.how))
        && ![...raised.filter(isReal), ...open].some((f) => names(f, x.finding)));
      for (const f of inp.findings) if (nobodys(f) && !isReal(f) && job?.elsewhere?.has(f.id) !== true && !declined(f) && !open.some((o) => o.text === f.text)) say(`  ${f.id} (${f.severity.toLowerCase()}): every group says that another one has to mend it, so nobody does. It is small and holds nothing: ${f.text.replace(/\s+/g, ' ').trim().slice(0, 160)}`);
      record.left_as_agreed = [...((record.left_as_agreed as Json[] | undefined) ?? []), ...left.map((x) => ({ ...x, ...(job === null ? {} : { group: job.at + 1 }) }))];
      record.answers = done.data.answers;
      record.plan = done.data;
      if (prev !== null) {
        const u = usesChanged(prev, done.data);
        // a task nobody named is the same as before: held here, not hoped for
        const stray = u.changed.filter((id) => !named.has(id) && prev.plans.some((p) => p.tasks.some((t) => t.id === id)));
        if (stray.length > 0) fail(`task ${stray.join(', ')} changed, but no answer named it`);
        record.tasks = u;
        say(`  tasks: ${u.changed.length} changed${u.uses.length + u.same.length > 0 ? `, as before: ${[...u.uses, ...u.same].sort().join(', ')}` : ''}`);
      }
      if (startDir !== '') rmSync(startDir, { recursive: true, force: true });
      startDir = startAgain = '';
      return { ...done, open, left, parts, named: [...namedNow], sentBack };
    };

    const tooBig = (gs: Group[]): void => { for (const x of bigGroups(gs)) say(`  ⚠ ${x.split(':')[0]}: it goes on, but a turn for it may run out of time, and its readers see less of each`); };
    /** The groups of this phase, null = one run. Decided from what is on disk, before any AI is paid. */
    const theGroups = async (): Promise<{ groups: Group[]; tail: string } | null> => {
      const name = `${P}${GROUPS_SUFFIX}`, file = `${pl.rel(pd)}/${name}`, text = readText(`${pd}/${name}`);
      const { items, pages } = whole.phase;
      if (text !== '') {
        const { groups, problems, tail } = readGroups(text);
        if (a.replan && groups.every((g) => g.plans.length === 0)) return null; // gsd-core planned it, or a run without groups
        const wrong = [...problems, ...(problems.length > 0 ? [] : checkGroups(groups, items, pages))];
        if (a.replan) {
          for (const g of groups) if (g.plans.length === 0) wrong.push(`group ${g.nr} has no plans`);
          for (const f of whole.planNames) if (groups.filter((g) => g.plans.includes(f)).length !== 1) wrong.push(`${f} must be in the plans: line of exactly one group`);
        }
        if (!a.dry) stays = `${name} stays`;
        if (wrong.length > 0) fail(`${name} does not fit the phase; put it right and commit it:\n${wrong.map((x) => `  - ${x}`).join('\n')}`);
        tooBig(groups);
        return { groups: a.replan ? groups : groups.map((g) => ({ ...g, plans: [] })), tail };
      }
      if (a.replan || a.groups === 'no' || (a.groups === '' && (items.length === 0 || items.length < groupsStart(top)))) return null;
      if (items.length < 2) fail('--groups: this phase has fewer than two ids to share out');
      let prompt = groupsPrompt({ n, title: whole.title, read: whole.read, roadmap: roadmapSection(readText(`${top}/.planning/ROADMAP.md`), n), items, pages, files: fileList(whole.files) });
      let last: { id: string; seen: Seen | null } = { id: '', seen: null };
      // a group that is too big goes back once, and never stops the phase: `fits` is the best split so far that has no fault
      let fits: Group[] | null = null, sizeAsked = false;
      for (let tries = 0; ;) {
        let r: { run: AiRun; data: unknown; seen: Seen | null } | null = null;
        try {
          r = await ask({ role: 'groups', prompt, schema: GROUPS_SCHEMA, resume: last.id, seen: last.seen });
        } catch (e) {
          if (!(e instanceof Failed) || fits === null) throw e;
          // an answer that nobody can use: on with the split there is. No answer at all (out of time, a limit): the question is still open
          const ran = record.runs.at(-1);
          if (ran !== undefined && (ran.result !== 'error' || /\blimit\b/i.test(ran.reason))) {
            const big = bigGroups(fits);
            if (big.length > 0) fail(`${big.map((x) => x.split(':')[0]).join('; ')}, and nobody answered the question to split it: ${ran.reason}. Nothing is saved: run gsdt-plan ${n} --groups again`);
          }
        }
        const now = r === null ? [] : groupsOf(r.data), problems = r === null ? [] : checkGroups(now, items, pages), big = bigGroups(now);
        if (r !== null) {
          r.run.problems = [...problems, ...big];
          save();
          if (problems.length === 0 && (fits === null || biggest(now) < biggest(fits))) fits = now;
        }
        const goOn = r !== null && r.run.session !== 'unknown', askSize = big.length > 0 && !sizeAsked && goOn;
        // no fault, and nothing more to ask; or a way back to a split that has none
        if (fits !== null && !askSize && (problems.length === 0 || !goOn || tries === TRIES)) {
          const groups = fits;
          tooBig(groups);
          if (!a.dry) {
            if (throughLink(top, file)) fail(`a symbolic link is in the way: ${file}`);
            writeFileSync(`${top}/${file}`, renderGroups(P, whole.title, groups));
            const c = gsd(['query', 'commit', `docs(${P}): split the phase into groups`, '--files', file]);
            if (c.json?.committed !== true && c.json?.skipped !== true) {
              git(top, ['reset', '-q', '--', file]);
              rmSync(`${top}/${file}`, { force: true });
              fail(`gsd-core did not commit ${name}: ${String(c.json?.reason ?? c.words)}`);
            }
            stays = `${name} stays`;
            was = standing();
          }
          return { groups, tail: '' };
        }
        const back = [...problems, ...(askSize ? big : [])];
        say(`  ${back.length} problem(s) found by the checks`);
        if (r === null || !goOn || (problems.length > 0 && tries === TRIES)) return fail(`the groups still fail the checks:\n${problems.map((x) => `  - ${x}`).join('\n')}`);
        if (problems.length > 0) tries++;
        if (askSize) sizeAsked = true;
        prompt = groupsFixPrompt(back);
        last = { id: r.run.session, seen: r.seen };
      }
    };

    /** Puts the holes that are left at the top of the ledger file (leftList); false = that file has nothing new to say. */
    const topOfLedger = (left: Left[], d: PlanData): boolean => {
      const head = whole.meta.ledgerHead ?? '', now = leftList(head, P, left, d.screen_changes ?? [], [...a.said, ...a.owner.filter((o) => o.by === undefined).map((o) => o.words)], a.replan);
      whole.meta.ledgerHead = now;
      return whole.meta.ledger !== null || now !== head;
    };

    /** Each group in its order; then all of them together. */
    const inGroups = async ({ groups, tail }: { groups: Group[]; tail: string }): Promise<Made> => {
      const of = groups.length;
      const kept = a.replan ? keptParts(top, pd, P, groups, a.last ? null : whole.basis) : groups.map(() => ({ part: null, was: null }));
      const given = a.last ? { review: [], open: [], dark: [], to: new Map<string, number[]>(), twice: [], left: [], back: [] } : a.replan ? roundFindings(top, pd, P, a.owner) : null;
      const forGroup = (fs: Finding[] | undefined, i: number): Finding[] => (fs ?? []).filter((f) => given?.to.get(f.id)?.includes(i + 1));
      const now = hashOf(JSON.stringify([whole.basis, a.last ? ['last look', was, a.looks] : a.replan ? [was, a.owner, given?.open, ...(a.said.length > 0 ? [a.said] : [])] : 'plan']));
      const key = (i: number): string => hashOf(JSON.stringify([now, groups.slice(0, i + 1)]));
      let parts: (PlanData | null)[] = kept.map((k) => k.part), done: Done[] = [], look: Look | undefined, readers: (Heard | null)[] = [];
      const said = (): string => (a.dry ? '' : `${P}${GROUPS_SUFFIX} stays; ${done.length === 0 ? 'no group is planned yet' : `kept: group ${done.map((_d, i) => i + 1).join(', ')} of ${of}`}`);
      // what an earlier run finished; what was changed since, and all after it, is planned again
      const old = a.dry ? null : readProgress(progressFile);
      const keep = (q: Progress): void => {
        if (a.dry) return;
        const p = { ...q, done: q.done.map((d, i) => ({ ...d, full: record.at_the_limit.filter((x) => x.group === i + 1) })) };
        mkdirSync(path.dirname(progressFile), { recursive: true });
        putWhole(progressFile, `${JSON.stringify({ schema: 1, ...p, sum: progressSum(p) })}\n`);
      };
      // the number of groups may be another one: a group that is not planned yet was split
      if (old !== null && (!a.replan || old.parts.length === of)) {
        const same = old.done.findIndex((d, i) => d.key !== key(i)), upTo = same < 0 ? old.done.length : same;
        if (a.replan ? upTo === old.done.length : upTo > 0) [parts, done] = [a.replan ? old.parts : groups.map((_g, i) => (i < upTo ? old.parts[i] ?? null : null)), old.done.slice(0, upTo)];
        if (a.replan && upTo === old.done.length) [look, readers] = [old.look, (old.readers ?? []).some((x) => x !== null) ? old.readers ?? [] : []];
        while (!a.replan && done.length > 0 && togetherProblems(whole, groups, parts).length > 0) { done.pop(); parts[done.length] = null; } // the code moved on
      }
      record.at_the_limit.push(...done.flatMap((d) => d.full ?? []));
      stays = said();
      if (done.length > 0) say(`  ${stays}`);

      /** the plans of each group as files */
      const filesOf = (ps: (PlanData | null)[]): Map<string, string> => new Map(ps.flatMap((p, i) => (p === null ? [] : [...renderPlans(p, idsOf(whole, groups, i), { ...whole.meta, group: i + 1, ledger: null })])));
      /** what the checks say of this group's plans now that an earlier one is another */
      const broken = (i: number): string[] => textsOf([...togetherProblems(whole, groups, parts), ...fileProblems(whole, filesOf(parts), gsd, parts.includes(null) ? parts.flatMap((p, k) => (p === null ? [] : idsOf(whole, groups, k))) : null, { nr: 0, groups, parts })].filter((x) => x.group === i + 1));
      /** what an earlier group changed and a task of this one uses: a question of the program, answered like a finding */
      const shape = (i: number, from: (PlanData | null)[], taken: Set<string>): Finding[] => {
        const mine = parts[i] ?? null, before = joinParts(from.slice(0, i)), after = joinParts(parts.slice(0, i));
        if (mine === null || samePlan(before, after)) return [];
        const uses = usesChanged(joinParts([before, mine]), joinParts([after, mine]), true).uses.filter((id) => mine.plans.some((p) => p.tasks.some((t) => t.id === id))), wrong = broken(i);
        const id = freeId(`F${100 * (i + 1) + 50}`, taken);
        const ask = [...(uses.length > 0 ? [`An earlier group changed something that task ${uses.join(', ')} of this group uses. Does each still fit? Change only what does not; not real when all fits.`] : []), ...(wrong.length > 0 ? [`An earlier group changed, and the checks find in this one now, so it is real: ${wrong.join(' | ')}.`] : [])];
        return ask.length === 0 ? [] : [{ id, severity: '', text: `(from the program) ${ask.join(' ')} What changed there, in what it builds:\n${changedFor(before, after, mine)}` }];
      };
      for (let i = done.length; i < of; i++) {
        const g = groups[i] as Group;
        const open = forGroup(given?.open, i), dark = forGroup(given?.dark, i), asks = a.replan ? shape(i, kept.map((k) => k.was), new Set(given?.to.keys())) : [];
        const findings = [...forGroup(given?.review, i), ...dark, ...open, ...asks];
        const head = `Group ${g.nr} of ${of}: ${g.title}`;
        if (parts[i] !== null && findings.length === 0) say(`${head} — nothing to change`);
        else {
          say(`${head} — ${g.ids.length} ids${a.replan ? `, ${findings.length} finding(s)` : ''}`);
          nowGroup = g.nr;
          tooLong = `${a.replan ? '' : `split group ${g.nr} in ${P}${GROUPS_SUFFIX}, or `}--timeout <min> gives it longer`;
          const m = await make(collect(pl, a, gsd, { groups, at: i, parts, twice: given?.twice.includes(g.nr) === true, others: new Map(findings.map((f) => [f.id, parts.slice(0, i).flatMap((p, k) => (given?.to.get(f.id)?.includes(k + 1) ? (p?.answers ?? []).filter((x) => x.finding === f.id && !x.real).map((x) => ({ nr: k + 1, how: x.how })) : []))])), elsewhere: new Set(findings.filter((f) => { const to = given?.to.get(f.id) ?? []; return to.some((nr) => nr > i + 1 || (nr < i + 1 && parts[nr - 1]?.answers.some((x) => x.finding === f.id && x.real) === true)); }).map((f) => f.id)), findings, leftOpen: open, apart: [...open, ...dark, ...asks] }, parts[i] ?? null));
          parts = m.parts;
          record.groups = [...((record.groups as Json[] | undefined) ?? []), { nr: g.nr, title: g.title, ids: g.ids, plans: [...m.files.keys()], answers: m.data.answers, open: m.open, ...(record.last_look === undefined ? {} : { last_look: record.last_look }), ...(record.tasks === undefined ? {} : { tasks: record.tasks }) }];
          for (const k of ['last_look', 'tasks', 'second_look']) delete record[k];
          save();
          nowGroup = 0;
          done.push({ key: key(i), findings, open: m.open, ...(m.left.length > 0 ? { left: m.left } : {}) });
        }
        if (done.length === i) done.push({ key: key(i), findings: [], open: [] });
        keep({ done, parts });
        stays = said();
      }

      /**
       * Every group was changed by itself: one reader holds all plans beside each other. What it finds goes to the groups it names, in one turn each, and a later
       * group that uses what such a mend changed is asked whether it still fits; the reader looks at all of that, and what is then left stays open. Each step is kept.
       */
      const together = async (): Promise<void> => {
        const before = joinParts(kept.map((k) => k.was)), now = (): PlanData => joinParts(parts), start1 = look?.first ?? { done: structuredClone(done), parts }, first = joinParts(start1.parts);
        if (!a.last && samePlan(before, first)) return;
        const oneLine = (t: string): string => t.replace(/\s+/g, ' ').trim();
        const groupOf = (id: string | number): number => parts.findIndex((p) => p?.plans.some((x) => Number(x.id) === Number(id))) + 1;
        /** the plans as they are now, for readers who have seen none of them: one, or several when they are too long for one */
        type Text = { text: string; plans: string[]; hits: GoneHit[] };
        const prompts = (): Text[] => {
          const d = now(), hits = goneHits(goneNames(before, d), d), whole1 = Number(process.env.GSDT_PLAN_TOGETHER_CHARS) || Math.min(TOGETHER_WHOLE, Math.floor(Number(compact.value || Infinity) * TOGETHER_WHOLE / 300_000));
          const texts = plansTogether(d, groupOf, whole1, a.last);
          if (typeof texts === 'string') return fail(`nobody can compare the plans with each other: plan ${texts} is too long to stand beside another one in a reader's memory. Split it, then run this again`);
          if (texts.length > 1) say(`  the plans are too long for one reader: ${texts.length} readers, and each two plans are in front of one of them`);
          // a plan that stands in front of several readers is asked for by the first of them
          const its = texts.map((x, i) => hits.filter((h) => texts.findIndex((y) => y.plans.includes(h.plan)) === i));
          return texts.map((x, i) => ({ plans: x.plans, hits: its[i] as GoneHit[], text: togetherPrompt({ last: a.last, n, title: whole.title, read: whole.read.filter((f) => f.startsWith('.planning/')), changed: d.plans.filter((p) => !before.plans.some((q) => JSON.stringify(q) === JSON.stringify(p))).map((p) => p.id), gone: its[i] as GoneHit[], plans: x.text }) }));
        };
        /** the readers of the first look; only one that gave a good answer is asked further in its session */
        let sessions: { id: string; seen: Seen | null; plans: string[] }[] = [];
        /** how often each session was compacted so far, and whether that happened in the turns since `squeezed` was last set back */
        const cuts = new Map<string, number>();
        let squeezed = false, unsure: Unsure = look?.unsure ?? '';
        const held = (session: string): void => {
          const was = cuts.get(session) ?? 0, is = compactions(session);
          if (is === null) {
            if (unsure === '') { unsure = 'not known'; say('  its log cannot be read: it is not known whether the reader held all plans to the end'); }
            return;
          }
          cuts.set(session, is);
          if (is > was) squeezed = true;
        };
        const read = async (nr: 1 | 2, { text, hits, plans }: Text, at: number): Promise<Said[]> => {
          const s = nr === 1 ? undefined : sessions[at];
          // what it says of the names that no plan makes any more, and its findings when only some of those are left to answer
          const said = new Map<string, Json>();
          let prompt = text, on: { id: string; seen: Seen | null } | undefined = s, had: Json[] | null = null;
          for (const attempt of [1, 2] as const) {
            const r = await start({ role: 'critic', prompt, schema: a.last && nr === 2 ? LAST_TOGETHER_SCHEMA : TOGETHER_SCHEMA, model: a.model, resume: on?.id ?? '', seen: on?.seen ?? null, room: true, wide: a.last });
            const d = r.data as Json | null, xs: unknown = had ?? d?.findings;
            Object.assign(r.run, { reader: 'together', look: nr, attempt });
            const bad: string = d === null || had !== null ? '' : !Array.isArray(xs) ? 'the answer has no list of findings' : !Array.isArray(d.pairs) || !d.pairs.some((x: Json | null) => [x?.name, x?.made, x?.used].every((t) => String(t ?? '').trim() !== '')) ? 'it compared nothing'
              : xs.some((x: Json) => !(TOGETHER_KINDS as readonly unknown[]).includes(x?.kind) || String(x?.what ?? '').trim() === '' || groupOf(planNamed(String(x.change ?? ''))) === 0) ? 'a finding says no kind, no words or not surely the one plan to change' : '';
            // a bad answer says nothing, of these places too
            for (const x of bad === '' && Array.isArray(d?.gone) ? d.gone as Json[] : []) if (typeof x?.fault === 'boolean' && String(x.why ?? '').trim() !== '') said.set(String(x.id), x);
            const left: GoneHit[] = d === null || bad !== '' ? [] : hits.filter((h) => !said.has(h.id));
            if (bad !== '' || left.length > 0) Object.assign(r.run, { result: 'error', reason: bad || `it did not say whether ${left.map((h) => h.id).join(', ')} is a fault` });
            record.runs.push(r.run);
            save();
            tell(r.run);
            if (left.length > 0 && r.run.session !== 'unknown') {
              [prompt, had, on] = [togetherGonePrompt(left), xs as Json[], { id: r.run.session, seen: r.seen }];
            }
            if (r.run.result === 'ok') {
              held(r.run.session);
              if (nr === 1) sessions[at] = { id: r.run.session === 'unknown' ? '' : r.run.session, seen: r.seen, plans };
              const start2 = (x: unknown): number => planNamed(String(x ?? '').split(/[:,;"“«]/)[0] as string);
              const faults = hits.filter((h) => said.get(h.id)?.fault === true).map((h): Said => ({ by: at, plans: [Number(h.plan)], group: groupOf(h.plan), serious: true, text: oneLine(`plan ${h.plan} names ${h.name}, which no plan makes any more, at ${h.at}: "${h.words}" ${String(said.get(h.id)?.why)}`) }));
              return [...faults, ...(xs as Json[]).map((x) => ({ ...(a.last && nr === 2 ? { hold: { test: oneLine(String(x.test ?? '')), hand: oneLine(String(x.hand ?? '')), change: oneLine(String(x.screen_change ?? '')), lost: oneLine(String(x.screen_lost ?? '')) } } : {}), by: at, plans: [start2(x.one), start2(x.other), planNamed(String(x.change))].filter((p) => groupOf(p) > 0), group: groupOf(planNamed(String(x.change))), serious: x.kind !== 'small', text: oneLine(`${String(x.what)} One plan says: ${String(x.one)} The other: ${String(x.other)}${x.fix ? ` Proposed: ${String(x.fix)}` : ''}`) }))];
            }
            if (s !== undefined && on === s) s.seen = r.seen;
            if (attempt === 2 || r.run.result === 'timeout') fail(`nobody compared the plans with each other, so it is not known whether they fit: ${r.run.reason}`);
          }
          return [];
        };
        const readAll = async (nr: 1 | 2, ps: Text[]): Promise<Said[]> => {
          const out: Said[] = [];
          for (const [i, p] of ps.entries()) out.push(...await read(nr, p, i));
          return out;
        };
        /** Claude replaces a full memory by a short summary (it compacts). A reader after that no longer holds the plans, and its "they fit" says nothing: a fresh one gets the whole text, once. */
        const readWhole = async (nr: 1 | 2, ps: Text[], again: () => Text[]): Promise<Said[]> => {
          squeezed = false;
          const out = await readAll(nr, ps);
          if (!squeezed) return out;
          if (wall !== '') {
            unsure = 'not looked at';
            say(`⚠ the plans were not looked at as a whole: the reader's memory was cut down on the way. ${wall}. What it found counts; that the rest fits is not known`);
            return out;
          }
          say("  the reader's memory was full and was cut down on the way: a fresh one gets all plans once more…");
          [squeezed, sessions] = [false, []];
          let second: Said[] = [];
          try {
            second = await readAll(nr, again());
          } catch (e) {
            // the last look comes once: what the first answer found is not thrown away. Any other look stops here and comes again
            if (!(e instanceof Failed) || !a.last || nr !== 1) throw e;
            unsure = 'not looked at';
            say(`⚠ the fresh reader gave no answer that can be used: ${e.message}. What the first one found counts`);
            return out;
          }
          if (squeezed) {
            unsure = 'not looked at';
            say('⚠ the plans were not looked at as a whole: the memory of the second reader was cut down too. What it found counts; that the rest fits is not known');
          }
          // a cut memory makes its "they fit" worth nothing, not what it found
          return joined([second, out]);
        };
        /** serious ones as findings, with a number that no other finding has */
        const taken = new Set([...(given?.to.keys() ?? []), ...done.flatMap((d) => [...d.findings, ...d.open]).map((f) => f.id), ...(look?.found ?? []).map((x) => x.f.id)]);
        /** what the owner left goes before the readers are put together: another one may say it in words of its own, and that is heard */
        const joined = (xs: Said[][]): Said[] => joinSaid(xs.map(news));
        const numbered = (fs: Said[]): Clash[] => news(fs).filter((x) => { if (!x.serious) say(`  small, not changed: ${x.text}`); return x.serious; }).map((x) => {
          const id = freeId(`F${100 * x.group + 60}`, taken);
          taken.add(id);
          return { group: x.group, by: x.by, plans: x.plans, ...(x.hold === undefined ? {} : { hold: x.hold }), f: { id, severity: 'high', text: `(all plans together) ${x.text}` } };
        });
        /** the rules that one plan sets and another forgot: each heap of plans in a fresh session with the whole text */
        const rulesRead = async (texts: Text[], had: Said[], at: number): Promise<Said[]> => {
          const out: Said[] = [];
          for (const t of texts) {
            const prompt = rulesPrompt({ n, title: whole.title, read: whole.read.filter((f) => f.startsWith('.planning/')), plans: t.text.slice(t.text.indexOf('===== plan ')), found: had.filter((x) => x.serious).map((x) => x.text) });
            const d = now(), its: PlanData = { ...d, plans: d.plans.filter((p) => t.plans.includes(p.id)) };
            let on: { id: string; seen: Seen | null } = { id: '', seen: null }, r = null as Rules | null;
            const tries: Said[][] = [];
            for (const again of [false, true]) {
              squeezed = false;
              r = await rulesLook(its, groupOf, async (p) => {
                if (p !== prompt && on.id === '') return null;
                const x = await start({ role: 'critic', prompt: p, schema: RULES_SCHEMA, model: a.model, ...(p === prompt ? { resume: '', seen: null } : { resume: on.id, seen: on.seen }), wide: true });
                Object.assign(x.run, { reader: 'rules together', look: at + 1 });
                record.runs.push(x.run);
                save();
                tell(x.run);
                if (x.run.result !== 'ok') return null;
                on = { id: x.run.session === 'unknown' ? '' : x.run.session, seen: x.seen };
                held(x.run.session);
                return x.data;
              }, prompt);
              tries.unshift(r.found.map((f) => ({ by: at, serious: f.serious, text: f.text, plans: [...new Set(f.tasks.map((x) => Number(x.split('.')[0])))], group: groupOf(f.tasks[0]?.split('.')[0] ?? '') })));
              if (!squeezed) break;
              if (wall !== '') {
                unsure = 'not looked at';
                say(`⚠ the rules were not looked at as a whole: the reader's memory was cut down on the way. ${wall}`);
                break;
              }
              if (again) unsure = 'not looked at';
              say(again ? '⚠ the rules were not looked at as a whole: the memory of the second reader was cut down too' : "  the reader's memory was full and was cut down on the way: a fresh one gets all plans once more…");
            }
            if (r === null) continue;
            if (r.unanswered.length > 0) unsure = 'not looked at';
            if (r.unanswered.length > 0) say(`⚠ nobody showed that each task keeps what the others keep: ${r.unanswered.join('; ')}`);
            out.push(...joined(tries));
          }
          return out;
        };
        /** the last look: two readers one after the other, and none is told of the other. One that is through is never asked again */
        const twoReaders = async (texts: Text[]): Promise<Said[]> => {
          for (let i = readers.length; i < 2; i++) {
            say(`▶ reader ${i + 1} of 2 holds all plans beside each other…`);
            [unsure, sessions] = ['', []];
            let heard: Heard | null = null;
            try {
              const said = await readWhole(1, texts, () => texts);
              heard = { said, unsure: 'not looked at' }; // when the rules end in an error, this much is there
              heard = { said: [...said, ...await rulesRead(texts, said, i)], unsure };
            } catch (e) {
              if (!(e instanceof Failed) || (i === 1 && readers[0] === null)) throw e;
              say(`⚠ reader ${i + 1} gave no answer that can be used: ${e.message}`);
            }
            readers.push(heard);
            keep({ done, parts, readers });
          }
          sessions = [];
          unsure = readers.some((x) => x === null || x.unsure === 'not looked at') ? 'not looked at' : readers.some((x) => x?.unsure === 'not known') ? 'not known' : '';
          return joined(readers.map((x) => x?.said ?? []));
        };
        if (look === undefined && adds.length > 0) {
          const its = adds.map((o) => { const x = asked.find((y) => y.id === o.id) as Open; return { by: 0, plans: [Number(x.plan)], group: groupOf(x.plan), serious: true, text: oneLine(`${x.what} Without it a person loses: ${x.screen?.lost}. Wanted: ${x.screen?.change}. Their words: "${o.words}"`) }; });
          look = { first: start1, found: numbered(its).map((x) => ({ ...x, f: { ...x.f, text: `${WANTED} ${x.f.text}. Name this finding in the \`for\` of that screen change, and change no other screen. When a change that the plan already has does it, send that one again word for word, with this finding in its \`for\`, and answer real true with the task that does it.` } })), answers: [], next: 0, open: null };
        }
        if (look === undefined) {
          if (!a.last) say('▶ a fresh reader holds all plans beside each other…');
          const texts = prompts(), found = numbered(a.last ? await twoReaders(texts) : await readWhole(1, texts, () => texts));
          say(`  ${found.length === 0 ? (unsure === '' ? 'the plans fit together' : `no place found where two plans do not fit (as a whole: ${unsure})`) : `${found.length} place(s) where two plans do not fit`}`);
          look = { first: start1, found, answers: [], next: 0, open: found.length === 0 ? [] : null, unsure };
          keep({ done, parts, look });
        }
        const l = look;
        /**
         * A mend of the last look counts only when it was taken. Every other way it ends (no usable answer, an answer cut off, checks that fail to the end, a
         * changed screen, plans that no longer fit together) leaves its findings open, whatever the next reader says: `unmended` is the one place that says so.
         */
        const unmended = (of1: Clash[]): Clash[] => (!a.last ? [] : of1.filter((x) => !(l.mended ?? []).includes(x.f.id)));
        /** a usage limit is no answer about the mend: the run stops, and the next one goes on there */
        const limited = (): boolean => { const x = record.runs.at(-1); return x !== undefined && x.result !== 'ok' && /\blimit\b/i.test(x.reason); };
        const roundOf = (): Round => ({ next: 0, first: structuredClone({ done, parts }) });
        /** one mend for each group that a finding names, and for what then no longer fits in a later one */
        const mendRound = async (found: Clash[], state: Round): Promise<void> => {
          for (let i = state.next; i < of; i++) {
            const g = groups[i] as Group, asks = shape(i, state.first.parts, taken).map((f): Clash => ({ group: i + 1, by: 0, plans: [], f }));
            for (const x of asks) taken.add(x.f.id);
            if (a.last) l.asks = [...(l.asks ?? []).filter((x) => !asks.some((y) => y.f.id === x.f.id)), ...asks];
            const its = [...found.filter((x) => x.group === i + 1), ...asks].filter((x) => !(state.tried ?? []).includes(x.f.id));
            // the mend of this group came with another screen: now each finding alone, so that one that needs the screen holds up no other
            const before = state === l.end ? l.screens?.[`group ${g.nr}`] : undefined;
            for (const batch of before === undefined && adds.length === 0 ? [its] : its.map((x) => [x])) {
              if (batch.length === 0) continue;
              const was = parts[i] as PlanData, told = batch.map(({ f }) => (before === undefined ? f : { ...f, text: `${f.text} (The first mend was not taken: it came with ${before}. Mend it without a change of an agreed screen.)` }));
              say(`Group ${g.nr} of ${of}: ${g.title} — ${told.length} finding(s) after that look`);
              nowGroup = g.nr;
              let m: Awaited<ReturnType<typeof make>> | null = null, why = '';
              try {
                m = await make(collect(pl, a, gsd, { groups, at: i, parts, findings: told, leftOpen: [], apart: told, mend: true }, { ...was, answers: [] }));
                // a screen that the owner agreed is no matter of a mend right before the build
                const screens = a.last && adds.length === 0 ? otherScreens(was, m.data) : [];
                if (screens.length > 0) {
                  say(`  the mend of group ${g.nr} changed an agreed screen that nobody asked for: it is not taken`);
                  why = `it was tried only with a change of an agreed screen (${screens.join('; ')})`;
                  l.screens = { ...l.screens, [`group ${g.nr}`]: screens.join('; '), ...Object.fromEntries(batch.map((x) => [x.f.id, screens.join('; ')])) };
                }
              } catch (e) {
                if (!a.last || !(e instanceof Failed) || limited()) throw e;
                why = oneLine(e.message);
                if (adds.length === 0) say(`  the mend of group ${g.nr} is not taken: ${why.slice(0, 300)}`);
              }
              // an entry is added only by a change of a screen that the planner named for it, a new one or one that the plan has (one change may do for two)
              const covered = (d: NonNullable<typeof m>): boolean => (d.data.screen_changes ?? []).some((x) => d.named.includes(x.was));
              const back = adds.length === 0 || m === null ? [] : (was.screen_changes ?? []).filter((x) => !(state.first.parts[i]?.screen_changes ?? []).some((y) => y.was === x.was) && !(m?.data.screen_changes ?? []).some((y) => y.was === x.was));
              if (adds.length > 0 && m !== null && batch.some((x) => !asks.includes(x)) && !covered(m)) why = `the planner named no change of a screen for it: ${m.data.answers.map((x) => oneLine(x.how)).join('; ')}`;
              else if (back.length > 0) why = `it takes back what was just added: ${back.map((x) => `"${x.was}" to "${x.now}"`).join('; ')}`;
              // by what happened, not by its words: this mend had another screen, which was sent back, and without it the planner mends nothing
              const gone = a.last && adds.length === 0 && why === '' && m !== null && m.data.answers.some((x) => !x.real && batch.some((y) => y.f.id === x.finding)) ? m.sentBack.join('; ') || (before ?? '') : '';
              if (gone !== '') {
                why = `it came only with a change of an agreed screen (${gone})`;
                l.screens = { ...l.screens, [`group ${g.nr}`]: gone, ...Object.fromEntries(batch.map((x) => [x.f.id, gone])) };
              }
              if (adds.length > 0 && why !== '') {
                keep(l.first); // the next try begins anew
                fail(`${adds[l.found.findIndex((x) => x.f.id === batch[0]?.f.id)]?.id ?? adds.map((o) => o.id).join(', ')} ${NOT_ADDED}: ${why}. Nothing of this --add is written. ${P}${LAST_LOOK_SUFFIX} keeps the entry, and the question stays open`);
              }
              nowGroup = 0;
              if (m === null || why !== '') l.answers.push(...told.map((f) => ({ finding: f.id, real: false, how: `not mended: ${why}`, task: '' })));
              else {
                const data = m.data;
                l.answers.push(...data.answers);
                // what this group answered before stays: the ledger and the count of the review ask for it
                parts = m.parts.map((p, k) => (k === i && p !== null ? { ...p, answers: [...was.answers, ...data.answers] } : p));
                (done[i] as Done).findings.push(...batch.map((x) => x.f));
                l.mended = [...(l.mended ?? []), ...batch.map((x) => x.f.id).filter((id) => data.answers.some((x) => x.finding === id))];
              }
              state.tried = [...(state.tried ?? []), ...batch.map((x) => x.f.id)];
              keep({ done, parts, look: l });
            }
            state.next = i + 1;
            keep({ done, parts, look: l });
          }
          // each mend may leave a later group something to do; after the last one the plans fit together, or none of this round is taken
          const its = state.tried ?? [];
          if (!a.last || adds.length > 0 || !its.some((id) => (l.mended ?? []).includes(id))) return;
          const old = new Set(wrongOf(arranged(state.first.parts as PlanData[]))), wrong = wrongOf(arranged(parts as PlanData[])).filter((x) => !old.has(x));
          if (wrong.length === 0) return;
          say(`  the mends are not taken, for with them the plans do not fit together: ${wrong.join('; ').slice(0, 300)}`);
          ({ done, parts } = structuredClone(state.first));
          l.mended = (l.mended ?? []).filter((id) => !its.includes(id));
          l.asks = (l.asks ?? []).filter((x) => !its.includes(x.f.id)); // they were about changes that are gone
          l.answers.push(...its.map((finding) => ({ finding, real: false, how: `not mended: with the mends the plans did not fit together (${wrong.join('; ')})`, task: '' })));
          keep({ done, parts, look: l });
        };
        if (l.open === null && adds.length > 0) {
          await mendRound(l.found, l);
          l.open = [];
          keep({ done, parts, look: l });
        }
        if (l.open === null) {
          await mendRound(l.found, l);
          // each reader gets its own findings; a new one those about plans that all stand in front of it: of others it would only say "not closed"
          const mine = (its: (x: Clash) => boolean): Parameters<typeof togetherMendPrompt>[0] => l.found.filter(its).map(({ f }) => ({ finding: f, answer: l.answers.findLast((x) => x.finding === f.id) })), changed = bothWays(first, now());
          say('▶ the mend is looked at…');
          // a reader whose session is gone knows no plan: a new one gets them again
          const fresh = (): Text[] => {
            const ps = prompts(), has = (p: { plans: string[] }, k: number): boolean => p.plans.some((q) => Number(q) === k), all = (p: { plans: string[] }, x: Clash): boolean => x.plans.every((k) => has(p, k));
            // a finding about more plans than one reader holds, or about one that is gone: to those that hold the plan it wanted changed, else to the first
            const gets = (p: { plans: string[] }, x: Clash): boolean => (ps.some((q) => all(q, x)) ? all(p, x) : ps.some((q) => has(q, x.plans.at(-1) ?? 0)) ? has(p, x.plans.at(-1) ?? 0) : p === ps[0]);
            return ps.map((p) => ({ ...p, text: `${p.text}\n${togetherMendPrompt(mine((x) => gets(p, x)), changed, false, [], a.last)}` }));
          };
          const own = sessions.length > 0 && sessions.every((x) => x.id !== '');
          if (!own) sessions = [];
          // in its own session: the names that these mends took away, with numbers it has not seen
          const newly = goneHits(goneNames(first, now()), now()).map((h, i) => ({ ...h, id: `G${101 + i}` })), holder = (h: GoneHit): number => Math.max(0, sessions.findIndex((x) => x.plans.includes(h.plan)));
          const heard2 = await readWhole(2, own ? sessions.map((s, i) => { const hits = newly.filter((h) => holder(h) === i); return { hits, plans: s.plans, text: togetherMendPrompt(mine((x) => x.by === i), changed, true, hits) }; }) : fresh(), fresh);
          // the reader may say nothing of them, but code knows that their mend was not taken
          const still = unmended([...l.found, ...(l.asks ?? [])]).map((x): Said => ({ by: x.by, plans: x.plans ?? [], group: x.group, serious: true, text: x.f.text.replace(/^\(all plans together\) /, '') }));
          l.open = numbered(joined([heard2, still]));
          l.unsure = unsure;
          // before the build nothing opens the replan again: what is left goes along as a duty of the build, or to the owner
          if (!a.last) for (const x of l.open) { const its = (done[x.group - 1] as Done).open; its.push({ ...x.f, id: openNr(x.f.id, x.group, its) }); }
          keep({ done, parts, look: l });
        }
        const held1 = l.open.filter((x) => (x.hold?.change ?? '') === '' || x.hold?.lost === '');
        if (a.last && held1.length > 0) {
          say(`▶ ${held1.length} finding(s) are still open: one last small mend, and each is a must-have of its plan too`);
          l.end ??= roundOf();
          l.asks = l.end.tried === undefined ? [] : l.asks ?? [];
          await mendRound(held1, l.end);
          // a question of code that this last round could not settle: as open as the rest
          l.open = [...l.open, ...unmended(l.asks ?? []).filter((x) => !(l.open ?? []).some((y) => y.f.id === x.f.id))];
          keep({ done, parts, look: l });
        }
        const flatF = (xs: { group: number; f: Finding }[]): object[] => xs.map((x) => ({ group: x.group, ...x.f }));
        record.together = { looks: l.found.length > 0 ? 2 : 1, found: flatF(l.found), open: flatF(l.open), unsure: l.unsure ?? '' };
      };
      const build = (ps: PlanData[]): { files: Map<string, string>; rounds: Record<string, string>; plans: string[][] } => {
        const files = new Map<string, string>(), rounds = { ...whole.meta.oldLedgers }, plans: string[][] = [], quiet = done.every((d) => d.findings.length === 0);
        ps.forEach((p, i) => {
          const d = done[i] as Done;
          // a review that found nothing is said once, in the first plan
          const meta: RenderMeta = { ...whole.meta, group: i + 1, open: d.open, ledger: whole.meta.ledger !== null && (d.findings.length > 0 || (quiet && i === 0)) ? { ...whole.meta.ledger, findings: d.findings } : null };
          // nothing of this group changed: its files stay byte for byte, and only the ledger says how it answered
          const g = groups[i] as Group, own = kept[i]?.part ?? null, stay = own !== null && samePlan(own, p) && d.open.length === 0 && !planOpen(pd, P).some((x) => g.plans.includes(x.file));
          const its = stay ? new Map(g.plans.map((f) => [f, readFileSync(`${pd}/${f}`, 'utf8')])) : renderPlans(p, idsOf(whole, groups, i), meta), said2 = ledgerRounds(p, meta);
          for (const [f, t] of its) { files.set(f, t); if (said2[f] !== undefined) rounds[f] = said2[f]; }
          plans.push([...its.keys()]);
        });
        return { files, rounds, plans };
      };
      const wrongOf = (ps: PlanData[]): string[] => textsOf([...togetherProblems(whole, groups, ps), ...fileProblems(whole, build(ps).files, gsd)]);
      const arranged = (ps: PlanData[]): PlanData[] => splitParts(arrange(joinParts(ps)).data, ps) as PlanData[];
      if (a.replan) await together();

      /** what the last look leaves: nobody looked at the last small mend, so the build proves it with a test, or a person looks */
      let work = parts as PlanData[];
      // A test of a clash goes to the plan that is built last, and that one waits for the others; can it not wait, a person looks when all is built. A change of a screen goes to the plan that has to change
      const left1: Open[] = !a.last ? [] : adds.length > 0 ? leftNow : (look?.open ?? []).map((x, i) => {
        const what = x.f.text.replace(/^\(all plans together\) /, ''), only = (look?.mended ?? []).includes(x.f.id) ? undefined : look?.screens?.[x.f.id];
        // no reader said how the build can hold it, and even alone its mend came only with another screen: the owner decides
        const h = x.hold ?? { test: '', hand: '', change: only === undefined ? '' : `the agreed words ${only}`, lost: only === undefined ? '' : `this stays as it is: ${what}` }, screen = h.change !== '' && h.lost !== '';
        const its = { id: `L${i + 1}`, task: '', what }, first = (work[x.group - 1] as PlanData).plans[0]?.id ?? '', all = arrange(joinParts(work)).data;
        if (screen) return { ...its, plan: all.plans.find((p) => Number(p.id) === x.plans?.at(-1))?.id ?? first, test: '', hand: '', screen: { lost: h.lost, change: h.change, owner: '' } };
        const at = builtLast(all, x.plans ?? []), plan = at?.plan ?? first;
        if (h.test === '') return { ...its, plan, test: '', hand: h.hand || 'do in the built app what this says, and see that it does not happen' };
        if (at !== null && at.waits.length > 0) {
          const next = arranged(work.map((d) => ({ ...d, plans: d.plans.map((p) => (p.id === plan ? { ...p, depends_on: [...p.depends_on, ...at.waits] } : p)) }))), was = new Set(wrongOf(arranged(work)));
          if (at.circle || wrongOf(next).some((y) => !was.has(y))) return { ...its, plan, test: '', hand: `when plans ${[plan, ...at.waits].sort().join(' and ')} are all built, see in the built app: ${h.test}` };
          work = next;
          say(`  plan ${plan} waits for plan ${at.waits.join(' and ')}: its test for L${i + 1} needs both`);
        }
        return { ...its, plan, test: h.test, hand: '' };
      });
      const joined = keepTrue(arranged(work)).map((p) => mustHaves(p, left1.filter((x) => p.plans.some((q) => Number(q.id) === Number(x.plan)))));
      const wrong = wrongOf(joined);
      // the mends after the look are given up then: the next run looks again from the plans before them, and does not fail the same way for ever
      if (wrong.length > 0 && look !== undefined && look.found.length > 0) keep(look.first);
      if (wrong.length > 0) fail(`the groups do not fit together:\n${wrong.map((x) => `  - ${x}`).join('\n')}`);
      const all = cutThem(joined, (ps) => build(ps).files, wrongOf), data = joinParts(all), { files, rounds, plans } = build(all);
      // how each group answered the words that a job saw no concern in: the foreman's list before the merge says it
      const rests = a.owner.filter((o) => o.rest).map((o) => o.finding);
      if (rests.length > 0) record.rests = parts.flatMap((p, i) => (p?.answers ?? []).filter((x) => rests.includes(x.finding)).map((x) => ({ id: x.finding, group: i + 1, real: x.real, how: x.how })));
      const listed = topOfLedger(done.flatMap((d) => d.left ?? []), data);
      return {
        data: { ...data, answers: oneAnswer(all) }, files, parts: all, // a cut may have moved the task: the plan that holds the duty now
        ...(a.last ? { last: { left: left1.map((x) => ({ ...x, plan: data.plans.find((p) => new RegExp(`last look ${x.id}(?!\\d)`).test(JSON.stringify(p)))?.id ?? x.plan })), unsure: adds.length > 0 ? seen0 : look?.unsure ?? '' } } : {}), open: done.flatMap((d) => d.open), rounds: listed ? renderLedgerFile(data, whole.meta, rounds) : '',
        threats: all.flatMap((p, i) => threatIds(p, P, i + 1)), groups: renderGroups(P, whole.title, madeWhere(groups, all).map((g, i) => ({ ...g, plans: plans[i] ?? [] })), tail, a.replan ? readTwice(readText(`${pd}/${P}${GROUPS_SUFFIX}`)) ?? 0 : answeredRounds(readText(`${pd}/${P}${LEDGER_SUFFIX}`))),
      };
    };

    /** what an earlier cut wrote into the plans stays true after a replan (trueHeads) */
    const keepTrue = (parts: PlanData[]): PlanData[] => {
      const t = trueHeads(parts);
      for (const x of t.said) say(`  ${x}`);
      return t.parts;
    };

    /** a plan that its builder cannot hold is cut between two tasks, by code; one that no check lets be cut stays whole, and is told below */
    const cutThem = (parts: PlanData[], filesOf: (ps: PlanData[]) => Map<string, string>, wrongOf: (ps: PlanData[]) => string[]): PlanData[] => {
      if (whole.ctx.size === undefined) return parts;
      const c = cutLong(parts, whole.ctx.size.most, (ps) => new Map([...filesOf(ps)].map(([f, t]) => [f.slice(P.length + 1, -'-PLAN.md'.length), wordCount(t)])), wrongOf, MAX.plans);
      record.cut = { cuts: c.cuts, whole: c.whole };
      for (const x of c.cuts) say(`  plan ${x.plan} had ${x.words} words: cut before task ${x.tasks[0]?.[0]}, word for word; the rest is plan ${x.into} (${x.now.join(' and ')} words)`);
      for (const x of c.cuts) if (x.left.length > 0) say(`  ⚠ after the cut of plan ${x.plan}, old numbers stand alone and stay (a task, a version or a price?): ${x.left.map((l) => `${l.numbers.join(' and ')} in ${l.task === '' ? 'the words of a plan' : `task ${l.task}`}`).join(', ')}; the head of each such plan says which task is meant`);
      for (const x of c.whole) say(`  plan ${x.plan} is too long and stays whole: ${x.why}`);
      return c.parts;
    };

    const groups = await theGroups();
    if (a.last && (groups === null || !allKept(top, pd, P, groups.groups))) {
      const f = pl.rel(lookFile), had = isFile(lookFile) ? readFileSync(lookFile, 'utf8') : null, why = 'nobody looked at all plans together: they are not kept as data on this computer (planned or changed by hand, or elsewhere)';
      // it comes here again only when an entry of it cannot be read: that one may be somebody's word
      if (had !== null && (lookHead(had).look === 'done' || lastLeft(pd, P).left.length + lastLeft(pd, P).broken.length > 0)) fail(`${f} already holds a last look, and ${lastLeft(pd, P).broken.join(', ') || 'a part of it'} cannot be read: put it right by hand and commit it. It is not written over, and nobody can look again: ${why.replace(/^nobody looked at all plans together: /, '')}`);
      say(`⚠ ${why}`);
      if (!a.dry) {
        writeFileSync(lookFile, lastLookText(P, 'skipped', plansHash(pd, P), []));
        const c = gsd(['query', 'commit', `docs(${P}): no last look at all plans`, '--files', f]);
        if (!c.ok || (c.json?.committed !== true && c.json?.skipped !== true)) {
          if (had === null) rmSync(lookFile, { force: true }); else writeFileSync(lookFile, had);
          fail(`gsd-core did not commit ${f}: ${c.words}`);
        }
      }
      close(a.dry ? 'dry-run' : 'skipped', why);
      say(`  next: step=${flowStep(top, n, a.ui).step || '?'} (gsdt-flow-next ${n})`);
      return 0;
    }
    let made: Made;
    if (groups === null) {
      const ids = whole.items.length, most = idsIn(a.minutes);
      if (!a.replan && ids > 1) tooLong = `gsdt-plan ${n} --groups plans it in parts, or --timeout <min> gives it longer`;
      if (!a.replan && ids > most) say(`  ${ids} ids: the first turn may take longer than its ${a.minutes} minutes (about ${most} ids)`);
      const m = await make(whole);
      const filesOf = ([d]: PlanData[]): Map<string, string> => (d === m.data ? m.files : renderPlans(d as PlanData, whole.items, { ...whole.meta, open: m.open }));
      const d = cutThem(keepTrue([m.data]), filesOf, (ps) => textsOf([...planProblems(ps[0] as PlanData, { ...whole.ctx, size: undefined }), ...fileProblems(whole, filesOf(ps), gsd)]))[0] as PlanData;
      made = { data: d, files: filesOf([d]), open: m.open, rounds: topOfLedger(m.left, d) ? renderLedgerFile(d, whole.meta) : '', threats: threatIds(d, P), groups: '' };
    } else made = await inGroups(groups);
    const { data, files, open } = made;
    // the builder reads the plan, not the ledger: what the owner left stands in it, also when the plan was written anew
    if (a.replan) {
      const round = roundFindings(top, pd, P, a.owner), named = round.open; // the same faults in the same order; of two groups one may have got another number
      const said = planOpen(pd, P).flatMap((x, i) => { const id = named[i]?.id ?? x.id, o = a.owner.find((w) => w.declined && w.by === undefined && w.finding === id); return o === undefined ? [] : [{ fault: { ...x, id }, words: o.words }]; });
      const mended = new Set([...round.back.map((x) => faultWords(x.text)), ...[...round.review, ...round.dark, ...round.open].filter((f) => data.answers.some((x) => x.finding === f.id && x.real)).map((f) => faultWords(f.text))]);
      keepLeft(files, new Map(readdirSync(pd).filter((f) => PLAN_RE(P).test(f)).sort().map((f) => [f, readText(`${pd}/${f}`)])), said, (x) => mended.has(faultWords(x.text)));
      // the same fault in other words is for a person to see: the builder would read both
      // with the numbers that the next run knows them by: this review is folded in then, and only what is open has one before them
      const others = new Set(open.map((x) => x.id)), before = new Set(round.left.map((x) => x.text));
      const now = [...files].sort(([x], [y]) => (x < y ? -1 : 1)).flatMap(([f, t]) => leftFaults(f, t)).map((x) => { const id = freeId(x.id, others); others.add(id); return { ...x, id }; });
      const still = data.answers.some((x) => x.real) ? now.filter((x) => before.has(x.text)) : [];
      if (still.length > 0) say(`  still left as it is, as the owner said, and the builder reads it so:\n${still.map((x) => `    - ${x.id}: ${x.text}`).join('\n')}\n  Is one of them what this run mended? Then take it back: gsdt-plan ${n} --replan --owner "${still[0]?.id}: mend it"`);
    }
    record.plans = [...files.keys()];
    record.answers = data.answers;
    record.plan = data;
    // of the files as they are saved, of all groups: what was left open stands in them too
    const long = whole.ctx.size === undefined ? [] : longFiles(files, whole.ctx.size.most);
    record.too_long = long;
    for (const x of long) say(`  ⚠ ${x.file} has ${x.words} words, ${whole.ctx.size?.most} is the most that fits in a builder's memory beside the code: it is saved, but its build may be squeezed`);

    for (const x of record.at_the_limit) say(`  ⚠ ${x.group > 0 ? `group ${x.group}, ` : ''}${x.reader}: this reader named ${x.named} finding(s) in look ${x.look}, all that it may: there may be more${a.replan ? '' : '. The plan review looks again'}`);

    if (a.dry) {
      const out = `${recordFile.replace(/\.json$/, '')}-plans`;
      rmSync(out, { recursive: true, force: true });
      mkdirSync(out, { recursive: true });
      for (const [f, t] of files) writeFileSync(`${out}/${f}`, t);
      if (made.rounds !== '') writeFileSync(`${out}/${P}${LEDGER_SUFFIX}`, made.rounds);
      if (made.groups !== '') writeFileSync(`${out}/${P}${GROUPS_SUFFIX}`, made.groups);
      record.plans_dir = out;
      close('dry-run');
      say(`${open.length > 0 ? '⚠' : '✔'} dry run: ${files.size} plan(s) in ${out}; the repo is as it was`);
      if (open.length > 0) say(notReady(open));
      say(`  record: ${recordFile}`);
      return 0;
    }
    if (standing() !== was) fail('the plan files or the review changed while Claude worked: nothing is written over them; run it again');
    record.commit = land(whole, made, a, gsd);
    try {
      mkdirSync(path.dirname(keptFile(top, P)), { recursive: true });
      const wrote = Object.fromEntries([...files].map(([f, t]) => [f, hashOf(t)]));
      // of a phase in groups only the parts: an older version finds no plan here and makes the whole again
      const kept = made.parts === undefined ? { files: wrote, basis: whole.basis, data } : { files: wrote, basis: whole.basis, parts: made.parts, groups: JSON.stringify(readGroups(made.groups).groups) };
      writeFileSync(keptFile(top, P), `${JSON.stringify({ schema: 1, ...kept, sum: hashOf(JSON.stringify(Object.values(kept))) })}\n`);
      rmSync(progressFile, { force: true });
    } catch {
      // not kept: the next replan makes the whole plan again
    }
    const next = flowStep(top, n, a.ui);
    if (open.length > 0) {
      const left = `${files.size} plan(s) ${String(record.commit)}, but ${notReady(open)}`;
      close('planned-not-ready', left);
      if (a.replan) {
        err(`✖ gsdt-plan: ${left}\n  ${next.step === 'replan' ? 'next:' : `gsdt-flow-next ${n} says step=${next.step || '? '} first; then`} gsdt-plan ${n} --replan takes them up, the build waits for that (--findings lists them; --decline "${open[0]?.id}: <the owner's words>" when the owner says it may stay)\n  record: ${recordFile}\n`);
        return 3;
      }
      say(`⚠ ${left}\n  they stand in the plan; the review comes next, and the replan after it takes them up\n  record: ${recordFile}`);
      say(next.step === '' ? `  gsdt-flow-next ${n} gives no step: ${next.words}` : `  next: step=${next.step} (gsdt-flow-next ${n})`);
      return 0;
    }
    const asks = a.last && lastLook(pd, P).state === 'ask';
    if (next.step === want && !asks) {
      const why = `the plans are written (${String(record.commit)}), but gsdt-flow-next ${n} still says step=${next.step}`;
      close('planned-but-open', why);
      err(`✖ gsdt-plan: ${why}\n  record: ${recordFile}\n`);
      return 3;
    }
    close('planned');
    if (a.last && made.last !== undefined && made.last.unsure !== '') say(`⚠ ${unsureWords(made.last.unsure)}. The build goes on, and the proof of the phase says it`);
    say(`✔ ${files.size} plan(s) ${String(record.commit)}: ${[...files.keys()].join(', ')}`);
    say(`  record: ${recordFile}`);
    say(next.step === '' ? `  gsdt-flow-next ${n} gives no step: ${next.words}` : `  next: step=${next.step} (gsdt-flow-next ${n})`);
    return 0;
  } catch (e) {
    if (!(e instanceof Failed)) {
      close('failed', `an error in gsdt-plan: ${(e as Error).message}`);
      throw e;
    }
    close('failed', e.message);
    // other words than "no plan for phase": the flow then hands the phase to gsd-core, and the planned groups would be lost
    if (stays !== '') err(`✖ gsdt-plan: phase ${n} is not ${a.replan ? 'replanned' : 'planned'} to the end (${stays}): ${e.message}\n  gsdt-plan ${n}${a.last ? ' --last-look' : a.replan ? ' --replan' : ''}${words} goes on from there\n  record: ${recordFile}\n`);
    else err(`✖ gsdt-plan: no plan for phase ${n}: ${e.message}\n  record: ${recordFile}\n`);
    return 1;
  } finally {
    over = true;
    for (const k of [...kills]) k(); // a reader that still runs after a failure
    if (startDir !== '') rmSync(startDir, { recursive: true, force: true });
    process.off('SIGINT', onSignal);
    process.off('SIGTERM', onSignal);
    process.off('SIGHUP', onSignal);
  }
}

export function main(argv: string[]): number | Promise<number> {
  if (argv.includes('-h') || argv.includes('--help')) {
    say(HELP.trim());
    return 0;
  }
  const r = runCli(() => plan(parse(argv)));
  // runCli catches only what a synchronous body throws
  return r instanceof Promise ? r.catch((e: unknown) => runCli(() => { throw e; })) : r;
}
