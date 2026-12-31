// src/plan-silence.ts — the reader who has just held all plans of a phase beside each other is asked, in the same session, what a plan
// forgot to say: first the rules it saw, each with the words of every task that keep it, then the questions that code found
// (src/plan-names.ts). Code looks for these words in the task. What nobody answered with proof is said, and never counts as looked at.
// docs/plan-big-phases.md. Tests: tests/ts/p21-planner.test.ts ("what a plan forgot to say").
import { SILENT_TURN, questionLine, questionsOf } from './plan-names.ts';
import type { Question } from './plan-names.ts';
import { togetherRulesAgainPrompt, togetherRulesPrompt, togetherSilentPrompt } from './planner.ts';
import type { PlanData } from './planner.ts';

type Json = Record<string, unknown>;
type Fault = { task: string; why: string; serious: boolean };
export type Silence = {
  /** one for each group, since its planner knows only its own tasks */
  found: { tasks: string[]; /** false = said, and nothing is changed for it */ serious: boolean; text: string }[];
  /** the rules the reader named, the tasks code asked about, what nobody answered with proof, the names there was no room to ask about */
  rules: number; asked: number; unanswered: string[]; out: number;
};
/** One question in the session of that reader; null = no answer that can be used. */
export type Turn = (prompt: string) => Promise<unknown>;

const oneLine = (t: string): string => t.replace(/\s+/g, ' ').trim();
const plain = (x: string): string => oneLine(x.replace(/[`'"“”«»\\*]/g, '')).toLowerCase();
const words = (x: unknown): string => (typeof x === 'string' ? x : x !== null && typeof x === 'object' ? Object.values(x).map(words).join(' \n ') : '');
const listOf = (x: unknown): Json[] => (Array.isArray(x) ? x.filter((y): y is Json => y !== null && typeof y === 'object') : []);
const num = (x: unknown): string => String(x).replace(/^task\s+/i, '').split('.').map(Number).join('.');

export async function silenceLook(d: PlanData, groupOf: (plan: string) => number, turn: Turn): Promise<Silence> {
  const out: Silence = { found: [], rules: 0, asked: 0, unanswered: [], out: 0 };
  const tasks = d.plans.flatMap((p) => p.tasks), taskOf = (x: unknown): string => tasks.find((t) => num(t.id) === num(x))?.id ?? '';
  // its builder reads the whole plan, but the words of another task are no order to this one
  const texts = new Map(d.plans.flatMap((p) => p.tasks.map((t) => [t.id, plain([p.objective, words(p.truths), words(t), words(d.risks.filter((r) => r.task === t.id))].join(' \n '))])));
  const stands = (task: string, x: string): boolean => { const ps = x.split(/…|\.{3}/).map(plain).filter((y) => y !== ''); return ps.join('').length > 2 && ps.every((y) => texts.get(task)?.includes(y) === true); };
  /** an answer without its lists is none: it must never read as "there is no rule" */
  const ask = async (prompt: string): Promise<Json | null> => {
    const x = await turn(prompt) as Json | null;
    return Array.isArray(x?.rules) && Array.isArray(x?.silent) ? x : null;
  };
  /** its answer for one task: 'fine' = shown, else what goes wrong; null = it shows nothing */
  const answer = (task: string, x: Json, needWords: boolean): Fault | 'fine' | null => {
    const why = oneLine(String(x.why ?? '')), said = String(x.words ?? '').trim();
    if (x.fault === true) return why === '' ? null : { task, why, serious: x.weight !== 'small' };
    return x.fault === false && (needWords && said !== '' ? stands(task, said) : why !== '') ? 'fine' : null;
  };
  const found = (its: Fault[], what: (tasks: string, many: boolean) => string): void => {
    const group = (x: Fault): number => groupOf(x.task.split('.')[0] as string);
    // it is mended everywhere at once: broken seriously in one place, its small places count too
    const serious = its.some((x) => x.serious);
    for (const g of [...new Set(its.map(group))].sort((x, y) => x - y)) {
      const mine = its.filter((x) => group(x) === g), many = mine.length > 1;
      out.found.push({ tasks: mine.map((x) => x.task), serious, text: oneLine(`${what(mine.map((x) => `task ${x.task}`).join(' and '), many)} ${mine.map((x) => (many ? `${x.task}: ${x.why}` : x.why)).join(' ')}`) });
    }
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
        const got = answer(task, t, true);
        if (got === null) { r.open.add(task); continue; }
        r.open.delete(task);
        if (got !== 'fine' && !r.faults.some((f) => f.task === task)) r.faults.push(got);
      }
    }
  };
  const named = (await ask(togetherRulesPrompt())) ?? (await ask(togetherRulesPrompt()));
  if (named === null) out.unanswered.push('which rules the plans set');
  else take(listOf(named.rules), true);
  const open1 = rules.filter((r) => r.open.size > 0);
  if (open1.length > 0) take(listOf((await ask(togetherRulesAgainPrompt(open1.map((r) => ({ rule: r.rule, tasks: [...r.open] })))))?.rules), false);
  out.rules = rules.length;
  for (const r of rules) {
    if (r.open.size > 0) out.unanswered.push(`"${r.rule}" (${[...r.open].join(', ')})`);
    found(r.faults, (ts, many) => `${ts} ${many ? 'do' : 'does'} not keep this rule${r.from === '' ? '' : ` of task ${r.from}`}: "${r.rule}".`);
  }

  // a fault that a rule has named already is not asked for again
  const q = questionsOf(d), known = (name: string, task: string): boolean => rules.some((r) => plain(r.rule).includes(plain(name)) && r.faults.some((f) => f.task === task));
  const rows = q.rows.map((x) => ({ ...x, silent: x.silent.filter((y) => !known(x.name, y.task)) })).filter((x) => x.silent.length > 0), pieces: Question[][] = [];
  for (const x of rows) { const last = pieces.at(-1); if (last !== undefined && last.reduce((n, y) => n + y.silent.length, x.silent.length) <= SILENT_TURN) last.push(x); else pieces.push([x]); }
  for (const piece of pieces) {
    let open = piece;
    const faults = new Map<string, Fault[]>();
    for (const again of [false, true]) {
      if (open.length === 0) break;
      const got = listOf((await ask(togetherSilentPrompt(open.map(questionLine), again)))?.silent);
      open = open.map((x) => ({ ...x, silent: x.silent.filter(({ task }) => {
        const t = got.filter((y) => String(y.id) === x.id).flatMap((y) => listOf(y.tasks)).find((y) => taskOf(y.task) === task), r = t === undefined ? null : answer(task, t, false);
        if (r !== null && r !== 'fine') faults.set(x.id, [...(faults.get(x.id) ?? []), r]);
        return r === null;
      }) })).filter((x) => x.silent.length > 0);
    }
    for (const x of piece) found(faults.get(x.id) ?? [], (ts, many) => `${ts} ${many ? 'say' : 'says'} nothing of ${x.name}, which ${x.has.join(', ')} have.`);
    for (const x of open) out.unanswered.push(`${x.name} (${x.silent.map((y) => y.task).join(', ')})`);
  }
  out.asked = rows.reduce((n, x) => n + x.silent.length, 0);
  out.out = q.out;
  return out;
}
