// src/plan-names.ts — the list that code puts before the plans of a phase in groups, for the reader that holds all plans together: each
// name, call, switch and attribute that stands in two or more plans, who makes it and every task that has it, and each address with its
// tasks. A reader sees where two plans say different things; the list shows it where one of them says nothing.
// docs/plan-big-phases.md. Tests: tests/ts/p25-plan-names.test.ts.
import { codeNames, lastPart, wholeWord } from './plan-groups.ts';
import type { PlanData } from './planner.ts';

/** `made`: the tasks that say they make it; `at`: every task that has it. */
export type NameRow = { id: string; name: string; made: string[]; at: string[] };
export type NamesList = { rows: NameRow[]; text: string; /** names that found no room */ out: number };
/** The most characters of the list: about 6,000 tokens beside plans of 130,000. */
export const NAMES_MOST = 16_000;

const SWITCH = /(?<![\w$.-])[A-Za-z_$][\w$]*\??: (?:true|false)\b/g;
const ATTRIBUTE = /(?<![\w-])[a-z][\w-]*="[^"\s]+"/g;
const OPTION = /(?<![\w-])--[a-z][\w-]+/g;
const QUOTED = /`([^`\s]{3,60})`/g;
const CALL = /([A-Za-z_$][\w$]{2,})\(/g;
const METHODS = '(?:GET|POST|PUT|PATCH|DELETE)';
/** `:id`, `(id)`, `<id>`, `{id}` in an address are one thing */
const BRACKETS = /(\/)(?:\((\w+)\)|\{(\w+)\}|(?:<|&lt;)(\w+)(?:>|&gt;))/g;
const ADDRESS = new RegExp(`\\b(${METHODS}(?:(?:, | and |/)${METHODS})*) (/[^\\s,;)\`'"|]*[^\\s,;)\`'"|.])`, 'g');

type Said = { id: string; plan: string; creates: string; text: string };
const saidOf = (d: PlanData): Said[] => d.plans.flatMap((p) => p.tasks.map((t) => ({ id: t.id, plan: p.id, creates: t.creates.join('\n'), text: [t.action, ...t.creates, ...t.files.map((f) => f.what)].join('\n') })));
const all = (re: RegExp, s: string, group = 0): string[] => [...s.matchAll(re)].map((m) => m[group] as string);
const isCode = (name: string): boolean => /^[A-Za-z_$][\w$]*(?:\.[\w$]+)*$/.test(name);

/** Is this row a rule that is asked for by name (a switch, an attribute, an option)? Such a one is never left out of the list. */
const asked = (name: string): boolean => !isCode(name);

export function namesOf(d: PlanData): NameRow[] {
  const said = saidOf(d), makes = new Map<string, string[]>(), names = new Set<string>();
  for (const s of said) for (const n of codeNames(s.creates)) { const l = lastPart(n); makes.set(l, [...new Set([...(makes.get(l) ?? []), s.id])]); names.add(l); }
  for (const s of said) for (const n of [...all(CALL, s.text, 1), ...all(QUOTED, s.text, 1).filter((x) => !/^\//.test(x)).map((x) => x.replace(/\(.*$/, '')), ...all(SWITCH, s.text).map((x) => x.replace('?:', ':')), ...all(ATTRIBUTE, s.text), ...all(OPTION, s.text)]) if (n.length > 2) names.add(n);
  const has = (name: string): ((text: string) => boolean) => {
    // "walk" is a word too: there only walk(, .walk and `walk` are the name
    if (/^[a-z]+$/.test(name)) { const re = new RegExp(`(?<![\\w$])${name}\\(|[\\w)]\\.${name}(?![\\w$])|\`${name}\``); return (t) => re.test(t); }
    if (isCode(name)) { const re = new RegExp(wholeWord(name).source); return (t) => re.test(t); }
    const re = new RegExp(`(?<![\\w$-])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(': ', '\\??: ')}(?![\\w$-])`);
    return (t) => re.test(t);
  };
  const rows = [...names].map((name) => {
    const here = has(name), at = said.filter((s) => here(s.text));
    return { name, made: makes.get(name) ?? [], at: at.map((s) => s.id), plans: new Set(at.map((s) => s.plan)).size };
  });
  return rows.filter((r) => r.plans > 1).map(({ name, made, at }, i) => ({ id: `N${i + 1}`, name, made, at }));
}

export function addressesOf(d: PlanData): { address: string; at: string[] }[] {
  const at = new Map<string, Set<string>>();
  for (const s of saidOf(d)) for (const m of s.text.replace(BRACKETS, (_m, slash: string, a?: string, b?: string, c?: string) => `${slash}:${a ?? b ?? c}`).matchAll(ADDRESS)) for (const method of (m[1] as string).match(new RegExp(METHODS, 'g')) ?? []) {
    const a = `${method} ${m[2]}`;
    at.set(a, (at.get(a) ?? new Set()).add(s.id));
  }
  return [...at].map(([address, ids]) => ({ address, at: [...ids] }));
}

/** A row as the reader sees it. */
export const rowLine = (r: NameRow): string => `${r.id} ${r.name}: ${r.made.length > 0 ? `made in ${r.made.join(', ')}` : 'no task says it makes it'}; in ${r.at.join(', ')}`;

/** The list for the reader, of at most about `most` characters. What finds no room is the names of the fewest plans, and the text says how many. */
export function namesList(d: PlanData, most = NAMES_MOST): NamesList {
  const every = namesOf(d);
  const where = addressesOf(d).map((x) => `${x.address}: ${x.at.join(', ')}`), addresses = where.length === 0 ? '' : `\n\nAddresses:\n${where.join('\n')}`;
  const plans = (r: NameRow): number => new Set(r.at.map((x) => x.split('.')[0])).size;
  const order = [...every].sort((a, b) => Number(asked(b.name)) - Number(asked(a.name)) || plans(b) - plans(a)), keep = new Set<NameRow>();
  let room = most - addresses.length;
  for (const r of order) { const n = rowLine(r).length + 1; if (!asked(r.name) && n > room) break; room -= n; keep.add(r); }
  const rows = every.filter((r) => keep.has(r)).map((r, i) => ({ ...r, id: `N${i + 1}` })), out = every.length - rows.length;
  const text = `${rows.map(rowLine).join('\n')}${out > 0 ? `\n(${out} more names stand in two or more plans and are not in this list: it would be too long.)` : ''}${addresses}`.trim();
  return { rows, text, out };
}
