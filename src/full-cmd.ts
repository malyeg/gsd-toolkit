// full-cmd.ts — is this shell command a full test run? (docs/plan-full-runs.md) It reads the command, and a script that
// is called one level deep. Any doubt = not full: a focused run is never held.
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';

/** Stands where the shell would put in something that we do not know. */
const UNKNOWN = '\0';
const INSIDE = String.raw`\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)`;
const TOKEN = new RegExp(
  [
    String.raw`(?<gap>\\\n|[^\S\n]+)`,
    String.raw`(?<sub>[$<>]${INSIDE}|\x60[^\x60]*\x60)`,
    String.raw`<<(?<tabs>-?)[ \t]*(?<q>['"]?)(?<doc>[\w-]+)\k<q>`,
    String.raw`(?<into>\d*(?:<<<|&>+|[<>]+[&|]?))`,
    String.raw`(?<op>\n|&&|\|[|&]?|;+|[&()])`,
    String.raw`'(?<single>[^']*)'`,
    String.raw`"(?<double>(?:[^"\\]|\\[^])*)"`,
    String.raw`(?<plain>\\[^]|\$(?:\w+|\{[^}]*\}|[@*#?!$-])?|[^\s'"\\$\x60<>&|;()]+)`,
  ].join('|'),
  'y',
);

/** A command line cut at its operators; redirects, comments and here-documents left out. [] = an open quote: not read. */
function split(text: string, vars: (name: string) => string): { words: () => string[]; op: string }[] {
  const parts: { words: () => string[]; op: string }[] = [];
  let words: string[] = [], cur: string | null = null, drop = false, doc = '';
  // `$NAME` is filled in when the part runs, not when it is read: an earlier part may set it
  const fill = (w: string): string => w.replace(/\0(\w+)\0/g, (_, n: string) => vars(n));
  const keep = (s: string): string => s.replace(/\$\(|\x60|\$\{?([A-Za-z_]\w*)\}?|\$\{[^}]*\}|\$[\d@*#?!$-]/g, (_, n?: string) => (n === undefined ? UNKNOWN : `\0${n}\0`));
  const end = (): void => {
    if (cur !== null && !drop) words.push(cur);
    drop &&= cur === null;
    cur = null;
  };
  const cut = (op: string): void => {
    end();
    const w = words;
    parts.push({ words: () => w.map(fill), op });
    words = [];
  };
  for (let i = 0; i < text.length; ) {
    const re: RegExp = text[i] === '#' && cur === null ? /#.*/y : TOKEN;
    re.lastIndex = i;
    const t: RegExpExecArray | null = re.exec(text);
    if (t === null) return [];
    i += t[0].length;
    const g = t.groups;
    if (g === undefined) continue; // a comment
    if (g.gap !== undefined) end();
    else if (g.doc !== undefined) end(), (doc = `^${g.tabs === '' ? '' : '\\t*'}${g.doc}$`);
    else if (g.into !== undefined) end(), (drop = true);
    else if (g.op !== undefined) {
      cut(g.op);
      if (g.op !== '\n' || doc === '') continue;
      const e = new RegExp(doc, 'm').exec(text.slice(i));
      i = e === null ? text.length : i + e.index + e[0].length;
      doc = '';
    } else {
      const { sub, single, double, plain } = g;
      cur = (cur ?? '') + (sub !== undefined ? UNKNOWN : single ?? (double !== undefined ? keep(double).replace(/\\(["\\$\n])/g, '$1') : plain?.startsWith('\\') ? plain.slice(1) : keep(plain as string)));
    }
  }
  cut('');
  return parts;
}

/** One program that a command starts: where, with which own variables, and what the script it calls starts. */
export type Run = { dir: string | null; env: Record<string, string>; words: string[]; bg: boolean; inside: Run[] };

const BEFORE = new Set(['if', 'then', 'else', 'elif', 'do', 'while', 'until', '!', '{', 'time', 'exec', 'command']);
const WRAPPER = new Set(['env', 'nice', 'nohup', 'timeout', 'gtimeout', 'caffeinate', 'npx', 'bunx']);
const SHELL = new Set(['bash', 'sh', 'zsh', 'source', '.']);

/** The text of a shell script; null = not there, too big, or a program of another kind. */
function script(file: string): string | null {
  try {
    if (!statSync(file).isFile() || statSync(file).size > 65536) return null;
    const text = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
    return /^#!(?!.*\b(ba|z)?sh\b)/.test(text) ? null : text;
  } catch {
    return null;
  }
}

export function runsOf(command: string, cwd: string, given: Record<string, string> = {}, deep = 1): Run[] {
  const vars: Record<string, string> = { ...given }, env: Record<string, string> = { ...given };
  const runs: Run[] = [], outer: (string | null)[] = [];
  let dir: string | null = cwd;
  for (const p of split(command, (n) => vars[n] ?? UNKNOWN)) {
    const words = p.words();
    const own: Record<string, string> = {};
    const exported = words[0] === 'export';
    if (exported) words.shift();
    for (let w = words[0]; w !== undefined; w = words[0]) {
      const set = /^([A-Za-z_]\w*)=([^]*)$/.exec(w);
      if (set !== null) own[set[1] as string] = set[2] as string;
      else if (WRAPPER.has(w)) while (/^(-.*|\d+[smh]?)$/.test(words[1] ?? '')) words.splice(1, 1);
      else if (/^(pnpm|yarn|npm)$/.test(w) && words[1] === 'exec') words.splice(1, words[2] === '--' ? 2 : 1);
      else if (!BEFORE.has(w)) break;
      words.shift();
    }
    const [prog, to] = words;
    if (p.op === '(') outer.push(dir);
    if (prog === undefined) Object.assign(vars, own), exported && Object.assign(env, own);
    else if (/^(cd|pushd|popd)$/.test(prog)) {
      Object.assign(env, own); // `FULL_RUN_WHY="…" cd x && pnpm test`
      dir = to === undefined || /^[-~]|\0/.test(to) || (dir === null && !path.isAbsolute(to)) ? null : path.resolve(dir ?? '/', to);
    } else {
      const c = SHELL.has(path.basename(prog)) ? words.findIndex((w) => /^-[a-z]*c$/.test(w)) : -1;
      const file = SHELL.has(path.basename(prog)) ? words.slice(1).find((w) => !w.startsWith('-')) : prog.includes('/') ? prog : undefined;
      const text = deep === 0 || dir === null ? null : c > 0 ? words[c + 1] ?? null : file === undefined ? null : script(path.resolve(dir, file));
      const all = { ...env, ...own };
      runs.push({ dir, env: all, words, bg: p.op === '&' && !/\bwait\b/.test(command), inside: text === null ? [] : runsOf(text, dir as string, all, deep - 1) });
    }
    if (p.op === ')' && outer.length > 0) dir = outer.pop() as string | null;
  }
  return runs;
}

// ── full or not ──────────────────────────────────────────────────────────────

/** A variable that may choose tests. */
const CHOOSES = /(^|_)(GREP|FILTER|SPECS?|ONLY|MATCH|PATTERN|SHARDS?|SUITES?|TAGS?|GROUPS?|TESTS?|PROJECT|ADDOPTS|(TEST|SPEC|E2E)_FILES?)$/i;
/** Arguments that choose no test: how it runs, what it prints. The first kind has a value. */
const VALUE = /^(--(reporter|workers|max-?workers|retries|trace|output|(test-?)?timeout|max-?fail(ures)?|color|tb|repeat-each|test-reporter)|-j|-n)$/i;
const PLAIN = /^(--|\d+%?|--(headed|headless|ci|silent|verbose|quiet|bail|coverage|force-?exit|run-?in-?band|run|no-color|no-coverage|pass-?with-?no-?tests|update-snapshots|if-present|(no-)?fail-fast)|-[svqxiu]+)$/i;
const cutEq = (a: string): [string, string?] => a.split(/=(.*)/s, 2) as [string, string?];
const harmless = (args: string[]): boolean =>
  args.every((a, i) => PLAIN.test(a) || VALUE.test(cutEq(a)[0]) || (i > 0 && VALUE.test(args[i - 1] as string)) || PLAIN.test(cutEq(a)[0]));

/** A script of package.json that is a whole suite by its name: test, e2e, test:e2e, test:ci … */
const testScript = (name: string): boolean => /(^|[:_-])(tests?|e2e)($|[:_-])/.test(name) && name.split(/[:_-]/).every((p) => /^(tests?|e2e|all|full|ci|unit|integration|coverage|run)$/.test(p));

const bare = (name: string): string => name.replace(/^@[^/]*\//, '');
function packageJson(dir: string): { name: string; scripts: [string, string][] } {
  try {
    const j = JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8')) as { name?: unknown; scripts?: object };
    return { name: bare(String(j.name ?? '')), scripts: Object.entries(j.scripts ?? {}).filter(([n, b]) => testScript(n) && typeof b === 'string') };
  } catch {
    return { name: '', scripts: [] };
  }
}

/** One spelling for the ways to start the same thing. `where` = the package, or the folder for another program. */
type Form = { where: string; head: string; rest: string[]; script: boolean };
const label = (f: Form): string => (f.script ? f.head : [f.head, ...f.rest].join(' ')) + (f.where === '.' ? '' : ` (${f.where})`);
const same = (f: Form, k: Form): boolean =>
  f.where === k.where && f.head === k.head && f.script === k.script && harmless(k.rest.filter((a) => !f.rest.includes(a))) && harmless(f.rest.filter((a) => !k.rest.includes(a)));

function form(run: Run, top: string): Form | null {
  if (run.dir === null) return null;
  const [prog, ...args] = run.words as [string, ...string[]];
  const here = run.dir;
  const nameOf = (dir: string): string => packageJson(dir).name || path.relative(top, dir) || '.';
  if (!/^(npm|pnpm|yarn|bun)$/.test(prog)) return { where: path.relative(top, here) || '.', head: prog.replace(/^.*node_modules\/\.bin\//, ''), rest: args, script: false };
  let where = '', head = '';
  const rest: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i] as string;
    const [flag, value] = cutEq(a);
    const next = (): string => value ?? args[++i] ?? '';
    // a PACKAGE filter is no test filter
    if (/^(--filter|-F|--workspace)$/.test(flag) || (flag === '-w' && prog === 'npm') || (a === 'workspace' && head === '')) where += (where && ',') + bare(next());
    else if (/^(-C|--dir|--cwd|--prefix)$/.test(flag)) where = nameOf(path.resolve(here, next()));
    else if (/^(-r|--recursive|--workspaces|-ws)$/.test(a)) where ||= '*';
    else if (head !== '') rest.push(a);
    else if (!/^(run|run-script|-s|--silent)$/.test(a)) head = a;
  }
  return { where: where || nameOf(here), head, rest, script: true };
}

/** `full_run` of .gsd.conf (`;` between commands), and the finish's test command, used when it is not set. */
export type FullRules = { fullRun: string; test: string };
/** What counts in the folder `dir`: only a command that is one program can be known again. */
function known(rules: FullRules, top: string, dir: string): { form: Form; name: string }[] {
  const one = (c: string, from: string, name?: string): { form: Form; name: string }[] => {
    const runs = runsOf(c, from, {}, 0);
    const f = runs.length === 1 ? form(runs[0] as Run, top) : null;
    return f === null || (name !== undefined && f.script) ? [] : [{ form: f, name: name ?? label(f) }];
  };
  if (rules.fullRun !== '') return rules.fullRun.split(';').flatMap((c) => one(c, top));
  const p = packageJson(dir);
  const where = p.name || path.relative(top, dir) || '.';
  // a script's own words too, started by hand: `npx playwright test`
  return [...one(rules.test, top), ...p.scripts.flatMap(([n, body]) => one(body, dir, label({ where, head: n, rest: [], script: true })))];
}

/** The full run that `run` is, by a name for people that is also its key; '' = not a full run, or not sure. */
export function fullRun(run: Run, top: string, rules: FullRules): string {
  const f = form(run, top);
  if (f === null || Object.keys(run.env).some((n) => CHOOSES.test(n)) || run.words.some((w) => w.includes(UNKNOWN))) return '';
  const hit = known(rules, top, run.dir as string).find((k) => same(f, k.form));
  return hit?.name ?? (rules.fullRun === '' && f.script && testScript(f.head) && harmless(f.rest) ? label(f) : '');
}

/** For gsdt-doctor: what counts in this repo. */
export function fullRunNames(top: string, rules: FullRules): string[] {
  const p = packageJson(top);
  const scripts = rules.fullRun === '' ? p.scripts.map(([n]) => label({ where: p.name || '.', head: n, rest: [], script: true })) : [];
  return [...new Set([...known(rules, top, top).map((k) => k.name), ...scripts])];
}
