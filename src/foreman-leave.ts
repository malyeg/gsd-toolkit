// src/foreman-leave.ts — the owner's "leave this finding as it is", written by code right after the answer and never by
// a job. docs/plan-foreman-leave-it.md. A finding is found by its key and known by its own text: the same number with
// another text is another finding. Tests: tests/ts/p22-foreman.test.ts, tests/node/foreman.test.ts.
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chomp, git, lf } from './common.ts';
import { settledText } from './design-review.ts';
import { FINDINGS_SUFFIX, codeFindingTexts, findingsSet, ownerSaid, savedBy } from './findings.ts';
import type { Ask } from './questions.ts';
import { uiLookLines } from './ui.ts';

/** `key` = R4 /visits 375, UX-1 or WR-01; `text` = the finding without its state, its evidence and the owner's word on it */
export type Finding = { file: string; key: string; text: string };

const read = (f: string): string => {
  try {
    return lf(readFileSync(f, 'utf8'));
  } catch {
    return '';
  }
};
const CODE = /^(?:CR|BL|WR|IN)-/;
const WORD = /(?:^|;\s*)owner:[^:]*:.*$/i; // as settledText reads it
const cellsOf = (row: string): string[] => row.split('|').map((c) => c.trim());
/** the rows of a review of the screens, each with its place in the lines */
function rowsOf(t: string): { cells: string[]; at: number }[] {
  const ls = t.split('\n'), heads = ls.flatMap((l, i) => (/^## Findings[ \t]*$/.test(l) ? [i] : []));
  return heads.length !== 1 ? [] : ls.flatMap((l, at) => (at > (heads[0] as number) && l.trim() !== '' ? [{ cells: cellsOf(l), at }] : []));
}
/** the lines of the look that count and are bad: a later answer to the same line wins (uiLookState) */
function badOf(t: string): ReturnType<typeof uiLookLines> {
  const last = new Map(uiLookLines(t).filter((x) => Buffer.byteLength(x.text, 'utf8') >= 3).map((x) => [`${x.id} ${x.page} ${x.w}`, x]));
  return [...last.values()].filter((x) => x.verdict === 'bad');
}

/** The finding with this key in this very file; a string = why there is none to answer about. */
export function findingIn(file: string, key: string): Finding | string {
  const name = path.basename(file), t = read(file), [, id = '', page = '', w = ''] = /^(\S+)(?: (\S+) (\d+)(?:px)?)?$/.exec(key) ?? [];
  if (/-UI-LOOK\.md$/i.test(name)) {
    const bad = badOf(t).filter((x) => x.id === id), hits = page === '' ? bad : bad.filter((x) => x.page === page && x.w === w);
    if (hits.length > 1) return `${id} is bad on ${hits.length} screens in ${name}: name the place, ${hits.map((x) => `leave:${x.id} ${x.page} ${x.w}`).join(' or ')}`;
    const [x] = hits, said = x?.text.replace(WORD, '').trim() ?? '';
    return x === undefined || said === '' ? `${name} has no bad line ${key} that says what is wrong` : { file: name, key: `${x.id} ${x.page} ${x.w}`, text: `${x.page} at ${x.w}px, ${x.id}: ${said}` };
  }
  if (/-REVIEW\.md$/i.test(name) && !/-DESIGN-REVIEW\.md$/i.test(name)) {
    const all = codeFindingTexts(t, id);
    return all.length === 1 ? { file: name, key: id, text: all[0] as string } : `${name} has ${all.length === 0 ? 'no finding' : `${all.length} findings with the number`} ${id}`;
  }
  const rows = rowsOf(t).filter((r) => r.cells[0] === id), c = rows[0]?.cells ?? [];
  if (rows.length !== 1 || page !== '') return `${name} has ${rows.length > 1 ? `${rows.length} findings with the number ${id}` : `no finding ${key}`}`;
  if (c.length !== 9) return `the row ${id} of ${name} has ${c.length} cells and not 9`;
  if (c[7] === 'fixed') return `${id} of ${name} is fixed already`;
  return { file: name, key: id, text: `${id} (${c[1]}), ${c[2]}: ${c[5]}\nsteps: ${c[3]}\nevidence: ${c[4]}\nremedy: ${c[6]}` };
}

/** The finding that a choice `leave:<key>` of this step speaks of: exactly one, and a code review only as it is committed. */
export function findFinding(pd: string, p: string, key: string, step: string): Finding | string {
  if (CODE.test(key)) {
    const file = `${pd}/${p}-REVIEW.md`, found = findingIn(file, key);
    return typeof found === 'string' || committed(file) ? found : `${p}-REVIEW.md is not committed as it is now: commit it first`;
  }
  const all = (step === 'design-validate' ? ['DESIGN-REVIEW'] : ['UI-LOOK', 'UX-AUDIT']).map((x) => findingIn(`${pd}/${p}-${x}.md`, key));
  const hits = all.filter((x) => typeof x !== 'string');
  if (hits.length > 1) return `${key} is in ${hits.map((x) => x.file).join(' and in ')}: give each finding its own number`;
  return hits[0] ?? (all.find((x) => /name the place|cells|findings with|fixed/.test(x as string)) ?? all.join('; ')) as string;
}
const committed = (file: string): boolean => savedBy(path.dirname(file), file) !== '' && git(path.dirname(file), ['status', '--porcelain', '--', file]).stdout === '';

/** leave:R4 /visits 375 → R4 /visits 375 */
export const leaveKey = (records: string | undefined): string => /^leave:([A-Z]+-?\d+(?: \S+ \d+(?:px)?)?)$/.exec(records ?? '')?.[1] ?? '';
export const leaveOf = (q: Ask): string => q.options.map((o) => leaveKey(o.records)).find((k) => k !== '') ?? '';
/** What is wrong with the questions that offer to leave a finding; '' = nothing. */
export const leaveProblem = (ask: Ask[], pd: string, p: string, step: string): string => ask.flatMap((q) => {
  const key = leaveOf(q);
  if (key === '') return [];
  if (q.options.some((o) => o.records !== undefined && o.records !== `leave:${key}`)) return [`the question about ${key} records something else too: one question for each finding, and nothing else in it`];
  // the choice is what stays in the file as the owner's word, so the readers of those files have to take it for one
  const odd = q.options.filter((o) => o.records !== undefined && (/[|\n]/.test(o.label) || !settledText(`owner: x: ${o.label}`) || !ownerSaid(`owner: "${o.label}"`))).map((o) => `"${o.label}" would stand in the file as the owner's words: name the choice by what it does, as "Leave it as it is"`);
  const found = findFinding(pd, p, key, step);
  return [...odd, ...(typeof found === 'string' ? [`leave:${key}: ${found}`] : [])];
}).join('; ');

/** Whole or not at all: a foreman that is killed here leaves the old file, and the next one writes over the half one. */
function put(file: string, was: string, now: string): void {
  if (was === now) return;
  const tmp = path.join(path.dirname(file), `.${path.basename(file)}.tmp`);
  let crlf = false;
  try {
    crlf = readFileSync(file, 'utf8').includes('\r\n');
  } catch {
    // a new file
  }
  writeFileSync(tmp, crlf ? now.replace(/\n/g, '\r\n') : now);
  renameSync(tmp, file);
}
/** `f` with its text as it is now, else null */
const same = (pd: string, f: Finding): boolean => { const now = findingIn(path.join(pd, f.file), f.key); return typeof now !== 'string' && now.text === f.text; };

/** Sets the owner's word on this finding, or takes it out (`word` null). Returns the file it stands in; null = it is another finding now. */
function set(pd: string, p: string, f: Finding, word: { id: string; words: string } | null): string | null {
  if (!same(pd, f)) return null;
  const file = path.join(pd, f.file), t = read(file), ls = t.split('\n'), owner = word === null ? '' : `owner: the owner (${word.id}): ${word.words}`;
  if (CODE.test(f.key)) {
    if (word !== null && !committed(file)) return null; // taken out it is under the last commit in any case
    const whole = savedBy(pd, file), short = chomp(git(pd, ['rev-parse', '--short', whole]).stdout), to = `${pd}/${p}${FINDINGS_SUFFIX}`, was = read(to);
    put(to, was, findingsSet(was, p, 'code', short, whole, f.key, word === null ? '' : `- code ${f.key}: declined — owner: "${word.words}"`));
    return to;
  }
  if (/-UI-LOOK\.md$/i.test(f.file)) {
    const x = badOf(t).find((y) => `${y.id} ${y.page} ${y.w}` === f.key);
    if (x === undefined) return null;
    const bare = (l: string): string => l.replace(/;\s*owner:[^:]*:.*$/i, '');
    ls[x.at] = `${bare(ls[x.at] as string).trimEnd()}${word === null ? '' : `; ${owner}`}`;
    // what gsdt-ui look keeps of the line under it (`was:`) says the same once more
    if (word === null) for (let i = x.at + 1; /^\s+\S/.test(ls[i] ?? ''); i++) if (/^\s+was:/.test(ls[i] as string)) ls[i] = bare(ls[i] as string);
  } else {
    const row = rowsOf(t).find((r) => r.cells[0] === f.key);
    if (row === undefined) return null;
    if (word !== null || /^owner:/i.test(row.cells[8] ?? '')) ls[row.at] = `${(ls[row.at] as string).split('|').slice(0, 7).join('|')}| ${word === null ? 'open' : 'accepted'} | ${word === null ? '-' : owner}`;
  }
  put(file, t, ls.join('\n'));
  return file;
}
/** Writes the owner's word where the readers expect it: in the row, in the line, or under this review in <P>-FINDINGS.md. */
export const leaveIt = (pd: string, p: string, f: Finding, answer: { id: string; words: string }): string | null => set(pd, p, f, answer);
/** The last word was to mend it: the finding is open again. Older blocks of <P>-FINDINGS.md stay as they are. */
export const takeBack = (pd: string, p: string, f: Finding): string | null => set(pd, p, f, null);
