// src/group-review.ts — THE reader of the plan review of a phase in groups: what each round (a group, and the seams) is
// worth, and what was found in it. The review gate (reviewsProblem: gsdt-flow-next and the guard), the proof of the
// phase (gsdt-list) and the replan (gsdt-plan) ask only here. What it does not know for sure is missing.
// docs/plan-big-phases.md, step 2. Tests: tests/ts/p21-planner.test.ts.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { GAP_USAGE_LIMIT_RE, git, isPlan, lf, phaseFileNames, REVIEW_SIGNED_OUT, reviewHasLoginPrompt } from './common.ts'; // import cycle: call-time only
import { GROUPS_SUFFIX, readGroups } from './plan-groups.ts';
import type { Group } from './plan-groups.ts';
import { checkedTables, flat, LEDGER_SUFFIX, saysNothing, severities } from './planner.ts'; // import cycle too: call-time only
import type { Finding, ReviewRead } from './planner.ts';
import { matchingSummaries } from './roadmap.ts';

const ROUND = /^## (\S.*? Review \((group \d+|seams)\))[ \t]*$/i;
/** the first line under the heading of a round */
const MARK = /^(## [^\n]*\n)\s*Plans read:[ \t]*`?([^\n`]*?)`?[ \t]*(?:\n|$)/i;
/** Does this text hold a review by group? */
export const byGroup = (text: string): boolean => lf(text).split('\n').some((l) => ROUND.test(l));

// ── the text ────────────────────────────────────────────────────────────────

/** One part of the text: a round, or ('') what stands before the first one and in a table after the last one. */
export type RoundText = {
  /** `group 2`, `seams` or '' */
  part: string; head: string; text: string;
  /** which plans it read, as `gsdt-flow-next` printed it for its first line (`Plans read: …`); '' = it does not say */
  mark: string;
  findings: Finding[];
  /** what was found, but not in a form that can be told apart: the reviewer's words, whole */
  dark: Finding[];
};

/** The parts of a review by group, in the order of the text. The findings are numbered through it, after them what is dark. */
export function readRounds(text: string): RoundText[] {
  const body = lf(text).replace(/^---\n[\s\S]*?\n---\n/, ''), parts: (Pick<RoundText, 'part' | 'head' | 'mark'> & { secs: string[] })[] = [{ part: '', head: '', mark: '', secs: [] }];
  for (const s of body.split(/^(?=## )/m)) {
    const m = ROUND.exec(s.split('\n')[0] as string);
    if (m !== null) {
      // our own line, no word of the reviewer: it is no part of the text
      const own = MARK.exec(s);
      parts.push({ part: (m[2] as string).toLowerCase(), head: m[1] as string, mark: /^[0-9a-f]{12}$/.exec(own?.[2] ?? '')?.[0] ?? '', secs: [own === null ? s : `${own[1]}\n${s.slice(own[0].length)}`] });
    }
    else parts.at(-1)?.secs.push(s);
  }
  // the table a session makes at the end when it checked the findings. It may be about all rounds, or about the last one only:
  // so it takes the place of nothing, and a finding it repeats is not there twice
  const last = parts.at(-1) as (typeof parts)[number], from = last.part === '' ? -1 : last.secs.findIndex((s, i) => i > 0 && /^## .*\bchecked\b/i.test(s) && checkedTables(s).length > 0);
  const after = from < 0 ? '' : last.secs.splice(from).join('');
  const out = parts.map((p) => ({ part: p.part, head: p.head, mark: p.mark, text: p.secs.join('').trimEnd(), ...(p.part === '' && !p.secs.some((s) => /^## .* Review\b/i.test(s)) ? { findings: severities(p.secs.join('')), dark: [] } : readRound(p.secs, p.head)) }));
  if (after !== '') out.push({ part: '', head: 'the table of checked findings', mark: '', text: after, findings: addRows(out.flatMap((p) => p.findings), rowsOf(after)), dark: [] });
  let n = 0;
  for (const p of out) for (const f of p.findings) f.id = `F${++n}`;
  for (const p of out) for (const f of p.dark) f.id = `F${++n}`;
  return out;
}

const CONCERNS = /^(?:#{2,6}[ \t]+[^\n]*\b(?:findings?|concerns?|issues?|problems?)\b[^\n]*|\*\*[^*\n]{0,30}\b(?:findings?|concerns?|issues?|problems?)\b[^*\n]{0,15}\*\*:?[ \t]*)$/im;
/** One round. It has a section for each plan: what cannot be read in one of them is not hidden by what can be read in another. */
function readRound(secs: string[], head: string): { findings: Finding[]; dark: Finding[] } {
  const found = secs.map((s) => ({ s, own: severities(s), rows: rowsOf(s), nothing: saysNothing(s) }));
  const findings = found.flatMap((x) => x.own);
  findings.push(...addRows(findings, found.flatMap((x) => x.rows)));
  // a consensus is a summary of what stands above it
  const quiet = (x: (typeof found)[number]): boolean => x.own.length === 0 && x.rows.length === 0 && !x.nothing, said = found.filter((x) => !/^## consensus/i.test(x.s));
  // a heading of findings with words under it, and no finding among them
  const odd = said.filter((x) => quiet(x) && x.s.split(new RegExp(CONCERNS.source, 'gim')).slice(1).some((t) => (t.split(/^#/m)[0] as string).trim() !== ''));
  const dark = odd.length > 0 ? odd.map((x) => x.s) : said.every(quiet) && findings.length === 0 ? [secs.join('')] : [];
  return { findings, dark: dark.map((t) => ({ id: '', severity: '', text: `(the reviewer's words in ${head}, nothing in them can be told apart) ${flat(t)}` })) };
}
type Row = { finding: string; text: string; severity: string };
const rowsOf = (s: string): Row[] => checkedTables(s).flatMap((t) => t.rows.map((r) => ({
  finding: r[t.head.findIndex((h) => /^(finding|concern)s?$/i.test(h))] ?? '', text: r.filter((x) => x !== '').join(' — '),
  severity: /\b(BLOCKER|CRITICAL|HIGH|MEDIUM|LOW)\b/i.exec(r[t.head.findIndex((h) => /severity/i.test(h))] ?? '')?.[1]?.toUpperCase() ?? '',
})));
/** A row that repeats a finding word for word goes to it; the others are findings of their own, given back. One row speaks for one finding. */
function addRows(findings: Finding[], rows: Row[]): Finding[] {
  const plain = (s: string): string => flat(s.replace(/[*_`]/g, '')).toLowerCase(), taken = new Set<Finding>();
  return rows.flatMap((r) => {
    const a = plain(r.finding), f = findings.find((x) => !taken.has(x) && [[a, plain(x.text)], [plain(x.text), a]].some(([p, q]) => (p as string).length >= 12 && (q as string).includes(p as string)));
    if (f === undefined) return [{ id: '', severity: r.severity, text: r.text }];
    taken.add(f);
    f.text = `${f.text} (checked: ${r.text})`;
    return [];
  });
}

/** The same as reviewRead gives it for any review: for who counts the findings and their answers. */
export function roundsRead(text: string): ReviewRead {
  const all = readRounds(text), findings = all.flatMap((p) => p.findings), unread = all.filter((p) => p.dark.length > 0).map((p) => p.head);
  return { state: findings.length > 0 ? 'findings' : unread.length > 0 ? 'unread' : 'nothing', findings, unread };
}

const BROKE = /failed or returned empty|returned empty content/i;
const FINDING = /^\s*(?:(?:[-*]|\d+[.)])\s+|#{2,6}\s+(?:\d+[.)]\s*)?)[*_[(]*(?:BLOCKER|CRITICAL|HIGH|MEDIUM|LOW)\b[\])*_]*\s*[:—–-]*\s*|^\s*\|(?=.*\b(?:BLOCKER|CRITICAL|HIGH|MEDIUM|LOW)\b)/i;
/**
 * Does the reviewer only speak of a failure here, in the words of one ("the page never says `usage limit reached`")? Only when
 * both are sure: the words stand inside a sentence of the review, and the reviewer did not end there. That is: something
 * that can be read as a review comes after them, or they stand in quotes in a finding. A line that begins with them, or that
 * has the words of a program around it, is the failure itself, wherever it stands.
 */
function quotes(ls: string[], at: number, words: RegExp): boolean {
  const l = ls[at] as string, finding = FINDING.exec(l), said = l.slice(finding?.[0].length ?? 0).replace(/^[\s>*+-]+/, ''), hits = [...said.matchAll(new RegExp(words.source, 'gi'))];
  const rest = ls.slice(at + 1), more = rest.join('\n');
  const goesOn = severities(more).length > 0 || saysNothing(more) || rest.some((x, i) => /^#{2,6} .*\b(?:summary|strengths?|concerns?|findings?|issues?|suggestions?|risks?|assessment|verdict|overall|review)\b/i.test(x) && rest.slice(i + 1).some((y) => y.trim() !== '' && !/^#/.test(y)));
  return hits.length > 0 && hits.every((h) => {
    const before = said.slice(0, h.index), after = said.slice(h.index + h[0].length);
    if (finding !== null) return goesOn || (/(?:[`"“«]|(?:^|[\s(])['‘])[^`"“”«»]*$/.test(before) && /^[^`"“”«»]*?[`"”»'’]/.test(after));
    return goesOn && (before.match(/[\p{L}\d]+/gu) ?? []).length >= 3 && !/\b(?:errors?|stderr|stdout|exit(?:ed)?|status|retry(?:ing)?|diagnosis|exception|traceback|failed|codex|claude|you.ve)\b|[{}]/i.test(before);
  });
}
/** Why this round is no review ('' = it is one). The reviewer's words of a failure count wherever they stand, however long it is; only a quote of them is none. */
function failure(r: RoundText): string {
  const [, ...ls] = (r.text.split(/^## consensus/im)[0] as string).split('\n');
  // what stands under a line and a heading of its own is no longer the answer to this round
  const lead = ls.join('\n').split(/^---[ \t]*\n\s*(?=## (?!(?:plan )?\d))/im)[0] as string;
  if (!lead.split('\n').some((l) => l.trim() !== '' && !/^#+ /.test(l) && !/^---\s*$/.test(l))) return 'is empty';
  if (reviewHasLoginPrompt(ls.join('\n'))) return `— ${REVIEW_SIGNED_OUT}`;
  const broke = (words: RegExp): boolean => ls.some((l, i) => words.test(l) && !quotes(ls, i, words));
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
 * commit as the plans. A commit that changes plans and adds no such line is somebody's hand. So is what is not committed.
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
  const rounds = (rev: string): number => at(rev, `${P}${LEDGER_SUFFIX}`).match(/^### Round \d+ — /gm)?.length ?? 0;
  return (r) => {
    const print = whatItReads(at, P, r.part);
    if (r.mark !== '' && markOf(print('')) === r.mark) return false;
    const seen = r.mark === '' ? undefined : (states ??= plansIn('HEAD')).find((c) => markOf(print(c)) === r.mark), made = seen ?? madeIn(r);
    // no commit has this round yet: it was just written. But it names plans that are nowhere, though git has the plans: not sure
    if (made === '') return r.mark !== '' && (states ?? []).length > 0;
    if (!after.has(made)) after.set(made, plansIn(`${made}..HEAD`).reverse());
    let was = print(made);
    for (const [rev, before] of [...(after.get(made) as string[]).map((c) => [c, `${c}^`] as const), ['', 'HEAD'] as const]) {
      const now = print(rev);
      if (now !== was && rounds(rev) <= rounds(before)) return true;
      was = now;
    }
    return false;
  };
}
