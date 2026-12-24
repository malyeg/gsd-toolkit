// gsdt-start — start a GSD feature in ONE step: claim the phase, sync the claim,
// create the worktree, and open the session there (--no-launch prints it instead).
// Port of the bash bin/gsdt-start (kept as the parity oracle in
// tests/fixtures/p6-old-bins/).
//
// Still outside this file: the update notice (lib/version.sh, P11),
// `gsd_run query phase.add|insert` (gsd-core), gsdt-wt-new (a child, like the bash:
// its output is captured and printed once it is done), gsdt-planning-repair,
// gsdt-flow-next (children). The ROADMAP rows and STATE.md note
// are edited in-process (no perl).
import { incomingInstructionProblem, legacyInstructionProblem } from '../instruction-files.ts';
import { planningPushNotice } from '../planning-push.ts';
import { addRepo } from '../repos.ts';
import { WIN, relUnder, selfArgv, spawnSyncX as spawnSync } from '../spawn.ts';
import { appendFileSync, chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmdirSync, rmSync, writeFileSync } from 'node:fs';
import { isatty } from 'node:tty';
import path from 'node:path';
import {
  acquireLock,
  base,
  baseLag,
  baseStart,
  chomp,
  cli,
  cliMissing,
  commandOnPath,
  eolOf,
  findMain,
  git,
  phaseDir,
  GsdExit,
  gsdPkg,
  inTheWay,
  isDir,
  isFile,
  lf,
  migrateRefuse,
  originLacks,
  phaseBranch,
  readStdinLine,
  releaseLock,
  someOf,
  workflowFlag,
  workflowFlagInConfig,
} from '../common.ts';
import { planningSize, planningSizeNotice } from '../context.ts';
import { guardArgv } from '../guard.ts';
import {
  compactResolve,
  sessionResolve,
  compactSettings,
  modelResolve,
  providerArgv,
  providerGone,
  providerKnown,
  providerPrompt,
  providerRender,
  providerResolve,
  providerUserHookFile,
  REVIEWER_CHOICES,
  REVIEWER_WHY,
  reviewerReadiness,
  staleHooksNotice,
  startModeResolve,
} from '../provider.ts';
import type { ReviewerReadiness, Session } from '../provider.ts';
import { SEED_FIX, SEED_MISSING, domainBeforeDiscuss, domainGate, domainOn, domainSeedNeed } from '../domain.ts';
import { roadmapRows } from '../roadmap.ts';
import { err, inherit, inheritSelf, out, runSession, runSupervised } from '../stdio.ts';
import type { Supervisor } from '../stdio.ts';
import { freshRestart, freshSettings, removeRecord, worktreeNotes, writeRecord } from '../flow-fresh.ts';
import { codexHooksMissing, codexNotifyMissing } from '../hook-paths.ts';
import { noteById, removeNote } from '../sessions.ts';
import { startOpened, startTakes, takeOver } from '../writer-lock.ts';
import { WORKFLOW_CONFIG, ensureTddMode, validateTddConfig } from '../workflow-config.ts';
import { flowNext } from './flow-next.ts';
import { updateNotice } from '../version.ts';
import { grepq, phaseHeadingRe, roadmapAt, worktreeOf } from './wt-new.ts';

const HELP = `gsdt-start — start a GSD feature in ONE step

Claims the next phase, publishes the claim, creates the phase worktree, and
opens a provider-valid phase-flow session there (--no-launch prints it).
Replaces the manual sequence:
  /gsd-phase "<desc>" → git push → scripts/gsdt-new-worktree-feature.sh
  → cd <worktree> → <agent> "/gsd-discuss-phase N"

Provider identity and executable are configured separately. Print-only is the
default and works even when the selected CLI is unavailable.

USAGE
  gsdt-start -n "<phase description>" [options]  claim a NEW phase
  gsdt-start --insert <N> "<desc>" [options]     claim a FRACTIONAL phase after N
  gsdt-start -p <N> [options]                    attach to an EXISTING phase

Claiming a new phase is never the default: -n (or --insert) says so explicitly,
so a bare description can't silently open a second phase for work the roadmap
already tracks.

OPTIONS
  -n, --new       claim a NEW phase for the given description. Required for
                  the claim path — without it (and without -p/--insert) a bare
                  description is refused, listing the three choices.
  -p, --phase <N> attach to already-claimed phase N: skip the claim/push,
                  create (or reuse) its worktree, open the session there.
                  Use after a failed run, or when the phase was claimed
                  separately (/gsd-phase) — avoids duplicate ROADMAP entries.
                  The description is taken from ROADMAP.md and may be omitted.
  --insert <N>    claim a decimal phase inserted after phase N instead of the
  --after <N>     next integer: 11 → 11.1, a second insert → 11.2, and so on
                  (delegates to gsd-core's phase.insert). Needs a description;
                  cannot be combined with -p. (alias: --after)
  --slug <slug>   worktree/branch slug → phase-<N>-<slug>
                  (default: slugified phase description)
  --brief <file>  the agreed brief of the work (e.g. from the gsdt-idea
                  skill): saved as <P>-BRIEF.md in the new phase's folder
                  and committed on the phase branch, so every step reads
                  it. With -p only for a phase that has none yet.
  --repo <path>   main checkout of the target repo
                  (default: derived from the current directory)
  --provider <p>  claude, codex, or custom (config default otherwise)
  --model <id>    session model override; 'default' uses the CLI's own default
  --agent-command <path> executable override (add --no-launch to print)
  --agent <value> compatibility alias: known provider or custom executable
  --flow          run the next gsdt-flow step (the default), then pause.
                  Overrides start_mode = discuss.
  --auto          continue through gsdt-flow until an owner gate or completion.
                  Implies --flow. In a terminal, gsdt-start also watches
                  Codex and opens a fresh window when the flow requests one.
  --no-flow       start with discuss-phase only, for this run (for every run:
                  start_mode = discuss in .gsd.conf).
  --launch        open the session with the configured provider. The default:
                  in a terminal the session opens in the worktree. With no
                  terminal (a script, an agent's shell) the command is printed.
  --take-over     free a worktree whose session was left open and is not working
                  (one writer for each worktree; in your own terminal only)
  --no-launch     print the 'cd … && <agent> …' command instead of opening it
  --no-push       skip pull/push (no-remote or offline workflows): a new phase
                  then starts from the newest base this clone already has
  -h, --help      show this help

EXAMPLES
  gsdt-start -n "customer terms rework"
      Claim the phase, push, create ../<repo>-worktrees/phase-<N>-customer-
      terms-rework, and print the configured provider command.

  gsdt-start --insert 11 "hotfix reset-email copy"
      Claim phase 11.1 (the next free decimal after phase 11), push, create
      ../<repo>-worktrees/phase-11.1-hotfix-reset-email-copy.

  gsdt-start --after 11 "second hotfix"
      Run after the previous example: phase 11.1 already exists, so this
      claims phase 11.2 (the decimal auto-increments). --after == --insert.

  gsdt-start --insert 11 "urgent db backfill" --slug db-backfill
      Insert phase 11.x after phase 11 but force the branch/worktree slug →
      phase-11.x-db-backfill (default would be slugified from the description).

  gsdt-start -p 11.1
      Re-attach to the already-inserted phase 11.1 (e.g. after a failed run):
      no new claim, reuse/re-create its phase-11.1-* worktree. Idempotent.

  gsdt-start -p 7
      Phase 7 is already in ROADMAP.md: don't claim anything — create or
      reuse its phase-7-* worktree and resume the flow at the first
      unfinished step reported by gsdt-flow-next. Idempotent.

  gsdt-start -p 7 --no-flow
      Reuse phase 7's worktree and open discuss-phase only.

  gsdt-start --flow -n "open approvals" --brief ~/notes/open-approvals.md
      Claim the phase and save the agreed brief in its folder (on the phase
      branch) before the session opens.

  gsdt-start -n "fix invoice rounding" --slug invoice-fix
      Same, but the branch/worktree is phase-<N>-invoice-fix.

  gsdt-start -n "reporting exports"
      Prepare everything and open the configured session in the worktree.

  gsdt-start -n "reporting exports" --no-launch
      Same, but print the command to run later instead.

  gsdt-start -n "reporting exports" --agent codex
      Compatibility form: select Codex and launch it.

  gsdt-start -n "hotfix parsing" --repo ~/projects/acme/webshop
      Start a phase in another repo without cd-ing into it first.

PARALLEL SESSIONS
  Safe to run from several terminals at once:
  - a local lock (.git/gsd-cmd.lock) serializes gsd commands that touch the
    same checkout on this machine (concurrent runs wait, max 300s; stale
    locks left by crashed runs are reclaimed automatically);
  - the claim is pulled first and pushed with rebase-and-retry; if another
    session claimed the same phase number simultaneously, this one
    automatically renumbers and continues.

NOTES
  - A new phase starts from the newest base: origin is fetched first. When the
    main checkout cannot catch up (uncommitted changes in the way, another
    branch checked out) it is left as it is and the phase starts from origin's
    copy. No network, or a local base with commits of its own that also lacks
    origin's: nothing is made, and the message says how to go on.
  - -p on a phase branch that is behind and has no commits of its own offers
    to fast-forward it (with no terminal: prints the command).
  - The claim is deterministic — gsd-core's query phase.add (next integer) or,
    with --insert/--after, query phase.insert (next decimal after N),
    the same CLIs the /gsd-phase skill uses; no LLM call is made.
  - A claim is refused when the roadmap already has a phase with this exact
    description — the error names the phase to attach to instead.
  - --insert needs a description and cannot be combined with -p/--phase. The
    anchor phase N must already exist in ROADMAP.md (else it errors, claiming
    nothing). You don't pick the exact decimal — it auto-assigns the next free
    N.x. Everything downstream (worktree, guard, discuss/plan/execute) accepts
    decimal phase numbers.
  - Requires a GSD-fitted repo (gsdt-bootstrap-repo) with initialized
    .planning/ (/gsd-new-project or /gsd-ingest-docs).
  - The main checkout must be on the base branch with no uncommitted
    .planning/ changes.

RELATED
  gsdt-finish            finish the phase (merge back, push, clean up)
  gsdt-init              set up GSD in a repo that doesn't have it yet
  gsdt-bootstrap-repo    just the file installation (what gsdt-init wraps)
`;

/** bash `die`: each message is one `✖ ` line (a message holding a newline prints the rest as is) */
class Die extends Error {
  lines: string[];
  constructor(lines: string[]) {
    super(lines.join('\n'));
    this.lines = lines;
  }
}
const die = (...lines: string[]): never => {
  throw new Die(lines);
};
/** bash `exit N` after the output so far */
class Stop extends Error {
  code: number;
  constructor(code: number) {
    super(`exit ${code}`);
    this.code = code;
  }
}

const NUMBER_RE = /^[0-9]+(\.[0-9]+)?$/;
const SP = '[ \\t\\n\\r\\f\\v]';
const HEADING_RE = /^### Phase [0-9]+(\.[0-9]+)?:/;
/** sed -E 's/^### Phase ([0-9]+(\.[0-9]+)?):.*\/\1/' */
const headingNumber = (l: string): string => (/^### Phase ([0-9]+(?:\.[0-9]+)?):/.exec(l)?.[1] as string | undefined) ?? l;
/** a Failure from a resolver: its text (if any) to stderr, its code out */
function stopOn(r: { ok: false; code: number; message: string }): never {
  if (r.message !== '') err(`${r.message}\n`);
  throw new Stop(r.code);
}

/** `git … >/dev/null 2>&1`-style helpers and the plain "runs, output passes through" kind */
const gitQuiet = (dir: string, args: string[]): number => inherit('git', ['-C', dir, ...args], { stdio: ['inherit', 'ignore', 'ignore'] });
const gitShow = (dir: string, args: string[]): number => inherit('git', ['-C', dir, ...args]);
/** set -e after a command that is not tested */
const must = (rc: number): void => {
  if (rc !== 0) throw new Stop(rc);
};

export function main(argv: string[]): number | Promise<number> {
  try {
    return run(argv);
  } catch (e) {
    if (e instanceof Die) {
      for (const l of e.lines) err(`✖ ${l}\n`);
      return 1;
    }
    if (e instanceof Stop) return e.code;
    if (e instanceof GsdExit) {
      err(e.message);
      return e.code;
    }
    throw e;
  }
}

function run(argv: string[]): number | Promise<number> {
  const PKG = gsdPkg();
  let DESC = '';
  let REPO = '';
  let SLUG = '';
  let ATTACH = '';
  let INSERT = '';
  let NEW = false;
  let PROVIDER_CLI = '';
  let AGENT_COMMAND_CLI = '';
  let MODEL_CLI = '';
  let LAUNCH = true; // open the session (in a terminal); --no-launch prints it
  let LAUNCH_ASKED = false; // --launch/--agent named: a missing executable is an error
  let TAKE_OVER = false; // the owner frees a worktree whose session was left open
  let FORCE_NOLAUNCH = false;
  let START_MODE_CLI = '';
  let AUTO = false;
  let NO_FLOW = false;
  let PUSH = true;
  let BRIEF_FILE = '';
  const need = (i: number, msg: string): string => {
    if (argv.length - i < 2) die(msg);
    return argv[i + 1] as string;
  };
  for (let i = 0; i < argv.length; ) {
    const a = argv[i] as string;
    switch (a) {
      case '-h':
      case '--help':
        out(HELP);
        return 0;
      case '-p':
      case '--phase':
        ATTACH = need(i, '--phase needs a value');
        i += 2;
        break;
      case '-n':
      case '--new':
        NEW = true;
        i++;
        break;
      case '--insert':
      case '--after':
        INSERT = need(i, `${a} needs a value`);
        i += 2;
        break;
      case '--repo':
        REPO = need(i, '--repo needs a value');
        i += 2;
        break;
      case '--slug':
        SLUG = need(i, '--slug needs a value');
        i += 2;
        break;
      case '--brief':
        BRIEF_FILE = need(i, '--brief needs a file (the agreed brief)');
        i += 2;
        break;
      case '--ticket':
      case '--cu':
      case '--no-ticket':
        die(`${a} was removed: phases no longer link to tickets — name the phase with -n "<description>"`);
        break;
      case '--provider':
        PROVIDER_CLI = need(i, '--provider needs claude, codex, or custom');
        i += 2;
        break;
      case '--model': {
        if (argv.length - i < 2 || argv[i + 1] === '') die('--model needs a model ID or default');
        MODEL_CLI = argv[i + 1] as string;
        i += 2;
        break;
      }
      case '--agent-command':
        AGENT_COMMAND_CLI = need(i, '--agent-command needs one executable path/name');
        LAUNCH_ASKED = true;
        i += 2;
        break;
      case '--agent': {
        const v = need(i, '--agent needs a provider or executable');
        if (providerKnown(v) || providerGone(v)) PROVIDER_CLI = v;
        else {
          PROVIDER_CLI = 'custom';
          AGENT_COMMAND_CLI = v;
        }
        LAUNCH_ASKED = true;
        i += 2;
        break;
      }
      case '--flow':
        START_MODE_CLI = 'flow';
        i++;
        break;
      case '--no-flow':
        NO_FLOW = true;
        START_MODE_CLI = 'discuss';
        i++;
        break;
      case '--auto':
        AUTO = true;
        i++;
        break;
      case '--launch':
        LAUNCH_ASKED = true;
        i++;
        break;
      case '--take-over':
        TAKE_OVER = true;
        i++;
        break;
      case '--no-launch':
        FORCE_NOLAUNCH = true;
        i++;
        break;
      case '--no-push':
        PUSH = false;
        i++;
        break;
      default:
        if (a.startsWith('-')) die(`unknown flag: ${a} (see gsdt-start --help)`);
        DESC = DESC !== '' ? `${DESC} ${a}` : a;
        i++;
    }
  }
  if (AUTO && NO_FLOW) die('--auto and --no-flow are mutually exclusive');
  // --no-launch always wins, whatever order it appeared in.
  if (FORCE_NOLAUNCH) LAUNCH = false;
  if (ATTACH !== '' && DESC !== '') err(`⚠ ignoring "${DESC}" — -p/--phase attaches to phase ${ATTACH} as titled in ROADMAP.md\n`);
  if (ATTACH !== '' && INSERT !== '') {
    die('--insert and -p/--phase are mutually exclusive (insert claims a NEW phase; -p attaches to an existing one)');
  }
  if (ATTACH !== '' && NEW) {
    die('-n/--new and -p/--phase are mutually exclusive (-n claims a NEW phase; -p attaches to an existing one)');
  }
  if (DESC === '' && ATTACH === '') {
    if (INSERT !== '') die('--insert needs a phase description (e.g. gsdt-start --insert 11 "hotfix …")');
    if (NEW) die('-n/--new needs a phase description (e.g. gsdt-start -n "customer terms rework")');
    err(HELP);
    return 1;
  }
  // Claiming a NEW phase must be explicit: a bare description is refused.
  if (DESC !== '' && ATTACH === '' && INSERT === '' && !NEW) {
    die(`refusing to guess whether this is a new phase — say which:
  gsdt-start -n "${DESC}"
      claim a NEW phase
  gsdt-start -p <N>
      attach to the EXISTING phase N (check gsdt-list first)
  gsdt-start --insert <N> "${DESC}"
      insert a decimal hotfix phase after phase N`);
  }
  if (ATTACH !== '' && !grepq(NUMBER_RE, ATTACH)) die(`--phase must be a phase number (e.g. 7 or 7.1), got: ${ATTACH}`);
  if (INSERT !== '' && !grepq(NUMBER_RE, INSERT)) die(`--insert must be the phase number to insert after (e.g. 11), got: ${INSERT}`);
  // the agreed brief: read now, before anything is claimed
  let BRIEF_TEXT: string | null = null;
  if (BRIEF_FILE !== '') {
    if (!isFile(BRIEF_FILE)) die(`--brief: no such file: ${BRIEF_FILE}`);
    BRIEF_TEXT = lf(readFileSync(BRIEF_FILE, 'utf8'));
    if (BRIEF_TEXT.trim() === '') die(`--brief: ${BRIEF_FILE} is empty — the brief is the agreed scope of the work`);
  }

  updateNotice(); // a newer release? one stderr line, terminal only
  for (const l of staleHooksNotice()) err(`${l}\n`); // GSD hooks that run a missing file (they fail silently)

  // ── locate the main checkout ───────────────────────────────────────────────
  let MAIN: string;
  if (REPO !== '') {
    const r = git(REPO, ['rev-parse', '--show-toplevel']);
    if (r.status !== 0) die(`--repo is not a git checkout: ${REPO}`);
    MAIN = chomp(r.stdout);
  } else {
    if (git('.', ['rev-parse', '--show-toplevel']).status !== 0) die('not inside a git repo — cd into the target repo or pass --repo <path>');
    MAIN = findMain('.');
  }
  const instructionProblem = legacyInstructionProblem(REPO || '.', MAIN);
  if (instructionProblem) die(instructionProblem);
  migrateRefuse(MAIN);
  addRepo(MAIN);
  const ROADMAP =`${MAIN}/.planning/ROADMAP.md`;
  if (!isFile(ROADMAP)) die(`${MAIN} has no .planning/ROADMAP.md — initialize GSD first (/gsd-new-project)`);
  if (ATTACH !== '') {
    const notice = planningPushNotice(MAIN);
    if (notice) err(`${notice}\n`);
  }
  // Strict planning-size limits apply before a new phase is claimed. Attaching only warns.
  const SIZE = planningSize(MAIN);
  const sizeLines = planningSizeNotice(SIZE);
  if (sizeLines.length > 0 && SIZE.mode === 'strict' && ATTACH === '') {
    die(...sizeLines.map((l, i) => (i === 0 ? l.replace(/^⚠ /, '') : l)), '  Nothing was claimed (planning_size = strict).');
  }
  for (const l of sizeLines) err(`${l}\n`);
  // No knowledge base yet: the phase skips the business steps. One line, never blocks (doctor: T092).
  if (domainSeedNeed(MAIN)?.need === 'seed') err(`⚠ ${SEED_MISSING} — run: ${SEED_FIX}\n`);
  let GSD_RUN = '';
  if (ATTACH === '') {
    const c = cli();
    if (c === null) {
      err(`✖ ${cliMissing()}\n`);
      return 1;
    }
    GSD_RUN = c;
  }

  // Base branch: .gsd.conf override, else detection.
  const BASE = base(MAIN);
  if (BASE === '') die(`could not determine the base branch — set 'base = <branch>' in ${MAIN}/.gsd.conf`);
  const checkIncoming = (): void => {
    const problem = incomingInstructionProblem(MAIN, BASE);
    if (problem) die(problem);
  };
  const pr = providerResolve(MAIN, PROVIDER_CLI, AGENT_COMMAND_CLI);
  if (!pr.ok) stopOn(pr);
  const PROVIDER = (pr as { ok: true; value: { provider: string; command: string } }).value.provider;
  const AGENT_COMMAND = (pr as { ok: true; value: { provider: string; command: string } }).value.command;
  const mr = modelResolve(MAIN, PROVIDER, MODEL_CLI);
  if (!mr.ok) stopOn(mr);
  const MODEL = (mr as { ok: true; value: string }).value;
  const sr = startModeResolve(MAIN, AUTO ? 'flow' : START_MODE_CLI);
  if (!sr.ok) stopOn(sr);
  const START_MODE = (sr as { ok: true; value: string }).value;
  const cr = compactResolve(MAIN);
  if (!cr.ok) stopOn(cr);
  const COMPACT = (cr as { ok: true; value: string }).value;

  // ── local lock: serialize gsd commands touching this checkout ──────────────
  if (!acquireLock(MAIN)) return 1;

  // ── preconditions (claim mode only — attach mode never commits on $BASE) ───
  let HAS_ORIGIN = false;
  if (ATTACH === '') {
    const cur = chomp(git(MAIN, ['branch', '--show-current'], { inheritStderr: true }).stdout);
    if (cur !== BASE) die(`main checkout is on '${cur}', not '${BASE}' — checkout ${BASE} first (claims serialize through ${BASE})`);
    if (chomp(git(MAIN, ['status', '--porcelain', '--', '.planning'], { inheritStderr: true }).stdout) !== '') {
      die(
        'main checkout has uncommitted .planning/ changes — commit or stash them first (the claim commit must be clean)',
        'if they are only recomputed counters (from the post-merge hook): gsdt-planning-repair --commit',
      );
    }
    HAS_ORIGIN = git(MAIN, ['remote', 'get-url', 'origin']).status === 0;
    if (PUSH && HAS_ORIGIN) {
      out(`▶ syncing '${BASE}' with origin (picking up other sessions' claims)…\n`);
      if (git(MAIN, ['fetch', 'origin', BASE, '--quiet'], { inheritStderr: true }).status !== 0) {
        if (originLacks(MAIN, BASE)) {
          die(`origin has no '${BASE}' branch — push it first: git -C "${MAIN}" push -u origin ${BASE}`, '(or set base = <branch> in .gsd.conf)');
        }
        die(`could not fetch '${BASE}' from origin — check the network/remote, then re-run`);
      }
      checkIncoming();
      if (git(MAIN, ['merge', '--ff-only', `origin/${BASE}`, '--quiet'], { inheritStderr: true }).status !== 0) {
        die(`local '${BASE}' has diverged from origin — reconcile it first`);
      }
    }
  }

  let N = '';
  let TITLE = '';

  // ── claim the phase (deterministic, no LLM) ────────────────────────────────
  const addRoadmapRows = (): void => {
    // GSD writes no checklist/Progress row for phase $N — add them
    const r = roadmapRows(ROADMAP, N);
    if (r.stderr !== '') err(r.stderr);
    if (r.rc !== 0) err(`⚠ could not add the ROADMAP rows for phase ${N} — gsdt-doctor will list them (T022/T023)\n`);
    // Recompute STATE.md's progress counters (total_phases, …) in the claim commit itself. Best effort.
    inheritSelf('planning-repair', ['--repo', MAIN], { stdio: ['inherit', 'ignore', 'ignore'] });
  };

  const cfg = WORKFLOW_CONFIG;
  const sayTdd = (): void => out('▶ TDD mode on for this project (workflow.tdd_mode)\n');
  const tddError = (dir: string, error: unknown): never =>
    die(`could not enable workflow.tdd_mode in ${path.join(dir, cfg)}: ${error instanceof Error ? error.message : String(error)}`);
  const enforceTdd = (dir: string): boolean => {
    try {
      return ensureTddMode(dir);
    } catch (error) {
      return tddError(dir, error);
    }
  };
  const requireTdd = (dir: string): void => {
    if (workflowFlag(dir, 'tdd_mode') !== 'true') {
      die(`workflow.tdd_mode must be true in ${path.join(dir, cfg)} before starting the session. Review the config and rerun gsdt-start.`);
    }
  };
  const configIgnored = (dir: string): boolean => {
    const result = git(dir, ['check-ignore', '--quiet', '--', cfg]);
    if (result.status === 0) return true;
    if (result.status === 1) return false;
    return die(`could not check whether ${cfg} is ignored in ${dir}`);
  };
  const requireCommittedTdd = (dir: string): void => {
    if (configIgnored(dir)) return;
    const tracked = git(dir, ['show', `HEAD:${cfg}`]);
    if (tracked.status !== 0 || workflowFlagInConfig(tracked.stdout, 'tdd_mode') !== 'true') {
      die(`workflow.tdd_mode must be true in the tracked ${cfg}. Review the config in ${dir} before starting the session.`);
    }
  };

  const workflowDefaults = (gsdRun: string, dir: string): void => {
    // The toolkit's defaults, set in the claim commit (attach: in the phase worktree, a commit of
    // their own). Only an UNSET key is filled: a project that chose false keeps it.
    if (!isFile(`${dir}/.planning/config.json`)) return;
    const turnOn = (key: string, said: string, failed: string): void => {
      if (workflowFlag(dir, key) !== '') return;
      const rc = inherit(gsdRun, ['query', 'config-set', `workflow.${key}`, 'true', '--project-dir', dir], { stdio: ['inherit', 'ignore', 'ignore'] });
      if (rc === 0) out(said);
      else err(failed);
    };
    // Deep verify (gsd-core, off by default there): before /gsd-verify-work asks
    // the user to try new screens, an agent clicks through them in a browser and
    // hands the user only what it could not check.
    turnOn('deep_verify', '▶ deep verify on for this project (workflow.deep_verify: an agent tries new screens before you are asked to; set it to false in .planning/config.json to turn it off)\n', '⚠ could not turn on deep verify — set workflow.deep_verify to true in .planning/config.json\n');
    // Interaction capture (gsd-core, off by default there): /gsd-ui-review also
    // pictures the screens after clicks, so its Experience Design score rests on
    // what the user meets, not on the first load. Needs Chrome; without one
    // gsd-core says so and reviews as before.
    turnOn('ui_interaction_capture', '▶ interaction capture on for this project (workflow.ui_interaction_capture: the UI review also looks at screens after clicks; set it to false in .planning/config.json to turn it off)\n', '⚠ could not turn on interaction capture — set workflow.ui_interaction_capture to true in .planning/config.json\n');
  };

  // A phase the planning session claimed (gsdt-init → gsdt-start -p 1) had no claim commit, so the
  // defaults were never set. Enable TDD and set the unset defaults in the phase worktree in a commit of
  // .planning/config.json only on the phase branch (attach never commits on the base); the finish
  // lands it. Phases started side by side make the same change, which merges cleanly.
  const DEFAULT_KEYS = ['deep_verify', 'ui_interaction_capture'];
  const attachDefaults = (dir: string): void => {
    const file = path.join(dir, cfg);
    const needsTdd = workflowFlag(dir, 'tdd_mode') !== 'true';
    const status = git(dir, ['status', '--porcelain', '--', cfg]);
    if (status.status !== 0) {
      err(`⚠ could not check ${cfg}; the toolkit's defaults were not set\n`);
      return;
    }
    if (chomp(status.stdout) !== '') {
      const head = git(dir, ['show', `HEAD:${cfg}`]);
      if (needsTdd || head.status !== 0 || workflowFlagInConfig(head.stdout, 'tdd_mode') !== 'true' ||
        DEFAULT_KEYS.some((key) => workflowFlagInConfig(head.stdout, key) === '')) {
        err(`⚠ ${cfg} has uncommitted changes and the workflow defaults are missing from the phase commit. Review and commit the config, or restore it and rerun gsdt-start -p.\n`);
      }
      return;
    }
    if (!needsTdd && DEFAULT_KEYS.every((key) => workflowFlag(dir, key) !== '')) return;
    const tracked = git(dir, ['ls-files', '--error-unmatch', '--', cfg]).status === 0;
    const ignored = !tracked && configIgnored(dir);
    if (!tracked && !ignored && existsSync(file)) {
      err(`⚠ ${cfg} is outside Git's index; track the config before attaching to set and commit the workflow defaults.\n`);
      return;
    }
    const gitDir = git(dir, ['rev-parse', '--absolute-git-dir']);
    const privateDir = gitDir.status === 0 ? chomp(gitDir.stdout) : '';
    const gitOperationInProgress = (): boolean =>
      privateDir === '' || ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'REBASE_HEAD',
        'rebase-apply', 'rebase-merge', 'sequencer', 'BISECT_START'].some((name) => existsSync(path.join(privateDir, name)));
    if (gitOperationInProgress()) {
      err(`⚠ a Git operation is in progress or its state could not be checked; finish it before setting the workflow defaults.\n`);
      return;
    }
    const c = cli();
    if (ignored) {
      // Keep local settings in the worktree that owns them and respect its ignore rules.
      if (needsTdd && enforceTdd(dir)) sayTdd();
      if (c !== null) workflowDefaults(c, dir);
      return;
    }
    if (c === null && tracked && DEFAULT_KEYS.some((key) => workflowFlag(dir, key) === '')) {
      err(`⚠ ${cliMissing()} — deep verify and interaction capture defaults were not set\n`);
    }
    const head = git(dir, ['rev-parse', 'HEAD']);
    const branch = git(dir, ['symbolic-ref', '--quiet', 'HEAD']);
    const readConfig = (): { mode: number; bytes: Buffer } | null => {
      try {
        const stat = lstatSync(file);
        return stat.isFile() ? { mode: stat.mode & 0o7777, bytes: readFileSync(file) } : null;
      } catch {
        return null;
      }
    };
    const unchangedIndex = (): boolean =>
      git(dir, ['diff', '--cached', '--quiet', '--', cfg]).status === 0;
    const sameCheckout = (): boolean =>
      !gitOperationInProgress() && git(dir, ['rev-parse', 'HEAD']).stdout === head.stdout &&
      git(dir, ['symbolic-ref', '--quiet', 'HEAD']).stdout === branch.stdout && unchangedIndex();
    const original = readConfig();
    if (head.status !== 0 || branch.status !== 0 || tracked !== (original !== null) || !sameCheckout() ||
      git(dir, ['diff', '--quiet', '--', cfg]).status !== 0) {
      err(`⚠ could not safely set defaults in ${cfg}; set them by hand if needed.\n`);
      return;
    }
    const turnedOn = needsTdd && enforceTdd(dir);
    if (c !== null) workflowDefaults(c, dir);
    const written = readConfig();
    if (written !== null && original !== null && original.mode === written.mode && original.bytes.equals(written.bytes)) return;
    const added = !tracked && written !== null && sameCheckout() &&
      git(dir, ['add', '--intent-to-add', '--', cfg]).status === 0;
    if (written !== null && sameCheckout() && (tracked || added) &&
      git(dir, ['commit', '-q', '-m', "docs(gsd): the toolkit's workflow defaults", '--', cfg]).status === 0) {
      if (turnedOn) {
        requireCommittedTdd(dir);
        sayTdd();
      }
      return;
    }

    // Roll back only the bytes and mode we just wrote. A failed commit hook can
    // edit or stage the config, and other tools can move HEAD during the attempt.
    if (written !== null && original !== null) {
      let temporary = '';
      try {
        temporary = mkdtempSync(path.join(path.dirname(file), '.gsdt-defaults-'));
        const saved = path.join(temporary, 'config.json');
        writeFileSync(saved, original.bytes);
        chmodSync(saved, original.mode);
        if (sameCheckout()) {
          const current = readConfig();
          if (current !== null && current.mode === written.mode && current.bytes.equals(written.bytes)) {
            renameSync(saved, file);
            err(`⚠ could not commit ${cfg}; restored its original contents. Resolve the Git error and rerun gsdt-start -p.\n`);
            return;
          }
        }
      } catch {
        // Leave the user's checkout as it is if rollback is unavailable.
      } finally {
        if (temporary !== '') rmSync(temporary, { recursive: true, force: true });
      }
    }
    if (!tracked && written !== null && sameCheckout()) {
      const current = readConfig();
      if (current !== null && current.mode === written.mode && current.bytes.equals(written.bytes) &&
        (!added || git(dir, ['reset', '-q', '--', cfg]).status === 0)) {
        try {
          rmSync(file);
        } catch {
          // Leave the new file for review if it cannot be removed.
        }
      }
    }
    err(`⚠ could not commit ${cfg} safely. Review and commit it in the worktree, or restore it and rerun gsdt-start -p.\n`);
    if (turnedOn) die('could not commit the required TDD setting on the phase branch');
  };

  const claimDefaults = (): void => {
    if (enforceTdd(MAIN)) sayTdd();
    workflowDefaults(GSD_RUN, MAIN);
    requireTdd(MAIN);
  };

  /** the STATE.md "Roadmap Evolution" note (the same one the /gsd-phase skill writes) */
  const stateNote = (text: string): void => {
    const state = `${MAIN}/.planning/STATE.md`;
    if (!isFile(state)) return;
    // The perl worked on bytes: keep them (latin1 in, latin1 out).
    const rawFile = readFileSync(state, 'latin1');
    const eol = eolOf(rawFile); // a CRLF STATE.md stays CRLF
    const raw = lf(rawFile);
    if (raw.split('\n').some((l) => l.includes('### Roadmap Evolution'))) {
      const note = Buffer.from(text, 'utf8').toString('latin1');
      const next = raw.replace(/(### Roadmap Evolution\n\n(?:- [^\n]*\n)*)/, (m) => `${m}- ${note}\n`);
      if (next !== raw) writeFileSync(state, Buffer.from(eol === '\r\n' ? next.replace(/\n/g, '\r\n') : next, 'latin1'));
    } else {
      appendFileSync(state, `\n### Roadmap Evolution\n\n- ${text}\n`.replace(/\n/g, eol));
    }
  };

  const claim = (): void => {
    // claims the next phase number and commits; sets N
    const rc = inherit(GSD_RUN, ['query', 'phase.add', DESC, '--project-dir', MAIN], { stdio: ['inherit', 'ignore', 'inherit'] });
    if (rc !== 0) die('gsd_run query phase.add failed');
    // Source of truth for what was claimed: the heading just added to ROADMAP.md.
    const added = git(MAIN, ['diff', '--', '.planning/ROADMAP.md'], { inheritStderr: true })
      .stdout.split('\n')
      .filter((l) => /^\+### Phase [0-9]+(\.[0-9]+)?:/.test(l));
    const last = added[added.length - 1];
    N = last === undefined ? '' : ((/^\+### Phase ([0-9]+(?:\.[0-9]+)?):/.exec(last) as RegExpExecArray)[1] as string);
    if (N === '') die(`claim did not add a '### Phase N:' heading to ROADMAP.md — inspect ${MAIN}/.planning/ROADMAP.md`);
    addRoadmapRows();
    stateNote(`Phase ${N} added: ${DESC}`);
    claimDefaults();
    must(gitShow(MAIN, ['add', '.planning']));
    must(gitShow(MAIN, ['commit', '-q', '-m', `docs(gsd): claim phase ${N} — ${DESC}`]));
    requireCommittedTdd(MAIN);
  };

  const insertPhase = (): void => {
    // inserts a decimal phase after INSERT and commits; sets N (and SLUG if unset)
    const r = spawnSync(GSD_RUN, ['query', 'phase.insert', INSERT, DESC, '--project-dir', MAIN], { encoding: 'utf8', stdio: ['inherit', 'pipe', 'inherit'], maxBuffer: 64 * 1024 * 1024 });
    if (r.error || r.status !== 0) die(`gsd_run query phase.insert failed — does phase ${INSERT} exist in ROADMAP.md?`);
    const o = r.stdout.split('\n');
    const pick = (key: string): string => {
      const re = new RegExp(`^${SP}*"${key}"${SP}*:${SP}*"([^"]+)"`);
      for (const l of o) {
        const m = re.exec(l);
        if (m) return m[1] as string;
      }
      return '';
    };
    // Source of truth for what was claimed: the phase_number from the JSON result.
    N = pick('phase_number');
    if (N === '') die(`phase.insert did not return a phase_number — inspect ${MAIN}/.planning/ROADMAP.md`);
    addRoadmapRows();
    // Reuse the slug the SDK derived (avoids the '(INSERTED)' suffix leaking into the worktree name).
    if (SLUG === '') SLUG = pick('slug');
    stateNote(`Phase ${N} inserted after Phase ${INSERT}: ${DESC}`);
    claimDefaults();
    must(gitShow(MAIN, ['add', '.planning']));
    must(gitShow(MAIN, ['commit', '-q', '-m', `docs(gsd): insert phase ${N} (after ${INSERT}) — ${DESC}`]));
    requireCommittedTdd(MAIN);
  };

  const doClaim = (): void => {
    try {
      validateTddConfig(MAIN);
    } catch (error) {
      return tddError(MAIN, error);
    }
    if (INSERT !== '') insertPhase();
    else claim();
  };

  const unclaim = (): void => {
    // undo the local claim/insert commit after losing a same-number race
    const subj = chomp(git(MAIN, ['log', '-1', '--format=%s'], { inheritStderr: true }).stdout);
    if (subj !== `docs(gsd): claim phase ${N} — ${DESC}` && subj !== `docs(gsd): insert phase ${N} (after ${INSERT}) — ${DESC}`) {
      die(`expected the claim commit at HEAD but found: ${subj} — resolve manually in ${MAIN}`);
    }
    // --keep, not --hard: drop the claim commit but keep uncommitted work elsewhere in the checkout
    // (git refuses, and nothing is lost, if a file the claim touched has local changes too).
    must(gitShow(MAIN, ['reset', '-q', '--keep', 'HEAD~1']));
    // phase.add/phase.insert also made a phase dir — drop the stale one (empty after the reset). Integer claims pad
    // the dir (07-slug); decimal inserts do not (11.1-slug) — cover both patterns.
    const major = N.split('.')[0] as string;
    const padded = /^[0-9]+$/.test(major) ? String(BigInt(major)).padStart(2, '0') : N;
    const root = `${MAIN}/.planning/phases`;
    try {
      for (const d of readdirSync(root, { withFileTypes: true })) {
        if (!d.isDirectory()) continue;
        if (!d.name.startsWith(`${padded}-`) && !d.name.startsWith(`${N}-`)) continue;
        try {
          rmdirSync(`${root}/${d.name}`); // only an empty one goes
        } catch {
          // not empty: keep it
        }
      }
    } catch {
      // no phases dir
    }
  };

  let HAD_BRANCH = false; // -p: the phase already had its branch (its code is not decided here)

  /**
   * -p: bring the base up to origin's. The main checkout is only ever fast-forwarded; when it cannot be,
   * it stays as it is and a new phase starts from origin's copy (baseStart). What would leave a NEW phase on
   * old code stops here, before anything is made: a warning would scroll away when the session opens.
   */
  const syncBase = (): void => {
    const remote = `origin/${BASE}`;
    // the ref by name: a clone may track only some branches, and everything below reads origin/<base>
    if (gitQuiet(MAIN, ['fetch', 'origin', `+refs/heads/${BASE}:refs/remotes/${remote}`, '--quiet']) !== 0) {
      if (originLacks(MAIN, BASE)) {
        err(`⚠ origin has no '${BASE}' branch — using the local copy\n`);
        return;
      }
      if (HAD_BRANCH) {
        err(`⚠ could not fetch '${BASE}' from origin — going on without the newest code\n`);
        return;
      }
      die(
        `could not fetch '${BASE}' from origin — phase ${N} would start from old code, so nothing was made. Check the network/remote, then re-run`,
        `to start offline from the newest '${BASE}' this clone has: gsdt-start -p ${N} --no-push`,
      );
    }
    checkIncoming();
    const lag = baseLag(MAIN, BASE);
    if (lag === null || lag.behind === 0) return;
    if (lag.ahead > 0) {
      const what = `local '${BASE}' has ${lag.ahead} commit(s) of its own and lacks ${lag.behind} of ${remote}`;
      const fix = `git -C "${MAIN}" merge ${remote}`;
      if (HAD_BRANCH) {
        err(`⚠ ${what} — bring them together: ${fix}\n`);
        return;
      }
      die(`${what} — nothing was made. Bring them together, then re-run: ${fix}`, `to start from local '${BASE}' as it is: gsdt-start -p ${N} --no-push`);
    }
    const cur = chomp(git(MAIN, ['branch', '--show-current']).stdout);
    if (cur === BASE && gitQuiet(MAIN, ['merge', '--ff-only', remote, '--quiet']) === 0) return;
    const files = cur === BASE ? inTheWay(MAIN, remote) : [];
    const why = cur !== BASE ? `it has ${cur !== '' ? `'${cur}'` : 'a detached HEAD'} checked out` : files.length > 0 ? `uncommitted changes in the way (${someOf(files)})` : 'git could not fast-forward it';
    err(`⚠ '${BASE}' in the main checkout stays ${lag.behind} commit(s) behind ${remote}: ${why}. It was left as it is.\n`);
    err(`  Catch up: ${files.length > 0 ? 'commit or stash them, then ' : ''}${cur !== BASE ? `git -C "${MAIN}" fetch origin ${BASE}:${BASE}` : `git -C "${MAIN}" merge --ff-only ${remote}`}\n`);
  };

  /** -p: a phase branch with no commits of its own that is behind the base: offer to fast-forward it. false = stop. */
  const offerForward = (dest: string): boolean => {
    const target = baseStart(MAIN, BASE);
    const br = chomp(git(dest, ['branch', '--show-current']).stdout);
    const count = (range: string): number => {
      const r = git(dest, ['rev-list', '--count', range]);
      return r.status === 0 ? Number(chomp(r.stdout)) : NaN;
    };
    const behind = count(`HEAD..${target}`);
    if (br === '' || count(`${target}..HEAD`) !== 0 || !(behind > 0)) return true;
    err(`⚠ '${br}' has no commits of its own and is ${behind} commit(s) behind ${target}: it has old code\n`);
    // merge, not --ff-only: this run may still commit the workflow defaults on the branch
    const later = `git -C "${dest}" merge --no-edit ${target}`;
    if (!isatty(0) || !isatty(1)) {
      err(`  Bring it up to date: ${later}\n`);
      return true;
    }
    out(`Fast-forward it to ${target} now? [Y/n] `);
    releaseLock(); // the answer may take long
    const a = readStdinLine();
    if (!acquireLock(MAIN)) return false;
    if (a === null || !['', 'y', 'yes'].includes(a.trim().toLowerCase())) {
      out(`• left as it is. Later: ${later}\n`);
      return true;
    }
    checkIncoming();
    if (gitQuiet(dest, ['merge', '--ff-only', '--quiet', target]) !== 0) {
      const files = inTheWay(dest, target);
      die(`could not fast-forward '${br}'${files.length > 0 ? `: uncommitted changes in the way (${someOf(files)}). Commit or stash them in ${dest}, then re-run` : ` — try it by hand: ${later}`}`);
    }
    out(`✔ '${br}' fast-forwarded to ${target} (reinstall the dependencies there if they changed)\n`);
    return true;
  };

  const headings = (): string[] => lf(readFileSync(ROADMAP, 'utf8')).split('\n').filter((l) => HEADING_RE.test(l));

  if (ATTACH !== '') {
    // ── attach mode: the phase is already claimed — just verify it exists ────
    // Catch up first: the phase may have been claimed, and the one before it landed, on another machine or worktree.
    N = ATTACH;
    HAD_BRANCH = phaseBranch(MAIN, N) !== '';
    if (PUSH && git(MAIN, ['remote', 'get-url', 'origin']).status === 0) syncBase();
    const START = baseStart(MAIN, BASE);
    const re = phaseHeadingRe(N);
    const titleIn = (text: string): string => {
      const line = re === null ? undefined : text.split('\n').find((l) => re.test(l));
      return line === undefined || re === null ? '' : line.replace(new RegExp(`${re.source}${SP}*`), '');
    };
    TITLE = titleIn(roadmapAt(MAIN, START, BASE));
    // a phase that already has its branch may be only in the main checkout's own copy
    if (TITLE === '' && HAD_BRANCH) TITLE = titleIn(lf(readFileSync(ROADMAP, 'utf8')));
    if (TITLE === '') die(`phase ${N} not found in .planning/ROADMAP.md${START !== BASE ? ` on ${START}` : ''} — omit -p/--phase to claim a new phase`);
    if (BRIEF_TEXT !== null) {
      const had = briefOnBranch(MAIN, N);
      if (had !== '') die(`phase ${N} already has its brief (${had} on ${phaseBranch(MAIN, N)}) — --brief only saves a new one; edit that file in the phase worktree instead`);
    }
    out(`▶ attaching to existing phase ${N}: ${TITLE}\n`);
  } else {
    // Refuse to claim a duplicate (skipped for --insert: inserting beside a same-named phase is intentional).
    if (INSERT === '') {
      const descLc = DESC.toLowerCase();
      let dupN = '';
      for (const line of headings()) {
        const i = line.indexOf(': ');
        const t = (i >= 0 ? line.slice(i + 2) : line).toLowerCase().replace(new RegExp(`^${SP}+`), '').replace(new RegExp(`${SP}+$`), '');
        if (t === descLc) {
          dupN = headingNumber(line);
          break;
        }
      }
      if (dupN !== '') die(`phase ${dupN} already has this exact description — attach to it instead: gsdt-start -p ${dupN}`);
    }

    if (INSERT !== '') {
      out(`▶ inserting phase after ${INSERT}: ${DESC}\n`);
      doClaim();
      out(`✔ phase ${N} inserted after phase ${INSERT} (committed on ${BASE})\n`);
    } else {
      out(`▶ claiming phase: ${DESC}\n`);
      doClaim();
      out(`✔ phase ${N} claimed (committed on ${BASE})\n`);
    }

    // ── publish the claim (auto-renumber on races with parallel sessions) ────
    if (PUSH && HAS_ORIGIN) {
      let ok = false;
      for (let attempt = 1; attempt <= 4; attempt++) {
        if (inherit('git', ['-C', MAIN, 'push', 'origin', BASE, '--quiet'], { stdio: ['inherit', 'inherit', 'ignore'] }) === 0) {
          ok = true;
          break;
        }
        out('  push rejected (parallel session got there first) — syncing…\n');
        if (git(MAIN, ['fetch', '--quiet', 'origin', BASE], { inheritStderr: true }).status !== 0) {
          die(`could not fetch origin/${BASE} to resolve the claim race — push '${BASE}' manually`);
        }
        checkIncoming();
        // Decide the race on origin's roadmap BEFORE merging: the planning merge driver collapses duplicate
        // '### Phase N' sections into one, so counting headings after a rebase never sees the collision.
        const re = phaseHeadingRe(N);
        const theirs = git(MAIN, ['show', `origin/${BASE}:.planning/ROADMAP.md`]);
        if (re !== null && theirs.status === 0 && theirs.stdout.split('\n').some((l) => re.test(l))) {
          out(`  phase ${N} was claimed by the other session too — renumbering…\n`);
          unclaim();
          if (git(MAIN, ['merge', '--ff-only', '--quiet', `origin/${BASE}`], { inheritStderr: true }).status !== 0) {
            die(`could not fast-forward ${BASE} to origin/${BASE} — resolve in ${MAIN}, then rerun`);
          }
          doClaim();
          out(`✔ re-claimed as phase ${N}\n`);
        } else if (git(MAIN, ['pull', '--rebase', 'origin', BASE, '--quiet'], { inheritStderr: true }).status !== 0) {
          gitQuiet(MAIN, ['rebase', '--abort']);
          die(`rebase conflict while syncing the claim — resolve in ${MAIN}, then push manually`);
        }
      }
      if (!ok) die(`could not push the claim after 4 attempts — push '${BASE}' manually`);
      out(`✔ claim pushed to origin/${BASE}\n`);
    } else if (!HAS_ORIGIN) {
      out("• no 'origin' remote — claim stays local\n");
    } else {
      out(`• --no-push: remember to push '${BASE}' so other sessions see the claim\n`);
    }
  }

  // ── create the worktree ────────────────────────────────────────────────────
  // Always pin the worktree to the exact phase we claimed/attached — never let wt-new re-detect it from HEAD.
  const wtArgs = ['--phase', N];
  // one writer for each worktree: taken before an existing one is changed (src/writer-lock.ts)
  const attached = phaseBranch(MAIN, N) === '' ? '' : worktreeOf(MAIN, phaseBranch(MAIN, N));
  const held = attached !== '' && isDir(attached);
  const busyBefore = held ? (TAKE_OVER ? takeOver(attached) : '') || startTakes(attached, N) : '';
  if (busyBefore !== '') die(busyBefore);
  if (SLUG !== '') wtArgs.push(SLUG);
  const wt = spawnSync(...selfArgv('wt-new', wtArgs, PKG), {
    cwd: MAIN,
    env: { ...process.env, GSD_LOCK_HELD: '1', GSD_WT_NEW_SUPPRESS_NEXT: '1' },
    encoding: 'utf8',
    stdio: ['inherit', 'pipe', 'inherit'],
    maxBuffer: 64 * 1024 * 1024,
  });
  // `WT_OUT=$( … )` under set -e: a failure stops here and the captured text is not shown.
  if (wt.error) return 127;
  if (wt.status !== 0) return wt.status ?? 1;
  const WT_OUT = chomp(wt.stdout);
  out(`${WT_OUT}\n`);
  const found: string[] = [];
  for (const l of WT_OUT.split('\n')) {
    const m = /^✅ worktree ready: (.*)   \(phase.*/.exec(l);
    if (m) found.push(m[1] as string);
  }
  let DEST = found.join('\n');
  if (DEST === '' || !isDir(DEST)) {
    const BRANCH = phaseBranch(MAIN, N);
    DEST = worktreeOf(MAIN, BRANCH);
  }
  if (DEST === '' || !isDir(DEST)) die(`could not locate the new worktree for phase ${N}`);
  const busy = held ? '' : startTakes(DEST, N);
  if (busy !== '') die(busy);
  if (HAD_BRANCH && !offerForward(DEST)) return 1;
  if (ATTACH !== '' || workflowFlag(DEST, 'tdd_mode') !== 'true') attachDefaults(DEST);
  requireTdd(DEST);
  if (BRIEF_TEXT !== null) {
    saveBrief(DEST, N, BRIEF_TEXT);
    requireTdd(DEST);
  }
  out(compactSettings(MAIN, DEST, COMPACT));

  const g = guardArgv(['--command', `gsd-${START_MODE === 'discuss' ? 'discuss-phase' : START_MODE}`, '--phase', N, '--repo', DEST], { env: process.env, cwd: process.cwd() });
  if (g.stdout !== '') out(g.stdout);
  if (g.stderr !== '') err(g.stderr);
  if (g.rc !== 0) return g.rc;
  // --no-flow / start_mode = discuss opens discuss directly, on purpose: in a repo with a
  // knowledge base say once that the flow would study first (docs/plan-gsdt-domain.md §4).
  if (START_MODE === 'discuss' && domainOn(DEST)) {
    const ph = phaseDir(DEST, chomp(git(DEST, ['branch', '--show-current']).stdout));
    if (ph === null || domainBeforeDiscuss(domainGate(DEST, ph.pd, ph.p).step)) {
      out(`• this repo has a knowledge base: /gsdt-flow ${N} would study first (the requirements before discuss); opening discuss as asked\n`);
    }
  }
  if (START_MODE === 'flow') {
    // Fresh claims may not have a phase directory yet. Existing phases must pass the current step's checks before
    // a session is printed or opened.
    const prefix = N.includes('.') ? N : String(BigInt(N)).padStart(2, '0');
    let dirs: string[] = [];
    try {
      dirs = readdirSync(`${DEST}/.planning/phases`).filter((d) => d.startsWith(`${prefix}-`) && isDir(`${DEST}/.planning/phases/${d}`));
    } catch {
      dirs = [];
    }
    if (dirs.length > 0) {
      const preview = flowNext([N, '--repo', DEST, '--checkpoint'], { ...process.env, GSD_SESSION_PROVIDER: PROVIDER }, DEST);
      if (preview.stderr) err(preview.stderr);
      if (preview.rc !== 0) return preview.rc;
      if (ATTACH !== '') {
        for (const line of preview.stdout.split('\n')) {
          if (line.startsWith('checkpoint=')) out(`• ${line.slice('checkpoint='.length)}\n`);
          if (line.startsWith('last_phase_commit=')) out(`  Last phase commit: ${line.slice('last_phase_commit='.length)}\n`);
        }
      }
    }
  }

  // ── open the session ───────────────────────────────────────────────────────
  // The adapter builds an argv array; no shell template expansion is used.
  const PROMPT = providerPrompt(PROVIDER, AUTO ? 'flow-auto' : START_MODE, N);
  const sn = sessionResolve(MAIN, path.basename(DEST));
  if (!sn.ok) stopOn(sn);
  const av = providerArgv(PROVIDER, AGENT_COMMAND, PROMPT, MODEL, COMPACT, (sn as { ok: true; value: Session }).value);
  if (!av.ok) stopOn(av);
  const ARGV = (av as { ok: true; value: string[] }).value;
  const NEXT = providerRender(DEST, ...ARGV);
  const haveAgent = commandOnPath(AGENT_COMMAND) !== null;
  if (LAUNCH && isatty(0) && isatty(1) && haveAgent) {
    // bash `exec`'d the agent: the setup is done, so release the lock now (a session can last hours, and the
    // question below may wait for the user); nothing after this needs it, and it is released only here.
    releaseLock();
    // a long run: say now whether its reviewer can run, once per gsdt-start (a supervised restart never asks again);
    // a reviewer that cannot run asks once, before the terminal is handed over
    if (AUTO) {
      const rr = reviewerReadiness(DEST, PROVIDER, { env: process.env, cwd: DEST });
      err(`${reviewerLine(rr)}\n`);
      if (rr.state === 'not-ready') {
        out('Start anyway? [y/N] ');
        const a = (readStdinLine() ?? '').trim().toLowerCase();
        if (a !== 'y' && a !== 'yes') {
          // the way back in is the same gsdt-start (its launcher keeps fresh-session handoffs): one fixed line, no command rebuilt
          out('\n');
          out('• not launched: the worktree is ready. Sign the reviewer in (or fix what the line above names), then run the same gsdt-start command again.\n');
          return 1;
        }
      }
    }
    out('\n');
    out(`▶ opening ${PROVIDER} session in ${DEST}…\n`);
    if (PROVIDER === 'codex' && AUTO) {
      const sup = codexFresh(MAIN, DEST, N, AGENT_COMMAND, MODEL, COMPACT, (sn as { ok: true; value: Session }).value);
      if (sup !== null) return runSupervised(ARGV, DEST, sup, (pid) => startOpened(DEST, pid));
    }
    return runSession(ARGV[0] as string, ARGV.slice(1), DEST, (pid) => startOpened(DEST, pid));
  }
  out('\n');
  // Only an explicit --launch/--agent turns a missing executable into an error; by default the command is just printed.
  if (LAUNCH && LAUNCH_ASKED && !haveAgent) {
    err(`✖ provider executable '${AGENT_COMMAND}' not found — launch cancelled.\n`);
    out(`Next (after installing it or changing agent_command):  ${NEXT}\n`);
    return 127;
  }
  out(`Next:  ${NEXT}\n`);
  return 0;
}

/** the reviewer check's line before an --auto launch: `reviewer <name>: ready`, or `⚠ reviewer <name>: <why> — <fix>` */
function reviewerLine(r: ReviewerReadiness): string {
  const name = r.reviewer !== '' ? r.reviewer : '(none)';
  if (r.state === 'ready') return `reviewer ${name}: ready`;
  const status = r.reviewer === 'claude' ? 'claude auth status' : 'codex login status';
  const fix =
    r.why === REVIEWER_WHY.ambiguous ? 'set GSD_SESSION_PROVIDER to claude or codex'
    : r.why === REVIEWER_WHY.invalid || r.why === REVIEWER_WHY.gemini ? `set review_provider to ${REVIEWER_CHOICES} in .gsd.conf`
    : r.why === REVIEWER_WHY.missing ? `install ${name}, or set review_provider in .gsd.conf`
    : r.why === REVIEWER_WHY.signedOut ? `sign in: ${r.reviewer === 'claude' ? 'claude auth login' : 'codex login'}`
    : r.why === REVIEWER_WHY.noProbe ? `make sure ${name} is signed in before the review step`
    : `check it: ${status}`;
  return `⚠ reviewer ${name}: ${r.why} — ${fix}`;
}

/**
 * A Codex flow session, watched (src/flow-fresh.ts): when gsdt-flow-next says a new step starts in
 * a fresh session and the turn ended, the window is closed and a new one opened on the same phase.
 * null = launch as always: off (GSDT_FLOW_FRESH=0), Windows, or the Codex hooks that write the
 * session's note are missing (one line says why and the fix).
 */
function codexFresh(main: string, dest: string, n: string, command: string, model: string, compact: string, session: Session): Supervisor | null {
  const fs = freshSettings(main);
  if (fs.off || WIN) return null;
  const hooks = providerUserHookFile('codex') as string;
  const miss = [...new Set([...codexHooksMissing(hooks), ...codexNotifyMissing(hooks)])];
  if (miss.length > 0) {
    err(`⚠ no fresh Codex session between flow steps: the toolkit's Codex hooks are missing in ${hooks} (${miss.join(', ')}), so the session cannot be seen — fix: gsdt-setup --agent codex, then type /hooks in Codex to approve them\n`);
    return null;
  }
  out(`• a new flow step in a big context${fs.execModel !== '' ? ` (or execute, on ${fs.execModel})` : ''} starts in a fresh Codex session: gsdt-start closes this window and opens a new one (GSDT_FLOW_FRESH=0 turns it off)\n`);
  // the child's env: never this launcher's own Codex thread (a gsdt-start typed inside Codex)
  const flowEnv: NodeJS.ProcessEnv = { ...process.env };
  for (const k of ['CODEX_THREAD_ID', 'CODEX_SANDBOX', 'CODEX_SESSION_ID']) delete flowEnv[k];
  let cur = model;
  let uiFlag = '';
  /** the session this window runs: the first note seen after it started (a helper's note comes later) */
  let bound = '';
  const poll = Number.parseInt(process.env.GSD_FLOW_FRESH_POLL_MS ?? '', 10);
  return {
    intervalMs: Number.isFinite(poll) && poll > 0 ? poll : 2000,
    start: () => {
      bound = '';
      // the step the window opens on: asked of gsdt-flow-next, never re-derived
      // a failure here only means no fresh start for this window (no record: flow-next prints as always)
      try {
        const r = flowNext([n, '--repo', dest, ...(uiFlag ? [uiFlag] : [])], flowEnv, dest);
        const startStep = r.rc === 0 ? (/^step=(\S+)/m.exec(r.stdout)?.[1] ?? '') : '';
        writeRecord({ worktree: dest, pid: process.pid, phase: n, startStep, min: fs.min, off: false, execModel: fs.execModel, model: cur, at: Date.now() });
      } catch {
        removeRecord(dest);
      }
    },
    poll: (since) => {
      const notes = worktreeNotes(dest, since).sort((a, b) => a.since - b.since || (a.id < b.id ? -1 : 1));
      if (bound === '' && notes.length > 0) bound = (notes[0] as { id: string }).id;
      const note = notes.find((x) => x.id === bound);
      if (note === undefined) return null;
      const r = freshRestart(note);
      if (r === null) return null;
      // read the note once more just before: same stopped turn, nothing new since
      const again = noteById(r.id);
      if (again === null || again.state !== note.state || again.updated !== note.updated) return null;
      const next = r.model !== '' ? r.model : cur;
      const override = r.ui === 'yes' ? '--ui' : r.ui === 'no' ? '--no-ui' : '';
      const prompt = providerPrompt('codex', 'flow-auto', override ? `${n} ${override}` : n);
      const av = providerArgv('codex', command, prompt, next, compact, session);
      if (!av.ok) return null;
      const changed = next !== cur && next !== '';
      cur = next;
      uiFlag = override;
      return {
        argv: av.value,
        line: `▶ a fresh codex session for step ${r.step}${changed ? `, on ${next}` : ''}…`,
        before: () => removeNote(r.id),
      };
    },
    end: () => {
      try {
        removeRecord(dest);
      } catch {
        // nothing to remove
      }
    },
  };
}

/** the phase's <P>-BRIEF.md on its branch, as a path ('' = none, or no branch yet) */
function briefOnBranch(main: string, n: string): string {
  const br = phaseBranch(main, n);
  if (br === '') return '';
  const r = git(main, ['ls-tree', '-r', '--name-only', br, '--', '.planning/phases']);
  if (r.status !== 0) return '';
  const prefixes = briefPrefixes(n);
  return r.stdout.split('\n').find((f) => prefixes.some((p) => f.endsWith(`/${p}-BRIEF.md`) && path.basename(path.dirname(f)).startsWith(`${p}-`))) ?? '';
}

/** the file prefixes a phase folder may carry: 07 and 7, 02.1 and 2.1 */
function briefPrefixes(n: string): string[] {
  const i = parseInt(n.split('.')[0] as string, 10);
  const d = n.includes('.') ? `.${n.slice(n.indexOf('.') + 1)}` : '';
  return [...new Set([`${String(i).padStart(2, '0')}${d}`, `${i}${d}`])];
}

/**
 * Save the agreed brief as <P>-BRIEF.md in the phase's folder in its worktree, and commit it there
 * (on the phase branch; the claim on the base stays as it is). A folder gsd-core did not make yet
 * is made from the branch's slug.
 */
function saveBrief(dest: string, n: string, text: string): void {
  const branch = chomp(git(dest, ['branch', '--show-current']).stdout);
  let ph = phaseDir(dest, branch);
  if (ph === null) {
    const slug = branch.replace(/^phase-[0-9]+(?:\.[0-9]+)?-/, '');
    const p = briefPrefixes(n)[0] as string;
    mkdirSync(`${dest}/.planning/phases/${p}-${slug}`, { recursive: true });
    ph = { pd: `${dest}/.planning/phases/${p}-${slug}`, p, n };
  }
  const file = `${ph.pd}/${ph.p}-BRIEF.md`;
  const rel = relUnder(dest, file);
  if (existsSync(file)) die(`${rel} is already there — --brief only saves a new one; edit that file instead`);
  writeFileSync(file, text.endsWith('\n') ? text : `${text}\n`);
  if (git(dest, ['add', '--', rel]).status !== 0 || git(dest, ['commit', '-q', '-m', `docs(phase ${n}): the agreed brief`, '--', rel], { inheritStderr: true }).status !== 0) {
    die(`could not commit ${rel} on ${branch} — it is written; commit it in ${dest}`);
  }
  out(`✔ the agreed brief saved as ${rel} (committed on ${branch})\n`);
}
