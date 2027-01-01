// src/foreman-rounds.ts — the plan review of a phase in groups, made by gsdt-foreman: one round after the other, each waiting outside the
// worktree until all are good, then the file in one piece. Which rounds are wanted and whether one counts says only groupReview
// (src/group-review.ts). docs/plan-foreman-groups.md. Tests: tests/ts/p22-foreman.test.ts.
import { readFileSync } from 'node:fs';
import { isFile, lf } from './common.ts';
import { groupReview, readRounds, roundMark } from './group-review.ts';
import type { GroupReview, RoundText } from './group-review.ts';

/** A round that Codex ended: its name as groupReview asks for it (`group 1, round 2 of 2`, `seams`), the line that says which plans it read, its words, when. */
export type MadeRound = { label: string; mark: string; body: string; at: number };
export const partOf = (label: string): string => label.replace(/, round [12] of 2$/, '');
const nthOf = (label: string): number => Number(/, round ([12]) of 2$/.exec(label)?.[1] ?? 0);
/** a heading of the reviewer that looks like one of a round would cut its answer in two */
const tame = (body: string): string => lf(body).trim().replace(/^## (?=.*? Review \((?:group \d+|seams)(?:, round [12] of 2)?\)[ \t]*$)/gim, '### ');
const roundText = (who: string, r: MadeRound): string => `## ${who} Review (${r.label})\n\n${r.mark}\n\n${tame(r.body)}\n`;

/** Is it a review at all? Of the plans as they are now, no failure in its words, and each plan of its group has a section. */
function counts(pd: string, P: string, who: string, r: MadeRound): boolean {
  const part = partOf(r.label);
  if (r.mark !== roundMark(pd, P, part)) return false;
  const said = groupReview(pd, P, roundText(who, r)), plans = said?.groups.find((g) => part === `group ${g.nr}`)?.plans ?? [];
  const sections = new Set(tame(r.body).split(/^## /m).slice(1).flatMap((x) => { const [head = '', ...rest] = x.split('\n'); return rest.join('').trim() === '' ? [] : [head.trimEnd()]; }));
  return said?.rounds.find((x) => x.part === part)?.state !== 'failed' && plans.every((f) => sections.has(f.slice(0, -'-PLAN.md'.length)));
}

/** of the file only what is good stays: a round that is asked for again goes, and the other one of two stays */
function stays(was: GroupReview, r: RoundText): boolean {
  const x = was.rounds.find((y) => y.part === r.part), asks = x?.asks ?? [];
  return x?.state === 'good' || (asks.length > 0 && asks.every((a) => nthOf(a) > 0 && nthOf(a) !== (r.nth || 1)));
}

/**
 * The next round to make, or (null) none, and then the whole file. Before that there is no text: half a review never stands in the phase.
 * Of two that were made under one name the later good one counts.
 */
export function roundsSoFar(pd: string, P: string, who: string, made: MadeRound[]): { next: string | null; text: string } {
  const file = `${pd}/${P}-REVIEWS.md`, old = isFile(file) ? lf(readFileSync(file, 'utf8')) : '', was = groupReview(pd, P, old);
  if (was === null) throw new Error(`phase ${P} is not planned in groups`);
  const kept = readRounds(old).filter((r) => r.part !== '' && stays(was, r)).map((r) => ({ part: r.part, nth: r.nth, text: `## ${r.head}\n\n${r.mark === '' ? '' : `Plans read: ${r.mark}\n\n`}${r.text.trim()}\n` }));
  const asked = was.rounds.flatMap((r) => r.asks), fresh = new Map<string, MadeRound>();
  for (const r of [...made].sort((a, b) => a.at - b.at)) if (asked.includes(r.label) && counts(pd, P, who, r)) fresh.set(r.label, r);
  const all = [...kept, ...[...fresh.values()].map((r) => ({ part: partOf(r.label), nth: nthOf(r.label), text: roundText(who, r) }))];
  const order = was.rounds.map((r) => r.part);
  all.sort((a, b) => order.indexOf(a.part) - order.indexOf(b.part) || a.nth - b.nth);
  const text = `---\nphase: ${JSON.stringify(P)}\nreviewers: [${who.toLowerCase()}]\n---\n\n# Cross-AI Plan Review — Phase ${P}, by group\n\n${all.map((x) => x.text).join('\n')}`;
  const now = groupReview(pd, P, text) as GroupReview, next = now.rounds.flatMap((r) => r.asks)[0] ?? null;
  return { next, text: next === null && now.rounds.every((r) => r.state === 'good') ? text : '' };
}
