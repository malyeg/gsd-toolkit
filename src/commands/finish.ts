// gsdt-finish — finish a GSD phase from anywhere: merge the phase worktree back
// into the base branch, push, and remove the worktree + branch. Port of the bash
// bin/gsdt-finish (kept as the parity oracle in tests/fixtures/p7-old-bins/).
//
// Takes the lock, then runs gsdt-wt-finish as a CHILD with GSD_LOCK_HELD=1 (as
// gsdt-start does gsdt-wt-new), and afterwards the roadmap bookkeeping note and
// the "cd" line. Children: gsdt-wt-finish, gsdt-doctor
// (from PATH, as bash did), gh.
import { automaticAudit } from '../compact-audit.ts';
import { branchInstructionProblem, legacyInstructionProblem } from '../instruction-files.ts';
import { planningSize } from '../context.ts';
import { lateWords } from '../late.ts';
import { addRepo } from '../repos.ts';
import { SH, WIN, normalizePath, shellPath, spawnSyncX as spawnSync } from '../spawn.ts';
import { copyLocalFiles } from '../local-files.ts';
import { existsSync, lstatSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  acquireLock,
  base,
  chomp,
  commandOnPath,
  confGet,
  detectInstall,
  detectTest,
  findMain,
  finishCheck,
  finishGates,
  finishSettings,
  gateTree,
  gateTreeDone,
  git,
  GsdExit,
  gsdPkg,
  isFile,
  isPrHelper,
  lf,
  logSkips,
  migrateRefuse,
  phaseBranch,
  phaseDir,
  phaseFolderGate,
  planningOnly,
  PREMERGE_DEFAULT,
  registerMergeDriver,
  type Skip,
} from '../common.ts';
import { err, inherit, inheritSelf, out } from '../stdio.ts';
import { conflictList } from './wt-finish.ts';
import { grepq, phaseHeadingRe, worktreeOf } from './wt-new.ts';
import { cleanLine } from '../attention.ts';
import { startTakes } from '../writer-lock.ts';
import { commitCode, phaseProof, proofPage, proofShort, shownCommand, unpublished } from '../proof.ts';
import type { PhaseProof, Tested } from '../proof.ts';

const HELP = `gsdt-finish — finish a GSD phase: merge back, push, clean up

Merges the phase worktree's branch into the base branch, pushes, and removes
the worktree + branch. Companion to gsdt-start; delegates the merge/cleanup to
the repo's scripts/gsdt-finish-worktree-feature.sh.

USAGE
  gsdt-finish [<N> | phase-<N>-<slug> | batch-<date>-<slug>] [options]

  With no argument, run it from INSIDE the phase (or batch) worktree — it is
  inferred from the current branch.

  A batch worktree (made by gsdt-batch) lands the same way as a phase: tests →
  merge → .planning repair → push → remove worktree + branch. The per-phase
  gates (UI steps, test audit, phase completion) are skipped for it.

OPTIONS
  --repo <path>   any checkout of the target repo (default: derived from the
                  current directory)
  --pr            do NOT merge: push the phase branch and open a GitHub PR
                  against the base branch (needs gh). Uses the *-pr branch
                  from /gsd-pr-branch when one exists (planning commits
                  stripped), else the phase branch itself. First the same
                  tests as a merge run on a trial merge of that branch with
                  the newest base, in a temporary copy (dependencies from
                  'install'). Its settings come from the .gsd.conf on that
                  base, never from the branch. A conflict or a failure:
                  nothing is pushed, no PR. Worktree stays;
                  run gsdt-finish again (without --pr) once the PR is merged.
  --draft         with --pr: open it as a draft
  -h, --help      show this help

EXAMPLES
  gsdt-finish
      From inside ../<repo>-worktrees/phase-7-invoice-fix: merges phase 7,
      pushes, removes the worktree and branch.

  gsdt-finish 7
      Same, from anywhere inside the repo or its worktrees.

  gsdt-finish phase-7-invoice-fix
      Same, naming the branch explicitly.

  gsdt-finish batch-2026-11-09-fix-labels
      Land a gsdt-batch run: merge its branch, push, remove its worktree.

  gsdt-finish 7 --repo ~/projects/acme/webshop
      Finish a phase of another repo without cd-ing into it first.

ONE AGREED COMMIT
  gsdt-finish <branch> --commit <sha> --into <base>
      What gsdt-foreman runs after your yes. It refuses when the branch or the
      base is another one, and when the local base has commits that origin does
      not have. In the base already: it only tidies up, and never merges again;
      with --tidy-only it refuses when it is not.

BEHAVIOR
  - If the main checkout was left on another branch, it is switched back to
    the base branch automatically (only when it has no uncommitted changes).
  - Safe to run from inside the worktree being removed; afterwards cd to the
    main checkout (the command prints the path).
  - Refuses if the worktree has uncommitted changes — commit them first.
  - Tests: scripts/gsdt-premerge-check.sh (or 'premerge' in .gsd.conf), else
    the test command ('test' in .gsd.conf, or detected). With neither, the
    finish refuses: set  test = <command>, or  test = none  to finish without
    tests (it then says so each time). Only a finish whose push
    brings nothing outside .planning/ lands without one, and says so. A
    'premerge' that names no file is refused too. Holds for phases and batches.
    The script must go to "$GSDT_VALIDATION_DIR", the code to test. One that
    goes to its own folder tests the old code in the run before the merge;
    only the run on the merged code, before the push, is right then.
  - Refuses a phase branch that has no folder in .planning/phases/.
  - Each gate opened with GSD_SKIP_GUARD=1 is a line in .git/gsdt-finish.log.
    It never skips the tests.
  - Checks GSD Core verification and UAT evidence before a merge or PR.
    On a blocker, run gsdt-flow-next <N> in the phase worktree.
  - Validates the phase and combined base tree, including remote push retries.
    Failed sync/validation prevents push and cleanup; any merge remains local.
  - Before the push it says what the phase proved and warns about each proof
    that is missing or old, and saves the page as <P>-PROOF.md (--pr: a comment
    on the pull request, unless a -pr helper is pushed). It only warns; the same
    list any time: gsdt-list <N>.
  - ROADMAP.md/STATE.md use the reconciling gsd-planning merge driver.

RELATED
  gsdt-start             start a phase (claim + worktree + session) in one step
  gsdt-init              set up GSD in a repo that doesn't have it yet
  gsdt-bootstrap-repo    just the file installation (what gsdt-init wraps)
`;

/** bash `die`: each message is one `✖ ` line */
class Die extends Error {
  lines: string[];
  constructor(lines: string[]) {
    super(lines.join('\n'));
    this.lines = lines;
  }
}
/**
 * Does the `-pr` helper (gsd-core's /gsd-pr-branch: the base plus the phase's commits with
 * `.planning/` paths filtered out) lack code of the phase branch? Merge the phase branch into the
 * helper in memory (`git merge-tree --write-tree`): a helper that holds every change of the phase
 * gives back its own tree outside `.planning/` (base commits the helper was built on are kept, so a
 * newer base is not a difference). A conflict = stale. A git with no `--write-tree` (before 2.38)
 * compares the two trees outside `.planning/` directly.
 */
function prHelperStale(main: string, br: string, helper: string): boolean {
  const outside = ['--', '.', ':(exclude).planning'];
  const m = git(main, ['merge-tree', '--write-tree', '--no-messages', helper, br]);
  if (m.status === 1) return true;
  const tree = m.status === 0 ? (chomp(m.stdout).split('\n')[0] ?? '') : '';
  if (tree === '') return git(main, ['diff', '--quiet', br, helper, ...outside]).status !== 0;
  return git(main, ['diff', '--quiet', helper, tree, ...outside]).status !== 0;
}

const die = (...lines: string[]): never => {
  throw new Die(lines);
};

const TRIAL = 'gsdt-pr-trial.';
const TRIAL_MARK = 'gsdt-trial.json';
const real = (p: string): string => normalizePath(realpathSync(p));
/** what names this repo in a trial copy's marker file */
const repoId = (main: string): string => real(path.resolve(main, chomp(git(main, ['rev-parse', '--git-common-dir']).stdout)));

/** A trial copy this toolkit made for this repo: directly in the temp folder, with our marker file beside the tree. */
function ourTrial(main: string, wt: string): boolean {
  const parent = path.dirname(wt);
  if (path.basename(wt) !== 'tree' || !path.basename(parent).startsWith(TRIAL)) return false;
  try {
    const mark = path.join(parent, TRIAL_MARK);
    if (normalizePath(path.dirname(realpathSync(parent))) !== real(tmpdir()) || !lstatSync(mark).isFile()) return false;
    return (JSON.parse(readFileSync(mark, 'utf8')) as { repo?: unknown } | null)?.repo === repoId(main);
  } catch {
    return false;
  }
}

/**
 * What the PR would bring: the branch to push merged with the base as origin has it now, checked with the same script
 * or tests as a merge, in a throwaway worktree that always goes. Anything wrong ends the command before the push.
 * `phase` = the phase branch when that is what is pushed: its folder must be in the merge too ('' for a batch and for a
 * -pr helper, which has no planning files on purpose). Returns the commit that was tested.
 */
function trialMerge(main: string, base: string, branch: string, o: { helper: boolean; phase: string; folderSaid: boolean; tested?: (t: Tested) => void }): string {
  const stop = (...lines: string[]): never => die(...lines, 'nothing was pushed, no PR was opened');
  out(`▶ fetching the newest '${base}'…\n`);
  if (inherit('git', ['-C', main, 'fetch', '--quiet', 'origin', `+refs/heads/${base}:refs/remotes/origin/${base}`]) !== 0) {
    stop(`--pr needs the newest '${base}' from origin, and it could not be fetched`);
  }
  const commit = (ref: string): string => chomp(git(main, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]).stdout);
  const head = commit(`refs/heads/${branch}`);
  const onto = commit(`refs/remotes/origin/${base}`);
  // A run killed in its tests leaves its copy behind. The lock is ours, so none of them is in use.
  for (const l of git(main, ['worktree', 'list', '--porcelain']).stdout.split('\n')) {
    const old = l.startsWith('worktree ') ? l.slice(9) : '';
    if (old !== '' && ourTrial(main, old)) gateTreeDone(main, { ok: true, wt: old, tmp: path.dirname(old) });
  }
  const tmp = mkdtempSync(path.join(tmpdir(), TRIAL));
  const wt = `${tmp}/tree`;
  try {
    writeFileSync(path.join(tmp, TRIAL_MARK), `${JSON.stringify({ repo: repoId(main) })}\n`);
    out(`▶ trial merge in a temporary copy:\n    '${branch}' ${head}\n  into '${base}' ${onto}\n`);
    registerMergeDriver(main); // .planning merges as it does in a finish
    if (git(main, ['worktree', 'add', '-q', '--detach', wt, onto], { inheritStderr: true }).status !== 0) stop('could not make the temporary copy');
    // The copy is the newest base here. Its settings count: the main checkout may be behind, and the branch must not
    // turn its own tests off. Only a .gsd.conf that git never tracked is read from the main checkout; one that was
    // deleted on the base leaves the defaults.
    const tips = [onto, commit(`refs/heads/${base}`)].filter((c) => c !== '');
    const onBase = isFile(`${wt}/.gsd.conf`) || git(main, ['log', '-1', '--format=%H', ...tips, '--', '.gsd.conf']).stdout !== '';
    const conf = finishSettings(onBase ? wt : main);
    const settings = { ...conf, cmd: conf.test === '' ? detectTest(wt) : conf.cmd, where: onBase ? `.gsd.conf on '${base}'` : conf.where };
    const installSet = confGet(onBase ? wt : main, 'install');
    const script = conf.premerge || PREMERGE_DEFAULT;
    const baseScript = script !== 'none' && !path.isAbsolute(script) && isFile(`${wt}/${script}`);
    const m = git(wt, ['-c', 'commit.gpgsign=false', 'merge', '--no-ff', '--no-verify', '-m', `Trial merge of ${branch} into ${base}`, head]);
    if (m.status !== 0) {
      const conflicts = conflictList(wt).trim();
      if (conflicts === '') stop(`the trial merge failed: ${chomp(m.stderr) || chomp(m.stdout)}`);
      stop(
        `'${branch}' does not merge with the newest '${base}'. Conflicts: ${conflicts}`,
        `bring '${base}' into the branch first: in its worktree git merge origin/${base}, fix the conflicts, commit${o.helper ? ', make the PR-helper branch again (/gsd-pr-branch)' : ''}, then run gsdt-finish --pr again`,
      );
    }
    if (o.phase !== '') {
      const folder = phaseFolderGate(wt, o.phase, 'the trial merge');
      if (!o.folderSaid) err(folder.stderr);
      logSkips(main, o.phase, folder.skipped);
      if (!folder.ok) stop(`bring '${base}' into the branch and look at what it did to the phase folder`);
    }
    // The branch changed or removed the script: the base's copy checks it first, then its own, as before and after a merge.
    // Each is committed in this throwaway copy: a script may want a clean tree. What is pushed stays `head`.
    const own = isFile(`${wt}/${script}`);
    const changed = baseScript && git(wt, ['diff', '--quiet', onto, 'HEAD', '--', script]).status !== 0;
    const merged = chomp(git(wt, ['rev-parse', 'HEAD']).stdout);
    const take = (from: string): void => {
      const done = git(wt, ['checkout', '-q', from, '--', script]).status === 0
        && git(wt, ['-c', 'commit.gpgsign=false', 'commit', '-q', '--no-verify', '-m', `Trial: ${script} to check with`]).status === 0;
      if (!done) stop(`the branch changes ${script}, and the copy to check with could not be put in place`);
    };
    if (changed) take(onto);
    // A script that nobody committed is in the main checkout only; a committed one that the base no longer has is gone.
    const local = !baseScript && isFile(`${main}/${script}`) && git(main, ['ls-files', '--error-unmatch', '--', script]).status !== 0;
    const check = finishCheck(local ? main : wt, wt, false, () => planningOnly(main, onto, head), settings);
    if (check.kind === 'refuse') {
      err(check.stderr);
      stop('the finish cannot be checked');
    }
    if (check.kind === 'none') err(`⚠ no tests ran for this finish: ${check.why}\n`);
    const tell = (): void => o.tested?.({ command: shownCommand(main, check.kind === 'tests' ? check.cmd : check.kind === 'script' ? check.name : ''), when: new Date().toISOString(), code: commitCode(wt, merged), commit: merged, ...(check.kind === 'none' ? { why: check.why } : {}) });
    if (check.kind !== 'script' && check.kind !== 'tests') {
      tell();
      return head;
    }

    // A fresh copy has no env files and no dependencies: the same as a new phase worktree gets.
    for (const l of copyLocalFiles(main, wt)) out(`${l}\n`);
    const install = installSet === '' ? detectInstall(wt) : installSet === 'none' ? '' : installSet;
    if (install !== '') {
      out(`▶ installing dependencies in the temporary copy (${install})…\n`);
      if (inherit(SH, ['-c', install], { cwd: wt }) !== 0) stop(`the install (${install}) failed in the trial copy`);
    }
    let rc = 0;
    // The script is new in this branch: the base's test command runs first, as it does before a merge.
    const brought = check.kind === 'script' && !baseScript && !local && !path.isAbsolute(script);
    const tests = check.kind === 'tests' ? check.cmd : brought ? settings.cmd : '';
    if (tests !== '') {
      out(`▶ tests (${tests}) on the trial merge…\n`);
      rc = inherit(SH, ['-c', tests], { cwd: wt });
    }
    const failed = rc !== 0 || check.kind === 'tests' ? 'the tests' : check.name;
    if (rc === 0 && check.kind === 'script') {
      out(`▶ pre-merge check (${check.name}) on the trial merge…\n`);
      const opts = { cwd: wt, env: { ...process.env, GSDT_VALIDATION_STAGE: 'combined', GSDT_VALIDATION_DIR: shellPath(path.resolve(wt)) } };
      const run = (): number => (WIN ? inherit('sh', [shellPath(check.file), branch, base], opts) : inherit(check.file, [branch, base], opts));
      rc = run();
      if (rc === 0 && changed && own) {
        take(merged);
        out(`▶ pre-merge check (${check.name}, the branch's own copy)…\n`);
        rc = run();
      }
    }
    if (rc !== 0) {
      stop(
        `${failed} failed on the trial merge of '${branch}' with the newest '${base}'`,
        `they ran in a fresh copy, with only the dependencies that 'install' gives it (${install === '' ? 'none: no install command' : install})`,
      );
    }
    tell();
    return head;
  } finally {
    gateTreeDone(main, { ok: true, wt, tmp });
  }
}
/** bash `exit N` after the output so far */
class Stop extends Error {
  code: number;
  constructor(code: number) {
    super(`exit ${code}`);
    this.code = code;
  }
}

/** `sed -E 's/^phase-([0-9]+(\.[0-9]+)?)-.*\/\1/'` (per line, like sed) */
const phaseNumberOf = (s: string): string =>
  s
    .split('\n')
    .map((l) => l.replace(/^phase-([0-9]+(?:\.[0-9]+)?)-.*/, '$1'))
    .join('\n');

/** `grep -E "^### Phase $N:" ROADMAP | head -1` ('' when none, or no file) */
function roadmapTitle(main: string, n: string): string {
  const f = `${main}/.planning/ROADMAP.md`;
  const re = phaseHeadingRe(n);
  if (re === null || !existsSync(f)) return '';
  let text: string;
  try {
    text = lf(readFileSync(f, 'utf8'));
  } catch {
    return '';
  }
  return text.split('\n').find((l) => re.test(l)) ?? '';
}

export function main(argv: string[]): number {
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

function run(argv: string[]): number {
  let ID = '';
  let REPO = '';
  let PR = false;
  let DRAFT = false;
  let ONLY = '';
  let INTO = '';
  let TIDY = false;
  for (let i = 0; i < argv.length; ) {
    const a = argv[i] as string;
    if (a === '-h' || a === '--help') {
      out(HELP);
      return 0;
    }
    if (a === '--repo') {
      if (argv.length - i < 2) die('--repo needs a value');
      REPO = argv[i + 1] as string;
      i += 2;
    } else if (a === '--commit' || a === '--into') {
      const v = argv[i + 1] ?? '';
      if (v === '') die(`${a} needs a value`);
      if (a === '--commit') ONLY = v;
      else INTO = v;
      i += 2;
    } else if (a === '--tidy-only') {
      TIDY = true;
      i++;
    } else if (a === '--pr') {
      PR = true;
      i++;
    } else if (a === '--draft') {
      DRAFT = true;
      i++;
    } else if (a.startsWith('-')) {
      die(`unknown flag: ${a} (see gsdt-finish --help)`);
    } else {
      if (ID !== '') die(`unexpected argument: ${a} (see gsdt-finish --help)`);
      ID = a;
      i++;
    }
  }

  // the finish of one agreed commit (gsdt-foreman): both flags, or a finish as ever
  if ((ONLY === '') !== (INTO === '')) die('--commit and --into go together');
  if (ONLY !== '' && !/^[0-9a-f]{40}([0-9a-f]{24})?$/.test(ONLY)) die('--commit needs the whole commit (40 characters)');
  if (TIDY && ONLY === '') die('--tidy-only goes with --commit and --into');
  if (ONLY !== '' && PR) die('--commit does not go with --pr');

  // ── locate the main checkout ─────────────────────────────────────────────
  if (REPO !== '') {
    try {
      process.chdir(REPO);
    } catch {
      die(`--repo path not found: ${REPO}`);
    }
  }
  if (git('.', ['rev-parse', '--show-toplevel']).status !== 0) die('not inside a git repo — cd into the repo/worktree or pass --repo <path>');
  const PKG = gsdPkg();

  const MAIN = findMain('.');
  const instructionProblem = legacyInstructionProblem('.', MAIN);
  if (instructionProblem) die(instructionProblem);
  migrateRefuse(MAIN);
  addRepo(MAIN);
  const BASE =base(MAIN);
  if (BASE === '') die(`could not determine the base branch — set 'base = <branch>' in ${MAIN}/.gsd.conf`);

  // ── local lock: serialize gsd commands touching this checkout ────────────
  // Same lock as gsdt-start. The env tells the delegated worker (gsdt-wt-finish) the lock is already held — deliberate that
  // only gsdt-finish sets it, because everything it runs afterwards stays inside this one finish.
  if (INTO !== '' && INTO !== BASE) die(`the base is '${BASE}' now, and '${INTO}' was agreed`, 'nothing was merged');
  if (!acquireLock(MAIN)) return 1;
  process.env.GSD_LOCK_HELD = '1';

  // ── infer the phase from the current worktree when no argument given ─────
  if (ID === '') {
    const br = chomp(git('.', ['branch', '--show-current']).stdout);
    if (br.startsWith('phase-') || br.startsWith('batch-')) ID = br;
    else die(`no phase given and current branch '${br}' is not a phase-* or batch-* worktree`, 'usage: gsdt-finish [N | phase-N-slug | batch-…] [--repo <path>]');
  }

  // ── main checkout must be on the base branch (auto-switch when clean) ────
  if (!grepq(/^([0-9]+(\.[0-9]+)?|phase-[0-9]+(\.[0-9]+)?-.+|batch-.+)$/, ID)) die('finish requires a phase number, a phase-N-slug branch or a batch-* branch');
  const KIND = ID.startsWith('batch-') ? 'batch' : 'phase';
  if (ID.startsWith('phase-') && isPrHelper(MAIN, ID)) die('finish the phase branch, not a PR-helper branch');
  const own = ID.startsWith('phase-') || ID.startsWith('batch-') ? ID : phaseBranch(MAIN, ID);
  const ownWt = own === '' ? '' : worktreeOf(MAIN, own);
  const busy = ownWt === '' ? '' : startTakes(ownWt, /^phase-([\d.]+)-/.exec(own)?.[1] ?? '', 'command'); // held until this command ends
  if (busy !== '') die(busy);
  const cur = chomp(git(MAIN, ['branch', '--show-current'], { inheritStderr: true }).stdout);
  if (cur !== BASE) {
    if (chomp(git(MAIN, ['status', '--porcelain'], { inheritStderr: true }).stdout) !== '') {
      die(`main checkout is on '${cur}' with uncommitted changes — clean it up, then re-run`);
    }
    out(`▶ main checkout was on '${cur}' — switching to '${BASE}'…\n`);
    const rc = inherit('git', ['-C', MAIN, 'checkout', '-q', BASE]);
    if (rc !== 0) return rc;
  }

  // ── --pr: push + open a PR instead of merging ────────────────────────────
  // For repos with branch protection. Nothing is merged or removed; the normal finish runs later, after the PR lands.
  if (PR) {
    if (commandOnPath('gh') === null) die('--pr needs the GitHub CLI (gh) on PATH');
    let BR: string;
    if (ID.startsWith('phase-') || ID.startsWith('batch-')) BR = ID;
    else {
      BR = phaseBranch(MAIN, ID);
      if (BR === '') die(`no phase-${ID}-* branch found`);
    }
    if (git(MAIN, ['show-ref', '--verify', '--quiet', `refs/heads/${BR}`]).status !== 0) die(`branch '${BR}' not found`);
    let PHASE_N = '';
    if (KIND !== 'batch') PHASE_N = chomp(phaseNumberOf(BR));
    let HEAD_BR = BR;
    if (git(MAIN, ['show-ref', '--verify', '--quiet', `refs/heads/${BR}-pr`]).status === 0) HEAD_BR = `${BR}-pr`;
    const PR_WT = worktreeOf(MAIN, BR);
    const branchProblem = branchInstructionProblem(MAIN, BR, PR_WT) ||
      (HEAD_BR !== BR && branchInstructionProblem(MAIN, HEAD_BR, worktreeOf(MAIN, HEAD_BR)));
    if (branchProblem) die(branchProblem);
    // The gates below check the phase branch; the PR ships the helper. A helper made before a later
    // fix on the phase branch would ship the old code: refuse before any push.
    if (HEAD_BR !== BR && prHelperStale(MAIN, BR, HEAD_BR)) {
      die(`the PR-helper branch '${HEAD_BR}' is older than the phase branch '${BR}' (its code outside .planning/ differs), no PR was opened: run /gsd-pr-branch again in the phase worktree, or delete '${HEAD_BR}' to open the PR from '${BR}'`);
    }
    // The same UI gate as the merge path (the PR is how this phase reaches the base).
    let unverified: string | undefined;
    let folderSaid = false;
    let gateSkips: Skip[] = [];
    if (KIND !== 'batch') {
      const g = finishGates(MAIN, BR, PR_WT, root => out(automaticAudit(root, 'finish')), true);
      unverified = g.unverified;
      gateSkips = g.skipped ?? [];
      folderSaid = g.skipped?.some((s) => s.gate === 'phase-folder') ?? false;
      if (g.stderr !== '') err(g.stderr);
      if (!g.ok) die('no PR was opened');
    }
    // what the phase proved: read before the tests, said with their result, and put into the pull request. It never stops one.
    let page = '';
    const sayProof = (t: Tested): void => {
      if (KIND === 'batch') return;
      const tree = gateTree(MAIN, BR, PR_WT);
      try {
        const phase = tree.ok ? phaseDir(tree.wt, BR) : null;
        if (phase === null) return;
        for (const x of lateWords(MAIN, tree.wt, phase.pd, phase.p)) err(`⚠ ${x}\n`);
        const proof: PhaseProof = phaseProof({ main: MAIN, checkout: tree.wt, phase, tested: t, skipped: gateSkips });
        const s = proofShort(proof);
        out(`▶ ${s.head}\n`);
        for (const x of s.warnings) err(`⚠ ${x}\n`);
        for (const x of s.notes) out(`  • ${x} (gsdt-list ${proof.n})\n`);
        // a -pr helper leaves the planning files out on purpose: so does its pull request
        const keepOut = HEAD_BR === BR ? unpublished(tree.wt, phase.pd) : '';
        if (keepOut !== '') out(`  • the page does not go into the pull request: ${keepOut}\n`);
        else if (HEAD_BR === BR) page = proofPage(proof, t).replace(/^---\n[\s\S]*?\n---\n+/, '');
      } catch (e) {
        err(`⚠ the proofs of this phase could not be read (going on anyway): ${cleanLine((e as Error).message)}\n`);
      } finally {
        gateTreeDone(MAIN, tree);
      }
    };
    const tested = trialMerge(MAIN, BASE, HEAD_BR, { tested: sayProof, helper: HEAD_BR !== BR, phase: KIND === 'phase' && HEAD_BR === BR ? BR : '', folderSaid });
    if (chomp(git(MAIN, ['rev-parse', '--verify', '--quiet', `refs/heads/${HEAD_BR}^{commit}`]).stdout) !== tested) {
      die(`'${HEAD_BR}' got new commits while it was tested — run gsdt-finish --pr again`, 'nothing was pushed, no PR was opened');
    }
    out(`▶ pushing '${HEAD_BR}'…\n`);
    // No retry loop here: a rejected push means origin has commits this branch lacks, and only the user can say how to integrate them.
    // The tested commit by its id: the branch may still move while this runs.
    if (inherit('git', ['-C', MAIN, 'push', 'origin', `${tested}:refs/heads/${HEAD_BR}`, '--quiet']) !== 0) {
      die(`push of '${HEAD_BR}' failed — if origin has newer commits, run 'git pull --rebase origin ${HEAD_BR}' where that branch is checked out, then rerun gsdt-finish --pr`);
    }
    // what `push -u` writes; it cannot with a commit id
    git(MAIN, ['config', `branch.${HEAD_BR}.remote`, 'origin']);
    git(MAIN, ['config', `branch.${HEAD_BR}.merge`, `refs/heads/${HEAD_BR}`]);
    let TITLE = '';
    if (KIND !== 'batch') TITLE = roadmapTitle(MAIN, PHASE_N === '' ? 'x' : PHASE_N).replace(/^### /, '');
    out(`▶ opening PR ${HEAD_BR} → ${BASE}…\n`);
    const title = TITLE !== '' ? TITLE : HEAD_BR;
    const draft = DRAFT ? ['--draft'] : [];
    const remote = chomp(git(MAIN, ['remote', 'get-url', 'origin'], { inheritStderr: true }).stdout);
    const first = inherit('gh', ['pr', 'create', '--repo', remote, '--base', BASE, '--head', HEAD_BR, '--title', title, '--fill-verbose', ...draft], {
      stdio: ['inherit', 'inherit', 'ignore'],
    });
    if (first !== 0) {
      if (inherit('gh', ['pr', 'create', '--base', BASE, '--head', HEAD_BR, '--title', title, '--body', '', ...draft]) !== 0) {
        die('gh pr create failed (is origin a GitHub repo and gh authenticated?)');
      }
    }
    if (page !== '') {
      // through stdin: no temporary file, and the text is never an argument
      const c = spawnSync('gh', ['pr', 'comment', HEAD_BR, '--repo', remote, '--body-file', '-'], { input: page, encoding: 'utf8', stdio: ['pipe', 'ignore', 'inherit'] });
      // only what gh says counts: c.error is also set when it ended well before it read the whole page; one that cannot start has status null
      if (c.status !== 0) err('⚠ the proof page could not be put into the pull request (the request itself is open)\n');
    }
    out('\n');
    out(`Worktree kept. After the PR merges:  gsdt-finish ${BR}\n`);
    if (unverified !== undefined) err(`⚠ phase ${unverified} is not marked complete — /gsd-verify-work ${unverified} before merging\n`);
    return 0;
  }

  // Run from the main checkout so removing the worktree we may be standing in is safe; the toolkit worker does the merge →
  // push → cleanup.
  process.chdir(MAIN);
  const wrc = inheritSelf('wt-finish', [ID, BASE, ...(ONLY === '' ? [] : [ONLY]), ...(TIDY ? ['tidy'] : [])]);
  if (wrc !== 0) return wrc;

  // Batches skip phase gates and keep the existing size reminder.
  if (KIND === 'batch' && planningSize(MAIN).big.length) {
    out('Large planning files after merge. Use the gsdt-compact skill for a read-only audit.\n');
  }

  // ── roadmap bookkeeping (best-effort, never blocks) ──────────────────────
  // The merge is the moment the phase's tracking rows land on the base branch, so it is the last cheap chance to notice that
  // upstream's phase.insert / phase.complete quietly failed to write or tick them. Warn only.
  if (commandOnPath('gsdt-doctor') !== null) {
    const d = spawnSync('gsdt-doctor', ['--repo', MAIN, '--quiet'], { encoding: 'utf8', stdio: ['inherit', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 });
    const bookkeeping = chomp(
      (d.stdout ?? '')
        .split('\n')
        .filter((l) => !/^ {2}• /.test(l) && /checklist row|Progress table|tick/.test(l))
        .join('\n'),
    );
    if (bookkeeping !== '') {
      out('\n');
      out('⚠ roadmap bookkeeping needs a hand (the merge itself is fine):\n');
      out(`${bookkeeping}\n`);
      out('  full report: gsdt-doctor\n');
    }
  }

  out('\n');
  out(`If your shell was inside the removed worktree:  cd ${MAIN}\n`);
  return 0;
}
