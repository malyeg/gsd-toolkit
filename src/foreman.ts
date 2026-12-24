// src/foreman.ts — what gsdt-foreman decides, as functions without side effects. gsdt-flow-next is the only one
// that knows the order: the step comes from there, never from here. docs/plan-foreman-part1.md.
// Tests: tests/ts/p22-foreman.test.ts.

/** a try that left step, note and phase files as they were, and all tries of one step */
import type { Answer, Question } from './questions.ts';

export const LIMITS = { same: 3, tries: 8 };

export type Facts = {
  /** from gsdt-flow-next */
  step: string;
  /** hash of the review the owner has to have seen; '' = there is none */
  review: string;
  /** the questions about exactly this review are saved */
  asked: boolean;
  /** and all of them are answered */
  answered: boolean;
  /** the review was folded in by hand before the foreman first ran on this phase */
  handBefore: boolean;
  /** tries in a row that changed nothing; tries of this step */
  same: number; tries: number;
  /** the last try says a tool was refused, and it changed nothing */
  blocked?: boolean;
};
export type Next = { do: 'review' | 'prepare' | 'wait' | 'job' | 'stuck' | 'stop'; why: string };

export function decide(f: Facts): Next {
  if (!['review', 'replan', 'execute'].includes(f.step)) return { do: 'stop', why: f.step === 'done' ? 'nothing is left' : `the next step is ${f.step || 'not known'}: not one the foreman does yet` };
  const needsYes = f.step === 'replan' || (f.step === 'execute' && !f.handBefore);
  if (needsYes && f.review === '') return { do: 'stop', why: 'there is no review the owner could have answered' };
  if (needsYes && !f.answered && f.asked) return { do: 'wait', why: 'the owner has not answered yet' };
  if (f.blocked === true) return { do: 'stuck', why: 'the job was refused something it needs, and another try would be too' };
  if (f.same >= LIMITS.same) return { do: 'stuck', why: `${f.same} tries changed nothing` };
  if (f.tries >= LIMITS.tries) return { do: 'stuck', why: `${f.tries} tries of ${f.step}` };
  if (needsYes && !f.answered) return { do: 'prepare', why: 'the findings are checked and the questions written' };
  return f.step === 'review' ? { do: 'review', why: 'no review of these plans yet' } : { do: 'job', why: '' };
}

/** The owner's answers for gsdt-plan, finding by finding: `--decline` leaves one out, `--owner` says how. */
export function planWords(told: { q: Question; a: Answer | null }[]): string[] {
  const out = new Map<string, string[]>();
  for (const { q, a } of told) {
    if (a === null) continue;
    const o = q.options[a.choice - 1];
    for (const id of q.findings ?? []) {
      if (!/^F\d+$/.test(id)) continue;
      const no = o?.leaves_out?.includes(id) === true;
      out.set(id, [no ? '--decline' : '--owner', `${id}: ${no || o === undefined ? a.words : `${o.label}: ${o.effect}`}`.replace(/\s+/g, ' ')]);
    }
  }
  return [...out.values()].flat();
}

/** How gsdt-plan ended, as a job says it. 3 = the plans are written, and the step is open still. */
export function planEnd(code: number | null, text: string, record: unknown, now = Date.now()): { result: string; said: string; until: number; cost: number | null; tokens: number | null } {
  const t = (record as { totals?: { cost_usd?: unknown; tokens?: Record<string, unknown> } | null } | null)?.totals;
  const tokens = Object.values(t?.tokens ?? {});
  return {
    result: code === 0 ? 'moved_on' : code === 3 ? 'blocked' : 'failed', said: text.trim().slice(-1500),
    until: code !== 0 && /hit your .*limit|usage limit/i.test(text) ? now + 15 * 60_000 : 0,
    cost: typeof t?.cost_usd === 'number' ? t.cost_usd : null, tokens: tokens.length > 0 && tokens.every((x) => typeof x === 'number') ? (tokens as number[]).reduce((s, x) => s + x, 0) : null,
  };
}
