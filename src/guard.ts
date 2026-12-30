// src/guard.ts — the worktree guard (port of bin/gsdt-worktree-guard; the old
// script is kept as the parity oracle in tests/fixtures/p3-old-bins/).
// See bin/gsdt-worktree-guard for the rules. Exit codes: 0 allow, 2 block, 64 usage.
//
// The Claude hook payload is read the way the bash guard read it with jq
// (the fallback Python reader is gone): `.command_name // .tool_input.skill`,
// `.command_args // .tool_input.args`, `.cwd`.
// A Codex UserPromptSubmit payload (`hook_event_name: "UserPromptSubmit"`, `prompt`, no
// `command_name` / `tool_input`) is read from the typed text: a first word `$gsd-x` or `/gsd-x`
// is the command, the rest its args (codexPrompt). A Claude UserPromptSubmit never reaches the
// guard (gsdt-setup registers it on UserPromptExpansion and PreToolUse(Skill) only).
import { readFileSync, readdirSync, realpathSync } from 'node:fs';
import { WIN } from './spawn.ts';
import path from 'node:path';
import { groupReview } from './group-review.ts';
import { chomp, confGet, findMain, flowPlanner, git, installCmd, isDir, isFile, openNo, planOpen, planReviewPast, REVIEW_LOGIN_HELP, REVIEW_SIGNED_OUT, reviewsProblem, toolkitRepo, validationPast, validationProblem, workflowFlag } from './common.ts';
import { automaticAudit } from './compact-audit.ts';
import { unmarkedDone } from './roadmap.ts';
import { cellsOf, inspectReview, openRow, reviewRequired } from './design-review.ts';
import { uiAgree, uiAgreeState, uiDesignState, uiExempt, uiGate, uiGates, uiLayoutState, uiPhaseScreens, uiStepCmd } from './ui.ts';
import { domainGate, exampleCoverage } from './domain.ts';
import { STACK_FILE, stackCarry, stackStep, stackWhat } from './stack.ts';
import { acceptStep } from './accept.ts';
import { REVIEW_PROVIDER_AMBIGUOUS, reviewerFor, sessionProvider } from './provider.ts';
import { rootInstructionProblem } from './instruction-files.ts';
import { writerProblem } from './writer-lock.ts';

export type GuardResult = { rc: number; stdout: string; stderr: string };
export type GuardOpts = {
  command?: string;
  args?: string;
  repo?: string;
  global?: boolean;
  /** the hook payload (read only when `command` is empty); a function is called lazily */
  stdin?: string | (() => string);
  env?: NodeJS.ProcessEnv;
  /** bash's $PWD */
  cwd?: string;
  /** asked by gsdt-flow-next, which only reads: who holds the worktree was asked by the command itself */
  reads?: boolean;
};

export const USAGE = 'usage: gsdt-worktree-guard [--global] [--command gsd-… --args "…" --repo <dir>]';

export type Parsed =
  | { kind: 'ok'; command: string; args: string; repo: string; global: boolean }
  | { kind: 'help' }
  | { kind: 'usage'; message: string };

/** The bash `while [ $# -gt 0 ]` loop, left to right (an early --help or error wins). */
export function parseArgs(argv: string[]): Parsed {
  let command = '';
  let args = '';
  let repo = '';
  let global = false;
  for (let i = 0; i < argv.length; ) {
    const a = argv[i] as string;
    switch (a) {
      case '--command':
      case '--args':
      case '--phase':
      case '--repo': {
        const v = argv[i + 1];
        if (v === undefined || v === '') return { kind: 'usage', message: `${a} needs a value` };
        if (a === '--command') command = v;
        else if (a === '--args') args = v;
        else if (a === '--phase') {
          // grep -q is line-based: any line that is a number passes
          if (!v.split('\n').some((l) => /^[0-9]+(\.[0-9]+)?$/.test(l))) return { kind: 'usage', message: '--phase needs a numeric phase' };
          args = args !== '' ? `${args} ${v}` : v;
        } else repo = v;
        i += 2;
        break;
      }
      case '--global':
        global = true;
        i += 1;
        break;
      case '-h':
      case '--help':
        return { kind: 'help' };
      default:
        return { kind: 'usage', message: `unknown option: ${a}` };
    }
  }
  return { kind: 'ok', command, args, repo, global };
}

/** bash `$(( 10#$int ))` — 64-bit wraparound included */
const toInt = (s: string): bigint => BigInt.asIntN(64, BigInt(s));

/** pnorm: strip leading zeros of the integer part, keep the ".fraction" */
function pnorm(s: string): string {
  const dot = s.indexOf('.');
  const int = dot < 0 ? s : s.slice(0, dot);
  return `${toInt(int)}${s.slice(int.length)}`;
}

const NUM = /^[0-9]+(\.[0-9]+)?$/;
const PHASE_BRANCH = /^phase-([0-9]+(?:\.[0-9]+)?)(?:-.*)?$/;
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
/** jq's `a // b`: b unless a is a truthy value */
const truthy = (v: unknown): boolean => v !== undefined && v !== null && v !== false;
/** not missing and not null (jq can index `null`, but not `false`) */
const truthy2 = (v: unknown): boolean => v !== undefined && v !== null;

type Payload = { ok: true; cmd: string; args: string; cwd: string; codex: boolean; preTool?: boolean } | { ok: false };

/**
 * A typed Codex prompt → the command and args the Claude path would give: the first word must be
 * `$name` or `/name` (leading blanks skipped); anything else (plain words, gsdt-start's launch
 * sentence, a skill named later in the text) is no command ('').
 */
export function codexPrompt(prompt: string): { cmd: string; args: string } {
  const m = /^[ \t\r\n]*[$/]([A-Za-z0-9_.:-]+)(?:[ \t\r\n]+([\s\S]*))?$/.exec(prompt);
  if (m === null) return { cmd: '', args: '' };
  return { cmd: m[1] as string, args: (m[2] ?? '').replace(/[ \t\r\n]+$/, '') };
}

/** jq semantics of the bash guard: type checks, `//` fallbacks, `$( )` drops trailing newlines. */
function readPayload(input: string): Payload {
  let p: unknown;
  try {
    p = JSON.parse(input);
  } catch {
    return { ok: false };
  }
  if (!isObject(p)) return { ok: false };
  if (p.hook_event_name === 'UserPromptSubmit' && !truthy(p.command_name) && !truthy2(p.tool_input)) {
    if (typeof p.prompt !== 'string') return { ok: false };
    const c = codexPrompt(p.prompt);
    const cwd = typeof p.cwd === 'string' ? p.cwd : '';
    return { ok: true, cmd: c.cmd, args: c.args, cwd: chomp(cwd), codex: true };
  }
  const ti = p.tool_input;
  // jq: the `.tool_input.skill` / `.tool_input.args` alternative is evaluated only when the
  // first one is null/false, and indexing a tool_input that is neither null nor an object is an error
  if ((!truthy(p.command_name) || !truthy(p.command_args)) && truthy2(ti) && !isObject(ti)) return { ok: false };
  const skill = isObject(ti) ? ti.skill : undefined; // jq: indexing a non-object errors, `//` swallows it
  const targs = isObject(ti) ? ti.args : undefined;
  const cmd = truthy(p.command_name) ? p.command_name : truthy(skill) ? skill : '';
  const args = truthy(p.command_args) ? p.command_args : truthy(targs) ? targs : '';
  if (typeof cmd !== 'string' || typeof args !== 'string') return { ok: false };
  const cwd = truthy(p.cwd) && typeof p.cwd === 'string' ? p.cwd : '';
  return { ok: true, cmd: chomp(cmd), args: chomp(args), cwd: chomp(cwd), codex: false, preTool: p.hook_event_name === 'PreToolUse' };
}

/** the phases doctor T027 reports: merged (no phase branch), every plan ran, ROADMAP row not ticked */
function mergedUnverified(dir: string, env: NodeJS.ProcessEnv): string[] {
  const pdir = `${dir}/.planning/phases`;
  let dirs: string[] = [];
  try {
    dirs = readdirSync(pdir).filter((d) => !d.startsWith('.') && isDir(`${pdir}/${d}`));
  } catch {
    return [];
  }
  let text = '';
  try {
    text = readFileSync(`${dir}/.planning/ROADMAP.md`, 'utf8');
  } catch {
    return [];
  }
  const refs = git(dir, ['for-each-ref', '--format=%(refname:short)', 'refs/heads/'], { env });
  if (refs.status !== 0) return [];
  const branches = refs.stdout.split('\n').filter((l) => l !== '');
  const plansOf = (d: string): string[] => {
    try {
      return readdirSync(`${pdir}/${d}`);
    } catch {
      return [];
    }
  };
  return unmarkedDone(text.replace(/\r\n/g, '\n'), dirs, plansOf, branches);
}

function branchOf(dir: string, env: NodeJS.ProcessEnv): string {
  const r = git(dir, ['rev-parse', '--abbrev-ref', 'HEAD'], { env });
  // `$(git … || echo unknown)`: an unborn HEAD prints "HEAD" and fails
  return chomp(r.status === 0 ? r.stdout : `${r.stdout}unknown\n`);
}

/** `cd "$dir" && cd "$sub" && pwd -P`, '' when a cd fails ("cd ''" stays) */
function physical(dir: string, sub: string): string {
  try {
    return realpathSync(path.resolve(dir, sub));
  } catch {
    return '';
  }
}

/** `gsd_base "$dir" 2>/dev/null || echo develop` */
function baseOrDevelop(dir: string, env: NodeJS.ProcessEnv): string {
  if (confGet(dir, 'base') !== '') return confGet(dir, 'base');
  const has = (b: string): boolean => git(dir, ['show-ref', '--verify', '--quiet', `refs/heads/${b}`], { env }).status === 0;
  if (has('develop')) return 'develop';
  if (has('main')) return 'main';
  const r = git(dir, ['branch', '--show-current'], { env });
  return chomp(r.status === 0 ? r.stdout : `${r.stdout}develop\n`);
}

/** bash glob `"$dir/.planning/phases/$prefix"-*`, sorted */
function phaseGlob(phases: string, prefix: string): string[] {
  let names: string[];
  try {
    names = readdirSync(phases);
  } catch {
    return [];
  }
  return names.filter((n) => n.startsWith(`${prefix}-`)).sort().map((n) => `${phases}/${n}`);
}

/** `cat file 2>/dev/null || echo unknown` inside `$( )` */
function installStatus(file: string): string {
  try {
    return chomp(readFileSync(file, 'utf8'));
  } catch {
    return 'unknown';
  }
}

/** The guard for already-parsed input (no GSD_SKIP_GUARD check: see guardArgv). */
export function guard(opts: GuardOpts): GuardResult {
  const env = opts.env ?? process.env;
  const GLOBAL = opts.global === true;
  const out: string[] = [];
  const done = (rc: number): GuardResult => ({ rc, stdout: '', stderr: out.join('') });
  // a typed Codex prompt: the skills it names are run as `$name` there (a path such as .planning/x or scripts/gsdt-x stays)
  let codex = false;
  let preTool = false;
  const sigil = (l: string): string => (codex ? l.replace(/(^|[\s(])\/(gsdt?-)/g, '$1$$$2') : l);
  const block = (...lines: string[]): GuardResult => {
    for (const l of lines) out.push(`${sigil(l)}\n`);
    return done(2);
  };
  const unreadable = (why: string): GuardResult => (GLOBAL ? done(0) : block(`BLOCKED: ${why}`));

  let cmd: string;
  let args: string;
  let payloadCwd = '';
  if ((opts.command ?? '') !== '') {
    cmd = (opts.command as string).replace(/^\//, '');
    args = opts.args ?? '';
  } else {
    const input = typeof opts.stdin === 'function' ? opts.stdin() : (opts.stdin ?? '');
    const p = readPayload(input);
    if (!p.ok) return unreadable('invalid Claude hook payload.');
    cmd = p.cmd.replace(/^\//, '');
    args = p.args;
    payloadCwd = p.cwd;
    codex = p.codex;
    preTool = !!p.preTool;
  }
  if (cmd.startsWith('gsd:')) cmd = `gsd-${cmd.slice(4)}`; // namespaced form of a GSD skill
  if (cmd.includes(':gsd-')) cmd = cmd.slice(cmd.indexOf(':') + 1); // a plugin's form: gsd-core:gsd-plan-phase
  if (cmd === 'gsdt-flow' || cmd === 'gsdw-flow') cmd = 'gsd-flow'; // this toolkit's flow skill (gsdw-: before 0.8.0)
  const shown = cmd === 'gsd-flow' ? 'gsdt-flow' : cmd; // user-visible name: the skill is /gsdt-flow, there is no /gsd-flow
  if (!cmd.startsWith('gsd-')) return done(0); // not a GSD command → allow

  // The phase is the first word that is only a number: a number inside a path
  // or a name (--files src/v2/a.ts, --prd docs/r3.md) is not a phase.
  let N = '';
  for (const w of args.split(/[ \t\n\v\f\r]+/)) {
    const t = w.replace(/^--phase=/, '');
    if (NUM.test(t)) {
      N = t;
      break;
    }
  }

  const pick = (v: string | undefined): string => (v !== undefined && v !== '' ? v : '');
  // a Codex payload's cwd wins over a CLAUDE_PROJECT_DIR the Codex process may have inherited
  let dir = pick(opts.repo) || (codex ? payloadCwd : '') || pick(env.CLAUDE_PROJECT_DIR) || payloadCwd || opts.cwd || process.cwd();
  const top = git(dir, ['rev-parse', '--show-toplevel'], { env });
  if (top.status === 0) dir = chomp(top.stdout);
  let branch = branchOf(dir, env);
  // Nested workers inherit phase identity only from a containing checkout in
  // the same Git repository. A branch name alone never bypasses the guard.
  if (branch.startsWith('agent-') || branch.startsWith('worktree-agent-')) {
    const wc = git(dir, ['rev-parse', '--git-common-dir'], { env });
    const workerCommon = physical(dir, wc.status === 0 ? chomp(wc.stdout) : '');
    const tl = git(dir, ['rev-parse', '--show-toplevel'], { env });
    let parent = path.dirname(tl.status === 0 ? chomp(tl.stdout) : dir);
    while (parent !== '/' && !(WIN && path.dirname(parent) === parent)) {
      const pb = git(parent, ['branch', '--show-current'], { env });
      const parentBranch = pb.status === 0 ? chomp(pb.stdout) : '';
      if (parentBranch.startsWith('phase-')) {
        const pc = git(parent, ['rev-parse', '--git-common-dir'], { env });
        const parentCommon = physical(parent, chomp(pc.stdout));
        if (workerCommon === parentCommon) branch = parentBranch;
        break;
      }
      parent = path.dirname(parent);
    }
  }
  const BASE = baseOrDevelop(dir, env);
  const hasConf = toolkitRepo(dir);

  // Rule 0 — the plan is started by gsdt-init, never by the bare skill
  if ((cmd === 'gsd-new-project' || cmd === 'gsd-ingest-docs') && !hasConf) {
    return block(
      `BLOCKED: /${shown} needs the gsd-toolkit setup first — this repo has no .gsd.conf${isFile(`${dir}/.gsd.conf`) ? ' with GSD settings (only tracker keys)' : ''}.`,
      `Run gsdt-init in a terminal in this repo instead: it installs the toolkit's files, then opens a session that runs /${shown}. (Or GSD_SKIP_GUARD=1 if the user asked to skip it.)`,
    );
  }
  const requiresTdd = cmd === 'gsd-plan-phase' || cmd === 'gsd-execute-phase';
  // Older phase worktrees may predate toolkit setup in the main checkout.
  const policyMain = !hasConf && requiresTdd && top.status === 0 ? findMain(dir, env) : undefined;
  const managed = hasConf || (policyMain !== undefined && policyMain !== '' && toolkitRepo(policyMain));
  if (GLOBAL && !managed) return done(0);

  // Per-phase ("feature work") commands
  const FEATURE = ' gsd-flow gsd-review gsd-discuss-phase gsd-plan-phase gsd-execute-phase gsd-ui-phase gsd-mvp-phase gsd-spec-phase gsd-ai-integration-phase gsd-verify-work gsd-secure-phase gsd-validate-phase gsd-code-review gsd-add-tests gsd-extract-learnings gsd-ui-review gsd-eval-review ';
  if (managed && (FEATURE.includes(` ${cmd} `) || ['gsd-new-project', 'gsd-ingest-docs', 'gsd-phase', 'gsd-complete-milestone'].includes(cmd))) {
    const problem = rootInstructionProblem(dir, policyMain);
    if (problem) return block(`BLOCKED: ${problem}`);
  }

  // The upstream milestone skill archives files. Scan them while still active.
  if (cmd === 'gsd-complete-milestone' && hasConf && branch === BASE && top.status === 0) {
    const report = automaticAudit(dir, 'milestone');
    const stdout = preTool
      ? JSON.stringify({hookSpecificOutput: {hookEventName: 'PreToolUse', additionalContext: report}}) + '\n'
      : report;
    return {rc: 0, stdout, stderr: ''};
  }

  // Rule 0b — GSD skills that clash with one-phase-per-worktree (set-up repos)
  if (hasConf) {
    const clash = (why: string, instead: string): GuardResult =>
      block(`BLOCKED: /${shown} does not work with gsd-toolkit — ${why}.`, `Instead: ${instead}   (or GSD_SKIP_GUARD=1 if the user asked for it anyway)`);
    const sp = ` ${args} `;
    const addClaim = (): GuardResult =>
      clash('its claim is not pushed, so two sessions can take the same number, and it leaves out the ROADMAP rows', 'gsdt-start -n "<desc>"');
    switch (cmd) {
      case 'gsd-autonomous':
        return clash('it runs every phase in this one checkout and skips the review, validate and secure gates', 'gsdt-start -n "<desc>" (or -p <N>) per phase, then /gsdt-flow in that phase\'s worktree');
      case 'gsd-manager':
        return clash('it runs several phases as background agents in one checkout, and two writers in one checkout are not safe', 'gsdt-list to see every phase, gsdt-start per phase (each gets its own worktree and session)');
      case 'gsd-workspace':
      case 'gsd-workstreams':
        return clash("it is GSD's own isolation (its own worktrees and .planning/), which fights the toolkit's", 'gsdt-start -n "<desc>" — one worktree per phase, phases run in parallel');
      case 'gsd-phase':
        // --remove/--insert win over --edit: "--remove 3 --edit" still removes
        if (sp.includes(' --remove '))
          return clash('--remove renumbers every later phase, and a phase already started keeps a worktree and branch with its old number', `check gsdt-list first; only when no later phase is in flight, run it on ${BASE} with GSD_SKIP_GUARD=1`);
        if (sp.includes(' --insert ')) return clash('its claim is not pushed, so two sessions can take the same number, and it leaves out the ROADMAP rows', 'gsdt-start --insert <N> "<desc>"');
        if (!sp.includes(' --edit ')) return addClaim();
        break;
    }
  }

  // Rule 1 — /gsd-phase only on the base branch
  if (cmd === 'gsd-phase') {
    if (branch === BASE) return done(0);
    return block(`BLOCKED: /gsd-phase must run on '${BASE}' (main checkout), not '${branch}'.`, `ROADMAP.md changes go through ${BASE}. See .gsd/INSTRUCTIONS.md.`);
  }

  if (!opts.reads && managed && FEATURE.includes(` ${cmd} `) && branch.startsWith('phase-') && top.status === 0) {
    const busy = writerProblem(dir, env);
    if (busy !== '') return block(`BLOCKED: ${busy}.`);
  }
  if (!FEATURE.includes(` ${cmd} `)) return done(0); // progress, help, map-codebase, resume-work, … allowed anywhere

  // /gsd-verify-work for a phase already merged (worktree and branch gone, every plan ran, row not ticked:
  // doctor T027) runs on the base branch — that is where its tick has to land
  if (branch === BASE && cmd === 'gsd-verify-work' && N !== '' && mergedUnverified(dir, env).some((n) => pnorm(n) === pnorm(N))) return done(0);

  if (branch === BASE) {
    return block(
      `BLOCKED: /${shown} is feature work — run it in the phase worktree, not on ${BASE}.`,
      `Create/open it with: gsdt-start -p ${N || '<N>'}  (then open a session in phase-${N || '<N>'}-*). See .gsd/INSTRUCTIONS.md.`,
    );
  }

  const bn = PHASE_BRANCH.exec(branch)?.[1] ?? '';
  if (N === '') {
    N = bn;
    if (N === '') return block(`BLOCKED: /${shown} requires a phase number and matching phase worktree.`);
  }
  if (branch.startsWith('phase-')) {
    if (bn === '' || pnorm(bn) !== pnorm(N)) return block(`BLOCKED: you're in '${branch}', but /${shown} targets phase ${N}. Switch to the phase-${N}-* worktree.`);
  } else {
    return block(`BLOCKED: /${shown} targets phase ${N} but '${branch}' isn't a phase-${N}-* worktree. See .gsd/INSTRUCTIONS.md.`);
  }

  // Rule 3 — execute-phase needs deps installed (only for repos with an install step)
  if (cmd === 'gsd-execute-phase' && installCmd(dir) !== '') {
    const s = installStatus(`${dir}/.gsd-install.status`);
    if (s === 'fail') return block(`BLOCKED: dependency install FAILED — see ${dir}/.gsd-install.log, then install manually.`);
    if (s === 'running') return block(`BLOCKED: dependencies still installing. Log: ${dir}/.gsd-install.log`);
    if (s !== 'ok' && !isDir(`${dir}/node_modules`)) {
      return block(`BLOCKED: dependency installation is not complete (status: ${s}). Run '${chomp(installCmd(dir))}' successfully and record ok in .gsd-install.status.`);
    }
  }

  // Rules 4 and 5 — opt-in artifact gates. Policy is read from the MAIN
  // checkout's .gsd.conf, not the worktree's copy, so turning it on takes
  // effect for worktrees branched before the key existed.
  const main = policyMain ?? findMain(dir, env);
  const FLOW_STRICT = confGet(main, 'flow') === 'strict';
  const UI_STRICT = uiGates(dir, env) === 'strict';
  // GSD plans and executes using the phase checkout's config. This requirement
  // applies independently of the optional artifact gates.
  const checkTdd = (): GuardResult => requiresTdd && managed && workflowFlag(dir, 'tdd_mode') !== 'true'
    ? block(
      `BLOCKED: /${shown} ${N} requires workflow.tdd_mode: true in the phase worktree's .planning/config.json.`,
      'Set workflow.tdd_mode to the JSON boolean true in that worktree, then rerun. (Use GSD_SKIP_GUARD=1 only if the user asked to bypass the guard.)',
    )
    : done(0);
  // what the owner put off until a later group is held in every project with screen gates, not only a strict one: it is their word
  const HOLDS = cmd === 'gsd-execute-phase' && uiGates(dir, env) !== 'off';
  if (!FLOW_STRICT && !UI_STRICT && !HOLDS) return checkTdd();
  // The phase dir may be padded (08-, 02.1-) or not (7.1-); artifacts inside it
  // carry the dir's own prefix, so P is taken from the dir that exists.
  const nn = pnorm(N);
  const dot = nn.indexOf('.');
  const int = dot < 0 ? nn : nn.slice(0, dot);
  let P = `${int.padStart(2, '0')}${nn.slice(int.length)}`;
  let pdir = '';
  const phases = `${dir}/.planning/phases`;
  for (const d of [...phaseGlob(phases, P), ...phaseGlob(phases, nn)]) {
    if (isDir(d)) {
      pdir = d;
      P = path.basename(d);
      P = P.slice(0, P.indexOf('-'));
      break;
    }
  }
  const need = (suffix: string, step: string, run: string): GuardResult | null => {
    if (pdir !== '' && isFile(`${pdir}/${P}-${suffix}`)) return null;
    return block(`BLOCKED (flow = strict): /${shown} ${N} needs ${P}-${suffix} — ${step} has not been done.`, `Run: ${run}   (or GSD_SKIP_GUARD=1 if the user asked to skip it)`);
  };
  const uiBlock = (what: string, fix: string): GuardResult =>
    block(`BLOCKED (ui_gates = strict): /${shown} ${N} needs ${what}.`, `Run: ${fix}   (or GSD_SKIP_GUARD=1 if the user asked to skip it)`);
  if (HOLDS && pdir !== '' && reviewRequired(pdir, P)) {
    const { held, open } = inspectReview(dir, pdir, P, 'validate'), due = open.filter((r) => !openRow(r)).map((r) => cellsOf(r)[0]);
    const stop = (why: string, fix: string): GuardResult => block(`BLOCKED (mend before group): /${shown} ${N} — ${why}.`, `Run: ${fix}   (or GSD_SKIP_GUARD=1 if the user asked to skip it)`);
    if (due.length > 0) return stop(`the user wants ${due.join(', ')} mended before that group is built, and its turn is now or past`, `gsdt-flow-next ${N}`);
    // one wave at a time, and only one whose plans all come before that group. gsd-core takes the first --wave
    if (held !== null && !(Number(/(?:^|\s)--wave\s+([^\s-]\S*)/.exec(args)?.[1]) <= held.wave)) {
      return stop(`the user wants ${held.ids.join(', ')} mended before group ${held.group} is built. Until then only the waves before it, one at a time`, `/gsd-execute-phase ${N} --wave ${held.wave}`);
    }
  }
  if (!FLOW_STRICT && !UI_STRICT) return checkTdd();
  if (UI_STRICT) {
    if (pdir && ['gsd-ui-phase', 'gsd-plan-phase', 'gsd-execute-phase'].includes(cmd) && reviewRequired(pdir, P)) {
      const review = inspectReview(dir, pdir, P, 'validate');
      const issue = review.problem;
      // DESIGN.md changed by the build is compared after it: neither the build nor a gap plan waits
      // the turn of a finding that waited for its group: the planner has it (gsdt-ui agree --review-no), so the planner may run
      const planners = cmd === 'gsd-plan-phase' && review.finding && !review.open.some(openRow) && openNo(pdir, P).length > 0;
      if (issue && !planners && !(review.late === 'design' && cmd !== 'gsd-ui-phase')) return uiBlock(issue, uiStepCmd('design-validate', N));
    }
    if (cmd === 'gsd-ui-phase') {
      if (uiDesignState(dir) !== 'ok') return uiBlock('a filled .planning/design/DESIGN.md (the design system, from a style the user chose)', 'gsdt-ui design, then fill it with the user');
      const ls = pdir !== '' ? uiLayoutState(dir, pdir, P) : '';
      if (ls !== 'ok' && ls !== 'skip') return uiBlock(`${P}-LAYOUT.md with the user, the jobs, a chosen sketch and pages`, `gsdt-ui layout ${N}; take user: from the personas, agree ## Tasks with the user; /gsd-sketch; then fill sketch: and pages:`);
    } else if (cmd === 'gsd-verify-work' && pdir !== '' && uiPhaseScreens(pdir, P) && !uiExempt(dir, pdir, P, env)) {
      // The user is asked to try the pages only after the machine checked them
      // and the agent looked at the pictures. The user's own yes (ui-approve) comes later.
      const gate = uiGate(dir, pdir, P, '', env);
      const step = gate.slice(0, gate.includes('|') ? gate.indexOf('|') : undefined);
      if (step === 'ui-check' || step === 'ui-look' || step === 'ux-audit') return uiBlock(`the pages checked first — ${gate.slice(gate.lastIndexOf('|') + 1)}`, uiStepCmd(step, N));
    } else if (cmd === 'gsd-ui-review') {
      // Check and look precede review. Owner approval follows review. A phase
      // whose UI review is already on the base branch predates these steps.
      if (pdir === '') return uiBlock('a phase folder with the UI check of the built pages', `gsdt-ui check ${N}`);
      if (!uiExempt(dir, pdir, P, env)) {
        const gate = uiGate(dir, pdir, P, '', env);
        const step = gate.slice(0, gate.includes('|') ? gate.indexOf('|') : undefined);
        if (step === 'ui-check' || step === 'ui-look' || step === 'ux-audit') {
          return uiBlock(`the UI steps before it — ${gate.slice(gate.lastIndexOf('|') + 1)}`, uiStepCmd(step, N));
        }
      }
    }
  }
  if (!FLOW_STRICT) return checkTdd();
  // A requirements draft waits (its gap review or the owner's yes): discuss and plan
  // come after it. domainGate (src/domain.ts) is the one answer.
  const draftWaits = (): GuardResult | null => {
    if (pdir === '') return null;
    const dg = domainGate(dir, pdir, P, env);
    if (dg.step !== 'gap-review' && dg.step !== 'approve') return null;
    return block(
      `BLOCKED (flow = strict): /${shown} ${N} comes after the requirements — ${dg.step} is open: ${dg.why}.`,
      `Run: gsdt-flow-next ${N} and do the ${dg.step} step first (the gsdt-domain skill)   (or GSD_SKIP_GUARD=1 if the user asked to skip it)`,
    );
  };
  // The Foundation phase's stack is the owner's choice: discuss, plan and execute come after it.
  // stackStep (src/stack.ts) is the one answer.
  const stackWaits = (): GuardResult | null => {
    const ss = stackStep(dir, pdir, N, main);
    if (!ss.open) return null;
    return block(
      `BLOCKED (flow = strict): /${shown} ${N} comes after the owner's choice of the tech stack — ${STACK_FILE} is ${stackWhat(ss.state)}.`,
      `Run: gsdt-flow-next ${N} and do the stack step first (the gsdt-stack skill; gsdt-stack approve only after the owner's yes)   (or GSD_SKIP_GUARD=1 if the user asked to skip it)`,
    );
  };
  // The current UI-SPEC must be covered by the owner's agreement.
  const screensWait = (existingOnly = false): GuardResult | null => {
    if (pdir === '') return null;
    const ua = uiAgree(dir, pdir, P, existingOnly);
    if (!ua.open) return null;
    if (ua.state === 'deviation') {
      return block(
        `BLOCKED (flow = strict): /${shown} ${N} — ${ua.why}.`,
        `Run: gsdt-flow-next ${N} and resolve the UI agreement step before proceeding`,
      );
    }
    // a recorded "screens: yes" with no UI-SPEC yet: the spec comes first, then the yes
    if (ua.state === 'nospec') {
      return block(
        `BLOCKED (flow = strict): /${shown} ${N} comes after the user's yes to the screens — ${ua.why}.`,
        `Run: gsdt-flow-next ${N} and do the steps it names first (design-system and layout when open, then /gsd-ui-phase ${N}, then ui-agree)   (or GSD_SKIP_GUARD=1 if the user asked to skip it)`,
      );
    }
    const instruction = ua.state === 'changed'
      ? 'show the user what changed and record their authorization with gsdt-ui agree'
      : 'show the user the screens; only after the yes: gsdt-ui agree';
    return block(
      `BLOCKED (flow = strict): /${shown} ${N} comes after the user's yes to the screens — ui-agree is open: ${ua.why}.`,
      `Run: gsdt-flow-next ${N} and do the ui-agree step first (${instruction} ${N} --by "<who: their words>")   (or GSD_SKIP_GUARD=1 if the user asked to skip it)`,
    );
  };
  // The approved stack reaches CONTEXT.md before the plan (stackCarry, src/stack.ts): the plan only, never discuss.
  const stackContextWaits = (): GuardResult | null => {
    const sc = stackCarry(dir, pdir, N, P, main);
    if (!sc.open) return null;
    return block(
      `BLOCKED (flow = strict): /${shown} ${N} comes after the owner's approved stack is in ${P}-CONTEXT.md — ${sc.why}.`,
      `Run: gsdt-flow-next ${N} and do the stack-context step first (write "${sc.line}" into ${P}-CONTEXT.md, then the parts of ${STACK_FILE} as locked decisions, replacing an older stack line and parts)   (or GSD_SKIP_GUARD=1 if the user asked to skip it)`,
    );
  };
  let r: GuardResult | null;
  switch (cmd) {
    case 'gsd-discuss-phase': {
      if ((r = draftWaits())) return r;
      if ((r = stackWaits())) return r;
      break;
    }
    case 'gsd-plan-phase': {
      const sp = ` ${args} `;
      const prd = sp.includes(' --prd ') || sp.includes(' --prd=');
      if (!prd && (r = draftWaits())) return r;
      if ((r = stackWaits())) return r;
      if (!prd && (r = need('CONTEXT.md', 'discuss-phase', `/gsd-discuss-phase ${N}`))) return r;
      if ((r = stackContextWaits())) return r;
      // what a plan changes in the agreed screens is asked after the replan; the build waits for it (gsd-execute-phase)
      if (!(pdir !== '' && uiAgreeState(dir, pdir, P) === 'ok' && uiAgree(dir, pdir, P).state === 'deviation') && (r = screensWait())) return r;
      break;
    }
    case 'gsd-review': {
      if (reviewerFor(main, sessionProvider(env)).reviewer === '') return block(`BLOCKED: ${REVIEW_PROVIDER_AMBIGUOUS}`);
      break;
    }
    case 'gsd-execute-phase': {
      if ((r = screensWait(true))) return r;
      if (` ${args} `.includes(' --gaps-only ')) break;
      if ((r = stackWaits())) return r;
      // a phase in groups is reviewed round by round (/gsd-review would write over the good ones), and replanned by gsdt-plan, which made its groups
      const rounds = pdir !== '' && groupReview(pdir, P)?.begun === false, ours = rounds || flowPlanner(dir, main) === 'gsdt';
      if ((r = need('REVIEWS.md', 'the cross-AI plan review', `${rounds ? `gsdt-flow-next ${N}` : `/gsd-review --phase ${N}`}  then  ${ours ? `gsdt-plan ${N} --replan` : `/gsd-plan-phase ${N} --reviews`}`))) return r;
      const rp = reviewerFor(main, sessionProvider(env)).reviewer || confGet(main, 'review_provider');
      // a phase past the review (planReviewPast: a plan ran, or the replan happened) keeps the old
      // answer for a file with no reviewer section
      const why = reviewsProblem(`${pdir}/${P}-REVIEWS.md`, rp, planReviewPast(dir, pdir, P));
      if (why !== null) {
        return block(
          `BLOCKED (flow = strict): /${shown} ${N} needs a usable ${P}-REVIEWS.md — ${why}.`,
          why.endsWith(REVIEW_SIGNED_OUT) ? REVIEW_LOGIN_HELP : rounds ? `Keep the parts that are good. gsdt-flow-next ${N} names the rounds and how to do one again   (or GSD_SKIP_GUARD=1 if the user asked to skip it)` : `Open it first: a rerun costs a full review. If the reviewer really failed, delete it and run: /gsd-review --phase ${N}  then  ${ours ? `gsdt-plan ${N} --replan` : `/gsd-plan-phase ${N} --reviews`}   (Codex usage limit: gsdt-codex-wait --wait-only first, as a background job; or GSD_SKIP_GUARD=1 if the user asked to skip it)`,
        );
      }
      const left = pdir === '' ? [] : planOpen(pdir, P);
      if (left.length > 0) {
        return block(
          `BLOCKED (flow = strict): /${shown} ${N} comes after the plan is ready — ${left[0]?.file} still says what is open: ${left.map((x) => x.text).join(' | ')}`,
          `Run: ${ours ? `gsdt-plan ${N} --replan` : `/gsd-plan-phase ${N} --reviews`}   (or GSD_SKIP_GUARD=1 if the user asked to skip it)`,
        );
      }
      // Before the build, each worked example is named in a plan and explicit plan outcomes
      // agree with the SPEC. Once a plan has a SUMMARY, report contradictions without blocking.
      if (pdir !== '') {
        const ex = exampleCoverage(dir, pdir, P);
        if (!ex.executed && ex.noPlan.length > 0) {
          return block(
            `BLOCKED (flow = strict): /${shown} ${N} comes after every worked example of ${P}-SPEC.md is named in a plan — no plan names ${ex.noPlan.join(', ')}.`,
            `Run: gsdt-reqs examples ${N}, then name each in the plan that builds it, with the outcome it expects and the test that will prove it (/gsd-plan-phase ${N} or edit the plan)   (or GSD_SKIP_GUARD=1 if the user asked to skip it)`,
          );
        }
        if (!ex.executed && ex.planMismatches.length > 0) {
          return block(
            `BLOCKED (flow = strict): /${shown} ${N} comes after the plans agree with the worked example outcomes in ${P}-SPEC.md.`,
            ...ex.planMismatches,
            `Run: gsdt-reqs examples ${N}, then align the plan outcomes with the SPEC (/gsd-plan-phase ${N} or edit the plan)   (or GSD_SKIP_GUARD=1 if the user asked to skip it)`,
          );
        }
      }
      break;
    }
    case 'gsd-verify-work': {
      // The owner test comes before the user is asked to try the pages: acceptStep (src/accept.ts)
      // is the one answer; its unclear lines are what verify-work asks.
      if (pdir === '') break;
      const as = acceptStep(dir, pdir, P, main, env);
      if (as.open) {
        return block(
          `BLOCKED (flow = strict): /${shown} ${N} comes after the owner test — the acceptance step is ${as.state}: ${as.why}.`,
          `Run: gsdt-flow-next ${N} and do the acceptance step first (gsdt-accept run ${N}; a fail the owner accepts: gsdt-accept overrule ${N} <A-id> --by "<who>: <why>", only after their yes)   (or GSD_SKIP_GUARD=1 if the user asked to skip it)`,
        );
      }
      break;
    }
    case 'gsd-secure-phase': {
      if ((r = need('REVIEW.md', 'the code review', `/gsd-code-review ${N}`))) return r;
      if (isFile(`${pdir}/${P}-UI-SPEC.md`) && (r = need('UI-REVIEW.md', 'ui-review (this phase has screens)', `/gsd-ui-review ${N}`))) return r;
      const why = validationProblem(pdir, P, dir, validationPast(pdir, P));
      if (why !== null) return block(`BLOCKED (flow = strict): /${shown} ${N} needs the test audit — ${why}.`, `Run: /gsd-validate-phase ${N}   (or GSD_SKIP_GUARD=1 if the user asked to skip it)`);
      break;
    }
  }
  return checkTdd();
}

/** The whole command: GSD_SKIP_GUARD, argv, then the guard. */
export function guardArgv(argv: string[], io: { stdin?: string | (() => string); env?: NodeJS.ProcessEnv; cwd?: string; reads?: boolean } = {}): GuardResult {
  const env = io.env ?? process.env;
  if (env.GSD_SKIP_GUARD === '1') return { rc: 0, stdout: '', stderr: '' };
  const p = parseArgs(argv);
  if (p.kind === 'help') return { rc: 0, stdout: `${USAGE}\n`, stderr: '' };
  if (p.kind === 'usage') return { rc: 64, stdout: '', stderr: `${p.message}\n` };
  return guard({ command: p.command, args: p.args, repo: p.repo, global: p.global, stdin: io.stdin, env, cwd: io.cwd, reads: io.reads });
}
