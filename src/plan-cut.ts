// src/plan-cut.ts — a plan that is longer than its builder can hold is cut in two between two of its tasks, by code and word
// for word: no AI, no new round of review. src/commands/plan.ts calls it just before the plans are saved.
// docs/plan-big-phases.md. Tests: tests/ts/p21-planner.test.ts.
import { arrange } from './planner.ts';
import { joinParts, splitParts } from './plan-groups.ts';
import type { OnePlan, PlanData } from './planner.ts';

/** `plan` was cut before `tasks[0]`: they stand in plan `into` now, each with its old and its new number. */
export type Cut = { plan: string; into: string; tasks: [string, string][]; words: number; now: [number, number]; left: Left[] };
/** Old numbers of moved tasks that stand alone in what `task` says ('' = in its plan's own words): code cannot know what they mean. */
export type Left = { task: string; numbers: string[] };
const pad = (n: number): string => String(n).padStart(2, '0');
const key = (x: string): string => x.split('.').map(Number).join('.');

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

/** Tasks with new numbers (`to`: the old one as "4.3"): one id, and a text, "task 4.3", "tasks 4.3, 4.4 and 4.5", "tasks 4.2–4.4": only numbers that surely name a task. */
function renamer(to: Map<string, string>, over: (range: string, from: number, until: number) => void = () => {}): { moved: (id: string) => string; words: (s: string) => string } {
  const moved = (x: string): string => to.get(key(x)) ?? x;
  const one = (m: string, a: string, x: string, sep: string | undefined, b: string, y: string): string => {
    if (sep === undefined) return moved(m);
    if (Number(a) !== Number(b)) { over(m, Number(a), Number(b)); return m; }
    const all = Array.from({ length: Math.max(0, Number(y) - Number(x) + 1) }, (_v, i) => `${Number(a)}.${Number(x) + i}`), gone = all.filter((k) => to.has(k)), stay = all.filter((k) => !to.has(k));
    const span = (ks: string[]): string => (ks.length === 1 ? ks[0] as string : `${ks[0]}${sep}${ks.at(-1)}`);
    return gone.length === 0 ? m : [...(stay.length > 0 ? [span(stay)] : []), span(gone.map(moved))].join(' and ');
  };
  return { moved, words: (s) => s.replace(TASKS, (m) => m.replace(ITEM, one)) };
}
/** All of a group but its plans, with the new numbers. */
function aside(d: PlanData, words: (s: string) => string, moved: (id: string) => string): PlanData {
  const rest = texts({ ...d, plans: [] }, words), at = <T extends { task: string }>(xs: T[]): T[] => xs.map((x) => ({ ...x, task: moved(x.task) }));
  return { ...rest, risks: at(rest.risks), threats: at(rest.threats), new_packages: at(rest.new_packages), answers: at(rest.answers), ...(rest.screen_changes === undefined ? {} : { screen_changes: at(rest.screen_changes) }) };
}

/** What code itself wrote into a plan's head about an older cut: its numbers are right, and are no pointers. */
const HEAD = /\bOf plan \d+, \d+\.\d+ \(now [^:]*?: "plan \d+" means that one too\.|\bWhere \d+\.\d+(?:(?:, | or )\d+\.\d+)* stands here alone and means a task, read tasks? [\d., or]*\d\./g;
/** Before or after a number: it is a version, a price, a section or a size, and surely no task. */
const OTHER = /(?:[\w$€£§#~^=<>.-]|\b(?:versions?|node|python|section|sections|chapter|ratio|line-height|wcag)\s+|[$€£§]\s+)$/i;
const UNIT = /^(?:\d|[.,]\d|\s*(?:%|[$€£]|(?:px|r?em|e[xn]|[vd]?[vw][hw]|pt|m?s|[kmg]i?b|cm|mm|km|kg|x|euros?|dollars?|cents?|percent|times|sec(?:ond)?s?|min(?:ute)?s?|hours?|days?|words|characters|letters|lines)\b))/i;

/** The numbers in `x` that `is` knows as moved tasks and that do not say "task" before them. */
function alone(x: unknown, is: (n: string) => boolean): string[] {
  const found: string[] = [];
  texts(x, (t) => {
    const s = t.replace(HEAD, ' ').replace(TASKS, ' ');
    for (const m of s.matchAll(/\d+\.\d+/g)) if (is(m[0]) && !OTHER.test(s.slice(Math.max(0, m.index - 20), m.index)) && !UNIT.test(s.slice(m.index + m[0].length, m.index + m[0].length + 14))) found.push(m[0]);
    return t;
  });
  return found;
}

/**
 * Plan `id` of these parts (one for each group) in two: its first `keep` tasks stay, the rest become a new plan of the same group,
 * right after it. What names a moved task ("task 4.3", "tasks 4.3 and 4.4") gets the new number; no other word changes. A plan that
 * speaks of "plan 4" is told by one sentence of its own where the rest is now. A number that stands alone ("as in 4.3") may be a
 * version, a price or a time: it stays, the head of its plan says which task is meant, and `left` names the place. A text = why it
 * cannot be cut there.
 */
export function cutPlan(parts: PlanData[], id: string, keep: number): { parts: PlanData[]; into: string; tasks: [string, string][]; left: Left[] } | string {
  const all = parts.flatMap((d) => d.plans), old = all.find((p) => p.id === id);
  if (old === undefined || keep < 1 || keep >= old.tasks.length) return 'it is one task';
  const into = pad(1 + Math.max(...all.map((p) => Number(p.id) || 0)));
  const tasks = old.tasks.slice(keep).map((t, i): [string, string] => [t.id, `${into}.${i + 1}`]);
  const to = new Map(tasks.map(([a, b]) => [key(a), b]));
  let odd = '';
  const { moved, words } = renamer(to, (m, a, b) => { if (a <= Number(id) && Number(id) <= b) odd ||= m; });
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
    return { ...aside(d, words, moved), plans };
  });
  const left = heads(out, (n) => to.has(key(n)), (ns) => tasks.filter(([a]) => ns.some((n) => key(n) === key(a))));
  if (odd !== '') return `"${/^tasks?/i.test(odd) ? odd : `tasks ${odd}`}" would mean something else`;
  return { parts: splitParts(arrange(joinParts(out)).data, out) as PlanData[], into, tasks, left };
}

/** Tells each plan that holds an old number alone, in its own words or in a risk or a threat of its tasks, which task that is now. */
function heads(parts: PlanData[], is: (n: string) => boolean, moved: (ns: string[]) => [string, string][]): Left[] {
  const left: Left[] = [], short = key;
  for (const p of parts.flatMap((d) => d.plans)) {
    const its = (t: string): unknown[] => parts.flatMap((d) => [...d.risks, ...d.threats]).filter((r) => r.task !== '' && short(r.task) === short(t)).map((r) => ({ ...r, id: '', task: '' }));
    const places: [string, unknown][] = [['', { ...p, id: '', tasks: [], depends_on: [], links: p.links.map((l) => l.via) }], ...p.tasks.map((t): [string, unknown] => [t.id, [{ ...t, id: '', files: t.files.map((f) => f.what) }, its(t.id)]])];
    const here = places.map(([task, x]) => ({ task, numbers: [...new Set(alone(x, is).map(short))] })).filter((x) => x.numbers.length > 0);
    if (here.length === 0) continue;
    left.push(...here);
    const now = moved(here.flatMap((x) => x.numbers));
    p.objective += ` Where ${or(now.map(([a]) => short(a)))} stands here alone and means a task, read task ${or(now.map(([, b]) => b))}.`;
  }
  return left;
}

const NR = '\\d+\\.\\d+', LIST = `${NR}(?:(?:, | or )${NR})*`;
/** The sentences of a cut in a plan's words: the plan they speak of, the one the rest is in, and the old and new numbers. */
const ON = new RegExp(`^This plan goes on from plan (\\d+), which is built before it: (${NR} was its task ${NR}(?:, ${NR} was its task ${NR})*)\\. `);
const TOLD = new RegExp(` ?\\bOf plan (\\d+), (${NR} \\(now ${NR}\\)(?:, ${NR} \\(now ${NR}\\))*) stands? in plan (\\d+): "plan \\1" means that one too\\.`, 'g');
const WHERE = new RegExp(` ?\\bWhere (${LIST}) stands here alone and means a task, read task (${LIST})\\.`, 'g');
const GOES = / ?\bThe work goes on in plan (\d+)\./g, FROM = / \(goes on from plan (\d+)\)$/;
const numbers = (s: string): string[] => s.match(/\d+\.\d+/g) ?? [];
const or = (xs: string[]): string => [xs.slice(0, -1).join(', '), xs.at(-1)].filter(Boolean).join(' or ');
const pairs = (s: string): [string, string][] => { const n = numbers(s); return n.flatMap((x, i): [string, string][] => (i % 2 === 0 ? [[x, n[i + 1] as string]] : [])); };
const swap = ([a, b]: [string, string]): [string, string] => [b, a];
const zip = (a: string, b: string): [string, string][] => { const to = numbers(b), from = numbers(a); return from.length === to.length ? from.map((x, i) => [x, to[i] as string]) : []; };

/**
 * After a replan: what earlier cuts wrote into the plans stays true. A new task that took the number of a moved one gets the next number
 * that its plan never had, for old texts still point at the old one. A sentence that speaks of a task or a plan that is gone goes too.
 * Nothing to mend = the very same `parts`. `said`: one line for each new number.
 */
export function trueHeads(parts: PlanData[]): { parts: PlanData[]; said: string[] } {
  const plans = parts.flatMap((d) => d.plans), has = new Set(plans.map((p) => Number(p.id))), tasks = new Set(plans.flatMap((p) => p.tasks).map((t) => key(t.id)));
  const known = plans.flatMap((p) => {
    const on = ON.exec(p.objective);
    return [...(on === null ? [] : pairs(on[2] as string).map(swap)), ...[...p.objective.matchAll(TOLD)].flatMap((m) => pairs(m[2] as string)), ...[...p.objective.matchAll(WHERE)].flatMap((m) => zip(m[1] as string, m[2] as string))];
  });
  const next = new Map(known.map(([a, b]) => [key(a), key(b)]));
  // a half that was cut again: its number is an old one too, and leads on
  const there = (n: string, seen: string[] = []): boolean => { const on = next.get(n); return on !== undefined && !seen.includes(n) ? there(on, [...seen, n]) : tasks.has(n); };
  const real = ([, b]: [string, string]): boolean => there(key(b));
  const said: string[] = [], to = new Map<string, string>(), last = new Map<string, number>();
  for (const n of [...tasks, ...next.keys()]) { const [p, i] = n.split('.') as [string, string]; last.set(p, Math.max(last.get(p) ?? 0, Number(i))); }
  for (const t of plans.flatMap((p) => p.tasks)) {
    const k = key(t.id), now = next.get(k), [p] = k.split('.') as [string];
    if (now === undefined || !there(now, [k])) continue;
    last.set(p, (last.get(p) as number) + 1);
    to.set(k, `${t.id.split('.')[0]}.${last.get(p)}`);
    said.push(`the new task ${t.id} is task ${to.get(k)} now: ${t.id} was the number of what is task ${known.find(([a]) => key(a) === k)?.[1]}`);
  }
  const { moved, words } = renamer(to), whole = (p: OnePlan): OnePlan => {
    const on = ON.exec(p.objective), kept = on === null || !has.has(Number(on[1])) ? [] : pairs(on[2] as string).map(swap).filter(real);
    // the sentences of a cut speak of the old numbers: they are taken out before the new ones go in
    const cut: string[] = [], hold = (s: string): string => (s === '' ? '' : `\u0000${cut.push(s) - 1}\u0000`);
    const rest = (on === null ? p.objective : p.objective.slice(on[0].length))
      .replace(TOLD, (m, id: string, ps: string, into: string) => { const ns = pairs(ps).filter(real); return hold(ns.length === 0 ? '' : ns.length === pairs(ps).length ? m : `${m.startsWith(' ') ? ' ' : ''}Of plan ${id}, ${ns.map(([a, b]) => `${a} (now ${b})`).join(', ')} stand${ns.length > 1 ? '' : 's'} in plan ${into}: "plan ${id}" means that one too.`); })
      .replace(WHERE, (m, a: string, b: string) => { const all = zip(a, b), ns = all.filter(real); return hold(ns.length === all.length ? m : ns.length === 0 ? '' : `${m.startsWith(' ') ? ' ' : ''}Where ${or(ns.map(([x]) => x))} stands here alone and means a task, read task ${or(ns.map(([, x]) => x))}.`); })
      .replace(GOES, (m, into: string) => (has.has(Number(into)) ? m : ''));
    const head = kept.length === 0 ? '' : `This plan goes on from plan ${on?.[1]}, which is built before it: ${kept.map(([a, b]) => `${b} was its task ${a}`).join(', ')}. `;
    const title = p.title.replace(FROM, (m, id: string) => (has.has(Number(id)) ? m : ''));
    const n = texts({ ...p, objective: rest, title }, words) as OnePlan;
    return { ...n, objective: head + n.objective.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => cut[Number(i)] as string), tasks: n.tasks.map((t) => ({ ...t, id: moved(t.id) })) };
  };
  const out = parts.map((d): PlanData => ({ ...aside(d, words, moved), plans: d.plans.map(whole) }));
  return JSON.stringify(out.map((d) => [d.plans, d.risks])) === JSON.stringify(parts.map((d) => [d.plans, d.risks])) ? { parts, said: [] } : { parts: out, said };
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
      cuts.push({ plan: long.id, into: t.into, tasks: t.tasks, words: was, now: t.two, left: t.left });
      took = true;
      break;
    }
    if (!took) whole.push({ plan: long.id, why });
  }
}
