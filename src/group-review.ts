// src/group-review.ts — THE reader of the plan review of a phase in groups: what each round (a group, and the seams) is
// worth, and what was found in it. The review gate (reviewsProblem: gsdt-flow-next and the guard), the proof of the
// phase (gsdt-list) and the replan (gsdt-plan) ask only here. What it does not know for sure is missing.
// docs/plan-big-phases.md, step 2. Tests: tests/ts/p21-planner.test.ts.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { GAP_USAGE_LIMIT_RE, git, isPlan, lf, phaseFileNames, REVIEW_SIGNED_OUT, reviewHasLoginPrompt } from './common.ts'; // import cycle: call-time only
import { GROUPS_SUFFIX, readGroups } from './plan-groups.ts';
import type { Group } from './plan-groups.ts';
import { checkedTables, flat, LEDGER_SUFFIX, readable, reviewRead, saysNothing, severityLines } from './planner.ts'; // import cycle too: call-time only
import type { Finding, ReviewRead } from './planner.ts';
import { matchingSummaries } from './roadmap.ts';

const ROUND = /^## (\S.*? Review \((group \d+|seams)\))[ \t]*(?:\n|$)/i, ROUNDS = /^(?=## \S.*? Review \((?:group \d+|seams)\)[ \t]*$)/im;
/** the first line under the heading of a round */
const MARK = /^\s*Plans read:[ \t]*`?([^\n`]*?)`?[ \t]*(?:\n|$)/i;

// ── the text ────────────────────────────────────────────────────────────────

/** One part of the text: a round, or ('') what stands before the first one and in a table after the last one. */
export type RoundText = {
  /** `group 2`, `seams` or '' */
  part: string; head: string; text: string;
  /** which plans it read, as `gsdt-flow-next` printed it for its first line (`Plans read: …`); '' = it does not say */
  mark: string;
  /** the text with the table of checked findings after it: what a failure is looked for in */
  whole: string;
  findings: Finding[];
  /** all of it once more, when it says more than its findings */
  dark: Finding[];
};

/** The parts of a review by group, in the order of the text. The findings are numbered through it, after them what is dark. */
export function readRounds(text: string): RoundText[] {
  const out: RoundText[] = lf(text).replace(/^---\n[\s\S]*?\n---\n/, '').split(ROUNDS).map((s) => {
    const [first, head, part] = ROUND.exec(s) ?? ['', 'the part before the first round', ''], said = s.slice(first.length), own = part === '' ? null : MARK.exec(said);
    // the mark is our own line, no word of the reviewer
    const words = said.slice(own?.[0].length ?? 0).trimEnd();
    return { part: (part as string).toLowerCase(), head: head as string, text: words, mark: /^[0-9a-f]{12}$/.exec(own?.[1] ?? '')?.[0] ?? '', whole: words, findings: [], dark: [] };
  });
  // the table a session makes at the end when it checked the findings may be about all rounds, or about the last one only
  const last = out.at(-1) as RoundText;
  if (last.part !== '') last.text = last.text.replace(/^## [^\n]*\bchecked\b[^\n]*\n(?:(?!## )[^\n]*(?:\n|$))*/gim, (s) => {
    if (rowsOf(s).length === 0) return s;
    out.push({ part: '', head: 'the table of checked findings', text: s, mark: '', whole: s, findings: [], dark: [] });
    return '';
  }).trimEnd();
  let n = 0;
  for (const p of out) Object.assign(p, told(p));
  for (const f of [...out.flatMap((p) => p.findings), ...out.flatMap((p) => p.dark)]) f.id = `F${++n}`;
  return out;
}

/** the words of a heading that only names a part of a report. Any other heading says something */
const NAMES = new Set('cross ai plan plans phase group groups where the meet review reviews overall agreed consensus summary strengths findings concerns issues problems suggestions risk risks assessment recommendation recommendations verdict low none checked against before replanning code revision conflicts and of for md'.split(' '));
const names = (head: string): boolean => /^\S+ review$/i.test(head) || head.toLowerCase().split(/\W+/).every((w) => w === '' || /\d/.test(w) || NAMES.has(w));
const LABEL = /^(?:[-+] )?((?:overall |agreed )?(?:summary|strengths?|findings?|concerns?|issues?|problems?|suggestions?|risks?(?: level| assessment)?))(?:\s*[:.—–]\s*|\s+-\s+|\s*$)(.*)$/i;
/** lines of a program, not of the reviewer: gsd-core asks for the first, and puts in the second */
const OURS = /^(?:-{3,}|READ-CHECK \S+: requirements=.*|> \[reviewed-without-[\w-]+\].*)$/;
/**
 * What a part says: its findings (the rows of a table with verdicts, the bullets and headings with a severity), and whether
 * more stands there. Nobody sorts these other words: what is not a finding, a "none", a low risk, or a summary or the strengths
 * by its heading is `more`, and then the planner gets the whole part (`dark`), these words first. So it does when a round never says "none".
 */
function told({ part, head: title, text: all }: RoundText): Pick<RoundText, 'findings' | 'dark'> {
  const rows: Finding[] = [];
  const text = all.replace(/<!-- gsd:[^\n]*?-->/g, '').replace(/(?:^[ \t]*\|[^\n]*(?:\n|$))+/gm, (t) => {
    const its = rowsOf(t);
    if (its.length === 0 || its.length !== t.trim().split('\n').length - 2) return t;
    rows.push(...its);
    return '\n';
  });
  const ls = text.split('\n'), found = severityLines(ls), more: string[] = [];
  let under = '', clear = false;
  for (const [i, raw] of ls.entries()) {
    const l = raw.replace(/[*_`]/g, '').trim();
    if (l === '' || OURS.test(l) || found.some((f) => i >= f.at && i < f.end && f.text.length < 3000)) continue;
    const head = /^#{1,6}\s+(.*)$/.exec(l)?.[1], [, name, after] = LABEL.exec(head ?? l) ?? [], said = after ?? head ?? l;
    // a bold line, or a bold word with a colon, begins something new too
    if (head !== undefined || name !== undefined || /^\s*\*\*[^*]+(?::\*\*|\*\*:|\*\*\s*$)/.test(raw)) under = (head ?? name ?? '').toLowerCase();
    if (/^# /.test(l) && ls.slice(0, i).every((x) => x.trim() === '')) continue; // the title of the report
    if (said === '' || (after === undefined && head !== undefined && names(head))) continue;
    if (saysNothing(`# Findings\n${said}`)) {
      clear ||= saysNothing(said) || /finding|concern|issue|problem/.test(under);
      under = '';
      continue;
    }
    const summary = /^(?:overall |agreed )?(?:summary|strengths?)$/.test(under), low = /risk/.test(under) && (/\blow$/.test(under) || /^low\b(?!\s*(?:to|or|[-–—/])\s*(?:medium|high))/i.test(said));
    if ((head !== undefined && after === undefined) || !(summary || low)) more.push(l);
  }
  const findings = [...found.map((f) => ({ id: '', severity: f.severity, text: f.text })), ...rows];
  return { findings, dark: more.length > 0 || (part !== '' && findings.length === 0 && !clear) ? [{ id: '', severity: '', text: flat(`${more.join('\n')} (this stands in ${title} and has no number of its own; the whole part: ${all})`) }] : [] };
}
const rowsOf = (s: string): Finding[] => (checkedTables(s).length > 0 ? readable(s) : []);

/** reviewRead for a phase in groups: for who counts the findings and their answers. */
export function roundsRead(text: string): ReviewRead {
  const all = readRounds(text), findings = all.flatMap((p) => p.findings), unread = all.filter((p) => p.dark.length > 0 && p.findings.length === 0).map((p) => p.head);
  if (all.length === 1 && all[0]?.part === '') return reviewRead(text); // from before the groups
  return { state: findings.length > 0 ? 'findings' : unread.length > 0 ? 'unread' : 'nothing', findings, unread };
}

const BROKE = /failed or returned empty|returned empty content/i, QUOTED = /`[^`]*`|"[^"]*"|“[^”]*”|«[^»]*»|(?<!\w)'[^']*'(?!\w)/g;
/** The line without what it quotes. Only a sentence quotes: three words of its own, and no line of a program. */
function unquoted(l: string): string {
  const own = l.replace(QUOTED, ' ');
  return (own.match(/[\p{L}\d]+/gu) ?? []).length < 3 || /[{}]|\berror:|\bstderr\b/i.test(own) ? l : own;
}
/** Why this round is no review ('' = it is one). The words of a failure count wherever they stand, however long it is. */
function failure(r: RoundText): string {
  // what stands under a line and a heading of its own, or in a consensus, is no longer the answer to this round
  const lead = r.whole.split(/^(?:---[ \t]*\n\s*(?=## (?!(?:plan )?\d))|## consensus)/im)[0] as string;
  if (!lead.split('\n').some((l) => l.trim() !== '' && !/^#+ /.test(l) && !/^---\s*$/.test(l))) return 'is empty';
  if (reviewHasLoginPrompt(r.whole)) return `— ${REVIEW_SIGNED_OUT}`;
  const broke = (words: RegExp): boolean => r.whole.split('\n').some((l) => words.test(unquoted(l)));
  return broke(GAP_USAGE_LIMIT_RE) ? '— usage limit hit' : broke(BROKE) ? '— reviewer failed' : '';
}

// ── the phase ───────────────────────────────────────────────────────────────

/** `old`: the plans of the round changed after it, and not by the replan that folded the review in */
export type RoundState = 'good' | 'failed' | 'missing' | 'old';
export type Round = { part: string; state: RoundState; /** what is wrong, in words */ why: string; findings: Finding[]; dark: Finding[] };
export type GroupReview = {
  groups: Group[];
  /** a plan of the phase was built: nobody is sent back to the review any more */
  begun: boolean;
  /** one for each group, then the seams */
  rounds: Round[];
  /** what stands in no round of this phase: before the first one, in a table at the end, under a group that is not there */
  outside: { findings: Finding[]; dark: Finding[] };
  /** why nobody can say which plans a round is about */
  odd: string[];
};

const read = (f: string): string => { try { return lf(readFileSync(f, 'utf8')); } catch { return ''; } };

/** null = the phase was not planned in groups. */
export function groupReview(pd: string, P: string): GroupReview | null {
  const { groups, problems } = readGroups(read(`${pd}/${P}${GROUPS_SUFFIX}`));
  if (groups.every((g) => g.plans.length === 0)) return null;
  const names = phaseFileNames(pd), plans = names.filter((f) => isPlan(P, f));
  // only the result of a plan of this phase: a file that is left over from another one says nothing
  const begun = matchingSummaries(plans, names).length > 0;
  const odd = [...problems, ...groups.filter((g) => g.plans.length === 0).map((g) => `group ${g.nr} names no plans`),
    ...plans.filter((f) => groups.filter((g) => g.plans.includes(f)).length !== 1).map((f) => `${f} is not in the plans: line of exactly one group`)].map((x) => `${P}${GROUPS_SUFFIX}: ${x}`);
  const text = read(`${pd}/${P}-REVIEWS.md`), all = readRounds(text), since = begun ? () => false : changedSince(pd, P);
  const round = (part: string): Round => {
    const mine = all.filter((r) => r.part === part), bad = mine.find((r) => failure(r) !== '');
    const [state, why]: [RoundState, string] = mine.length === 0 ? ['missing', ''] : bad !== undefined ? ['failed', `${bad.head} ${failure(bad)}`] : mine.some((r) => since(r)) ? ['old', ''] : ['good', ''];
    return { part, state, why, findings: mine.flatMap((r) => r.findings), dark: mine.flatMap((r) => r.dark) };
  };
  const rounds = [...groups.map((g) => round(`group ${g.nr}`)), round('seams')], rest = all.filter((r) => !rounds.some((x) => x.part === r.part));
  return { groups, begun, odd, rounds, outside: { findings: rest.flatMap((r) => r.findings), dark: rest.flatMap((r) => r.dark) } };
}

/** Why this review does not count, in words; null = every round is good. */
export function roundsProblem(r: GroupReview): string | null {
  const of = (s: RoundState): Round[] => r.rounds.filter((x) => x.state === s), names = (xs: Round[]): string => xs.map((x) => x.part).join(', ');
  const failed = of('failed').map((x) => x.why), out = failed.filter((x) => x.endsWith(REVIEW_SIGNED_OUT));
  const said = [
    ...failed.filter((x) => !out.includes(x)),
    ...(of('missing').length > 0 ? [`${names(of('missing'))}: not reviewed yet`] : []),
    ...(of('old').length > 0 ? [`${names(of('old'))}: the plans changed after the review, and not by gsdt-plan --replan: take that part out and review it again`] : []),
    ...r.odd, ...out, // who is signed out is told last: the flow looks for it at the end
  ];
  return said.length === 0 ? null : said.join('; ');
}

/** A file of the phase in a commit; '' = as it is in the folder now. Each is read once. */
function filesAt(pd: string): (rev: string, f: string) => string {
  const memo = new Map<string, string>();
  return (rev, f) => {
    const k = `${rev}:${f}`;
    if (!memo.has(k)) memo.set(k, rev === '' ? read(`${pd}/${f}`) : lf(git(pd, ['show', `${rev}:./${f}`]).stdout));
    return memo.get(k) as string;
  };
}
/** What a round reads, as one text: the entry of its group (what it is asked for, and which plans are its own) and these plans. */
function whatItReads(at: (rev: string, f: string) => string, P: string, part: string): (rev: string) => string {
  return (rev) => {
    const mine = readGroups(at(rev, `${P}${GROUPS_SUFFIX}`)).groups.filter((g) => part === 'seams' || part === `group ${g.nr}`);
    return JSON.stringify([mine, mine.flatMap((g) => g.plans).map((f) => at(rev, f))]);
  };
}
const markOf = (what: string): string => createHash('sha256').update(what).digest('hex').slice(0, 12);
/** The line that says which plans a round reads, for the first line under its heading. The program prints it before the review: nobody works it out by hand. */
export const roundMark = (pd: string, P: string, part: string): string => `Plans read: ${markOf(whatItReads(filesAt(pd), P, part)(''))}`;

/**
 * Did the plans of a round change after it? Two things tell what they were then. Its mark, when it has one: the newest state
 * of the plans with that mark is the one it read. Else git, by content: the round was made in the oldest commit from which on
 * its text is the same. From there on each change is looked at. A replan changes the plans too, and must not send anybody
 * back: gsdt-plan writes a line for each review it folds in (`### Round 1 — <commit>`) into <P>-PLAN-LEDGER.md, in the same
 * commit as the plans. A commit that changes plans and adds no line with the commit of the review that stood there is
 * somebody's hand. So is what is not committed.
 */
function changedSince(pd: string, P: string): (r: RoundText) => boolean {
  const at = filesAt(pd), log = (...a: string[]): string[] => git(pd, ['log', '--topo-order', '--format=%H', ...a]).stdout.split('\n').filter(Boolean);
  const plansIn = (range: string): string[] => log(range, '--', `${P}${GROUPS_SUFFIX}`, `${P}-*-PLAN.md`);
  let versions: string[] | null = null, states: string[] | null = null;
  const after = new Map<string, string[]>();
  const madeIn = (r: RoundText): string => {
    versions ??= log('--', `${P}-REVIEWS.md`);
    let made = '';
    for (const v of versions) {
      if (!readRounds(at(v, `${P}-REVIEWS.md`)).some((x) => x.head === r.head && x.text === r.text)) break;
      made = v;
    }
    return made;
  };
  const folded = (rev: string): boolean => {
    const its = `${P}-REVIEWS.md`, review = at(`${rev}^`, its);
    const lines = (r: string): number => [...at(r, `${P}${LEDGER_SUFFIX}`).matchAll(/^### Round \d+ — ([0-9a-f]{7,40})$/gm)].filter((m) => at(m[1] as string, its) === review).length;
    return review !== '' && lines(rev) > lines(`${rev}^`);
  };
  return (r) => {
    const print = whatItReads(at, P, r.part);
    if (r.mark !== '' && markOf(print('')) === r.mark) return false;
    const seen = r.mark === '' ? undefined : (states ??= plansIn('HEAD')).find((c) => markOf(print(c)) === r.mark), made = seen ?? madeIn(r);
    // no commit has this round yet: it was just written. But it names plans that are nowhere, though git has the plans: not sure
    if (made === '') return r.mark !== '' && (states ?? []).length > 0;
    if (!after.has(made)) after.set(made, plansIn(`${made}..HEAD`).reverse());
    let was = print(made);
    for (const rev of [...after.get(made) as string[], '']) {
      const now = print(rev);
      if (now !== was && (rev === '' || !folded(rev))) return true;
      was = now;
    }
    return false;
  };
}
