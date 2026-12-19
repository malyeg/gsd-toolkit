// src/domain-cli.ts — what the two business-analyst commands share:
// gsdt-domain (the knowledge base, src/commands/domain.ts) and gsdt-reqs (a
// phase's requirements: review and approve, src/commands/reqs.ts). The exit
// that carries a code, the error line under the command's own name, the place
// a command runs in, and a text file read as LF. The steps themselves are in
// src/domain.ts.
import { rootInstructionProblem } from './instruction-files.ts';
import { readFileSync } from 'node:fs';
import { chomp, findMain, git, isFile, lf, phaseDir } from './common.ts';
import { relUnder } from './spawn.ts';
import { err, out } from './stdio.ts';

/** thrown to stop a command with its exit code; `runCli` turns it into the return value */
export class Quit extends Error {
  code: number;
  constructor(code: number) {
    super(`exit ${code}`);
    this.code = code;
  }
}

export const say = (s: string): void => out(`${s}\n`);

/** the error helpers of one command: `✖ <name>: <msg>` on stderr, then stop (64 = usage) */
export type Cli = { name: string; die: (msg: string, code?: number) => never; usage: (msg: string) => never };
export function cli(name: string): Cli {
  const die = (msg: string, code = 1): never => {
    err(`✖ ${name}: ${msg}\n`);
    throw new Quit(code);
  };
  return { name, die, usage: (msg: string): never => die(msg, 64) };
}

/** run a command's body: a Quit becomes its exit code, anything else is thrown on */
export function runCli(body: () => number | Promise<number>): number | Promise<number> {
  try {
    return body();
  } catch (e) {
    if (e instanceof Quit) return e.code;
    throw e;
  }
}

export type Place = { top: string; main: string; branch: string };
/** the checkout a command works in (`--repo`, else the current one), its main checkout and branch */
export function place(c: Cli, repo: string): Place {
  const t = git(repo !== '' ? repo : process.cwd(), ['rev-parse', '--show-toplevel']);
  if (t.status !== 0) c.die('not inside a git repository');
  const top = chomp(t.stdout);
  const main = findMain(top) || top;
  const instructionProblem = rootInstructionProblem(top, main);
  if (instructionProblem) c.die(instructionProblem);
  const branch = chomp(git(top, ['branch', '--show-current']).stdout);
  return { top, main, branch };
}

/** a text file, LF; '' when it cannot be read */
export function readText(f: string): string {
  try {
    return lf(readFileSync(f, 'utf8'));
  } catch {
    return '';
  }
}

/** phase numbers compared as numbers (08 = 8, 02.1 = 2.1) */
const normN = (s: string): string =>
  s
    .split('.')
    .map((x) => String(parseInt(x, 10)))
    .join('.');

export type PhasePlace = Place & { n: string; pd: string; p: string; rel: (f: string) => string };
/**
 * A phase step (gsdt-reqs review and approve, gsdt-accept): only in the phase's own phase-<N>-*
 * worktree. `<N>` '' = from the branch. Refusals name the command (`<cmd> <sub>`).
 */
export function phasePlace(c: Cli, repo: string, n0: string, sub: string): PhasePlace {
  const { die, usage } = c;
  const pl = place(c, repo);
  const m = /^phase-([0-9]+(?:\.[0-9]+)?)-/.exec(pl.branch);
  const n = n0 !== '' ? n0 : m ? (m[1] as string) : '';
  if (n === '') die(`${c.name} ${sub} needs a phase number, or run it in the phase-<N>-* worktree`);
  if (!/^[0-9]+(\.[0-9]+)?$/.test(n)) usage(`invalid phase number: ${n}`);
  if (m === null || normN(m[1] as string) !== normN(n)) {
    die(`${c.name} ${sub} ${n} runs only in the phase-${n}-* worktree (you are on '${pl.branch || 'a detached HEAD'}'). Open it with: gsdt-start -p ${n}`);
  }
  const ph = phaseDir(pl.top, pl.branch);
  if (ph === null) die(`no .planning/phases/ folder for phase ${n} in ${pl.top}`);
  const pd = (ph as { pd: string }).pd;
  return { ...pl, n, pd, p: (ph as { p: string }).p, rel: (f: string) => relUnder(pl.top, f) };
}

/** the text of a `--from <file>` (refused when there is no such file) */
export function readFromFile(c: Cli, f: string): string {
  if (!isFile(f)) c.die(`--from: no such file: ${f}`);
  return readText(f);
}
