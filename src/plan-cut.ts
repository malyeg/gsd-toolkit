// src/plan-cut.ts — a plan that is longer than its builder can hold is cut in two between two of its tasks, by code and word
// for word: no AI, no new round of review. src/commands/plan.ts calls it just before the plans are saved.
// docs/plan-big-phases.md. Tests: tests/ts/p21-planner.test.ts.
import { arrange } from './planner.ts';
import { joinParts, splitParts } from './plan-groups.ts';
import type { OnePlan, PlanData } from './planner.ts';

/** `plan` was cut before `tasks[0]`: they stand in plan `into` now, each with its old and its new number. */
export type Cut = { plan: string; into: string; tasks: [string, string][]; words: number; now: [number, number] };
const pad = (n: number): string => String(n).padStart(2, '0');
const byTask = (plan: string, id: string): boolean => Number(id.split('.')[0]) === Number(plan);

/** Every text in `x`, however deep, through `f`. */
function texts<T>(x: T, f: (s: string) => string): T {
  if (typeof x === 'string') return f(x) as T;
  if (Array.isArray(x)) return x.map((y) => texts(y, f)) as T;
  if (x !== null && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, texts(v, f)])) as T;
  return x;
}

const RANGE = '\\d+\\.\\d+(?:\\s*(?:[–—-]|\\bto\\b|\\bthrough\\b|\\buntil\\b)\\s*\\d+\\.\\d+)?';
const TASKS = new RegExp(`\\btasks?\\s+${RANGE}(?:(?:\\s*,\\s*(?:and\\s+|or\\s+)?|\\s+(?:and|or)\\s+)${RANGE})*(?!\\.?\\d)`, 'gi');
const ITEM = /(\d+)\.(\d+)(?:(\s*(?:[–—-]|\bto\b|\bthrough\b|\buntil\b)\s*)(\d+)\.(\d+))?/gi;
const GOES_ON = /^This plan goes on from plan \d+, which is built before it: [^:]*?\. (?=\D)/;

/**
 * Plan `id` of these parts (one for each group) in two: its first `keep` tasks stay, the rest become a new plan of the same group,
 * right after it. What names a moved task ("task 4.3", "tasks 4.3 and 4.4") gets the new number; no other word changes. A plan that
 * speaks of "plan 4" is told by one sentence of its own where the rest is now. A text = why it cannot be cut there.
 */
export function cutPlan(parts: PlanData[], id: string, keep: number): { parts: PlanData[]; into: string; tasks: [string, string][] } | string {
  const all = parts.flatMap((d) => d.plans), old = all.find((p) => p.id === id);
  if (old === undefined || keep < 1 || keep >= old.tasks.length) return 'it is one task';
  const into = pad(1 + Math.max(...all.map((p) => Number(p.id) || 0)));
  const tasks = old.tasks.slice(keep).map((t, i): [string, string] => [t.id, `${into}.${i + 1}`]);
  const key = (x: string): string => x.split('.').map(Number).join('.'), to = new Map(tasks.map(([a, b]) => [key(a), b]));
  const moved = (x: string): string => to.get(key(x)) ?? x;
  // "task 4.3", "tasks 4.3, 4.4 and 4.5", "tasks 4.2–4.4": only numbers that surely name a task
  let odd = '';
  const one = (m: string, a: string, x: string, sep: string | undefined, b: string, y: string): string => {
    if (sep === undefined) return moved(m);
    if (Number(a) !== Number(b)) { if (Number(a) <= Number(id) && Number(id) <= Number(b)) odd ||= m; return m; }
    const all = Array.from({ length: Math.max(0, Number(y) - Number(x) + 1) }, (_v, i) => `${Number(a)}.${Number(x) + i}`), gone = all.filter((k) => to.has(k)), stay = all.filter((k) => !to.has(k));
    const span = (ks: string[]): string => (ks.length === 1 ? ks[0] as string : `${ks[0]}${sep}${ks.at(-1)}`);
    return gone.length === 0 ? m : [...(stay.length > 0 ? [span(stay)] : []), span(gone.map(moved))].join(' and ');
  };
  const words = (s: string): string => s.replace(TASKS, (m) => m.replace(ITEM, one));
  const names = new RegExp(`\\bplans?\\s+(?:\\d+\\s*(?:,|and|or)\\s*)*0*${Number(id)}\\b(?!\\.\\d)`, 'i');
  const told = `Of plan ${id}, ${tasks.map(([a, b]) => `${a} (now ${b})`).join(', ')} stand${tasks.length > 1 ? '' : 's'} in plan ${into}: "plan ${id}" means that one too.`;
  const halves = (p: OnePlan): OnePlan[] => {
    const a = p.tasks.slice(0, keep), b = p.tasks.slice(keep).map((t) => ({ ...t, id: moved(t.id) }));
    const has = (ts: OnePlan['tasks'], f: string): boolean => ts.some((t) => t.files.some((x) => x.path === f));
    const early = p.links.filter((l) => has(a, l.from) && !has(b, l.from) && !(has(b, l.to) && !has(a, l.to)));
    return [
      // what is true after the whole plan is true only after its second half: the first one says what its tasks reach
      { ...p, objective: `${p.objective} The work goes on in plan ${into}.`, truths: a.flatMap((t) => t.done.slice(0, 1)), links: early, tasks: a },
      { ...p, id: into, title: `${p.title.replace(/ \(goes on from plan \d+\)$/, '')} (goes on from plan ${id})`, objective: `This plan goes on from plan ${id}, which is built before it: ${tasks.map(([x, y]) => `${y} was its task ${x}`).join(', ')}. ${p.objective.replace(GOES_ON, '')}`, depends_on: [...p.depends_on, id], links: p.links.filter((l) => !early.includes(l)), tasks: b },
    ];
  };
  const out = parts.map((d): PlanData => {
    const plans = d.plans.flatMap((p) => {
      const n = texts(p, words) as OnePlan;
      if (p.id === id) return halves(n);
      const waits = n.depends_on.includes(id) ? [...n.depends_on, into] : n.depends_on;
      return [{ ...n, depends_on: waits, objective: names.test(JSON.stringify(p)) ? `${n.objective} ${told}` : n.objective }];
    });
    const rest = texts({ ...d, plans: [], answers: d.answers }, words), at = <T extends { task: string }>(xs: T[]): T[] => xs.map((x) => (byTask(id, x.task) ? { ...x, task: moved(x.task) } : x));
    return { ...rest, plans, risks: at(rest.risks), threats: at(rest.threats), new_packages: at(rest.new_packages), answers: at(rest.answers), ...(rest.screen_changes === undefined ? {} : { screen_changes: at(rest.screen_changes) }) };
  });
  if (odd !== '') return `"${/^tasks?/i.test(odd) ? odd : `tasks ${odd}`}" would mean something else`;
  return { parts: splitParts(arrange(joinParts(out)).data, out) as PlanData[], into, tasks };
}

/** Two groups whose plans stand in the waves among each other: [earlier, later]. A cut must not make a new one, for "mend it before group N" counts on it. */
const mixed = (parts: PlanData[]): Set<string> => new Set(parts.flatMap((a, i) => parts.slice(i + 1).flatMap((b, k) => (Math.max(...a.plans.map((p) => p.wave)) >= Math.min(...b.plans.map((p) => p.wave)) ? [`${i} ${i + 1 + k}`] : []))));

/**
 * Every plan with more than `most` words, cut where its longer half is the shortest, until each fits or is one task. `words`: of each
 * plan in the file its builder gets. `wrong`: what the checks find. A cut that a check does not like is not made: the plan stays whole.
 */
export function cutLong(parts: PlanData[], most: number, words: (ps: PlanData[]) => Map<string, number>, wrong: (ps: PlanData[]) => string[], mostPlans = Infinity): { parts: PlanData[]; cuts: Cut[]; whole: { plan: string; why: string }[] } {
  const cuts: Cut[] = [], whole: { plan: string; why: string }[] = [];
  let now = parts;
  for (;;) {
    const count = words(now), long = now.flatMap((d) => d.plans).find((p) => (count.get(p.id) ?? 0) > most && !whole.some((x) => x.plan === p.id));
    if (long === undefined) return { parts: now, cuts, whole };
    const was = count.get(long.id) as number, own = now.find((d) => d.plans.includes(long)) as PlanData;
    // the next replan of that group could not keep them all
    if (own.plans.length >= mostPlans) { whole.push({ plan: long.id, why: long.tasks.length < 2 ? 'it is one task' : `its group has ${own.plans.length} plans, and that is the most` }); continue; }
    let no = '';
    const tries = long.tasks.slice(1).flatMap((_t, i) => {
      const c = cutPlan(now, long.id, i + 1);
      if (typeof c === 'string') { no ||= c; return []; }
      const n = words(c.parts), two: [number, number] = [n.get(long.id) ?? Infinity, n.get(c.into) ?? Infinity];
      return Math.max(...two) < was ? [{ ...c, two }] : [];
    }).sort((a, b) => Math.max(...a.two) - Math.max(...b.two));
    const before = mixed(now);
    let why = long.tasks.length < 2 ? 'it is one task' : tries.length === 0 ? no || 'no half would be shorter' : '';
    let took = false;
    for (const t of tries) {
      const bad = [...[...mixed(t.parts)].some((x) => !before.has(x)) ? ['a plan of a later group would be built before the second half'] : [], ...wrong(t.parts)];
      if (bad.length > 0) { why ||= bad[0] as string; continue; }
      now = t.parts;
      cuts.push({ plan: long.id, into: t.into, tasks: t.tasks, words: was, now: t.two });
      took = true;
      break;
    }
    if (!took) whole.push({ plan: long.id, why });
  }
}
