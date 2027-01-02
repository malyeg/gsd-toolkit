// src/common.ts — port of lib/common.sh (shared helpers for the gsdt-* commands).
// The bash file stays while unported commands still source it; this one must
// behave the same (tests/ts/p1-parity.test.ts runs both side by side).
//
// Conventions (P1, used by every later port — keep them):
//  - camelCase, no `gsd_` prefix; the bash name is in the doc comment above
//    each function, so `grep gsd_conf_get src/` finds it.
//  - Bash functions that set globals (GSD_PD/GSD_P/GSD_N, GSD_PLANNING_MISSING,
//    GSD_HOOK_PATH, GSD_GATE_WT, …) RETURN an object instead.
//  - Exit-status predicates return boolean (true = status 0).
//  - A function that prints a reason and returns 0/1 (reviewsProblem,
//    validationProblem) returns the reason string, or null for "fine".
//  - Functions never print what the bash function printed on stderr as a
//    side effect of failing: they return the text (`message`) and the caller
//    writes it. Exceptions are the ones whose job is a running commentary
//    (acquireLock's "waiting…" lines go to stdout/stderr like bash).
//  - A bash function that `exit`s the process (gsd_migrate_refuse) throws
//    GsdExit(code, message). A command's main() catches it, writes the
//    message to stderr and returns the code.
//  - Single-line results are returned WITHOUT the trailing newline bash's
//    `$( … )` would strip; multi-line text blocks (rules, instruction blocks,
//    owned blocks) are returned byte for byte, trailing newline included.
//  - Everything that runs a program uses argv arrays (spawnSync), never a
//    shell string.
import { createHash } from 'node:crypto';
import {
  accessSync,
  appendFileSync,
  chmodSync,
  constants,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { baserefState } from './claude-settings.ts';
import { WIN, relUnder, resolveWin, spawnSyncX as spawnSync } from './spawn.ts';
import { allPlansRan, matchingSummaries, rowUnticked } from './roadmap.ts'; // import cycle too: call-time only
import { uiFinishGate } from './ui.ts'; // import cycle: ui.ts uses common.ts too; both only call at run time
import { frontmatterValues } from './planning.ts'; // import cycle too: call-time only
import { domainGate } from './domain.ts'; // import cycle too: call-time only
import { STACK_FILE, stackStep, stackWhat } from './stack.ts'; // import cycle too: call-time only
import { acceptParse, acceptStatusOf, acceptStep } from './accept.ts'; // import cycle too: call-time only
import { filmStep } from './film.ts'; // import cycle too: call-time only
import { foldedIn, groupReview, roundsProblem } from './group-review.ts'; // import cycle too: call-time only

/** A bash `exit N` inside a library function. */
export class GsdExit extends Error {
  code: number;
  constructor(code: number, message: string) {
    super(message);
    this.name = 'GsdExit';
    this.code = code;
  }
}

/** `{ok:false}` carries the exit status and the text bash printed to stderr. */
export type Failure = { ok: false; code: number; message: string };
export type Result<T> = { ok: true; value: T } | Failure;

// ── small process / file helpers (not in bash: the shell did this) ──────────

export type RunResult = { status: number; stdout: string; stderr: string };

export function run(
  cmd: string,
  args: string[],
  opts: { cwd?: string; input?: string; env?: NodeJS.ProcessEnv; inheritStderr?: boolean } = {},
): RunResult {
  const r = spawnSync(cmd, args, {
    cwd: opts.cwd,
    input: opts.input,
    env: opts.env ?? process.env,
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', opts.inheritStderr ? 'inherit' : 'pipe'],
    maxBuffer: 64 * 1024 * 1024,
  });
  if (r.error) return { status: 127, stdout: '', stderr: '' };
  return { status: r.status ?? 1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

/** `git -C <dir> …` */
export function git(dir: string, args: string[], opts: { inheritStderr?: boolean; env?: NodeJS.ProcessEnv } = {}): RunResult {
  return run('git', ['-C', dir, ...args], opts);
}

/** Add clone-local ignore patterns shared by the linked worktrees. */
export function excludeLocal(dir: string, patterns: readonly string[]): boolean {
  const result = git(dir, ['rev-parse', '--git-path', 'info/exclude']);
  if (result.status !== 0 || chomp(result.stdout) === '') return false;
  const file = path.resolve(dir, chomp(result.stdout));
  try {
    mkdirSync(path.dirname(file), { recursive: true });
    const previous = existsSync(file) ? readFileSync(file, 'utf8') : '';
    const existing = lf(previous).split('\n');
    const missing = patterns.filter((pattern) => !existing.includes(pattern));
    if (missing.length > 0) {
      const separator = previous !== '' && !previous.endsWith('\n') ? '\n' : '';
      appendFileSync(file, separator + missing.join('\n') + '\n');
    }
    return true;
  } catch {
    return false;
  }
}

/** What `$( … )` does: drop every trailing newline. */
export function chomp(s: string): string {
  return s.replace(/\n+$/, '');
}

function gitOut(dir: string, args: string[]): string | null {
  const r = git(dir, args);
  return r.status === 0 ? chomp(r.stdout) : null;
}

/** bash `[ -f p ]` */
export function isFile(p: string): boolean {
  try {
    return statSync(p).isFile();
  } catch {
    return false;
  }
}

/** The words of a text, as the size rule of a plan counts them (docs/plan-big-phases.md, step 1). */
export const wordCount = (t: string): number => t.split(/\s+/).filter((w) => w !== '').length;

/** Read file types with the listing. Only symlinks need a separate stat. */
export function phaseFileNames(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true })
    .filter(e => e.isFile() || (e.isSymbolicLink() && isFile(path.join(dir, e.name))))
    .map(e => e.name);
}
/** bash `[ -d p ]` */
export function isDir(p: string): boolean {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
}
/** bash `[ -x p ]` */
export function isExec(p: string): boolean {
  try {
    accessSync(p, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * gsd-core's todos (`/gsd-capture`) waiting in `<root>/.planning/todos/pending/`:
 * how many files, and how many open `- [ ]` checkboxes they hold. A note no
 * one reads again is lost work, so gsdt-list and gsdt-doctor show the count.
 */
export function pendingTodos(root: string): { files: number; boxes: number } {
  const dir = `${root}/.planning/todos/pending`;
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return { files: 0, boxes: 0 };
  }
  let files = 0;
  let boxes = 0;
  for (const f of names) {
    if (!f.endsWith('.md') || !isFile(`${dir}/${f}`)) continue;
    files++;
    try {
      boxes += (readFileSync(`${dir}/${f}`, 'utf8').match(/^\s*[-*] \[ \]/gm) ?? []).length;
    } catch {
      // unreadable: counted as a file only
    }
  }
  return { files, boxes };
}

/** CRLF → LF (Git for Windows checks repo text out with CRLF; every reader of repo text sees LF). */
export const lf = (t: string): string => (t.includes('\r\n') ? t.replace(/\r\n/g, '\n') : t);
/**
 * Which lines of a Markdown text are code: a fence with both its ends, or an indented block. By Markdown's rules: a fence has
 * at most 3 spaces before it, counted from the text of the list item it stands in; it ends at the same sign, at least as
 * long, with nothing behind it, or with its list item. `open` = the line of a fence that nothing closes (-1 = none): what
 * comes after it is not marked, so that nothing is hidden; who needs to be sure has to ask for it.
 */
export function codeLines(ls: string[]): { code: boolean[]; open: number } {
  const flat = ls.map((l) => {
    for (let i = l.indexOf('\t'); i >= 0; i = l.indexOf('\t')) l = `${l.slice(0, i)}${' '.repeat(4 - (i % 4))}${l.slice(i + 1)}`;
    return l.trimEnd();
  });
  const code = ls.map(() => false), lists: number[] = [], pad = (l: string): number => l.length - l.trimStart().length;
  let open = -1, para = false; // para: a line four spaces in goes on with the text before it
  for (let i = 0; i < flat.length; i++) {
    const l = flat[i] as string;
    if (l === '') {
      para = false;
      continue;
    }
    let at = pad(l);
    while (at < (lists.at(-1) ?? 0)) lists.pop();
    if (at - (lists.at(-1) ?? 0) >= 4) {
      code[i] = !para;
      continue;
    }
    for (let m; !/^([-*_])(?: *\1){2,}$/.test(l.slice(at)) && (m = /^(?:[-*+]|\d{1,9}[.)])(?= |$)( *)/.exec(l.slice(at))) !== null;) {
      const gap = (m[1] as string).length;
      lists.push(at + m[0].length - gap + (gap > 4 || gap === 0 ? 1 : gap));
      at += m[0].length;
    }
    const [, mark = '', info = ''] = /^(`{3,}|~{3,})(.*)$/.exec(l.slice(at)) ?? [], from = lists.at(-1) ?? 0;
    para = !/^#{1,6}(?: |$)/.test(l.slice(at));
    if (mark === '' || (mark.startsWith('`') && info.includes('`'))) continue;
    const ends = (x: string): boolean => pad(x) - from < 4 && x.trim().length >= mark.length && [...x.trim()].every((c) => c === mark[0]);
    const end = flat.findIndex((x, k) => k > i && x !== '' && (pad(x) < from || ends(x)));
    if (end < 0) {
      if (open < 0) open = i;
      continue;
    }
    const last = pad(flat[end] as string) < from ? end - 1 : end;
    code.fill(true, i, last + 1);
    para = false;
    i = last;
  }
  return { code, open };
}
/** The line ending a file mostly uses: CRLF only when it has more CRLF lines than bare LF lines. */
export function eolOf(text: string): '\r\n' | '\n' {
  const all = (text.match(/\n/g) ?? []).length;
  const crlf = (text.match(/\r\n/g) ?? []).length;
  return crlf > 0 && crlf * 2 > all ? '\r\n' : '\n';
}

/** LF text → the given ending (what a rewritten CRLF file gets back). */
export const toEol = (t: string, eol: '\r\n' | '\n'): string => (eol === '\r\n' ? t.replace(/\n/g, '\r\n') : t);

function readLatin1(p: string): string | null {
  try {
    return lf(readFileSync(p, 'latin1'));
  } catch {
    return null;
  }
}
function readUtf8(p: string): string | null {
  try {
    return lf(readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
}

/** The lines awk/sed/grep would see: split on \n, no phantom last record. */
function fileLines(text: string): string[] {
  const l = text.split('\n');
  if (l[l.length - 1] === '') l.pop();
  return l;
}

const SP = '[ \\t\\n\\r\\f\\v]'; // [[:space:]]
const asciiLower = (s: string): string => s.replace(/[A-Z]/g, (c) => c.toLowerCase());
const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

/** bash `basename` */
function basenameOf(p: string): string {
  if (WIN) p = p.replace(/\\/g, '/'); // a native C:\... path: its last folder, not the whole path
  const t = p.replace(/\/+$/, '');
  if (t === '') return p.startsWith('/') ? '/' : '';
  return t.slice(t.lastIndexOf('/') + 1);
}

/**
 * bash `command -v name` for an external program. `o.env` (default `process.env`) gives the PATH; with `o.cwd`
 * a relative PATH entry or name is read from that folder and the answer is an absolute path (without it: as before).
 */
export function commandOnPath(name: string, o: { env?: NodeJS.ProcessEnv; cwd?: string } = {}): string | null {
  const env = o.env ?? process.env;
  const abs = (p: string): string => (o.cwd === undefined ? p : path.resolve(o.cwd, p));
  if (WIN) {
    const r = resolveWin(o.cwd === undefined ? name : /[\\/]/.test(name) ? abs(name) : name, { env, ...(o.cwd !== undefined ? { exists: (c: string) => isFile(abs(c)) } : {}) });
    return r === null ? null : abs(r);
  }
  if (name.includes('/')) return isFile(abs(name)) && isExec(abs(name)) ? abs(name) : null;
  for (const d of (env.PATH ?? '').split(path.delimiter)) {
    const p = abs(path.join(d === '' ? '.' : d, name));
    if (isFile(p) && isExec(p)) return p;
  }
  return null;
}

/** The toolkit package dir (the folder holding src/, lib/, bin/, VERSION). */
export function gsdPkg(): string {
  return path.resolve(import.meta.dirname, '..');
}

/** The packaged `skills/<name>/SKILL.md` (gsdt-domain skill, gsdt-rules skill). */
export const skillFileOf = (name: string, pkg: string = gsdPkg()): string => path.join(pkg, 'skills', name, 'SKILL.md');

/** The names of the skills this package ships. */
export function skillNames(pkg: string = gsdPkg()): string[] {
  try {
    return readdirSync(path.join(pkg, 'skills')).filter((n) => isFile(skillFileOf(n, pkg))).sort();
  } catch {
    return [];
  }
}

export function sleepMs(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function envOr(name: string, fallback: string): string {
  const v = process.env[name];
  return v !== undefined && v !== '' ? v : fallback;
}

// ── configuration (.gsd.conf) ───────────────────────────────────────────────

/** gsd_main — $1 any path inside the repo → the MAIN checkout ('' when none). */
export function findMain(p?: string, env?: NodeJS.ProcessEnv): string {
  const r = git(p || '.', ['worktree', 'list', '--porcelain'], { env });
  if (r.status !== 0 && r.stdout === '') return '';
  for (const line of r.stdout.split('\n')) {
    if (line.startsWith('worktree ')) return line.slice(9);
  }
  return '';
}

/** Who plans a phase before its build: `.gsd.conf` `planner`, the main checkout first (`gsdt` = gsdt-plan, else gsd-core). */
export function flowPlanner(checkout: string, main: string = findMain(checkout) || checkout): 'gsd' | 'gsdt' {
  return (confGet(main, 'planner') || confGet(checkout, 'planner')) === 'gsdt' ? 'gsdt' : 'gsd';
}

/** Who builds the plans that gsdt-plan writes: `.gsd.conf` `builder` (`gsdt` = our own small builder, a test: docs/plan-thin-builder.md; else gsd-core's). */
export function flowBuilder(checkout: string, main: string = findMain(checkout) || checkout): 'gsd' | 'gsdt' {
  return (confGet(main, 'builder') || confGet(checkout, 'builder')) === 'gsdt' ? 'gsdt' : 'gsd';
}

/** For who leads a build: gsd-core 1.26.0 says to paste about 150,000 letters of its files into each builder's order. Three tries never showed it; this is a safeguard. */
export const NO_PASTE = 'Under <execution_context> in a builder\'s order gsd-core asks for the text of its own long files: do not paste these files into the order, name them with their full path, as you do with other files to read';

/** gsd_conf_get — value of `key = value` in <repo>/.gsd.conf ('' when unset). */
export function confGet(repo: string, key: string): string {
  const f = `${repo}/.gsd.conf`;
  if (!isFile(f)) return '';
  const text = readUtf8(f);
  if (text === null) return '';
  const re = new RegExp(`^${SP}*${escapeRe(key)}${SP}*=${SP}*`);
  for (const line of text.split('\n')) {
    if (!re.test(line)) continue;
    let v = line.replace(re, '');
    v = v.replace(new RegExp(`${SP}*$`), '');
    v = v.replace(new RegExp(`${SP}*#.*$`), '');
    return v;
  }
  return '';
}

/**
 * Is <repo> set up with the toolkit? A `.gsd.conf` alone is not enough: gsdt-tracker reads its
 * `tracker*` keys, so a repo can hold one for tickets only. Set up = the canonical
 * `.gsd/INSTRUCTIONS.md` (bootstrap writes it), the finish shim, or a `.gsd.conf` with any
 * key that is not `tracker*`.
 */
export function toolkitRepo(repo: string): boolean {
  if (isFile(`${repo}/.gsd/INSTRUCTIONS.md`) || isFile(`${repo}/scripts/gsdt-finish-worktree-feature.sh`)) return true;
  const text = isFile(`${repo}/.gsd.conf`) ? readUtf8(`${repo}/.gsd.conf`) : null;
  if (text === null) return false;
  const re = new RegExp(`^${SP}*([A-Za-z_][A-Za-z0-9_]*)${SP}*=`);
  return text.split('\n').some((l) => {
    const m = re.exec(l);
    return m !== null && !(m[1] as string).startsWith('tracker');
  });
}

/** gsd_base — the base branch (conf, else develop, else main, else current). */
export function base(repo: string, env?: NodeJS.ProcessEnv): string {
  const v = confGet(repo, 'base');
  if (v !== '') return v;
  const has = (b: string): boolean => git(repo, ['show-ref', '--verify', '--quiet', `refs/heads/${b}`], { env }).status === 0;
  if (has('develop')) return 'develop';
  if (has('main')) return 'main';
  return chomp(git(repo, ['branch', '--show-current'], { inheritStderr: true, env }).stdout);
}

/** gsd_flow_mode — strict | off (`flow` in .gsd.conf) */
export function flowMode(mainCheckout: string): 'strict' | 'off' {
  return confGet(mainCheckout, 'flow') === 'strict' ? 'strict' : 'off';
}

/** gsd_conf_providers — the configured list (legacy `provider`, else claude) */
export function confProviders(mainCheckout: string): string {
  let v = confGet(mainCheckout, 'providers');
  if (v === '') v = confGet(mainCheckout, 'provider');
  return v || 'claude';
}

/** gsd_wtdir — NAME of the sibling worktrees dir */
export function wtdir(mainCheckout: string): string {
  return confGet(mainCheckout, 'wtdir') || `${basenameOf(mainCheckout)}-worktrees`;
}

// ── merge driver ────────────────────────────────────────────────────────────

/** gsd_register_merge_driver — register the .planning merge driver; false = a git config call failed. */
export function registerMergeDriver(repo: string): boolean {
  if (commandOnPath('gsdt-planning-merge') === null) return true;
  const want = 'gsdt-planning-merge %O %A %B %P';
  if (chomp(git(repo, ['config', '--get', 'merge.gsd-planning.driver']).stdout) === want) return true;
  git(repo, ['config', 'merge.gsd-planning.driver', want]); // bash carries on; the status is the last call's
  return (
    git(repo, ['config', 'merge.gsd-planning.name', 'GSD planning files: union, then reconcile single-value lines'])
      .status === 0
  );
}

// ── review / validation artifacts ───────────────────────────────────────────

/**
 * gsd_reviews_problem — why <P>-REVIEWS.md is no usable review (the reason),
 * or null when it is fine (bash: prints + returns 0 when unusable, 1 when fine).
 * See the long comment in lib/common.sh for what counts.
 */
export const REVIEWS_NO_SECTION = 'no reviewer section (## <Reviewer> Review)';
export const REVIEW_SIGNED_OUT = 'reviewer not signed in';
export const REVIEW_LOGIN_HELP = 'Run claude auth status in the session launching the review. If it is signed out, sign in there or run the review from a signed-in terminal in the same worktree. Check the result before retrying.';

// Core may wrap the CLI's sign-in response in a citation warning and plan headings.
// A substantive finding quoting the same words still counts.
export function reviewHasLoginPrompt(text: string): boolean {
  if (!/not logged in/i.test(text)) return false;
  return text.split(/^## /m).some((section, index) => {
    const lines = section.split('\n');
    if (index > 0) lines.shift();
    const content = lines.map(line => line.trim()).filter(line =>
      line !== '' && line !== '---' && !/^#+ /.test(line) && !line.startsWith('> [reviewed-without-source-citations]'));
    return content.length > 0 && content.every(line => /^not logged in\s*·\s*please run \/login$/i.test(line));
  });
}

/**
 * A file with no `## <Name> Review` section at all is no review: gsd-core writes one per
 * reviewer, so such a file was written by hand. `executed` = the phase has run a plan (a
 * `*-SUMMARY.md`): then the old answer holds (a section-less file counts), so a phase past
 * its review is never pulled back.
 */
export function reviewsProblem(file: string, reviewProvider = '', executed = false): string | null {
  if (!isFile(file)) return null;
  // a phase planned in groups is reviewed one group at a time, then where they meet; once a plan ran nobody is sent back
  const rounds = groupReview(path.dirname(file), path.basename(file).replace(/-REVIEWS\.md$/, ''));
  if (rounds !== null && !rounds.begun) return roundsProblem(rounds);
  const text = readUtf8(file);
  if (text === null) return null;
  // gsd-core names each section after its lane: `agy` writes `## Antigravity Review`
  const want = asciiLower(`${reviewProvider === 'agy' ? 'antigravity' : reviewProvider} review`);
  let sec = '';
  let base_ = '';
  let bodyStart = 0;
  let lines = 0;
  let mark = '';
  let total = 0;
  let failed = 0;
  let first = '';
  let own = '';
  let fm = false;
  let rule = false;
  const doneSec = (end: number): void => {
    if (sec === '') return;
    total++;
    if (reviewHasLoginPrompt(recs.slice(bodyStart, end).join('\n'))) mark = REVIEW_SIGNED_OUT;
    const bad = lines === 0 || mark === REVIEW_SIGNED_OUT || (mark !== '' && lines <= 5);
    if (bad) {
      failed++;
      const what = sec + (lines === 0 ? ' is empty' : ` — ${mark}`);
      if (first === '') first = what;
      if (asciiLower(base_) === want) own = what;
    }
    sec = '';
  };
  const recs = fileLines(text);
  for (let i = 0; i < recs.length; i++) {
    const line = recs[i] as string;
    const dashes = new RegExp(`^---${SP}*$`).test(line);
    if (i === 0 && dashes) {
      fm = true;
      continue;
    }
    if (fm) {
      if (dashes) fm = false;
      continue;
    }
    if (dashes) {
      rule = true;
      continue;
    }
    if (line.startsWith('## ')) {
      const h = line.slice(3).replace(new RegExp(`${SP}+$`), '');
      const lh = asciiLower(h);
      const plan = /^(plan )?[0-9]/.test(lh);
      if (!plan && /review( \([^)]*\))?$/.test(lh)) {
        doneSec(i);
        sec = h;
        base_ = h.replace(/ \([^)]*\)$/, '');
        bodyStart = i + 1;
        lines = 0;
        mark = '';
      } else if (/^consensus/.test(lh) || (rule && !plan)) {
        doneSec(i);
      }
      rule = false;
      continue;
    }
    const nonBlank = new RegExp(`[^ \\t\\n\\r\\f\\v]`).test(line);
    if (nonBlank) rule = false;
    if (/^#+ /.test(line)) continue;
    if (sec !== '' && nonBlank) {
      lines++;
      const l = asciiLower(line);
      if (GAP_USAGE_LIMIT_RE.test(l)) mark = 'usage limit hit';
      else if (mark === '' && /failed or returned empty|returned empty content/.test(l)) mark = 'reviewer failed';
    }
  }
  doneSec(recs.length);
  if (own !== '') return own;
  if (total > 0 && failed === total && first !== '') return first;
  if (total === 0 && !executed) return REVIEWS_NO_SECTION;
  return null;
}

/** the newest commit time (seconds) of a file in the checkout; 0n = never committed */
export function commitTime(checkout: string, file: string): bigint {
  const t = chomp(git(checkout, ['log', '-1', '--format=%ct', '--', file]).stdout);
  return /^[0-9]+$/.test(t) ? BigInt(t) : 0n;
}

/**
 * THE answer to "did the --reviews replan happen" (gsdt-flow-next's `replan` step): the replan
 * leaves no artifact of its own, so git tells — a `<P>-NN-PLAN.md` committed at or after the last
 * commit of `<P>-REVIEWS.md` (the same commit counts). A REVIEWS.md that is not committed yet:
 * never (the replan comes after it). Plans that are not committed count as never committed.
 */
export function reviewReplanned(checkout: string, pd: string, p: string): boolean {
  const rt = commitTime(checkout, `${pd}/${p}-REVIEWS.md`);
  if (rt === 0n) return false;
  const re = new RegExp(`^${p.replace(/\./g, '\\.')}-[0-9].*-PLAN\\.md$`);
  let names: string[] = [];
  try {
    names = readdirSync(pd).filter((n) => re.test(n) && isFile(`${pd}/${n}`));
  } catch {
    return false;
  }
  return names.some((n) => commitTime(checkout, `${pd}/${n}`) >= rt) || foldedIn(pd, p);
}

/** The heading under which gsdt-plan leaves what its last look still found wrong. */
export const PLAN_OPEN = '## Open: not ready to build';
/** what stands under it, above the faults, as gsdt-plan writes it */
export const PLAN_OPEN_SAYS = 'The last look at this plan found what is not closed yet. Do not build it: fold these in first, and take this part out with them.';
/** the part of a plan that says what it changes in the agreed screens; gsdt-ui agree keeps its hash */
export const SCREEN_CHANGES = '## Changes to the agreed screens';
/** <P>-UI-NO.md: each no to what the plans change in the agreed screens, for the planner. `plans` = the texts of the plans it is about,
    `changes` = what was refused in them (uiPlanChangesDigest). Written by `gsdt-ui agree --no` and `--review-no` only. */
export const SCREENS_NO = 'UI-NO.md';
export type ScreensNo = { by: string; plans: string; changes: string; items: { id: string; text: string }[] };
export function screensNo(pd: string, p: string): ScreensNo[] {
  const file = `${pd}/${p}-${SCREENS_NO}`;
  if (!isFile(file)) return [];
  return lf(readFileSync(file, 'utf8')).split(/^## /m).slice(1).map((part) => {
    const key = (k: string): string => new RegExp(`^${k}: *(.*)$`, 'm').exec(part)?.[1]?.trim() ?? '';
    return { by: key('by'), plans: key('plans'), changes: key('changes'), items: [...part.matchAll(/^- (F\d+): (.+)$/gm)].map((m) => ({ id: m[1] as string, text: m[2] as string })) };
  });
}
/** The part of <P>-PLAN-LEDGER.md that lists the holes a plan leaves because the agreed screens say so (written by gsdt-plan, src/planner.ts leftList).
    It is no gate: nothing waits for it, and a list that cannot be read is one warning, never a stop. */
export const LEFT_SCREENS = '## Left as the agreed screens say';
export const LEFT_SAID = ' — the owner said: ';
/** the holes the owner has not said a word about yet; `bad` = the file is there and cannot be read */
export function leftAsAgreed(pd: string, p: string): { bad: boolean; items: { id: string; plan: string; text: string }[] } {
  let text = '';
  try {
    text = lf(readFileSync(`${pd}/${p}-PLAN-LEDGER.md`, 'utf8'));
  } catch (e) {
    return { bad: (e as NodeJS.ErrnoException).code !== 'ENOENT', items: [] };
  }
  const part = text.split(`\n${LEFT_SCREENS}\n`)[1]?.split(/^## /m)[0] ?? '';
  return { bad: false, items: [...part.matchAll(/^- (L\d+) \(plan ([\d.]+)\): (.+)$/gm)].filter((m) => !(m[3] as string).includes(LEFT_SAID)).map((m) => ({ id: m[1] as string, plan: m[2] as string, text: m[3] as string })) };
}
/** the same list for a question or a note of the flow ('' = nothing to tell) */
export function leftWords(pd: string, p: string, n: string): string {
  const { bad, items } = leftAsAgreed(pd, p);
  if (bad) return `${p}-PLAN-LEDGER.md cannot be read: what the plan left as the agreed screens say is not shown. `;
  return items.length === 0 ? '' : `Found while planning, and left as the agreed screens say: ${items.map((x) => `${x.id}: ${x.text}`).join(' | ')}. Show the user this list; it needs no answer. To have one added they say so: gsdt-ui agree ${n} --no "<who: add ${items[0]?.id}, their words>", or --said "<their words>" when a replan comes anyway. `;
}
export const isPlan = (p: string, name: string): boolean => new RegExp(`^${p.replace(/\./g, '\\.')}-[0-9].*-PLAN\\.md$`).test(name);
/** the texts of all plans of the phase as one hash */
export function plansHash(pd: string, p: string): string {
  return hashPlans(phaseFileNames(pd).filter((n) => isPlan(p, n)).map((n) => [n, readFileSync(`${pd}/${n}`, 'utf8')]));
}
export const hashPlans = (its: [string, string][]): string => createHash('sha256').update(JSON.stringify(its.map(([n, t]) => [n, lf(t)]).sort((a, b) => ((a[0] as string) < (b[0] as string) ? -1 : 1)))).digest('hex');
/** The newest no, as long as the plans are the ones it is about and nobody said yes to the same change since. Any other plan settles it:
    what that one still changes is asked about anew (uiAgree), so nothing is built on it and no replan goes round in a circle. */
export function openNo(pd: string, p: string): { file: string; id: string; text: string }[] {
  const last = screensNo(pd, p).at(-1), agreed = `${pd}/${p}-UI-AGREED.md`;
  if (last === undefined || last.plans !== plansHash(pd, p)) return [];
  if (last.changes !== '' && isFile(agreed) && lf(readFileSync(agreed, 'utf8')).split('\n').includes(`changes: ${last.changes}`)) return [];
  return last.items.map((x) => ({ file: `${p}-${SCREENS_NO}`, ...x }));
}

/**
 * THE answer to "is a plan of this phase written, but not ready to build": the serious faults that gsdt-plan's last
 * look left open, as the plan files say them, and a no to the screens that the plan changes (openNo). The `replan` step stays open until they are gone (gsdt-flow-next, the
 * guard's flow = strict, gsdt-plan --replan). Once a plan ran nothing here counts.
 */
export function planOpen(pd: string, p: string): { file: string; id: string; text: string }[] {
  const re = new RegExp(`^${p.replace(/\./g, '\\.')}-[0-9].*-PLAN\\.md$`);
  if (!isDir(pd)) return [];
  const names = phaseFileNames(pd);
  const all = names.filter((n) => re.test(n)).sort();
  if (matchingSummaries(all, names).length > 0) return [];
  return all.flatMap((file) => {
    // every part with this heading counts: words of the plan that look like it cannot hide the real one
    let on = false;
    return lf(readFileSync(`${pd}/${file}`, 'utf8')).split('\n').flatMap((l) => {
      if (l === PLAN_OPEN) on = true;
      else if (/^(#|<)/.test(l)) on = false;
      const m = on ? /^- (F\d+): (.+)$/.exec(l) : null;
      return m ? [{ file, id: m[1] as string, text: m[2] as string }] : [];
    });
  }).concat(all.length === 0 ? [] : openNo(pd, p));
}

/**
 * THE answer to "is this phase past the plan review": a plan ran (a `*-SUMMARY.md`), or the
 * replan after the review happened (`reviewReplanned`). Passed as `executed` to reviewsProblem by
 * gsdt-flow-next and the guard: a REVIEWS.md with no reviewer section in a phase past the review
 * keeps the old answer (it counts), so an older phase is never sent back to its review.
 * A REVIEWS.md with changes not committed is not the text the replan saw: then only a SUMMARY
 * makes the phase past the review.
 */
export function planReviewPast(checkout: string, pd: string, p: string): boolean {
  if (pd === '') return false;
  try {
    if (readdirSync(pd).some((n) => n.endsWith('-SUMMARY.md'))) return true;
  } catch {
    return false;
  }
  const dirty = git(checkout, ['status', '--porcelain', '--', `${pd}/${p}-REVIEWS.md`]);
  if (dirty.status !== 0 || chomp(dirty.stdout) !== '') return false;
  return reviewReplanned(checkout, pd, p);
}

// ── the gap review (<P>-GAP-REVIEW.md, docs/plan-gsdt-domain.md §6) ────────

/**
 * A reviewer's usage-limit message: such an answer is never a pass (Codex exits 0 with it). Codex:
 * "You've hit your usage limit"; Claude Code: "You've hit your 5-hour limit · resets 4:20am (…)" (the
 * one Claude wording seen in a real session). reviewsProblem, gapReviewProblem and acceptanceProblem use it.
 */
export const GAP_USAGE_LIMIT_RE = /hit your usage limit|usage limit reached|reached your usage limit|hit your 5-hour limit/i;

/** One reviewer's part of a gap review: the text, and the ids of its `### G<n>` findings. */
export type GapPart = { who: string; text: string; findings: number[] };

/** A gap review file, read: its header lines, its one or two reviews, the writer's answers per finding. */
export type GapReview = {
  header: Map<string, string>;
  parts: GapPart[];
  /** G<n> → real | partly | wrong | same */
  answers: Map<number, string>;
  /** the line `## Second review — <who>` was found (parts[1] is that review) */
  hasSecondPart: boolean;
};

const GAP_SECOND_RE = /^## Second review — (.*)$/;
const GAP_ANSWERS_RE = /^## Answers[ \t]*$/;
const GAP_FINDING_RE = /^###[ \t]+G([0-9]+)\b/;
const GAP_ANSWER_RE = /^-[ \t]+G([0-9]+):[ \t]*(real|partly|wrong|same as G[0-9]+)\b/i;

/** The `### G<n>` ids of a text, in order, once each. */
export function gapFindings(text: string): number[] {
  const ids: number[] = [];
  for (const l of lf(text).split('\n')) {
    const m = GAP_FINDING_RE.exec(l);
    if (m) {
      const n = parseInt(m[1] as string, 10);
      if (!ids.includes(n)) ids.push(n);
    }
  }
  return ids;
}

/** Read a gap review's text (the one parser of the format; the gate, the checks and gsdt-reqs use it). */
export function gapReviewParse(text: string): GapReview {
  const ls = lf(text).split('\n');
  const header = new Map<string, string>();
  let i = 0;
  // the header: `key: value` lines at the top, up to the first other line
  for (; i < ls.length; i++) {
    const m = /^([a-z][a-z-]*):[ \t]*(.*?)[ \t]*$/.exec(ls[i] as string);
    if (!m) break;
    if (!header.has(m[1] as string)) header.set(m[1] as string, m[2] as string);
  }
  const first: string[] = [];
  const second: string[] = [];
  const answers = new Map<number, string>();
  let secondWho = '';
  let hasSecondPart = false;
  let where: 'first' | 'second' | 'answers' | 'after' = 'first';
  for (; i < ls.length; i++) {
    const l = ls[i] as string;
    const sm = GAP_SECOND_RE.exec(l);
    if (sm && where !== 'answers' && where !== 'after') {
      where = 'second';
      hasSecondPart = true;
      secondWho = (sm[1] as string).trim();
      continue;
    }
    if (GAP_ANSWERS_RE.test(l)) {
      where = 'answers';
      continue;
    }
    if (where === 'answers' && /^## /.test(l)) where = 'after';
    if (where === 'first') first.push(l);
    else if (where === 'second') second.push(l);
    else if (where === 'answers') {
      const am = GAP_ANSWER_RE.exec(l);
      if (am) {
        const n = parseInt(am[1] as string, 10);
        const w = (am[2] as string).toLowerCase();
        if (!answers.has(n)) answers.set(n, w.startsWith('same as') ? 'same' : w);
      }
    }
  }
  const parts: GapPart[] = [{ who: header.get('reviewer') ?? '', text: first.join('\n'), findings: gapFindings(first.join('\n')) }];
  if (hasSecondPart) parts.push({ who: secondWho, text: second.join('\n'), findings: gapFindings(second.join('\n')) });
  return { header, parts, answers, hasSecondPart };
}

/**
 * Why the ten-line checklist of one review does not count, or null. Under `## A. Checklist`
 * each number 1–10 must appear exactly once, on a line that says `checked`.
 */
export function gapChecklistProblem(text: string): string | null {
  const ls = lf(text).split('\n');
  const start = ls.findIndex((l) => /^##[ \t]+A\.[ \t]*Checklist\b/i.test(l));
  if (start < 0) return 'no "## A. Checklist" section';
  const seen = new Map<number, string[]>();
  for (let i = start + 1; i < ls.length; i++) {
    const l = ls[i] as string;
    if (/^##? /.test(l)) break;
    const m = /^[ \t]*([0-9]{1,2})\.[ \t]+(.*)$/.exec(l);
    if (!m) continue;
    const n = parseInt(m[1] as string, 10);
    seen.set(n, [...(seen.get(n) ?? []), m[2] as string]);
  }
  for (let n = 1; n <= 10; n++) {
    const got = seen.get(n) ?? [];
    if (got.length === 0) return `checklist line ${n} is missing`;
    if (got.length > 1) return `checklist line ${n} is there ${got.length} times`;
    const t = got[0] as string;
    if (!/\bchecked\b/i.test(t) || /\b(not|never)[ \t]+checked\b/i.test(t)) return `checklist line ${n} does not say checked`;
  }
  return null;
}

/** Why one reviewer's answer (before the command adds the header) does not count, or null. */
export function gapAnswerProblem(text: string): string | null {
  if (text.trim() === '') return 'the answer is empty';
  if (GAP_USAGE_LIMIT_RE.test(text)) return 'the reviewer hit its usage limit';
  return gapChecklistProblem(text);
}

/**
 * Why <P>-GAP-REVIEW.md does not count (the reason), or null when it does.
 * Unlike reviewsProblem, a missing or unreadable file IS a problem. It counts when it is not empty, has a
 * `draft:` line, each review in it has its ten checklist lines, and it carries no usage-limit message.
 * A `second:` line that names a reviewer needs a second review with its own ten lines; `second: none — <why>`
 * counts. Whether a `second:` line is needed at all is domainGate's question (it depends on the level).
 */
export function gapReviewProblem(file: string): string | null {
  const name = basenameOf(file);
  if (!isFile(file)) return `no ${name}`;
  const text = readUtf8(file);
  if (text === null) return `${name} cannot be read`;
  if (text.trim() === '') return `${name} is empty`;
  if (GAP_USAGE_LIMIT_RE.test(text)) return `${name}: the reviewer hit its usage limit`;
  const r = gapReviewParse(text);
  if ((r.header.get('draft') ?? '') === '') return `${name} has no draft: line`;
  const p1 = gapChecklistProblem((r.parts[0] as GapPart).text);
  if (p1 !== null) return `${name}: ${p1}`;
  const sec = r.header.get('second');
  if (sec !== undefined) {
    if (/^none\b/.test(sec)) {
      if (!/^none[ \t]+—[ \t]+\S/.test(sec)) return `${name}: second: none needs a reason (second: none — <why>)`;
    } else if (sec === '') {
      return `${name}: second: names no reviewer`;
    } else {
      const p2 = r.parts[1];
      if (p2 === undefined) return `${name}: second: names ${sec}, but there is no "## Second review" part`;
      const pr = gapChecklistProblem(p2.text);
      if (pr !== null) return `${name}: the second review: ${pr}`;
    }
  }
  return null;
}

/**
 * Why <P>-ACCEPTANCE.md (the owner test, docs/plan-acceptance.md §5) does not count, or null when it
 * does. Like gapReviewProblem, a missing or unreadable file IS a problem. It counts when it carries no
 * usage-limit message, says `status: passed` or `status: failed` (error = the test could not run;
 * retry = scenarios wait for their retry), names the reviewer, the capture and the requirements hash,
 * has at least one result line, every result line reads (pass, fail or unclear — a retry is never a
 * result), and the status matches the lines. A `failed` file counts: whether the step is open is
 * acceptStep's question (src/accept.ts), which also holds it against the current capture.
 */
export function acceptanceProblem(file: string): string | null {
  const name = basenameOf(file);
  if (!isFile(file)) return `no ${name}`;
  const text = readUtf8(file);
  if (text === null) return `${name} cannot be read`;
  if (text.trim() === '') return `${name} is empty`;
  if (GAP_USAGE_LIMIT_RE.test(text)) return `${name}: the reviewer hit its usage limit`;
  const d = acceptParse(text);
  const st = d.header.get('status') ?? '';
  if (st === 'error') return `${name}: the owner test could not run: ${d.header.get('error') || 'no reason given'}`;
  if (st === 'retry') return `${name}: ${d.results.filter((r) => r.verdict === 'retry').length} scenario(s) wait for their retry`;
  if (st !== 'passed' && st !== 'failed') return `${name} has no status: passed or failed`;
  for (const k of ['reviewer', 'capture', 'spec']) if ((d.header.get(k) ?? '') === '') return `${name} has no ${k}: line`;
  if (d.bad.length > 0) return `${name}: a result line cannot be read: ${d.bad[0]}`;
  if (d.results.length === 0) return `${name} has no result line under ## Results`;
  const retry = d.results.find((r) => r.verdict === 'retry');
  if (retry) return `${name}: ${retry.id} still says retry`;
  const ids = new Set<string>();
  for (const r of d.results) {
    if (ids.has(r.id)) return `${name}: ${r.id} has two result lines`;
    ids.add(r.id);
  }
  if (acceptStatusOf(d.results) !== st) return `${name}: status: ${st} does not match the result lines`;
  return null;
}

/** gsd_workflow_flag — "true" | "false" | "" for workflow.<key> in .planning/config.json */
export function workflowFlag(checkout: string, key: string): string {
  // bash asks python (and answers '' without one); parsing in-process gives the same answer.
  return workflowFlagInConfig(readUtf8(`${checkout}/.planning/config.json`) ?? '', key);
}

export function workflowFlagInConfig(text: string, key: string): string {
  try {
    const d: unknown = JSON.parse(text);
    if (d === null || typeof d !== 'object' || Array.isArray(d)) return '';
    const w = (d as Record<string, unknown>).workflow;
    if (w === undefined) return '';
    if (w === null || typeof w !== 'object' || Array.isArray(w)) return '';
    const v = (w as Record<string, unknown>)[key];
    return v === true ? 'true' : v === false ? 'false' : '';
  } catch {
    return '';
  }
}

/**
 * THE answer to "is this phase past the validate step" (for validationProblem's `past`): its
 * `<P>-SECURITY.md` is there — secure is the step after validate in gsdt-flow-next's order.
 */
export function validationPast(phaseDirPath: string, p: string): boolean {
  return phaseDirPath !== '' && isFile(`${phaseDirPath}/${p}-SECURITY.md`);
}

/**
 * gsd_validation_problem — why the test audit is still open (the reason), or
 * null when it is done (bash: prints + 0 when open, 1 when done).
 *
 * Done: `nyquist_compliant: true`, or a `## Validation Audit` heading with something under it (a
 * table row or any non-blank line before the next `## ` heading or the end: gsd-core's
 * `verification.append-audit` writes `## Validation Audit <date>` and a `| Metric | Count |`
 * table). A bare heading is a draft an agent stopped in. `past` = the phase is already past the
 * validate step (`validationPast` in a phase worktree; doctor passes true for a merged phase): then
 * the old answer holds and a bare heading counts, so an older phase is never newly failed.
 */
export function validationProblem(phaseDirPath: string, p: string, checkout: string, past = false): string | null {
  if (workflowFlag(checkout, 'nyquist_validation') === 'false') return null;
  const f = `${phaseDirPath}/${p}-VALIDATION.md`;
  if (!isFile(f)) return `no ${p}-VALIDATION.md`;
  const raw = readLatin1(f) ?? '';
  const lines = fileLines(raw.replace(/\r/g, ''));
  // sed -n '/^---$/,/^---$/p'
  let inRange = false;
  let c: string | null = null;
  for (const line of lines) {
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
    if (print) {
      const m = new RegExp(`^nyquist_compliant:${SP}*`).exec(line);
      if (m) {
        c = line.slice(m[0].length);
        break;
      }
    }
  }
  if (c !== null) {
    c = c.replace(new RegExp(`${SP}+#.*$`), '').replace(/["'\s]/g, '');
    c = asciiLower(c);
    if (c === 'true') return null;
  }
  const all = fileLines(raw);
  let heading = false;
  let under = false;
  for (const l of all) {
    if (l.startsWith('## ')) {
      under = l.startsWith('## Validation Audit');
      if (under) heading = true;
      if (under && past) return null;
      continue;
    }
    if (under && /[^ \t\r\f\v]/.test(l)) return null;
  }
  if (heading) return `${p}-VALIDATION.md has a ## Validation Audit heading with nothing under it (nyquist_compliant: false): the audit stopped before it wrote a result`;
  return `${p}-VALIDATION.md is the plan's draft (nyquist_compliant: false, no audit)`;
}

// ── phases ──────────────────────────────────────────────────────────────────

export type PhaseDir = { pd: string; p: string; n: string };

/** The phase number of a phase-<N>-* branch ('' = none) and what its folder's name may start with: padded, then not. */
function phaseDirNames(branch: string): { n: string; names: string[] } {
  const n = /^phase-([0-9]+(?:\.[0-9]+)?)-/.exec(branch)?.[1] ?? '';
  if (n === '') return { n, names: [] };
  const ni = parseInt(n.split('.')[0] as string, 10);
  const nd = n.includes('.') ? `.${n.slice(n.indexOf('.') + 1)}` : '';
  return { n, names: [...new Set([`${String(ni).padStart(2, '0')}${nd}`, `${ni}${nd}`])] };
}

/**
 * gsd_phase_dir — the phase dir for a phase-<N>-* branch (GSD_PD, GSD_P,
 * GSD_N), or null (bash status 1). Dirs come padded (07-, 02.1-) or not (7.1-).
 */
export function phaseDir(checkout: string, branch: string): PhaseDir | null {
  const { n, names: prefixes } = phaseDirNames(branch);
  if (n === '' || !isDir(checkout)) return null;
  for (const c of prefixes) {
    const dir = `${checkout}/.planning/phases`;
    let names: string[] = [];
    try {
      names = readdirSync(dir)
        .filter((x) => !x.startsWith('.') && x.startsWith(`${c}-`))
        .sort();
    } catch {
      names = [];
    }
    for (const name of names) {
      if (isDir(`${dir}/${name}`)) return { pd: `${dir}/${name}`, p: c, n };
    }
  }
  return null;
}

/** gsd_origin_lacks — true when origin answers but has no such branch */
export function originLacks(checkout: string, branch: string): boolean {
  return git(checkout, ['ls-remote', '--exit-code', '--heads', 'origin', branch]).status === 2;
}

/** The local base against origin's as last fetched (no fetch here); null when either ref is missing. */
export function baseLag(checkout: string, base: string): { ahead: number; behind: number } | null {
  const r = git(checkout, ['rev-list', '--left-right', '--count', `refs/heads/${base}...refs/remotes/origin/${base}`]);
  const m = r.status === 0 ? /^(\d+)\s+(\d+)/.exec(r.stdout) : null;
  return m ? { ahead: Number(m[1]), behind: Number(m[2]) } : null;
}

/**
 * Where new work starts: `origin/<base>` when the local base is only behind it (the main checkout could not
 * catch up: uncommitted changes, another branch), else the local base (current, ahead, or with commits of its own).
 */
export function baseStart(checkout: string, base: string): string {
  const lag = baseLag(checkout, base);
  return lag !== null && lag.ahead === 0 && lag.behind > 0 ? `origin/${base}` : base;
}

/** The uncommitted files of a checkout that stop a fast-forward to `to` (git would refuse to overwrite them). */
export function inTheWay(checkout: string, to: string): string[] {
  const list = (args: string[]): string[] => git(checkout, args).stdout.split('\0').filter((f) => f !== '');
  const incoming = new Set(list(['diff', '--name-only', '--no-renames', '-z', 'HEAD', to]));
  const mine = [...list(['diff', '--name-only', '--no-renames', '-z', 'HEAD']), ...list(['ls-files', '--others', '--exclude-standard', '-z'])];
  return [...new Set(mine)].filter((f) => incoming.has(f)).sort();
}

/** A few names from a list, for one message line. */
export const someOf = (files: string[]): string => files.slice(0, 3).join(', ') + (files.length > 3 ? ` and ${files.length - 3} more` : '');

/** gsd_phase_branch — the phase's feature branch ('' = none) */
export function phaseBranch(mainCheckout: string, n: string): string {
  const r = git(mainCheckout, ['for-each-ref', '--format=%(refname:short)', `refs/heads/phase-${n}-*`]);
  if (r.status !== 0) return '';
  const all = chomp(r.stdout).split('\n');
  for (const b of all) {
    if (b === '') continue;
    if (isPrHelperBranch(b, all)) continue;
    return b;
  }
  return '';
}

// A feature slug can itself end in -pr. Only a sibling proves it is a helper.
export function isPrHelperBranch(branch: string, branches: string[]): boolean {
  return branch.endsWith('-pr') && branches.includes(branch.slice(0, -3));
}

/** gsd_is_pr_helper — true when it is the -pr helper of another branch */
export function isPrHelper(mainCheckout: string, branch: string): boolean {
  if (!branch.endsWith('-pr')) return false;
  return git(mainCheckout, ['show-ref', '--verify', '--quiet', `refs/heads/${branch.slice(0, -3)}`]).status === 0;
}

// ── finish gates ────────────────────────────────────────────────────────────

export type GateTree = { ok: boolean; wt: string; tmp: string };

/**
 * gsd_gate_tree — the branch's files for the finish gates: the worktree when
 * it exists, else a throwaway detached worktree (call gateTreeDone after).
 * ok = false when that checkout failed (wt is then the given path).
 */
export function gateTree(mainCheckout: string, branch: string, worktree: string): GateTree {
  if (worktree !== '' && isDir(worktree)) return { ok: true, wt: worktree, tmp: '' };
  let tmp = '';
  try {
    tmp = mkdtempSync(path.join(tmpdir(), 'tmp.'));
  } catch {
    return { ok: false, wt: worktree, tmp: '' };
  }
  const wt = `${tmp}/tree`;
  if (git(mainCheckout, ['worktree', 'add', '-q', '--detach', wt, branch]).status === 0) {
    return { ok: true, wt, tmp };
  }
  rmSync(tmp, { recursive: true, force: true });
  return { ok: false, wt: worktree, tmp: '' };
}

/** gsd_gate_tree_done — remove the throwaway worktree gateTree made */
export function gateTreeDone(mainCheckout: string, g: GateTree, prune = true): void {
  if (g.tmp === '') return;
  git(mainCheckout, ['worktree', 'remove', '--force', g.wt]);
  rmSync(g.tmp, { recursive: true, force: true });
  if (prune) git(mainCheckout, ['worktree', 'prune']);
}

/** a gate that would have refused, opened by GSD_SKIP_GUARD=1 */
export type Skip = { gate: string; why: string };
export type Gate = { ok: boolean; stderr: string; /** phase number merged without verification (verifyDebtGate) */ unverified?: string; skipped?: Skip[] };

const skipsLogged = new Set<string>();
/**
 * One JSON line for each gate GSD_SKIP_GUARD=1 opened, in <git common dir>/gsdt-finish.log. The merged tree is checked
 * again after the phase: a gate already written down by this command is not repeated.
 */
export function logSkips(mainCheckout: string, branch: string, skipped: Skip[] = []): void {
  const fresh = skipped.filter((s) => !skipsLogged.has(s.gate));
  if (fresh.length === 0) return;
  const file = path.join(path.resolve(mainCheckout, chomp(git(mainCheckout, ['rev-parse', '--git-common-dir']).stdout)), 'gsdt-finish.log');
  const commit = chomp(git(mainCheckout, ['rev-parse', '--verify', '--quiet', `refs/heads/${branch}^{commit}`]).stdout);
  const time = new Date().toISOString();
  try {
    appendFileSync(file, fresh.map((s) => `${JSON.stringify({ time, branch, commit, gate: s.gate, why: s.why })}\n`).join(''));
    for (const s of fresh) skipsLogged.add(s.gate);
  } catch (e) {
    process.stderr.write(`⚠ the skipped gates could not be written to ${file}: ${(e as Error).message}\n`);
  }
}

/**
 * Every other gate reads the phase folder and has nothing to say without one: a phase branch must have it. On disk in
 * `checkout`, or with `commit` in that commit (a --pr ships commits, whatever lies in the worktree).
 */
export function phaseFolderGate(checkout: string, branch: string, stage = '', commit = ''): Gate {
  const { n, names } = phaseDirNames(branch);
  const inCommit = (): boolean =>
    git(checkout, ['ls-tree', '-d', '-z', '--name-only', commit, '--', '.planning/phases/']).stdout.split('\0')
      .some((d) => names.some((c) => path.posix.basename(d).startsWith(`${c}-`)));
  if (n === '' || (commit === '' ? phaseDir(checkout, branch) !== null : inCommit())) return { ok: true, stderr: '' };
  const skip = process.env.GSD_SKIP_GUARD === '1';
  return {
    ok: skip,
    stderr:
      `${skip ? '⚠' : '✗'} phase ${n} has no phase folder${stage ? ` (${stage})` : ''}: looked for ${names.map((c) => `.planning/phases/${c}-*/`).join(' or ')} — without it no phase check can run.\n` +
      (skip ? '  GSD_SKIP_GUARD=1 — finishing anyway.\n' : `  Commit the folder on '${branch}'   (or GSD_SKIP_GUARD=1 if the user asked to skip it)\n`),
    ...(skip ? { skipped: [{ gate: 'phase-folder', why: 'no phase folder' }] } : {}),
  };
}

/**
 * gsd_flow_finish_gate — ok = false: refuse the finish; `stderr` is what it printed.
 * flow = strict: no test audit → refused. The requirements (docs/plan-gsdt-domain.md §9):
 * a draft that waits (domainGate = gap-review or approve) is refused under strict and a
 * warning otherwise; an open `keep` is a warning, never a refusal. The Foundation phase's open
 * `stack` step (src/stack.ts stackStep) likewise: refused under strict, a warning otherwise. And
 * the owner test of a phase with screens (src/accept.ts acceptStep, docs/plan-acceptance.md §6).
 * The phase's video (src/film.ts filmStep) is one warning line, never a refusal.
 */
export function flowFinishGate(mainCheckout: string, branch: string, worktree: string): Gate {
  const strict = confGet(mainCheckout, 'flow') === 'strict';
  const skip = process.env.GSD_SKIP_GUARD === '1';
  const pd = phaseDir(worktree, branch);
  if (pd === null) return { ok: true, stderr: '' };
  let stderr = '';
  const skipped: Skip[] = []; // reached only when the variable opens what strict refuses
  const dg = domainGate(worktree, pd.pd, pd.p);
  if (dg.step === 'gap-review' || dg.step === 'approve') {
    if (strict && !skip) {
      return {
        ok: false,
        stderr:
          `✗ phase ${pd.n}'s requirements draft waits (flow = strict): ${dg.step} — ${dg.why}.\n` +
          `  In the phase worktree: gsdt-flow-next ${pd.n} (the gsdt-domain skill)   (or GSD_SKIP_GUARD=1 if the user asked to skip it)\n`,
      };
    }
    if (strict) skipped.push({ gate: 'requirements', why: `${dg.step} — ${dg.why}` });
    stderr += `⚠ phase ${pd.n}'s requirements draft waits: ${dg.step} — ${dg.why}${strict ? ' (GSD_SKIP_GUARD=1 — finishing anyway)' : ''}\n`;
  } else if (dg.step === 'keep') {
    stderr += `⚠ phase ${pd.n} kept nothing for the knowledge base: ${dg.why} — the gsdt-domain skill, part keep (finishing anyway)\n`;
  }
  // the Foundation phase's stack (src/stack.ts stackStep): the owner's choice comes first
  const ss = stackStep(worktree, pd.pd, pd.n, mainCheckout);
  if (ss.open) {
    if (strict && !skip) {
      return {
        ok: false,
        stderr:
          stderr +
          `✗ phase ${pd.n}'s tech stack is not the owner's choice yet (flow = strict): ${STACK_FILE} is ${stackWhat(ss.state)}.\n` +
          `  In the phase worktree: gsdt-flow-next ${pd.n} (its stack step; the gsdt-stack skill)   (or GSD_SKIP_GUARD=1 if the user asked to skip it)\n`,
      };
    }
    if (strict) skipped.push({ gate: 'stack', why: `${STACK_FILE} is ${stackWhat(ss.state)}` });
    stderr += `⚠ phase ${pd.n}'s tech stack is not the owner's choice yet: ${STACK_FILE} is ${stackWhat(ss.state)}${strict ? ' (GSD_SKIP_GUARD=1 — finishing anyway)' : ' — gsdt-flow-next ' + pd.n + ' (finishing anyway)'}\n`;
  }
  // the owner test (src/accept.ts acceptStep): the reviewer tested the screens against what was agreed
  const as = acceptStep(worktree, pd.pd, pd.p, mainCheckout);
  if (as.open) {
    if (strict && !skip) {
      return {
        ok: false,
        stderr:
          stderr +
          `✗ phase ${pd.n}'s owner test is not done (flow = strict): the acceptance step is ${as.state} — ${as.why}.\n` +
          `  In the phase worktree: gsdt-flow-next ${pd.n} (its acceptance step: gsdt-accept run ${pd.n})   (or GSD_SKIP_GUARD=1 if the user asked to skip it)\n`,
      };
    }
    if (strict) skipped.push({ gate: 'owner-test', why: `${as.state} — ${as.why}` });
    stderr += `⚠ phase ${pd.n}'s owner test is not done: the acceptance step is ${as.state} — ${as.why}${strict ? ' (GSD_SKIP_GUARD=1 — finishing anyway)' : ` — gsdt-flow-next ${pd.n} (finishing anyway)`}\n`;
  }
  // the phase's video (src/film.ts filmStep): a warning only, with or without flow = strict — filming
  // never holds a phase back (docs/plan-film.md §4)
  const fs = filmStep(worktree, pd.pd, pd.p);
  if (fs.state === 'missing') stderr += `⚠ no video of phase ${pd.n} yet (gsdt-film run ${pd.n}) — it does not hold the phase\n`;
  else if (fs.state === 'incomplete' || fs.state === 'stale') stderr += `⚠ phase ${pd.n}'s video: ${fs.why} (gsdt-film status ${pd.n}) — it does not hold the phase\n`;
  if (!strict) return { ok: true, stderr };
  const why = validationProblem(pd.pd, pd.p, worktree, validationPast(pd.pd, pd.p));
  if (why === null) return { ok: true, stderr, skipped };
  if (skip) {
    stderr += `⚠ phase ${pd.n} has no test audit: ${why} (GSD_SKIP_GUARD=1 — finishing anyway)\n`;
    return { ok: true, stderr, skipped: [...skipped, { gate: 'test-audit', why }] };
  }
  return {
    ok: false,
    stderr:
      stderr +
      `✗ phase ${pd.n} has no test audit (flow = strict): ${why}.\n` +
      `  In the phase worktree: /gsd-validate-phase ${pd.n}   (or GSD_SKIP_GUARD=1 if the user asked to skip it)\n`,
  };
}

/** `status:` in a file's front matter ('missing' = no file, 'unknown' = no status line) */
function fmStatus(file: string): string {
  const t = readLatin1(file);
  if (t === null) return 'missing';
  const lines = t.replace(/\r/g, '').split('\n');
  if (lines[0] !== '---') return 'unknown';
  for (const l of lines.slice(1)) {
    if (l === '---') break;
    const m = /^status:\s*["']?([^"'#\s]+)/.exec(l);
    if (m) return m[1] as string;
  }
  return 'unknown';
}

/** Every plan ran but the ROADMAP checklist row is not ticked: a warning, never a refusal (ok stays true). */
export function verifyDebtGate(worktree: string, branch: string): Gate {
  const pd = phaseDir(worktree, branch);
  if (pd === null) return { ok: true, stderr: '' };
  let files: string[] = [];
  try {
    files = phaseFileNames(pd.pd);
  } catch {
    return { ok: true, stderr: '' };
  }
  const roadmap = readLatin1(`${worktree}/.planning/ROADMAP.md`);
  if (roadmap === null || !allPlansRan(files) || !rowUnticked(roadmap, pd.n)) return { ok: true, stderr: '' };
  const uat = files.filter((f) => /-UAT\.md$/i.test(f)).sort()[0];
  const ver = fmStatus(`${pd.pd}/${pd.p}-VERIFICATION.md`);
  const uatS = uat === undefined ? 'missing' : fmStatus(`${pd.pd}/${uat}`);
  return {
    ok: true,
    unverified: pd.n,
    stderr:
      `⚠ phase ${pd.n}: every plan ran, but its ROADMAP checklist row is not ticked — the phase is not verified.\n` +
      `  ${pd.p}-VERIFICATION.md: ${ver} · UAT: ${uatS}\n` +
      `  Fix: /gsd-verify-work ${pd.n} in the phase worktree before finishing (gsd-core ticks the row when it passes). Finishing anyway merges it unverified.\n`,
  };
}

type CompletionProblem = {
  step: 'verifier' | 'verify-work' | 'gaps' | 'unavailable';
  run: string;
  note: string;
  /** the report is for older code */
  stale?: true;
  /** verified, only the roadmap row is not ticked yet */
  unticked?: true;
};

/** GSD Core can spill either query's JSON to a temporary file. */
function coreResult(result: RunResult): Record<string, unknown> | null {
  try {
    const output = result.stdout.trim();
    const json = output.startsWith('@file:') ? readFileSync(output.slice(6).trim(), 'utf8') : output;
    const value = JSON.parse(json);
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

/** Flow, finish and recovery use Core's verdict. A complete UAT heading can still contain blocking rows. */
export function phaseCompletionProblem(checkout: string, phase: PhaseDir | null): CompletionProblem | null {
  if (!phase) return null;
  const { pd, n } = phase;
  const directory = relUnder(checkout, pd);
  const unavailable = (what: string, command: string): CompletionProblem => ({
    step: 'unavailable', run: '', note: `could not check ${what}. Run gsd_run ${command} with a current GSD Core.`,
  });
  const statusCommand = `query verification.status "${directory}"`;
  let files: string[];
  try {
    files = phaseFileNames(pd);
  } catch {
    return unavailable('phase evidence', statusCommand);
  }
  const reports = files.filter(name => name === 'VERIFICATION.md' || name.endsWith('-VERIFICATION.md'));
  const verifier = `/gsd-execute-phase ${n}`;
  const hasResults = files.some(name => name.endsWith('UAT.md') && /^\s*result[ \t]*:/im.test(readUtf8(path.join(pd, name)) ?? ''));
  if (!reports.length) {
    return hasResults && allPlansRan(files)
      ? { step: 'verifier', run: verifier, note: 'Every plan ran but the verification report is missing.' }
      : null;
  }
  const fingerprinted = reports.filter(name => {
    const fields = frontmatterValues((readUtf8(path.join(pd, name)) ?? '').split('\n'));
    return fields.has('covered_files') || fields.has('covered_digest');
  });
  // Older phases without a fingerprint or any recorded UAT results retain the legacy gates.
  if (!fingerprinted.length && !hasResults) return null;

  const gsd = cli();
  const candidate = fingerprinted.length === 1 ? fingerprinted[0] : 'verification report';
  const failed = unavailable(`${candidate} freshness`, statusCommand);
  if (!gsd) return failed;
  const resolved = run(gsd, ['query', 'verification.resolve-file', directory, '--raw'], { cwd: checkout });
  const report = path.basename(chomp(resolved.stdout));
  if (resolved.status !== 0 || !reports.includes(report)) return failed;
  if (!fingerprinted.includes(report) && !hasResults) return null;
  const result = run(gsd, ['query', 'verification.status', directory], { cwd: checkout });
  const status = coreResult(result);
  if (result.status !== 0 || !status || status.staleCheckIndeterminate === true) return failed;
  if (status.status === 'stale') {
    const action = typeof status.next_action === 'string' ? status.next_action.trim() : '';
    return { step: 'verifier', run: verifier, note: `${report} is stale.\n  ${action}`.trim(), stale: true };
  }
  if (status.status === 'gaps_found') return { step: 'gaps', run: `/gsd-plan-phase ${n} --gaps`, note: `${report} reports gaps.` };
  if (status.status !== 'passed' && status.status !== 'human_needed') return failed;

  // Exit 1 is a negative verdict with diagnostics. Other failures cannot establish completion.
  const args = ['phase', 'uat-passed', n, '--require-verification'];
  const check = run(gsd, args, { cwd: checkout });
  const verdict = coreResult(check);
  const policy = verdict?.policy as { require_verification?: unknown } | undefined;
  if (!verdict || typeof verdict.passed !== 'boolean' || ![0, 1].includes(check.status) ||
      !Array.isArray(verdict.blockers) || !verdict.blockers.every(item => typeof item === 'string') ||
      (policy !== undefined && policy?.require_verification !== true) ||
      (check.status === 1 && verdict.passed) || verdict.verification_stale_check_indeterminate === true) {
    return unavailable('phase completion', args.join(' '));
  }
  if (verdict.passed && status.status === 'passed' && !verdict.blockers.length && verdict.no_uat_artifacts !== true) {
    // A previous run may have stopped between verification and Core's roadmap update.
    const roadmap = readLatin1(path.join(checkout, '.planning', 'ROADMAP.md'));
    if (roadmap && rowUnticked(roadmap, n) && allPlansRan(files)) {
      return { step: 'verifier', run: verifier, note: 'Verification passed. Resume the phase to mark it complete in ROADMAP.md and STATE.md.', unticked: true };
    }
    return null;
  }
  const note = verdict.blockers.join(', ') || (status.status === 'human_needed' ? `${report} needs human verification` : 'UAT has no passing evidence');
  return { step: 'verify-work', run: `/gsd-verify-work ${n}`, note };
}

/** The verification report that Core reads, by name ('' = none, null = nobody can tell which). */
export function verificationReport(checkout: string, pd: string, reports: string[]): string | null {
  if (reports.length === 0) return '';
  const gsd = cli();
  // without Core the only report is the one; when Core answers, its answer counts, also "none of these"
  if (!gsd) return reports.length === 1 ? (reports[0] as string) : null;
  const r = run(gsd, ['query', 'verification.resolve-file', relUnder(checkout, pd), '--raw'], { cwd: checkout });
  const name = r.status === 0 ? path.basename(chomp(r.stdout)) : '';
  return reports.includes(name) ? name : null;
}

/** Core's verdict on the UAT alone, and the failed checks that still count: it knows which one a later plan resolved and
 *  which one was put off on purpose. null = no answer. */
export function uatVerdict(checkout: string, n: string): { passed: boolean; failed: string[] } | null {
  const gsd = cli();
  if (!gsd) return null;
  const r = run(gsd, ['phase', 'uat-passed', n, '--uat-only'], { cwd: checkout });
  const v = coreResult(r);
  if (v === null || typeof v.passed !== 'boolean' || ![0, 1].includes(r.status) || v.no_uat_artifacts === true) return null;
  const checks = (Array.isArray(v.checks) ? v.checks : []) as { name?: unknown; result?: unknown; passing?: unknown }[];
  return { passed: v.passed, failed: checks.filter((c) => c?.passing === false && c.result === 'issue').map((c) => String(c.name ?? '?')) };
}

export function completionGate(checkout: string, branch: string, stage = ''): Gate {
  const phase = phaseDir(checkout, branch);
  const issue = phaseCompletionProblem(checkout, phase);
  if (!issue || !phase) return { ok: true, stderr: '' };
  const skip = process.env.GSD_SKIP_GUARD === '1';
  const context = stage ? ` (${stage})` : '';
  const action = issue.run ? `  In the phase worktree run ${issue.run}.\n` : '';
  return {
    ok: skip,
    stderr: `${skip ? '⚠' : '✗'} phase ${phase.n}${context}: ${issue.note}\n${action}` +
      (skip ? '  GSD_SKIP_GUARD=1 — finishing anyway.\n' : ''),
    ...(skip ? { skipped: [{ gate: 'completion', why: issue.note }] } : {}),
  };
}

/**
 * gsd_finish_gates — the phase folder, the UI steps, then the test audit. ok = false: refuse.
 * `stderr` is everything bash wrote to stderr, in order. committed = true (--pr): the phase folder must also be in the
 * branch's last commit.
 */
export function finishGates(mainCheckout: string, branch: string, worktree: string, onReady?: (root: string) => void, committed = false): Gate {
  let stderr = '';
  const g = gateTree(mainCheckout, branch, worktree);
  if (!g.ok) {
    stderr += `⚠ could not check out '${branch}' to check its files — the finish gates see only what is on disk\n`;
  }
  let ok = false;
  let unverified: string | undefined;
  let folder = phaseFolderGate(g.wt, branch);
  if (committed && folder.stderr === '') folder = phaseFolderGate(mainCheckout, branch, `committed on '${branch}'`, `refs/heads/${branch}`);
  stderr += folder.stderr;
  const skipped = [...(folder.skipped ?? [])];
  const ui: Gate = folder.ok ? uiFinishGate(mainCheckout, branch, g.wt) : { ok: false, stderr: '' };
  stderr += ui.stderr;
  skipped.push(...(ui.skipped ?? []));
  if (ui.ok) {
    const f = flowFinishGate(mainCheckout, branch, g.wt);
    stderr += f.stderr;
    skipped.push(...(f.skipped ?? []));
    ok = f.ok;
    if (ok) {
      const completion = completionGate(g.wt, branch);
      stderr += completion.stderr;
      skipped.push(...(completion.skipped ?? []));
      ok = completion.ok;
      if (ok) {
        const v = verifyDebtGate(g.wt, branch);
        stderr += v.stderr;
        unverified = v.unverified;
      }
    }
  }
  logSkips(mainCheckout, branch, skipped);
  // Let callers inspect the same phase files before a temporary checkout is removed.
  try {
    if (ok && g.ok) onReady?.(g.wt);
  } finally {
    gateTreeDone(mainCheckout, g);
  }
  return { ok, stderr, unverified, skipped };
}

// ── gsd-core's CLI ──────────────────────────────────────────────────────────

export const GSD_CORE_INSTALL = 'npx @opengsd/gsd-core@latest';

/** gsd_cli — gsd-core's gsd_run (null when none) */
export function cli(): string | null {
  const home = (process.env.HOME ?? process.env.USERPROFILE ?? '');
  const cands = [
    process.env.GSD_CLI ?? '',
    commandOnPath('gsd_run') ?? '',
    `${envOr('CLAUDE_CONFIG_DIR', `${home}/.claude`)}/gsd-core/bin/gsd_run`,
    `${envOr('CODEX_HOME', `${home}/.codex`)}/gsd-core/bin/gsd_run`,
  ];
  for (const c of cands) {
    if (c === '' || !isExec(c)) continue;
    const r = run(c, ['runtime-identity', '--raw']);
    if (r.status !== 0) continue;
    if (r.stdout.includes('"packageName":"@opengsd/gsd-core"') || r.stdout.includes('"packageName": "@opengsd/gsd-core"')) {
      return c;
    }
  }
  return null;
}

/** gsd_cli_missing — why there is no cli(), and the fix */
export function cliMissing(): string {
  return `GSD (gsd-core) not found — install it:  ${GSD_CORE_INSTALL} --claude --global --profile=full`;
}

// ── skill copies this toolkit installed ─────────────────────────────────────

export const GSD_SKILL_MARK = '<!-- gsd-toolkit-skill';
export const GSD_SKILL_MARK_OLD = '<!-- gsd-worktrees-skill';

/** gsd_skill_owned — true when dir is a copy this toolkit placed */
export function skillOwned(dir: string): boolean {
  if (isFile(`${dir}/.gsd-worktrees-skill`)) return true;
  const t = readLatin1(`${dir}/SKILL.md`);
  return t !== null && (t.includes(GSD_SKILL_MARK) || t.includes(GSD_SKILL_MARK_OLD));
}

// `diff -qr -x SKILL.md`: true when the two trees differ (names, types, bytes).
function treesDiffer(a: string, b: string): boolean {
  const list = (d: string): string[] | null => {
    try {
      return readdirSync(d).filter((x) => x !== 'SKILL.md').sort();
    } catch {
      return null;
    }
  };
  const la = list(a);
  const lb = list(b);
  if (la === null || lb === null) return true;
  if (la.join('\0') !== lb.join('\0')) return true;
  for (const name of la) {
    const pa = `${a}/${name}`;
    const pb = `${b}/${name}`;
    let sa;
    let sb;
    try {
      sa = statSync(pa);
      sb = statSync(pb);
    } catch {
      return true;
    }
    if (sa.isDirectory() !== sb.isDirectory()) return true;
    if (sa.isDirectory()) {
      if (treesDiffer(pa, pb)) return true;
    } else {
      try {
        if (!readFileSync(pa).equals(readFileSync(pb))) return true;
      } catch {
        return true;
      }
    }
  }
  return false;
}

/** gsd_skill_differs — true when dest is not the current copy of src */
export function skillDiffers(src0: string, dest0: string): boolean {
  const src = src0.replace(/\/$/, '');
  const dest = dest0.replace(/\/$/, '');
  if (!(isDir(dest) && !isFile(`${dest}/.gsd-worktrees-skill`))) return true;
  if (treesDiffer(src, dest)) return true;
  const d = readLatin1(`${dest}/SKILL.md`) ?? '';
  const kept = fileLines(d)
    .filter((l) => !l.includes(GSD_SKILL_MARK) && !l.includes(GSD_SKILL_MARK_OLD))
    .map((l) => `${l}\n`)
    .join('');
  let s: Buffer;
  try {
    s = readFileSync(`${src}/SKILL.md`);
  } catch {
    return true;
  }
  return !Buffer.from(kept, 'latin1').equals(s);
}

// ── worktree.baseRef in Claude's local settings ─────────────────────────────

function baserefFiles(dir: string): string[] {
  const claudeDir = envOr('CLAUDE_CONFIG_DIR', `${(process.env.HOME ?? process.env.USERPROFILE ?? '')}/.claude`);
  return [`${dir}/.claude/settings.local.json`, `${dir}/.claude/settings.json`, `${claudeDir}/settings.json`];
}

/**
 * gsd_baseref — check|ensure <dir> →
 * head | missing | set | other:<value> | invalid | tracked | unignored
 */
export function baseref(mode: 'check' | 'ensure', dir: string): string {
  const st = baserefState('check', baserefFiles(dir));
  if (mode !== 'ensure' || st !== 'missing') return st;
  const f = '.claude/settings.local.json';
  if (git(dir, ['ls-files', '--error-unmatch', '--', f]).status === 0) return 'tracked';
  if (git(dir, ['check-ignore', '-q', '--', f]).status !== 0) return 'unignored';
  return baserefState('ensure', baserefFiles(dir));
}

/** Claude is one of the repo's providers: only then is Claude's worktree.baseRef worth setting */
export function claudeConfigured(dir: string): boolean {
  return confProviders(dir).split(',').some((p) => p.trim() === 'claude');
}

/** gsd_baseref_ensure — one line saying what happened ('' for head, or no Claude in providers); never fails */
export function baserefEnsure(dir: string, label: string = dir, configDir: string = dir): string {
  if (!claudeConfigured(configDir)) return '';
  const st = baseref('ensure', dir);
  if (st === 'set') return `✔ ${label}/.claude/settings.local.json: worktree.baseRef = "head" (plans in a wave can run in parallel)`;
  if (st === 'head') return '';
  if (st.startsWith('other:')) {
    return `• ${label}/.claude/settings.local.json keeps worktree.baseRef = "${st.slice(6)}" (yours; "head" lets a wave's plans run in parallel)`;
  }
  if (st === 'tracked') {
    return `⚠ ${label}/.claude/settings.local.json is tracked by git — not changed; add worktree.baseRef = "head" yourself so a wave's plans run in parallel`;
  }
  if (st === 'unignored') {
    return `⚠ .claude/settings.local.json is not gitignored in ${label} — not written; run gsdt-init, then add worktree.baseRef = "head" so a wave's plans run in parallel`;
  }
  return `⚠ ${label}/.claude/settings.local.json is not plain JSON — not changed; add worktree.baseRef = "head" yourself so a wave's plans run in parallel`;
}

// ── the planning merge safety: hook, attributes, driver ─────────────────────

export type PlanningHook = { path: string; label: string; versioned: boolean };

/** gsd_planning_hook — where the post-merge hook goes (GSD_HOOK_PATH/LABEL/VERSIONED) */
export function planningHook(repo: string): PlanningHook {
  if (isDir(`${repo}/.husky`)) {
    return { path: `${repo}/.husky/post-merge`, label: '.husky/post-merge', versioned: true };
  }
  const dir = gitOut(repo, ['rev-parse', '--path-format=absolute', '--git-path', 'hooks']) ?? '';
  const gitdir = gitOut(repo, ['rev-parse', '--path-format=absolute', '--git-dir']) ?? '';
  let root = gitOut(repo, ['rev-parse', '--path-format=absolute', '--show-toplevel']) ?? repo;
  if (root === '') root = repo;
  const hookPath = `${dir}/post-merge`;
  let versioned = false;
  if (`${dir}/`.startsWith(`${gitdir}/`)) versioned = false;
  else if (`${dir}/`.startsWith(`${root}/`)) versioned = true;
  let label: string;
  if (versioned) {
    label = relUnder(root, hookPath);
  } else {
    label = `${chomp(git(repo, ['rev-parse', '--git-path', 'hooks']).stdout)}/post-merge (not versioned)`;
  }
  return { path: hookPath, label, versioned };
}

export type PlanningStatus = { missing: string[]; attrsState: 'union' | 'ok' | 'absent'; hook: PlanningHook };

/** gsd_planning_status — GSD_PLANNING_MISSING (as a list) + GSD_ATTRS_STATE (+ the hook info) */
export function planningStatus(repo: string): PlanningStatus {
  const missing: string[] = [];
  const attrs = fileLines(readLatin1(`${repo}/.gitattributes`) ?? '');
  let attrsState: PlanningStatus['attrsState'];
  if (attrs.some((l) => new RegExp(`^\\.planning/(ROADMAP|STATE)\\.md${SP}+merge=union${SP}*$`).test(l))) {
    attrsState = 'union';
  } else if (
    attrs.filter((l) => new RegExp(`^\\.planning/(ROADMAP|STATE)\\.md${SP}+merge=gsd-planning${SP}*$`).test(l)).length === 2
  ) {
    attrsState = 'ok';
  } else {
    attrsState = 'absent';
  }
  if (attrsState !== 'ok') missing.push('attributes');
  if (chomp(git(repo, ['config', '--get', 'merge.gsd-planning.driver']).stdout) !== 'gsdt-planning-merge %O %A %B %P') {
    missing.push('driver');
  }
  const hook = planningHook(repo);
  const hookText = readLatin1(hook.path);
  if (!(isExec(hook.path) && hookText !== null && hookText.includes('gsdt-planning-repair'))) missing.push('hook');
  return { missing, attrsState, hook };
}

const HOOK_BODY = `#!/usr/bin/env sh
# Installed by gsdt-bootstrap-repo (gsd-toolkit).
# .planning/ROADMAP.md and STATE.md merge with a union-then-reconcile driver.
# A pull whose driver was missing, or a merge done by another tool, can still
# leave both sides of a single-value line behind — reconcile them here.
command -v gsdt-planning-repair >/dev/null 2>&1 || exit 0
[ -d .planning ] || exit 0
gsdt-planning-repair || true
`;

/** chmod +x (all three bits, minus the umask) */
export function chmodPlusX(p: string): void {
  const um = process.umask();
  const mode = statSync(p).mode & 0o7777;
  chmodSync(p, mode | (0o111 & ~um));
}

/** `perl -pi -e s///` on bytes: line by line, the line's own "\n" included. */
function perlSubLines(file: string, fn: (line: string) => string): void {
  let raw: string;
  try {
    raw = readFileSync(file, 'latin1');
  } catch {
    return;
  }
  // a CRLF file keeps its endings: the substitutions see LF lines, the line's ending goes back
  const eol = eolOf(raw);
  const parts = lf(raw).match(/[^\n]*\n|[^\n]+$/g) ?? [];
  const out = parts.map(fn).join('');
  writeFileSync(file, eol === '\r\n' ? out.replace(/\n/g, '\r\n') : out, 'latin1');
}

/** gsd_planning_apply — install whatever planningStatus reports missing; returns the ✔/⚠ lines bash echoed */
export function planningApply(repo: string): string[] {
  const attrs = `${repo}/.gitattributes`;
  const out: string[] = [];
  const st = planningStatus(repo);
  const has = (k: string): boolean => st.missing.includes(k);

  if (has('attributes')) {
    if (st.attrsState === 'union') {
      perlSubLines(attrs, (l) => l.replace(/^(\.planning\/(?:ROADMAP|STATE)\.md\s+merge=)union\s*$/, '$1gsd-planning\n'));
      out.push('✔ .gitattributes (migrated .planning merge=union → merge=gsd-planning)');
    }
    for (const line of ['.planning/ROADMAP.md merge=gsd-planning', '.planning/STATE.md merge=gsd-planning']) {
      let raw = '';
      try {
        raw = readFileSync(attrs, 'latin1');
      } catch {
        // none yet
      }
      if (!fileLines(lf(raw)).includes(line)) appendFileSync(attrs, `${line}${eolOf(raw)}`);
    }
    out.push('✔ .gitattributes (merge=gsd-planning for .planning/ROADMAP.md + STATE.md)');
  }

  if (has('driver')) {
    if (registerMergeDriver(repo) && chomp(git(repo, ['config', '--get', 'merge.gsd-planning.driver']).stdout) !== '') {
      out.push('✔ merge driver registered (merge.gsd-planning → gsdt-planning-merge)');
    } else {
      out.push('⚠ could not register the merge driver — gsdt-finish re-asserts it on every run');
    }
  }

  if (has('hook')) {
    const hp = st.hook.path;
    mkdirSync(path.dirname(hp), { recursive: true });
    const existing = readLatin1(hp);
    if (existing !== null && existing.includes('gsd-planning-repair')) {
      // our block from before 0.10.0: its `command -v gsd-planning-repair || exit 0` would end the hook
      perlSubLines(hp, (l) => l.replace(/(?<![\w-])gsd-(planning-repair|bootstrap-repo)(?![\w-])/g, 'gsdt-$1'));
      out.push(`✔ ${st.hook.label} (renamed to gsdt-planning-repair)`);
    } else if (existing !== null || existsSync(hp)) {
      if (!(existing ?? '').includes('gsdt-planning-repair')) {
        // bash: printf '\n%s\n' "$body" | sed '1d' — the leading blank line is dropped
        appendFileSync(hp, `${HOOK_BODY}\n`);
      }
      out.push(`✔ ${st.hook.label} (existing hook repaired)`);
    } else {
      writeFileSync(hp, HOOK_BODY, { mode: 0o666 });
      chmodPlusX(hp);
      out.push(`✔ ${st.hook.label} (created)`);
    }
    try {
      chmodPlusX(hp);
    } catch {
      // bash: chmod failure is ignored here too (no set -e in the lib)
    }
  }
  return out;
}

// ── the 0.10.0 rename (gsd-* → gsdt-*) ──────────────────────────────────────

export const GSD_OLD_SHIMS =
  'scripts/gsd-new-worktree-feature.sh scripts/gsd-finish-worktree-feature.sh scripts/gsd-derive-port.sh scripts/gsd-planning-repair.sh scripts/hooks/gsd-worktree-guard.sh';
export const GSD_OLD_PREMERGE = 'scripts/gsd-premerge-check.sh';

/** gsd_migrate_needed — true when the MAIN checkout still uses the old gsd-* names */
export function migrateNeeded(m: string): boolean {
  for (const rel of [...GSD_OLD_SHIMS.split(' '), GSD_OLD_PREMERGE]) {
    if (isFile(`${m}/${rel}`)) return true;
  }
  if ((readLatin1(`${m}/.claude/settings.json`) ?? '').includes('hooks/gsd-worktree-guard.sh')) return true;
  if (chomp(git(m, ['config', '--get', 'merge.gsd-planning.driver']).stdout) === 'gsd-planning-merge %O %A %B %P') return true;
  if (git(m, ['config', '--local', '--get-regexp', '^gsd-tracker\\.']).status === 0) return true;
  return false;
}

/** gsd_migrate_refuse — throws GsdExit(1) when the MAIN checkout still uses the old names */
export function migrateRefuse(m: string): void {
  if (m === '') return;
  if (!migrateNeeded(m)) return;
  throw new GsdExit(
    1,
    `✖ this repo uses the old gsd-* names (before 0.10.0) — run: gsdt-migrate --apply\n  (in ${m}; plain gsdt-migrate first shows what it changes)\n`,
  );
}

// ── the checkout lock (.git/gsd-cmd.lock — same on-disk format as bash) ─────

let lockDir = '';
let lockHandlersSet = false;

/** gsd_release_lock */
export function releaseLock(): void {
  if (lockDir === '') return;
  try {
    rmSync(lockDir, { recursive: true, force: true });
  } catch {
    // like `rm -rf … || true`
  }
  // Released means released: a command that hands over to a long session (gsdt-start)
  // releases early, and the exit hook must not remove a lock another command took since.
  lockDir = '';
}

/** gsd__mkdir_excl — true only for the one caller that made the dir */
export function mkdirExcl(dir: string): boolean {
  try {
    mkdirSync(dir);
    return true;
  } catch {
    return false;
  }
}

function pidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false; // like `kill -0`: any failure counts as gone
  }
}

/**
 * gsd_acquire_lock — serialize gsdt commands on this checkout. Sync (waits with
 * Atomics.wait). Re-entrant when GSD_LOCK_HELD=1. Registers an exit hook that
 * releases it. No INT/TERM handlers on purpose: Node runs a handler only when the
 * event loop turns, and these commands are synchronous (spawnSync, Atomics.wait),
 * so a handler would keep the command going after the user said stop. A signal
 * kills the process at once (128+n, like bash's trap); the lock it leaves names a
 * dead PID, which the next command reclaims. Prints the same commentary as bash;
 * returns false when it gave up after 300 waits (message on stderr).
 */
export function acquireLock(mainCheckout: string): boolean {
  if (process.env.GSD_LOCK_HELD === '1') return true;
  const dir = `${mainCheckout}/.git/gsd-cmd.lock`;
  lockDir = dir;
  let waited = 0;
  while (!mkdirExcl(dir)) {
    const pidText = readUtf8(`${dir}/pid`);
    const lockpid = pidText === null ? '' : chomp(pidText);
    if (lockpid !== '' && !(/^[0-9]+$/.test(lockpid) && pidAlive(Number(lockpid)))) {
      try {
        renameSync(dir, `${dir}.stale.${process.pid}`);
        rmSync(`${dir}.stale.${process.pid}`, { recursive: true, force: true });
        process.stdout.write(`▶ reclaimed stale gsd lock (owner PID ${lockpid} no longer running)\n`);
      } catch {
        // another waiter won the reclaim
      }
      continue;
    }
    if (waited === 0) {
      process.stdout.write(`▶ another gsd command is using this checkout — waiting (lock: ${dir})…\n`);
    }
    waited++;
    if (waited >= 300) {
      process.stderr.write(`✖ gave up waiting after 300s — if no gsd command is running, remove the stale lock: rm -rf ${dir}\n`);
      return false;
    }
    sleepMs(1000);
  }
  writeFileSync(`${dir}/pid`, `${process.pid}\n`);
  if (!lockHandlersSet) {
    lockHandlersSet = true;
    process.on('exit', releaseLock);
  }
  return true;
}

// ── test / install commands ─────────────────────────────────────────────────

/** gsd__npm_has_test — true when package.json "scripts" defines "test" */
export function npmHasTest(pkgJson: string): boolean {
  const t = readUtf8(pkgJson);
  if (t === null) return false;
  try {
    const test = (JSON.parse(t.replace(/^\uFEFF/, '')) as { scripts?: { test?: unknown } | null } | null)?.scripts?.test;
    return typeof test === 'string' && test.trim() !== '';
  } catch {
    return false; // npm cannot read it either
  }
}

/** gsd_test_cmd — pre-merge test command ('' = skip) */
export function testCmd(repo: string): string {
  const v = confGet(repo, 'test');
  if (v !== '') return v === 'none' ? '' : v;
  return detectTest(repo);
}

/** the test command by the project's files alone ('' = none found) */
export function detectTest(repo: string): string {
  try {
    for (const x of readdirSync(repo)) {
      if (!x.startsWith('.') && x.endsWith('.xcodeproj') && existsSync(`${repo}/${x}`)) return 'xcodebuild test';
    }
  } catch {
    // unreadable dir: no xcodeproj
  }
  const makefile = readLatin1(`${repo}/Makefile`);
  if (isFile(`${repo}/Makefile`) && makefile !== null && fileLines(makefile).some((l) => l.startsWith('test:'))) return 'make test';
  if (isFile(`${repo}/Justfile`) || isFile(`${repo}/justfile`)) return 'just test';
  if (isFile(`${repo}/Cargo.toml`)) return 'cargo test';
  if (isFile(`${repo}/go.mod`)) return 'go test ./...';
  if (isFile(`${repo}/package.json`) && npmHasTest(`${repo}/package.json`)) return 'npm test';
  if (isFile(`${repo}/pyproject.toml`) || isFile(`${repo}/pytest.ini`)) return 'python -m pytest';
  return '';
}

export const PREMERGE_DEFAULT = 'scripts/gsdt-premerge-check.sh';

/** What checks a tree at a finish (`finishCheck`). `later`: the script comes with the branch, so it runs once merged. */
export type FinishCheck =
  | { kind: 'script'; name: string; file: string }
  | { kind: 'tests'; cmd: string }
  | { kind: 'later'; name: string }
  | { kind: 'none'; why: string }
  | { kind: 'refuse'; stderr: string };

/** The finish's settings: `cmd` = the test command, set or detected; `where` = the file to name when one is missing. */
export type FinishSettings = { premerge: string; test: string; cmd: string; where: string };

export function finishSettings(repo: string): FinishSettings {
  return { premerge: confGet(repo, 'premerge'), test: confGet(repo, 'test'), cmd: testCmd(repo), where: `${repo}/.gsd.conf` };
}

/** Everything `tip` changes since it left `base` is under .planning/ (a rename counts on both sides): no code to test.
 *  The flags beat the user's git settings: `diff.ignoreSubmodules` hides a changed submodule. */
export function planningOnly(repo: string, base: string, tip: string): boolean {
  const from = git(repo, ['merge-base', base, tip]);
  if (from.status !== 0) return false;
  const d = git(repo, ['diff', '--name-only', '--no-renames', '--no-ext-diff', '--ignore-submodules=none', '-z', chomp(from.stdout), tip]);
  return d.status === 0 && d.stdout.split('\0').every((f) => f === '' || f.startsWith('.planning/'));
}

/**
 * The pre-merge script, else the tests, for the tree `dir`. Before the merge the script is the main checkout's; after
 * it, the merged tree's own copy when it has one. The settings are never the tree's own: a branch must not turn its
 * tests off. A set `premerge` with no such file, and no script, no test command and no `test = none`, are refused:
 * they used to pass without a word. Only a branch with no code in it (`noCode`) needs no tests.
 */
export function finishCheck(mainCheckout: string, dir: string, beforeMerge: boolean, noCode: () => boolean, settings = finishSettings(mainCheckout)): FinishCheck {
  const { premerge: set, test, where } = settings;
  const name = set || PREMERGE_DEFAULT;
  let later = false;
  if (name !== 'none') {
    const abs = name.startsWith('/') || (WIN && path.isAbsolute(name));
    const own = `${beforeMerge ? mainCheckout : dir}/${name}`;
    const file = abs ? name : existsSync(own) ? own : `${mainCheckout}/${name}`;
    if (isFile(file)) {
      // Windows has no exec bit: the script is run as `sh <script>` there. Elsewhere, falling through to the tests (or
      // to nothing under `test = none`) would merge code the repo meant to gate.
      if (!WIN && !isExec(file)) return { kind: 'refuse', stderr: `✗ ${name} exists but is not executable — chmod +x it (or set premerge = none).\n` };
      return { kind: 'script', name, file };
    }
    later = beforeMerge && !abs && isFile(`${dir}/${name}`);
    if (set !== '' && !later) {
      return { kind: 'refuse', stderr: `✗ premerge = ${set} in .gsd.conf, but there is no such file${abs ? '' : ' in the main checkout or the code to check'}.\n  Fix the path in ${where}, or set premerge = none to use the tests.\n` };
    }
  }
  // Nothing set or found on the base: the first test command may come with this very branch. What its files show goes
  // before what its own .gsd.conf says.
  const cmd = settings.cmd || (test === '' ? detectTest(dir) || testCmd(dir) : '');
  if (cmd !== '') return { kind: 'tests', cmd };
  if (later) return { kind: 'later', name };
  if (test === 'none') return { kind: 'none', why: '.gsd.conf says test = none' };
  if (noCode()) return { kind: 'none', why: 'only .planning/ changed' };
  return {
    kind: 'refuse',
    stderr:
      `✗ no tests: there is ${name === 'none' ? 'no pre-merge script (premerge = none)' : `no ${name}`} and no test command was found, so nothing would check this code.\n` +
      `  In ${where} set  test = <command>  — or  test = none  to finish without tests.\n`,
  };
}

/** gsd_install_cmd — worktree bootstrap command ('' = skip) */
export function installCmd(repo: string): string {
  const v = confGet(repo, 'install');
  if (v !== '') return v === 'none' ? '' : v;
  return detectInstall(repo);
}

/** the install command by the lockfile alone ('' = none found) */
export function detectInstall(repo: string): string {
  if (isFile(`${repo}/pnpm-lock.yaml`)) return 'pnpm install';
  if (isFile(`${repo}/yarn.lock`)) return 'yarn install';
  if (isFile(`${repo}/package-lock.json`) || isFile(`${repo}/package.json`)) return 'npm install';
  return '';
}

/**
 * `IFS= read -r line` on fd 0, for the y/N prompts: one line, byte by byte (nothing past it is consumed);
 * null at end of input (also with a partial line, as bash's read returns 1 then).
 * A terminal's fd 0 can be non-blocking (Node's own tty setup, or the shell that started it): readSync then
 * throws EAGAIN until a key is typed. Wait and retry: taking EAGAIN as "no answer" made every prompt say
 * no at once (gsdt-doctor --fix "Run these? [y/N] Nothing changed.").
 */
export function readStdinLine(): string | null {
  const b = Buffer.alloc(1);
  const bytes: number[] = [];
  const nap = new Int32Array(new SharedArrayBuffer(4));
  for (;;) {
    let n: number;
    try {
      n = readSync(0, b, 0, 1, null);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'EAGAIN') {
        Atomics.wait(nap, 0, 0, 20);
        continue;
      }
      return null;
    }
    if (n === 0) return null;
    if (b[0] === 10) return Buffer.from(bytes).toString('utf8');
    bytes.push(b[0] as number);
  }
}
