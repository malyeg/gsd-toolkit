// gsdt-migrate — move a repo to the gsdt-* command names (gsd-toolkit 0.10.0).
// Port of the bash bin/gsdt-migrate (kept as the parity oracle in
// tests/fixtures/p8-old-bins/). No python, no perl: the settings JSON is edited
// with src/pyjson.ts (python's json bytes), the text rewrites are regexes over
// latin1 text (perl's byte semantics).
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { isatty } from 'node:tty';
import {
  acquireLock,
  base,
  chomp,
  confProviders,
  excludeLocal,
  findMain,
  git,
  GSD_OLD_PREMERGE,
  GSD_OLD_SHIMS,
  gsdPkg,
  isFile,
  lf,
  planningHook,
  wtdir,
  readStdinLine,
} from '../common.ts';
import {
  canonicalBlock,
  ownedBlockGet,
  ownedMarkersValid,
  providerEntryBlock,
  providerInstructionMembers,
  providerUserHookFile,
  replaceOwnedBlock,
  shellQuote,
} from '../provider.ts';
import { PyJsonError, pyDumps, pyLoads, type PyJson } from '../pyjson.ts';
import { legacyInstructionNames, reportInstructionWorktrees } from '../instruction-worktrees.ts';
import { migrateInstructions } from '../instruction-migration.ts';
import { err, out } from '../stdio.ts';

export const HELP = `
gsdt-migrate — move a repo to the gsdt-* command names (gsd-toolkit 0.10.0).

Before 0.10.0 the toolkit's commands were gsd-*, the same start as every
gsd-core skill. They are gsdt-* now, with no old-name aliases, so a repo set
up before keeps files and settings that name the old commands. This moves
them. Run it in the repo (any checkout; it works on the main one).

Usage:
  gsdt-migrate             dry run: list command renames and flag pending
                           instruction migrations (exit 1 if work remains)
  gsdt-migrate --apply     rename commands, then offer to commit the repo
                           files it changed (steps 1-5 only; never pushes,
                           never checks out). On a terminal it asks
                           "Commit these N files? [y/N]"; with no terminal
                           it does not commit and prints the command. It does
                           not commit when one of those files already had
                           uncommitted changes, or when this checkout is not
                           on the base branch.
  --commit                 with --apply: commit without asking. Only the
                           files this run changed, nothing else that is
                           staged or modified. Steps 6-7 are never committed.
  gsdt-migrate --instructions [--verbose | --apply] [--repo DIR]
                           summarize pending changes or blockers (exit 1)
                           or report no migration needed (exit 0).
                           --verbose previews the full proposed AGENTS.md.
                           --apply combines CLAUDE.md and .claude/CLAUDE.md
                           into AGENTS.md and removes the migrated files.
                           Local generated adapters are backed up automatically.
                           Other inputs must be clean and tracked. Never stages or commits.
  gsdt-migrate --instructions --all-worktrees [--repo DIR]
                           read-only report against the local base branch.
                           No fetch or sync. Exit 0 clear, 1 action needed, 2 error.
  gsdt-migrate --untrack-generated-state [--repo DIR]
                           stop tracking .planning/state.json in this
                           checkout. Keep the on-disk copy and stage only
                           its removal from Git. Does not commit.
  gsdt-migrate --check     quiet; exit 1 when the repo or this clone still
                           uses an old name (not step 7: install replaces
                           those hooks, and doctor's T008 sees a stale one)
  --repo DIR               the repo (default: the current directory)
  -h, --help               show this help

What it changes (each only when it is there):
  1. the five shims: scripts/gsd-*.sh → scripts/gsdt-*.sh (a shim you
     edited is reported and left alone)
  2. your pre-merge script: scripts/gsd-premerge-check.sh → gsdt-…
  3. those paths where other tracked files name them (package.json, CI,
     Makefile, .husky/…): exact paths only; never .planning/ or *.md
  4. the repo hook in .claude/settings.json
  5. the toolkit's marked blocks in .gsd/INSTRUCTIONS.md, CLAUDE.md,
     AGENTS.md (text outside the markers is never touched)
  6. this clone's git config: the merge driver's command, the
     gsd-tracker section (→ gsdt-tracker), the post-merge hook
  7. your Claude user settings: the toolkit's --global guard and
     gsdt-rules hooks (only when an old one is there)
What it only reports: open phase worktrees, old names in free text
(.planning/, docs), files you edited by hand.

Steps 6–7 are per clone: each teammate runs gsdt-migrate --apply in their
own clone after the commit with steps 1–5 reaches them.
`;

// The old command names, for the text checks. A name counts when it stands
// alone, or as a scripts/ path; a slash command (/gsd-update is also a
// gsd-core skill) does not. Perl read bytes: \w is ASCII here.
const OLD_NAMES =
  'init|start|list|finish|doctor|update|bootstrap-repo|planning-repair|tracker|ui|codex-wait|batch|batch-report|wt-new|wt-finish|worktree-guard|flow-next|planning-merge|derive-port|rules|new-worktree-feature|finish-worktree-feature|premerge-check';
const OLD_RE = new RegExp(`(?:(?<![A-Za-z0-9_./-])|(?<=scripts/)|(?<=hooks/))gsd-(?:${OLD_NAMES})(?![A-Za-z0-9_-])`);
const PATH_RE_SRC = '(?<![A-Za-z0-9_-])scripts/(?:gsd-(?:new-worktree-feature|finish-worktree-feature|derive-port|planning-repair|premerge-check)\\.sh|hooks/gsd-worktree-guard\\.sh)';

const COMMIT_MSG = 'Switch to gsdt-* toolkit commands';

function readLine(): string | null {
  return readStdinLine();
}

const newName = (p: string): string => p.replace(/(^|\/)gsd-/, '$1gsdt-');
const latin1 = (f: string): string => readFileSync(f, 'latin1');
const modeOf = (f: string): number => statSync(f).mode & 0o7777;

// ── settings JSON (steps 4 and 7) ───────────────────────────────────────────

class PyCrash extends Error {}
const pyW = '[\\p{L}\\p{N}_]'; // python's \w on str

/**
 * The python settings_fix: rename our hooks in place; a hook that then twins
 * one already there is dropped. Returns true when the file changes (and, with
 * apply, it has been rewritten). Anything unreadable or not shaped like
 * settings: false.
 */
export function settingsFix(kind: 'repo' | 'user', file: string, apply: boolean): boolean {
  try {
    return settingsFixInner(kind, file, apply);
  } catch (e) {
    if (e instanceof PyJsonError || e instanceof PyCrash) return false; // python: ValueError → exit 0; traceback → rc 1 (never 3)
    if ((e as NodeJS.ErrnoException).code !== undefined) return false;
    throw e;
  }
}

function settingsFixInner(kind: 'repo' | 'user', file: string, apply: boolean): boolean {
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(readFileSync(file));
  } catch {
    return false;
  }
  const data = pyLoads(text.replace(/\r\n?/g, '\n'));
  if (!(data instanceof Map)) return false;
  const hooks = data.get('hooks');
  if (!(hooks instanceof Map)) return false;
  const repoRx = /scripts\/hooks\/gsd-worktree-guard\.sh/g;
  const userRx = new RegExp(`(?<!${pyW}|-)gsd-(worktree-guard|rules)(?!${pyW}|-)`, 'gu');
  const sub = (c: string): string => {
    if (kind === 'repo') return c.replace(repoRx, 'scripts/hooks/gsdt-worktree-guard.sh');
    const ours = (c.includes('worktree-guard') && c.includes('--global')) || (c.includes('rules') && c.includes('--hook'));
    return ours ? c.replace(userRx, 'gsdt-$1') : c;
  };
  let changed = false;
  for (const [event, groups] of hooks) {
    if (!Array.isArray(groups)) continue;
    const seen = new Set<string>();
    for (const g of groups) {
      if (!(g instanceof Map) || !Array.isArray(g.get('hooks'))) continue;
      const kept: PyJson[] = [];
      for (const h of g.get('hooks') as PyJson[]) {
        if (h instanceof Map && typeof h.get('command') === 'string') {
          const c = sub(h.get('command') as string);
          if (c !== h.get('command')) {
            h.set('command', c);
            changed = true;
          }
          const matcher = g.get('matcher') ?? null;
          if (Array.isArray(matcher) || matcher instanceof Map) throw new PyCrash(); // python: unhashable key
          // python equality: 1 == 1.0 == True; NaN equals nothing (not even itself)
          const mk =
            matcher === null ? 'null' : typeof matcher === 'string' ? `s:${matcher}` : typeof matcher === 'boolean' ? `n:${matcher ? 1 : 0}` : `n:${Number((matcher as { text: string }).text)}`;
          const key = JSON.stringify([mk === 'n:NaN' ? `nan:${seen.size}:${Math.random()}` : mk, c]);
          if (seen.has(key) && c.includes('gsdt-')) {
            changed = true;
            continue;
          }
          seen.add(key);
        }
        kept.push(h);
      }
      g.set('hooks', kept);
    }
    hooks.set(
      event,
      groups.filter((g) => !(g instanceof Map && Array.isArray(g.get('hooks')) && (g.get('hooks') as PyJson[]).length === 0)),
    );
  }
  if (!changed) return false;
  if (!apply) return true;
  const real = realpathSync(file);
  const tmp = `${real}.gsd-tmp`;
  writeFileSync(tmp, `${pyDumps(data)}\n`, 'utf8');
  try {
    chmodSync(tmp, modeOf(real));
  } catch {
    // python ignored it too
  }
  renameSync(tmp, real);
  return true;
}

// ── main ────────────────────────────────────────────────────────────────────

/** Someone besides this clone's user (git var GIT_AUTHOR_IDENT: env, then config) authored a commit on HEAD; the teammates' line is for them. */
function otherCommitters(main: string): boolean {
  const ident = git(main, ['var', 'GIT_AUTHOR_IDENT']);
  if (ident.status !== 0) return true; // who "I" am is unknown: keep the line
  const me = (/<([^>]*)>/.exec(ident.stdout)?.[1] ?? '').toLowerCase();
  const log = git(main, ['log', '--format=%ae', '-n', '2000', 'HEAD']);
  if (log.status !== 0) return false;
  return log.stdout.split('\n').some((e) => e !== '' && e.toLowerCase() !== me);
}

function logicalPwd(): string {
  const cwd = process.cwd();
  const p = process.env.PWD;
  try {
    if (p && realpathSync(p) === realpathSync(cwd)) return p;
  } catch {
    // fall through
  }
  return cwd;
}

function untrackGeneratedState(checkout: string, die: (message: string) => number): number {
  const state = '.planning/state.json';
  const entry = git(checkout, ['ls-files', '--stage', '--', state]);
  if (entry.status !== 0) return die(`could not inspect Git's index for ${state}`);
  if (entry.stdout !== '') {
    if (!/^100(?:644|755) [a-f0-9]+ 0\t\.planning\/state\.json\n$/.test(entry.stdout)) {
      return die(`${state} has a conflicting or unusual index entry; resolve it before migrating`);
    }
    if (git(checkout, ['diff', '--cached', '--quiet', '--', state]).status !== 0) {
      return die(`${state} has staged changes; resolve those changes before migrating`);
    }
  }
  if (git(checkout, ['check-ignore', '--no-index', '-q', '--', state]).status !== 0 &&
    (!excludeLocal(checkout, [state]) || git(checkout, ['check-ignore', '--no-index', '-q', '--', state]).status !== 0)) {
    return die(`could not ignore ${state}; update your Git ignore rules before migrating`);
  }
  if (entry.stdout === '') {
    out(`✔ ${state} is already outside Git's index (any local copy is kept)\n`);
    return 0;
  }
  const result = git(checkout, ['rm', '--cached', '--', state], { inheritStderr: true });
  if (result.status !== 0) return die(`could not untrack ${state}; the worktree file was kept`);
  out(`✔ staged removal of ${state} from Git; the worktree file was kept. Review git diff --cached and commit the staged removal.\n`);
  return 0;
}

export function main(argv: string[]): number {
  let mode: 'dry' | 'apply' | 'check' = 'dry';
  let repo = '';
  let commitFlag = false;
  let untrackState = false;
  let instructions = false;
  let verbose = false;
  let allWorktrees = false;
  let checkFlag = false;
  const die = (msg: string): number => {
    err(`✖ ${msg}\n`);
    return 2;
  };
  for (let i = 0; i < argv.length; ) {
    const a = argv[i] as string;
    if (a === '--apply') {
      mode = 'apply';
      i++;
    } else if (a === '--check') {
      checkFlag = true;
      mode = 'check';
      i++;
    } else if (a === '--all-worktrees') {
      allWorktrees = true;
      i++;
    } else if (a === '--verbose') {
      verbose = true;
      i++;
    } else if (a === '--instructions') {
      instructions = true;
      i++;
    } else if (a === '--untrack-generated-state') {
      untrackState = true;
      i++;
    } else if (a === '--commit') {
      commitFlag = true;
      i++;
    } else if (a === '--repo') {
      if (argv.length - i < 2) return die('--repo needs a directory');
      repo = argv[i + 1] as string;
      i += 2;
    } else if (a === '-h' || a === '--help') {
      out(HELP);
      return 0;
    } else {
      return die(`unknown argument: ${a} (see gsdt-migrate --help)`);
    }
  }

  if (verbose && (!instructions || allWorktrees || mode !== 'dry' || commitFlag || untrackState || checkFlag)) {
    return die('--verbose is only for gsdt-migrate --instructions [--repo DIR] previews');
  }
  if (allWorktrees && (!instructions || mode !== 'dry' || untrackState || commitFlag || checkFlag)) {
    return die('--all-worktrees is read-only. Use gsdt-migrate --instructions --all-worktrees [--repo DIR]');
  }
  if (instructions && (untrackState || commitFlag || checkFlag)) return die('--instructions accepts --verbose, --apply or --all-worktrees with optional --repo DIR');
  if (untrackState && (mode !== 'dry' || commitFlag)) return die('--untrack-generated-state is a separate migration; use it with --repo only');
  if (commitFlag && mode !== 'apply') return die('--commit only works with --apply (see gsdt-migrate --help)');

  const arg = repo || '.';
  const top = git(arg, ['rev-parse', '--show-toplevel']);
  if (top.status !== 0) return die(`not a git repo: ${repo || logicalPwd()}`);
  const MAIN = findMain(arg);
  if (MAIN === '') return die(`could not find the main checkout of ${repo || logicalPwd()}`);

  if (allWorktrees) return reportInstructionWorktrees(MAIN);
  if ((mode === 'apply' || untrackState) && !acquireLock(MAIN)) return 1;
  if (instructions) return migrateInstructions(chomp(top.stdout), {apply: mode === 'apply', verbose, explicitRepo: !!repo});
  if (untrackState) return untrackGeneratedState(chomp(top.stdout), die);

  const pkg = gsdPkg();

  let CHANGES = 0;
  let PROBLEMS = 0;
  let NOTES = '';
  const say = (s: string): void => {
    if (mode !== 'check') out(`${s}\n`);
  };
  // A step's heading is printed with the first line under it: a step with
  // nothing to change prints nothing.
  let heading = '';
  const head = (s: string): void => {
    heading = s;
  };
  const line = (s: string): void => {
    if (heading !== '') say(heading);
    heading = '';
    say(s);
  };
  const change = (s: string): void => {
    CHANGES++;
    line(`  ${s}`);
  };
  const problem = (s: string): void => {
    PROBLEMS++;
    line(`  ✖ ${s}`);
  };
  const note = (s: string): void => {
    NOTES += `  • ${s}\n`;
  };
  const doing = mode === 'apply';

  // The repo files this run changes (relative to MAIN), for the commit. Each is
  // looked at once, BEFORE the first write to it: a path that already had
  // uncommitted changes is never committed by us.
  const repoPaths: string[] = [];
  const dirty: string[] = [];
  const seen = new Set<string>();
  const track = (rel: string, deletes = false): void => {
    if (!doing || seen.has(rel)) return;
    seen.add(rel);
    const stat = git(MAIN, ['--literal-pathspecs', 'status', '--porcelain', '-z', '--', rel]).stdout;
    if (deletes && stat.startsWith('??')) return; // untracked and about to go: git knows nothing of it
    if (stat !== '') dirty.push(rel);
    repoPaths.push(rel);
  };

  if (mode !== 'check') out(`gsdt-migrate${mode === 'apply' ? '' : ' (dry run)'} — ${MAIN}\n`);

  // ── 1. shims ──
  head('shims:');
  const oldShims = GSD_OLD_SHIMS.split(' ');
  for (const old of oldShims) {
    if (!isFile(`${MAIN}/${old}`)) continue;
    const nw = newName(old);
    const line2 = latin1(`${MAIN}/${old}`).split('\n')[1] ?? '';
    if (!/^# gsd-(worktrees|toolkit) shim/.test(line2)) {
      problem(`${old}: not the toolkit's shim (edited by hand?) — left alone; rename it to ${nw} and point it at gsdt-* yourself`);
      continue;
    }
    change(`${old} → ${nw}`);
    if (doing) {
      track(old, true);
      track(nw);
      try {
        mkdirSync(path.dirname(`${MAIN}/${nw}`), { recursive: true });
        const dest = `${MAIN}/${nw}`;
        const existed = existsSync(dest);
        const um = process.umask();
        copyFileSync(`${pkg}/shims/${nw}`, dest);
        const cur = existed ? modeOf(dest) : modeOf(`${pkg}/shims/${nw}`) & ~um;
        chmodSync(dest, cur | (0o111 & ~um));
        rmSync(`${MAIN}/${old}`, { force: true });
      } catch {
        // `cp && chmod && rm`: a failure stops the chain
      }
    }
  }

  // ── 2. the pre-merge script ──
  const pmNew = newName(GSD_OLD_PREMERGE);
  if (isFile(`${MAIN}/${GSD_OLD_PREMERGE}`)) {
    if (existsSync(`${MAIN}/${pmNew}`)) {
      problem(`both ${GSD_OLD_PREMERGE} and ${pmNew} exist — keep one (gsdt-finish runs ${pmNew})`);
    } else {
      change(`${GSD_OLD_PREMERGE} → ${pmNew} (your pre-merge script, renamed as it is)`);
      if (doing) {
        track(GSD_OLD_PREMERGE, true);
        track(pmNew);
        try {
          renameSync(`${MAIN}/${GSD_OLD_PREMERGE}`, `${MAIN}/${pmNew}`);
        } catch {
          // mv failed: ignored, as before
        }
      }
    }
  }

  // ── 3. references to those paths in other tracked files ──
  head('references:');
  const grep = git(MAIN, ['grep', '-lIE', 'scripts/(hooks/)?gsd-[a-z-]+\\.sh']);
  const refFiles: string[] = [];
  for (let f of grep.status === 0 || grep.stdout !== '' ? grep.stdout.split('\n') : []) {
    if (f === '') continue;
    if (!isFile(`${MAIN}/${f}`) && f === GSD_OLD_PREMERGE) f = pmNew;
    if (!refFiles.includes(f)) refFiles.push(f);
  }
  // git grep searches tracked files that are on disk: once the pre-merge
  // script is renamed (step 2 above, or an earlier run) the old path is gone
  // and the new one is not tracked yet, so it would be skipped. Look at it too.
  if (isFile(`${MAIN}/${pmNew}`) && !refFiles.includes(pmNew)) refFiles.push(pmNew);
  for (const f of refFiles) {
    if (!isFile(`${MAIN}/${f}`)) continue;
    if (f.startsWith('.planning/') || /\.(md|markdown|txt)$/.test(f) || f === '.claude/settings.json') continue;
    if (oldShims.includes(f)) continue;
    const text = latin1(`${MAIN}/${f}`);
    const pathRe = new RegExp(PATH_RE_SRC);
    const ls = lf(text).split('\n'); // hits listed as the LF file shows them; the rewrite below keeps the file's own endings
    if (ls[ls.length - 1] === '') ls.pop();
    const hits: string[] = [];
    ls.forEach((l, n) => {
      if (pathRe.test(l)) hits.push(`${n + 1}: ${l}`);
    });
    if (hits.length === 0) continue;
    for (const h of hits) change(`${f}:${Buffer.from(h, 'latin1').toString('utf8')}`);
    if (doing) {
      track(f);
      const re = new RegExp(PATH_RE_SRC, 'g');
      writeFileSync(`${MAIN}/${f}`, text.replace(re, (m) => m.replace(/(^|\/)gsd-/, '$1gsdt-')), 'latin1');
    }
  }

  // ── 4. the repo hook ──
  head('repo hook:');
  const settingsStep = (kind: 'repo' | 'user', file: string, label: string): void => {
    if (!isFile(file)) return;
    if (!settingsFix(kind, file, false)) return;
    change(label);
    if (doing) {
      if (kind === 'repo') track('.claude/settings.json');
      settingsFix(kind, file, true);
    }
  };
  settingsStep('repo', `${MAIN}/.claude/settings.json`, '.claude/settings.json: hook scripts/hooks/gsd-worktree-guard.sh → gsdt-worktree-guard.sh');

  // ── 5. the marked blocks ──
  head('instruction blocks:');
  let providers = confProviders(MAIN).replace(/\s/g, '').replace(/,gemini,/g, ',').replace(/^gemini,/, '').replace(/,gemini$/, '').replace(/^gemini$/, '');
  if (providers === '') providers = 'claude';
  const blockStep = (rel: string, kind: string, members: string): void => {
    const f = `${MAIN}/${rel}`;
    if (!OLD_RE.test(ownedBlockGet(f, kind))) return;
    if (!ownedMarkersValid(f, kind)) {
      problem(`${rel}: its gsd-toolkit:${kind} markers are broken — repair the start/end pair, then run gsdt-migrate again`);
      return;
    }
    change(`${rel}: the gsd-toolkit:${kind} block, rewritten with the gsdt-* names`);
    if (!doing) return;
    track(rel);
    const dir = mkdtempSync(path.join(tmpdir(), 'gsd-migrate.'));
    try {
      const tmp = `${dir}/block`;
      const text =
        kind === 'canonical'
          ? canonicalBlock(providers, providers.split(',')[0] as string, base(MAIN), wtdir(MAIN))
          : providerEntryBlock(members);
      writeFileSync(tmp, text, 'utf8');
      replaceOwnedBlock(f, kind, tmp);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };
  blockStep('.gsd/INSTRUCTIONS.md', 'canonical', '');
  for (const f of ['CLAUDE.md', 'AGENTS.md']) {
    let members = providerInstructionMembers(`${MAIN}/${f}`)[0] ?? '';
    if (members === '') {
      // A headerless pre-0.10 block predates shared instructions. Only
      // --instructions may consolidate the two files and their membership.
      members = providers.split(',').filter(p => f === 'CLAUDE.md' ? p === 'claude' : p === 'codex' || p === 'custom').join(',');
    }
    blockStep(f, 'provider', members || 'claude');
  }

  // ── 6. this clone's git config + post-merge hook ──
  head('this clone (.git/config):');
  if (chomp(git(MAIN, ['config', '--get', 'merge.gsd-planning.driver']).stdout) === 'gsd-planning-merge %O %A %B %P') {
    change('merge.gsd-planning.driver: gsd-planning-merge → gsdt-planning-merge (the driver key stays gsd-planning)');
    if (doing) git(MAIN, ['config', 'merge.gsd-planning.driver', 'gsdt-planning-merge %O %A %B %P']);
  }
  const oldKeys = chomp(git(MAIN, ['config', '--local', '--get-regexp', '^gsd-tracker\\.']).stdout);
  if (oldKeys !== '') {
    change(`git config section gsd-tracker → gsdt-tracker (${oldKeys.split('\n').length} key(s))`);
    if (doing) {
      for (const kv of oldKeys.split('\n')) {
        const sp = kv.indexOf(' ');
        const k = sp < 0 ? kv : kv.slice(0, sp);
        const v = sp < 0 ? '' : kv.slice(sp + 1);
        const nk = `gsdt-tracker.${k.slice('gsd-tracker.'.length)}`;
        if (git(MAIN, ['config', '--local', '--get', nk]).status !== 0) git(MAIN, ['config', '--local', nk, v]);
      }
      git(MAIN, ['config', '--local', '--remove-section', 'gsd-tracker']);
    }
  }
  const hook = planningHook(MAIN);
  if (isFile(hook.path) && latin1(hook.path).includes('gsd-planning-repair')) {
    change(`${hook.label}: gsd-planning-repair → gsdt-planning-repair`);
    if (doing) {
      writeFileSync(
        hook.path,
        latin1(hook.path).replace(/(?<![A-Za-z0-9_-])gsd-(planning-repair|bootstrap-repo)(?![A-Za-z0-9_-])/g, 'gsdt-$1'),
        'latin1',
      );
    }
  }

  // ── 7. the user's Claude settings ──
  const userSettings = providerUserHookFile('claude') ?? '';
  if (mode !== 'check' && userSettings !== '') {
    head('your Claude settings:');
    settingsStep('user', userSettings, `${userSettings}: the toolkit's hooks gsd-worktree-guard / gsd-rules → gsdt-*`);
  }

  // ── only reported ──
  let wt = '';
  for (const line of git(MAIN, ['worktree', 'list', '--porcelain']).stdout.split('\n')) {
    if (line.startsWith('worktree ')) wt = line.slice(9);
    else if (line.startsWith('branch refs/heads/')) {
      const br = line.slice('branch refs/heads/'.length);
      if (wt === MAIN) continue;
      if (!/^(phase|batch)-/.test(br)) continue;
      if (oldShims.some((o) => isFile(`${wt}/${o}`))) {
        note(`open worktree ${br} still has the old files: commit this migration on the base branch, then merge it into ${br} (or finish ${br} first)`);
      }
    }
  }

  const free: string[] = [];
  const ls = git(MAIN, ['ls-files', '--', '.planning', '*.md', '*.markdown', '*.txt']);
  for (const f of ls.status === 0 ? ls.stdout.split('\n') : []) {
    if (f === '' || !isFile(`${MAIN}/${f}`)) continue;
    let inBlock = false;
    const lines = lf(latin1(`${MAIN}/${f}`)).split('\n');
    if (lines[lines.length - 1] === '') lines.pop();
    lines.forEach((l, n) => {
      if (/^<!-- gsd-(?:toolkit|worktrees):\w+:start -->$/.test(l)) inBlock = true;
      if (!inBlock && OLD_RE.test(l)) free.push(`${f}:${n + 1}`);
      if (/^<!-- gsd-(?:toolkit|worktrees):\w+:end -->$/.test(l)) inBlock = false;
    });
  }
  if (free.length > 0) {
    note(
      `${free.length} line(s) of free text still name old gsd-* commands (not changed; fix them if you like): ${free
        .slice(0, 8)
        .map((x) => `${x} `)
        .join('')}${free.length <= 8 ? '' : '…'}`,
    );
  }

  // ── result ──
  if (mode === 'check') return CHANGES === 0 && PROBLEMS === 0 ? 0 : 1;
  if (NOTES !== '') out(`\nnotes:\n${NOTES}`);
  out('\n');
  const none = CHANGES === 0 && PROBLEMS === 0;
  // Command renames target MAIN. Instruction migration is checkout-local,
  // so point to the affected checkout even when invoked via --repo.
  if (mode === 'dry' || none) {
    if (CHANGES !== 0) out(`${CHANGES} change(s). Nothing changed yet — run: gsdt-migrate --apply\n`);
    if (PROBLEMS !== 0) out(`${PROBLEMS} item(s) need a hand fix (✖ above).\n`);
    const selected = chomp(top.stdout);
    let pending = false;
    for (const dir of new Set([selected, MAIN])) {
      const names = legacyInstructionNames(dir);
      if (!names.length) continue;
      pending = true;
      const target = repo || selected !== MAIN ? ` --repo ${shellQuote(dir)}` : '';
      out(`⚠ Found ${names.join(', ')}. Preview instruction migration with gsdt-migrate --instructions${target}\n`);
    }
    if (none && !pending) out('✔ nothing to migrate: this repo uses the gsdt-* names\n');
    return mode === 'dry' && (!none || pending) ? 1 : 0;
  }
  let failed = false;
  if (CHANGES !== 0) {
    const q = (ps: string[]): string => ps.map(shellQuote).join(' ');
    const byHand = (ps: string[]): string =>
      `git -C '${MAIN}' add -A -- ${q(ps)} && git -C '${MAIN}' commit -m '${COMMIT_MSG}' -- ${q(ps)}`;
    const paths = repoPaths;
    const lines: string[] = [];
    const interactive = isatty(0) && isatty(1);
    const wanted = commitFlag || interactive;
    let committed = false;
    let blocked = false;
    if (paths.length > 0) {
      if (dirty.length > 0) {
        blocked = true;
        lines.push('not committing: these files had uncommitted changes before the migration:');
        for (const d of dirty) lines.push(`  ${d}`);
      } else {
        const cur = chomp(git(MAIN, ['branch', '--show-current']).stdout);
        if (cur !== base(MAIN)) {
          blocked = true;
          if (wanted) lines.push(`not committing: this checkout is on '${cur}', not the base branch '${base(MAIN)}'`);
        }
      }
      if (!blocked && wanted) {
        const letter = (rel: string): string =>
          !existsSync(`${MAIN}/${rel}`) ? 'D' : git(MAIN, ['cat-file', '-e', `HEAD:${rel}`]).status === 0 ? 'M' : 'A';
        out(`files to commit (${paths.length}):\n`);
        for (const rel of [...paths].sort()) out(`  ${letter(rel)} ${rel}\n`);
        let yes = commitFlag;
        if (!yes) {
          out(`Commit these ${paths.length} files? [y/N] `);
          yes = /^y(es)?$/i.test((readLine() ?? '').trim());
        }
        if (yes) {
          const lit = ['--literal-pathspecs'];
          const add = git(MAIN, [...lit, 'add', '-A', '--', ...paths]);
          const com = add.status === 0 ? git(MAIN, [...lit, 'commit', '-m', COMMIT_MSG, '--', ...paths]) : add;
          if (com.status === 0) {
            committed = true;
            lines.push(`commit ${chomp(git(MAIN, ['rev-parse', '--short', 'HEAD']).stdout)}: ${COMMIT_MSG} (${paths.length} files)`);
            lines.push(`push when ready: git -C '${MAIN}' push`);
          } else {
            failed = true;
            lines.push('✖ the commit failed:');
            for (const l of `${com.stderr}${com.stdout}`.split('\n')) if (l !== '') lines.push(`  ${l}`);
          }
        }
      }
    }
    out(`✔ migrated to gsdt-* (${CHANGES} change(s), ${committed ? 'committed' : 'not committed'})\n`);
    for (const l of lines) out(`${l}\n`);
    if (!committed && paths.length > 0) out(`to commit by hand:  ${byHand(paths)}\n`);
    if (otherCommitters(MAIN)) out('then each teammate: gsdt-update, then gsdt-migrate --apply in their clone\n');
  }
  if (PROBLEMS !== 0) {
    out(`${PROBLEMS} item(s) still need a hand fix (✖ above); then run gsdt-migrate again.\n`);
    return 1;
  }
  return failed ? 1 : 0;
}
