// src/plan-groups.ts — a phase that is too big for one run of gsdt-plan, planned in groups: <P>-GROUPS.md, read,
// written and checked; the question to Claude that makes it; when a phase needs it. docs/plan-big-phases.md, step 2.
// src/common.ts reads the file through here too (reviewsProblem), so this imports nothing but types.
// Tests: tests/ts/p21-planner.test.ts.
import type { Finding, Item, PlanData } from './planner.ts';

export const GROUPS_SUFFIX = '-GROUPS.md';
export type Group = {
  nr: number; title: string; delivers: string;
  /** the earlier groups whose work it uses */
  uses: number[];
  /** what it makes for later groups: names with their signature and file */
  creates: string[];
  /** the pages of the layout it changes */
  pages: string[];
  ids: string[];
  /** its plan files; empty until the whole phase is planned */
  plans: string[];
};
export const GROUP_MAX = { least: 2, most: 8 };

// ── when a phase needs groups: counted by code, before any AI runs ──────────

/**
 * From the 37 saved plans of gsdt-plan (22 to 58 ids each): the middle words of plan for one id (they go from 104 to
 * 314), the middle number of ids that one task proves (7.5 to 28.5), and what the first turn took (134 s and 5.9 s for
 * each id), so that the 20 minutes of one AI run are over at about 180 ids.
 */
const SEEN = { words: 169, ids: 15, start: 134, each: 5.9 };
/** The 180 is a line drawn far past what was measured: some room is left. It stays, whatever --timeout says. */
const IN_TIME = 150;
/** What fills one run, each in ids: the words of `plans` full plans (`words` each, 0 = no limit known), its time, its tasks. */
export const groupLimits = (words: number, plans: number, tasks: number): { words: number; time: number; tasks: number } =>
  ({ words: words > 0 ? Math.ceil((plans * words) / SEEN.words) : Infinity, time: IN_TIME, tasks: plans * tasks * SEEN.ids });
/** From this many ids on a phase is planned in groups: the lowest limit decides. */
export const groupsFrom = (words: number, plans: number, tasks: number): number => Math.min(...Object.values(groupLimits(words, plans, tasks)));
/** the ids whose first turn takes about this long */
export const idsIn = (minutes: number): number => Math.max(0, Math.floor((minutes * 60 - SEEN.start) / SEEN.each));

// ── the file ────────────────────────────────────────────────────────────────

const flat = (s: string): string => s.replace(/\s+/g, ' ').trim();
const commas = (s: string): string[] => s.split(',').map(flat).filter((x) => x !== '' && !/^(none|-|—)$/i.test(x));

export function renderGroups(P: string, title: string, groups: Group[], tail = ''): string {
  const one = (g: Group): string => [
    `## Group ${g.nr}: ${flat(g.title)}`, '',
    `delivers: ${flat(g.delivers)}`,
    `uses: ${g.uses.length > 0 ? g.uses.map((n) => `group ${n}`).join(', ') : 'none'}`,
    `pages: ${g.pages.join(', ') || 'none'}`,
    `ids: ${g.ids.join(', ')}`,
    `plans: ${g.plans.join(', ') || 'none yet'}`,
    'creates:', ...(g.creates.length > 0 ? g.creates.map((c) => `- ${flat(c)}`) : ['- nothing for a later group']),
  ].join('\n');
  return `# Phase ${P}: ${flat(title)}, planned in groups\n\nThe phase is too big for one plan run. gsdt-plan plans one group after the other, in this order; the build starts when all are planned.\nYou may change this file before its plans are made: each id in exactly one group, and a group uses only earlier ones. Leave \`plans:\` to gsdt-plan.\n\n${groups.map(one).join('\n\n')}\n${tail === '' ? '' : `\n${tail.trim()}\n`}`;
}

export type GroupsRead = { groups: Group[]; /** what cannot be read, in words */ problems: string[]; /** sections a person added after the groups */ tail: string };
/** The file read back. A hand edit that cannot be read is a problem, never a guess. */
export function readGroups(text: string): GroupsRead {
  const [, ...parts] = text.replace(/\r\n/g, '\n').split(/^(?=## )/m);
  const groups: Group[] = [], problems: string[] = [], tail: string[] = [];
  for (const p of parts) {
    const m = /^## Group\s+(\d+)\s*[:—–-]?\s*(.*)$/i.exec(p.split('\n')[0] as string);
    if (m === null) { tail.push(p.trimEnd()); continue; }
    const g: Group = { nr: Number(m[1]), title: flat(m[2] as string), delivers: '', uses: [], creates: [], pages: [], ids: [], plans: [] };
    const seen = new Set<string>();
    let on = '';
    for (const l of p.split('\n').slice(1)) {
      const k = /^\s*(delivers|uses|pages|ids|plans|creates)\s*:\s*(.*)$/i.exec(l), v = k?.[2] ?? '';
      if (k !== null) {
        on = (k[1] as string).toLowerCase();
        if (seen.has(on)) problems.push(`group ${g.nr}: "${on}:" is there twice`);
        seen.add(on);
        put(g, on, v);
      } else if (l.trim() !== '') put(g, on, on === 'creates' ? l.replace(/^\s*[-*]\s+/, '') : l); // a line that was broken in two
    }
    for (const n of ['delivers', 'ids']) if (!seen.has(n)) problems.push(`group ${g.nr}: there is no line "${n}:"`);
    groups.push(g);
  }
  if (groups.length === 0) problems.push('there is no "## Group 1: <title>"');
  return { groups, problems, tail: tail.join('\n\n') };
}
function put(g: Group, k: string, v: string): void {
  if (k === 'delivers') g.delivers = flat(`${g.delivers} ${v}`);
  else if (k === 'uses') g.uses.push(...[...v.matchAll(/\d+/g)].map((m) => Number(m[0])));
  else if (k === 'creates') { if (flat(v) !== '' && !/^(none|nothing for a later group)\.?$/i.test(flat(v))) g.creates.push(flat(v)); }
  else if (k === 'pages') g.pages.push(...commas(v));
  else if (k === 'ids') g.ids.push(...commas(v));
  else if (k === 'plans') g.plans.push(...commas(v).filter((x) => /-PLAN\.md$/.test(x)));
}

/** The groups that have plans. Empty = the phase was not planned in groups: no file, not planned yet, or planned by gsd-core. */
export const plannedGroups = (text: string): Group[] => readGroups(text).groups.filter((g) => g.plans.length > 0);

/** What is wrong with the groups, in words that say what to change; the same for Claude's and for a person's. */
export function checkGroups(gs: Group[], items: Pick<Item, 'id'>[], pages: string[]): string[] {
  const out: string[] = [];
  if (gs.length < GROUP_MAX.least || gs.length > GROUP_MAX.most) out.push(`${gs.length} groups: there must be ${GROUP_MAX.least} to ${GROUP_MAX.most}`);
  const at = new Map<string, number[]>();
  gs.forEach((g, i) => {
    const w = `group ${g.nr}`;
    if (g.nr !== i + 1) out.push(`${w} stands at place ${i + 1}: number the groups 1, 2, 3 … in the order they are built`);
    if (g.title === '' || g.delivers === '') out.push(`${w}: say in the title and in delivers what it brings`);
    if (g.ids.length === 0) out.push(`${w}: it has no id`);
    for (const n of g.uses) if (n >= g.nr || !gs.some((x) => x.nr === n)) out.push(`${w} uses group ${n}: only an earlier group can be used`);
      else if ((gs.find((x) => x.nr === n) as Group).creates.length === 0) out.push(`${w} uses group ${n}, but group ${n} creates nothing: name there what it makes for later groups`);
    for (const id of g.ids) at.set(id, [...(at.get(id) ?? []), g.nr]);
    for (const p of g.pages) if (!pages.includes(p)) out.push(`${w}: ${p} is no page of the layout${pages.length > 0 ? ` (${pages.join(', ')})` : ''}`);
  });
  for (const [id, ns] of at) {
    if (!items.some((i) => i.id === id)) out.push(`${id} (group ${ns.join(', ')}) is not one of the ids of this phase`);
    if (ns.length > 1) out.push(`${id} is in ${ns.length} places (group ${ns.join(', ')}): each id belongs to exactly one`);
  }
  for (const i of items) if (!at.has(i.id)) out.push(`${i.id} is in no group`);
  for (const p of pages) if (!gs.some((g) => g.pages.includes(p))) out.push(`page ${p} of the layout is in no group: name it in the group that changes it`);
  return out;
}

// ── the question to Claude ──────────────────────────────────────────────────

const S = { type: 'string' } as const;
const list = (description: string, items: unknown = S): object => ({ type: 'array', items, description });
const say = (description: string): object => ({ type: 'string', description });
const GROUP = { title: say('a few words'), delivers: say('what a user or caller can do after it, in one or two sentences'), uses: list('the numbers of the earlier groups whose work it uses', { type: 'integer' }), creates: list('what later groups use of it: names with their signature and the file'), pages: list('the pages of the layout it changes, exactly as given'), ids: list('the ids it proves') };
export const GROUPS_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['groups'],
  properties: { groups: list(`${GROUP_MAX.least} to ${GROUP_MAX.most} groups, in the order they are built`, { type: 'object', properties: GROUP, required: Object.keys(GROUP), additionalProperties: false }) },
};
/** Claude's answer as groups; what has another type is empty, and the checks say what is missing. */
export function groupsOf(data: unknown): Group[] {
  const xs = (data as { groups?: unknown } | null)?.groups;
  const texts = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x) => typeof x === 'string').map(flat).filter((x) => x !== '') : []);
  return (Array.isArray(xs) ? xs : []).map((x, i) => {
    const g = (x ?? {}) as Record<string, unknown>;
    // an id is kept on one line with commas between: one that holds a comma is no id of ours
    return { nr: i + 1, title: flat(String(g.title ?? '')), delivers: flat(String(g.delivers ?? '')), uses: Array.isArray(g.uses) ? [...new Set(g.uses.map(Number).filter((n) => Number.isInteger(n)))] : [], creates: texts(g.creates), pages: texts(g.pages), ids: texts(g.ids), plans: [] };
  });
}

const bullets = (xs: string[]): string => xs.map((x) => `- ${x}`).join('\n');
export function groupsPrompt(o: { n: string; title: string; read: string[]; roadmap: string; items: Item[]; pages: string[]; files: string }): string {
  return `Phase ${o.n} (${o.title}) of this software project is too big to be planned in one go. Split it into ${GROUP_MAX.least} to ${GROUP_MAX.most} groups. Each group is planned by itself later, in your order, and all are planned before anything is built. You plan nothing now: only read what you need to split well (Read, Grep, Glob).

Read first: ${o.read.join(', ')}.

The phase in the roadmap:
${o.roadmap}

How to split:
1. Along what belongs together in the code and for the user: one screen, one stored thing, one rule with all of its ids. Ids that one test would prove together stay together. An id of a screen or a stored thing goes to the group that changes it.
2. First what the others stand on. A group uses only earlier ones; \`creates\` names exactly what later groups will call, read or show, since they are planned as if it exists.
3. About 25 to 60 ids in a group is what one plan run does well.
4. Every id below in exactly one group.${o.pages.length > 0 ? ` Every page in the group or groups that change it: ${o.pages.join(', ')}.` : ''}

The ids:
${o.items.map((i) => `${i.id}${i.text === '' ? '' : `: ${i.text}`}`).join('\n')}

The files of the repo:
${o.files}
`;
}
export const groupsFixPrompt = (problems: string[]): string => `A program checked the groups. Fix these problems and return all groups again:\n\n${bullets(problems)}\n`;

// ── what a later group is told, and the plans put together ──────────────────

/** What the earlier groups make, for the planner and the readers of a later one: nothing of it is in the code yet. */
export function madeText(d: PlanData): string {
  return d.plans.map((p) => [`Plan ${p.id}: ${p.title}. ${flat(p.objective)}`, ...p.truths.map((t) => `  - true after it: ${t}`), ...p.tasks.flatMap((t) => [`  Task ${t.id}: ${t.name}`, ...t.files.map((f) => `    ${f.change} ${f.path}: ${f.what}`), ...(t.creates.length > 0 ? [`    makes: ${t.creates.join('; ')}`] : [])])].join('\n')).join('\n');
}

/** The plans of the groups as one (null = not planned yet), with the answers and the shape faults of the group `at`. */
export function joinParts(parts: (PlanData | null)[], at = -1): PlanData {
  const all = parts.filter((p) => p !== null), one = parts[at];
  const whole = (k: 'assumptions' | 'out_of_scope'): string[] => [...new Set(all.flatMap((p) => p[k]))];
  return {
    plans: all.flatMap((p) => p.plans), risks: all.flatMap((p) => p.risks), threats: all.flatMap((p) => p.threats), new_packages: all.flatMap((p) => p.new_packages),
    assumptions: whole('assumptions'), out_of_scope: whole('out_of_scope'), screen_changes: all.flatMap((p) => p.screen_changes ?? []),
    answers: at < 0 ? all.flatMap((p) => p.answers) : one?.answers ?? [], ...(one?.shape !== undefined ? { shape: one.shape } : {}),
  };
}
/** The parts again, with the plans as the whole has them: what waits for what goes across the groups. */
export function splitParts(whole: PlanData, parts: (PlanData | null)[]): (PlanData | null)[] {
  let from = 0;
  return parts.map((p) => (p === null ? null : { ...p, plans: whole.plans.slice(from, from += p.plans.length) }));
}

/** What the planner of one group has to know of the others. */
export function groupText(gs: Group[], at: number, parts: (PlanData | null)[]): string {
  const g = gs[at] as Group;
  const { before, after, first } = around(parts, at);
  return `This phase is too big for one plan run, so it is planned in ${gs.length} groups, one run for each, and built when all are planned. You plan group ${g.nr} only: ${g.title}. ${g.delivers}
The other groups, not yours: ${gs.filter((x) => x !== g).map((x) => `group ${x.nr}, ${x.title} (${x.delivers})`).join('; ')}. Leave their work to them.${g.creates.length > 0 ? `\nLater groups count on this from you:\n${bullets(g.creates)}` : ''}${before === '' ? '' : `\n\nPlanned already, and built before your group. It is NOT in the code yet: take it as if it is there, with these names and files, and do not make it again:\n${before}`}${after === '' ? '' : `\n\nPlanned too, and built after your group:\n${after}`}

Number your new plans from ${first} on (${first}, ${first + 1}, …; their tasks ${first}.1, ${first}.2, …) and your new risks from R${g.nr}01 on. A plan that uses or changes something of an earlier plan names that plan in depends_on; a file that an earlier plan creates is "modify" for you. The hard cases of a screen or a stored thing belong to the group that changes it: answer them for what your tasks change.`;
}
/** The same for a reader of that group's plans. */
export function groupNote(gs: Group[], at: number, parts: (PlanData | null)[]): string {
  const g = gs[at] as Group, { before, after } = around(parts, at);
  return `
This phase is planned in ${gs.length} groups. The plan above is group ${g.nr} only: ${g.title}. ${g.delivers} Its ids: ${g.ids.join(', ')}. What belongs to another group (${gs.filter((x) => x !== g).map((x) => `${x.nr}: ${x.title}`).join('; ')}) is no gap here.${before === '' ? '' : `\nBuilt before it and not in the code yet, so take it as if it is there; look whether this plan uses it as it will be:\n${before}`}${after === '' ? '' : `\nBuilt after it:\n${after}`}
`;
}
function around(parts: (PlanData | null)[], at: number): { before: string; after: string; first: number } {
  const text = (ps: (PlanData | null)[]): string => ps.filter((p) => p !== null).map(madeText).join('\n');
  return { before: text(parts.slice(0, at)), after: text(parts.slice(at + 1)), first: 1 + Math.max(0, ...parts.flatMap((p) => (p?.plans ?? []).map((x) => Number(x.id) || 0))) };
}

// ── a review of a phase in groups ───────────────────────────────────────────

/** the number of a phase, however it is written: 02.1 = 2.1, 12A = 12a */
const bare = (x: string): string => x.toLowerCase().replace(/^0+(?=\d)/, '');
const NR = String.raw`\d+[A-Za-z]?(?:[.-]\d+)*(?:-PLAN(?:\.md)?)?(?![\w])`, AND = String.raw`(?:\s*[,&/+]\s*(?:(?:and|or)\s+)?|\s+(?:and|or)\s+)`, TO = String.raw`(?:\s*(?:–|—|\.\.+)\s*|\s+(?:-|to|through|until)\s+)`;
/**
 * The groups that a text names, by a group, a plan or a task. `sure` is false when a name in it is none of this phase, or
 * can be read in two ways ("plans 02-03"). The number of the phase itself names nothing: "plan 02-01" of phase 02 is plan 01.
 */
export function named(text: string, gs: Group[]): { nrs: number[]; sure: boolean } {
  const plans = gs.flatMap((g) => g.plans.map((f) => { const m = /^(.+?)-(\d+)(?:-.*)?-PLAN\.md$/.exec(f); return { nr: g.nr, phase: m?.[1] ?? '', plan: Number(m?.[2] ?? -1) }; }));
  const mine = (x: string): boolean => plans.some((p) => bare(p.phase) === bare(x)), t = text.replace(/[`*"'“”]/g, ''), nrs = new Set<number>();
  let sure = true;
  const add = (nr: number | undefined): void => { if (nr === undefined) sure = false; else nrs.add(nr); };
  const plan = (n: string): void => add(plans.find((p) => p.plan === Number(n))?.nr);
  for (const m of t.matchAll(new RegExp(`\\b(group|plan|task)(s?)[\\s:#]*(${NR}(?:(?:${AND}|${TO})${NR})*)`, 'gi'))) {
    const kind = (m[1] as string).toLowerCase(), all = m[3] as string, ids = (all.match(new RegExp(NR, 'g')) ?? []).map((x) => x.replace(/-PLAN(\.md)?$/i, ''));
    if (new RegExp(TO).test(all)) sure = false;
    for (const x of ids) {
      const [, phase, nr] = /^(.+?)-(\d+)/.exec(x) ?? [];
      if (kind === 'group') add(gs.find((g) => String(g.nr) === x)?.nr);
      else if (phase !== undefined) { if (mine(phase) && !(m[2] !== '' && ids.length === 1)) plan(nr as string); else sure = false; }
      else if (kind === 'task') { if (/^\d+\.\d+$/.test(x)) plan(x.split('.')[0] as string); } // "task 2" alone is the second task of some plan
      else if (/^\d+$/.test(x)) plan(x);
      else sure = false;
    }
  }
  // the name of a plan without the word before it: as the files have it, so that lines 2-3 of a file are none
  for (const m of t.matchAll(/(?<![\w.:-])(?<!\blines?\s+)(\d+[A-Za-z]?(?:\.\d+)*)-(\d{2,})(?!\d|-\d{4})/g)) if (plans.some((p) => p.phase.toLowerCase() === (m[1] as string).toLowerCase())) plan(m[2] as string);
  return { nrs: gs.map((g) => g.nr).filter((n) => nrs.has(n)), sure };
}
/**
 * The group that answers a finding: the one whose round it stands in (`part`, `group 2`: src/group-review.ts); else, in the
 * look at the seams or a table for all, the one group that it names. [] = it names none, or more than one, and nobody
 * guesses: the owner is asked (--group).
 */
export function groupOfFinding(f: Finding, part: string, gs: Group[]): number[] {
  const nr = Number(/^group (\d+)$/.exec(part)?.[1] ?? 0), { nrs, sure } = named(f.text, gs);
  if (gs.some((g) => g.nr === nr)) return [nr];
  return sure && nrs.length === 1 ? nrs : [];
}
/**
 * What is left open gets a number that no review has, and keeps it: an answer to F4 of a review never lands on it. One run
 * and group 1 count from F101 on, a no of the owner from F201 on, so group 2 goes from F2001 on, group 3 from F3001 on.
 */
export function openId(id: string, group = 1): string {
  const n = Number(id.slice(1)), from = group === 1 ? 100 : 1000 * group;
  return n > from ? id : `F${from + n}`;
}
/**
 * The groups that answer a no to what the plans change in the agreed screens (`changed` = the plan files that change one).
 * The no is to all of these changes, so each such group gets it, or the one that its words name. [] = they name more than
 * one, or something that is not there: the owner is asked.
 */
export function groupsOfNo(f: Finding, gs: Group[], changed: string[]): number[] {
  const mine = gs.filter((g) => g.plans.some((p) => changed.includes(p))).map((g) => g.nr), from = mine.length > 0 ? mine : gs.map((g) => g.nr), { nrs, sure } = named(f.text, gs);
  if (!sure || nrs.length > 1) return [];
  return from.includes(nrs[0] as number) ? nrs : from;
}
/**
 * The group (its place in `parts`) that has to mend what the checks found: by the plan, the task or the risk that the
 * problem starts with. Of two plans that create one file it is the later one. -1 = no group alone.
 */
export function partOfProblem(x: string, P: string, parts: (PlanData | null)[]): number {
  const plan = (id: string): number => parts.findIndex((p) => p?.plans.some((y) => y.id === id) === true);
  const two = / is created by task (\d+)\.\S* and by task (\d+)\./.exec(x), risk = /^risk (\S+): /.exec(x)?.[1];
  if (two !== null) return Math.max(plan(two[1] as string), plan(two[2] as string));
  if (risk !== undefined) return parts.findIndex((p) => p?.risks.some((r) => r.id === risk) === true);
  return plan((x.startsWith(`${P}-`) ? /^(\d+)/.exec(x.slice(P.length + 1)) : /^(?:plan|task) (\d+)/.exec(x))?.[1] ?? '');
}
/** One answer for each finding: of a finding that went to several groups each of them gave one. */
export function oneAnswer(parts: PlanData[]): PlanData['answers'] {
  const all = parts.flatMap((p, i) => p.answers.map((a) => ({ nr: i + 1, a }))), of = (id: string): typeof all => all.filter((x) => x.a.finding === id);
  return [...new Set(all.map((x) => x.a.finding))].map((id) => {
    const its = of(id), first = (its.find((x) => x.a.real) ?? its[0] as (typeof all)[number]).a;
    return its.length === 1 ? first : { ...first, how: its.map((x) => `group ${x.nr}: ${x.a.how}`).join('; ') };
  });
}
