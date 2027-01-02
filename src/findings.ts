// <P>-FINDINGS.md — an answer for every finding of a phase's two reviews (docs/plan-proof-before-merge.md):
//
//   ## Plan review — a986f5c          (the commit that saved the review these lines answer)
//   - plan F2: fixed — task 1.2 tests zero
//   - plan F3: wrong — the server refuses this already, server/bills.ts:41
//   ## Code review — 818f76b
//   - code WR-01: fixed — 62cac2e
//   - code IN-02: declined — owner: "leave it for later"
//
// Only the block of the review's last commit counts; older blocks stay as history. Code sees the form, not the
// truth: that "wrong" is wrong is for a person to judge, so the page shows those first.
import { readFileSync } from 'node:fs';
import { chomp, codeLines, git, lf } from './common.ts';
import { groupReview, roundsRead } from './group-review.ts';
import { answerProblem, flat, reviewRead } from './planner.ts';
import { notOwner } from './foreman-level.ts';
import type { Answer, Finding, OwnerWord, ReviewRead } from './planner.ts';

export type ReviewKind = 'plan' | 'code';
export type Verdict = 'fixed' | 'wrong' | 'declined';
export type FindingAnswer = { id: string; verdict: Verdict; words: string };
export const FINDINGS_SUFFIX = '-FINDINGS.md';
const TITLE: Record<ReviewKind, string> = { plan: 'Plan review', code: 'Code review' };
export const findingsHead = (kind: ReviewKind, sha: string): string => `## ${TITLE[kind]} — ${sha}`;

const SEVERITY: Record<string, string> = { CR: 'CRITICAL', BL: 'CRITICAL', WR: 'WARNING', IN: 'INFO' };
const CODE_FINDING = /^#{2,5}[ \t]+\**((CR|BL|WR|IN)-\d+)\**[ \t]*[:—–-]?[ \t]*(.*)$/;
/** the last lines of the reviewer's own template: who read what, and when */
const FOOT = /\n+---\n+_Reviewed: [^\n]*_(?:\n+_(?:Reviewer|Depth): [^\n]*_)*\s*$/;
/** The findings of a code review, each whole: its heading and all that stands under it. The one reader of them. */
function codeFindings(text: string): { id: string; severity: string; title: string; whole: string }[] {
  const ls = lf(text).split('\n'), { code, open } = codeLines(ls), deep = (i: number): number => (code[i] === true ? 9 : /^#{1,6}(?=\s)/.exec(ls[i] as string)?.[0].length ?? 9);
  return ls.flatMap((l, i) => {
    const m = code[i] === true ? null : CODE_FINDING.exec(l);
    if (m === null) return [];
    const next = ls.findIndex((x, k) => k > i && (deep(k) <= deep(i) || (code[k] !== true && CODE_FINDING.test(x))));
    const end = open > i && open < next ? -1 : next; // a heading after it may be an example: nobody can say where this one ends
    const whole = ls.slice(i, end < 0 ? undefined : end).join('\n');
    return [{ id: m[1] as string, severity: SEVERITY[m[2] as string] as string, title: flat(m[3] as string), whole: (end < 0 ? whole.replace(FOOT, '') : whole).trimEnd() }];
  });
}
/** gsd-core's <P>-REVIEW.md, read: its findings under their own ids. */
export function codeReviewRead(text: string): ReviewRead {
  const t = lf(text);
  const front = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(t)?.[1] ?? '';
  const status = (/^status:[ \t]*["']?([a-z_]+)/m.exec(front)?.[1] ?? '').toLowerCase();
  const findings = codeFindings(t).map(({ id, severity, title }) => ({ id, severity, text: title }))
    .filter((f, i, all) => all.findIndex((x) => x.id === f.id) === i);
  const total = Number(/^[ \t]+total:[ \t]*(\d+)/m.exec(front)?.[1] ?? findings.length);
  if (findings.length > 0) return { state: 'findings', findings, unread: total > findings.length ? [`it counts ${total} findings, ${findings.length} can be read`] : [] };
  if (status === 'skipped') return { state: 'skipped', findings, unread: [] };
  return status === 'clean' && total === 0 ? { state: 'nothing', findings, unread: [] } : { state: 'unread', findings, unread: ['the review'] };
}

/** The whole of each finding with this id. */
export const codeFindingTexts = (text: string, id: string): string[] => codeFindings(text).filter((f) => f.id === id).map((f) => f.whole);

type Block = { kind: ReviewKind | ''; sha: string; lines: string[] };
/** The blocks of the file: the text before the first one has no kind. */
function blocks(text: string): Block[] {
  const out: Block[] = [{ kind: '', sha: '', lines: [] }];
  for (const l of lf(text).split('\n')) {
    if (/^##?\s/.test(l)) {
      const m = /^##\s+(plan|code) review\b.*?([0-9a-f]{7,40})?\s*$/i.exec(l);
      out.push({ kind: (m?.[1]?.toLowerCase() ?? '') as ReviewKind | '', sha: m?.[2] ?? '', lines: [l] });
    } else (out[out.length - 1] as Block).lines.push(l);
  }
  return out;
}
/** The answers in one block, each with its kind and its lines (`from` to before `to`). */
function answersIn(b: Block): (FindingAnswer & { kind: ReviewKind; from: number; to: number })[] {
  const out: ReturnType<typeof answersIn> = [];
  let on: (typeof out)[number] | null = null;
  for (const [i, l] of b.lines.entries()) {
    const m = /^\s*[-*]\s+(plan|code)\s+([A-Z]{1,3}-?\d+)\s*:\s*(fixed|wrong|declined)\b\s*[—–:-]*\s*(.*)$/i.exec(l);
    if (m) out.push(on = { kind: (m[1] as string).toLowerCase() as ReviewKind, id: (m[2] as string).toUpperCase(), verdict: (m[3] as string).toLowerCase() as Verdict, words: flat(m[4] as string), from: i, to: i + 1 });
    else if (on !== null && /^\s+[^\s*-]/.test(l)) Object.assign(on, { words: flat(`${on.words} ${l}`), to: i + 1 });
    else on = null;
  }
  return out;
}
// `whole` is the whole id when git gave it: a longer made-up one never fits
const isOf = (b: Block, kind: ReviewKind, whole: string): boolean => b.kind === kind && b.sha.length >= 7 && whole.startsWith(b.sha);

/** The answers to the review that commit `sha` saved. */
export const findingsAnswers = (kind: ReviewKind, sha: string, text: string): FindingAnswer[] =>
  blocks(text).filter((b) => isOf(b, kind, sha)).flatMap((b) => answersIn(b).filter((a) => a.kind === kind).map(({ id, verdict, words }) => ({ id, verdict, words })));

/** every "declined" of the file, with the review it stands under: moved to another one, it is another */
export type Declined = { kind: ReviewKind; id: string; words: string; under: string; sha: string };
export const findingsDeclined = (text: string): Declined[] =>
  blocks(text).flatMap((b) => answersIn(b).filter((a) => a.verdict === 'declined').map(({ kind, id, words }) => ({ kind, id, words, under: b.kind, sha: b.sha })));

/** The file with the answer to one finding of this review set to `line`; '' = only a "declined" is taken out. Nothing else moves. */
export function findingsSet(text: string, P: string, kind: ReviewKind, sha: string, whole: string, id: string, line: string): string {
  const all = blocks(text).filter((b) => b.lines.length > 0);
  let put = line === '';
  for (const b of all.filter((x) => isOf(x, kind, whole))) {
    const old = answersIn(b).filter((a) => a.kind === kind && a.id === id && (line !== '' || a.verdict === 'declined'));
    const last = b.lines.findLastIndex((l) => l.trim() !== '') + 1, at = old[0]?.from ?? last, size = b.lines.length;
    b.lines = b.lines.flatMap((l, i) => [...(i === at && !put ? [line] : []), ...(old.some((a) => i >= a.from && i < a.to) ? [] : [l])]);
    if (!put && at === size) b.lines.push(line);
    put = true;
  }
  return put ? all.map((b) => b.lines.join('\n')).join('\n') : findingsWith(text, P, kind, sha, [line], whole);
}

// words in quotes, or words at once: what stands after an empty quote is not the owner's
const OWNER = /\bowner\s*:\s*(?:["“”'«‘][^"“”»’\p{L}\p{N}]*|)[\p{L}\p{N}]/iu;
export const ownerSaid = (words: string): boolean => OWNER.test(words);
/** the commits an answer names; letters only (`defaced`) is a word, unless the branch has that commit */
export const answerCommits = (a: FindingAnswer, onBranch: (commit: string) => boolean): string[] =>
  [...a.words.matchAll(/(?<![\w./-])[0-9a-f]{7,40}(?![\w/-])/g)].map((m) => m[0]).filter((c) => /\d/.test(c) || onBranch(c));

/** A commit as the headings name it: 7 signs or more, whatever core.abbrev says, for fewer are not read. */
export const shortSha = (top: string, whole: string): string => chomp(git(top, ['rev-parse', '--short=7', whole]).stdout);
/** The whole id of the commit that last touched a file ('' = none). */
export const savedBy = (top: string, file: string): string => chomp(git(top, ['log', '-1', '--format=%H', '--', file]).stdout);

/** Each finding with its answer, and what is wrong with the answers. `onBranch` = is this commit in the phase's history?
 *  `parts` = what else of the review may have an answer. */
export function findingsCheck(kind: ReviewKind, findings: Finding[], sha: string, text: string, onBranch: (commit: string) => boolean, parts: string[] = []): { answers: FindingAnswer[]; problems: string[] } {
  const answers = findingsAnswers(kind, sha, text);
  const problems: string[] = [];
  for (const f of findings) {
    const mine = answers.filter((a) => a.id === f.id);
    const a = mine[0];
    const p = answerProblem(mine.map((x) => ({ real: x.verdict !== 'wrong', how: x.words })));
    if (p !== '') problems.push(`${kind} ${f.id}${p.startsWith('has') ? ' ' : ': '}${p}`);
    else if (a?.verdict === 'declined' && !ownerSaid(a.words)) problems.push(`${kind} ${f.id}: declined needs the owner's words (owner: "…")`);
    else if (a?.verdict === 'fixed' && a.words === '') problems.push(`${kind} ${f.id}: fixed does not say how`);
    else if (a?.verdict === 'fixed' && kind === 'code') {
      const named = answerCommits(a, onBranch);
      const off = named.filter((c) => !onBranch(c));
      if (named.length === 0) problems.push(`${kind} ${f.id}: fixed names no commit`);
      else if (off.length > 0) problems.push(`${kind} ${f.id}: commit ${off.join(', ')} is not on this branch`);
    }
  }
  for (const id of new Set(answers.map((a) => a.id))) if (!findings.some((f) => f.id === id) && !parts.includes(id)) problems.push(`${kind} ${id} is answered, but the review has no such finding`);
  return { answers, problems };
}

/** The file with this review's block set to `lines`; every other block stays as it is. */
export function findingsWith(text: string, P: string, kind: ReviewKind, sha: string, lines: string[], whole = sha): string {
  const mine = (b: Block): boolean => isOf(b, kind, whole);
  const fresh = [findingsHead(kind, sha), '', ...lines, ''];
  const all = blocks(text === '' ? `# Phase ${P} — Findings\n\nOne answer for each finding of the reviews: fixed, wrong (and why) or declined (the owner's words).\n` : text);
  const at = all.findIndex(mine);
  const kept = all.filter((b, i) => i === at || !mine(b));
  const parts = kept.map((b) => (mine(b) ? fresh : b.lines).join('\n').replace(/\n+$/, ''));
  if (at < 0) parts.push(fresh.join('\n').replace(/\n+$/, ''));
  return `${parts.filter((p) => p !== '').join('\n\n')}\n`;
}

const LABEL = '\\[(?:asked: |the choice says: |first left out)';
/** The owner's own words may look like a label of the foreman's: they are marked, so that ownerWords leaves them alone. */
export const ownLabels = (words: string): string => words.replace(new RegExp(LABEL, 'g'), (x) => `\\${x}`);
/** The words gsdt-foreman hands over hold more than the owner said, in [ ]: the question, the text of a choice. Each gets its own label. */
const labels = (): RegExp => new RegExp(`(?<!\\\\)${LABEL}[^\\]]*\\]`, 'g');
/** only what the owner said, without those labels */
export const ownSaid = (words: string): string[] => words.split('. Also: ').map((x) => flat(x.replace(labels(), ' ')).replace(new RegExp(`\\\\(?=${LABEL})`, 'g'), '')).filter((x) => x !== '');
function ownerWords(words: string): string {
  const label = labels(), said = ownSaid(words);
  const choice = [...words.matchAll(label)].flatMap((m) => /^\[the choice says: (.*)\]$/s.exec(m[0])?.[1] ?? []).map((x) => `"${x}"`);
  return ` (owner: ${said.map((x) => `"${x}"`).join(', ')}${choice.length === 0 ? '' : `; the choice says: ${choice.join(', ')}`})`;
}

/** gsdt-plan's own answers to the plan review, as lines of the file. */
export function planAnswerLines(findings: Finding[], answers: Answer[], owner: OwnerWord[]): string[] {
  return findings.flatMap((f) => {
    const a = answers.find((x) => x.finding === f.id);
    const word = owner.find((o) => o.finding === f.id);
    if (word?.by === 'foreman') {
      // put to the end: it has no answer yet, and the finish says so. The foreman's words are never the owner's
      if (word.later === true) return [];
      if (word.declined) return [`- plan ${f.id}: wrong — foreman, brave: ${notOwner(word.words)}`];
      if (a === undefined) return [];
      return [a.real ? `- plan ${f.id}: fixed — ${a.task === '' ? '' : `task ${a.task}: `}${notOwner(a.how)} (foreman, brave: mended without asking)` : `- plan ${f.id}: wrong — ${notOwner(a.how)}`];
    }
    if (word?.declined) return [`- plan ${f.id}: declined — owner: "${word.words}"`];
    if (a === undefined) return [];
    if (!a.real) return [`- plan ${f.id}: wrong — ${flat(a.how)}`];
    return [`- plan ${f.id}: fixed — ${a.task === '' ? '' : `task ${a.task}: `}${flat(a.how)}${word ? ownerWords(word.words) : ''}`];
  });
}

const read = (f: string): string => {
  try {
    return readFileSync(f, 'utf8');
  } catch {
    return '';
  }
};
/** The findings of both reviews that have no proper answer, in words ('' = none): for the flow's last note. */
export function unanswered(checkout: string, pd: string, P: string): string {
  const text = read(`${pd}/${P}${FINDINGS_SUFFIX}`);
  const onBranch = (c: string): boolean => git(checkout, ['merge-base', '--is-ancestor', c, 'HEAD']).status === 0;
  return ([['plan', 'REVIEWS.md'], ['code', 'REVIEW.md']] as const).flatMap(([kind, file]) => {
    const body = read(`${pd}/${P}-${file}`);
    if (body === '') return [];
    const r = kind === 'code' ? codeReviewRead(body) : groupReview(pd, P) === null ? reviewRead(body) : roundsRead(body);
    return findingsCheck(kind, r.findings, savedBy(checkout, `${pd}/${P}-${file}`), text, onBranch, r.parts).problems.map((x) => /^\S+ \S+/.exec(x)?.[0].replace(/:$/, '') ?? x);
  }).filter((x, i, all) => all.indexOf(x) === i).join(', ');
}
