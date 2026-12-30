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
/** A setting that may hold options: when its value cannot be read, they may choose tests. */
const OPTIONS = /(ARGS?|ARGV|OPTS?|OPTIONS|FLAGS|PARAMS?)$/i;
/** What may stand before the program. */
const FRONT = /^((\w+=\S*|export|env|nohup|nice|(\/usr\/bin\/)?time|timeout|caffeinate|npx|bunx|(pnpm|yarn|npm) exec)(\s+(-\S+|\d+[smh]?))*\s+)+/;
const PLAIN = /^[\w@%+=:,./~\s-]*$/;
/**
 * A setting in front of a program does not change which program it is: a value that is no plain word (a quote, a
 * `$NAME`, a `$( … )`) becomes one. Not one with a bracket of its own: that is a list, or it goes on after a space.
 * Nor one that may hold options, by its name or its quoted text.
 */
const plainFront = (raw: string): string =>
  raw.replace(FRONT, (front) => (/^export\s/.test(front) ? front : front.replace(/(?<=^|\s)(\w+)=((?:[^\s(){}<>`]|\$\{[^\s(){}]*\})*)(?=\s)/g, (all, name: string) => (OPTIONS.test(name) || all.includes('"-') ? all : `${name}=x`))));

/** Another check, and the programs that only talk about one. */
const CHECK = /(^|[\s/:-])(test|e2e|spec|check|verify|audit|playwright|vitest|jest)/i;
const TALK = /^(echo|printf|cat|head|tail|grep|sed|awk|git|ls|wc|tee|cp|mv|rm|mkdir|touch|diff|kill|pkill|curl|export)\b/;

/** Shell words and small programs that are no work of their own, by their first word. */
const LIGHT = /^(?:(?:cd|pushd|popd|export|unset|set|shopt|echo|printf|tail|head|e?grep|fgrep|rg|cat|tee|sed|awk|sort|uniq|cut|tr|wc|wait|exit|return|true|false|:|\[\[?|test|read|shift|break|continue|for|done|do|then|else|fi|esac|ls|mkdir|touch|date|mktemp|pwd|seq|basename|dirname|which|command -v|realpath|readlink|(?:npm|pnpm|yarn) (?:root|prefix|bin)|git (?:status|log|diff|show|rev-parse|branch))(?=[\s)\]]|$)|sleep\s+\d{1,2}(?=[\s)]|$)|case\s.*\sin$)|^[^.\/]*\]\]$/;
/** Does a `$( … )` or a backtick in it start more than such a small program? `$((` is a sum. */
const startsWork = (t: string): boolean =>
  t.includes('`') || t.split('$(').slice(1).some((x) => !x.startsWith('(') && (x.trim() === '' || x.split(/[;&|\n]+/).map((y) => y.trim()).some((y) => y !== '' && !y.startsWith(')') && !LIGHT.test(y))));
/** Whatever is not surely light is other work: its time is not the time of the tests. */
function otherWork(raw: string): boolean {
  const own = raw.replace(/\$\(\(?[^()]*(?:\)\)?|$)/g, '"').trim(), rest = own.replace(FRONT, '');
  return startsWork(raw) || (rest !== '' && !LIGHT.test(own) && !LIGHT.test(rest) && !/^\w+=\S*$/.test(rest));
}
/** The text of a `$( … )`. `maybe`: in a `${NAME:-…}`, so it may not run. */
type Sub = { body: string; maybe: boolean };
/** The place of the `$( … )` with this number. */
const SUB = /\uE000(\d+)\uE001/g;
/** A quoted text becomes a `"`, with a `-` when it holds options, a backtick when it starts work, and the `$( … )` in it. One that never ends hides the rest: that is a piece of its own. */
const quoted = (t: string): string => (t.length < 2 || !t.endsWith(t[0] as string) ? '"\n"' : `"${/["'\s]-/.test(t) ? '-' : ''}${t[0] === '"' && startsWork(t.slice(1, -1)) ? '`' : ''}` + (t.match(SUB)?.join('') ?? ''));

/** What matters outside of double quotes, and in them. A quote or a backtick alone never ends. */
const OUTSIDE = /\\[^]|'[^']*'|(?<=^|\s)#[^\n]*|`(?:\\[^]|[^`\\])*`|\$?\(|[)"'`]/g, INSIDE = /\\[^]|`(?:\\[^]|[^`\\])*`|\$\(|["`]/g;
/**
 * Takes out each `$( … )` and each pair of backticks, the outer ones, also in double quotes: their texts go to `subs`.
 * From one without an end on, or with a `case` in it (its brackets close too early), the text stays as it is.
 */
function withoutSubs(text: string, subs: Sub[]): string {
  const open: string[] = []; // the quotes and brackets we are in
  let out = '', from = 0, start = -1, outer = 0; // where the `$(` began, and how many were open there
  const take = (body: string, begin: number, end: number): void => {
    out += `${text.slice(from, begin)}\uE000${subs.push({ body, maybe: /\$\{[^}]*$/.test(text.slice(Math.max(from, begin - 200), begin)) }) - 1}\uE001`;
    from = end;
  };
  for (let i = 0; ; ) {
    const re = open.at(-1) === '"' ? INSIDE : OUTSIDE;
    re.lastIndex = i;
    const m = re.exec(text), t = m?.[0] ?? '';
    if (m === null || t === "'" || t === '`') return out + text.slice(from);
    i = re.lastIndex;
    if (t[0] === '`' && start < 0) take(t.slice(1, -1).replace(/\\([`\\$])/g, '$1'), m.index, i);
    else if (t === '"') open.at(-1) === '"' ? open.pop() : open.push('"');
    else if (t === '$(') {
      if (start < 0 && text[i] !== '(') (start = m.index), (outer = open.length); // `$((` is a sum
      open.push('(');
    } else if (t === '(' && open.length > 0) open.push('(');
    else if (t === ')' && open.length > 0) {
      open.pop();
      if (start < 0 || open.length > outer) continue;
      const body = text.slice(start + 2, m.index);
      if (/\bcase\s/.test(body)) return out + text.slice(from);
      take(body, start, i);
      start = -1;
    }
  }
}

/** Puts a `""` in the place of each here-document; the files they write go to `drafts`. One without an end cuts the rest off. */
function withoutHere(command: string, drafts: [string, string][]): string {
  const opener = /(?<!<)<<(?!<)(-?)[ \t]*(?:'([\w.-]+)'|"([\w.-]+)"|\\?([\w.-]+))?/g;
  let out = '', from = 0;
  for (let m = opener.exec(command); m !== null; m = opener.exec(command)) {
    const name = m[2] ?? m[3] ?? m[4], first = command.indexOf('\n', opener.lastIndex), rest = first < 0 ? '' : command.slice(opener.lastIndex, first);
    let at = first + 1, end = -1; // `end`: where the line that closes it ends
    while (name !== undefined && first >= 0 && !rest.includes('<<') && end < 0) {
      const eol = command.indexOf('\n', at), line = command.slice(at, eol < 0 ? undefined : eol).replace(/\r$/, '');
      if ((m[1] === '' ? line : line.replace(/^\t+/, '')) === name) end = eol < 0 ? command.length : eol;
      else if (eol < 0) break;
      else at = eol + 1;
    }
    out += `${command.slice(from, m.index)}""`;
    if (end < 0) return `${out}\n"`; // a piece that nobody knows
    const front = command.slice(Math.max(from, command.lastIndexOf('\n', m.index) + 1), m.index);
    const file = /(?<!>)>\s*"?([^\s"';|&>]+)/.exec(front.slice(-500) + rest.slice(0, 500))?.[1];
    if (file !== undefined) drafts.push([file, command.slice(first + 1, at)]);
    out += rest;
    from = opener.lastIndex = end;
  }
  return out + command.slice(from);
}

/**
 * Puts a `"` in the place of each function that is written down: that is no start of it. One without an end, or in
 * round brackets (a `case` in it closes them too early), cuts the rest off.
 */
function withoutFunctions(text: string): string {
  const head = /(?:\bfunction\s+[\w:.-]+(?:\s*\(\s*\))?|(?<![\w:.$-])[\w:.-]+\s*\(\s*\))\s*([{(])/g;
  let out = '', from = 0;
  for (let m = head.exec(text); m !== null; m = head.exec(text)) {
    if (m[1] === '(') return `${out}${text.slice(from, m.index)}"`;
    let i = head.lastIndex;
    for (let depth = 1; depth > 0 && i < text.length; i++) depth += text[i] === '{' ? 1 : text[i] === '}' ? -1 : 0;
    out += `${text.slice(from, m.index)}"`;
    from = head.lastIndex = i;
  }
  return out + text.slice(from);
}

/** `times`: how often the command starts it, a loop counted (at least twice when its length is not known). `other`: real work.
 * `inside`: so many of the next pieces are what the script does that this one calls. */
export type Piece = { dir: string; words: string[]; bg: boolean; check: boolean; other: boolean; times: number; inside?: number };
/** The scripts of one command: so many characters and calls are looked into, all together; each script is read and cut once. `subs`: so many `$( … )`. */
type Scripts = { left: number; calls: number; subs: number; read: Map<string, Piece[]> };
/** What a `$( … )` knows from the command around it: the words of its names, and the files it writes. */
type Around = { vars: Map<string, string>; drafts: [string, string][] };
/**
 * The plain pieces of a command: no quote, `$` or backtick in them (but in a setting in front), brackets only around
 * them, the folder is known, and they stand in no function and no branch that may not be taken. A `$NAME` that this command set to a plain word is that
 * word. Of the others only a check or other work, with no words. A `$( … )` is a command of its own, right before its piece.
 */
export function pieces(command: string, cwd: string, deep = 1, scripts: Scripts = { left: 200000, calls: 20, subs: 20, read: new Map() }, outside?: Around): Piece[] {
  const found: Piece[] = [], drafts = [...(outside?.drafts ?? [])], subs: Sub[] = []; // `drafts`: a file this command writes itself, and its text
  const around: (string | null)[] = [], loops: number[] = []; // the folder outside of each open `(`
  const branches: boolean[] = []; // each open `if` and `case`: are we in a part that may not be taken?
  const vars = new Map(outside?.vars ?? [['HOME', homedir()]]);
  const known = (t: string): string => t.replace(/\$(?:\{(\w+)\}|(\w+))/g, (all, a?: string, b?: string) => vars.get((a ?? b) as string) ?? all);
  let dir: string | null = cwd, chosen = false, waited = 0;
  let depth = 0, doubt: number | null = null; // open brackets; how many when a `[ … ] &&` or a `||` began: until that list ends nothing is sure
  // what is quoted or stands in a here-document is never a piece, but a `"` shows its place
  const text = withoutFunctions(
    withoutSubs(withoutHere(command.replace(/[\uE000\uE001]/g, '"'), drafts).replace(/\\\r?\n/g, ' '), subs)
      .replace(/'[^']*(?:'|$)|"(?:\\[^]|[^"\\])*(?:"|\\?$)|(^|\s)#[^\n]*/g, (all: string, before?: string) => before ?? quoted(all)),
  ).replace(/(?:&>>?|(?:(?<!\d)\d+)?(?:>>?|<))(?:&[\d-]|\s*[^\s;&|<(]+)/g, ' ');
  for (const [, whole = '', op] of text.matchAll(/([^\n&|;]*)(\n|&&|\|\|?|;|&|$)/g)) {
    const outer = loops.length, loop = /^[\s({]*(?:for\s+\w+\s+in\s+([\w./\s-]+)$|for\s|while\s|until\s)/.exec(whole);
    if (loop !== null) loops.push(loop[1]?.trim().split(/\s+/).length ?? 2);
    if (/^\s*done\b/.test(whole)) loops.pop();
    for (const [k] of (/^[\s({!]*((?:(?:if|then|else|elif|fi|case|esac|do)\b[\s({!]*)*)/.exec(whole)?.[1] ?? '').matchAll(/\w+/g)) {
      if (k === 'if' || k === 'case') branches.push(k === 'case');
      else if (k === 'fi' || k === 'esac') branches.pop();
      else if (k !== 'do' && branches.length > 0) branches[branches.length - 1] = true;
    }
    for (const [, n] of whole.matchAll(SUB)) {
      const { body, maybe } = subs[Number(n)] as Sub, sure = !maybe && !chosen && !branches.includes(true) && doubt === null && dir !== null;
      if (!startsWork(`$( ${body})`) && !/\b(do|then|else)\s/.test(body)) continue;
      const inside: Piece[] = scripts.subs-- > 0 ? pieces(body, dir ?? cwd, deep, scripts, { vars, drafts }) : [{ dir: dir ?? cwd, words: [], bg: false, check: false, other: true, times: 1 }];
      // what a `for` goes through is made once
      const times = Math.min(99, loops.slice(0, /^[\s({]*for\s/.test(whole) ? outer : undefined).reduce((a, b) => a * b, 1));
      found.push(...inside.map((p) => (sure ? { ...p, bg: op === '&' || p.bg, times: times * p.times } : { ...p, words: [], bg: false, inside: 0 })));
    }
    // a very long piece is not looked at
    const raw = whole.length > 2000 ? (/\b(cd|pushd|popd)\b/.test(whole) ? 'cd "' : '"') : known(whole.replace(/^([\s({!]|time\s+(?=[({])|(do|then|else|elif|if|while|until)\s)+|(?<![\s)}])[\s)}]+$/g, ''));
    for (const _ of whole.matchAll(/\(/g)) around.push(dir);
    const plain = PLAIN.test(plainFront(raw)), names = [...raw.matchAll(/(?:^|\s)(\w+)=(\S*)/g)];
    const sets = names.some((m) => CHOOSES.test(m[1] as string)), only = PLAIN.test(raw) && /^(export\s+)?(\w+=\S+(\s+|$))+$/.test(raw);
    for (const [, name = '', value = ''] of names) only && value.length < 300 ? vars.set(name, value) : vars.delete(name);
    chosen ||= whole.length > 2000 ? /\bexport\s/.test(whole) : sets && /^export\s/.test(raw);
    const words = raw.replace(FRONT, '').replace(/^\S*node_modules\/\.bin\//, '').split(/\s+/), times = Math.min(99, loops.reduce((a, b) => a * b, 1));
    const [prog = '', arg = ''] = words, to = arg.replace(/^~(?=\/|$)/, homedir()), check = CHECK.test(raw.replace(FRONT, '')) && !TALK.test(raw);
    const other = whole.length > 2000 || otherWork(raw), unknown = { words: [], bg: false, check, other, times };
    depth += (whole.match(/[({]/g)?.length ?? 0) - (whole.match(/[)}]/g)?.length ?? 0);
    if (raw.trim() === 'wait') for (; waited < found.length; waited++) (found[waited] as Piece).bg = false;
    if (/\b(cd|pushd|popd)\b/.test(raw)) {
      if (other) found.push({ ...unknown, dir: dir ?? cwd });
      dir = plain && prog === 'cd' && words.length === 2 && !to.startsWith('-') && (dir !== null || path.isAbsolute(to)) ? path.resolve(dir ?? '', to) : null;
    } else if (plain && !sets && !chosen && !branches.includes(true) && doubt === null && dir !== null && prog !== '') {
      const bg = op === '&', at = /^(bash|sh|zsh|source|\.)$/.test(prog) ? 1 : prog.endsWith('.sh') ? 0 : -1, here = dir;
      // the settings that a script loads are read too
      const file = at < 0 || deep < (/^(source|\.)$/.test(prog) ? 0 : 1) || !words[at] || scripts.calls-- <= 0 ? '' : path.resolve(here, at === 1 ? to : prog);
      const args = words.slice(at + 1).join(' '), key = [file, dir, args, deep].join('\n');
      let inside = file === '' ? [] : scripts.read.get(key);
      if (inside === undefined) {
        const script = (drafts.findLast(([f]) => path.resolve(here, known(f)) === file)?.[1] ?? read(file)).replace(/"\$@"|\$[@*]/g, args);
        inside = script.length > scripts.left ? [] : ((scripts.left -= script.length), pieces(script, dir, deep - 1, scripts));
        scripts.read.set(key, inside);
      }
      found.push({ dir, words, bg, check: check && inside.length === 0, other: other && inside.length === 0, times, inside: inside.length }, ...inside.map((p) => ({ ...p, bg: bg || p.bg, times: times * p.times })));
    } else if (check || other) found.push({ ...unknown, dir: dir ?? cwd });
    if (doubt === null && (op === '||' || (op === '&&' && /^(\[|test\s)/.test(raw)))) doubt = depth;
    else if (doubt !== null && depth <= doubt && whole.trim() !== '' && /^[;&\n]?$/.test(op as string)) doubt = null;
    for (const _ of whole.matchAll(/\)/g)) if (around.length > 0) dir = around.pop() as string | null;
  }
  return found;
}

/** Options that choose no test: with a value of their own, and alone. */
const VALUES: Record<string, RegExp> = { reporter: /^[^-]/, trace: /^(on|off|on-first-retry|on-all-retries|retain-on-failure|retain-on-first-failure)$/, workers: /^\d+%?$/, retries: /^\d+$/, timeout: /^\d+$/ };
const ALONE = /^(--|--(headed|ci|silent|verbose|quiet|bail|coverage|passWithNoTests|runInBand|run|no-color)|-[svqi])$/;
/** The arguments that are left without them, in their order: two starts are the same only when these are. */
function choosing(args: string[]): string[] {
  const left: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const [, name = '', value] = /^--(\w+)(=\S+)?$/.exec(args[i] as string) ?? [], takes = VALUES[name];
    if (takes === undefined && !ALONE.test(args[i] as string)) left.push(args[i] as string);
    else if (takes !== undefined && value === undefined && takes.test(args[i + 1] ?? '')) i++;
  }
  return left;
}
/** A script of package.json that is a whole suite by its name: test, e2e, test:e2e, test:ci … */
const suite = (name: string): boolean => /(^|[:_-])(test|e2e)($|[:_-])/.test(name) && name.split(/[:_-]/).every((p) => /^(test|e2e|all|full|ci|unit|integration)$/.test(p));

/** One spelling for the ways to start the same thing: `run <script>` of a package, or a program in a folder. */
type Form = { where: string; head: string; rest: string[] };
const label = (f: Form): string => [f.head.replace(/^run /, ''), ...f.rest].join(' ') + (f.where === '.' ? '' : ` (${f.where})`);
const same = (f: Form, k: Form): boolean => f.where === k.where && f.head === k.head && choosing(f.rest).join(' ') === choosing(k.rest).join(' ');

function packageOf(dir: string, top: string): { name: string; suites: [string, string][] } {
  let j: { name?: string; scripts?: Record<string, string> } = {};
  try {
    j = JSON.parse(read(path.join(dir, 'package.json'))) as typeof j;
  } catch {
    // none here, or npm cannot read it either
  }
  return { name: j.name || path.relative(top, dir) || '.', suites: Object.entries(j.scripts ?? {}).filter(([n]) => suite(n)) };
}

const packages = new Map<string, { dir: string; name: string }[]>();
/** The package that a filter names. A name without its scope only when one package alone has it; '' = nobody knows which. */
function named(filter: string, top: string): { dir?: string; name: string } {
  if (!packages.has(top)) {
    const dirs = globSync('{*,*/*,*/*/*}/package.json', { cwd: top, exclude: (f) => f === 'node_modules' }).map((f) => path.dirname(path.join(top, f)));
    packages.set(top, [top, ...dirs].map((dir) => ({ dir, name: packageOf(dir, top).name })));
  }
  const all = packages.get(top) as { dir: string; name: string }[], exact = all.find((p) => p.name === filter);
  const short = all.filter((p) => p.name.startsWith('@') && p.name.replace(/^@[^/]*\//, '') === filter);
  return exact ?? (short.length > 1 ? { name: '' } : (short[0] ?? { name: filter }));
}

function form({ dir, words }: Piece, top: string): Form {
  const line = words.join(' ');
  // a PACKAGE filter is no test filter
  const m = /^(?:npm|pnpm|yarn|bun) (?:(?:--filter|-F|-w|--workspace)[ =](\S+) )?(?:run )?([\w:.-]+)(?: (.*))?$/.exec(line.replace(/ (-s|--silent)(?= )/g, ''));
  if (m === null) return { where: path.relative(top, dir) || '.', head: words[0] as string, rest: words.slice(1) };
  return { where: m[1] === undefined ? packageOf(dir, top).name : named(m[1], top).name, head: `run ${m[2]}`, rest: m[3]?.split(' ') ?? [] };
}

/** `full_run` of .gsd.conf (`;` between commands), and the finish's test command, used when it is not set. */
export type FullRules = { fullRun: string; test: string };
/** What counts in the folder `dir`; a script also by its own words, typed by hand. */
function known(rules: FullRules, top: string, dir: string): (Form & { name: string })[] {
  // a build in front of the one check is no part of it
  const one = (c: string, from: string): Form[] => {
    const all = pieces(c, from, 0).filter((p) => p.check || p.words.length > 0), own = all.length === 1 ? all : all.filter((p) => p.check);
    return own.length === 1 ? own.map((p) => form(p, top)).filter((f) => f.where !== '') : [];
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
    const { dir } = named(m[1] as string, top);
    return dir === undefined ? '' : fullRun({ ...p, dir, words: (m[2] as string).split(' ') }, top, rules);
  }
  if (p.words.length === 0) return '';
  const f = form(p, top);
  if (f.where === '') return '';
  const hit = known(rules, top, p.dir).find((k) => same(f, k));
  if (hit !== undefined) return hit.name;
  return rules.fullRun === '' && f.head.startsWith('run ') && suite(f.head.slice(4)) && choosing(f.rest).length === 0 ? label({ ...f, rest: [] }) : '';
}
/** For gsdt-doctor: what counts in this repo. */
export const fullRunNames = (top: string, rules: FullRules): string[] => [...new Set(known(rules, top, top).map((k) => k.name))];
