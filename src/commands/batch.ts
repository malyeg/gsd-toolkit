// gsdt-batch — run several quick tasks as one batch, in a FRESH session with the
// gsdt-batch skill already running (a batch-<date>-<slug> worktree of its own).
// Port of the bash bin/gsdt-batch (kept as the parity oracle in
// tests/fixtures/p10-old-bins/). wt-new runs as a child with its stdout sent to
// stderr, like the bash `( … ) >&2`; the session is a child too (Node has no exec),
// started in the worktree with the terminal passed through.
import { legacyInstructionProblem } from '../instruction-files.ts';
import { WIN, normalizePath, selfArgv, spawnSyncX as spawnSync } from '../spawn.ts';
import { realpathSync } from 'node:fs';
import { isatty } from 'node:tty';
import path from 'node:path';
import { base, chomp, commandOnPath, confGet, findMain, git, gsdPkg, isDir, isFile, wtdir } from '../common.ts';
import { GSD_GEMINI_GONE, modelResolve, modelValidate, providerArgv, providerGone, providerPrompt, providerRender, providerResolve, sessionResolve } from '../provider.ts';
import { err, out, runSession } from '../stdio.ts';

// The header comment of bin/gsdt-batch before the port = the --help text.
const HELP = `
gsdt-batch — run several quick tasks as one batch, in a FRESH session with
the gsdt-batch skill already running. On Claude the session runs on Opus: the
coordinator fixes what goes wrong mid-batch, and a weaker model there
costs more in failed items than it saves in tokens. The planners
keep the model gsd-core gives them (it never follows the session's model
unless GSD's settings say \`inherit\` — the skill checks that first).

Usage (from anywhere inside the repo):
  gsdt-batch [options] [--] <task list | brief | --file <path>> [gsd-quick-batch flags]

  A task list is what /gsd-quick-batch takes: one item per bulleted or
  numbered line ("- fix …"), quoted as one argument, or --file <path>.
  A brief is anything else, in your own words, quoted:
    gsdt-batch "Read plan/FIX-BRIEF-7.md. Validate every item, fix only the
    real ones, recommend the owner calls."
  ONE small job in a plain sentence takes a short way (the skill gets --one):
  no helper looks at it first; the session writes a failing test, fixes it,
  runs the affected tests and commits:
    gsdt-batch "Fix the price label on the card: it shows no currency."
  It stops, with nothing committed, when the job is bigger than it looked
  (more than 3 files, a new package, a database change, an open product
  question) and names gsd-quick or gsdt-start. A list, a brief, a --file, a
  gsd-quick-batch flag or anything unclear runs with all the steps.
  Everything that is not an option below goes to the skill unchanged.
  The skill shows the sorted list and goes on without asking; add
  --confirm to make it wait for your OK first.
  The skill never lands the batch: it prints the gsdt-finish line. With
  --finish (or \`batch_finish = auto\` in .gsd.conf) it runs gsdt-finish
  itself as its last action, but only for a CLEAN batch: every item built
  and committed, none failed or left for review, no check skipped.
  gsdt-finish still runs the tests first and never pushes when they fail.

Options:
  --provider <p>      claude (default: the repo's provider), codex or custom
  --agent-command <c> the provider's executable
  --model <m>         the session's model (Claude default: opus; others:
                      their configured model). \`default\` = the CLI's own
  --advisor <m>       Claude only, experimental: a stronger model the session
                      asks for advice at hard spots (\`claude --advisor <m>\`),
                      e.g. --advisor opus. It must rank at or above --model
  --name <slug>       the batch's name (default: the first words of the
                      list or brief, or the --file name)
  --repo <path>       the repo (default: the main checkout of the cwd)
  --one               one small job, whatever the words look like (see above)
  --finish            land a clean batch without asking (see above)
  --no-finish         not this time, whatever .gsd.conf says
  --print             print the worktree and command; make nothing

The batch runs in its OWN worktree: gsdt-batch makes a
batch-<YYYY-MM-DD>-<slug> branch + worktree off the base branch (next to the
phase worktrees), then starts the session there. Its commits land on that
branch, never on the base branch; \`gsdt-finish batch-…\` merges it (tests →
merge → push → cleanup, like a phase). Run from inside a batch-* worktree,
it starts the session there instead. A taken name gets -2, -3, … (unless
--name named it: then that worktree is reused). Without a terminal the
worktree is made and the command printed. The Opus default is Claude-only:
other providers launch with their usual model, and gsdt-batch says so.
`;

class Stop extends Error {
  code: number;
  constructor(code: number) {
    super(`exit ${code}`);
    this.code = code;
  }
}
const die = (m: string, code = 64): never => {
  err(`gsdt-batch: ${m}\n`);
  throw new Stop(code);
};
const say = (m: string): void => err(`gsdt-batch: ${m}\n`);

/** slugify — text → a-z0-9 words joined by -, at most 5 words / 40 chars (trailing - stripped) */
export function slugify(text: string): string {
  const lower = text.replace(/[A-Z]/g, (c) => c.toLowerCase());
  const words = lower.replace(/[^a-z0-9]/g, ' ').split(' ').filter((w) => w !== '');
  return words.slice(0, 5).join('-').slice(0, 40).replace(/-+$/, '');
}

/** The name a batch gets from its first argument: first non-blank line, one list marker removed. */
export function firstItem(first: string): string {
  const lines = `${first}\n`.split('\n').filter((l) => !/^[ \t\r\f\v]*$/.test(l));
  return (lines[0] ?? '').replace(/^[ \t\r\f\v]*(?:[-*]|[0-9]+[.)])[ \t\r\f\v]+/, '');
}

/** Does an argument belong to the task list (not the flags)? The bash `case` patterns. */
export function isListItem(a: string): boolean {
  return a.includes('\n') || /^-[ \t\n\r\f\v]/.test(a) || /^\*[ \t\n\r\f\v]/.test(a) || /^[0-9][\s\S]*[.)][ \t\n\r\f\v]/.test(a);
}

/** Words that make a sentence more than one job, or a brief: check, list, recommend first. Quoted text is taken out before. */
const MANY_RE = /\b(?:each|every|all|both|several|these|those|also|plus|then|as well as|brief|validate|verify|recommend|suggest|review|audit|investigate|findings|issues|bugs|tasks|todos|typos)\b/i;
/** "… and rename …": a second order in the same sentence */
const SECOND_ORDER_RE = /(?:\band|,|&)\s+(?:add|build|change|create|delete|drop|fix|hide|make|move|remove|rename|replace|set|show|sort|update|write)\b/i;
/** "login, signup, reset", "login, signup and reset", "login, signup": a list of targets, not an aside (", like 1,250.50, …", ", which …,") */
const COMMA_LIST_RE = /,\s+(?!(?:like|such|e\.g|i\.e|for|which|who|when|where|while|if|not|even|as|but|so|please)\b)(?:[a-z'-]+(?:\s+[a-z'-]+){0,2}(?:,|\s+(?:and|or|&)\s)|[a-z'-]+(?:\s+[a-z'-]+)?[.!?]?$)/i;
const DOC_RE = /[\w./-]+\.(?:md|txt|csv|docx?|pdf|xlsx?)\b/i;

/**
 * One small job, plain enough to skip the scout (the skill's `--one`)? Only a single short argument in plain English
 * with nothing that points at more work. Any doubt is a no: then the batch runs as it always did.
 */
export function isOneJob(args: string[]): boolean {
  const own = ['--confirm', '--finish', '--one']; // the skill's own flags; any other one is gsd-quick-batch's
  const jobs = args.filter((a) => !own.includes(a));
  const text = (jobs[0] ?? '').trim();
  if (jobs.length !== 1 || text.startsWith('--') || text.includes('\n') || text.length > 300) return false;
  const plain = firstItem(text).replace(/"[^"]*"|“[^”]*”|`[^`]*`/g, '""');
  const latin = plain.match(/[a-z]/gi)?.length ?? 0;
  if (latin < 3 || (plain.match(/[^\x00-\u024f\u2000-\u206f]/g)?.length ?? 0) > latin) return false; // the word lists are English
  if (/;|https?:\/\//.test(plain) || /(?:^|\s)\(?\d+[.)]\s/.test(plain)) return false;
  if ((plain.match(/[.!?](?=\s+\S)/g)?.length ?? 0) > 1) return false; // more than two sentences
  if (DOC_RE.test(plain) && !/\b(?:typo|misspell\w*|spelling)\b/i.test(plain)) return false; // the file may hold many items
  return !MANY_RE.test(plain) && !SECOND_ORDER_RE.test(plain) && !COMMA_LIST_RE.test(plain.trim());
}

const pad = (n: number): string => String(n).padStart(2, '0');
/** `date +%Y-%m-%d` */
const today = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function run(argv: string[]): number | Promise<number> {
  let PROVIDER = '';
  let COMMAND = '';
  let MODEL = '';
  let MODEL_SET = false;
  let ADVISOR = '';
  let REPO = '';
  let PRINT = false;
  let FINISH = ''; // '' = what .gsd.conf says, 'yes' = --finish, 'no' = --no-finish
  let NAME = '';
  let FILE = '';
  let FILE_AT = -1;
  const REST: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i] as string;
    const left = argv.length - i;
    switch (a) {
      case '--name':
        if (left < 2) die('--name needs a slug');
        NAME = argv[++i] as string;
        break;
      case '--file':
        if (left < 2) die('--file needs a path');
        FILE = argv[++i] as string;
        FILE_AT = REST.length;
        REST.push('--file', FILE);
        break;
      case '--provider':
        if (left < 2) die('--provider needs a name');
        PROVIDER = argv[++i] as string;
        break;
      case '--agent-command':
        if (left < 2) die('--agent-command needs a command');
        COMMAND = argv[++i] as string;
        break;
      case '--model':
        if (left < 2) die('--model needs a model');
        MODEL = argv[++i] as string;
        MODEL_SET = true;
        break;
      case '--advisor':
        if (left < 2) die('--advisor needs a model');
        ADVISOR = argv[++i] as string;
        break;
      case '--repo':
        if (left < 2) die('--repo needs a path');
        REPO = argv[++i] as string;
        break;
      case '--print':
        PRINT = true;
        break;
      case '--finish':
        FINISH = 'yes';
        break;
      case '--no-finish':
        FINISH = 'no';
        break;
      case '-h':
      case '--help':
        out(HELP);
        return 0;
      case '--':
        REST.push(...argv.slice(i + 1));
        i = argv.length;
        break;
      default:
        REST.push(a);
    }
  }
  if (REST.length === 0) die('nothing to run: gsdt-batch "- task one\n- task two", or gsdt-batch --file <path>');

  const MAIN = findMain(REPO || process.cwd());
  const instructionProblem = legacyInstructionProblem(REPO, MAIN);
  if (instructionProblem) die(instructionProblem, 1);
  if (MAIN === '') die(`not inside a git repository${REPO !== '' ? `: ${REPO}` : ''}`);
  const BASE = base(MAIN);
  if (BASE === '') die(`could not tell the base branch — set 'base = <branch>' in ${MAIN}/.gsd.conf`);

  // gsd-core runs a batch in the checkout it starts in only when that checkout
  // has its own .planning/ (else it uses the main checkout's, and merges there).
  if (chomp(git(MAIN, ['ls-tree', '-d', BASE, '--', '.planning']).stdout) === '') {
    die(`'.planning/' is not committed on '${BASE}': the batch worktree would have none, and gsd-core would then run the batch in the main checkout. Commit .planning/ first (GSD's commit_docs = true).`);
  }

  // Landing a clean batch without asking: --finish / --no-finish, else batch_finish.
  if (FINISH === '') {
    const bf = confGet(MAIN, 'batch_finish');
    if (!['', 'auto', 'manual'].includes(bf)) die(`batch_finish = '${bf}' is not a value (use auto or manual) — edit ${MAIN}/.gsd.conf`);
    if (bf === 'auto') FINISH = 'yes';
  }
  const AUTO_FINISH = FINISH === 'yes' && !REST.includes('--finish');

  // Where the session runs: the current batch-* worktree, or a new one.
  const hereDir = REPO || process.cwd();
  const hb = git(hereDir, ['branch', '--show-current']);
  const HERE_BR = hb.status === 0 ? chomp(hb.stdout) : '';
  const ht = git(hereDir, ['rev-parse', '--show-toplevel']);
  const HERE_TOP = ht.status === 0 ? chomp(ht.stdout) : '';
  let DEST = '';
  let MAKE = false;
  let BR = '';
  if (HERE_BR.startsWith('batch-') && REPO === '' && HERE_TOP !== MAIN) {
    DEST = HERE_TOP;
    BR = HERE_BR;
  }
  if (DEST === '') {
    let SLUG: string;
    if (NAME !== '') SLUG = slugify(NAME.startsWith('batch-') ? NAME.slice(6) : NAME);
    else if (FILE !== '') {
      const f = FILE.slice(FILE.lastIndexOf('/') + 1);
      const dot = f.lastIndexOf('.');
      SLUG = slugify(dot >= 0 ? f.slice(0, dot) : f);
    } else {
      let first = '';
      for (const a of REST) {
        if (!a.startsWith('--')) {
          first = a;
          break;
        }
      }
      SLUG = slugify(firstItem(first));
    }
    if (SLUG === '') SLUG = 'batch';
    BR = `batch-${today()}-${SLUG}`;
    if (NAME === '') {
      // a derived name never reuses another batch's worktree
      let n = 1;
      let tryBr = BR;
      while (git(MAIN, ['show-ref', '--verify', '--quiet', `refs/heads/${tryBr}`]).status === 0) {
        n++;
        tryBr = `${BR}-${n}`;
      }
      BR = tryBr;
    }
    let w = '';
    for (const line of git(MAIN, ['worktree', 'list', '--porcelain']).stdout.split('\n')) {
      if (line.startsWith('worktree ')) w = line.slice(9);
      if (line === `branch refs/heads/${BR}`) {
        DEST = w;
        break;
      }
    }
    if (DEST === '') DEST = `${path.dirname(MAIN)}/${wtdir(MAIN)}/${BR}`;
    MAKE = true;
  }

  // --file: the session runs in the worktree, so the path is made absolute, and
  // a file git tracks on the base branch is read from the worktree's own copy.
  if (FILE_AT >= 0) {
    let abs = FILE.startsWith('/') || (WIN && path.isAbsolute(FILE)) ? FILE : `${process.cwd()}/${FILE}`;
    if (!isFile(abs)) die(`--file: no such file: ${FILE}`);
    abs = normalizePath(`${realpathSync(path.dirname(abs))}/${path.basename(abs)}`);
    const mainp = normalizePath(realpathSync(MAIN));
    if (abs.startsWith(`${mainp}/`)) {
      const rel = abs.slice(mainp.length + 1);
      if (git(MAIN, ['cat-file', '-e', `${BASE}:${rel}`]).status === 0) abs = `${DEST}/${rel}`;
    }
    REST[FILE_AT + 1] = abs;
  }
  if (providerGone(PROVIDER)) die(GSD_GEMINI_GONE);
  const pr = providerResolve(MAIN, PROVIDER, COMMAND);
  if (!pr.ok) {
    if (pr.message !== '') err(`${pr.message}\n`);
    return 64;
  }
  const P = pr.value.provider;
  const AGENT = pr.value.command;
  if (P === 'claude') {
    if (!MODEL_SET) MODEL = 'opus';
    const bad = modelValidate(P, MODEL);
    if (bad) {
      if (bad.message !== '') err(`${bad.message}\n`);
      return 64;
    }
    if (MODEL === 'default') MODEL = '';
  } else {
    const mr = modelResolve(MAIN, P, MODEL);
    if (!mr.ok) {
      if (mr.message !== '') err(`${mr.message}\n`);
      return 64;
    }
    MODEL = mr.value;
    say(`the Opus default is Claude-only; ${P} runs with its usual model.`);
  }

  // Flags first, then the task list on lines of its own: a flag typed after
  // the list must not become part of its last item.
  // --finish is the skill's own flag (never gsd-quick-batch's): it goes first.
  // --one, too: one plain small job, no scout. A custom agent's prompt names the full steps, so it keeps them.
  let FLAGS = AUTO_FINISH ? '--finish' : '';
  if (P !== 'custom' && !REST.includes('--one') && isOneJob(REST)) FLAGS = FLAGS !== '' ? `--one ${FLAGS}` : '--one';
  let LIST = '';
  for (const a of REST) {
    if (isListItem(a)) LIST = LIST !== '' ? `${LIST}\n${a}` : a;
    else FLAGS = FLAGS !== '' ? `${FLAGS} ${a}` : a;
  }
  let ARGS = FLAGS;
  if (LIST !== '') ARGS = ARGS !== '' ? `${ARGS}\n${LIST}` : LIST;
  const PROMPT = providerPrompt(P, 'batch', ARGS);
  const sn = sessionResolve(MAIN, path.basename(DEST));
  if (!sn.ok) {
    if (sn.message !== '') err(`${sn.message}\n`);
    return 64;
  }
  const av = providerArgv(P, AGENT, PROMPT, MODEL, '', sn.value, ADVISOR);
  if (!av.ok) {
    if (av.message !== '') err(`${av.message}\n`);
    return 64;
  }
  const ARGV = av.value;

  if (PRINT) {
    if (MAKE && !isDir(DEST)) say(`would make worktree ${DEST} (branch '${BR}' off ${BASE})`);
    else say(`would use worktree ${DEST}`);
    out(`${providerRender(DEST, ...ARGV)}\n`);
    return 0;
  }
  if (MAKE) {
    // `( cd "$MAIN" && … gsdt-wt-new --batch "$BR" ) >&2`: its stdout goes to stderr
    const r = spawnSync(...selfArgv('wt-new', ['--batch', BR]), {
      cwd: MAIN,
      env: { ...process.env, GSD_WT_NEW_SUPPRESS_NEXT: '1' },
      stdio: ['inherit', 2, 'inherit'],
    });
    if (r.error || r.status !== 0) die(`could not make the batch worktree ${BR}`, 1);
  }
  if (!isatty(0) || !isatty(1)) {
    out(`${providerRender(DEST, ...ARGV)}\n`);
    return 0;
  }
  if (commandOnPath(AGENT) === null) die(`${AGENT} not found on PATH`, 69);
  out(`▶ opening a ${P} batch session${MODEL !== '' ? ` on ${MODEL}` : ''}${ADVISOR !== '' ? ` (advisor: ${ADVISOR})` : ''} in ${DEST}…\n`);
  if (FINISH === 'yes') out(`  a clean batch lands by itself (--finish); if it does not: gsdt-finish ${BR}\n`);
  else out(`  land it afterwards: gsdt-finish ${BR}\n`);
  if (!isDir(DEST)) die(`cannot enter ${DEST}`, 1);
  return runSession(ARGV[0] as string, ARGV.slice(1), DEST);
}

export function main(argv: string[]): number | Promise<number> {
  try {
    return run(argv);
  } catch (e) {
    if (e instanceof Stop) return e.code;
    throw e;
  }
}
