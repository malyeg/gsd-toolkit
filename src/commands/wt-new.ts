// gsdt-wt-new — create the worktree for a GSD phase (or a gsdt-batch batch) in
// ONE step. Port of the bash bin/gsdt-wt-new (kept as the parity oracle in
// tests/fixtures/p6-old-bins/). Output, exit codes and the files it writes are the
// same; the background install is a detached child, as the subshell was.
import { branchInstructionProblem, incomingInstructionProblem, legacyInstructionProblem } from '../instruction-files.ts';
import { SH, spawnX as spawn } from '../spawn.ts';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  acquireLock,
  base,
  baseLag,
  baseStart,
  baserefEnsure,
  chomp,
  excludeLocal,
  findMain,
  git,
  GsdExit,
  installCmd,
  isDir,
  isFile,
  lf,
  phaseBranch,
  wtdir,
} from '../common.ts';
import { copyLocalFiles } from '../local-files.ts';
import { titleSlug } from '../roadmap.ts';
import { startTakes } from '../writer-lock.ts';
import { err, inherit, out } from '../stdio.ts';

const HELP = `gsdt-wt-new — create the worktree for a GSD phase in ONE step.

Naming convention: branch + worktree dir = phase-<N>-<slug>, where <N> is the
phase number. This binds a phase to exactly one worktree, which the guard
(gsdt-worktree-guard) uses to keep per-phase commands in the right place.

Usage (from inside the target repo, typically its main checkout):
  gsdt-wt-new [slug] [--phase <N>] [--no-install|--install]
  gsdt-wt-new --batch batch-<date>-<slug> [--no-install|--install]

  --batch makes the worktree of a quick-task batch instead (gsdt-batch runs
  it): branch + dir = the name given, off the base branch. No phase, no
  ROADMAP.md. Reused when the branch exists, like a phase's.

  - <N>  is auto-detected: the phase added by the latest claim commit, else
         the highest-numbered phase in .planning/ROADMAP.md. Pass --phase <N>
         to target an already-claimed phase explicitly (what gsdt-start does);
         it must exist in ROADMAP.md.
  - <slug> defaults to a slugified phase title; pass one to override.
  - The dependency install (from .gsd.conf \`install\`, else lockfile
    detection) runs in the BACKGROUND by default (log:
    <worktree>/.gsd-install.log, status: .gsd-install.status). --install
    runs it in the foreground; --no-install skips it.
  - Idempotent per phase: if a phase-<N>-* branch already exists, its
    worktree is reused (re-attached if it was removed) instead of failing.
    PR branches (*-pr) are never treated as the feature branch.
  - A new branch starts from the base branch, or from origin's copy of it
    when the local one is only behind it (as last fetched: gsdt-start
    fetches first, this command does not).

Repo settings (base branch, worktree dir, install cmd): .gsd.conf, see
gsdt-bootstrap-repo. The old per-repo copy of this logic
(scripts/gsdt-new-worktree-feature.sh) is now a shim that delegates here.
`;

/** bash `exit N` after the output so far */
class Stop extends Error {
  code: number;
  constructor(code: number) {
    super(`exit ${code}`);
    this.code = code;
  }
}
const fail = (msg: string): never => {
  err(`${msg}\n`);
  throw new Stop(1);
};

/** grep -E on a string that came through printf '%s': true when any line matches */
export const grepq = (re: RegExp, s: string): boolean => s.split('\n').some((l) => re.test(l));

/** `sed 's/\./\\./g'` on a phase number — the rest stays an ERE, like in bash; null when grep would reject it */
export function phaseHeadingRe(n: string, suffix = ''): RegExp | null {
  try {
    return new RegExp(`^### Phase ${n.replace(/\./g, '\\.')}:${suffix}`);
  } catch {
    return null;
  }
}

/** `sort -t. -k1,1n -k2,2n | tail -1` over bare phase numbers (11, 11.2, 02.1) */
export function highestPhase(nums: string[]): string {
  const key = (s: string): [bigint, bigint] => {
    const [a, b] = s.split('.');
    return [BigInt(a || '0'), BigInt(b || '0')];
  };
  const sorted = [...nums].sort((x, y) => {
    const [x1, x2] = key(x);
    const [y1, y2] = key(y);
    if (x1 !== y1) return x1 < y1 ? -1 : 1;
    if (x2 !== y2) return x2 < y2 ? -1 : 1;
    return x < y ? -1 : x > y ? 1 : 0; // sort's last-resort whole-line comparison
  });
  return sorted[sorted.length - 1] ?? '';
}

/** ROADMAP.md where new work starts (`start` from baseStart): origin's committed copy, else the main checkout's file. */
export function roadmapAt(main: string, start: string, baseBranch: string): string {
  if (start !== baseBranch) {
    const r = git(main, ['show', `refs/remotes/${start}:.planning/ROADMAP.md`]);
    if (r.status === 0) return lf(r.stdout);
  }
  return lf(readFileSync(`${main}/.planning/ROADMAP.md`, 'utf8'));
}

/** The worktree git lists for a branch ('' when none) — the awk over `worktree list --porcelain`. */
export function worktreeOf(main: string, branch: string): string {
  const want = `branch refs/heads/${branch}`;
  let w = '';
  for (const l of git(main, ['worktree', 'list', '--porcelain']).stdout.split('\n')) {
    if (l.startsWith('worktree ')) w = l.slice(9);
    if (l === want) return w;
  }
  return '';
}

export function main(argv: string[]): number {
  try {
    return run(argv);
  } catch (e) {
    if (e instanceof Stop) return e.code;
    if (e instanceof GsdExit) {
      err(e.message);
      return e.code;
    }
    throw e;
  }
}

function run(argv: string[]): number {
  let installMode: 'background' | 'foreground' | 'none' = 'background';
  let slug = '';
  let phase = '';
  let batch = '';
  for (let i = 0; i < argv.length; ) {
    const a = argv[i] as string;
    if (a === '-h' || a === '--help') {
      // bash had no --help: "-h" was an unknown flag. The header comment is the help; print it for these.
      out(HELP);
      return 0;
    }
    if (a === '--no-install') {
      installMode = 'none';
      i++;
    } else if (a === '--install') {
      installMode = 'foreground';
      i++;
    } else if (a === '--background') {
      installMode = 'background';
      i++;
    } else if (a === '--phase') {
      if (argv.length - i < 2) fail('error: --phase needs a value');
      phase = argv[i + 1] as string;
      i += 2;
    } else if (a === '--batch') {
      if (argv.length - i < 2) fail('error: --batch needs a name');
      const v = argv[i + 1] as string;
      if (!grepq(/^batch-[a-z0-9][a-z0-9.-]*$/, v)) fail(`error: --batch needs a batch-<date>-<slug> name (a-z, 0-9, ., -), got '${v}'`);
      batch = v;
      i += 2;
    } else if (a.startsWith('-')) {
      fail(`unknown flag: ${a}`);
    } else {
      slug = a;
      i++;
    }
  }

  const MAIN = findMain('.');
  const instructionProblem = legacyInstructionProblem('.', MAIN);
  if (instructionProblem) fail(instructionProblem);
  if (MAIN === '') fail('error: not inside a git repository');
  // The existing-branch check below and `git worktree add` must not interleave
  // with another run for the same phase. Re-entrant: gsdt-start already holds it.
  if (!acquireLock(MAIN)) return 1;
  const BASE = base(MAIN);
  const START = baseStart(MAIN, BASE);
  const WTDIR = wtdir(MAIN);
  const INSTALL_CMD = installCmd(MAIN);
  if (INSTALL_CMD === '') installMode = 'none';

  let N = '';
  let NAME: string;
  let WHAT: string;
  let EXISTING = '';
  if (batch !== '') {
    // A batch: no phase, no ROADMAP. The rest (reuse, local config, baseRef, install) is the same as for a phase.
    NAME = batch;
    WHAT = 'batch';
    if (git(MAIN, ['show-ref', '--verify', '--quiet', `refs/heads/${NAME}`]).status === 0) EXISTING = NAME;
  } else {
    const ROADMAP = `${MAIN}/.planning/ROADMAP.md`;
    if (!isFile(ROADMAP)) fail(`error: ${ROADMAP} not found (is GSD initialized?)`);
    const text = roadmapAt(MAIN, START, BASE).split('\n');
    const lines = (): string[] => text;
    // Phase number: --phase wins; else the one added in the latest commit (the claim), else the highest in ROADMAP.md.
    if (phase !== '') {
      N = phase;
      const re = phaseHeadingRe(N);
      const known = (ls: string[]): boolean => re !== null && ls.some((l) => re.test(l));
      // a phase that already has its branch may be only in the main checkout's own copy
      if (!known(lines()) && !(phaseBranch(MAIN, N) !== '' && known(lf(readFileSync(ROADMAP, 'utf8')).split('\n')))) {
        fail(`error: phase ${N} not found in ${START === BASE ? ROADMAP : `${START}:.planning/ROADMAP.md`}`);
      }
    } else {
      const shown = git(MAIN, ['show', START === BASE ? 'HEAD' : START, '--', '.planning/ROADMAP.md']);
      const added = (shown.status === 0 ? shown.stdout : '').split('\n').filter((l) => /^\+### Phase [0-9]+(\.[0-9]+)?:/.test(l));
      const last = added[added.length - 1];
      if (last !== undefined) N = (/^\+### Phase ([0-9]+(?:\.[0-9]+)?):/.exec(last) as RegExpExecArray)[1] as string;
      if (N === '') {
        const nums = lines()
          .filter((l) => /^### Phase [0-9]+(\.[0-9]+)?:/.test(l))
          .map((l) => (/^### Phase ([0-9]+(?:\.[0-9]+)?):/.exec(l) as RegExpExecArray)[1] as string);
        N = highestPhase(nums);
      }
      if (N === '') fail('error: no phase found in ROADMAP.md — claim one first (gsdt-start)');
    }
    // Slug: from arg, else slugify the phase title.
    if (slug === '') {
      const re = phaseHeadingRe(N);
      const line = re === null ? undefined : lines().find((l) => re.test(l));
      const title = line === undefined || re === null ? '' : line.replace(new RegExp(`${re.source}[ \\t\\n\\r\\f\\v]*`), '');
      slug = titleSlug(title);
      if (slug === '') slug = 'feature';
    }
    NAME = `phase-${N}-${slug}`;
    WHAT = `phase ${N}`;
    // Idempotent per phase: reuse any existing phase-<N>-* branch (whatever its slug), and its worktree if still
    // attached. PR branches (*-pr, from /gsd-pr-branch) are NOT the feature branch.
    EXISTING = phaseBranch(MAIN, N);
  }

  let WT = EXISTING ? worktreeOf(MAIN, EXISTING) : '';
  const branchProblem = EXISTING === '' && START !== BASE ? incomingInstructionProblem(MAIN, BASE) : branchInstructionProblem(MAIN, EXISTING || BASE, WT);
  if (branchProblem) fail(branchProblem);
  if (EXISTING !== '') {
    NAME = EXISTING;
    if (WT !== '' && !isDir(WT)) {
      // Its folder was deleted by hand: git still lists it. Drop the dead entry and re-attach below.
      out(`• the worktree for '${NAME}' is gone from disk (${WT}) — re-creating it.\n`);
      inherit('git', ['-C', MAIN, 'worktree', 'prune']);
      WT = '';
    }
    if (WT !== '') {
      const busy = startTakes(WT, /^phase-([\d.]+)-/.exec(NAME)?.[1] ?? '', 'command'); // held until this command ends
      if (busy !== '') fail(busy);
      out(`• branch '${NAME}' already has a worktree — reusing it.\n`);
      // a worktree made before an env file existed (or before 0.11.7 copied env files) gets what it lacks
      for (const l of copyLocalFiles(MAIN, WT)) out(`${l}\n`);
      excludeLocal(MAIN, LOCAL_IGNORES);
      // A worktree made before the toolkit set it (or by hand) lacks it.
      const line = baserefEnsure(WT, WT, MAIN);
      if (line !== '') out(`${line}\n`);
      out('\n');
      out(`✅ worktree ready: ${WT}   (${WHAT})\n`);
      return 0;
    }
  }
  const DEST = `${path.dirname(MAIN)}/${WTDIR}/${NAME}`;
  if (existsSync(DEST)) fail(`error: ${DEST} already exists but is not a registered worktree — remove it or run 'git worktree prune'`);

  if (EXISTING !== '') {
    out(`▶ re-attaching worktree for existing branch '${NAME}': ${DEST}\n`);
    const rc = inherit('git', ['-C', MAIN, 'worktree', 'add', DEST, NAME]);
    if (rc !== 0) return rc;
  } else {
    const lag = baseLag(MAIN, BASE);
    if (START !== BASE) out(`• local '${BASE}' is ${lag?.behind} commit(s) behind ${START} — starting from ${START}\n`);
    else if (lag !== null && lag.behind > 0) {
      err(`⚠ starting from local '${BASE}', which has ${lag.ahead} commit(s) of its own and lacks ${lag.behind} commit(s) of origin/${BASE}: this worktree will not have them\n`);
    }
    out(`▶ creating worktree: ${DEST}   (branch '${NAME}' off ${START})\n`);
    // --no-track: a branch made from origin's copy must not have the base as its upstream
    const rc = inherit('git', ['-C', MAIN, 'worktree', 'add', ...(START !== BASE ? ['--no-track'] : []), DEST, '-b', NAME, START]);
    if (rc !== 0) return rc;
  }

  out('▶ copying gitignored local config…\n');
  // .claude/settings.local.json carries the user's permission allowlist; without it every worktree re-prompts for
  // everything. The env files migrations and tests need (local/dev/test/e2e only, never prod): src/local-files.ts.
  for (const l of copyLocalFiles(MAIN, DEST)) out(`${l}\n`);

  excludeLocal(MAIN, LOCAL_IGNORES);

  const line = baserefEnsure(DEST, DEST, MAIN);
  if (line !== '') out(`${line}\n`);

  const status = `${DEST}/.gsd-install.status`;
  switch (installMode) {
    case 'background': {
      writeFileSync(status, 'running\n');
      // Fully detached, no stdio: an open stdout would make gsdt-start's capture of ours wait for the install to end.
      const child = spawn(
        SH,
        ['-c', `if ${SH} -c "$INSTALL_CMD" >.gsd-install.log 2>&1; then echo ok >.gsd-install.status; else echo fail >.gsd-install.status; fi`],
        { cwd: DEST, env: { ...process.env, INSTALL_CMD }, detached: true, stdio: 'ignore' },
      );
      child.on('error', () => {});
      child.unref();
      out(`▶ ${INSTALL_CMD} running in background → ${DEST}/.gsd-install.log (status: .gsd-install.status)\n`);
      break;
    }
    case 'foreground': {
      out(`▶ installing dependencies (${INSTALL_CMD})…\n`);
      writeFileSync(status, 'running\n');
      const rc = inherit(SH, ['-c', INSTALL_CMD], { cwd: DEST });
      if (rc === 0) writeFileSync(status, 'ok\n');
      else {
        writeFileSync(status, 'fail\n');
        return 1;
      }
      break;
    }
    case 'none':
      // Record the skip: without this the guard cannot tell "skipped" from "still installing" (both look like a missing status file).
      writeFileSync(status, 'skipped\n');
      out('▶ skipped dependency install\n');
      break;
  }

  out('\n');
  out(`✅ worktree ready: ${DEST}   (${WHAT})\n`);
  const suppress = (process.env.GSD_WT_NEW_SUPPRESS_NEXT ?? '') !== '';
  if (!suppress && batch !== '') {
    out(`Open an agent session there and run /gsdt-batch. Finish:  gsdt-finish ${NAME}\n`);
  } else if (!suppress) {
    out('Open an agent session there, then:\n');
    out(`    /gsd-discuss-phase ${N} → /gsd-plan-phase ${N} → /gsd-execute-phase ${N}\n`);
    out(`Finish:  gsdt-finish ${N}\n`);
  }
  return 0;
}

/**
 * The status/log files, the local settings and the agents' own worktrees (gsd-core's executors and
 * fixers work in `.claude/worktrees/`, for every agent, and count on it being ignored) must never read
 * as uncommitted work: `gsdt-finish` refuses a worktree with any. Bootstrap ignores them in .gitignore;
 * the clone's exclude list (shared by all its worktrees) covers a repo whose .gitignore lacks the lines.
 */
export const LOCAL_IGNORES = ['.gsd-install.status', '.gsd-install.log', '.claude/settings.local.json', '.claude/worktrees/', '.planning/state.json'];
