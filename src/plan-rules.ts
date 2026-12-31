// src/plan-rules.ts — what a plan forgot to say, in the last look before the build: a reader who holds all plans names the rules that a
// plan sets for each one of a kind, and for each task of that kind the words that keep it. Code looks for these words in the task. What
// nobody answered with proof is said, and never counts as looked at. docs/plan-big-phases.md. Tests: tests/ts/p26-last-look.test.ts.
import { togetherRulesAgainPrompt } from './planner.ts';
import type { PlanData } from './planner.ts';

type Json = Record<string, unknown>;
type Fault = { task: string; why: string; serious: boolean };
export type Rules = {
  /** one for each group, since its planner knows only its own tasks; serious false = said, and nothing is changed for it */
  found: { tasks: string[]; serious: boolean; text: string }[];
  rules: number;
  /** what nobody answered with proof */
  unanswered: string[];
};

const oneLine = (t: string): string => t.replace(/\s+/g, ' ').trim();
const plain = (x: string): string => oneLine(x.replace(/[`'"“”«»\\*]/g, '')).toLowerCase();
const words = (x: unknown): string => (typeof x === 'string' ? x : x !== null && typeof x === 'object' ? Object.values(x).map(words).join(' \n ') : '');
const listOf = (x: unknown): Json[] => (Array.isArray(x) ? x.filter((y): y is Json => y !== null && typeof y === 'object') : []);
const num = (x: unknown): string => String(x).replace(/^task\s+/i, '').split('.').map(Number).join('.');

/** `ask` = one question to that reader, in one session; null = no answer that can be used. `prompt` = the question with all plans (rulesPrompt). */
export async function rulesLook(d: PlanData, groupOf: (plan: string) => number, ask: (prompt: string) => Promise<unknown>, prompt: string): Promise<Rules> {
  const tasks = d.plans.flatMap((p) => p.tasks), taskOf = (x: unknown): string => tasks.find((t) => num(t.id) === num(x))?.id ?? '';
  // its builder reads the whole plan, but the words of another task are no order to this one
  const texts = new Map(d.plans.flatMap((p) => p.tasks.map((t) => [t.id, plain([p.objective, words(p.truths), words(t), words(d.risks.filter((r) => r.task === t.id))].join(' \n '))])));
  const stands = (task: string, x: string): boolean => { const ps = x.split(/…|\.{3}/).map(plain).filter((y) => y !== ''); return ps.join('').length > 2 && ps.every((y) => texts.get(task)?.includes(y) === true); };
  /** an answer without its list is none: it must never read as "there is no rule" */
  const rulesOf = async (p: string): Promise<Json[] | null> => { const x = await ask(p) as Json | null; return Array.isArray(x?.rules) ? listOf(x.rules) : null; };
  /** its answer for one task: 'fine' = shown, else what goes wrong; null = it shows nothing */
  const answer = (task: string, x: Json): Fault | 'fine' | null => {
    const why = oneLine(String(x.why ?? '')), said = String(x.words ?? '').trim();
    if (x.fault === true) return why === '' ? null : { task, why, serious: x.weight !== 'small' };
    return x.fault === false && (said !== '' ? stands(task, said) : why !== '') ? 'fine' : null;
  };
  const rules: { rule: string; from: string; open: Set<string>; faults: Fault[] }[] = [];
  const take = (xs: Json[], first: boolean): void => {
    for (const x of xs) {
      const rule = oneLine(String(x.rule ?? ''));
      let r = rules.find((y) => plain(y.rule) === plain(rule));
      if (r === undefined) { if (!first || rule === '') continue; rules.push(r = { rule, from: taskOf(x.said_in), open: new Set(), faults: [] }); }
      for (const t of listOf(x.tasks)) {
        const task = taskOf(t.task);
        if (task === '' || (!first && !r.open.has(task))) continue;
        const got = answer(task, t);
        if (got === null) { r.open.add(task); continue; }
        r.open.delete(task);
        if (got !== 'fine' && !r.faults.some((f) => f.task === task)) r.faults.push(got);
      }
    }
  };
  const named = (await rulesOf(prompt)) ?? (await rulesOf(prompt));
  if (named === null) return { found: [], rules: 0, unanswered: ['which rules the plans set'] };
  take(named, true);
  const open = rules.filter((r) => r.open.size > 0);
  if (open.length > 0) take((await rulesOf(togetherRulesAgainPrompt(open.map((r) => ({ rule: r.rule, tasks: [...r.open] }))))) ?? [], false);

  const out: Rules = { found: [], rules: rules.length, unanswered: rules.filter((r) => r.open.size > 0).map((r) => `"${r.rule}" (${[...r.open].join(', ')})`) };
  const group = (x: Fault): number => groupOf(x.task.split('.')[0] as string);
  for (const r of rules) {
    // it is mended everywhere at once: broken seriously in one place, its small places count too
    const serious = r.faults.some((x) => x.serious);
    for (const g of [...new Set(r.faults.map(group))].sort((x, y) => x - y)) {
      const mine = r.faults.filter((x) => group(x) === g), many = mine.length > 1;
      out.found.push({ tasks: mine.map((x) => x.task), serious, text: oneLine(`${mine.map((x) => `task ${x.task}`).join(' and ')} ${many ? 'do' : 'does'} not keep this rule${r.from === '' ? '' : ` of task ${r.from}`}: "${r.rule}". ${mine.map((x) => (many ? `${x.task}: ${x.why}` : x.why)).join(' ')}`) });
    }
  }
  return out;
}

type Say = { group: number; serious: boolean; text: string; plans: number[]; /** how the build can hold it */ hold?: { change: string; lost: string } };
/** a question to the owner about a screen, which no test may stand in for */
const asksOwner = (x: Say): boolean => x.hold !== undefined && x.hold.change !== '' && x.hold.lost !== '';
/** What several readers said, each without knowing of the others: the same finding of two of them is one. Only the same plans, the same
    group and mostly the same words count as the same; the other one's words stay in it, so that a wrong join loses nothing. */
export function joinSaid<T extends Say>(readers: T[][]): T[] {
  const bag = (t: string): Set<string> => new Set(t.toLowerCase().match(/[\p{L}\p{N}_]{4,}/gu) ?? []), key = (x: Say): string => `${x.group}: ${[...new Set(x.plans)].sort((a, b) => a - b).join(',')}`;
  const out: T[] = [];
  readers.forEach((its, i) => {
    const before = out.length, used = new Set<number>();
    for (const x of its) {
      const mine = bag(x.text), k = i === 0 ? -1 : out.findIndex((y, at) => {
        if (at >= before || used.has(at) || key(y) !== key(x)) return false;
        const other = bag(y.text), both = [...mine].filter((w) => other.has(w)).length;
        return both / Math.max(1, Math.min(mine.size, other.size)) >= 0.5;
      });
      if (k < 0) { out.push(x); continue; }
      used.add(k);
      const y = out[k] as T;
      out[k] = { ...y, ...(x.hold !== undefined && (y.hold === undefined || (asksOwner(x) && !asksOwner(y))) ? { hold: x.hold } : {}), serious: y.serious || x.serious, text: y.text === x.text ? y.text : `${y.text} (Another reader says of it: ${x.text})` };
    }
  });
  return out;
}
