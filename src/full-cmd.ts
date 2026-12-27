// full-cmd.ts — is this shell command a full test run? (docs/plan-full-runs.md) No shell reader: only plain words are
// looked at, and one script that is called. In doubt = not full. What it misses, `full_run` in .gsd.conf can name.
import { globSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

/** '' = not there, or not to be read. */
export const read = (file: string): string => {
  try {
    return readFileSync(file, 'utf8');
  } catch {
    return '';
  }
};

/** A setting that may choose tests. */
const CHOOSES = /(^|_)(GREP|FILTER|SPECS?|ONLY|MATCH|PATTERN|SHARDS?|SUITES?|TAGS?|GROUPS?|TESTS?|PROJECT|ADDOPTS|FILES?)$/i;
/** What may stand before the program. */
const FRONT = /^((\w+=\S*|export|env|nohup|nice|(\/usr\/bin\/)?time|timeout|caffeinate|npx|bunx|(pnpm|yarn|npm) exec)(\s+(-\S+|\d+[smh]?))*\s+)+/;

/** Another check, and the programs that only talk about one. */
const CHECK = /(^|[\s/:-])(test|e2e|spec|check|verify|audit|playwright|vitest|jest)/i;
const TALK = /^(echo|printf|cat|head|tail|grep|sed|awk|git|ls|wc|tee|cp|mv|rm|mkdir|touch|diff|kill|pkill|curl|export)\b/;

/** `times`: how often the command starts it, a loop counted (at least twice when its length is not known). */
export type Piece = { dir: string; words: string[]; bg: boolean; check: boolean; times: number };
/**
 * The plain pieces of a command: no quote, `$` or backtick in them, brackets only around them, and the folder is known.
 * A `$NAME` that this command set to a plain word is that word. Of the others only a check, with no words.
 */
export function pieces(command: string, cwd: string, deep = 1): Piece[] {
  const found: Piece[] = [], drafts: [string, string][] = []; // a file this command writes itself, and its text
  const around: (string | null)[] = [], loops: number[] = []; // the folder outside of each open `(`
  const vars = new Map([['HOME', homedir()]]);
  const known = (t: string): string => t.replace(/\$(?:\{(\w+)\}|(\w+))/g, (all, a?: string, b?: string) => vars.get((a ?? b) as string) ?? all);
  let dir: string | null = cwd, chosen = false;
  // what is quoted or stands in a here-document is never a piece, but a `"` shows its place
  const text = (command
    .replace(/(?<!<)<<-?[ \t]*(['"]?)([\w.-]+)\1([^\n]*)\n((?:[^]*?\n)??)[ \t]*\2[ \t]*(?=\n|$)/g, (_, _q, _end, rest: string, body: string, at: number) => {
      const front = command.slice(command.lastIndexOf('\n', at) + 1, at), file = /(?<!>)>\s*"?([^\s"';|&>]+)/.exec(front.slice(-500) + rest)?.[1];
      if (file !== undefined) drafts.push([file, body]);
      return `""${rest}`;
    })
    .split('<<')[0] as string)
    .replace(/\\\r?\n/g, ' ')
    .replace(/'[^']*(?:'|$)|"(?:\\[^]|[^"\\])*(?:"|\\?$)|(^|\s)#[^\n]*/g, (_, before?: string) => before ?? '"')
    .replace(/(?:&>>?|(?:(?<!\d)\d+)?(?:>>?|<))(?:&[\d-]|\s*[^\s;&|<(]+)/g, ' ');
  for (const [, whole = '', op] of text.matchAll(/([^\n&|;]*)(\n|&&|\|\|?|;|&|$)/g)) {
    const loop = /^[\s({]*(?:for\s+\w+\s+in\s+([\w./\s-]+)$|for\s|while\s|until\s)/.exec(whole);
    if (loop !== null) loops.push(loop[1]?.trim().split(/\s+/).length ?? 2);
    if (/^\s*done\b/.test(whole)) loops.pop();
    const raw = known(whole.replace(/^([\s({!]|time\s+(?=[({])|(do|then|else|if|while|until)\s)+|(?<![\s)}])[\s)}]+$/g, ''));
    for (const _ of whole.matchAll(/\(/g)) around.push(dir);
    const plain = /^[\w@%+=:,./~\s-]*$/.test(raw), names = [...raw.matchAll(/(?:^|\s)(\w+)=(\S*)/g)];
    const sets = names.some((m) => CHOOSES.test(m[1] as string)), only = plain && /^(export\s+)?(\w+=\S+(\s+|$))+$/.test(raw);
    for (const [, name = '', value = ''] of names) only ? vars.set(name, value) : vars.delete(name);
    chosen ||= sets && /^export\s/.test(raw);
    const words = raw.replace(FRONT, '').replace(/^\S*node_modules\/\.bin\//, '').split(/\s+/), times = loops.reduce((a, b) => a * b, 1);
    const [prog = '', arg = ''] = words, to = arg.replace(/^~(?=\/|$)/, homedir()), check = CHECK.test(raw.replace(FRONT, '')) && !TALK.test(raw);
    if (/\b(cd|pushd|popd)\b/.test(raw)) dir = plain && prog === 'cd' && words.length === 2 && !to.startsWith('-') && (dir !== null || path.isAbsolute(to)) ? path.resolve(dir ?? '', to) : null;
    else if (plain && !sets && !chosen && dir !== null && prog !== '') {
      const bg = op === '&', at = /^(bash|sh|zsh|source|\.)$/.test(prog) ? 1 : prog.endsWith('.sh') ? 0 : -1, here = dir;
      const file = at < 0 || deep === 0 || !words[at] ? '' : path.resolve(here, at === 1 ? to : prog);
      const script = file === '' ? '' : (drafts.findLast(([f]) => path.resolve(here, known(f)) === file)?.[1] ?? read(file));
      const inside = pieces(script.replace(/"\$@"|\$[@*]/g, words.slice(at + 1).join(' ')), dir, 0);
      found.push({ dir, words, bg, check: check && inside.length === 0, times }, ...inside.map((p) => ({ ...p, bg: bg || p.bg, times: times * p.times })));
    } else if (check) found.push({ dir: dir ?? cwd, words: [], bg: false, check, times });
    for (const _ of whole.matchAll(/\)/g)) if (around.length > 0) dir = around.pop() as string | null;
  }
  return found;
}

/** Arguments that choose no test. */
const HARMLESS = /^(--|\d+|--(reporter|workers|retries|trace|timeout)(=\S+)?|--(headed|ci|silent|verbose|quiet|bail|coverage|passWithNoTests|runInBand|run|no-color)|-[svqi])$/;
const harmless = (args: string[]): boolean => args.every((a, i) => HARMLESS.test(a) || args[i - 1] === '--reporter');
/** A script of package.json that is a whole suite by its name: test, e2e, test:e2e, test:ci … */
const suite = (name: string): boolean => /(^|[:_-])(test|e2e)($|[:_-])/.test(name) && name.split(/[:_-]/).every((p) => /^(test|e2e|all|full|ci|unit|integration)$/.test(p));
const bare = (name: string): string => name.replace(/^@[^/]*\//, '');

/** One spelling for the ways to start the same thing: `run <script>` of a package, or a program in a folder. */
type Form = { where: string; head: string; rest: string[] };
const label = (f: Form): string => [f.head.replace(/^run /, ''), ...f.rest].join(' ') + (f.where === '.' ? '' : ` (${f.where})`);
const same = (f: Form, k: Form): boolean => f.where === k.where && f.head === k.head && harmless(k.rest.filter((a) => !f.rest.includes(a))) && harmless(f.rest.filter((a) => !k.rest.includes(a)));

function packageOf(dir: string, top: string): { name: string; suites: [string, string][] } {
  let j: { name?: string; scripts?: Record<string, string> } = {};
  try {
    j = JSON.parse(read(path.join(dir, 'package.json'))) as typeof j;
  } catch {
    // none here, or npm cannot read it either
  }
  return { name: bare(j.name ?? '') || path.relative(top, dir) || '.', suites: Object.entries(j.scripts ?? {}).filter(([n]) => suite(n)) };
}

function form({ dir, words }: Piece, top: string): Form {
  const line = words.join(' ');
  // a PACKAGE filter is no test filter
  const m = /^(?:npm|pnpm|yarn|bun) (?:(?:--filter|-F|-w|--workspace)[ =](\S+) )?(?:run )?([\w:.-]+)(?: (.*))?$/.exec(line.replace(/ (-s|--silent)(?= )/g, ''));
  if (m === null) return { where: path.relative(top, dir) || '.', head: words[0] as string, rest: words.slice(1) };
  return { where: m[1] === undefined ? packageOf(dir, top).name : bare(m[1]), head: `run ${m[2]}`, rest: m[3]?.split(' ') ?? [] };
}

/** `full_run` of .gsd.conf (`;` between commands), and the finish's test command, used when it is not set. */
export type FullRules = { fullRun: string; test: string };
/** What counts in the folder `dir`; a script also by its own words, typed by hand. */
function known(rules: FullRules, top: string, dir: string): (Form & { name: string })[] {
  // a build in front of the one check is no part of it
  const one = (c: string, from: string): Form[] => {
    const all = pieces(c, from, 0), own = all.length === 1 ? all : all.filter((p) => p.check);
    return own.length === 1 ? own.map((p) => form(p, top)) : [];
  };
  if (rules.fullRun !== '') return rules.fullRun.split(';').flatMap((c) => one(c, top)).map((f) => ({ ...f, name: label(f) }));
  const p = packageOf(dir, top), run = (n: string): Form => ({ where: p.name, head: `run ${n}`, rest: [] });
  const byName = [...one(rules.test, top), ...p.suites.map(([n]) => run(n))].map((f) => ({ ...f, name: label(f) }));
  return [...byName, ...p.suites.flatMap(([n, body]) => one(body, dir).map((f) => ({ ...f, name: label(run(n)) })))];
}

/** The full run that this piece is, by a name for people that is also its key; '' = not a full run, or not sure. */
export function fullRun(p: Piece, top: string, rules: FullRules): string {
  // a program started in a package that is named, not entered
  const m = /^pnpm (?:--filter|-F)[ =](\S+) exec (.+)$/.exec(p.words.join(' '));
  if (m !== null) {
    const at = globSync('{*,*/*}/package.json', { cwd: top, exclude: (f) => f === 'node_modules' }).map((f) => path.dirname(path.join(top, f)));
    const dir = at.find((d) => packageOf(d, top).name === bare(m[1] as string));
    return dir === undefined ? '' : fullRun({ ...p, dir, words: (m[2] as string).split(' ') }, top, rules);
  }
  if (p.words.length === 0) return '';
  const f = form(p, top), hit = known(rules, top, p.dir).find((k) => same(f, k));
  if (hit !== undefined) return hit.name;
  return rules.fullRun === '' && f.head.startsWith('run ') && suite(f.head.slice(4)) && harmless(f.rest) ? label({ ...f, rest: [] }) : '';
}
/** For gsdt-doctor: what counts in this repo. */
export const fullRunNames = (top: string, rules: FullRules): string[] => [...new Set(known(rules, top, top).map((k) => k.name))];
