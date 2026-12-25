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
import { chomp, git, lf } from './common.ts';
import { answerProblem, flat, reviewRead } from './planner.ts';
import type { Answer, Finding, OwnerWord, ReviewRead } from './planner.ts';

export type ReviewKind = 'plan' | 'code';
export type Verdict = 'fixed' | 'wrong' | 'declined';
export type FindingAnswer = { id: string; verdict: Verdict; words: string };
export const FINDINGS_SUFFIX = '-FINDINGS.md';
const TITLE: Record<ReviewKind, string> = { plan: 'Plan review', code: 'Code review' };
export const findingsHead = (kind: ReviewKind, sha: string): string => `## ${TITLE[kind]} — ${sha}`;

const SEVERITY: Record<string, string> = { CR: 'CRITICAL', BL: 'CRITICAL', WR: 'WARNING', IN: 'INFO' };
/** gsd-core's <P>-REVIEW.md, read: its findings under their own ids. */
export function codeReviewRead(text: string): ReviewRead {
  const t = lf(text);
  const front = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(t)?.[1] ?? '';
  const status = (/^status:[ \t]*["']?([a-z_]+)/m.exec(front)?.[1] ?? '').toLowerCase();
  const findings = [...t.matchAll(/^#{2,5}[ \t]+\**((CR|BL|WR|IN)-\d+)\**[ \t]*[:—–-]?[ \t]*(.*)$/gm)]
    .map((m) => ({ id: m[1] as string, severity: SEVERITY[m[2] as string] as string, text: flat(m[3] as string) }))
    .filter((f, i, all) => all.findIndex((x) => x.id === f.id) === i);
  const total = Number(/^[ \t]+total:[ \t]*(\d+)/m.exec(front)?.[1] ?? findings.length);
  if (findings.length > 0) return { state: 'findings', findings, unread: total > findings.length ? [`it counts ${total} findings, ${findings.length} can be read`] : [] };
  if (status === 'skipped') return { state: 'skipped', findings, unread: [] };
  return status === 'clean' && total === 0 ? { state: 'nothing', findings, unread: [] } : { state: 'unread', findings, unread: ['the review'] };
}


/** The blocks of the file: the text before the first one has no kind. */
function blocks(text: string): { kind: ReviewKind | ''; sha: string; lines: string[] }[] {
  const out: { kind: ReviewKind | ''; sha: string; lines: string[] }[] = [{ kind: '', sha: '', lines: [] }];
  for (const l of lf(text).split('\n')) {
    if (/^##?\s/.test(l)) {
      const m = /^##\s+(plan|code) review\b.*?([0-9a-f]{7,40})?\s*$/i.exec(l);
      out.push({ kind: (m?.[1]?.toLowerCase() ?? '') as ReviewKind | '', sha: m?.[2] ?? '', lines: [l] });
    } else (out[out.length - 1] as { lines: string[] }).lines.push(l);
  }
  return out;
}

/** The answers to the review that commit `sha` saved. */
export function findingsAnswers(kind: ReviewKind, sha: string, text: string): FindingAnswer[] {
  const out: FindingAnswer[] = [];
  for (const b of blocks(text)) {
    // `sha` is the whole id when git gave it: a longer made-up one never fits
    if (b.kind !== kind || b.sha.length < 7 || !sha.startsWith(b.sha)) continue;
    let on: FindingAnswer | null = null;
    for (const l of b.lines) {
      const m = /^\s*[-*]\s+(plan|code)\s+([A-Z]{1,3}-?\d+)\s*:\s*(fixed|wrong|declined)\b\s*[—–:-]*\s*(.*)$/i.exec(l);
      if (m) {
        on = (m[1] as string).toLowerCase() === kind ? { id: (m[2] as string).toUpperCase(), verdict: (m[3] as string).toLowerCase() as Verdict, words: flat(m[4] as string) } : null;
        if (on !== null) out.push(on);
      } else if (on !== null && /^\s+[^\s*-]/.test(l)) on.words = flat(`${on.words} ${l}`);
      else on = null;
    }
  }
  return out;
}

// words in quotes, or words at once: what stands after an empty quote is not the owner's
const OWNER = /\bowner\s*:\s*(?:["“”'«‘][^"“”»’\p{L}\p{N}]*|)[\p{L}\p{N}]/iu;
/** the commits an answer names; letters only (`defaced`) is a word, unless the branch has that commit */
export const answerCommits = (a: FindingAnswer, onBranch: (commit: string) => boolean): string[] =>
  [...a.words.matchAll(/(?<![\w./-])[0-9a-f]{7,40}(?![\w/-])/g)].map((m) => m[0]).filter((c) => /\d/.test(c) || onBranch(c));

/** The whole id of the commit that last touched a file ('' = none). */
export const savedBy = (top: string, file: string): string => chomp(git(top, ['log', '-1', '--format=%H', '--', file]).stdout);

/** Each finding with its answer, and what is wrong with the answers. `onBranch` = is this commit in the phase's history? */
export function findingsCheck(kind: ReviewKind, findings: Finding[], sha: string, text: string, onBranch: (commit: string) => boolean): { answers: FindingAnswer[]; problems: string[] } {
  const answers = findingsAnswers(kind, sha, text);
  const problems: string[] = [];
  for (const f of findings) {
    const mine = answers.filter((a) => a.id === f.id);
    const a = mine[0];
    const p = answerProblem(mine.map((x) => ({ real: x.verdict !== 'wrong', how: x.words })));
    if (p !== '') problems.push(`${kind} ${f.id}${p.startsWith('has') ? ' ' : ': '}${p}`);
    else if (a?.verdict === 'declined' && !OWNER.test(a.words)) problems.push(`${kind} ${f.id}: declined needs the owner's words (owner: "…")`);
    else if (a?.verdict === 'fixed' && a.words === '') problems.push(`${kind} ${f.id}: fixed does not say how`);
    else if (a?.verdict === 'fixed' && kind === 'code') {
      const named = answerCommits(a, onBranch);
      const off = named.filter((c) => !onBranch(c));
      if (named.length === 0) problems.push(`${kind} ${f.id}: fixed names no commit`);
      else if (off.length > 0) problems.push(`${kind} ${f.id}: commit ${off.join(', ')} is not on this branch`);
    }
  }
  for (const id of new Set(answers.map((a) => a.id))) if (!findings.some((f) => f.id === id)) problems.push(`${kind} ${id} is answered, but the review has no such finding`);
  return { answers, problems };
}

/** The file with this review's block set to `lines`; every other block stays as it is. */
export function findingsWith(text: string, P: string, kind: ReviewKind, sha: string, lines: string[], whole = sha): string {
  const mine = (b: { kind: string; sha: string }): boolean => b.kind === kind && b.sha.length >= 7 && whole.startsWith(b.sha);
  const fresh = [findingsHead(kind, sha), '', ...lines, ''];
  const all = blocks(text === '' ? `# Phase ${P} — Findings\n\nOne answer for each finding of the reviews: fixed, wrong (and why) or declined (the owner's words).\n` : text);
  const at = all.findIndex(mine);
  const kept = all.filter((b, i) => i === at || !mine(b));
  const parts = kept.map((b) => (mine(b) ? fresh : b.lines).join('\n').replace(/\n+$/, ''));
  if (at < 0) parts.push(fresh.join('\n').replace(/\n+$/, ''));
  return `${parts.filter((p) => p !== '').join('\n\n')}\n`;
}

/** The words gsdt-foreman hands over hold more than the owner said, in [ ]: the question, the text of a choice. Each gets its own label. */
function ownerWords(words: string): string {
  const said = words.split('. Also: ').map((x) => flat(x.replace(/\[(?:asked: |the choice says: |first left out)[^\]]*\]/g, ' '))).filter((x) => x !== '');
  const choice = [...words.matchAll(/\[the choice says: ([^\]]*)\]/g)].map((m) => `"${m[1]}"`);
  return ` (owner: ${said.map((x) => `"${x}"`).join(', ')}${choice.length === 0 ? '' : `; the choice says: ${choice.join(', ')}`})`;
}

/** gsdt-plan's own answers to the plan review, as lines of the file. */
export function planAnswerLines(findings: Finding[], answers: Answer[], owner: OwnerWord[]): string[] {
  return findings.flatMap((f) => {
    const a = answers.find((x) => x.finding === f.id);
    const word = owner.find((o) => o.finding === f.id);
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
    const r = kind === 'plan' ? reviewRead(body) : codeReviewRead(body);
    return findingsCheck(kind, r.findings, savedBy(checkout, `${pd}/${P}-${file}`), text, onBranch).problems.map((x) => /^\S+ \S+/.exec(x)?.[0].replace(/:$/, '') ?? x);
  }).filter((x, i, all) => all.indexOf(x) === i).join(', ');
}
