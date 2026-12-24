// src/foreman-tools.ts — the late tools a job of gsdt-foreman may ask for, because they need a browser or the
// reviewer: docs/plan-foreman-part2.md "Tools a job cannot start itself". A fixed list: the words come from a job.
// Run by src/foreman-check.ts. Tests: tests/ts/p22-foreman.test.ts.
import { realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { selfArgv } from './spawn.ts';

/** `review`: it asks the reviewer, who needs the internet (src/foreman-accept.ts) */
export type Tool = { argv: string[]; env: Record<string, string>; review: boolean };
const LIST = 'gsdt-ui check|shots <N>, gsdt-ui walk <file.md>, gsdt-accept run <N>, browser <script.mjs> [arguments]; NAME=value before it for what a job of LAYOUT.md needs';
/** what would change the program itself, its keys or its places */
const SHUT = /^(PATH|HOME|USERPROFILE|SHELL|TMPDIR|ENV|BASH_ENV|IFS)$|^(NODE|NPM|DYLD|LD|GSD|GSDT|GIT|CLAUDE|ANTHROPIC|OPENAI|CODEX|XDG|SSH)_/i;

/** where a walk leaves its report and pictures for the job */
export const WALK_DIR = '.gsdt-walk';

/** inside the worktree, also behind every link; '' = not */
function own(wt: string, file: string): string {
  try {
    const top = realpathSync(wt), f = realpathSync(path.resolve(wt, file));
    return f.startsWith(`${top}/`) && statSync(f).isFile() ? f : '';
  } catch {
    return '';
  }
}

export function toolOf(words: string[], o: { wt: string; phase: string }): Tool | { why: string } {
  const env: Record<string, string> = {};
  let i = 0;
  for (let m: RegExpExecArray | null; (m = /^([A-Za-z_][A-Za-z0-9_]*)=([\s\S]*)$/.exec(words[i] ?? '')) !== null; i++) {
    const [, name = '', value = ''] = m;
    if (SHUT.test(name)) return { why: `a job may not set ${name}` };
    env[name] = value;
  }
  const [cmd = '', ...args] = words.slice(i);
  if (cmd === 'browser') {
    const f = own(o.wt, args[0] ?? '');
    if (f === '' || !/\.(mjs|js|cjs|ts)$/.test(f)) return { why: `browser needs a script of this worktree, and "${args[0] ?? ''}" is none` };
    // Playwright of the project, else the global one: looked up inside the sandbox
    return { argv: ['/bin/sh', '-c', 'export PLAYWRIGHT_MODULE="${PLAYWRIGHT_MODULE:-$(npm root -g 2>/dev/null)/playwright}"; exec node "$@"', 'browser', f, ...args.slice(1)], env, review: false };
  }
  const sub = args[0] ?? '', rest = args.slice(1), said = [cmd, ...args].join(' ');
  const go = (name: string, review: boolean, more: string[] = []): Tool => { const [c, a] = selfArgv(name, [...args, ...more]); return { argv: [c, ...a], env, review }; };
  const phaseOnly = rest.length === 0 || (rest.length === 1 && rest[0] === o.phase);
  if ((cmd === 'gsdt-ui' && ['check', 'shots'].includes(sub)) || (cmd === 'gsdt-accept' && sub === 'run')) {
    return phaseOnly ? go(cmd.slice(5), cmd === 'gsdt-accept') : { why: `a job may not run "${said}": only "${cmd} ${sub} ${o.phase}"` };
  }
  if (cmd === 'gsdt-ui' && sub === 'walk' && rest.length === 1) return own(o.wt, rest[0] ?? '') === '' ? { why: `gsdt-ui walk needs a file of this worktree, and "${rest[0]}" is none: a job may not walk it` }
    // not its own choice, a folder of the sandbox: that one is gone before the job can look. It ignores itself in git
    : go('ui', false, ['--out', `${realpathSync(o.wt)}/${WALK_DIR}`]);
  return { why: `"${said}" is not a tool a job can ask for: ${LIST}` };
}
