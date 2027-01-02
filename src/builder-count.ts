// src/builder-count.ts — what one builder read, from the saved record of its session: for the test of docs/thin-builder-test.md only.
// It says by itself when a build was not THIN, so that no other builder's work is counted as ours. Started by tools/builder-count.ts. Tests: tests/ts/p28-count.test.ts.
import { RULES } from './builder.ts';

type Obj = Record<string, unknown>;
export type Count = {
  /** our builder built it, with a short order and from the sheet */ thin: boolean; why: string;
  /** letters of the order, with `brief`: what the builder read in files that the order points to */ order: number; brief: number; /** too long: gsd-core's files stand in it */ pasted: boolean; before: number;
  /** letters of the papers that the sheet stands in for, as gsdt-sheet said; null = no sheet */ papers: number | null; /** of those, opened at any time; without a sheet: of all papers */ papersRead: number; /** of papers that are not on the sheet's list */ others: number; rulesRead: number;
  /** more than half of those papers opened */ half: boolean; /** the model that answered */ model: string; opened: { path: string; letters: number }[];
  /** how often the session was cut down; before its first file */ cut: number; cutBefore: number; minutesToFirst: number | null; minutes: number;
  /** tokens weighted by their price: new 1, from the cache 0.1, into it 1.25 (2 for an hour), written 5 */ weighted: number };
/** letters: our builder's order without gsd-core's files has under 15,000, with them over 100,000 */
const LONG_ORDER = 30_000;
/** letters: the parts of gsd-core's rules that our builder may open have under 20,000, execute-plan.md alone has 40,000 */
const LONG_RULES = 30_000;
const RULE_FILES = new Set([...RULES.map((r) => r.file.slice(r.file.lastIndexOf('/') + 1)), 'checkpoints.md', 'executor-examples.md', 'execute-mvp-tdd.md']);
const num = (x: unknown): number => (typeof x === 'number' ? x : 0);
const textOf = (c: unknown): string => (typeof c === 'string' ? c : Array.isArray(c) ? c.map((x) => (typeof (x as Obj).text === 'string' ? (x as Obj).text as string : '')).join('') : '');
const base = (f: string): string => f.slice(f.lastIndexOf('/') + 1);

/** does this shell command write a file of the project? Its own notes (.planning, .gsd, .git, a temporary folder, a name in a variable) are none */
function writes(command: string): boolean {
  const to = [...command.matchAll(/(?:^|[\n;&|({])[ \t]*(?:cat|echo|printf)\b[^\n;|]*?>{1,2}[ \t]*["']?([^\s"'&;|<>]+)/g), ...command.matchAll(/\btee[ \t]+(?:-a[ \t]+)?["']?([^\s"'&;|<>]+)/g)].map((m) => m[1] as string);
  return to.some((f) => !/^(\$|\/dev\/|\/tmp\/|\/private\/|\/var\/)|(^|\/)\.(planning|gsd|git)\//.test(f)) || /\bsed[ \t]+-i|\bperl[ \t]+-\w*i/.test(command);
}
/** the `.md` files that a command or a tool names, `{a,b}` taken apart; a star stays a star */
function named(about: string): string[] {
  let c = about;
  for (let i = 0; i < 9 && /[\w./*-]*\{[^{}\s]*,[^{}\s]*\}/.test(c); i++) c = c.replace(/([\w./*~$-]*)\{([^{}\s]*,[^{}\s]*)\}([\w./*-]*)/g, (_m, a: string, b: string, z: string) => b.split(',').map((x) => `${a}${x}${z}`).join(' '));
  return [...new Set([...c.matchAll(/[\w./*?~$-]*\.md(?![\w-])/g)].map((m) => m[0]))];
}
const isRule = (f: string): boolean => /(^|\/)gsd-core\/(?!bin\/)/.test(f) || RULE_FILES.has(base(f));
const NO_PAPER = /^(CLAUDE|AGENTS|README|SKILL)\.md$|^deferred-items\.md$|-BUILD-NOTES\.md$/;
/** a paper of the project: it has a name in capitals or with a phase number, or stands in .planning */
const isPaper = (f: string): boolean => !NO_PAPER.test(base(f)) && !isRule(f) && (/(^|\/)\.planning\//.test(f) || /^([A-Z][A-Z-]*|[\d*][\w.*-]*-[A-Z*][A-Z*-]*)\.md$/.test(base(f)));

export function countBuild(events: object[], type: string): Count {
  const r: Count = { thin: false, why: '', order: 0, before: 0, brief: 0, pasted: false, papers: null, papersRead: 0, others: 0, rulesRead: 0, half: false, model: '', opened: [], cut: 0, cutBefore: 0, minutesToFirst: null, minutes: 0, weighted: 0 };
  const uses = new Map<string, { name: string; about: string }>(), price = new Map<string, number>(), opened = new Map<string, number>();
  const done = new Set<string>();
  const reads: { about: string; search: boolean; n: number }[] = [];
  let first = false, sheet = false, begun = false, t0 = NaN, t1 = NaN, text = '', list = '', own = '';
  for (const e of events as Obj[]) {
    const t = Date.parse(String(e.timestamp)), m = (e.message ?? {}) as Obj;
    if (!Number.isNaN(t)) { if (Number.isNaN(t0)) t0 = t; t1 = t; }
    if (e.subtype === 'compact_boundary') { r.cut++; if (!first) r.cutBefore++; }
    if (e.type === 'user' && !begun) { begun = true; text = textOf(m.content); own = /(\d+(?:\.\d+)?-\d+[\w.]*)-PLAN\.md/.exec(text)?.[1] ?? ''; continue; }
    const u = m.usage as Obj | undefined;
    if (e.type === 'assistant' && typeof m.model === 'string' && !m.model.startsWith('<')) r.model = m.model;
    if (e.type === 'assistant' && u) {
      const hour = num((u.cache_creation as Obj | undefined)?.ephemeral_1h_input_tokens);
      price.set(String(m.id), num(u.input_tokens) + 0.1 * num(u.cache_read_input_tokens) + 1.25 * (num(u.cache_creation_input_tokens) - hour) + 2 * hour + 5 * num(u.output_tokens));
    }
    if (!Array.isArray(m.content)) continue;
    for (const c of m.content as Obj[]) {
      if (c.type === 'tool_use') {
        const i = (c.input ?? {}) as Obj, about = c.name === 'Grep' ? `grep ${String(i.path ?? '.')} ${String(i.glob ?? '')}` : String(i.file_path ?? i.command ?? i.path ?? '');
        uses.set(String(c.id), { name: String(c.name), about });
        if (!first && (/^(Write|Edit|NotebookEdit)$/.test(String(c.name)) ? !/(^|\/)\.(planning|gsd)\//.test(about) : c.name === 'Bash' && writes(about))) { first = true; r.minutesToFirst = Math.round((t - t0) / 6000) / 10; }
      } else if (c.type === 'tool_result') {
        const use = uses.get(String(c.tool_use_id)), out = textOf(c.content), n = out.length;
        // the record may hold a row twice, also later on
        if (done.has(String(c.tool_use_id))) continue;
        done.add(String(c.tool_use_id));
        if (use === undefined || /^(Write|Edit|NotebookEdit)$/.test(use.name)) continue;
        if (!first) r.before += n;
        const of = /in place of (\d+) letters of papers/.exec(out);
        if (of && /gsdt-sheet\b/.test(use.about)) r.papers = Number(of[1]);
        own = /gsdt-sheet[ \t]+(?:\S*\/)?(\d+(?:\.\d+)?-\d+[\w.]*)/.exec(use.about)?.[1] ?? own;
        if ((/gsdt-sheets\//.test(use.about) || /^(?:\s*\d+\t)?# Sheet of plan /m.test(out)) && n > 0) { if (!first) sheet = true; list += `\n${out}`; }
        reads.push({ about: use.about, search: /(^|[\s;|&(])(grep|rg)\s/.test(use.about), n });
      }
    }
  }
  // only now it is known which papers the sheet stands in for: what was read before it counts too
  const size = new Map([...list.matchAll(/^(?:\s*\d+\t)?- (\S+\.md) \((\d+) letters\)/gm)].map((m) => [base(m[1] as string), Number(m[2])]));
  const add = (names: string[], n: number): void => { const k = names.join(' + '); if (n > 0) opened.set(k, (opened.get(k) ?? 0) + n); };
  const points = named(text.replace(/\.txt\b/g, '.md')).filter((f) => !isPaper(f) && !isRule(f) && !NO_PAPER.test(base(f)));
  for (const x of reads) {
    const files = named(x.about).filter((f) => own === '' || !new RegExp(`^${own.replace(/\./g, '\\.')}-(PLAN|SUMMARY)\\.md$`).test(base(f))), fits = (f: string, name: string): boolean => new RegExp(`^${base(f).replace(/[.$]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`).test(name);
    const mine = [...size.keys()].filter((name) => files.some((f) => !isRule(f) && fits(f, name)) || (/^\d/.test(name) && /\.md\b/.test(x.about) && new RegExp(`(?<![\\w-])${name.slice(0, -3).replace(/\./g, '\\.')}(?![\\w.-])`).test(x.about)));
    const other = files.filter((f) => isPaper(f) && !mine.some((name) => fits(f, name))).map(base), rule = files.filter(isRule).map(base);
    if (points.some((f) => x.about.replace(/\.txt\b/g, '.md').includes(f))) { r.brief += x.n; continue; }
    // one answer with several files: a paper gives no more than it has
    let left = x.n;
    if (mine.length > 0) { const n = Math.min(left, mine.reduce((a, f) => a + (size.get(f) ?? 0), 0)); r.papersRead += n; add(mine, n); left -= n; }
    if (rule.length > 0) { r.rulesRead += left; add(rule, left); }
    else if (other.length > 0) { if (size.size > 0) r.others += left; else r.papersRead += left; add(other, left); }
    else if (files.length === 0 && mine.length === 0 && x.search && /\.planning\b/.test(x.about)) { r.papersRead += left; add(['a search in .planning'], left); }
  }
  r.order = text.length + r.brief;
  r.pasted = r.order > LONG_ORDER;
  r.opened = [...opened].map(([path, letters]) => ({ path, letters }));
  r.half = r.papers !== null && r.papersRead > r.papers / 2;
  r.minutes = Number.isNaN(t0) ? 0 : Math.round((t1 - t0) / 6000) / 10;
  r.weighted = Math.round([...price.values()].reduce((a, x) => a + x, 0));
  r.why = type !== 'gsdt-builder' ? `${type || 'nobody known'} built it` : !first ? 'it wrote no file' : !sheet ? 'it never read the sheet before its first file' : r.pasted ? `its order has ${r.order} letters${r.brief > 0 ? `, ${r.brief} of them in a file that it points to` : ''}: gsd-core's files were pasted in` : r.rulesRead > LONG_RULES ? `it read ${r.rulesRead} letters of gsd-core's rules` : '';
  r.thin = r.why === '';
  return r;
}
