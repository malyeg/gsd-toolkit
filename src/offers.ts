// The size of a choice that adds or changes work: the owner reads it beside the choice. What is done and how long it takes
// is a guess of the job that asks; which checks may run again, and how long they took, code knows (againOf in
// src/foreman-run.ts). Nothing here stops or repeats a job: no size is "not known". Tests: tests/node/offers.test.ts.
import { leaveKey } from './foreman-leave.ts';
import type { Ask, Option } from './questions.ts';

/** `checks`: those that ran already and may run again, `ms` of the last time (null = nobody knows); `yes`: what the owner said yes to */
export type Again = { checks: { name: string; ms: number | null }[]; yes: string };

const line = (t: string): string => { const x = t.replace(/[\x00-\x1f\x7f]+\s*/g, ' ').replace(/ {2,}/g, ' ').trim().replace(/\.$/, ''); return x.length > 180 ? `${x.slice(0, 179)}…` : x; };
const mins = (ms: number): string => `${Math.max(1, Math.round(ms / 60_000))} min`;
/** Does this choice add work? The job says so; and beside a "leave it", or as one more round of repairs, it does in any case. */
const offers = (o: Option, q: Ask): boolean => leaveKey(o.records) === '' && (line(o.work ?? '') !== '' || o.records === 'repair_round' || o.mends !== undefined || (o.records === undefined && q.options.some((x) => leaveKey(x.records) !== '')));
const workLine = (o: Option): string => {
  const work = line(o.work ?? ''), n = o.minutes ?? 0, long = Number.isFinite(n) && n >= 1 ? `About ${Math.round(n)} min (${o.took === true ? 'as last time' : 'a guess'}).` : '';
  return work === '' ? (long === '' ? 'The work and how long it takes: not known.' : `The work: ${long.charAt(0).toLowerCase()}${long.slice(1)}`) : `The work: ${work}. ${long === '' ? 'How long: not known.' : long}`;
};
export function againLines(a: Again): string[] {
  const known = a.checks.filter((x) => x.ms !== null), sum = known.reduce((t, x) => t + (x.ms ?? 0), 0);
  const time = known.length === 0 ? 'how long is not known' : `${known.length < a.checks.length ? 'at least ' : ''}${mins(sum)}${a.checks.length > 1 ? ' together' : ''} last time`;
  return [...(a.checks.length === 0 ? [] : [`May run again after it: ${a.checks.map((x) => x.name).join(', ')} (${time}).`]), ...(a.yes === '' ? [] : [`You may be asked for your yes to ${a.yes} again.`])];
}
/** The question with these lines: under the one choice that adds work, or once under all when there are several. No such choice: as it was. */
export function sized(q: Ask, again: Again): Ask {
  const own = q.options.filter((o) => offers(o, q));
  if (own.length === 0) return q;
  const more = againLines(again), one = own.length === 1;
  return { ...q, options: q.options.map((o) => (own.includes(o) ? { ...o, size: [workLine(o), ...(one ? more : [])] } : o)), ...(one || more.length === 0 ? {} : { again: more.map((x, i) => (i === 0 && x.startsWith('May') ? `Each choice with work: m${x.slice(1)}` : x)) }) };
}
