// src/foreman-level.ts — brave or careful: how many questions gsdt-foreman may answer itself. Pure functions, so that each rule can be
// tried alone and replayed on saved questions. docs/plan-fewer-questions.md §4. Tests: tests/ts/p22-foreman.test.ts.
import { lf } from './common.ts';
import type { Ask } from './questions.ts';

export type Level = 'brave' | 'careful';
/** the five fixed lines of the requirements sheet, as the job of `approve` writes them */
export const CLASSES = ['Payments', 'Sign-in or rights', 'Private data', 'Deleting or moving stored data', 'Messages to real people'] as const;
export type Class = (typeof CLASSES)[number];
/** the severity of a finding that stands for a review nobody could read */
export const UNREAD = 'UNREAD';
export type Leveled = { level: Level; why: string; /** the classes the owner knew as yes at their yes */ known: Class[] };

/** brave only when each of the five lines is there once, says `no` and why, and nothing of the owner calls the phase important */
export function levelOf(sheet: string): Leveled {
  const [above = '', ...below] = lf(sheet).split(/^## Your answers[ \t]*$/m);
  const known: Class[] = [], why: string[] = [];
  for (const name of CLASSES) {
    // any other word about the class counts as a second line: numbered, bold, in a table, in the middle of a sentence
    const said = new RegExp(`${name}[^\\p{L}\\p{N}\\n]*(yes|no)\\b`, 'iu');
    const lines = above.split('\n').filter((l) => l.replace(/^[\s>*_-]+/, '').toLowerCase().startsWith(name.toLowerCase()) || said.test(l));
    const read = lines.map((l) => new RegExp(`^${name}: (yes|no) — (\\S.*?)\\s*$`).exec(l));
    if (read.some((m) => m?.[1] === 'yes')) known.push(name);
    if (lines.length !== 1) why.push(lines.length === 0 ? `no line for ${name}` : `${lines.length} lines for ${name}`);
    else if (read[0] === null) why.push(`the line for ${name} is not in the form`);
    else if (read[0]?.[1] === 'yes') why.push(`${name}: yes — ${read[0][2]}`);
    else if (/^[^\p{L}\p{N}]*(but|yes|not sure|unsure|maybe)\b/iu.test(read[0]?.[2] ?? '')) why.push(`the line for ${name} is not a clear no: ${read[0]?.[2]}`);
  }
  if (/\b(important|careful|critical)\b/i.test(below.join('\n').split(/^## /m)[0] ?? '')) why.push('your answers on the sheet call the phase important');
  return why.length === 0 ? { level: 'brave', why: 'all five lines of the sheet say no', known } : { level: 'careful', why: why.join('; '), known };
}

/** the five lines as the job wrote them, for the owner's eyes: code reads their form, not their truth */
export const fiveLines = (sheet: string): string[] => (lf(sheet).split(/^## Your answers[ \t]*$/m)[0] ?? '').split('\n').filter((l) => CLASSES.some((c) => l.startsWith(`${c}: `)));
/** The requirements changed after the owner's yes: the five lines speak of what was before, so they make nothing brave. Never up by itself. */
export function levelAfterChange(before: Leveled, sheet: string): Leveled {
  const now = levelOf(sheet);
  return before.level === 'careful' ? before : now.level === 'careful' ? now : { level: 'careful', why: 'the requirements changed after the five lines were written', known: now.known };
}

/** what `gsdt-reqs approve` wrote; no line, or one that is not clear, is careful */
export function approvalLevel(approval: string): Leveled {
  const t = lf(approval), lines = t.match(/^level:.*$/gm) ?? [];
  const known = (/^known: (.*)$/m.exec(t)?.[1] ?? '').split(', ').filter((x): x is Class => (CLASSES as readonly string[]).includes(x));
  const m = lines.length === 1 ? /^level: (brave|careful) — (.*)$/.exec(lines[0] as string) : null;
  return m === null ? { level: 'careful', why: 'the yes to the requirements says no level', known } : { level: m[1] as Level, why: m[2] as string, known };
}

// short on purpose: a path says little, and a hit only makes the foreman ask more
const DANGER: [Class, RegExp][] = [
  ['Deleting or moving stored data', /(^|\/)(migrations?|migrate|prisma|drizzle|alembic)\/|\.sql$|(^|[/._-])(db|database)\.(?!md)[a-z]+$|(^|\/)(schema|migrations?)\.(?!md)[a-z]+$|(^|\/)server\/(.*\/)?store\.(?!md)[a-z]+$/i],
  ['Payments', /(^|[/._-])(payments?|billing|checkout|stripe|paypal)([/._-]|$)/i],
  ['Sign-in or rights', /(^|[/._-])(auth|login|logout|signin|sign[_-]in|signup|sessions?|passwords?|permissions?|roles?|rbac)([/._-]|$)/i],
];
/** the first path of a class that the owner did not know as yes */
export function dangerIn(files: string[], known: string[]): { cls: Class; file: string } | null {
  for (const file of files.filter((f) => !f.startsWith('.planning/'))) {
    const words = file.replace(/([a-z0-9])([A-Z])/g, '$1-$2'); // LoginForm is login too
    for (const [cls, re] of DANGER) if (!known.includes(cls) && (re.test(file) || re.test(words))) return { cls, file };
  }
  return null;
}
/** the files a PLAN.md names in its frontmatter */
export function plannedFiles(plan: string): string[] {
  const front = /^---\n([\s\S]*?)\n---/.exec(lf(plan))?.[1] ?? '';
  return [...front.matchAll(/^files_(?:modified|deleted):[ \t]*(\[.*\]|(?:\n[ \t]*-.*)*)/gm)]
    .flatMap((m) => (m[1] as string).replace(/^\[|\]$/g, '').split(/,|\n/))
    .map((x) => x.replace(/^[ \t]*-/, '').trim().replace(/^["']|["']$/g, '')).filter((x) => x !== '');
}

// ── one stop at the end ─────────────────────────────────────────────────────
// jobs write "Yes, keep it: the list updates to match the file"; a yes to a part of it is no plain one
const plainYes = (label: string): boolean => /^(yes|agreed|i agree)\b/i.test(label.trim()) && !/\b(but|except|without|only|leave|not|some|part(ly)?)\b/i.test(label);
/** After the build, the yes to the changed words and the yes to the screens are one question when nothing else stands between: the job asks
    that one thing, does not advise against a plain yes to it, and the pictures are ready to be asked about (`gate`, `review`: as for ui-approve). `open` =
    questions the owner has not answered; `fresh` = only new points of the sheet are to be asked. */
export function joinsScreens(f: { built: boolean; asks: Ask[]; open: number; gate: string; review: string; fresh: number }): boolean {
  const q = f.asks[0], yes = q?.options.filter((o) => o.records === 'screens_agreed') ?? [];
  return f.built && f.asks.length === 1 && f.open === 0 && f.gate === 'ui-approve' && f.review === '' && f.fresh === 0 && yes.length === 1
    && yes[0]?.also === undefined && plainYes(yes[0]?.label ?? '') && q !== undefined && (q.recommended === 0 || q.options[q.recommended - 1] === yes[0]) && q.options.every((o) => o === yes[0] || o.records === undefined);
}

// ── routine findings (brave) ────────────────────────────────────────────────
/** what the job of `prepare` says about one finding of the plan review */
export type Verdict = { finding: string; verdict: 'real' | 'partly' | 'wrong'; reason: string; /** the mend adds something nobody asked for */ adds: boolean; /** what was agreed, a screen or its words, money, stored data, law or privacy */ changes: boolean; sure: boolean };
export type Route = 'ask' | 'mend' | 'later' | 'skip';
/** by the finding's own severity, never by the job's word; one that cannot be read counts as serious */
export const serious = (severity: string): boolean => !/^(medium|low)$/i.test(severity);
/** ask = the owner, as ever. Whatever is missing or odd in a verdict asks. */
export function findingRoute(v: unknown, bad: boolean): Route {
  const x = (typeof v === 'object' && v !== null ? v : {}) as Partial<Verdict>;
  if (!['real', 'partly', 'wrong'].includes(x.verdict ?? '') || typeof x.reason !== 'string' || x.reason.trim() === '' || x.sure !== true || x.changes !== false || typeof x.adds !== 'boolean') return 'ask';
  if (x.verdict === 'wrong') return 'skip';
  if (!x.adds) return 'mend';
  // a mend that adds scope waits for the end, but not one of a serious finding: after the build it costs far more
  return x.verdict === 'partly' && !bad ? 'later' : 'ask';
}
/** one finding the foreman settled: what, by which rule, why, and the question as it would have been asked */
export type Decided = { id: string; route: Exclude<Route, 'ask'>; reason: string; question: Ask; /** the planner said the finding the foreman mends is wrong: nothing was done */ planner?: string };
/** a job's words must never read as the owner's where code looks for those (`owner: …`) */
export const notOwner = (t: string): string => t.replace(/\s+/g, ' ').replace(/\b(owner\s*):/gi, '$1 -').trim();
const leaves = (o: Ask['options'][number] | undefined, id: string): boolean => o?.leaves_out?.includes(id) === true;
/** the job's own question has to offer what the foreman would do, else nobody could undo it */
const offers = (q: Ask, id: string, route: Route): boolean => (route === 'mend' ? q.options[q.recommended - 1] !== undefined && !leaves(q.options[q.recommended - 1], id) : q.options.some((o) => leaves(o, id)));
/** Each question is asked whole, or settled whole: one of its findings that needs the owner keeps all of them with it. */
export function sortFindings(asks: Ask[], verdicts: unknown[], severities: Record<string, string>): { ask: Ask[]; decided: Decided[] } {
  const ask: Ask[] = [], decided: Decided[] = [];
  for (const q of asks) {
    const all = (q.findings ?? []).map((id): Decided | null => {
      const v = verdicts.filter((x) => (x as Partial<Verdict> | null)?.finding === id);
      const route = v.length === 1 && severities[id] !== UNREAD && q.options.every((o) => o.records === undefined) ? findingRoute(v[0], serious(severities[id] ?? '')) : 'ask';
      return route === 'ask' || !offers(q, id, route) ? null : { id, route, reason: notOwner((v[0] as Verdict).reason), question: q };
    });
    if (all.length === 0 || all.includes(null)) ask.push(q);
    else decided.push(...(all as Decided[]));
  }
  // only questions about no finding are left: the owner's words to them would have no finding to go to the planner with
  if (ask.length > 0 && ask.every((q) => (q.findings ?? []).length === 0)) return { ask: asks, decided: [] };
  return { ask, decided };
}
/** what the foreman did, in words for the planner, the job and the owner */
export function didWords(d: Decided): string {
  if (d.planner !== undefined) return `the foreman said to mend it, but the plan says it is wrong and changes nothing for it: ${notOwner(d.planner)}`;
  const o = d.question.options[d.question.recommended - 1];
  if (d.route === 'mend') return `mend it: ${notOwner(`${o?.label} (${o?.effect})`)}; ${d.reason}`;
  return d.route === 'later' ? `not mended now, it adds what nobody asked for; ${d.reason}` : `wrong, nothing changes; ${d.reason}`;
}

/** The points to be mended that the planner's own answers in the findings file call wrong: id → its words. */
export const plannerNo = (items: Pick<Decided, 'id' | 'route'>[], answers: { id: string; verdict: string; words: string }[]): Record<string, string> =>
  Object.fromEntries(items.flatMap((d) => answers.filter((a) => d.route === 'mend' && a.id === d.id && a.verdict === 'wrong').map((a) => [d.id, a.words])));

// ── the way back ────────────────────────────────────────────────────────────
/** Is this choice what was done already? Own words (0) never are. */
export function keptAsIs(d: Pick<Decided, 'id' | 'route' | 'question'>, choice: number): boolean {
  const o = d.question.options[choice - 1];
  if (o === undefined) return false;
  return d.route === 'mend' ? choice === d.question.recommended && !leaves(o, d.id) : leaves(o, d.id);
}

/** What `gsdt-plan --findings` prints, read by line. A finding's own words may hold a line that looks like another: an id read
    twice keeps its first name, and nobody knows its severity (it counts as serious). */
export function listedFindings(out: string): { names: Record<string, string>; severity: Record<string, string> } {
  const all = [...out.matchAll(/^(F\d+)(?: \((\w+)\))?: (.*)$/gm)];
  const names: Record<string, string> = {}, severity: Record<string, string> = {};
  for (const [, id = '', said = '', name = ''] of all) {
    severity[id] = id in names ? '' : said;
    names[id] ??= name;
  }
  return { names, severity };
}
