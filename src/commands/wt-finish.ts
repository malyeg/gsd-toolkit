// gsdt-wt-finish — merge a finished phase worktree back into the base branch,
// push, and clean up the worktree + branch. The worker behind gsdt-finish;
// callable standalone too. Port of the bash bin/gsdt-wt-finish (kept as the
// parity oracle in tests/fixtures/p7-old-bins/).
//
// The order is the finish path from docs/maintainer-guide.md and must not change: lock → sync
// origin (abort on failure) → gates → validate before merge → merge (abort on
// conflict) → planning repair → validate the combined tree → push with 3 retries
// (pull, repair, validate after each) → cleanup. A failed merge or validation
// leaves the remote base branch untouched.
//
// Where: the merge, the .planning repair, the combined-tree validation and the push all
// happen in the phase worktree, switched (detached) to the base branch — never in the
// main checkout, which other sessions may be editing: their uncommitted edits neither
// block the finish nor get tested. The main checkout is fast-forwarded to the merge at
// the end; when its edits are in the way it stays behind (a warning — the merge is on
// origin). Any failure before the push puts the worktree back on its branch.
//
// Safety: refuses if the worktree has uncommitted changes or if the main checkout
// isn't on the base branch. A conflicting merge is aborted — the base branch is
// left clean and the resolution steps are printed. Parallel runs serialize on
// .git/gsd-cmd.lock (skipped when gsdt-finish holds it: GSD_LOCK_HELD=1).
//
// .planning reconcile: ROADMAP.md and STATE.md merge with the gsd-planning driver
// (registered here on every run: git config is not versioned) and gsdt-planning-repair
// runs after BOTH merge points — the phase merge, and the `pull` on the push-retry
// path (a parallel session moved the base branch). The base branch is never pushed
// while .planning contradicts itself.
//
// Pre-merge check hook: an executable scripts/gsdt-premerge-check.sh (`premerge = <path>`
// in .gsd.conf; 'none' disables) runs from the main checkout AFTER the origin sync and
// BEFORE the merge, as `<script> <branch> <base>`; nonzero aborts with nothing merged.
// GSDT_VALIDATION_DIR points at the tree to inspect: a script that goes to its own folder
// instead tests the old code before the merge. GSDT_VALIDATION_STAGE is
// before-merge for the branch and combined for the merge and every push retry.
// Without that script the project's tests run (`test = <cmd>`, 'none' disables, else
// detected) in the checkout being validated. Neither there, and no `test = none`, or a
// `premerge` that names no file: refused (`finishCheck`, common.ts). The validator runs
// again on the merged tree (in the phase worktree) after the phase merge and every
// remote retry, before pushing. Failure pushes nothing and keeps the phase worktree.
//
// Gates (`finishGates`, common.ts): the phase folder, the UI steps (ui_gates) then, with
// flow = strict, the test audit. Recheck Core completion on the phase and each combined
// tree. What GSD_SKIP_GUARD=1 opens goes to .git/gsdt-finish.log.
// A batch (batch-*) has no phase folder and skips these gates.
//
// Still outside this file: gsdt-planning-repair (found on PATH, as bash did) and
// the project's own pre-merge script / test command (children).
import { branchInstructionProblem, incomingInstructionProblem, legacyInstructionProblem } from '../instruction-files.ts';
import { lateWords } from '../late.ts';
import { SH, WIN, normalizePath, selfArgv, shellPath, spawnSyncX as spawnSync } from '../spawn.ts';
import path from 'node:path';
import {
  acquireLock,
  base,
  chomp,
  commandOnPath,
  findMain,
  finishCheck,
  finishGates,
  gateTree,
  gateTreeDone,
  git,
  GsdExit,
  isDir,
  isFile,
  isPrHelper,
  logSkips,
  originLacks,
  phaseBranch,
  phaseDir,
  phaseFolderGate,
  planningOnly,
  PREMERGE_DEFAULT,
  registerMergeDriver,
  confGet,
  completionGate,
  wtdir,
  type Skip,
} from '../common.ts';
import { err, inherit, out } from '../stdio.ts';
import { grepq, worktreeOf } from './wt-new.ts';
import { uiExempt, uiFinishGate, uiPhaseScreens } from '../ui.ts';
import { preserveApproval } from '../gallery.ts';
import { DOMAIN_DIR, domainFold } from '../domain.ts';
import { automaticAudit } from '../compact-audit.ts';
import { deferredUatChecks } from '../uat.ts';
import { cleanLine } from '../attention.ts';
import { throughLink } from '../local-files.ts';
import { startTakes } from '../writer-lock.ts';
import { commitCode, phaseProof, proofPage, proofRel, proofShort, shownCommand, skipWords, unpublished } from '../proof.ts';
import type { PhaseProof, Tested } from '../proof.ts';
import { lstatSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';

/** Report explicitly skipped or deferred checks from the landed UAT evidence. */
function reportDeferredUat(checkout: string, branch: string): void {
  const phase = phaseDir(checkout, branch);
  if (phase === null) return;
  for (const { file, checks } of deferredUatChecks(phase.pd, phase.p)) {
    err(`⚠ phase ${phase.n} merged with skipped or deferred UAT checks\n`);
    for (const check of checks) {
      const context = check.until === 'external' ? ' (external check)' : check.until === 'review-fix' ? ' (local review-fix recheck)' : '';
      err(`  - ${check.title}${context}\n`);
    }
    err(`  See ${path.relative(checkout, file).split(path.sep).join('/')} for follow-up.\n`);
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
const fail = (msg: string): never => {
  err(`${msg}\n`);
  throw new Stop(1);
};

/** a program whose stdout goes to our stderr (`cmd >&2`) */
function toStderr(cmd: string, args: string[], cwd?: string): number {
  const r = spawnSync(cmd, args, { cwd, stdio: ['inherit', 2, 2] });
  if (r.error) return 127;
  return r.status ?? 1;
}

/** `git diff --name-only --diff-filter=U | tr '\n' ' '` */
export function conflictList(main: string): string {
  const r = git(main, ['diff', '--name-only', '--diff-filter=U']);
  return r.stdout.split('\n').filter((l) => l !== '').map((l) => `${l} `).join('');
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

/** never an empty name in a push: `:refs/heads/main` would delete it */
export const isSha = (x: string): boolean => /^[0-9a-f]{40}([0-9a-f]{24})?$/.test(x);
const isIn = (repo: string, commit: string, ref: string): boolean => git(repo, ['merge-base', '--is-ancestor', commit, ref]).status === 0;
const tipOf = (repo: string, ref: string): string => chomp(git(repo, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]).stdout);
/** A worktree that a killed finish left off its branch may hold a commit that nothing else holds: it gets a name. '' = no need. */
export function keepDetached(dest: string, branch: string): string {
  const head = tipOf(dest, 'HEAD');
  if (head === '' || chomp(git(dest, ['branch', '--show-current']).stdout) !== '' || chomp(git(dest, ['for-each-ref', '--count=1', `--contains=${head}`, '--format=%(refname)']).stdout) !== '') return '';
  const ref = `refs/gsdt/interrupted/${branch}-${head.slice(0, 12)}`;
  if (git(dest, ['update-ref', ref, head]).status !== 0) fail(`error: ${dest} stands on the commit ${head}, which is on no branch, and it could not be given a name. Nothing was changed.`);
  return ref;
}

function run(argv: string[]): number {
  const ID = argv[0] ?? '';
  if (ID === '') {
    err('usage: gsdt-wt-finish <N | phase-N-slug | batch-…> [base]\n');
    return 1;
  }

  const MAIN = findMain('.');
  const instructionProblem = legacyInstructionProblem('.', MAIN);
  if (instructionProblem) fail(instructionProblem);
  if (MAIN === '') fail('error: not inside a git repository');
  const BASE = argv[1] !== undefined && argv[1] !== '' ? argv[1] : base(MAIN);

  // ── serialize on the shared main checkout ────────────────────────────────
  // Same lock as gsdt-start/gsdt-finish. Skipped when the caller already holds it (gsdt-finish sets GSD_LOCK_HELD=1).
  if (!acquireLock(MAIN)) return 1;

  // Resolve the branch: a bare number → the phase-<N>-* branch; else use as-is.
  // PR branches (*-pr, from /gsd-pr-branch) are never the feature branch.
  let KIND = 'phase';
  let BRANCH: string;
  if (grepq(/^batch-.+$/, ID)) {
    KIND = 'batch';
    BRANCH = ID;
  } else if (grepq(/^[0-9]+(\.[0-9]+)?$/, ID)) {
    BRANCH = phaseBranch(MAIN, ID);
    if (BRANCH === '') fail(`error: no 'phase-${ID}-*' branch found`);
  } else {
    if (!grepq(/^phase-[0-9]+(\.[0-9]+)?-.+$/, ID)) fail('error: finish requires a phase number, a phase-N-slug branch or a batch-* branch');
    if (isPrHelper(MAIN, ID)) fail('error: finish the phase branch, not a PR-helper branch');
    BRANCH = ID;
  }

  if (git(MAIN, ['show-ref', '--verify', '--quiet', `refs/heads/${BRANCH}`]).status !== 0) fail(`error: branch '${BRANCH}' not found`);
  // One agreed commit (gsdt-finish --commit): the branch is still there, and is it in the base already? Then nothing is merged again.
  const ONLY = argv[2] ?? '';
  const agreed = (): void => {
    const tip = tipOf(MAIN, `refs/heads/${BRANCH}`);
    if (ONLY !== '' && tip !== ONLY) fail(`error: '${BRANCH}' is at ${tip.slice(0, 12)}, and ${ONLY.slice(0, 12)} was agreed. Nothing was merged.`);
  };
  agreed();
  let ALREADY = false;
  if (ONLY !== '') {
    const far = git(MAIN, ['remote', 'get-url', 'origin']).status === 0;
    if (far && inherit('git', ['-C', MAIN, 'fetch', 'origin', BASE, '--quiet']) !== 0) fail(`error: origin does not answer, so nobody can tell whether '${BRANCH}' is in '${BASE}' already. Nothing was merged.`);
    ALREADY = isIn(MAIN, ONLY, far ? `refs/remotes/origin/${BASE}` : `refs/heads/${BASE}`);
  }
  // The branch's actual worktree path, from git itself (a worktree can live outside the conventional sibling dir).
  let DEST = worktreeOf(MAIN, BRANCH);
  // of an agreed commit only a worktree that git knows as this branch's is ever touched, never a folder that has its usual name
  if (ONLY !== '' && DEST === '') {
    // a killed finish left it off its branch: git still lists it
    const usual = `${path.dirname(MAIN)}/${wtdir(MAIN)}/${BRANCH}`;
    if (git(MAIN, ['worktree', 'list', '--porcelain']).stdout.split('\n').some((l) => l.startsWith('worktree ') && normalizePath(path.resolve(l.slice(9))) === normalizePath(path.resolve(usual))) && isDir(usual) && chomp(git(usual, ['rev-parse', '--show-toplevel']).stdout) !== '' && chomp(git(usual, ['branch', '--show-current']).stdout) === '') DEST = usual;
  }
  const known = ONLY === '' || DEST !== '';
  const there = (): boolean => known && isDir(DEST);
  const branchProblem = branchInstructionProblem(MAIN, BRANCH, DEST);
  if (branchProblem && !ALREADY) fail(branchProblem);
  if (DEST === '') DEST = `${path.dirname(MAIN)}/${wtdir(MAIN)}/${BRANCH}`;
  const busy = startTakes(DEST, /^phase-([\d.]+)-/.exec(BRANCH)?.[1] ?? '', 'command'); // held until this command ends
  if (busy !== '') fail(`error: ${busy}. Nothing was merged.`);

  if (there() && !ALREADY) {
    const status = git(DEST, ['status', '--porcelain'], { inheritStderr: true });
    if (status.status !== 0) fail(`error: could not check worktree status in ${DEST}`);
    if (chomp(status.stdout) !== '') {
      let hint = '';
      if (/^[^?\n]{2} \.planning\/state\.json$/m.test(status.stdout) &&
        git(DEST, ['ls-files', '--error-unmatch', '--', '.planning/state.json']).status === 0) {
        hint = '\n  For tracked generated state, resolve any staged edits or conflicts in .planning/state.json, then run gsdt-migrate --untrack-generated-state in that worktree. Review the staged removal and handle other changes separately.';
      }
      fail(`error: ${DEST} has uncommitted changes — commit them in the worktree first${hint}`);
    }
    // A finish killed half-way (Ctrl-C during the tests) leaves the folder detached on the merge. The gates and the tests
    // would then read that tree, not the branch. Never switched back here: the detached commits may be someone's work.
    const on = chomp(git(DEST, ['branch', '--show-current']).stdout);
    if (on !== BRANCH) {
      fail(`error: ${DEST} is not on '${BRANCH}' (${on === '' ? 'detached — an earlier finish was interrupted?' : `on '${on}'`}). Nothing was merged.\n  Put it back, then re-run finish: git -C "${DEST}" checkout ${BRANCH}`);
    }
  }
  const cur = chomp(git(MAIN, ['branch', '--show-current'], { inheritStderr: true }).stdout);
  if (cur !== BASE) fail(`error: main checkout is on '${cur}', not '${BASE}' (git -C "${MAIN}" checkout ${BASE}), then re-run.`);

  // ── .planning merge safety ───────────────────────────────────────────────
  // Register the reconciling merge driver (config is not versioned, so re-assert it every run) and repair after each merge point.
  // (bash ran this under set -e: a failed `git config` ended the command. git's status is not kept; 255 is its lock-failure code.)
  if (!registerMergeDriver(MAIN)) return 255;

  // Where the merge is made: the phase worktree, switched (detached) to the base branch — it has the project's installed
  // dependencies and local files for the tests — else, when that folder is gone, a throwaway worktree. Never the main
  // checkout: other sessions may have uncommitted edits there, and those must neither block the merge nor be tested.
  let W = '';
  /** what to tell the user to do when a merge of the base needs a human (in the phase worktree when there is one) */
  const resolveIn = (what: string): string =>
    there() ? `git -C ${DEST} merge ${what}, fix conflicts, commit, then re-run finish` : `git -C ${MAIN} pull --no-rebase origin ${what.replace(/^origin\//, '')}, fix, commit, push — then re-run finish to clean up`;

  /** repair_planning: false = refuse to go on (bash `return 1`, which set -e turns into exit 1) */
  const repairPlanning = (phrase: string): boolean => {
    const pl = `${W}/.planning`;
    if (!isDir(pl)) return true;
    // No ROADMAP.md → nothing to reconcile (the repair tool exits 2 on this, which would read as "corrupt — not pushing").
    if (!isFile(`${pl}/ROADMAP.md`)) return true;
    // On PATH when installed; else through this package's own launcher (a Node switch can drop the install from PATH).
    // Never skipped: merge damage must not be pushed.
    const onPath = commandOnPath('gsdt-planning-repair') !== null;
    const repairCmd = (args: string[]): [string, string[]] => (onPath ? ['gsdt-planning-repair', args] : selfArgv('planning-repair', args));
    if (!onPath) out('▶ gsdt-planning-repair is not on PATH — running it from the toolkit package\n');
    out(`▶ reconciling .planning after ${phrase}…\n`);
    {
      const [c, a] = repairCmd(['--repo', W, '--commit']);
      if (inherit(c, a) !== 0) err('⚠ .planning reconcile exited nonzero — verifying before we go on\n');
    }
    // Assert the guarantee rather than assume it, even when the repair itself failed: the files must be coherent, and the
    // repair must have been COMMITTED (--check reads the working tree).
    const [cc, ca] = repairCmd(['--repo', W, '--check']);
    if (inherit(cc, ca, { stdio: ['inherit', 'ignore', 'ignore'] }) !== 0) {
      err('✗ .planning is STILL self-contradictory after the repair — not pushing.\n');
      if (!onPath) err('  (gsdt-planning-repair is not on PATH and the package copy did not run it either — re-run gsdt-setup, or check Node >= 24.)\n');
      toStderr(cc, ca);
      err(`  Nothing was pushed. Fix .planning in the ${KIND} branch (merge origin/${BASE} into it, repair, commit), then re-run finish.\n`);
      return false;
    }
    // tracked files only: an untracked note someone keeps in .planning/ is not an uncommitted repair
    if (chomp(git(W, ['status', '--porcelain', '--untracked-files=no', '--', '.planning']).stdout) !== '') {
      err('✗ the .planning repair was not committed — not pushing.\n');
      toStderr('git', ['-C', W, 'status', '--short', '--untracked-files=no', '--', '.planning']);
      err('  Nothing was pushed. Re-run finish.\n');
      return false;
    }
    return true;
  };

  const HAS_ORIGIN = git(MAIN, ['remote', 'get-url', 'origin']).status === 0;

  if (HAS_ORIGIN) {
    out(`▶ syncing local '${BASE}' with origin…\n`);
    const syncFail = (): never => {
      if (originLacks(MAIN, BASE)) {
        fail(`error: origin has no '${BASE}' branch — push it first (git -C "${MAIN}" push -u origin ${BASE}), or set base = <branch> in .gsd.conf. The ${KIND} worktree is kept.`);
      }
      return fail(`error: could not synchronize '${BASE}'; resolve remote connectivity or divergence, then retry finish. The ${KIND} worktree is kept.`);
    };
    if (inherit('git', ['-C', MAIN, 'fetch', 'origin', BASE, '--quiet']) !== 0) syncFail();
    const incoming = incomingInstructionProblem(MAIN, BASE);
    if (incoming) fail(incoming);
    if (inherit('git', ['-C', MAIN, 'merge', '--ff-only', `origin/${BASE}`]) !== 0) {
      // Not a divergence: the main checkout's own uncommitted edits are in the way. The merge does not need it.
      if (git(MAIN, ['merge-base', '--is-ancestor', BASE, `origin/${BASE}`]).status !== 0) syncFail();
      err(`⚠ the main checkout has uncommitted changes in the way — it stays behind origin/${BASE}; the finish goes on without it.\n`);
    }
  }
  const was = ALREADY;
  if (ONLY !== '' && HAS_ORIGIN) ALREADY = isIn(MAIN, ONLY, `refs/remotes/origin/${BASE}`); // it may have arrived since
  if (argv[3] === 'tidy' && !ALREADY) fail(`error: ${ONLY.slice(0, 12)} is not in '${BASE}' any more, and this was only to tidy up. Nothing was merged.`);
  // for an agreed commit: what git does not answer clearly is a stop, never a guess
  if (was && !ALREADY) fail(`error: '${BASE}' was moved back while this finish looked at it. Nothing was merged.`);
  if (ONLY !== '' && !ALREADY && !there()) fail(`error: '${BRANCH}' has no worktree that git knows. Nothing was merged.`);
  const count = ONLY !== '' && HAS_ORIGIN ? chomp(git(MAIN, ['rev-list', '--count', `refs/remotes/origin/${BASE}..refs/heads/${BASE}`]).stdout) : '0';
  if (!/^\d+$/.test(count)) fail(`error: git did not say what the local '${BASE}' has that origin does not. Nothing was merged.`);
  const extra = Number(count);
  // The commit the merge starts from: the local base, or origin's when the main checkout could not catch up with it.
  const startRef = HAS_ORIGIN && git(MAIN, ['merge-base', '--is-ancestor', `origin/${BASE}`, BASE]).status !== 0 ? `origin/${BASE}` : BASE;
  const START = chomp(git(MAIN, ['rev-parse', '--verify', '--quiet', `${startRef}^{commit}`]).stdout);
  if (START === '') fail(`error: could not resolve '${startRef}'. The ${KIND} worktree is kept.`);

  if (ALREADY) {
    out(`• '${BRANCH}' is in '${BASE}' already: only the tidying is left\n`);
    const moved = isIn(MAIN, ONLY, `refs/heads/${BASE}`);
    if (extra !== 0) err(`⚠ the local '${BASE}' has ${extra} commit${extra === 1 ? '' : 's'} that origin does not have: the knowledge base is not folded, that would push them along. Once they are pushed: gsdt-domain fold there\n`);
    else if (moved) foldAfterLanding(MAIN, BASE, BRANCH, HAS_ORIGIN);
    else err(`⚠ the main checkout does not have the merge yet: it has uncommitted changes in the way. Once they are put away: git -C "${MAIN}" pull --ff-only origin ${BASE}, then gsdt-domain fold there\n`);
    return tidy(moved, START, undefined);
  }
  if (extra !== 0) fail(`error: the local '${BASE}' has ${extra} commit${extra === 1 ? '' : 's'} that origin does not have, and this finish would push them along. Push them first (git -C "${MAIN}" push origin ${BASE}). Nothing was merged.`);

  // ── UI steps of a phase with screens (ui_gates), then the test audit (flow = strict) ──
  // After the sync: a phase whose UI review is already on the base branch is left alone. A batch has no phase folder.
  let unverified: string | undefined;
  let skipped: Skip[] = [];
  let reportedGateWarnings = '';
  /** what the phase proved, read on its own code before the merge; null = could not be read */
  let proof: PhaseProof | null = null;
  /** why its page may not be saved ('' = it may) */
  let keepOut = '';
  /** the checks opened on the joined code */
  let joinedSkips: Skip[] = [];
  if (KIND === 'phase') {
    const g = finishGates(MAIN, BRANCH, DEST, root => out(automaticAudit(root, 'finish')));
    unverified = g.unverified;
    skipped = g.skipped ?? [];
    reportedGateWarnings = g.stderr;
    if (g.stderr !== '') err(g.stderr);
    if (!g.ok) {
      err(`  Nothing was merged. The ${KIND} worktree is kept.\n`);
      return 1;
    }
  }

  const phase = KIND === 'phase' ? phaseDir(DEST, BRANCH) : null;
  if (KIND === 'phase') {
    const tree = gateTree(MAIN, BRANCH, DEST);
    try {
      const own = tree.ok ? phaseDir(tree.wt, BRANCH) : null;
      if (own) {
        keepOut = unpublished(tree.wt, own.pd);
        // said before the merge: the lines of the proof come after it
        for (const x of lateWords(MAIN, tree.wt, own.pd, own.p)) err(`⚠ ${x}\n`);
        proof = phaseProof({ main: MAIN, checkout: tree.wt, phase: own, skipped });
      }
    } catch (e) {
      err(`⚠ the proofs of this phase could not be read (finishing anyway): ${cleanLine((e as Error).message)}\n`);
    } finally {
      gateTreeDone(MAIN, tree);
    }
  }
  const phaseNeedsUI = phase && uiPhaseScreens(phase.pd, phase.p) && !uiExempt(DEST, phase.pd, phase.p);
  if (phase) {
    try {
      const sheet = preserveApproval(DEST, phase.pd, phase.p);
      if (sheet) out(`• approved gallery: ${sheet}\n`);
    } catch (e) {
      fail(`error: could not preserve the approved gallery: ${(e as Error).message}. Restore the evidence and retry finish. The phase worktree is kept.`);
    }
  }

  // ── pre-merge check hook (repo-specific validations) ─────────────────────
  // Runs after the sync so it sees the freshest base; nonzero exit aborts with nothing merged.
  const PREMERGE = confGet(MAIN, 'premerge') || PREMERGE_DEFAULT;
  let noTestsSaid = false;
  /** what the last check of the joined code ran, for the proof page */
  let ran = { command: '', why: '' };
  /** validate_finish: false = bash `return 1` (set -e: the command ends with exit 1). Before the merge the script runs in
   *  the main checkout, as it always did; after it, in the merged tree, from that tree's own copy when it has one. */
  const validateFinish = (validationDir: string, stage: string): boolean => {
    const beforeMerge = stage === 'before merge';
    const scriptDir = beforeMerge ? MAIN : validationDir;
    // a worktree that is gone: the branch itself tells what comes with the phase
    const look = beforeMerge ? gateTree(MAIN, BRANCH, validationDir) : undefined;
    // All that the push brings: the local base may have commits that origin lacks. After the merge, the merged tree tells.
    const noCode = (): boolean => {
      const branchOnly = (): boolean => planningOnly(MAIN, START, `refs/heads/${BRANCH}`);
      if (!HAS_ORIGIN) return branchOnly();
      return beforeMerge ? planningOnly(MAIN, `refs/remotes/origin/${BASE}`, START) && branchOnly() : planningOnly(validationDir, `refs/remotes/origin/${BASE}`, 'HEAD');
    };
    const check = finishCheck(MAIN, look?.wt ?? validationDir, beforeMerge, noCode);
    if (look) gateTreeDone(MAIN, look);
    ran = { command: check.kind === 'tests' ? check.cmd : check.kind === 'script' ? check.name : '', why: check.kind === 'none' ? check.why : '' };
    if (check.kind === 'refuse') {
      err(`${check.stderr}  Nothing was ${beforeMerge ? 'merged' : `pushed (${stage})`}. The ${KIND} worktree is kept.\n`);
      return false;
    }
    if (check.kind === 'later') out(`• ${check.name} comes with '${BRANCH}' — it runs on the merged tree, before the push\n`);
    if (check.kind === 'none' && !noTestsSaid) {
      err(`⚠ no tests ran for this finish: ${check.why}\n`);
      noTestsSaid = true;
    }
    if (check.kind === 'script') {
      const PREMERGE_PATH = check.file;
      out(`▶ pre-merge check (${PREMERGE})…\n`);
      // Only the first call can lack a worktree. A retry must always check the actual merge.
      const tree = beforeMerge ? gateTree(MAIN, BRANCH, validationDir) : undefined;
      if (tree && !tree.ok) {
        err(`✗ could not check out '${BRANCH}' for validation (${stage}) — nothing was merged.\n`);
        return false;
      }
      try {
        const env = {
          ...process.env,
          GSDT_VALIDATION_STAGE: beforeMerge ? 'before-merge' : 'combined',
          GSDT_VALIDATION_DIR: shellPath(path.resolve(tree?.wt ?? validationDir)),
        };
        const opts = { cwd: scriptDir, env };
        const rc = WIN
          ? inherit('sh', [shellPath(PREMERGE_PATH), BRANCH, BASE], opts)
          : inherit(PREMERGE_PATH, [BRANCH, BASE], opts);
        if (rc !== 0) {
          err(`✗ validation failed (${stage}) — not pushing or removing the ${KIND} worktree.\n`);
          return false;
        }
      } finally {
        if (tree) gateTreeDone(MAIN, tree);
      }
      return true;
    }
    if (check.kind === 'tests') {
      const TEST_CMD = check.cmd;
      // No repo-authored check: the project's test suite, run in the checkout being validated.
      out(`▶ tests (${TEST_CMD}, in ${validationDir}; ${stage})…\n`);
      let rc: number;
      if (!isDir(validationDir)) {
        err(`gsdt-wt-finish: cd: ${validationDir}: No such file or directory\n`);
        rc = 1;
      } else rc = inherit(SH, ['-c', TEST_CMD], { cwd: validationDir });
      if (rc !== 0) {
        err(`✗ tests failed (${stage}) — not pushing or removing the ${KIND} worktree. Nothing was pushed.\n`);
        err(`  (skip with 'test = none' in .gsd.conf, or provide ${PREMERGE})\n`);
        return false;
      }
    }
    return true;
  };
  if (!validateFinish(DEST, 'before merge')) return 1;

  // ── merge, repair, validate, push — all in W ─────────────────────────────
  let TMP = '';
  if (there()) {
    // The worktree was clean when the finish began; tracked changes now came from the tests just run.
    const changed = chomp(git(DEST, ['status', '--porcelain', '--untracked-files=no']).stdout);
    if (changed !== '') {
      err(`✗ the tests changed tracked files in ${DEST} — nothing was merged:\n`);
      toStderr('git', ['-C', DEST, 'status', '--short', '--untracked-files=no']);
      err('  Commit or undo them, then re-run finish.\n');
      return 1;
    }
    W = DEST;
    if (inherit('git', ['-C', W, 'checkout', '-q', '--detach', START]) !== 0) {
      err(`✗ could not switch ${DEST} to '${BASE}' to merge there — nothing was merged.\n`);
      return 1;
    }
  } else {
    try {
      TMP = mkdtempSync(path.join(tmpdir(), 'gsdt-finish.'));
    } catch {
      fail('error: could not make a temporary folder for the merge. Nothing was merged.');
    }
    W = `${TMP}/tree`;
    if (git(MAIN, ['worktree', 'add', '-q', '--detach', W, START], { inheritStderr: true }).status !== 0) {
      rmSync(TMP, { recursive: true, force: true });
      fail(`error: could not make a temporary worktree of '${BASE}' to merge in. Nothing was merged.`);
    }
  }

  let landed = false;
  let mainMoved = false;
  let MERGED = '';
  const validateCombined = (stage: string): boolean => {
    if (!validateFinish(W, stage)) return false;
    if (KIND === 'phase') {
      const folder = phaseFolderGate(W, BRANCH, stage);
      if (!folder.ok) {
        err(`${folder.stderr}  Nothing was pushed. The phase worktree is kept.\n`);
        return false;
      }
      if (phase) err(folder.stderr); // else said before the merge
      const ui = uiFinishGate(MAIN, BRANCH, W, Boolean(phaseNeedsUI));
      if (ui.stderr && !reportedGateWarnings.includes(ui.stderr)) err(ui.stderr);
      reportedGateWarnings = ui.stderr;
      if (!ui.ok) {
        err(`✗ UI evidence changed (${stage}). Nothing was pushed and the phase worktree is kept. Sync the phase with ${BASE}, refresh its UI evidence, and retry finish.\n`);
        return false;
      }
      const completion = completionGate(W, BRANCH, stage);
      if (completion.stderr) err(completion.stderr);
      joinedSkips = [...(folder.skipped ?? []), ...(ui.skipped ?? []), ...(completion.skipped ?? [])];
      logSkips(MAIN, BRANCH, joinedSkips);
      if (!completion.ok) {
        err(`  Nothing was pushed. Sync the phase worktree with the latest ${BASE} before refreshing its evidence.\n`);
        return false;
      }
    }
    return true;
  };
  let proofSaid = false;
  /** the tested merge that the page's commit sits on ('' = no page yet) */
  let pageOn = '';
  /** The proofs of the phase and the tests of the joined code: said once, saved as <P>-PROOF.md on top of the merge. It never stops the finish. */
  const saveProof = (): void => {
    if (proof === null) return;
    const undo: string[] = [];
    try {
      const commit = chomp(git(W, ['rev-parse', 'HEAD']).stdout);
      const tested: Tested = { command: shownCommand(MAIN, ran.command), when: new Date().toISOString(), code: commitCode(W, commit), commit, ...(ran.why ? { why: ran.why } : {}) };
      const rows = proof.rows.filter((x) => x.name !== 'tests');
      const now: PhaseProof = {
        ...proof,
        notTested: [...new Set([...(ran.why ? [`no tests ran: ${ran.why}`] : []), ...proof.notTested.filter((x) => !x.startsWith('no tests: ')), ...joinedSkips.map(skipWords)])],
        rows: [ran.why ? { name: 'tests', state: 'off', why: ran.why, code: '', run: '' } : { name: 'tests', state: 'good', why: `${tested.command} passed on the joined code`, code: tested.code.slice(0, 10), run: '' }, ...rows],
      };
      const at = phaseDir(W, BRANCH);
      // nothing to push (a merged pull request): a page would be the only thing pushed, to a base that may be protected
      const fresh = commit !== chomp(git(W, ['rev-parse', '--verify', '--quiet', HAS_ORIGIN ? `refs/remotes/origin/${BASE}` : START]).stdout);
      const rel = at === null ? '' : proofRel(W, at.pd, at.p);
      const save = fresh && at !== null && git(W, ['check-ignore', '-q', '--', rel]).status !== 0 && keepOut === '';
      if (!proofSaid) {
        const s = proofShort(now);
        out(`▶ ${s.head}${save ? ` — saved as ${rel}` : ''}\n`);
        for (const x of s.warnings) err(`⚠ ${x}\n`);
        for (const x of s.notes) out(`  • ${x} (gsdt-list ${proof.n} before the finish, the page after it)\n`);
        if (fresh && keepOut !== '') out(`  • the page is not saved: ${keepOut}\n`);
        proofSaid = true;
      }
      if (!save) return;
      if (throughLink(W, rel)) throw new Error(`${rel} is, or goes through, a symbolic link`);
      if (lstatSync(`${W}/${rel}`, { throwIfNoEntry: false })?.isFile() === false) throw new Error(`${rel} is not a file`);
      undo.push(rel);
      writeFileSync(`${W}/${rel}`, proofPage(now, tested));
      const c = git(W, ['add', '--', rel]).status === 0 ? git(W, ['commit', '-q', '-m', `docs: the proof of phase ${proof.n}`, '--', rel]) : null;
      if (c === null || c.status !== 0) throw new Error(chomp(c?.stderr ?? '') || 'git did not commit it');
      pageOn = commit;
    } catch (e) {
      for (const x of undo) {
        git(W, ['reset', '-q', '--', x]);
        if (git(W, ['checkout', '-q', '--', x]).status !== 0) rmSync(`${W}/${x}`, { force: true });
      }
      err(`⚠ the proof page was not saved (finishing anyway): ${cleanLine((e as Error).message)}\n`);
    }
  };
  /** the tested merge, then the proof page on top of it: what an agreed finish pushes, by its name and not as HEAD */
  let READY = '';
  const withPage = (): boolean => {
    saveProof();
    const head = tipOf(W, 'HEAD');
    if (ONLY === '' || head === READY) return true;
    const page = git(W, ['diff', '--name-only', READY, head]).stdout.split('\n').filter((x) => x !== '');
    if (!isSha(head) || pageOn !== READY || tipOf(W, 'HEAD^') !== READY || page.length !== 1 || !page[0]?.endsWith('-PROOF.md')) {
      err('✗ something moved the merged tree after its tests. Nothing was pushed.\n');
      return false;
    }
    READY = head;
    return true;
  };
  /** validateCombined, and for an agreed commit: what was tested is what is pushed */
  const validateStill = (stage: string): boolean => {
    const before = tipOf(W, 'HEAD');
    if (!validateCombined(stage)) return false;
    READY = before;
    if (ONLY === '' || (isSha(before) && tipOf(W, 'HEAD') === before)) return true;
    err(`✗ the tests moved the merged tree to another commit (${stage}). Nothing was pushed.\n`);
    return false;
  };
  /** 0 = merged, pushed and the local base moved; else the exit code */
  const mergeAndPush = (): number => {
    out(`▶ merging '${BRANCH}' into '${BASE}'…\n`);
    agreed();
    if (inherit('git', ['-C', W, 'merge', '--no-ff', ONLY || BRANCH, '-m', `Merge ${BRANCH} into ${BASE}`]) !== 0) {
      const conflicts = conflictList(W);
      git(W, ['merge', '--abort']);
      err(`✗ merge conflict with '${BASE}' — aborted, '${BASE}' left clean. Conflicts: ${conflicts || '?'}\n`);
      err(`  Resolve in the worktree: git -C ${DEST} merge ${BASE}, fix conflicts, commit, then re-run finish.\n`);
      return 1;
    }
    if (!repairPlanning('the phase merge')) return 1;
    if (!validateStill('combined tree after phase merge')) return 1;
    if (!withPage()) return 1;

    if (HAS_ORIGIN) {
      out(`▶ pushing '${BASE}'…\n`);
      let pushed = false;
      for (let attempt = 1; attempt <= 3; attempt++) {
        if (inherit('git', ['-C', W, 'push', 'origin', `${ONLY === '' ? 'HEAD' : READY}:refs/heads/${BASE}`, '--quiet']) === 0) {
          pushed = true;
          break;
        }
        out(`  push rejected (parallel session moved '${BASE}') — merging origin/${BASE} and retrying…\n`);
        // the page tells of the merge before this one: off it goes, a new one follows the new tests
        if (pageOn !== '' && git(W, ['reset', '-q', '--keep', pageOn]).status !== 0) {
          err('✗ the proof page of the first try could not be taken back — nothing was pushed; re-run finish.\n');
          return 1;
        }
        pageOn = '';
        // fetch + merge rather than pull: on a detached HEAD pull would title the merge "… into HEAD"
        const url = chomp(git(W, ['remote', 'get-url', 'origin']).stdout).replace(/\/$/, '').replace(/\.git$/, ''); // as git names it
        const fetched = inherit('git', ['-C', W, 'fetch', '--quiet', 'origin', BASE]) === 0;
        // the push of an earlier try that was killed, or this one's after all: its merge counts, and this one's is thrown away
        if (fetched && ONLY !== '' && isIn(W, ONLY, `refs/remotes/origin/${BASE}`)) {
          out(`• '${BRANCH}' is in '${BASE}' already, from an earlier try: nothing is merged again\n`);
          if (inherit('git', ['-C', W, 'checkout', '-q', '--detach', `refs/remotes/origin/${BASE}`]) !== 0) return 1;
          READY = tipOf(W, 'HEAD');
          if (!isSha(READY)) return 1;
          pushed = true;
          break;
        }
        if (
          !fetched ||
          inherit('git', ['-C', W, 'merge', '--no-ff', '--no-edit', '-m', `Merge branch '${BASE}' of ${url}`, `origin/${BASE}`]) !== 0
        ) {
          const conflicts = conflictList(W);
          git(W, ['merge', '--abort']);
          err(`✗ conflict syncing with origin/${BASE} — aborted, '${BASE}' left clean. Conflicts: ${conflicts || '?'}\n`);
          err(`  Resolve: ${resolveIn(`origin/${BASE}`)}.\n`);
          return 1;
        }
        // This pull is the divergence case union handles worst — another session moved the base branch under us.
        if (!repairPlanning(`the origin/${BASE} sync`)) return 1;
        if (!validateStill('combined tree after remote retry')) return 1;
        if (!withPage()) return 1;
      }
      if (!pushed) {
        err(`✗ could not push '${BASE}' after 3 attempts — nothing was pushed; re-run finish later.\n`);
        return 1;
      }
    } else {
      out("• no 'origin' remote — skipping push\n");
    }

    // Bring the local base (the main checkout) up to the merge. Its own uncommitted edits may be in the way: with an
    // origin the merge is safe there and the main checkout catches up later; without one, the merge would be lost.
    MERGED = ONLY === '' ? chomp(git(W, ['rev-parse', 'HEAD']).stdout) : READY;
    const other = ONLY !== '' && chomp(git(MAIN, ['branch', '--show-current']).stdout) !== BASE;
    if (other) {
      err(`⚠ the main checkout is not on '${BASE}' any more: it was not touched.${HAS_ORIGIN ? ` '${BRANCH}' IS merged and pushed.` : ` Nothing was merged into '${BASE}'.`}\n`);
      if (!HAS_ORIGIN) return 1;
    } else if (inherit('git', ['-C', MAIN, 'merge', '--ff-only', '-q', MERGED]) === 0) mainMoved = true;
    else if (!HAS_ORIGIN) {
      err(`✗ the main checkout has uncommitted changes in the way — commit or stash them, then re-run finish. Nothing was merged into '${BASE}'.\n`);
      return 1;
    } else {
      err(`⚠ the main checkout was not moved to the merge: it has uncommitted changes in the way. '${BRANCH}' IS merged and pushed.\n`);
      err(`  Once those changes are committed or put away: git -C "${MAIN}" pull --ff-only origin ${BASE}\n`);
    }
    landed = true;
    if (KIND === 'phase') reportDeferredUat(W, BRANCH);

    // ── the knowledge base: fold the landed <P>-DOMAIN.md (docs/plan-gsdt-domain.md §8) ──
    // After the merge and the push, so it never holds a landing back; a failure only warns. In the main checkout, or in
    // the merged tree when the main checkout stayed behind (its HEAD does not have the phase).
    foldAfterLanding(mainMoved ? MAIN : W, BASE, BRANCH, HAS_ORIGIN);
    return 0;
  };
  let mrc: number;
  try {
    mrc = mergeAndPush();
  } finally {
    if (TMP !== '') {
      git(MAIN, ['worktree', 'remove', '--force', W]);
      rmSync(TMP, { recursive: true, force: true });
      git(MAIN, ['worktree', 'prune']);
    } else if (!landed) {
      // Nothing reached the base branch: put the phase worktree back on its branch, as it was.
      if (git(W, ['checkout', '-q', BRANCH]).status !== 0) {
        err(`  ${DEST} is left on the merge attempt (detached). Back to the branch: git -C "${DEST}" checkout -f ${BRANCH}\n`);
      }
    }
  }
  if (mrc !== 0) return mrc;

  if (ONLY !== '' && !isIn(MAIN, ONLY, HAS_ORIGIN ? `refs/remotes/origin/${BASE}` : `refs/heads/${BASE}`)) fail(`error: '${BRANCH}' is not in '${BASE}' after all. The worktree and the branch are kept.`);
  return tidy(mainMoved, MERGED, unverified);

  /** After the landing: the worktree and the branch go. It may run again after a kill, and never merges or pushes. */
  function tidy(mainMoved: boolean, MERGED: string, unverified: string | undefined): number {
    out('▶ removing worktree + branch…\n');
    if (there()) {
      // The worktree was clean when the finish began, so new files in it now came from the finish's own test run (coverage,
      // caches). Its work is merged and pushed by now: those go. Anything else is kept, with the branch — and the finish still
      // succeeds, since the merge is already on origin.
      const seen = git(DEST, ['status', '--porcelain', ...(ONLY === '' ? [] : ['--untracked-files=all'])]);
      if (ONLY !== '' && seen.status !== 0) fail(`error: could not look into ${DEST}: it is kept. The phase IS merged.`);
      const left = chomp(seen.stdout);
      const leftLines = left.split('\n');
      if (ONLY !== '') {
        const ref = keepDetached(DEST, BRANCH);
        if (ref !== '') err(`⚠ ${DEST} stood on a commit that was on no branch: it is kept as ${ref}\n`);
      }
      if (ONLY !== '' && left !== '' && leftLines.every((l) => l.startsWith('?? '))) {
        git(DEST, ['checkout', '-q', BRANCH]);
        err(`⚠ ${DEST} has new files since the finish began, from the tests or from you — kept it and '${BRANCH}':\n`);
        for (const l of leftLines) err(`${l.replace(/^\?\? /, '    ')}\n`);
        err('  The phase IS merged. Once you have looked at them:\n');
        err(`    git worktree remove --force "${DEST}" && git branch -D ${BRANCH}\n`);
        return 0;
      }
      if (left !== '' && leftLines.some((l) => !l.startsWith('?? '))) {
        git(DEST, ['checkout', '-q', BRANCH]); // back on its branch when the changes allow it; else it stays on the merge
        err(`⚠ ${DEST} has changes made while the finish ran — kept it and '${BRANCH}':\n`);
        toStderr('git', ['-C', DEST, 'status', '--short']);
        if (unverified !== undefined) err(`⚠ phase ${unverified} merged but not marked complete — /gsd-verify-work ${unverified}\n`);
        err('  The phase IS merged and pushed. Once you have looked at them:\n');
        err(`    git worktree remove --force "${DEST}" && git branch -D ${BRANCH}\n`);
        return 0;
      }
      if (left !== '') {
        out('• removing files the tests left in the worktree:\n');
        for (const l of leftLines) out(`${l.replace(/^\?\? /, '    ')}\n`);
      }
      // Windows cannot delete a folder that is some process's working directory, and this one may be run from inside it.
      try {
        process.chdir(MAIN);
      } catch {
        /* the removal then reports what it cannot do */
      }
      // of an agreed commit nothing goes by force: git itself refuses when something came in the meantime
      if (ONLY !== '') {
        if (inherit('git', ['-C', MAIN, '-c', 'status.showUntrackedFiles=all', 'worktree', 'remove', DEST]) !== 0) fail(`error: git did not remove ${DEST}: it is kept, with '${BRANCH}'. The phase IS merged.`);
      }
      const rc = ONLY !== '' ? 0 : inherit('git', ['-C', MAIN, 'worktree', 'remove', '--force', DEST]);
      if (rc !== 0) {
        // Seen live: "failed to delete '<dest>': Directory not empty" — something still running from the worktree (a dev
        // server, a watcher, a test daemon) wrote new files while git deleted it. The work is merged and pushed and the tree
        // was clean: delete the folder ourselves (rmSync retries ENOTEMPTY/EBUSY), then let git forget it, then the branch.
        if (!there() || normalizePath(path.resolve(DEST)) === normalizePath(path.resolve(MAIN))) return rc;
        out('• git could not delete the worktree folder — deleting it again…\n');
        try {
          rmSync(DEST, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
        } catch (e) {
          err(`✗ could not delete ${DEST}: ${(e as Error).message}\n`);
        }
        inherit('git', ['-C', MAIN, 'worktree', 'prune']);
        if (there() || worktreeOf(MAIN, BRANCH) !== '') {
          err(`✗ ${DEST} is still there — is something still running in it? The phase IS merged and pushed. Stop it, then:\n`);
          err(`    rm -rf "${DEST}" && git -C "${MAIN}" worktree prune && git -C "${MAIN}" branch -D ${BRANCH}\n`);
          return rc;
        }
      }
    } else {
      out('• worktree already removed — cleaning up the branch only\n');
      inherit('git', ['-C', MAIN, 'worktree', 'prune']);
    }
    // `branch -d` checks the main checkout's HEAD, which stays behind when its edits were in the way: then check the merge.
    const merged = mainMoved || git(MAIN, ['merge-base', '--is-ancestor', BRANCH, MERGED]).status === 0;
    if (ONLY !== '') {
      // only while no other worktree is on it, and it is still at that commit
      if (worktreeOf(MAIN, BRANCH) !== '' || git(MAIN, ['update-ref', '-d', `refs/heads/${BRANCH}`, ONLY]).status !== 0) fail(`error: '${BRANCH}' has other commits since, or another worktree is on it: it is kept. The phase IS merged.`);
      git(MAIN, ['config', '--remove-section', `branch.${BRANCH}`]);
      out(`✅ '${BRANCH}' merged into '${BASE}'${HAS_ORIGIN ? ', pushed,' : ''} and cleaned up.\n`);
      if (unverified !== undefined) err(`⚠ phase ${unverified} merged but not marked complete — /gsd-verify-work ${unverified}\n`);
      return 0;
    }
    const rc = inherit('git', ['-C', MAIN, 'branch', mainMoved || !merged ? '-d' : '-D', BRANCH]);
    if (rc !== 0) return rc;

    out(`✅ '${BRANCH}' merged into '${BASE}', pushed, and cleaned up.\n`);
    if (unverified !== undefined) err(`⚠ phase ${unverified} merged but not marked complete — /gsd-verify-work ${unverified}\n`);
    return 0;
  }
}

/**
 * Fold the phase files that just landed into `.planning/domain/`, commit, push. A rejected push:
 * take the fold commit back, fast-forward, fold again — three tries; then take it back and warn,
 * so the base stays equal to origin and the next fold picks the files up. `checkout` is the main checkout, or a
 * detached worktree at the pushed merge. Never fails the finish.
 */
export function foldAfterLanding(checkout: string, BASE: string, BRANCH: string, hasOrigin: boolean): void {
  if (git(checkout, ['cat-file', '-e', `HEAD:${DOMAIN_DIR}/INDEX.md`]).status !== 0) return; // no knowledge base
  const takeBack = (commit: string): boolean => chomp(git(checkout, ['rev-parse', 'HEAD']).stdout) === commit && git(checkout, ['reset', '-q', '--keep', 'HEAD~1']).status === 0;
  for (let attempt = 1; attempt <= 3; attempt++) {
    const r = domainFold(checkout, { message: `domain: fold what ${BRANCH} learned` });
    for (const m of r.malformed) err(`⚠ the fold skipped a line that is not a fact line: ${m}\n`);
    if (!r.ok) {
      err(`⚠ fold failed — ${r.error}. ${DOMAIN_DIR}/ is as HEAD has it; in the main checkout: gsdt-domain fold\n`);
      return;
    }
    if (r.commit === '') return; // nothing to fold
    const report = (pushed: boolean): void => {
      out(`• folded ${r.files.length} phase file(s) into ${DOMAIN_DIR}/: ${r.added} line(s) added, ${r.changed} changed${pushed ? ', pushed' : ' (not pushed: no origin)'}\n`);
      for (const k of r.clashes) err(`⚠ a clash in the knowledge base: ${k} — two phases said different things; both are disputed now. Ask the user which holds, then in the main checkout: gsdt-domain resolve ${k}\n`);
    };
    if (!hasOrigin) {
      report(false);
      return;
    }
    if (git(checkout, ['push', '-q', 'origin', `HEAD:refs/heads/${BASE}`]).status === 0) {
      report(true);
      return;
    }
    if (!takeBack(r.commit)) {
      err(`⚠ the fold's push was rejected and its commit could not be taken back — '${BASE}' has the fold commit ${r.commit.slice(0, 12)}, not pushed; push it, or reset it and run gsdt-domain fold\n`);
      return;
    }
    if (attempt === 3 || git(checkout, ['pull', '-q', '--ff-only', 'origin', BASE]).status !== 0) break;
  }
  err(`⚠ the fold could not be pushed to '${BASE}' (taken back; '${BASE}' is as origin has it). The phase file stays unfolded: run gsdt-domain fold in the main checkout later\n`);
}
