// src/last-look.ts — the look at all plans of a phase in groups, once, right before the build: two fresh readers with every word of the
// plans. Its result stands in <P>-LAST-LOOK.md. That file is what "once" means: only a phase that is planned anew loses it.
// docs/plan-big-phases.md. Tests: tests/ts/p26-last-look.test.ts.
import { readdirSync, readFileSync } from 'node:fs';
import { isFile, plansHash } from './common.ts';
import { GROUPS_SUFFIX, readGroups } from './plan-groups.ts';
import type { OnePlan, PlanData, PlanTask } from './planner.ts';

export const LAST_LOOK_SUFFIX = '-LAST-LOOK.md';
/** skipped: the plans are not kept as data on this computer, so nobody could look and mend. It holds nothing up, and the proof says it */
export type Looked = 'done' | 'part' | 'skipped';
/** none: this phase has no such look; missing: nobody looked; part: it was cut off and can go on; ask: it is over, and the
    owner has to decide about a screen; done */
export type LastLook = { state: 'none' | 'missing' | 'part' | 'ask' | 'done'; /** a plan is another one since the look: no gate, one line */ byHand: boolean };

/** gsdt-plan --add where it cannot; gsdt-foreman reads it: another try with the same answer would end the same way */
export const NOT_ADDED = 'is not added';
/** did the readers hold all of it to the end? '' = yes. No gate, but it is never shown as passed */
export type Unsure = '' | 'not known' | 'not looked at';
type Head = { look: '' | Looked; plans: string; unsure: Unsure };
const headOf = (file: string): Head => lookHead(readFileSync(file, 'utf8'));
export function lookHead(text: string): Head {
  const head = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? '';
  const look = /^look: (done|part|skipped)\s*$/m.exec(head)?.[1], plans = /^plans: ([0-9a-f]{64})\s*$/m.exec(head)?.[1];
  // a file that does not say it is no pass
  const whole = /^whole: (yes|not looked at|not known)\s*$/m.exec(head)?.[1] ?? 'not known', unsure = (whole === 'yes' ? '' : whole) as Unsure;
  return look === undefined || plans === undefined ? { look: '', plans: '', unsure } : { look: look as Looked, plans, unsure };
}

/** For the proof of the phase, before and after the build: look '' = nobody looked to the end; `old` = the plans are others since. */
export function lastLookSaid(pd: string, P: string): { look: '' | Looked; unsure: Unsure; old: boolean } {
  const file = `${pd}/${P}${LAST_LOOK_SUFFIX}`;
  if (!isFile(file)) return { look: '', unsure: '', old: false };
  const { look, plans, unsure } = headOf(file);
  return { look, unsure, old: plans !== plansHash(pd, P) };
}
/** why a look was skipped */
export const NOT_KEPT = 'the plans are not kept as data on this computer (planned or changed by hand, or elsewhere)';
/** what is said of a look that did not hold all of it */
export const unsureWords = (u: Unsure): string => (u === '' ? '' : u === 'not known' ? 'whether the readers held all plans to the end is not known: the log of a session could not be read' : 'the plans were not looked at as a whole: a reader gave no answer that can be used, its memory was cut down on the way, or a rule stayed without an answer');

/** A phase planned in two groups or more, also when it is built. */
export function hasLastLook(pd: string, P: string): boolean {
  const file = `${pd}/${P}${GROUPS_SUFFIX}`;
  return isFile(file) && readGroups(readFileSync(file, 'utf8')).groups.filter((g) => g.plans.length > 0).length >= 2;
}

/** Is it asked for? Only before the build: when a plan ran it is too late. */
export function lastLook(pd: string, P: string): LastLook {
  const is = (state: LastLook['state'], byHand = false): LastLook => ({ state, byHand });
  if (!hasLastLook(pd, P)) return is('none');
  if (readdirSync(pd).some((f) => f.startsWith(`${P}-`) && f.endsWith('-SUMMARY.md'))) return is('none');
  const file = `${pd}/${P}${LAST_LOOK_SUFFIX}`;
  if (!isFile(file)) return is('missing');
  const { look, plans } = headOf(file);
  if (look === '') return is('missing');
  const { left, broken } = lastLeft(pd, P);
  // it may be one that the owner has to decide
  if (broken.length > 0) return is('missing');
  if (look === 'done' && toAsk(left).length > 0) return is('ask');
  return is(look === 'part' ? 'part' : 'done', look === 'done' && plans !== plansHash(pd, P));
}

/** A serious finding that the last mend did not close. `test`: the test that is red while it is so; '' = no test can show it, and `hand` says what a person looks at. */
export type Left = { id: string; plan: string; /** '' = no task is named */ task: string; what: string; test: string; hand: string;
  /** only a change of an agreed screen mends it, so the owner decides: what a person loses, the smallest change; `owner` '' = not asked yet */
  screen?: { lost: string; change: string; owner: string } };
/** the ones that the owner has to decide before the build, all in one question */
export const toAsk = (left: Left[]): Left[] => left.filter((x) => x.screen !== undefined && x.screen.owner === '');
const one = (s: string): string => s.replace(/\s+/g, ' ').trim();

export function lastLookText(P: string, look: Looked, plans: string, left: Left[], unsure: Unsure = ''): string {
  const entry = (x: Left): string => `## ${x.id} — plan ${x.plan}${x.task === '' ? '' : `, task ${x.task}`}\n\nwhat: ${one(x.what)}\n${x.screen !== undefined ? `screen: ${one(x.screen.change)}\nlost: ${one(x.screen.lost)}\nowner: ${one(x.screen.owner) || 'not asked yet'}` : x.test === '' ? `by hand: ${one(x.hand)}` : `test: ${one(x.test)}`}\n`;
  const all = look === 'skipped' ? 'not looked at' : unsure === '' ? 'yes' : unsure, doubt = `Not proven: ${unsureWords(unsure)}. What was found counts; that nothing else is wrong is not known.\n`;
  return `---\nlook: ${look}\nplans: ${plans}\nwhole: ${all}\n---\n\n# Phase ${P}: the last look at all plans before the build\n\n${look === 'skipped' ? `Nobody looked: ${NOT_KEPT}.\n` : left.length === 0 ? (unsure === '' ? 'Nothing serious is left.\n' : doubt) : `${unsure === '' ? '' : `${doubt}\n`}Found and not mended. Each is a must-have of the plan it names: the build writes the test first, or a person checks it by hand. One with "screen:" is no duty of the build: only the owner changes an agreed screen.\n\n${left.map(entry).join('\n')}`}`;
}

/** What is left, read back. An entry that cannot be read is named: nobody may take it for closed. */
export function lastLeft(pd: string, P: string): { left: Left[]; broken: string[] } {
  const file = `${pd}/${P}${LAST_LOOK_SUFFIX}`, left: Left[] = [], broken: string[] = [];
  if (!isFile(file)) return { left, broken };
  for (const part of readFileSync(file, 'utf8').replace(/\r\n/g, '\n').split(/^## /m).slice(1)) {
    const head = /^(\S+) — plan (\S+?)(?:, task (\S+))?\s*$/.exec(part.split('\n')[0] as string), of = (k: string): string => new RegExp(`^${k}: *(\\S.*)$`, 'm').exec(part)?.[1]?.trim() ?? '';
    const [what, test, hand, change, lost, owner] = [of('what'), of('test'), of('by hand'), of('screen'), of('lost'), of('owner')];
    if (head === null || what === '' || [test, hand, change].filter((x) => x !== '').length !== 1 || (change !== '') !== (lost !== '') || (change !== '') !== (owner !== '')) broken.push(/^\S*/.exec(part)?.[0] || '?');
    else left.push({ id: head[1] as string, plan: head[2] as string, task: head[3] ?? '', what, test, hand, ...(change === '' ? {} : { screen: { lost, change, owner: owner === 'not asked yet' ? '' : owner } }) });
  }
  return { left, broken };
}

/** What the file still asks the owner, in whatever state it is: while there is any, nobody looks again, or the question would be gone. `broken` = the
    entries that cannot be read, when one of them may be such a question, or stands beside one. */
export function waiting(pd: string, P: string): { open: string[]; broken: string[] } {
  const { left, broken } = lastLeft(pd, P), open = toAsk(left).map((x) => x.id);
  const asks = broken.length > 0 && readFileSync(`${pd}/${P}${LAST_LOOK_SUFFIX}`, 'utf8').split(/^## /m).slice(1).some((x) => broken.includes(/^\S*/.exec(x)?.[0] || '?') && /^(screen|lost|owner):/m.test(x) && !/^owner: *as it is/m.test(x));
  return { open, broken: open.length > 0 || asks ? broken : [] };
}

/** Of the plans of a clash the one that is built last, by the waves: before it a test of all of them cannot be written. `waits` = those
    that nothing makes run before it yet (one wave is built side by side); circle = it cannot wait for them, for they wait for it. */
export function builtLast(d: PlanData, plans: number[]): { plan: string; waits: string[]; circle: boolean } | null {
  const its = d.plans.filter((p) => plans.includes(Number(p.id)));
  if (its.length === 0) return null;
  const last = its.reduce((a, b) => (b.wave >= a.wave ? b : a));
  const before = (p: OnePlan | undefined, seen = new Set<string>()): Set<string> => {
    for (const id of p?.depends_on ?? []) if (!seen.has(id)) { seen.add(id); before(d.plans.find((x) => x.id === id), seen); }
    return seen;
  };
  const have = before(last), waits = its.filter((p) => p !== last && !have.has(p.id));
  return { plan: last.id, waits: waits.map((p) => p.id), circle: waits.some((p) => before(p).has(last.id)) };
}

/** The plans with what is left as a duty of the build. By code, so that no model can word it away; the same one is written once. */
export function mustHaves(d: PlanData, left: Left[]): PlanData {
  const num = (id: string): string => id.split('.').map((x) => (/^\d+$/.test(x) ? String(Number(x)) : x)).join('.');
  const out = structuredClone(d), end = (s: string): string => s.replace(/[.\s]+$/, '');
  for (const x of left) {
    if (x.screen !== undefined) continue; // a builder never invents a screen that nobody agreed
    const plan = out.plans.find((p) => num(p.id) === num(x.plan)), tag = `last look ${x.id}`;
    const t: PlanTask | undefined = plan?.tasks.find((k) => num(k.id) === num(x.task)) ?? plan?.tasks[0];
    if (plan === undefined || t === undefined) throw new Error(`${x.id} of the last look names plan ${x.plan}, which has no task`);
    if (new RegExp(`${tag}(?!\\d)`).test(JSON.stringify(plan))) continue;
    if (x.test === '') {
      t.by_hand.push(`${end(one(x.what))} (${tag}): ${one(x.hand)}`);
      continue;
    }
    plan.truths.push(`This clash is gone: ${end(one(x.what))} (${tag})`);
    t.test_first = `First, before any other change: a test that ${end(one(x.test))}. It is red while this is so: ${end(one(x.what))}.${/^\s*none\b/i.test(t.test_first) ? '' : ` ${t.test_first}`}`;
    t.done.push(`The test of ${tag} was red first and is green now`);
  }
  return out;
}
