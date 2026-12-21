// gsdt-phase-report — where one phase's time went, from Claude Code transcripts and Codex
// session logs. Read-only. Engine: ../phase-report.ts (docs/plan-phase-speed.md §5).
import { realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { findMain, git, phaseBranch } from '../common.ts';
import { GSD_GEMINI_GONE, providerGone } from '../provider.ts';
import { err, out } from '../stdio.ts';
import { phaseReport } from '../phase-report.ts';

export const HELP = `
gsdt-phase-report — where one phase's time went. Reads Claude Code's
transcripts and Codex's session logs; read-only, costs no tokens.

Usage:
  gsdt-phase-report [<N>] [--repo <path>] [--dir <path>]
                    [--provider claude|codex] [--test-pattern <regex>] [--json]

  <N>                 the phase number (default: the phase worktree you are in)
  --repo <path>       the repo whose phase <N> to read (default: the main
                      checkout of the current directory)
  --dir <path>        the phase worktree's path as it was, also when it is
                      gone from disk (a landed phase); with <N>, its folder's
                      phase-<N>- number must match
  --provider <name>   claude or codex: read only that agent's logs (default: both)
  --test-pattern <re> also count a command matching this regular expression
                      as a test command. Built in: vitest, jest, mocha,
                      playwright test, node --test, pytest, go/cargo/flutter/
                      dotnet test, mvn/gradle test, and <pm> [run] test[:x]
                      scripts, also behind cd, env, npx, pnpm --filter … exec.
                      A project's own wrapper script needs this option.
  --json              machine-readable output

It takes the sessions started in the phase's worktree (a session that
cannot be tied to it is listed as missing, never guessed), then the helpers
they started. It reports what the records show, and labels the rest:
session and helper spans, the phase's wall time apart from the summed helper
time, tool calls paired with their results, and test calls. A simple test
call runs a test as its only command (after cd, env and wrappers). A
filtered test call pipes that one test only to output filters (tail, head,
grep, tee, sed, …): it ran and its time counts, but the pipe hides its
status. A test among other commands (&&, ;, || or a pipe to anything else)
is a compound call: counted apart, "not known to have run", with its own
time row and no outcome. Outcomes are what
the records hold: Claude's error flag (no exit code is recorded), Codex's
exit code from the tool's own result, never from the command's text. A
background run counts from its launch to its recorded end (the test ran; no
agent need have waited); a poll is a call that reads a test still running.
Gaps over a minute: ended by a typed message, the part a helper's span
covers, or unclassified. An open question is named only for a question
tool's call. Edit calls are counted whatever their result. Overlapping
intervals are counted once. Per-plan rows only where a helper's plan is
unambiguous. Not measured: model time.

Record text is never printed: no commands, paths, prompts, descriptions,
results or session ids — only fixed labels, known role names (else
"other"), the report's own ids (S1, S1.H1), numbers and times.
CLAUDE_CONFIG_DIR and CODEX_HOME are honored (default ~/.claude, ~/.codex).

Exit: 0 = report printed (also when nothing was found); 64 = bad usage.
`;

class Die extends Error {}

const isDir = (p: string): boolean => {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
};

/** bash $PWD: the logical cwd when the environment's PWD still names this directory */
function bashPwd(): string {
  const cwd = process.cwd();
  const p = process.env.PWD;
  if (p !== undefined && p.startsWith('/')) {
    try {
      if (realpathSync(p) === realpathSync(cwd)) return p;
    } catch {
      /* fall through */
    }
  }
  return cwd;
}

export function main(argv: string[]): number {
  try {
    return run(argv);
  } catch (e) {
    if (e instanceof Die) {
      err(`gsdt-phase-report: ${e.message}\n`);
      return 64;
    }
    throw e;
  }
}

const PHASE_RE = /^[0-9]{1,4}(\.[0-9]{1,3})?$/;
/** two phase numbers name the same phase: 07 = 7, 02.1 = 2.1 (base 10, never octal) */
function samePhase(a: string, b: string): boolean {
  const n = (x: string): string => x.split('.').map((p) => String(Number.parseInt(p, 10))).join('.');
  return n(a) === n(b);
}

function run(argv: string[]): number {
  let phase: string | null = null;
  let repo = '';
  let dir = '';
  let provider: string | null = null;
  let pattern: RegExp | null = null;
  let json = false;
  const a = [...argv];
  while (a.length) {
    const k = a.shift() as string;
    const need = (what: string): string => {
      const v = a.shift();
      if (v === undefined) throw new Die(`${k} needs ${what}`);
      return v;
    };
    switch (k) {
      case '-h':
      case '--help':
        out(HELP);
        return 0;
      case '--json':
        json = true;
        break;
      case '--repo':
        repo = need('a path');
        break;
      case '--dir':
        dir = need('a path');
        break;
      case '--provider':
        provider = need('a name');
        break;
      case '--test-pattern': {
        const v = need('a regular expression');
        try {
          pattern = new RegExp(v);
        } catch {
          throw new Die('--test-pattern: not a valid regular expression (see --help)');
        }
        break;
      }
      default:
        if (k.startsWith('-')) throw new Die('unknown option (see --help)');
        if (!PHASE_RE.test(k)) throw new Die('the phase must be a number (see --help)');
        if (phase !== null) throw new Die('name one phase');
        phase = k;
    }
  }
  if (provider !== null) {
    if (providerGone(provider)) throw new Die(GSD_GEMINI_GONE);
    if (provider !== 'claude' && provider !== 'codex') throw new Die('--provider: claude or codex');
  }
  const pwd = bashPwd();
  let from: 'phase' | 'dir' = 'dir';
  if (dir !== '') {
    dir = path.resolve(pwd, dir);
    // a phase worktree is named phase-<N>-<slug>: its number keeps plan ids to this phase
    const m = /^phase-([0-9]{1,4}(?:\.[0-9]{1,3})?)-/.exec(path.basename(dir));
    if (m && phase !== null && !samePhase(phase, m[1] as string)) throw new Die('the phase number and the --dir folder name name different phases');
    if (phase === null && m) phase = (m[1] as string).replace(/^0+(?=\d)/, '');
  } else if (phase !== null) {
    if (repo !== '' && !isDir(repo)) throw new Die('--repo: no such folder');
    const main = findMain(repo !== '' ? path.resolve(pwd, repo) : pwd);
    if (main === '') throw new Die('not in a git repo: pass --repo or --dir');
    let branch = phaseBranch(main, phase);
    const plain = phase.replace(/^0+(?=\d)/, '');
    if (branch === '' && plain !== phase) branch = phaseBranch(main, plain);
    if (branch === '') throw new Die(`phase ${phase}: no phase branch; pass --dir with the path its worktree had`);
    from = 'phase';
    let wt = '';
    let cur = '';
    for (const line of git(main, ['worktree', 'list', '--porcelain']).stdout.split('\n')) {
      if (line.startsWith('worktree ')) cur = line.slice(9);
      else if (line === `branch refs/heads/${branch}`) wt = cur;
    }
    // a branch with no worktree: the path it had is not known, and a guess could read another folder
    if (wt === '') throw new Die(`phase ${phase}: its branch has no worktree; pass --dir with the path its worktree had`);
    dir = wt;
  } else {
    if (repo !== '') throw new Die('--repo goes with a phase number');
    const top = git(pwd, ['rev-parse', '--show-toplevel']);
    const br = git(pwd, ['rev-parse', '--abbrev-ref', 'HEAD']);
    const m = /^phase-([0-9]+(?:\.[0-9]+)?)-/.exec(br.stdout.trim());
    if (top.status !== 0 || !m) throw new Die('name a phase number, or run it in a phase worktree (see --help)');
    phase = m[1] as string;
    from = 'phase';
    dir = top.stdout.trim();
  }
  const home = process.env.HOME ?? process.env.USERPROFILE ?? '';
  const r = phaseReport({
    dir,
    phase,
    from,
    claudeHome: provider === 'codex' ? null : process.env.CLAUDE_CONFIG_DIR || path.join(home, '.claude'),
    codexHome: provider === 'claude' ? null : process.env.CODEX_HOME || path.join(home, '.codex'),
    testPattern: pattern,
    json,
  });
  out(r.stdout);
  err(r.stderr);
  return r.rc;
}
