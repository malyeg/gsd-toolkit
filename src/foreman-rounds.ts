// src/foreman-rounds.ts — the plan review of a phase in groups, made by gsdt-foreman: one round after the other, each waiting outside the
// worktree until all are good, then the file in one piece. Which rounds are wanted and whether one counts says only groupReview
// (src/group-review.ts). docs/plan-foreman-groups.md. Tests: tests/ts/p22-foreman.test.ts, tests/node/foreman-groups.test.ts.
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { git, isFile, lf } from './common.ts';
import { reviewPrompt } from './foreman-review.ts';
import { answers, ENDS, groupReview, readLine, readPlans, readRounds, roundMark, ROUND_END } from './group-review.ts';
import type { GroupReview, RoundText } from './group-review.ts';
import { GROUPS_SUFFIX } from './plan-groups.ts';
import { LEDGER_SUFFIX } from './planner.ts';
import { reviewRoot } from './review-recovery.ts';

/** A round that Codex ended: its name as groupReview asks for it (`group 1, round 2 of 2`, `seams`), the line that says which plans it read, its words, when. */
export type MadeRound = { label: string; mark: string; body: string; at: number };
export const partOf = (label: string): string => label.replace(/, round [12] of 2$/, '');
/** 0 = a round that stands alone; 1 or 2 = one of two that may not see each other */
export const nthOf = (label: string): number => Number(/, round ([12]) of 2$/.exec(label)?.[1] ?? 0);
const read = (f: string): string => (isFile(f) ? lf(readFileSync(f, 'utf8')) : '');
/** a heading of the reviewer that looks like one of a round, or like the table that a session puts at the end (`## … checked`), would cut its answer in two; so would our own end line */
const tame = (body: string): string => lf(body).trim().replace(new RegExp(ENDS, 'gm'), '').replace(/^## (?=.*? Review \((?:group \d+|seams)(?:, round [12] of 2)?\)[ \t]*$|.*\bchecked\b)/gim, '### ');
const roundText = (who: string, r: MadeRound): string => `## ${who} Review (${r.label})\n\n${r.mark}\n\n${tame(r.body).trim()}\n\n${ROUND_END}\n`;

// ── what a round is asked ───────────────────────────────────────────────────

const form = (plans: string[], seams: boolean): string => `### The form of your answer

${seams ? 'Begin your answer with one line for each of these plans that you have read to its end' : 'The first line under the `##` heading of a plan, when you have read that plan to its end'}, alone on its line and exactly so:
${plans.map((f) => `- \`${readLine(f)}\``).join('\n')}
A plan that you have not read to its end: leave its line out and say why. Never write the line for a plan that you only saw a part of.

Write each concern as its own line that begins with its severity: \`- **HIGH**: what is wrong, path:line, the smallest change\`. ${seams ? 'With nothing to say, write the line "No findings."' : 'A plan with nothing to say gets its own line "No findings."'}
A risk stands alone on its line, with no word more: \`Risk: HIGH\`. Why it is so stands in the line below it.
End with your last finding: no closing line that says what comes next, or who acts.`;
/** `together` = all plans in one text (plansInOne), '' = the reviewer opens the files */
export function roundPrompt(repo: string, pd: string, n: string, P: string, label: string, together = ''): string {
  const part = partOf(label), groups = groupReview(pd, P)?.groups ?? [], g = groups.find((x) => part === `group ${x.nr}`), all = groups.flatMap((x) => x.plans);
  const split = `### How the phase is split (${P}${GROUPS_SUFFIX})\n\n${read(`${pd}/${P}${GROUPS_SUFFIX}`).trim()}\n`;
  // what was answered before is for who may see it: one of two first rounds reads nothing of an earlier review
  const before = nthOf(label) === 0 && isFile(`${pd}/${P}${LEDGER_SUFFIX}`) ? `\n\n${P}${LEDGER_SUFFIX} beside the plans says how the findings of earlier reviews were answered: one that was turned down there is not new.` : '';
  const alone = nthOf(label) === 0 ? '' : ` Git does not work here and ${P}-REVIEWS.md is shut: leave both, the plans and the code are all you need.`;
  if (g !== undefined) return reviewPrompt(repo, pd, n, P, { plans: g.plans, about: `${split}\nOnly group ${g.nr} is reviewed here; what another group does is no gap.${alone}${before}\n\n${form(g.plans, false)}` });
  const plans = together !== '' ? `### All plans\n\n${together}` : `### All plans\n\nOpen each of these files, all of them, before you say anything:\n${all.map((f) => `- ${f}`).join('\n')}`;
  return reviewPrompt(repo, pd, n, P, { plans: [], about: `${split}\n${plans}\n\nOnly where the groups meet is reviewed here: each group has a review of its own. Hold beside each other what one plan makes and another one uses, calls, changes or explains: names, fields, order, who may, what is kept, what a test of one expects and another one changes. What one plan does wrong by itself is not for here.${before}\n\n${form(all, true)}` });
}

// ── where a round waits ─────────────────────────────────────────────────────

/** the code as it stands, committed or not; of the planning files a round gets what it needs in its question, and they change between two rounds */
function codeNow(repo: string): string {
  const h = createHash('sha256'), not = ['--', '.', ':(exclude,top).planning'];
  h.update(git(repo, ['ls-tree', 'HEAD']).stdout.split('\n').filter((l) => !l.endsWith('\t.planning')).join('\n'));
  h.update(git(repo, ['diff', '--binary', 'HEAD', ...not]).stdout);
  for (const f of git(repo, ['ls-files', '-z', '--others', '--exclude-standard', ...not]).stdout.split('\0')) if (f !== '' && isFile(`${repo}/${f}`)) h.update(`\0${f}\0`).update(readFileSync(`${repo}/${f}`));
  return h.digest('hex');
}
/** by all that it was given to read: what was asked with other words, plans or requirements, or about other code, is another round */
const rootOf = (repo: string, label: string, prompt: string): string => `${reviewRoot(repo)}/rounds-${createHash('sha256').update(JSON.stringify([label, prompt, codeNow(repo)])).digest('hex').slice(0, 24)}`;
/** a folder for this round, outside the worktree; `report.md` in it = Codex ended and said something */
export function roundRun(repo: string, label: string, mark: string, prompt: string): string {
  const root = rootOf(repo, label, prompt);
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const run = mkdtempSync(`${root}/run-`);
  writeFileSync(`${run}/prompt.md`, prompt, { mode: 0o600 });
  writeFileSync(`${run}/round.json`, JSON.stringify({ label, mark }), { mode: 0o600 });
  return run;
}
export function madeRounds(repo: string, label: string, prompt: string): MadeRound[] {
  const root = rootOf(repo, label, prompt);
  let runs: string[];
  try { runs = readdirSync(root); } catch { return []; }
  return runs.filter((x) => isFile(`${root}/${x}/report.md`)).map((x) => ({ label, mark: (JSON.parse(readFileSync(`${root}/${x}/round.json`, 'utf8')) as { mark: string }).mark, body: read(`${root}/${x}/report.md`), at: statSync(`${root}/${x}/report.md`).mtimeMs }));
}

// ── whether it counts, and the file ─────────────────────────────────────────

const UNSAID = 'it does not say', MUTE = 'it says neither a finding nor "No findings."';
/** the reviewer did not say that it saw all: another try may, but when it does not either, the owner has to know */
export const unsaid = (why: string): boolean => why.includes(`: ${UNSAID} "Read in full`) || why.includes(`: ${MUTE} for `);
/** Why it is no review ('' = it is one): not of the plans as they are now, a failure in its words, a plan of its group without a section, or one (in the seams: any plan of the phase) of which it does not say
    that it was read, or that has neither a finding nor "No findings." of its own. Only a round that the foreman asked for in that form is held to it. */
export function roundFault(pd: string, P: string, who: string, r: MadeRound): string {
  const part = partOf(r.label);
  if (r.mark !== roundMark(pd, P, part)) return 'the plans changed while it was made';
  const said = groupReview(pd, P, roundText(who, r)), x = said?.rounds.find((y) => y.part === part), plans = said?.groups.find((g) => part === `group ${g.nr}`)?.plans ?? [];
  if (x?.state === 'failed') return x.why;
  const sections = new Map(tame(r.body).split(/^## /m).slice(1).flatMap((y): [string, string][] => { const [head = '', ...rest] = y.split('\n'); return rest.join('').trim() === '' ? [] : [[head.trimEnd(), rest.join('\n')]]; }));
  const ids = plans.map((f) => f.slice(0, -'-PLAN.md'.length)), none = ids.filter((id) => !sections.has(id));
  if (none.length > 0) return `it has no section for ${none.join(', ')}`;
  const told = readPlans(r.body), not = (part === 'seams' ? said?.groups.flatMap((g) => g.plans) ?? [] : plans).filter((f) => !told.has(f));
  if (not.length > 0) return `${UNSAID} ${not.map((f) => `"${readLine(f)}"`).join(', ')}`;
  const mute = part === 'seams' ? (answers(r.body) ? [] : ['where the groups meet']) : ids.filter((id) => !answers(sections.get(id) as string));
  return mute.length === 0 ? '' : `${MUTE} for ${mute.join(', ')}`;
}

/** of the file only what is good stays: a round that is asked for again goes, and the other one of two stays */
function stays(was: GroupReview, r: RoundText): boolean {
  const x = was.rounds.find((y) => y.part === r.part), asks = x?.asks ?? [];
  return x?.state === 'good' || (asks.length > 0 && asks.every((a) => nthOf(a) > 0 && nthOf(a) !== (r.nth || 1)));
}

/** the title that this code writes: no word of anybody */
const OURS = /^# Cross-AI Plan Review — Phase \S+, by group[ \t]*\n*/m;
/**
 * The next round to make, or (null) none, and then the whole file. Before that there is no text: half a review never stands in the phase.
 * Of two that were made under one name the later good one counts. `old` = the review that is there: what stands in it outside the rounds stays, and
 * its front matter. `used` = the made rounds that are in it.
 */
export function roundsSoFar(pd: string, P: string, who: string, made: MadeRound[], old = read(`${pd}/${P}-REVIEWS.md`)): { next: string | null; text: string; used: MadeRound[] } {
  const was = groupReview(pd, P, old);
  if (was === null) throw new Error(`phase ${P} is not planned in groups`);
  // a good review is never written anew, not even to tidy it: whatever this code cannot place would be lost
  if (was.rounds.every((r) => r.state === 'good')) return { next: null, text: old, used: [] };
  const parts = readRounds(old), kept = parts.filter((r) => r.part !== '' && stays(was, r)).map((r) => ({ from: r as RoundText | null, part: r.part, nth: r.nth, text: `## ${r.head}\n\n${r.mark === '' ? '' : `Plans read: ${r.mark}\n\n`}${r.text.trim()}\n\n${ROUND_END}\n` }));
  const asked = was.rounds.flatMap((r) => r.asks), fresh = new Map<string, MadeRound>();
  for (const r of [...made].sort((a, b) => a.at - b.at)) if (asked.includes(r.label) && roundFault(pd, P, who, r) === '') fresh.set(r.label, r);
  const all = [...kept, ...[...fresh.values()].map((r) => ({ from: null, part: partOf(r.label), nth: nthOf(r.label), text: roundText(who, r) }))];
  const order = was.rounds.map((r) => r.part);
  // what the owner wrote below a round goes with that round, also when it is made anew
  const last = parts.length > 1 && parts.at(-1)?.part === '' ? parts.length - 1 : -1, own = parts.flatMap((x, i) => (x.part === '' && i > 0 && i !== last ? [{ of: parts[i - 1] as RoundText, text: x.text.trim() }] : []));
  const at = (o: { of: RoundText }): (typeof all)[number] | undefined => all.find((x) => x.from === o.of) ?? all.find((x) => x.part === o.of.part && x.nth === o.of.nth);
  const below = (x: (typeof all)[number]): string[] => own.filter((o) => at(o) === x).map((o) => o.text), lost = own.filter((o) => at(o) === undefined).map((o) => o.text);
  all.sort((a, b) => order.indexOf(a.part) - order.indexOf(b.part) || a.nth - b.nth);
  // what somebody wrote outside the rounds, and who reviewed before: word for word, where it stood
  const before = (parts[0]?.part === '' ? parts[0].text : '').replace(OURS, '').trim(), after = [...lost, last < 0 ? '' : (parts[last] as RoundText).text.trim()].filter((x) => x !== '').join('\n\n');
  const top = /^---\n([\s\S]*?)\n---\n/.exec(old)?.[1]?.split('\n') ?? [], named = top.map((l) => /^reviewers:[ \t]*\[(.*)\][ \t]*$/.exec(l)?.[1]).find((x) => x !== undefined), other = named === undefined && top.some((l) => /^reviewers:/.test(l));
  const reviewers = [...new Set([...(named ?? '').split(',').map((x) => x.trim()).filter((x) => x !== ''), who.toLowerCase()])];
  const head = [`phase: ${JSON.stringify(P)}`, ...(other ? [] : [`reviewers: [${reviewers.join(', ')}]`]), ...top.filter((l) => !/^phase:/.test(l) && (other || !/^reviewers:/.test(l)))];
  const text = `---\n${head.join('\n')}\n---\n\n# Cross-AI Plan Review — Phase ${P}, by group\n\n${before === '' ? '' : `${before}\n\n`}${all.map((x) => [x.text, ...below(x).map((o) => `${o}\n`)].join('\n')).join('\n')}${after === '' ? '' : `\n${after}\n`}`;
  const now = groupReview(pd, P, text) as GroupReview, next = now.rounds.flatMap((r) => r.asks)[0] ?? null;
  return { next, text: next === null && now.rounds.every((r) => r.state === 'good') ? text : '', used: [...fresh.values()] };
}

/** The line of the list before the merge for a plan review without a finding. An open fault of a plan may still have paid a check job or a planner: a replan that only notes the review costs 0. */
export const nothingFound = (n: number, jobs: { kind: string; cost: number | null }[]): string =>
  `The plan review found nothing, in each of its ${n} parts${jobs.some((r) => r.kind === 'prepare' || (r.kind === 'replan' && r.cost !== 0)) ? '' : ': no job checked that, and no planner was asked'}.`;
