// gsdt-ui — the UI quality steps gsdt-flow-next asks for in a phase with screens
// (port of the bash bin/gsdt-ui; the help text is the header comment of
// bin/gsdt-ui, read at run time like the bash `usage` did).
//
// Subcommands: design, layout, screens, agree, check, look, approve, sheet, shots, status, walk.
// `check` runs the browser runner as a child process (GSD_UI_RUNNER, else
// `node src/launch.mjs ui-check job.tsv`) and publishes its run folder only
// when the run finished — see the invariant in AGENTS.md: a check that could
// not run records status: error and never leaves an older pass behind.
//
// Bash quirks kept on purpose:
//  - a phase folder is the first `<cand>-*` directory in byte order;
//  - `pages:` entries are split on commas and blanks (no globbing);
//  - the stub runner is run as a command: a missing/non-executable file gives
//    rc 127/126 and a bash-style line in the run's err.txt.
import { carriesOf, productState } from '../carry.ts';
import { createHash } from 'node:crypto';
import { carryHolds, cellsOf, inspectReview, openRow, ownersWord, plansWait, prepareReview, reviewRequired, smallOpen } from '../design-review.ts';
import { rootInstructionProblem } from '../instruction-files.ts';
import { fileNow, lateFiles, leftByOwner } from '../late.ts';
import type { SpawnSyncOptionsWithStringEncoding } from 'node:child_process';
import { SH, WIN, relUnder, spawnSyncX as spawnSync } from '../spawn.ts';
import { closeSync, copyFileSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { constants as osConstants, tmpdir } from 'node:os';
import path from 'node:path';
import { chomp, commandOnPath, confGet, findMain, git, gsdPkg, isDir, isFile, isPlan, leftAsAgreed, lf, SCREENS_NO, screensNo } from '../common.ts';
import { ownerOnly } from '../questions.ts';
import { putWhole } from '../foreman-leave.ts';
import { domainHash, domainHashFile, fileKey, gitIgnored } from '../domain.ts';
import {
  UI_WIDTHS,
  uiAgree,
  uiAgreeText,
  uiPlanChangesDigest,
  uiPlanDeviationProblem,
  uiApprovalState,
  uiCheckList,
  uiCheckState,
  uiDesignState,
  uiDesignKey,
  UI_STYLE_OPTIONS,
  uiExempt,
  uiFields,
  uiFm,
  uiField,
  uiGate,
  uiGates,
  uiGlobalRoot,
  uiInputsState,
  uiReviewProblem,
  uiLayoutState,
  uiLayoutTemplate,
  uiLookLines,
  uiLookSeen,
  uiLookNewest,
  uiLookRead,
  uiLookRepeat,
  okFileOf,
  awkEq,
  uiLookReused,
  uiQuestions,
  uiLookKeys,
  uiProbeDigest,
  uiLookState,
  uiMinFont,
  uiPageHash,
  uiPlaywright,
  uiRules,
  uiScaffoldDesign,
  uiScreensText,
  uiShotsState,
  uiTasks,
  uxRules,
  DESIGN_NO, DESIGN_NO_LIMIT, designNoHalf, designNoRounds, noIsAbout, uiNoText,
} from '../ui.ts';
import type { LookState, TaskDef } from '../ui.ts';
import { held, splitLook } from '../look-split.ts';
import { agreeWaits, designPutOffDigest, openItems, putOffDigest, putOffItems, sheetListed, recordRepair, recordUnasked, recordYes, repairRecorded, repairsUsed, repairStop, repairWaits, ROUND_LIMIT } from '../ui-loop.ts';
import { approvedPictures, preserveApproval, saveGallery } from '../gallery.ts';
import { COMPARE } from '../capture.ts';
import { builtLines, CHANGES_SUFFIX, changesOnSheet, unseenChanges, uiChangesProblem, uiChangesWrite } from '../ui-changes.ts';
import { acceptSheetApply, acceptSheetBlock } from '../accept.ts';

class Quit extends Error {
  code: number;
  constructor(code: number) {
    super(`exit ${code}`);
    this.code = code;
  }
}

const SUBS = 'design, layout, screens, agree, check, look, repair, approve, sheet, shots, status, walk';
const out = (s: string): void => void process.stdout.write(s);
const err = (s: string): void => void process.stderr.write(s);
const echo = (s: string): void => out(`${s}\n`);

function die(msg: string): never {
  err(`✖ ${msg}\n`);
  throw new Quit(1);
}
/** a usage error: exit 64 */
function usageDie(msg: string): never {
  err(`✖ ${msg}\n`);
  throw new Quit(64);
}

/** the header comment of bin/gsdt-ui up to its `set -euo` line, `# ` stripped (bash `usage`) */
export function usageText(pkg: string = gsdPkg()): string {
  let t = '';
  try {
    t = readFileSync(path.join(pkg, 'bin', 'gsdt-ui'), 'utf8');
  } catch {
    return '';
  }
  const ls = t.split('\n');
  if (ls[ls.length - 1] === '') ls.pop();
  let o = '';
  for (let i = 1; i < ls.length; i++) {
    const l = ls[i] as string;
    if (/^set -euo/.test(l)) break;
    o += `${l.replace(/^# ?/, '')}\n`;
  }
  return o;
}

/** now() — `date -u +%Y-%m-%dT%H:%M:%SZ` */
export function now(): string {
  return `${new Date().toISOString().replace(/\.\d+Z$/, 'Z')}`;
}

/** all of the words, on one line for every reader */
const flat = (s: string): string => s.replace(/[\s\x00-\x1f\x7f\x85]+/g, ' ').trim();
/** one_line — newlines, returns and tabs → blanks, first 300 characters */
export function oneLine(s: string): string {
  return Array.from(s.replace(/[\n\r\t]/g, ' ')).slice(0, 300).join('');
}

/** `cmd | sort -u` over base ports found in package.json dev scripts (depth ≤ 3, not in node_modules) */
export function derivePortBases(repoDir: string): string[] {
  const found = new Set<string>();
  const walk = (dir: string, depth: number): void => {
    let ents;
    try {
      ents = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of ents) {
      const full = `${dir}/${e.name}`;
      if (e.isDirectory()) {
        if (depth < 3 && e.name !== 'node_modules') walk(full, depth + 1);
      } else if (e.name === 'package.json' && e.isFile()) {
        let t = '';
        try {
          t = readFileSync(full, 'latin1');
        } catch {
          continue;
        }
        for (const l of t.split('\n')) {
          for (const m of l.matchAll(/gsdt-derive-port(?:\.sh)?[ \t\v\f\r]+[0-9]+/g)) {
            const d = /[0-9]+$/.exec(m[0]);
            if (d) found.add(d[0]);
          }
        }
      }
    }
  };
  walk(repoDir, 1);
  return [...found].sort();
}

type UrlResult = { ok: true; url: string } | { ok: false; error: string };

/** resolve_url — the app address of this phase (`int` = the phase's integer part); checks that it answers */
export function resolveUrl(repoDir: string, layout: string, int: number, probe = true): UrlResult {
  let url = uiField(layout, 'url');
  let from = `url: in ${path.basename(layout)}`;
  if (url === '') {
    url = confGet(repoDir, 'ui_url');
    from = 'ui_url in .gsd.conf';
  }
  if (url === '') {
    url = 'http://localhost:{port}';
    from = 'default';
  }
  if (/\{port:.*\}/.test(url)) {
    const m = /.*\{port:([0-9]+)\}.*/.exec(url);
    if (!m) return { ok: false, error: `${from} has a bad {port:<number>} slot: ${url}` };
    url = url.replace(/\{port:[0-9]+\}/, String(Number(m[1]) + int));
  } else if (url.includes('{port}')) {
    const bases = derivePortBases(repoDir);
    if (bases.length === 0) {
      return {
        ok: false,
        error: `can't tell the app's port: no 'gsdt-derive-port.sh <base>' in a package.json dev script.
  Set it in ${path.basename(layout)}, e.g.:  url: http://localhost:{port:3000}
  (or for every phase, in .gsd.conf:  ui_url = http://localhost:{port:3000})`,
      };
    }
    if (bases.length !== 1) {
      return { ok: false, error: `several base ports in package.json files (${bases.join(' ')}) — say which app this phase uses, in ${path.basename(layout)}:  url: http://localhost:{port:<base>}` };
    }
    url = url.replace('{port}', String(Number(bases[0]) + int));
  }
  const u = url.endsWith('/') ? url.slice(0, -1) : url;
  if (probe) {
    const r = spawnSync('curl', ['-s', ...(WIN ? [] : ['-o', '/dev/null']), '--max-time', '5', `${u}/`], { stdio: 'ignore' }) // Windows: no /dev/null for curl; stdout is ignored anyway;
    if (r.status !== 0) return { ok: false, error: `nothing answers at ${u} — start the app (e.g. npm run dev in this worktree), then re-run` };
  }
  return { ok: true, url: u };
}

/**
 * `ui_reset` of the main checkout's .gsd.conf: a command that sets the test data back before the pictures, so that what an earlier walk
 * bought or booked is not in them. '' = done or not set, else why it failed. Never read from the phase's worktree: a job could write one there.
 */
export function resetData(checkout: string, limit = 300_000): string {
  const main = findMain(checkout) || checkout, command = confGet(main, 'ui_reset');
  if (command === '') return '';
  // in a group of its own, so that what it started ends with it: an old reset must not write on while the next check runs
  // it ends too when this process is stopped (Ctrl-C, a job that is ended): a group of its own gets no signal from ours
  const watched = '(while kill -0 "$1" 2>/dev/null; do sleep 1; done; kill -9 -- -$$) >/dev/null 2>&1 & w=$!; (eval "$2"); r=$?; kill $w 2>/dev/null; exit $r';
  const r = spawnSync(SH, WIN ? ['-c', command] : ['-c', watched, 'ui_reset', String(process.pid), command], { cwd: checkout, timeout: limit, killSignal: 'SIGKILL', maxBuffer: Infinity, encoding: 'utf8', detached: !WIN } as SpawnSyncOptionsWithStringEncoding);
  const late = (r.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT';
  if (late && !WIN && r.pid > 0) try { process.kill(-r.pid, 'SIGKILL'); } catch { /* all gone */ }
  const last = `${r.stdout ?? ''}\n${r.stderr ?? ''}`.trim().split('\n').at(-1)?.slice(0, 300) ?? '';
  const how = late ? `did not end within ${limit >= 60_000 ? `${limit / 60_000} minutes` : `${limit} ms`}` : r.status === null ? `was ended (${r.signal ?? r.error?.message ?? 'unknown'})` : `ended with exit ${r.status}`;
  return r.status === 0 && !late ? '' : `the test data could not be set back: ui_reset in .gsd.conf (${command}) ${how}: ${last || 'no output'}`;
}

/** the LAYOUT pages, each with a leading / */
export function layoutPages(layout: string): string[] {
  return uiField(layout, 'pages')
    .replace(/,/g, ' ')
    .split(/[ \t\n]+/)
    .filter((p) => p !== '')
    .map((p) => (p.startsWith('/') ? p : `/${p}`));
}

/** the job file the runner reads (tab-separated key/value lines) */
export function jobText(o: {
  repo: string; run: string; shotsDir: string; n: string; p: string; url: string; layout: string;
  minFont: number; strict: boolean; code: string; sketch: string; budget: string; globalRoot: string;
  approot: string; approotFrom: string; axe: string; axeVer: string; pages: string[];
  mainButton: string[]; expect: string[]; waive: string[];
  /** spots that change by themselves (src/spots.ts), and where the pictures of the yes are */
  moves?: string[]; before?: string[];
  user?: string; tasks?: TaskDef[]; signin?: TaskDef | null; tasksNone?: string; mode?: string;
  /** `style_page:` of DESIGN.md: '' = the line is empty, null/undefined = there is no such line (check C11 is not run) */
  stylePage?: string | null;
}): string {
  let t = `repo\t${o.repo}\nout\t${o.run}\npublish\t${o.shotsDir}\nphase\t${o.n}\nprefix\t${o.p}\nurl\t${o.url}\n`;
  t += `layout\t${path.basename(o.layout)}\nshots\t${path.basename(o.shotsDir)}\nminfont\t${o.minFont}\nstrict\t${o.strict ? 1 : 0}\n`;
  t += `code\t${o.code}\nsketch\t${o.sketch}\n`;
  if (o.budget !== '') t += `budget\t${o.budget}\n`;
  t += `globalroot\t${o.globalRoot}\n`;
  if (o.approot !== '') t += `approot\t${o.approot}\napproot_from\t${o.approotFrom}\n`;
  if (o.axe !== '') t += `axe\t${o.axe}\naxever\t${o.axeVer}\n`;
  for (const k of ['page', 'main_button', 'expect', 'waive'] as const) {
    const v = k === 'page' ? o.pages : k === 'main_button' ? o.mainButton : k === 'expect' ? o.expect : o.waive;
    for (const x of v) t += `${k}\t${x}\n`;
  }
  for (const x of o.moves ?? []) t += `moves\t${x}\n`;
  for (const x of o.before ?? []) t += `before\t${x}\n`;
  // the jobs to walk (docs/plan-ux.md): one JSON object per line, no tab or newline inside
  if (o.mode !== undefined && o.mode !== '') t += `mode\t${o.mode}\n`;
  if (o.user !== undefined && o.user !== '') t += `user\t${oneLine(o.user)}\n`;
  if (o.tasksNone !== undefined && o.tasksNone !== '') t += `tasksnone\t${oneLine(o.tasksNone)}\n`;
  if (o.stylePage !== undefined && o.stylePage !== null) t += `stylepage\t${oneLine(o.stylePage)}\n`;
  if (o.signin) t += `signin\t${JSON.stringify(o.signin)}\n`;
  for (const x of o.tasks ?? []) t += `task\t${JSON.stringify(x)}\n`;
  return t;
}

function removePictures(dir: string): void {
  let ents;
  try {
    ents = readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of ents) if (e.isFile() && (e.name.endsWith('.png') || e.name === 'index.html')) rmSync(`${dir}/${e.name}`, { force: true });
  rmSync(`${dir}/${COMPARE}`, { recursive: true, force: true });
}
/** the pictures for comparing of a run, to where its pictures went */
function moveCompared(run: string, dir: string): void {
  if (!isDir(`${run}/${COMPARE}`)) return;
  mkdirSync(`${dir}/${COMPARE}`, { recursive: true });
  for (const f of readdirSync(`${run}/${COMPARE}`)) move(`${run}/${COMPARE}/${f}`, `${dir}/${COMPARE}/${f}`);
}

function move(from: string, to: string): void {
  try {
    renameSync(from, to);
  } catch {
    copyFileSync(from, to);
    rmSync(from, { force: true });
  }
}

const readTrim = (f: string): string | null => {
  try {
    return readFileSync(f, 'utf8').replace(/\n+$/, '');
  } catch {
    return null;
  }
};

/** the last three lines of a file, like `tail -3` (newlines at the end dropped) */
function tail3(f: string): string {
  const t = readTrim(f);
  if (t === null) return '';
  return t.split('\n').slice(-3).join('\n');
}

export async function main(argv: string[]): Promise<number> {
  try {
    return run(argv);
  } catch (e) {
    if (e instanceof Quit) return e.code;
    throw e;
  }
}

function run(argv: string[]): number {
  const pkg = gsdPkg();
  const usage = (): string => usageText(pkg);
  const sub = argv[0] ?? '';
  const args = argv.slice(1);
  switch (sub) {
    case '-h':
    case '--help':
    case 'help':
      out(usage());
      return 0;
    case 'design':
    case 'layout':
    case 'screens':
    case 'agree':
    case 'check':
    case 'look':
    case 'repair':
    case 'approve':
    case 'sheet':
    case 'shots':
    case 'status':
    case 'walk':
    case 'validate':
    case 'audit':
    case 'findings':
      break;
    case '':
      err(usage());
      return 64;
    default:
      die(`unknown subcommand: ${sub} (${SUBS})`);
  }
  let N = '';
  let REPO = '';
  let SKIP = '';
  let skipping = false;
  let WAIVE = '';
  let waiving = false;
  let OUT = '';
  let BY = '';
  let byGiven = false;
  let NO = '';
  let reviewNo = false;
  let ANSWER = '';
  let LEFT = '';
  for (let i = 0; i < args.length; i++) {
    const a = args[i] as string;
    switch (a) {
      case '--repo':
        if (args.length - i < 2) die('--repo needs a path');
        REPO = args[++i] as string;
        break;
      case '--skip':
        if (args.length - i < 2 || args[i + 1] === '') die('--skip needs a reason');
        SKIP = args[++i] as string;
        skipping = true;
        break;
      case '--out':
        if (args.length - i < 2 || args[i + 1] === '') die('--out needs a folder');
        OUT = args[++i] as string;
        break;
      case '--waive':
        if (args.length - i < 2 || (args[i + 1] as string).trim() === '') die('--waive needs a reason');
        WAIVE = oneLine(args[++i] as string);
        if (WAIVE.trim() === '') die('--waive needs a reason');
        waiving = true;
        break;
      case '--left':
        if (args.length - i < 2 || !/[\p{L}\p{N}]/u.test(args[i + 1] as string)) usageDie('--left needs who said it, in their words: --left "<who: their words>"');
        LEFT = oneLine(args[++i] as string);
        break;
      case '--by':
        if (args.length - i < 2 || (args[i + 1] as string).trim() === '') usageDie('--by needs who said it, in their words: --by "<who: their words>"');
        BY = oneLine(args[++i] as string);
        byGiven = true;
        break;
      case '--no':
        if (args.length - i < 2 || !/[\p{L}\p{N}]/u.test(args[i + 1] as string)) usageDie('--no needs who said it, in their words: --no "<who: their words>"');
        NO = flat(args[++i] as string); // whole: the planner gets no other words
        break;
      case '--review-no':
        reviewNo = true;
        break;
      case '-h':
      case '--help':
        out(usage());
        return 0;
      default:
        if (a.startsWith('-')) die(`unknown option: ${a}`);
        if (sub === 'screens' && (a === 'yes' || a === 'no')) ANSWER = a;
        else N = a;
    }
  }
  if ((NO !== '' || reviewNo) && sub !== 'agree') die(`${NO !== '' ? '--no' : '--review-no'} goes with agree`);
  if ([byGiven, NO !== '', reviewNo].filter(Boolean).length > 1) usageDie('agree takes one of --by, --no and --review-no');
  const no = ['approve', 'agree', 'screens'].includes(sub) && !reviewNo || (sub === 'repair' && byGiven) ? ownerOnly(`gsdt-ui ${sub}`) : '';
  if (no !== '') die(no);
  if (sub !== 'check' && sub !== 'shots' && skipping) die('--skip goes with check or shots');
  if (waiving && sub !== 'approve') die('--waive goes with approve');
  if (LEFT !== '' && (sub !== 'approve' || waiving)) die('--left goes with approve, and not with --waive');
  if (OUT !== '' && sub !== 'walk') die('--out goes with walk');
  if (byGiven && sub !== 'agree' && sub !== 'screens' && sub !== 'repair') die('--by goes with agree, screens or repair');
  if (sub === 'repair' && byGiven && !/[\p{L}\p{N}]/u.test(BY)) usageDie('--by needs who said it, in their words: --by "<who: their words>"');
  if (sub === 'agree' && !byGiven && NO === '' && !reviewNo) usageDie('agree needs the user\'s yes: gsdt-ui agree [<N>] --by "<who: their words>"');
  if (sub === 'screens' && ANSWER === '') usageDie('screens needs the answer: gsdt-ui screens [<N>] yes|no [--by "<who: their words, or where it is written>"]');
  const top = git(REPO !== '' ? REPO : process.cwd(), ['rev-parse', '--show-toplevel']);
  if (top.status !== 0) die('not inside a git repo');
  const repoDir = top.stdout.replace(/\n+$/, '');

  const instructionProblem = rootInstructionProblem(repoDir);
  if (instructionProblem) die(instructionProblem);
  if (sub === 'design') {
    const had = uiDesignState(repoDir);
    uiScaffoldDesign(repoDir);
    const now = uiDesignState(repoDir);
    if (had === 'missing') {
      echo('✔ .planning/design/DESIGN.md (stub) and .planning/design/refs/ created');
      echo(`  Next: show the user ${UI_STYLE_OPTIONS} style options (/gsd-sketch: one sample screen, ${UI_STYLE_OPTIONS} clearly different styles), write the`);
      echo('  sketch folder in style:, fill each section from the one they pick, then delete the stub line.');
    } else if (now === 'nostyle') {
      echo(`• .planning/design/DESIGN.md has no chosen style — show the user ${UI_STYLE_OPTIONS} style options (/gsd-sketch), then write the sketch folder in style:`);
      echo('  (a look the project already has: style: existing <where it is>)');
    } else if (now === 'badstyle') {
      echo('• style: in .planning/design/DESIGN.md does not name a sketch folder — fix it (e.g. .planning/sketches/001-style)');
    } else if (now === 'fewstyles') {
      echo(`• the style sketch shows fewer than ${UI_STYLE_OPTIONS} options (## Variants in its README) — the user chooses from ${UI_STYLE_OPTIONS}`);
    } else if (now === 'nowinner') {
      echo('• the style sketch has no winner — ask the user to pick one of the options, then mark winner: in its README.md');
    } else if (now === 'stub') {
      echo('• .planning/design/DESIGN.md is still the stub — fill it with the user, then delete the stub line');
    } else {
      echo('✔ .planning/design/DESIGN.md is filled');
      if (uiDesignKey(repoDir, 'style_page') === '') echo('  style_page: is empty — name the page that shows the design system, so gsdt-ui check can hold every page against it (C11)');
    }
    return 0;
  }

  // ── walk: the runner without a phase (docs/plan-ux.md) ─────────────────────
  if (sub === 'walk') {
    if (N === '') die('walk needs a file: gsdt-ui walk <file.md>  (url:, user:, ## Tasks — like a LAYOUT)');
    const file = path.resolve(N);
    if (!isFile(file)) die(`no such file: ${N}`);
    const t = uiTasks(file);
    if (t.problems.length > 0) die(`${path.basename(file)} cannot be walked:\n${t.problems.map((x) => `  - ${x}`).join('\n')}`);
    const pages = layoutPages(file);
    if (t.tasks.length === 0 && pages.length === 0) die(`${path.basename(file)} has nothing to walk: add a ## Tasks section (### T1: <job>, start:, budget:, steps) or pages:`);
    // A walk replaces the pictures in its folder: only a new or empty folder, or one an earlier walk wrote.
    if (OUT !== '') {
      let had: string[] = [];
      try {
        had = readdirSync(path.resolve(OUT));
      } catch {
        had = [];
      }
      if (had.length > 0 && !had.includes('UX-WALK.md')) die(`--out ${OUT} is not empty and no walk wrote it — give a new folder (a walk replaces the pictures in its folder)`);
    }
    const name = path.basename(file).replace(/\.md$/i, '').replace(/[^A-Za-z0-9._-]+/g, '-') || 'walk';
    // Exit 2 = the walk could not run. An older walk in --out must not stay as if it were this one:
    // its pictures go and UX-WALK.md records the error.
    const walkCannot = (dir: string, msg: string): number => {
      if (dir !== '' && isDir(dir)) {
        removePictures(dir);
        rmSync(`${dir}/.run`, { recursive: true, force: true });
        writeFileSync(`${dir}/UX-WALK.md`, `---\nstatus: error\ntaken: ${now()}\nerror: ${oneLine(msg)}\n---\n\n# UX walk: ${name}\n\nThe walk could not run, so nothing is known about these screens.\n`);
      }
      err(`✖ ${msg}\n`);
      if (dir !== '' && isDir(dir)) err(`  recorded in ${dir}/UX-WALK.md (status: error)\n`);
      return 2;
    };
    const given = OUT !== '' ? path.resolve(OUT) : '';
    const RUNNER = process.env.GSD_UI_RUNNER ?? '';
    if (RUNNER === '' && commandOnPath('node') === null) return walkCannot(given, "node is not installed — gsdt-ui walk runs the project's Playwright with Node");
    const u = resolveUrl(repoDir, file, 0);
    if (!u.ok) return walkCannot(given, u.error);
    const URL = (u as { ok: true; url: string }).url;
    let outDir = OUT !== '' ? path.resolve(OUT) : mkdtempSync(path.join(tmpdir(), `gsdt-ux-${name}-`));
    mkdirSync(outDir, { recursive: true });
    outDir = realpathSync(outDir);
    // a folder inside the repo stays local, like <P>-SHOTS/
    const relOut = path.relative(repoDir, outDir);
    if (relOut === '') die('--out cannot be the repo itself — give a folder for the pictures');
    const inRepo = relOut !== '..' && !relOut.startsWith(`..${path.sep}`) && !path.isAbsolute(relOut);
    if (inRepo && !isFile(`${outDir}/.gitignore`)) writeFileSync(`${outDir}/.gitignore`, '*\n');
    echo(`▶ walking ${t.tasks.length} job(s)${pages.length > 0 ? ` and ${pages.length} page(s)` : ''} at ${URL}…`);
    const w = pagesWalk({ repoDir, file, url: URL, outDir, name, reportName: 'UX-WALK.md' });
    if (!w.ok) return walkCannot(outDir, w.error);
    const rc = w.rc;
    const REPORT = w.report;
    echo(rc === 0 ? `✔ every job could be done — ${uiFm(REPORT, 'questions')} question(s)` : `✖ ${uiFm(REPORT, 'failures')} problem(s):`);
    if (rc !== 0) for (const l of uiCheckList(REPORT, 'Failures').slice(0, 20)) echo(`  - ${l}`);
    for (const l of uiCheckList(REPORT, 'Questions').slice(0, 20)) echo(`  ? ${l}`);
    echo(`  report: ${REPORT}`);
    echo(`  sheet:  ${outDir}/index.html`);
    return rc;
  }

  // ── per-phase subcommands ─────────────────────────────────────────────────
  if (N === '') {
    const br = git(repoDir, ['rev-parse', '--abbrev-ref', 'HEAD']).stdout.replace(/\n+$/, '');
    const m = /^phase-([0-9]+(\.[0-9]+)?).*/.exec(br.split('\n')[0] as string);
    N = m ? (m[1] as string) : '';
    if (N === '') die(`no phase number given and '${br}' is not a phase-<N>-* branch`);
  }
  if (!/^[0-9]+(\.[0-9]+)?$/.test(N)) die(`invalid phase number: ${N}`);
  const int = Number(N.split('.')[0]);
  const pad = (v: number): string => String(v).padStart(2, '0');
  const cands = N.includes('.') ? [N, `${pad(int)}.${N.slice(N.indexOf('.') + 1)}`] : [pad(int), String(int)];
  let PD = '';
  let P = '';
  find: for (const c of cands) {
    let names: string[] = [];
    try {
      names = readdirSync(`${repoDir}/.planning/phases`).filter((n) => n.startsWith(`${c}-`)).sort();
    } catch {
      names = [];
    }
    for (const n of names) {
      const d = `${repoDir}/.planning/phases/${n}`;
      if (isDir(d)) {
        PD = d;
        P = c;
        break find;
      }
    }
  }
  if (PD === '') die(`no .planning/phases/<${N}>-* folder in ${repoDir}`);
  const LAYOUT = `${PD}/${P}-LAYOUT.md`;
  const SHOTS_MD = `${PD}/${P}-SHOTS.md`;
  const SHOTS_DIR = `${PD}/${P}-SHOTS`;
  const CHECK_MD = `${PD}/${P}-UI-CHECK.md`;
  const LOOK_MD = `${PD}/${P}-UI-LOOK.md`;
  const APPROVAL_MD = `${PD}/${P}-UI-APPROVAL.md`;
  function approvalGallery(mode: 'show' | 'preview' | 'approve'): { sheet: string; record: string } {
    const sheet = path.join(SHOTS_DIR, 'index.html');
    const html = readFileSync(sheet, 'utf8');
    const withAccept = acceptSheetApply(changesOnSheet(html, PD, P), acceptSheetBlock(PD, P));
    if (withAccept !== html) writeFileSync(sheet, withAccept);
    const cap = uiFm(CHECK_MD, 'capture');
    const gallery = saveGallery(repoDir, PD, P, cap);
    const dir = git(repoDir, ['rev-parse', '--absolute-git-dir']);
    if (dir.status !== 0) throw new Error('could not locate the worktree Git directory');
    const shown = path.join(chomp(dir.stdout), `gsdt-shown-gallery-${P}`);
    const reviewedGallery = gallery.record + '\n' + domainHashFile(path.join(PD, P + '-UI-REVIEW.md')) + (putOffDigest(PD, P) && '\n' + putOffDigest(PD, P));
    if (mode === 'show') writeFileSync(shown, reviewedGallery);
    if (mode === 'approve') {
      if (!isFile(shown)) throw new Error(`the reviewed gallery has not been shown. Run gsdt-ui sheet ${N} and ask for approval`);
      if (readFileSync(shown, 'utf8') !== reviewedGallery) {
        throw new Error(`the gallery changed since it was shown (its pictures, its reviews or the list of what was left out of this phase). Show gsdt-ui sheet ${N} and ask for approval again`);
      }
    }
    return gallery;
  }
  const SPEC_MD = `${PD}/${P}-UI-SPEC.md`;
  const AGREED_MD = `${PD}/${P}-UI-AGREED.md`;
  const SCREENS_MD = `${PD}/${P}-SCREENS.md`;
  const rel = (f: string): string => relUnder(repoDir, f);

  const clearPictures = (): void => {
    if (!isDir(SHOTS_DIR)) return;
    removePictures(SHOTS_DIR);
    rmSync(`${SHOTS_DIR}/.run`, { recursive: true, force: true });
  };
  const checkRecord = (status: string, key: string, text: string): void => {
    let t = `---\nstatus: ${status}\ntaken: ${now()}\n${key}: ${oneLine(text)}\n---\n\n# Phase ${N} UI check\n\n`;
    t +=
      status === 'skipped'
        ? `The rendered pages were not checked. The user accepted that:\n\`gsdt-ui approve ${N} --waive "<reason>"\` records it.\n`
        : `The check could not run, so nothing is known about the pages.\nFix the cause, then run \`gsdt-ui check ${N}\` again.\n`;
    writeFileSync(CHECK_MD, t);
  };
  const cannotRun = (msg: string): never => {
    clearPictures();
    checkRecord('error', 'error', msg);
    err(`✖ ${msg}\n`);
    err(`  recorded in ${rel(CHECK_MD)} (status: error)\n  if the pages cannot be checked at all, ask the user, then: gsdt-ui check ${N} --skip "<reason>"\n`);
    throw new Quit(2);
  };

  const reviews = reviewRequired(PD, P) && uiGates(repoDir) !== 'off';
  const designProblem = (): string => reviews ? inspectReview(repoDir, PD, P, 'validate').problem : '';
  const liveReview = () => {
    const audit = inspectReview(repoDir, PD, P, 'audit');
    if (audit.problem) return audit;
    // The capture in the record can still match a check from an older build.
    const state = uiCheckState(repoDir, PD, P);
    return state === 'passed' ? audit : { ...audit, problem: `screen check is ${state}. Run gsdt-screens check ${N}` };
  };
  /** A no to what a plan changes in the agreed screens: kept for the planner, and the agreed words come back. Asked for twice it does nothing twice. */
  const refuse = (): number => {
    const changes = uiPlanChangesDigest(PD, P), was = fileKey(AGREED_MD, 'spec'), review = inspectReview(repoDir, PD, P, 'validate');
    // a finding that was to be mended before a group, and now it is that group's turn: the user agreed to the screens as they are, the mend is what is open
    const dueIds = changes === '' || fileKey(AGREED_MD, 'changes') === changes ? review.due : [], due = dueIds.length > 0;
    const asItems = (rows: string[]): string[] => rows.map((r) => { const c = cellsOf(r); return flat(`${c[0]}, ${c[1]}, ${c[2]}: ${c[4]}; ${c[5]}. Remedy: ${c[6]}`); });
    // words that name a hole of the list "left as the agreed screens say": the same way to the planner, also when no plan changes a screen or that change is agreed
    const adds = !reviewNo && !due && (changes === '' || fileKey(AGREED_MD, 'changes') === changes) && leftAsAgreed(PD, P).items.some((x) => new RegExp(`\\b${x.id}\\b`, 'i').test(NO));
    if (changes === '' && !due && !adds) die('no plan changes the agreed screens: there is nothing to say no to. A yes to the screens themselves: gsdt-ui agree --by');
    if (was === '') die(`no ${rel(AGREED_MD)}: nothing was agreed that could come back`);
    if (fileKey(AGREED_MD, 'changes') === changes && !due && !adds) die('the user agreed to this change already. Tell the planner what has to be different');
    if (!plansWait(PD, P)) die('every plan of this phase is built: say it as a problem of the test, a gap plan mends it');
    // taken back or committed later, the plans would not be the ones this no is about
    const loose = git(repoDir, ['status', '--porcelain', '--no-renames', '--', PD]).stdout.split('\n').map((l) => l.slice(3)).filter((f) => isPlan(P, path.basename(f.replace(/"$/, ''))));
    if (loose.length > 0) die(`${loose.join(', ')}: changes that are not committed. Commit or undo them first`);
    let by = NO, items = due ? [NO, ...asItems(review.open)] : [NO];
    if (reviewNo) {
      by = DESIGN_NO;
      items = [];
      if (!designNoHalf(PD, P) || (due && !noIsAbout(screensNo(PD, P).at(-1), dueIds))) {
        if (!review.finding && !due) die(`the design review has no open finding of medium or worse about these screens${review.problem ? ` (${review.problem})` : ''}`);
        if (designNoRounds(PD, P, dueIds) >= DESIGN_NO_LIMIT) die(`${DESIGN_NO_LIMIT} rounds with the planner did not settle it: the user decides now, gsdt-ui agree ${N} --no "<who: their words>", or their word in the finding's last cell`);
        items = asItems(review.open);
      }
    }
    const back = [SPEC_MD, review.file].flatMap((file, i) => {
      const right = (t: string): boolean => (i === 0 ? domainHash(t) === was : lf(t).split('\n').includes(`spec: ${was}`));
      if (!isFile(file) || right(readFileSync(file, 'utf8'))) return [];
      if (chomp(git(repoDir, ['status', '--porcelain', '--', file]).stdout) !== '') die(`${rel(file)} has changes that are not committed: commit it first, the agreed words come back in its place`);
      const old = git(repoDir, ['log', '--format=%H', '--', file]).stdout.split('\n').filter(Boolean).map((sha) => git(repoDir, ['show', `${sha}:${rel(file)}`])).find((r) => r.status === 0 && right(r.stdout));
      if (old === undefined && i === 0) die(`the words of ${rel(file)} that were agreed are not in Git: put them back and commit them, then again`);
      // what waits for its group by the owner's word goes along: nobody says it a second time
      return old === undefined ? [] : [{ file, text: i === 0 ? old.stdout : carryHolds(readFileSync(file, 'utf8'), old.stdout, false) }];
    });
    putWhole(`${PD}/${P}-${SCREENS_NO}`, uiNoText(PD, N, P, by, items, due || adds));
    for (const x of back) putWhole(x.file, x.text);
    echo(`✔ ${rel(`${PD}/${P}-${SCREENS_NO}`)} keeps the no for the planner${back.length > 0 ? `; ${back.map((x) => rel(x.file)).join(' and ')} ${back.length > 1 ? 'say' : 'says'} again what was agreed` : ''} — commit ${back.length > 0 ? 'them' : 'it'}. Next: gsdt-flow-next ${N}`);
    return 0;
  };
  switch (sub) {
    case 'findings':
    case 'validate':
    case 'audit': {
      if (sub === 'validate' && !['ok', 'skip'].includes(uiLayoutState(repoDir, PD, P))) die(`finish ${rel(LAYOUT)} before validation`);
      if (sub === 'audit' && uiCheckState(repoDir, PD, P) !== 'passed') die(`run gsdt-screens check ${N} first`);
      let open = false;
      for (const kind of ['validate', 'audit'] as const) {
        if (sub !== 'findings' && sub !== kind) continue;
        const review = kind === 'audit' ? liveReview() : inspectReview(repoDir, PD, P, kind);
        if (sub !== 'findings' && !isFile(review.file)) {
          try { prepareReview(repoDir, review); } catch (e) { die(String(e)); }
          echo(`Created ${rel(review.file)}. Run gsdt-rules skill gsdt-design --part ${kind} and complete the independent review.`);
          return 1;
        }
        echo(`${rel(review.file)} — ${review.problem || 'complete'}`);
        for (const row of review.rows) echo('  ' + row);
        const small = kind === 'validate' && review.problem === '' ? smallOpen(review.rows) : [];
        if (small.length > 0) echo(`Only small findings are open (${small.join(', ')}). Stop changing the sketch for them: every change makes this review stale. They stay on the review's list, not in the UI spec; go on.`);
        if (review.problem.startsWith('stale review') && review.copyable) {
          // Copied by hand with inputs: only after the retest. Paths and digests, never file content.
          echo('  After the retest, replace inputs: and every source: line with:');
          echo('inputs: ' + review.inputs);
          for (const line of review.record) echo(line);
        }
        if (review.problem) open = true;
      }
      return open ? 1 : 0;
    }
    case 'layout':
      if (isFile(LAYOUT)) {
        echo(`• ${rel(LAYOUT)} already exists — state: ${uiLayoutState(repoDir, PD, P)}`);
        return 0;
      }
      uiLayoutTemplate(LAYOUT, N);
      echo(`✔ ${rel(LAYOUT)} created`);
      echo('  Next: take who uses these screens from the personas (gsdt-personas show), agree');
      echo('        with the user the 1–3 jobs they come to do (the gsdt-ux skill says how);');
      echo('        write them in user: and under ## Tasks.');
      echo('  Then: /gsd-sketch the main job as a click-through, let the user try the variants');
      echo('        and pick the winner, then fill');
      echo('        sketch: .planning/sketches/<NNN-name>   and   pages: /path, /other/path');
      echo('        main_button: /path = <button text>      (one line per page; or none)');
      echo('        and make each task exact: start:, budget:, the steps as the winner has them.');
      return 0;

    case 'screens': {
      const by = BY !== '' ? BY : git(repoDir, ['config', 'user.name']).stdout.replace(/\n+$/, '') || 'unknown';
      if (gitIgnored(repoDir, SCREENS_MD)) die(`${rel(SCREENS_MD)} is git-ignored: it would be lost with the worktree`);
      writeFileSync(SCREENS_MD, uiScreensText(N, ANSWER as 'yes' | 'no', oneLine(by)));
      echo(`✔ ${rel(SCREENS_MD)} records: screens ${ANSWER} — commit it; gsdt-flow-next ${N} reads it when no --ui or --no-ui is given`);
      return 0;
    }

    case 'agree': {
      if (!isFile(SPEC_MD)) die(`no ${rel(SPEC_MD)}: there are no screens to agree yet — run /gsd-ui-phase ${N} first`);
      if (gitIgnored(repoDir, AGREED_MD)) die(`${rel(AGREED_MD)} is git-ignored: it would be lost with the worktree`);
      if (NO !== '' || reviewNo) return refuse();
      const issue = agreeWaits(repoDir, PD, P);
      if (issue) die(`${issue}. Run gsdt-screens validate ${N}`);
      const deviation = uiPlanDeviationProblem(PD, P, true);
      if (deviation) die(deviation);
      writeFileSync(AGREED_MD, uiAgreeText(N, P, domainHashFile(SPEC_MD), oneLine(BY), designPutOffDigest(PD, P), uiPlanChangesDigest(PD, P)));
      echo(`✔ ${rel(AGREED_MD)} records the user's yes to the screens of ${rel(SPEC_MD)} — commit it. Next: gsdt-flow-next ${N}`);
      return 0;
    }

    case 'status': {
      const UA = uiAgree(repoDir, PD, P);
      out(`ui_gates    ${uiGates(repoDir)}\n`);
      out(`design      ${uiDesignState(repoDir)}  (.planning/design/DESIGN.md)\n`);
      out(`layout      ${uiLayoutState(repoDir, PD, P)}  (${rel(LAYOUT)})\n`);
      out(`agreed      ${UA.state}${!UA.open && UA.state !== 'ok' && UA.state !== 'nospec' ? ' (the plans came first: not asked)' : ''}  (${rel(AGREED_MD)})\n`);
      out(`check       ${uiCheckState(repoDir, PD, P)}  (${rel(CHECK_MD)})\n`);
      out(`look        ${uiLookState(repoDir, PD, P)}  (${rel(LOOK_MD)})\n`);
      out(`approval    ${uiApprovalState(PD, P)}  (${rel(APPROVAL_MD)})\n`);
      if (isFile(SHOTS_MD)) out(`screenshots ${uiShotsState(PD, P)}  (${rel(SHOTS_MD)}, gsdt-ui shots)\n`);
      const issue = designProblem();
      if (issue) out(`open        design-validate: ${issue}\n`);
      else if (UA.open) out(`open        ui-agree: ${UA.why}\n`);
      else if (uiExempt(repoDir, PD, P)) out('open        nothing — the UI review of this phase is already on the base branch\n');
      else {
        const gate = uiGate(repoDir, PD, P);
        const step = gate.split('|')[0];
        const review = uiCheckState(repoDir, PD, P) === 'passed' && (step === '' || step === 'ui-approve') ? visualReviewProblem() : '';
        if (review !== '') out(`open        ui-review: ${review}\n`);
        else if (step !== '') out(`open        ${step}: ${gate.slice(gate.lastIndexOf('|') + 1)}\n`);
        else out('open        nothing\n');
      }
      return 0;
    }

    case 'check':
      return doCheck();
    case 'look':
      return doLook();
    case 'repair':
      return doRepair();
    case 'approve':
      return doApprove();

    case 'sheet': {
      let sheet = `${SHOTS_DIR}/index.html`;
      try {
        if (isFile(sheet)) {
          if (uiFm(CHECK_MD, 'status') === 'passed') {
            const step = uiGate(repoDir, PD, P).split('|')[0];
            const ready = step !== 'ui-check' && step !== 'ui-look' && step !== 'ux-audit' && !designProblem() && visualReviewProblem() === '';
            sheet = approvalGallery(ready ? 'show' : 'preview').sheet;
          }
        } else if (uiFm(CHECK_MD, 'status') === 'passed' && uiFm(APPROVAL_MD, 'status') === 'approved' && uiApprovalState(PD, P) === 'ok') {
          sheet = preserveApproval(repoDir, PD, P);
        } else {
          die(`no sheet yet — run: gsdt-ui check ${N}`);
        }
      } catch (e) {
        if (e instanceof Quit) throw e;
        die(`could not open the capture gallery: ${(e as Error).message}`);
      }
      echo(sheet);
      const off = putOffItems(PD, P), unseen = unseenChanges(PD, P);
      if (unseen.length > 0) err(`Changed since the last yes, and in no picture — tell the user at the yes:\n${unseen.map((x) => `  - ${x.words} (${x.file})\n`).join('')}`);
      const nobody = lateFiles(mainOf(), repoDir, PD, P).left;
      if (nobody.length > 0) err(`Changed after the last review, and nobody reviewed them — tell the user at the yes:\n${nobody.map((x) => `  - ${x}\n`).join('')}`);
      if (off.length > 0) err(`Found and left out of this phase — tell the user at the yes:\n${off.map((x) => `  - ${x}\n`).join('')}`);
      if (process.stdout.isTTY) {
        const opener = WIN ? 'explorer' : commandOnPath('open') ? 'open' : commandOnPath('xdg-open') ? 'xdg-open' : '';
        if (opener !== '') spawnSync(opener, [sheet], { stdio: 'ignore' });
      }
      return 0;
    }

    default:
      return doShots();
  }

  function doCheck(): number {
    // before anything is overwritten: a repair that was not recorded still counts
    if (recordUnasked(repoDir, PD, P)) err(`⚠ the build changed for open findings without gsdt-ui repair ${N}: recorded as a repair round in ${rel(PD)}/${P}-UI-ROUNDS.md\n`);
    if (skipping) {
      clearPictures();
      checkRecord('skipped', 'skipped', SKIP);
      echo(`✔ ${rel(CHECK_MD)} records the skip: ${SKIP}`);
      echo(`  Next, with the user's yes: gsdt-ui approve ${N} --waive "<reason>"`);
      return 0;
    }
    const pages = layoutPages(LAYOUT);
    if (pages.length === 0) die(`no pages: in ${rel(LAYOUT)} — list the URL paths to check (run: gsdt-ui layout ${N})`);
    const jobs = uiTasks(LAYOUT);
    const sketch = uiField(LAYOUT, 'sketch');
    // jobs written under a skipped sketch are walked like any others; only a skip file with no job
    // (one past the layout step from before the layout step asked for jobs under skip) walks none
    const tasksNone = jobs.none !== '' ? jobs.none : jobs.tasks.length === 0 && /^skip([ \t]|$)/.test(sketch) ? 'the sketch was skipped' : '';
    mkdirSync(SHOTS_DIR, { recursive: true });
    // The pictures stay local (large, change every run); UI-CHECK.md is the record.
    if (!isFile(`${SHOTS_DIR}/.gitignore`)) writeFileSync(`${SHOTS_DIR}/.gitignore`, '*\n');
    const tracked = git(repoDir, ['ls-files', '--', SHOTS_DIR]).stdout.split('\n').find((l) => /\.(png|html)$/.test(l));
    if (tracked) err(`⚠ pictures in ${rel(SHOTS_DIR)}/ are committed — they should stay local: git rm -r --cached "${rel(SHOTS_DIR)}"\n`);

    const RUNNER = process.env.GSD_UI_RUNNER ?? '';
    if (RUNNER === '') {
      if (commandOnPath('node') === null) cannotRun("node is not installed — gsdt-ui check runs the project's Playwright with Node");
      if (!isFile(`${pkg}/src/commands/ui-check.ts`) && !isFile(`${pkg}/dist/commands/ui-check.js`)) cannotRun('src/commands/ui-check.ts is missing from the toolkit — reinstall it (gsdt-update)');
    }
    if (jobs.problems.length > 0) cannotRun(`the jobs in ${path.basename(LAYOUT)} cannot be walked: ${jobs.problems.join('; ')}`);
    const u = resolveUrl(repoDir, LAYOUT, int);
    if (!u.ok) cannotRun(u.error);
    const reset = resetData(repoDir);
    if (reset !== '') cannotRun(reset);
    const URL = (u as { ok: true; url: string }).url;

    const RUN = `${SHOTS_DIR}/.run`;
    rmSync(RUN, { recursive: true, force: true });
    mkdirSync(RUN, { recursive: true });
    let approot = process.env.GSD_PLAYWRIGHT_ROOT ?? '';
    let approotFrom = 'GSD_PLAYWRIGHT_ROOT';
    if (approot === '') {
      approot = uiField(LAYOUT, 'app');
      approotFrom = `app: in ${path.basename(LAYOUT)}`;
    }
    const product = productState(repoDir, PD, P);
    const strict = uiGates(repoDir) === 'strict';
    const axe = `${pkg}/lib/vendor/axe-core/axe.min.js`;
    const axeOn = isFile(axe);
    writeFileSync(
      `${RUN}/job.tsv`,
      jobText({
        repo: repoDir, run: RUN, shotsDir: SHOTS_DIR, n: N, p: P, url: URL, layout: LAYOUT,
        minFont: uiMinFont(repoDir), strict, code: uiInputsState(repoDir, PD, P), sketch,
        budget: process.env.GSD_UI_BUDGET_MS ?? '', globalRoot: uiGlobalRoot(), approot, approotFrom,
        axe: axeOn ? axe : '',
        axeVer: axeOn ? (readTrim(`${pkg}/lib/vendor/axe-core/VERSION`) ?? '').replace(/[ \t\n\r\f\v]/g, '') : '',
        pages, mainButton: uiFields(LAYOUT, 'main_button'), expect: uiFields(LAYOUT, 'expect'), waive: uiFields(LAYOUT, 'waive'),
        moves: uiFields(LAYOUT, 'moves').filter(Boolean), before: [approvedPictures(repoDir, PD, P)].filter(Boolean),
        user: uiField(LAYOUT, 'user'), tasks: jobs.tasks, signin: jobs.signin, tasksNone,
        stylePage: uiDesignKey(repoDir, 'style_page'),
      }),
    );

    echo(`▶ checking ${pages.length} page(s) at ${URL} (3 widths each)${jobs.tasks.length > 0 ? `, then walking ${jobs.tasks.length} job(s)` : ''}…`);
    const rc0 = runRunner(RUNNER, RUN, pkg);
    let rc = rc0;
    if ((rc === 0 || rc === 1) && !isFile(`${RUN}/UI-CHECK.md`)) rc = 2;
    if (rc !== 0 && rc !== 1) {
      let why = readTrim(`${RUN}/error.txt`) ?? '';
      if (why === '') why = tail3(`${RUN}/err.txt`);
      cannotRun(why !== '' ? why : `the runner stopped (exit ${rc}) and wrote no report`);
    }
    // Publish: only a complete run replaces the last pictures and report.
    removePictures(SHOTS_DIR);
    for (const e of readdirSync(RUN, { withFileTypes: true })) {
      if (e.isFile() && (e.name.endsWith('.png') || e.name === 'index.html')) move(`${RUN}/${e.name}`, `${SHOTS_DIR}/${e.name}`);
    }
    moveCompared(RUN, SHOTS_DIR);
    // what earlier checks of the same product files were about: the audit and the owner test hold for it, with the same pictures
    const text = readFileSync(`${RUN}/UI-CHECK.md`, 'utf8'), code = uiFm(`${RUN}/UI-CHECK.md`, 'code'), carries = carriesOf(CHECK_MD, product, code);
    if (product !== '') writeFileSync(`${RUN}/UI-CHECK.md`, text.replace(/^code: .*$/m, (l) => `${l}\nproduct: ${product}${carries.length > 0 ? `\ncarries: ${carries.join(' ')}` : ''}`));
    move(`${RUN}/UI-CHECK.md`, CHECK_MD);
    rmSync(RUN, { recursive: true, force: true });
    const fm = (k: string): string => uiFm(CHECK_MD, k);
    if (rc === 0) {
      const walked = uiCheckList(CHECK_MD, 'Walks').length;
      echo(`✔ passed — capture ${fm('capture')}: ${fm('waived')} waived, ${fm('questions')} question(s), ${fm('unchecked')} not checked${walked > 0 ? `, ${walked} walk(s) of ${jobs.tasks.length} job(s)` : ''}`);
      echo(`  report: ${rel(CHECK_MD)}    sheet: ${rel(SHOTS_DIR)}/index.html`);
      echo(`  Next: gsdt-ui look ${N}`);
    } else {
      echo(`✖ failed — ${fm('failures')} problem(s), ${fm('unchecked')} not checked:`);
      for (const l of uiCheckList(CHECK_MD, 'Failures').slice(0, 20)) echo(`  - ${l}`);
      if (strict) for (const l of uiCheckList(CHECK_MD, 'Not checked').slice(0, 10)) echo(`  - not checked: ${l}`);
      echo(`  report: ${rel(CHECK_MD)}    sheet: ${rel(SHOTS_DIR)}/index.html`);
      echo(`  Fix the page and run gsdt-ui check ${N} again. A finding the user accepts: a waive: line in ${rel(LAYOUT)}.`);
    }
    return rc;
  }

  function doLook(): number {
    const cs = uiCheckState(repoDir, PD, P);
    switch (cs) {
      case 'passed':
        break;
      case 'stale':
        die(`the code or ${path.basename(LAYOUT)} changed after the last check — run: gsdt-ui check ${N}`);
      // falls through (die throws)
      case 'skipped':
        die(`the check was skipped, so there are no pictures to look at — next: gsdt-ui approve ${N} --waive "<reason>"`);
      case 'failed':
        die(`the check failed — fix the page first (see ${rel(CHECK_MD)}), then: gsdt-ui check ${N}`);
      default:
        die(`no passed check yet — run: gsdt-ui check ${N}`);
    }
    sayChanges();
    const cap = uiFm(CHECK_MD, 'capture');
    const probes = uiProbeDigest(CHECK_MD);
    if (isFile(LOOK_MD) && uiFm(LOOK_MD, 'capture') === cap && uiFm(LOOK_MD, 'probes') === probes && !uiLookReused(CHECK_MD, LOOK_MD) && !uiLookRead(LOOK_MD).lost) {
      const state = uiLookState(repoDir, PD, P);
      echo(`• ${rel(LOOK_MD)} is for this capture (${cap}) — state: ${state}`);
      moveOkLines(state);
      return 0;
    }
    // without its side file a look is made new, though its pictures are the same: what was written since would be gone
    if (isFile(LOOK_MD) && uiFm(LOOK_MD, 'capture') === cap && uiLookRead(LOOK_MD).lost && !held(LOOK_MD)) {
      die(`${rel(okFileOf(LOOK_MD))} is missing or was changed, and ${rel(LOOK_MD)} has text that is not committed: commit it first, or bring the side file back`);
    }
    const oldText = isFile(LOOK_MD) ? readFileSync(LOOK_MD, 'utf8') : '';
    const read = uiLookRead(LOOK_MD);
    const old = uiLookNewest(read.answers);
    // what each part of the old look was judged on (its `seen:` line): the same again = its answers stay on their lines.
    // Not when the side file is lost: nobody knows then what was judged
    const judged = read.lost ? new Map<string, string>() : uiLookSeen(oldText);
    const hashes = new Map(uiCheckList(CHECK_MD, 'Picture hashes').map((l) => l.split(' | ') as [string, string]));
    const seenOf = (parts: (string | undefined)[]): string => (parts.includes(undefined) ? '' : createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 16));
    /** one line of the new look. Kept: the answer as it stood, a bad one too. Else it is open, with the old answer under it. */
    const answerLine = (k: string, id: string, same: boolean, asks = ''): string => {
      const x = same ? old.find((l) => `${l.page}|${l.w}|${l.id}` === k && l.asks === asks.trim()) : undefined;
      if (x !== undefined) return `- ${id}: ${x.verdict} — ${x.text}\n`;
      const w0 = was(k, asks);
      return `- ${id}: \n${w0 === '' ? '' : `  was: ${w0}\n`}`;
    };
    /** the answer to the line before; under a number that asks something else now it is no answer to this, and the owner's word has to say what it was about */
    const was = (k: string, asks = ''): string => {
      const x = old.find((l) => `${l.page}|${l.w}|${l.id}` === k);
      return x === undefined || (asks !== '' && x.asks !== asks.trim() && (x.asks !== '' || ownersWord(x.text))) ? '' : `${x.verdict} — ${x.text}`;
    };
    const shotsBase = path.basename(SHOTS_DIR);
    const rules = uiRules(repoDir);
    let t = `---\ncapture: ${cap}\n${probes ? 'probes: ' + probes + '\n' : ''}---\n\n# Phase ${N} UI look\n\n`;
    t += 'Open each picture below and answer every line after its colon with one of:\n\n';
    t += '    ok — <what you saw>          fixed — <what was wrong, what changed>\n';
    t += '    bad — <what is wrong>        n/a — <why the rule does not apply>\n\n';
    t += `An answer needs its text. \`bad\` keeps the step open. Run \`gsdt-ui repair ${N}\`\nbefore changing anything, then fix the page, \`gsdt-ui check ${N}\` and \`gsdt-ui look ${N}\`.\nA bad line this phase did not cause can end with \`; outside: <why>; to-do: <where>\`. Keep the \`## \` and \`- R1:\` parts as they are.\n\n`;
    if (judged.size > 0) t += 'A line that is answered already is about a picture that did not change: judge the empty ones, and change\nanother only when what you changed should show there and does not.\n\n';
    t += '## Rules\n\n';
    for (const r of rules) t += `${r.replace(/^(R[0-9]+)\|/, '$1 — ')}\n`;
    const questions = uiQuestions(CHECK_MD);
    /** the question lines of one picture or walk (`key` = a page or a job id) */
    const asked = (key: string, w: string, same: boolean): string => {
      let o = '';
      for (const q of questions) {
        if (!awkEq(q.page, key) || !awkEq(q.w, w)) continue;
        o += `${answerLine(`${key}|${w}|${q.id}`, q.id, same, q.asks)}  ${q.asks}\n`;
      }
      return o;
    };
    // the walked jobs: held against the ease rules, once per walk (docs/plan-ux.md)
    const walks = uiCheckList(CHECK_MD, 'Walks').map((l) => l.split(' | '));
    const walkShots = uiCheckList(CHECK_MD, 'Walk shots').map((l) => l.split(' | '));
    const ease = uxRules(repoDir);
    if (walks.length > 0) {
      t += '\n## Ease rules\n\n';
      for (const r of ease) t += `${r.replace(/^(E[0-9]+)\|/, '$1 — ')}\n`;
      t += '\nEach job below (`## T<n> at <width>px`) is judged from its pictures, in order, as the\n';
      t += 'person in `user:` meets them — not from the code.\n';
      t += 'E1 needs fresh eyes: you built these screens and know where everything is. Give a\n';
      t += 'helper that has not seen the code only the `user:` line, the name of the job and the\n';
      t += 'pictures one at a time, without the step labels. At each picture it says what it would\n';
      t += 'do next and how sure it is. Write where it guessed another thing, hesitated or gave up\n';
      t += '(the gsdt-ux skill, "review"). How to start one: `gsdt-rules helper`. If no helper\n';
      t += 'can run, tell the user and stop: never answer E1 yourself.\n';
    }
    const user = uiField(LAYOUT, 'user');
    // R10 is about the chosen sketch: another one, or the same one drawn anew, is another question to the same picture
    const chosen = uiField(LAYOUT, 'sketch'), sketch = `${chosen}\n${/^skip\b/.test(chosen) || chosen === '' ? '' : git(repoDir, ['--literal-pathspecs', 'ls-files', '-s', '--', chosen]).stdout}`;
    for (const line of uiCheckList(CHECK_MD, 'Shots')) {
      const f = line.split(' | ');
      const page = f[0] ?? '';
      const w = f[1] ?? '';
      const file = f[2] ?? '';
      const seen = seenOf([hashes.get(file), ...rules, user, sketch]), same = seen !== '' && judged.get(`${page}|${w}`) === seen;
      t += `\n## ${page} at ${w}px\n\npicture: ${shotsBase}/${file}\n${seen === '' ? '' : `seen: ${seen}\n`}\n`;
      for (const r of rules.map((x) => x.split('|')[0] as string)) t += answerLine(`${page}|${w}|${r}`, r, same);
      t += asked(page, w, same);
    }
    for (const wk of walks) {
      const id = wk[0] ?? '';
      const w = wk[1] ?? '';
      const actions = wk[3] ?? '';
      const budget = wk[4] ?? '-';
      t += `\n## ${id} at ${w}px\n\njob: ${wk[2] ?? ''} — ${actions} action(s)${budget !== '-' && budget !== '' ? `, agreed ${budget}` : ''}\n`;
      if (user !== '') t += `user: ${user}\n`;
      // a walk is judged as a whole: every picture, in order, with its step, the job and who does it
      const seen = seenOf([wk[2], actions, budget, user, ...ease, ...walkShots.filter((ws) => ws[0] === id && ws[1] === w).flatMap((ws) => [ws.slice(2, -1).join(' | '), hashes.get(ws[ws.length - 1] ?? '')])]);
      const same = seen !== '' && judged.get(`${id}|${w}`) === seen;
      if (seen !== '') t += `seen: ${seen}\n`;
      t += 'pictures, in order:\n';
      for (const ws of walkShots) {
        if (ws[0] !== id || ws[1] !== w) continue;
        t += `  ${ws[2] ?? ''}. ${ws.slice(3, -1).join(' | ')} — ${shotsBase}/${ws[ws.length - 1] ?? ''}\n`;
      }
      t += '\n';
      for (const r of ease.map((x) => x.split('|')[0] as string)) t += answerLine(`${id}|${w}|${r}`, r, same);
      t += asked(id, w, same);
    }
    writeFileSync(LOOK_MD, t);
    const all = uiLookKeys(repoDir, PD, P).length, kept = uiLookLines(t).length;
    echo(`✔ ${rel(LOOK_MD)} created for capture ${cap}: ${all - kept} line(s) to answer${kept > 0 ? `; ${kept} kept, their pictures did not change` : ''}`);
    echo(`  Open each picture in ${rel(SHOTS_DIR)}/ and answer every line; then commit the file.`);
    return 0;
  }

  // what changed in the code since the yes and stands in no picture is said in words (src/ui-changes.ts)
  function sayChanges(): void {
    const open = uiChangesWrite(repoDir, PD, P, N), why = uiChangesProblem(repoDir, PD, P);
    if (why !== '') echo(`• ${open > 0 ? `${rel(`${PD}/${P}${CHANGES_SUFFIX}`)}: answer ${open} line(s), have a fresh reviewer check each, then commit it — ` : ''}${why}`);
  }

  // A look that is all answered and over the size limit: its ok lines go to the side file. One with the same words on
  // many lines stays whole: those lines may have to be written again.
  function moveOkLines(state: LookState): void {
    if ((state !== 'complete' && state !== 'bad') || uiLookRepeat(LOOK_MD) !== null) return;
    const { moved, why, limit } = splitLook(repoDir, LOOK_MD);
    if (why !== '') echo(`  ${rel(LOOK_MD)} is over ${limit} KiB: ${why}`);
    if (moved > 0) echo(`  ✔ it was over ${limit} KiB: ${moved} ok line(s) moved, word for word, to ${rel(okFileOf(LOOK_MD))} — commit both files`);
  }

  function visualReviewProblem(): string {
    if (uiGates(repoDir) === 'off' || uiExempt(repoDir, PD, P)) return '';
    return uiReviewProblem(PD, P, 'passed');
  }

  // Run before anything is changed for a bad look line or an audit finding (docs/plan-loop-limits.md).
  function doRepair(): number {
    const state = uiCheckState(repoDir, PD, P);
    if (state !== 'passed') die(`the check is ${state}: a repair starts from a build that was checked and judged — run: gsdt-ui check ${N}`);
    const waits = repairWaits(repoDir, PD, P, N);
    if (waits) die(waits);
    const open = openItems(PD, P);
    // the owner's no at the yes is open too, in their words
    if (open.length === 0 && byGiven) open.push(`the owner said no: ${oneLine(BY)}`);
    if (open.length === 0) die(`nothing is open in ${rel(LOOK_MD)}${reviews ? ` or ${path.basename(PD)}/${P}-UX-AUDIT.md` : ''}: no repair is needed`);
    const list = open.map((x) => `  - ${x}\n`).join('');
    if (!repairRecorded(PD, P)) {
      const stop = byGiven ? '' : repairStop(repoDir, PD, P, N);
      if (stop) {
        err(`✖ ${stop}.\n${list}`);
        return 1;
      }
      recordRepair(PD, P, byGiven ? oneLine(BY) : '');
    }
    echo(`✔ repair round ${repairsUsed(PD, P)} (${ROUND_LIMIT} before the owner chooses) — commit ${rel(PD)}/${P}-UI-ROUNDS.md. Repair these, and only these:`);
    out(list);
    const agreed = ['UI-SPEC', 'SPEC', 'CONTEXT'].map((x) => `${P}-${x}.md`).filter((x) => isFile(`${PD}/${x}`));
    if (!agreed.includes(`${P}-SPEC.md`)) agreed.push('the phase in ROADMAP.md');
    echo(`  Keep what was agreed in ${agreed.join(', ')}: read its lines about what you touch first, and try them again after the fix; a test that has to change to pass is a warning (gsdt-rules step ui-look).`);
    echo('  No new behavior, message or paragraph beyond the finding. Then: gsdt-ui check, look, and retest each fix.');
    return 0;
  }

  /** The files that nobody reviewed are let go with the owner's word (src/late.ts). A yes to the screens that holds keeps its date and its words. */
  function leaveFiles(): number {
    const open = uiGate(repoDir, PD, P);
    if (open !== '') die(`the yes to the screens is open itself (${open.slice(open.lastIndexOf('|') + 1)}): gsdt-flow-next ${N}. A yes to the screens lets the files go too`);
    const { left } = lateFiles(mainOf(), repoDir, PD, P);
    if (left.length === 0) die(`there is no file that nobody reviewed and that waits for the user's word: gsdt-flow-next ${N}`);
    const text = lf(readFileSync(APPROVAL_MD, 'utf8')).replace(/^left(_by)?: .*\n/gm, '');
    writeFileSync(APPROVAL_MD, text.replace(/\n---\n/, () => `\n${leftLines(left)}left_by: ${LEFT}\n---\n`));
    echo(`✔ ${rel(APPROVAL_MD)}: ${left.join(', ')} stay${left.length === 1 ? 's' : ''} as reviewed by nobody, with the user's word, until ${left.length === 1 ? 'it changes' : 'one changes'}. The yes to the screens is as it was. Commit it`);
    return 0;
  }
  function mainOf(): string { return findMain(repoDir) || repoDir; }
  /** the line that names them, with the older ones that are still as they were ('' = none) */
  function leftLines(left: string[]): string {
    const all = [...new Set([...leftByOwner(repoDir, PD, P), ...left])];
    return all.length === 0 ? '' : `left: ${JSON.stringify(all.map((f) => fileNow(repoDir, f)))}\n`;
  }

  function doApprove(): number {
    if (LEFT !== '') return leaveFiles();
    const unseen = lateFiles(mainOf(), repoDir, PD, P).left, leftLine = leftLines(unseen); // read while the yes before is still there
    const saidLeft = (): void => { if (unseen.length > 0) echo(`  nobody reviewed ${unseen.join(', ')}: with this yes ${unseen.length === 1 ? 'it stays as it is' : 'they stay as they are'}, and the proof says so`); };
    const later = putOffDigest(PD, P);
    const laterLine = later ? `later: ${later}\n` : '';
    if (reviews) {
      const audit = liveReview();
      const skip = uiCheckState(repoDir, PD, P) === 'skipped' && !isFile(audit.file);
      const issue = (!skip && audit.problem) || designProblem();
      if (issue) die(`${issue}. Run gsdt-screens findings ${N}`);
    }
    const agreement = uiGates(repoDir) === 'off' ? null : uiAgree(repoDir, PD, P, true);
    if (agreement?.open) die(`${agreement.why}. Then gsdt-ui agree ${N} --by "<who: their words>"`);
    const who = git(repoDir, ['config', 'user.name']).stdout.replace(/\n+$/, '') || 'unknown';
    if (waiving) {
      writeFileSync(
        APPROVAL_MD,
        `---\nstatus: waived\nreason: ${oneLine(WAIVE)}\nby: ${who}\napproved: ${now()}\ncapture: ${uiFm(CHECK_MD, 'capture')}\n${laterLine}${leftLine}---\n\n# Phase ${N} UI approval\n\nThe user chose not to look at the pages of this phase.\n`,
      );
      recordYes(PD, P);
      echo(`✔ ${rel(APPROVAL_MD)} records the waiver: ${WAIVE}`);
      saidLeft();
      return 0;
    }
    const gate = uiGate(repoDir, PD, P);
    const step = gate.includes('|') ? gate.slice(0, gate.indexOf('|')) : gate;
    if (step === 'ui-check' || step === 'ui-look') {
      die(`not ready for approval — ${gate.slice(gate.lastIndexOf('|') + 1)}
  (if the user does not want to look: gsdt-ui approve ${N} --waive "<reason>")`);
    }
    if (uiCheckState(repoDir, PD, P) !== 'passed') die(`the check was skipped, so there are no pictures to approve — gsdt-ui approve ${N} --waive "<reason>"`);
    const why = visualReviewProblem();
    if (why !== '') die(`not ready for approval — ${why}. Run /gsd-ui-review ${N} before showing the sheet`);
    const cap = uiFm(CHECK_MD, 'capture');
    let gallery;
    try {
      gallery = approvalGallery('approve');
    } catch (e) {
      die(`could not preserve capture ${cap}: ${(e as Error).message}`);
    }
    const listed = sheetListed(PD, P); // read while the yes before is still there: its changes are on this sheet
    writeFileSync(
      APPROVAL_MD,
      // listed: every point that was on the sheet, so that a later one is known as new (uiApprovalState)
      `---\nstatus: approved\ncapture: ${cap}\ngallery: ${gallery.record}\nby: ${who}\napproved: ${now()}\n${laterLine}listed: ${listed}\n${builtLines(repoDir)}${leftLine}---\n\n# Phase ${N} UI approval\n\nThe user looked at the sheet of capture ${cap} and said yes.\n`,
    );
    recordYes(PD, P);
    echo(`✔ ${rel(APPROVAL_MD)} records the approval of capture ${cap}\n  sheet: ${gallery.sheet}`);
    saidLeft();
    return 0;
  }

  function doShots(): number {
    if (skipping) {
      writeFileSync(SHOTS_MD, `# Phase ${N} screenshots\n\nskipped: ${SKIP}\n`);
      echo(`✔ ${rel(SHOTS_MD)} records the skip: ${SKIP}`);
      return 0;
    }
    const pages = layoutPages(LAYOUT);
    if (pages.length === 0) die(`no pages: in ${rel(LAYOUT)} — list the URL paths to shoot (run: gsdt-ui layout ${N})`);
    const PW = uiPlaywright(repoDir, uiField(LAYOUT, 'app'));
    if (PW === '') {
      die(`Playwright CLI not found. Install it in the app: npm i -D playwright && npx playwright install chromium
  (or: gsdt-ui shots ${N} --skip "<reason>")`);
    }
    const u = resolveUrl(repoDir, LAYOUT, int);
    if (!u.ok) die(`${u.error}\n  (or: gsdt-ui shots ${N} --skip "<reason>")`);
    const URL = (u as { ok: true; url: string }).url;
    mkdirSync(SHOTS_DIR, { recursive: true });
    if (!isFile(`${SHOTS_DIR}/.gitignore`)) writeFileSync(`${SHOTS_DIR}/.gitignore`, '*\n');
    let list = '';
    let n = 0;
    for (const page of pages) {
      const slug = page.replace(/^\//, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/-$/, '') || 'home';
      for (const w of UI_WIDTHS.split(' ')) {
        const h = w === '375' ? 812 : w === '768' ? 1024 : 900;
        const name = `${slug}-${w}-${uiPageHash(page)}.png`;
        const r = spawnSync(PW, ['screenshot', `--viewport-size=${w},${h}`, '--full-page', `${URL}${page}`, `${SHOTS_DIR}/${name}`], { stdio: 'ignore' });
        if (r.status !== 0) die(`screenshot failed: ${URL}${page} at ${w}px (try: ${PW} screenshot ${URL}${page} /tmp/x.png)`);
        list += `- ${path.basename(SHOTS_DIR)}/${name} — ${page} at ${w}px\n`;
        n++;
      }
    }
    let t = `# Phase ${N} screenshots\n\n`;
    t += `taken: ${now()}\nurl: ${URL}\nsketch: ${uiField(LAYOUT, 'sketch')}\n\n`;
    t += `The PNGs are local (not committed). Pictures only: \`gsdt-ui check ${N}\`\nmeasures the pages and is the step gsdt-flow-next asks for.\n\n`;
    t += list;
    writeFileSync(SHOTS_MD, t);
    echo(`✔ ${n} screenshot(s) in ${rel(SHOTS_DIR)}/, recorded in ${rel(SHOTS_MD)}`);
    return 0;
  }
}

/** what a walk of a page file gives back: its exit (0 every job could be done, 1 problems) and report, or why it could not run */
export type PagesWalkRun = { ok: true; rc: number; report: string } | { ok: false; error: string };

/**
 * The runner of `gsdt-ui check` in its walk mode over a LAYOUT-shaped file (url:, user:, pages:,
 * ## Sign in, ## Tasks): the pages pictured and the jobs walked at `url` (the sign-in first), into
 * `outDir` — its earlier pictures and sheet replaced — and the report moved to
 * `<outDir>/<reportName>`. `gsdt-ui walk` and `gsdt-accept audit` (its fresh pictures). `{env:NAME}`
 * values stay in the runner. Never throws for a walk that could not run: `ok: false` with the reason.
 */
export function pagesWalk(o: { repoDir: string; file: string; url: string; outDir: string; name: string; reportName: string }): PagesWalkRun {
  const pkg = gsdPkg();
  const RUNNER = process.env.GSD_UI_RUNNER ?? '';
  if (RUNNER === '' && commandOnPath('node') === null) return { ok: false, error: "node is not installed — the walk runs the project's Playwright with Node" };
  const t = uiTasks(o.file);
  const pages = layoutPages(o.file);
  mkdirSync(o.outDir, { recursive: true });
  const RUN = `${o.outDir}/.run`;
  rmSync(RUN, { recursive: true, force: true });
  mkdirSync(RUN, { recursive: true });
  let approot = process.env.GSD_PLAYWRIGHT_ROOT ?? '';
  let approotFrom = 'GSD_PLAYWRIGHT_ROOT';
  if (approot === '') {
    approot = uiField(o.file, 'app');
    approotFrom = `app: in ${path.basename(o.file)}`;
  }
  const axe = `${pkg}/lib/vendor/axe-core/axe.min.js`;
  const axeOn = isFile(axe);
  writeFileSync(
    `${RUN}/job.tsv`,
    jobText({
      repo: o.repoDir, run: RUN, shotsDir: o.outDir, n: o.name, p: o.name, url: o.url, layout: o.file,
      minFont: uiMinFont(o.repoDir), strict: false, code: '', sketch: '',
      budget: process.env.GSD_UI_BUDGET_MS ?? '', globalRoot: uiGlobalRoot(), approot, approotFrom,
      axe: axeOn ? axe : '',
      axeVer: axeOn ? (readTrim(`${pkg}/lib/vendor/axe-core/VERSION`) ?? '').replace(/[ \t\n\r\f\v]/g, '') : '',
      pages, mainButton: uiFields(o.file, 'main_button'), expect: uiFields(o.file, 'expect'), waive: uiFields(o.file, 'waive'),
      user: uiField(o.file, 'user'), tasks: t.tasks, signin: t.signin, tasksNone: t.none, mode: 'walk',
      stylePage: uiDesignKey(o.repoDir, 'style_page'),
    }),
  );
  let rc = runRunner(RUNNER, RUN, pkg);
  if ((rc === 0 || rc === 1) && !isFile(`${RUN}/UI-CHECK.md`)) rc = 2;
  if (rc !== 0 && rc !== 1) {
    let why = readTrim(`${RUN}/error.txt`) ?? '';
    if (why === '') why = tail3(`${RUN}/err.txt`);
    rmSync(RUN, { recursive: true, force: true });
    return { ok: false, error: why !== '' ? why : `the runner stopped (exit ${rc}) and wrote no report` };
  }
  removePictures(o.outDir);
  for (const e of readdirSync(RUN, { withFileTypes: true })) {
    if (e.isFile() && (e.name.endsWith('.png') || e.name === 'index.html')) move(`${RUN}/${e.name}`, `${o.outDir}/${e.name}`);
  }
  const report = `${o.outDir}/${o.reportName}`;
  move(`${RUN}/UI-CHECK.md`, report);
  rmSync(RUN, { recursive: true, force: true });
  return { ok: true, rc, report };
}

/** what the owner test's walk gives back: the runner's report, or why it could not run */
export type AcceptWalkRun = { ok: true; report: string } | { ok: false; error: string };

/**
 * The owner test's walk (gsdt-accept run, docs/plan-acceptance.md §3): the runner of `gsdt-ui check`
 * in its `accept` mode walks the scenarios against the app at `url` (the sign-in steps first) at one
 * width, a picture after each step. Every input is a parameter: nothing here reads a phase folder.
 * The pictures go to `outDir`, replacing only those of the scenarios walked now. `{env:NAME}` values
 * stay in the runner. Never throws for a walk that could not run: `ok: false` with the reason.
 */
export function acceptWalk(o: {
  /** the project (the runner's repo:, where the project's Playwright is found) */
  repoDir: string;
  /** the app, as resolveUrl gives it */
  url: string;
  signin: TaskDef | null;
  user: string;
  /** `app:` (where the app's Playwright is), and where that came from */
  approot: string;
  approotFrom: string;
  /** the name the runner's report carries (the phase number) */
  label: string;
  scenarios: TaskDef[];
  width: number;
  outDir: string;
  /** spots that change by themselves, and where the pictures of the yes are ('' = none) */
  moves?: string[];
  approved?: string;
}): AcceptWalkRun {
  const pkg = gsdPkg();
  const fail = (error: string): AcceptWalkRun => ({ ok: false, error });
  if (o.scenarios.length === 0) return fail('no scenario to walk');
  const RUNNER = process.env.GSD_UI_RUNNER ?? '';
  if (RUNNER === '') {
    if (commandOnPath('node') === null) return fail("node is not installed — the walk runs the project's Playwright with Node");
    if (!isFile(`${pkg}/src/commands/ui-check.ts`) && !isFile(`${pkg}/dist/commands/ui-check.js`)) return fail('src/commands/ui-check.ts is missing from the toolkit — reinstall it (gsdt-update)');
  }
  mkdirSync(o.outDir, { recursive: true });
  const RUN = `${o.outDir}/.run`;
  rmSync(RUN, { recursive: true, force: true });
  mkdirSync(RUN, { recursive: true });
  let approot = process.env.GSD_PLAYWRIGHT_ROOT ?? '';
  let approotFrom = 'GSD_PLAYWRIGHT_ROOT';
  if (approot === '') {
    approot = o.approot;
    approotFrom = o.approotFrom;
  }
  writeFileSync(
    `${RUN}/job.tsv`,
    jobText({
      repo: o.repoDir, run: RUN, shotsDir: o.outDir, n: o.label, p: o.label, url: o.url, layout: '',
      minFont: uiMinFont(o.repoDir), strict: false, code: '', sketch: '',
      budget: process.env.GSD_UI_BUDGET_MS ?? '', globalRoot: uiGlobalRoot(), approot, approotFrom,
      axe: '', axeVer: '', pages: [], mainButton: [], expect: [], waive: [],
      moves: o.moves ?? [], before: o.approved ? [o.approved] : [],
      user: o.user,
      tasks: o.scenarios.map((s) => ({ ...s, budget: null, at: [o.width] })),
      signin: o.signin, mode: 'accept',
    }),
  );
  let rc = runRunner(RUNNER, RUN, pkg);
  if ((rc === 0 || rc === 1) && !isFile(`${RUN}/UI-CHECK.md`)) rc = 2;
  if (rc !== 0 && rc !== 1) {
    let why = readTrim(`${RUN}/error.txt`) ?? '';
    if (why === '') why = tail3(`${RUN}/err.txt`);
    rmSync(RUN, { recursive: true, force: true });
    return fail(why !== '' ? why : `the runner stopped (exit ${rc}) and wrote no report`);
  }
  // only the pictures of the scenarios walked now are replaced
  const mine = new Set(o.scenarios.map((s) => s.id.toLowerCase()));
  for (const e of readdirSync(o.outDir, { withFileTypes: true })) {
    const m = /^(a[0-9]+)-[0-9]+\.png$/.exec(e.name);
    if (e.isFile() && m && mine.has(m[1] as string)) for (const x of [e.name, `${COMPARE}/${e.name}`]) rmSync(`${o.outDir}/${x}`, { force: true });
  }
  for (const e of readdirSync(RUN, { withFileTypes: true })) {
    if (e.isFile() && e.name.endsWith('.png')) move(`${RUN}/${e.name}`, `${o.outDir}/${e.name}`);
  }
  moveCompared(RUN, o.outDir);
  const report = readFileSync(`${RUN}/UI-CHECK.md`, 'utf8');
  rmSync(RUN, { recursive: true, force: true });
  return { ok: true, report };
}

/** run the runner with stdout/stderr in the run folder; returns its exit code (bash `$?`) */
function runRunner(runner: string, runDir: string, pkg: string): number {
  const outFd = openSync(`${runDir}/out.txt`, 'w');
  const errFd = openSync(`${runDir}/err.txt`, 'w');
  try {
    const job = `${runDir}/job.tsv`;
    const stdio: ['inherit', number, number] = ['inherit', outFd, errFd];
    let r = runner !== ''
      ? spawnSync(runner, [job], { stdio })
      : spawnSync(process.execPath, [`${pkg}/src/launch.mjs`, 'ui-check', job], { stdio });
    if (runner !== '' && r.error && (r.error as NodeJS.ErrnoException).code === 'ENOEXEC') r = spawnSync(SH, [runner, job], { stdio });
    if (r.error) {
      const code = (r.error as NodeJS.ErrnoException).code;
      if (code === 'ENOENT' || code === 'EACCES' || code === 'ENOTDIR' || code === 'ELOOP') {
        const why = code === 'EACCES' ? 'Permission denied' : 'No such file or directory';
        const msg = `${pkg}/bin/gsdt-ui: line 242: ${runner}: ${why}\n`;
        writeFileSync(`${runDir}/err.txt`, msg);
        return code === 'EACCES' ? 126 : 127;
      }
      return 1;
    }
    if (r.status !== null) return r.status;
    const sig = r.signal ? ((osConstants.signals as Record<string, number>)[r.signal] ?? 0) : 0;
    return 128 + sig;
  } finally {
    closeSync(outFd);
    closeSync(errFd);
  }
}


