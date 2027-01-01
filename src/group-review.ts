// src/group-review.ts — THE reader of the plan review of a phase in groups: what each round (a group, and the seams) is
// worth, and what was found in it. The review gate (reviewsProblem: gsdt-flow-next and the guard), the proof of the
// phase (gsdt-list) and the replan (gsdt-plan) ask only here. What it does not know for sure is missing.
// docs/plan-big-phases.md, step 2. Tests: tests/ts/p21-planner.test.ts.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { GAP_USAGE_LIMIT_RE, git, isPlan, lf, phaseFileNames, REVIEW_SIGNED_OUT, reviewHasLoginPrompt, hashPlans } from './common.ts';
import { secure } from './foreman-level.ts'; // import cycle: call-time only
import { leftText, leftWords } from './foreman-open.ts'; // import cycle: call-time only
import { LAST_LOOK_SUFFIX, lookHead } from './last-look.ts'; // import cycle: call-time only
import { answeredRounds, GROUP_IDS, GROUPS_SUFFIX, plannedGroups, readGroups, readTwice } from './plan-groups.ts';
import type { Group } from './plan-groups.ts';
import { LEDGER_SUFFIX, reviewRead, saysNothing, severityLines } from './planner.ts'; // import cycle too: call-time only
import type { Finding, ReviewRead } from './planner.ts';
import { isGapPlan } from './planning.ts';
import { matchingSummaries } from './roadmap.ts';

const ROUND = /^## (\S.*? Review \((group \d+|seams)(?:, round ([12]) of 2)?\))[ \t]*(?:\n|$)/i, ROUNDS = /^(?=## \S.*? Review \((?:group \d+|seams)(?:, round [12] of 2)?\)[ \t]*$)/im;
/** the first line under the heading of a round */
const MARK = /^\s*Plans read:[ \t]*`?([^\n`]*?)`?[ \t]*(?:\n|$)/i;

// ── the text ────────────────────────────────────────────────────────────────

/** the line by which a reviewer says that it read a plan to its end: no finding, and nothing to answer */
export const readLine = (f: string): string => `Read in full: ${f}`;
const READ = /^[\s>*`-]*Read in full: +([^\s`*]+-PLAN\.md)[\s*`.]*$/;
/** the plans of which these words say that */
export const readPlans = (text: string): Set<string> => new Set(lf(text).split('\n').flatMap((l) => READ.exec(l)?.[1] ?? []));
/** the line that gsdt-foreman writes after each round: what stands below it is no word of the reviewer */
export const ROUND_END = '<!-- gsdt: the round ends here. What you write below this line stays as it is. -->';
export const ENDS = /^<!-- gsdt: the round ends here\..*-->[ \t]*$/m;

/** One part of the text: a round, or ('') what stands outside of them: before the first one, after the end line of a round, and from the table on that a session makes at the end. */
export type RoundText = {
  /** `group 2`, `seams` or '' */
  part: string; head: string; text: string;
  /** which of the two first rounds of a big group; 0 = its heading names none */
  nth: number;
  /** which plans it read, as `gsdt-flow-next` printed it for its first line (`Plans read: …`); '' = it does not say */
  mark: string;
  /** the text with that end: what a failure is looked for in */
  whole: string;
  findings: Finding[];
  /** all of it, word for word, when it says more than its findings */
  dark: Finding[];
  /** a round that found nothing: its summary and its praise, for the list of the owner. No planner gets it. */
  aside: string;
};

/** no word of anybody: the title of the file, and what gsd-core puts under it */
const TITLES = /^# (?:Cross-AI )?(?:Plan )?Review(?: — Phase \S.*)?$|^<!-- gsd:\S+ -->$|^## Plan-Revision Conflicts$/gim;
/** a severity as reviewers write it. In a part that says "nothing found" it is a concern in a form that the reader does not know. */
export const GRAVE = /(?<![\p{L}\d])(?:BLOCKERS?|Blockers?|CRITICAL|Critical|HIGH|High|MEDIUM|Medium|[Ss]everity\W{1,6}(?:blocker|critical|high|medium))(?![\p{L}\d])/u;
/** a reviewer that did not see all: that is a concern, whatever it or anybody else says about it. Only a second net: a round of gsdt-foreman has to say of each plan that it was read (readLine) */
export const LIMITED = /\b(?:could|can|was|were|did|do|does|is|are|has|have|had)(?: ?not|n['’]t)\b[^.\n]{0,60}\b(?:open|read|look|access|see|reach|load|inspect|review|check|verif|run)|\bunable to\b|\bfail(?:s|ed)? to (?:open|read|load|reach|access|find)\b|\bskipped\b|\bnot (?:reviewed|opened|read|checked)\b|\bpermission denied\b|\bno access\b|\btruncated\b|\bcut (?:short|off)\b|\b(?:incomplete|partial) (?:review|read|answer)|\bran out\b|\btimed out\b|\b(?:only|just) (?:read|opened|looked|saw|checked|reviewed|got)\b|\b(?:read|opened|looked at|saw|checked|reviewed|got) only\b|\bun(?:reviewed|read|verified|examined)\b|\bdid(?: not|n['’]t) (?:get|finish|complete)\b/i;
/** a heading that only names a plan */
const PLAN_HEAD = /^#{1,6} +(?:plan )?\d[\d.]*-\d+(?:-PLAN(?:\.md)?)?:?[ \t]*$/i;
/** a line in bold that is only a label: "**Concerns**" */
const LABEL = (l: string): boolean => /^\*\*[^*\n]+\*\*:?[ \t]*$/.test(l) && (l.replace(/\d[\d.]*-\d+/g, ' ').match(/[\p{L}\d]+/gu) ?? []).length < 5;
/** what a heading or a label says, without its marks, its number and the plan it names */
const title = (l: string): string => l.replace(/\d[\d.]*-\d+(?:-PLAN(?:\.md)?)?/g, ' ').replace(/^[\s#*_]*(?:\d+[.)]\s)?[\s*_]*|[\s*_:.]+$/g, '');
/** a low risk that is only named, with no word more */
const LOW = /^[\s*_-]*(?:(?:overall )?risk(?: (?:assessment|level))?[\s*_:.—–-]*)?low[\s*_.]*$/i;
/** THE closed list of what a heading or a label may say and still say nothing: the parts of a review, and the title of a round. Any other is text like any other, at every level: no word goes in here because one reviewer wrote it once */
const TITLED = new RegExp([
  'overall|(?:overall )?(?:summary|assessment|verdict)', '(?:cross-(?:plan|group) )?(?:strengths?|concerns?|findings?|issues?|problems?|suggestions?|recommendations?|assessment)', '(?:overall )?risks?(?: (?:assessment|level))?', 'plans?',
  '(?:phase \\d[\\d.]* ?[:—–-] ?)?(?:the )?(?:(?:cross-ai|cross-plan|cross-group|independent|codex|claude|gemini) )*(?:plan )?review(?: \\((?:group \\d+|seams)(?:, round [12] of 2)?\\))?(?: of (?:this group|group \\d+|the seams|the plans|these plans|(?:the|this) phase|phase \\d[\\d.]*))*(?: ?[:—–-] ?phase \\d[\\d.]*)?',
].map((x) => `^(?:${x})$`).join('|'), 'i');
/** a heading or a label with no word of its own */
const bare = (l: string): boolean => { const t = title(l); return t === '' || TITLED.test(t) || LOW.test(t); };
const headed = (l: string): boolean => /^#{1,6} /.test(l) || LABEL(l);
/** beside numbered findings only: one more heading that says nothing by itself. Beside "nothing found" it stays a part to answer */
const bareBeside = (l: string): boolean => bare(l) || /^(?:(?:overall|cross-(?:plan|group)) )?verification$/i.test(title(l));
/** a line that says nothing by itself, wherever it stands */
const silent = (l: string): boolean => l.trim() === '' || /^---\s*$/.test(l) || READ.test(l) || (headed(l) && bare(l));
const PRAISE = /^(?:summary|strengths?)$/i, /** "**Summary.** It covers all." on one line */ PRAISED = /^[\s*_-]*(?:summary|strengths?)[\s*_]*[:.—–][\s*_]*[^\s*_]/i;
/** "**Concerns**", "Concerns: None." and "None identified" in the one form that saysNothing reads: a heading, and "None" under it */
const NAMED = /^[\s*_-]*(concerns?|findings?|issues?|problems?)[\s*_]*[:.—–]?[\s*_]*(none(?: (?:found|identified|noted|raised))?)?[\s*_.!]*$/i, NONE = /^([\s*_-]*none) (?:identified|noted|raised)([\s*_.!]*)$/i;
const plainNone = (text: string): string => text.split('\n').map((l) => l.replace(NAMED, (_, name: string, none?: string) => `### ${name}${none === undefined ? '' : '\nNone'}`).replace(NONE, '$1$2')).join('\n');
/**
 * Is "nothing found" all that it says? Headings and labels of the closed list, a low risk and "Read in full" may stand beside it. What stands under a heading or a label "Summary" or
 * "Strengths" comes back: the owner may read it, and nobody has to answer it. Any other word is something to answer, under whichever heading: null.
 */
function besideNothing(text: string): string | null {
  let head = '', praise = false, line = false;
  const out: string[] = [];
  for (const l of text.split('\n')) {
    if (headed(l)) {
      if (!bare(l)) return null;
      [head, praise, line] = [/^#/.test(l) ? l : head, PRAISE.test(title(l)), false];
    } else if (l.trim() === '') [praise, line] = [praise && !line, false];
    else if (silent(l) || LOW.test(l)) continue;
    // what comes after "No findings." is no praise any more
    else if (saysNothing(`${head}\n${l}`)) praise = false;
    else if (PRAISED.test(l)) { [praise, line] = [true, true]; out.push(l); } else if (praise) out.push(l);
    else return null;
  }
  return out.join('\n').trim();
}
/**
 * The parts of a review by group, in the order of the text. Each is read by itself, by the reader of any review. What does
 * not say there that it found nothing, or names a severity all the same, is something to answer: nobody sorts its words. The
 * findings are numbered through the text, after them what is dark.
 */
export function readRounds(text: string): RoundText[] {
  const out = lf(text).replace(/^---\n[\s\S]*?\n---\n/, '').split(ROUNDS).flatMap((s): RoundText[] => {
    const [first, head, part, nth] = ROUND.exec(s) ?? ['', '', ''], all = s.slice(first.length), end = part === '' ? null : ENDS.exec(all), said = end === null ? all : all.slice(0, end.index), own = part === '' ? null : MARK.exec(said);
    // what stands below the end line is of whoever wrote it there
    const below = end === null ? '' : all.slice(end.index + end[0].length).replace(/^\n+/, '').trimEnd();
    // the mark is our own line, no word of the reviewer
    const words = said.slice(own?.[0].length ?? 0).trimEnd();
    return [{ part: (part as string).toLowerCase(), head: head as string, nth: Number(nth ?? 0), text: words, mark: /^[0-9a-f]{12}$/.exec(own?.[1] ?? '')?.[0] ?? '', whole: words, findings: [], dark: [], aside: '' },
      ...(below === '' ? [] : [{ part: '', head: '', nth: 0, text: below, mark: '', whole: '', findings: [], dark: [], aside: '' }])];
  });
  const last = out.at(-1) as RoundText, end = last.part === '' ? -1 : last.text.search(/^## .*\bchecked\b/im);
  if (end >= 0) {
    out.push({ part: '', head: '', nth: 0, text: last.text.slice(end), mark: '', whole: '', findings: [], dark: [], aside: '' });
    last.text = last.text.slice(0, end).trimEnd();
  }
  for (const p of out) {
    if (p.part === '' && p.text.replace(TITLES, '').trim() === '') continue;
    const said = reviewRead(p.head === '' ? p.text : `## ${p.head}\n${p.text}`), ls = p.text.split('\n'), found = severityLines(ls);
    const plain = plainNone(p.text), beside = reviewRead(p.head === '' ? plain : `## ${p.head}\n${plain}`).state !== 'nothing' || GRAVE.test(p.text) || LIMITED.test(p.text) ? null : besideNothing(p.part === '' ? plain.replace(TITLES, '') : plain);
    // what somebody wrote outside of the rounds is no praise of a reviewer
    if (beside !== null && (beside === '' || (p.part !== '' && !secure(beside)))) { p.aside = beside; continue; }
    p.findings = said.findings;
    if (ls.some((l, i) => !silent(l) && !found.some((f) => i >= f.at && i < f.end && f.text.length < 3000))) p.dark = [{ id: '', severity: '', text: `(${p.head || 'outside the rounds'}, word for word: answer what has no number of its own)\n${p.text}` }];
  }
  [...out.flatMap((p) => p.findings), ...out.flatMap((p) => p.dark)].forEach((f, i) => { f.id = `F${i + 1}`; });
  return out;
}

/** Does it hold a finding, say itself that there is none, or say anything else but a summary and praise? Such other words are a part to answer (readRounds). */
export const answers = (text: string): boolean => { const plain = plainNone(lf(text)); return reviewRead(plain).state !== 'unread' || besideNothing(plain) === null; };

/** reviewRead for a phase in groups: for who counts the findings and their answers. */
export function roundsRead(text: string): ReviewRead {
  const all = readRounds(text), findings = all.flatMap((p) => p.findings), unread = all.filter((p) => p.dark.length > 0 && p.findings.length === 0).map((p) => p.head || 'what stands outside the rounds');
  return { state: findings.length > 0 ? 'findings' : unread.length > 0 ? 'unread' : 'nothing', findings, unread, parts: all.flatMap((p) => p.dark.map((f) => f.id)) };
}

const RISK = '(?:overall )?risk(?: (?:assessment|level))?', RATING = '(BLOCKER|Blocker|CRITICAL|Critical|HIGH|High|MEDIUM|Medium)', ALONE = '[\\s*_.]*$';
/** "Risk assessment — HIGH." alone on its line; the name alone, as a heading or in bold; the rating alone in the line under that */
const RATED = new RegExp(`^([\\s*_#-]*${RISK}[\\s*_:.—–-]{1,9})${RATING}${ALONE}`, 'i'), RISK_HEAD = new RegExp(`^(?:#{1,6} +|\\*\\*)[\\s*_]*${RISK}[\\s*_:]*$`, 'i'), FIRST = new RegExp(`^([\\s*_]*)${RATING}${ALONE}`);
const rank = (s: string): number => { const at = ['low', 'medium', 'high'].indexOf(s.toLowerCase()); return at < 0 ? 3 : at; };
const cells = (l: string): string[] => (/^\s*\|/.test(l) ? l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.replace(/[*_`]/g, '').trim()) : []);
/**
 * The lines of a round where a severity that only rates the risk of a plan, or of the round, is written small, so that GRAVE does not read it. Only in
 * three forms, with nothing else on the line (RATED, FIRST under RISK_HEAD, a cell under "Risk" in a row whose cell under "Plan" names one), and only when
 * a finding of that plan (of the round: any) is as severe: else the rating says something that was not written as a finding. Whose it is says the last
 * heading or label that names one plan; after one that is not of the closed list nobody knows it, until the next that names one.
 */
function ratedSmall(ls: string[], found: { severity: string; at: number; end: number }[]): string[] {
  let plan = '', under = false, column = -1, whose = -1;
  const plans = ls.map((l, i) => {
    if (found.some((f) => i >= f.at && i < f.end) || !(/^#{1,6} /.test(l) || /^\*\*[^*]*\*\*:?\s*$/.test(l))) return plan;
    const ids = [...new Set(l.match(/\d[\d.]*-\d+/g) ?? [])];
    if (ids.length === 1) plan = ids[0] as string;
    else if (ids.length > 1 || !(bareBeside(l) || RATED.test(l) || FIRST.test(l))) plan = `? ${i}`;
    else if (/^#{1,2} /.test(l)) plan = '';
    return plan;
  });
  const held = (sev: string, of: string): boolean => found.some((f) => rank(f.severity) >= rank(sev) && (of === '' || plans[f.at] === of));
  return ls.map((l, i) => {
    const row = cells(l), was = under;
    if (l.trim() !== '') under = RISK_HEAD.test(l);
    if (row.length === 0) column = -1;
    else if (column < 0) { [column, whose] = [row.findIndex((c) => /^risk$/i.test(c)), row.findIndex((c) => /^plans?$/i.test(c))]; return l; }
    else {
      const sev = row[column] ?? '', of = /^(?:plan )?(\d[\d.]*-\d+)(?:-PLAN(?:\.md)?)?$/i.exec(row[whose] ?? '')?.[1];
      if (of === undefined || !new RegExp(`^${RATING}$`).test(sev) || !held(sev, of)) return l;
      let at = 0;
      return l.split('|').map((c) => (at++ === column + 1 ? c.toLowerCase() : c)).join('|');
    }
    const m = (was ? FIRST : RATED).exec(l);
    return m === null || !held(m[2] as string, plans[i] as string) ? l : `${m[1]}${(m[2] as string).toLowerCase()}${l.slice(m[0].length)}`;
  });
}
const NUMBERS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'], COUNTED = `(?:\\d+|${NUMBERS.join('|')}) (?:BLOCKER|CRITICAL|HIGH|MEDIUM|LOW)`;
const COUNT = new RegExp(`(?<=^[\\s*_-]*|[.!?][*_]* +)The phase has [*_]*${COUNTED}(?:,? (?:and )?${COUNTED})*[*_]* (?:cross-(?:plan|group) )?(?:concern|finding)s?(?=[*_]*(?:\\.[*_]*(?: |$)|$))`, 'g');
/** A whole sentence that only counts the findings of this round, each severity as often as it was numbered: its severities are written small, so that GRAVE does not read them. With any other number it speaks of a finding that is not in the list. */
const countedSmall = (l: string, found: { severity: string }[]): string => l.replace(COUNT, (s) => {
  const said = [...s.matchAll(new RegExp(COUNTED, 'g'))].map(([x]) => x.split(' ') as [string, string]);
  return said.every(([n, sev]) => (/^\d/.test(n) ? Number(n) : NUMBERS.indexOf(n)) === found.filter((f) => f.severity === sev).length) ? s.replace(new RegExp(COUNTED, 'g'), (x) => x.toLowerCase()) : s;
});
/** What a round says beside its findings, section by section, each with its heading (one that only names a plan is left out), for each one that has findings too; `id` = the number of that whole part (RoundText.dark). */
export function darkRests(text: string): { id: string; rest: string[] }[] {
  return readRounds(text).filter((p) => p.dark.length > 0 && p.findings.length > 0).map((p) => {
    const ls = p.text.split('\n'), found = severityLines(ls).filter((f) => f.text.length < 3000);
    const rest = ratedSmall(ls, found).map((l, i) => (READ.test(l) || found.some((f) => i >= f.at && i < f.end) ? '' : countedSmall(l, p.findings))).join('\n').split(/^(?=#{1,6} )/m).flatMap((x) => {
      const [head = '', ...more] = x.split('\n'), body = more.join('\n').trim();
      return !/^#{1,6} /.test(head) ? [x.trim()] : body === '' ? (bareBeside(head) ? [] : [head]) : [PLAN_HEAD.test(head) ? body : `${head}\n\n${body}`];
    }).filter((x) => x !== '');
    return { id: (p.dark[0] as Finding).id, rest };
  });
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
export type Round = { part: string; state: RoundState; /** what is wrong, in words */ why: string; /** the rounds that are still to be made, as their headings name them: none when it is good, or when only a part too many is bad */ asks: string[] };
export type GroupReview = {
  groups: Group[];
  /** a plan of the phase was built: nobody is sent back to the review any more */
  begun: boolean;
  /** one for each group, then the seams */
  rounds: Round[];
  /** why nobody can say which plans a round is about */
  odd: string[];
};

const read = (f: string): string => { try { return lf(readFileSync(f, 'utf8')); } catch { return ''; } };

/**
 * A group over GROUP_IDS.deep ids has two first rounds, each by a fresh reviewer. After a replan there is no first round any more: the ledger has more
 * lines than when these plans were first made. A plain heading names no round. gsdt-plan writes into the head of <P>-GROUPS.md that big groups are read twice: where it stands, such a round is the first
 * of the two; where it does not, an older version planned the phase, and its one round was all that was asked. Why the second one is missing; '' = it is there.
 */
function secondMissing(mine: RoundText[], since: boolean): string {
  if (!since && mine.some((r) => r.nth === 0)) return '';
  const one = mine.find((r) => r.nth !== 2), two = mine.find((r) => r.nth === 2);
  if (one === undefined || two === undefined) return `round ${two === undefined ? 2 : 1} of 2`;
  // two fresh readers never write one long text, but two that find nothing write the same form: then only the two runs of gsdt-foreman tell them apart (roundRun, by the name of the round)
  return one.text.trim() === two.text.trim() && one.text.trim().length > 200 && one.text.split('\n').some((l) => !silent(l) && !LOW.test(l) && !saysNothing(l)) ? 'round 2 of 2 has the same words as the other one' : '';
}

/** null = the phase was not planned in groups. `text`: a review that is not saved yet, in the place of the file. */
export function groupReview(pd: string, P: string, text = read(`${pd}/${P}-REVIEWS.md`)): GroupReview | null {
  const said = read(`${pd}/${P}${GROUPS_SUFFIX}`), { groups, problems } = readGroups(said);
  if (groups.every((g) => g.plans.length === 0)) return null;
  const names = phaseFileNames(pd), plans = names.filter((f) => isPlan(P, f));
  // only the result of a plan of this phase: a file that is left over from another one says nothing
  const begun = matchingSummaries(plans, names).length > 0;
  const odd = [...problems, ...groups.filter((g) => g.plans.length === 0).map((g) => `group ${g.nr} names no plans`),
    // a plan that closes a gap is made after the build began: it is of no group, and was never up for this review
    ...plans.filter((f) => groups.filter((g) => g.plans.includes(f)).length !== 1 && !(begun && isGapPlan(read(`${pd}/${f}`)))).map((f) => `${f} is not in the plans: line of exactly one group`)].map((x) => `${P}${GROUPS_SUFFIX}: ${x}`);
  const all = readRounds(text), since = begun ? () => false : changedSince(pd, P);
  const answered = readTwice(said), replanned = answeredRounds(read(`${pd}/${P}${LEDGER_SUFFIX}`)) > (answered ?? 0);
  const round = (part: string, ids = 0): Round => {
    const twice = ids > GROUP_IDS.deep && !replanned, mine = all.filter((r) => r.part === part), bad = mine.find((r) => failure(r) !== '');
    const old = bad !== undefined ? [] : mine.filter((r) => since(r)), second = twice && mine.length > 0 ? secondMissing(mine, answered !== null) : '';
    // the heading that is asked for now may be another one than those that stand there: after a replan it is the plain one
    const label = old.some((r) => r.nth > 0) ? `${part} (${old.map((r) => (r.nth > 0 ? `round ${r.nth} of 2` : 'the one with no number')).join(' and ')})` : part;
    const [state, why]: [RoundState, string] = mine.length === 0 ? ['missing', ''] : bad !== undefined ? ['failed', `${bad.head} ${failure(bad)}`] : old.length > 0 ? ['old', label]
      : second !== '' ? ['missing', `${part}: second round missing (${second})`] : ['good', ''];
    const good = mine.filter((r) => failure(r) === '' && !old.includes(r)), there = (k: number): boolean => good.some((r) => r.nth === k || (r.nth === 0 && (k === 1 || answered === null)));
    const same = second.includes('same words'), left = [1, 2].filter((k) => !there(k) || (k === 2 && same)).map((k) => `${part}, round ${k} of 2`);
    return { part, state, why, asks: state === 'good' ? [] : twice ? left : [part] };
  };
  return { groups, begun, odd, rounds: [...groups.map((g) => round(`group ${g.nr}`, g.ids.length)), round('seams')] };
}

/** Why this review does not count, in words; null = every round is good. */
export function roundsProblem(r: GroupReview): string | null {
  const of = (s: RoundState): Round[] => r.rounds.filter((x) => x.state === s), none = of('missing').filter((x) => x.why === ''), names = (xs: Round[], k: 'part' | 'why'): string => xs.map((x) => x[k]).join(', ');
  const failed = of('failed').map((x) => x.why), out = failed.filter((x) => x.endsWith(REVIEW_SIGNED_OUT));
  const said = [
    ...failed.filter((x) => !out.includes(x)),
    ...(none.length > 0 ? [`${names(none, 'part')}: not reviewed yet`] : []),
    ...of('missing').filter((x) => x.why !== '').map((x) => x.why),
    ...(of('old').length > 0 ? [`${names(of('old'), 'why')}: the plans changed after the review, and not by gsdt-plan --replan: take that part out and review it again`] : []),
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

/** How many lines of the ledger, in this commit, are of a replan that folded this review in: they name a commit that holds it. */
const foldLines = (at: (rev: string, f: string) => string, P: string, rev: string, review: string): number => (review === '' ? 0 : [...at(rev, `${P}${LEDGER_SUFFIX}`).matchAll(/^### Round \d+ — ([0-9a-f]{7,40})$/gm)].filter((m) => at(m[1] as string, `${P}-REVIEWS.md`) === review).length);
/** Is the review of a phase in groups, as it stands here, folded in? The ledger says it: a group with nothing to change keeps its files. */
export function foldedIn(pd: string, P: string): boolean {
  const at = filesAt(pd);
  return plannedGroups(at('', `${P}${GROUPS_SUFFIX}`)).length > 0 && foldLines(at, P, 'HEAD', at('', `${P}-REVIEWS.md`)) > 0;
}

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
  const folded = (rev: string): boolean => { const review = at(`${rev}^`, `${P}-REVIEWS.md`); return foldLines(at, P, rev, review) > foldLines(at, P, `${rev}^`, review); };
  /** the last look before the build changes plans too, and sends nobody back: that commit brings its file, which names just these plans */
  const lookedIn = (rev: string): boolean => {
    const f = `${P}${LAST_LOOK_SUFFIX}`, text = at(rev, f);
    if (text === '' || text === at(`${rev}^`, f)) return false;
    const names = git(pd, ['ls-tree', '--name-only', rev, './']).stdout.split('\n').map((x) => x.split('/').at(-1) as string).filter((x) => isPlan(P, x));
    return names.length > 0 && lookHead(text).plans === hashPlans(names.map((x) => [x, at(rev, x)]));
  };
  /** the owner let the open faults of a plan be, and code wrote that into it (src/foreman-open.ts): nothing else in what the round reads is another */
  const leftIn = (part: string, rev: string, was: string): boolean => {
    const [g0, old] = JSON.parse(was) as [unknown, string[]], [g1, now] = JSON.parse(whatItReads(at, P, part)(rev)) as [unknown, string[]];
    return JSON.stringify(g0) === JSON.stringify(g1) && old.length === now.length && old.every((t, i) => t === now[i] || leftText(t, leftWords(now[i] as string)) === now[i]);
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
      if (now !== was && (rev === '' || !(folded(rev) || lookedIn(rev) || leftIn(r.part, rev, was)))) return true;
      was = now;
    }
    return false;
  };
}
