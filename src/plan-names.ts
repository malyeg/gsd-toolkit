// src/plan-names.ts — where may a plan of a phase in groups have forgotten to say something? Two plans that contradict each other show it;
// one that is silent contradicts nobody. Code sees which names, calls, switches and attributes the tasks of one kind share, and which of
// them do not have it: that is a question for the reader who holds all plans together, one answer for each silent task.
// docs/plan-big-phases.md. Tests: tests/ts/p25-plan-names.test.ts.
import { codeNames, lastPart, wholeWord } from './plan-groups.ts';
import type { PlanData } from './planner.ts';

/** `made`: the tasks that say they make it; `at`: every task that has it. */
export type NameRow = { name: string; made: string[]; at: string[] };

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

/** Is this a rule that is asked for by name (a switch, an attribute, an option)? */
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
  return rows.filter((r) => r.plans > 1).map(({ name, made, at }) => ({ name, made, at }));
}

export function addressesOf(d: PlanData): { address: string; at: string[] }[] {
  const at = new Map<string, Set<string>>();
  for (const s of saidOf(d)) for (const m of s.text.replace(BRACKETS, (_m, slash: string, a?: string, b?: string, c?: string) => `${slash}:${a ?? b ?? c}`).matchAll(ADDRESS)) for (const method of (m[1] as string).match(new RegExp(METHODS, 'g')) ?? []) {
    const a = `${method} ${m[2]}`;
    at.set(a, (at.get(a) ?? new Set()).add(s.id));
  }
  return [...at].map(([address, ids]) => ({ address, at: [...ids] }));
}

/** `kind`: "change server/app.ts", what the tasks have in common; `silent`: those of the kind that do not name it. */
export type Question = { id: string; name: string; kind: string; /** how many tasks of the kind there are */ of: number; has: string[]; silent: { task: string; /** it stands in its tests, and its builder is not told */ inTests: boolean }[] };
/** The most tasks to ask about: each gets an answer of its own, and a reader who answers 190 rows in one go thinks about none (measured). */
export const SILENT_MOST = 90;
/** and the most in one turn */
export const SILENT_TURN = 45;

/** What the tasks of a plan have in common, as far as code can see it. */
function kindsOf(d: PlanData): Map<string, Set<string>> {
  const kinds = new Map<string, Set<string>>(), add = (kind: string, id: string): void => void kinds.set(kind, (kinds.get(kind) ?? new Set()).add(id));
  for (const t of d.plans.flatMap((p) => p.tasks)) {
    for (const f of t.files) add(`change ${f.path}`, t.id);
    for (const h of t.hard) add(h.kind === 'screen' ? 'change a screen' : 'change a stored thing', t.id);
  }
  for (const a of addressesOf(d)) for (const id of a.at) { add('have an address', id); if (!a.address.startsWith('GET ')) add('have an address that writes', id); }
  return kinds;
}

/**
 * Where a plan may have forgotten to say something: a name that at least half of the tasks of one kind have, and the others of that kind have
 * not. The clearest first, and before them what is asked for by name (a switch, an attribute, an option). `out` = questions that found no room.
 */
export function questionsOf(d: PlanData, most = SILENT_MOST): { rows: Question[]; out: number } {
  const tasks = d.plans.flatMap((p) => p.tasks), kinds = kindsOf(d), found: (Omit<Question, 'id'> & { worth: number })[] = [];
  for (const r of namesOf(d)) {
    if (r.name.endsWith('.') || (/^\.?[a-z]+$/.test(r.name) && r.made.length === 0)) continue; // an everyday word
    const has = new Set(r.at);
    let best: (typeof found)[number] | null = null;
    for (const [kind, its] of kinds) {
      const have = [...its].filter((x) => has.has(x)), silent = [...its].filter((x) => !has.has(x)), share = have.length / its.size, cover = have.length / has.size;
      // a kind that is nearly everything, or that has the name no more often than all tasks do, says nothing
      if (its.size < 3 || have.length < 2 || silent.length === 0 || share < 0.5 || cover < 0.6 || share < 1.3 * (has.size / tasks.length)) continue;
      const worth = share * cover * Math.log(its.size) + (asked(r.name) ? 10 : 0);
      if (best !== null && best.worth >= worth) continue;
      const tests = (id: string): string => JSON.stringify(tasks.filter((t) => t.id === id).map((t) => [t.proves, t.test_first, t.done, t.checks]));
      best = { name: r.name, kind, of: its.size, has: have, silent: silent.map((task) => ({ task, inTests: tests(task).includes(r.name) })), worth };
    }
    if (best !== null) found.push(best);
  }
  found.sort((a, b) => b.worth - a.worth);
  const rows: Question[] = [];
  let room = most;
  for (const { worth: _w, ...q } of found) { if (q.silent.length > room) break; room -= q.silent.length; rows.push({ id: `Q${rows.length + 1}`, ...q }); }
  return { rows, out: found.length - rows.length };
}

export const questionLine = (q: Question): string => `${q.id} ${q.name}: of the ${q.of} tasks that ${q.kind}, ${q.has.length} name it (${q.has.join(', ')}). These do not: ${q.silent.map((x) => `${x.task}${x.inTests ? ' (only in a test of it)' : ''}`).join(', ')}.`;
