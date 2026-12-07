// src/domain-cli.ts — what the two business-analyst commands share:
// gsdt-domain (the knowledge base, src/commands/domain.ts) and gsdt-reqs (a
// phase's requirements: review and approve, src/commands/reqs.ts). The exit
// that carries a code, the error line under the command's own name, the place
// a command runs in, and a text file read as LF. The steps themselves are in
// src/domain.ts.
import { readFileSync } from 'node:fs';
import { chomp, findMain, git, lf } from './common.ts';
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
