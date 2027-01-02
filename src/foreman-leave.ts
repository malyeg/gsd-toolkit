// src/foreman-leave.ts — the owner's "leave this finding as it is", written by code right after the answer and never by
// a job. docs/plan-foreman-leave-it.md. A finding is found by its key and known by its own text: the same number with
// another text is another finding. Tests: tests/ts/p22-foreman.test.ts, tests/node/foreman-2.test.ts.
import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { git, isFile, lf } from './common.ts';
import { exceptionRows } from './foreman-limits.ts';
import { mayWait, ownersWord, settledText } from './design-review.ts';
import { GROUPS_SUFFIX, plannedGroups } from './plan-groups.ts';
import { FINDINGS_SUFFIX, codeFindingTexts, findingsAnswers, findingsSet, ownerSaid, savedBy, shortSha } from './findings.ts';
import type { Ask, Option } from './questions.ts';
import { flat } from './planner.ts';
import { uiLookAll, uiLookLast, type LookLine } from './ui.ts';

/** `key` = R4 /visits 375, UX-1 or WR-01; `text` = the finding without its state and the owner's word on it; with the question it answers */
export type Finding = { file: string; key: string; text: string };

/** the file as it is, to the byte; '' = none */
const raw = (f: string): string => (isFile(f) ? readFileSync(f, 'utf8') : '');
const CODE = /^(?:CR|BL|WR|IN)-/;
const WORD = /(?:^|;\s*)owner:[^:]*:.*$/i; // as settledText reads it
const cellsOf = (row: string): string[] => row.split('|').map((c) => c.trim());
/** the rows of a review of the screens, each with its place in the lines */
function rowsOf(t: string): { cells: string[]; at: number }[] {
  const ls = t.split('\n'), heads = ls.flatMap((l, i) => (/^## Findings[ \t]*$/.test(l) ? [i] : []));
  return heads.length !== 1 ? [] : ls.flatMap((l, at) => (at > (heads[0] as number) && l.trim() !== '' ? [{ cells: cellsOf(l), at }] : []));
}
/** the lines of the look that count and are bad */
const badOf = (t: string): LookLine[] => uiLookLast(t).filter((x) => x.verdict === 'bad');

const saidOf = (text: string): string => text.replace(WORD, '').trim();
/** what is wrong there, with the question of the check: another question under the same number is another finding */
const lookText = (x: LookLine): string => `${x.page} at ${x.w}px, ${x.id}: ${saidOf(x.text)}${x.asks === '' ? '' : `\nthe check ${x.asks}`}`;
const keyOf = (x: LookLine): string => `${x.id} ${x.page} ${x.w}`;

/** The finding with this key in this very file; a string = why there is none to answer about. */
export const findingIn = (file: string, key: string): Finding | string => findingOf(path.basename(file), lf(raw(file)), key);
/** The same in a text that was read already: found, compared and written from one and the same. */
function findingOf(name: string, t: string, key: string): Finding | string {
  const [, id = '', page = '', w = ''] = /^(\S+)(?: (\S+) (\d+)(?:px)?)?$/.exec(key) ?? [];
  if (/-UI-LOOK\.md$/i.test(name)) {
    const bad = badOf(t).filter((x) => x.id === id), hits = page === '' ? bad : bad.filter((x) => x.page === page && x.w === w);
    if (hits.length > 1) return `${id} is bad on ${hits.length} screens in ${name}: name the place, ${hits.map((x) => `leave:${keyOf(x)}`).join(' or ')}`;
    const [x] = hits;
    if (x === undefined || saidOf(x.text) === '') return `${name} has no bad line ${key} that says what is wrong`;
    if (id.startsWith('Q') && x.asks === '') return `the line ${id} of ${name} does not say what is asked there: put the question of the check under it again, as "asks (C2): …"`;
    if (/^\s+(?!was:|asks \()\S/.test(t.split('\n')[x.at + 1] ?? '')) return `the line ${id} of ${name} goes on below: say what is wrong in one line, for only that one is read`;
    return { file: name, key: keyOf(x), text: lookText(x) };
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
  return hits[0] ?? (all.find((x) => /name the place|cells|findings with|fixed|asked there|goes on below/.test(x as string)) ?? all.join('; ')) as string;
}
const committed = (file: string): boolean => savedBy(path.dirname(file), file) !== '' && git(path.dirname(file), ['status', '--porcelain', '--', file]).stdout === '';

/** leave:R4 /visits 375 → R4 /visits 375 */
export const leaveKey = (records: string | undefined): string => /^leave:([A-Z]+-?\d+(?: \S+ \d+(?:px)?)?)$/.exec(records ?? '')?.[1] ?? '';
export const leaveOf = (q: Ask): string => q.options.map((o) => leaveKey(o.records)).find((k) => k !== '') ?? '';
// ── mend it before group <N> ──
/** before:F1:3 or before:D3:3 → 3; 0 = no such choice. Only code writes this record (withGroup): it is not in JOB_RECORDS */
export const beforeOf = (records: string | undefined): number => Number(/^before:[A-Z]+-?\d+:(\d+)$/.exec(records ?? '')?.[1] ?? 0);
/** The first group that builds one of the pages (or plans) this finding of the design review is about; null = the first group, no
    groups, its turn has come, or code cannot see it for sure: then the choice is not there. */
export function beforeGroup(pd: string, p: string, key: string): { nr: number; title: string } | null {
  const file = `${pd}/${p}${GROUPS_SUFFIX}`, groups = isFile(file) ? plannedGroups(raw(file)) : [], rows = rowsOf(lf(raw(`${pd}/${p}-DESIGN-REVIEW.md`))).filter((r) => r.cells[0] === key), c = rows[0]?.cells ?? [];
  if (rows.length !== 1 || c.length !== 9) return null;
  const known = [...new Set(groups.flatMap((g) => g.pages))], pages = (c[2] as string).replace(/`/g, '').split(/\s*[,;]\s*|\s+and\s+/).map((x) => x.trim()).filter((x) => x !== '');
  const plans = c.join(' ').match(/\b\d+(?:\.\d+)?-\d+(?=-PLAN)/g) ?? [], others = known.filter((x) => x.length > 1 && c.slice(3, 7).some((t) => t.includes(x)));
  if (pages.length === 0 || !pages.every((x) => known.includes(x))) return null;
  const at = [...[...pages, ...others].map((x) => groups.find((g) => g.pages.includes(x))?.nr ?? 0), ...plans.map((x) => groups.find((g) => g.plans.includes(`${x}-PLAN.md`))?.nr ?? 0)];
  const nr = Math.min(...at), g = groups.find((x) => x.nr === nr);
  return nr < 2 || g === undefined || mayWait(pd, p, nr) !== '' ? null : { nr, title: g.title.replace(/[|"]/g, ' ') };
}
/** The question about a finding of the design review, with that choice when it is one; it is recommended then. */
export function withGroup(q: Ask, pd: string, p: string): Ask {
  const key = leaveOf(q), g = /^[A-Z]+-?\d+$/.test(key) ? beforeGroup(pd, p, key) : null;
  if (g === null) return q;
  const option: Option = { label: `Mend it before group ${g.nr} is built`, effect: `the groups before it are built meanwhile. Then the build waits for the mend: group ${g.nr} ("${g.title}") is the first one that builds this page`, records: `before:${key}:${g.nr}` };
  return { ...q, options: [...q.options, option], recommended: q.options.length + 1 };
}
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

/** a file that only this one writes: what is left of it after a kill may go */
export const halfOf = (name: string): string => `.gsdt-foreman-leave-${name}.tmp`;
export const halves = (p: string): string[] => ['UI-LOOK', 'UX-AUDIT', 'DESIGN-REVIEW', 'FINDINGS', 'UI-SPEC', 'UI-NO'].map((x) => halfOf(`${p}-${x}.md`));
/** The new text of a file of the phase, whole or not at all: a kill leaves the old one. */
export function putWhole(file: string, text: string): void {
  const half = path.join(path.dirname(file), halfOf(path.basename(file)));
  writeFileSync(half, text);
  renameSync(half, file);
}
/** Told right before the file `name` changes, with the name of the new text beside it */
export type Note = (name: string, half: string) => void;
/** Whole or not at all: a foreman that is killed here leaves the old file, and the next one takes the half one away. False = somebody
    changed the file since it was read (`was`): nothing is written over them. */
export function put(file: string, was: string, now: string, note?: Note): boolean {
  if (was === now) return true;
  const name = path.basename(file), half = path.join(path.dirname(file), halfOf(name));
  writeFileSync(half, now);
  note?.(name, path.basename(half));
  if (raw(file) !== was) {
    rmSync(half, { force: true });
    return false;
  }
  renameSync(half, file);
  return true;
}
/** The text of the file with the owner's word on this finding, or without it (`owner` ''). */
function worded(t: string, f: Finding, owner: string, state = 'accepted'): string {
  const ls = t.split('\n'), end = (l: string): string => (l.endsWith('\r') ? '\r' : ''), bare = (l: string): string => l.replace(/\r$/, '').replace(/;\s*owner:[^:]*:.*$/i, '');
  if (/-UI-LOOK\.md$/i.test(f.file)) {
    const mine = uiLookAll(t).filter((x) => keyOf(x) === f.key && x.verdict === 'bad');
    // taken out of every copy of it at this place: an older answer, and what gsdt-ui look keeps under a line (`was:`). One left would hold again
    for (const x of owner === '' ? mine.filter((y) => ownersWord(y.text) && lookText(y) === f.text) : badOf(lf(t)).filter((y) => keyOf(y) === f.key)) {
      const l = ls[x.at] as string;
      ls[x.at] = `${owner === '' ? bare(l) : `${bare(l).trimEnd()}; ${owner}`}${end(l)}`;
    }
  } else for (const r of rowsOf(lf(t)).filter((x) => x.cells[0] === f.key)) {
    const l = ls[r.at] as string;
    if (owner !== '' || /^owner:/i.test(r.cells[8] ?? '')) ls[r.at] = `${l.split('|').slice(0, 7).join('|')}| ${owner === '' ? 'open | -' : `${state} | ${owner}`}${end(l)}`;
  }
  return ls.join('\n');
}
/** Does the owner's word stand on it, as the readers of that file count it? */
const holds = (t: string, f: Finding, state = ''): boolean =>
  state !== '' ? rowsOf(t).some((r) => r.cells[0] === f.key && r.cells[7] === state) :
  /-UI-LOOK\.md$/i.test(f.file) ? badOf(t).some((x) => keyOf(x) === f.key && ownersWord(x.text)) : exceptionRows(t).some((l) => cellsOf(l)[0] === f.key);

/** `group`: not left, but mended before that one is built */
export type OwnerWord = { id: string; words: string; group?: { nr: number; title: string } };
/** the file it stands in, and for a code review the commit of the review it stands under */
export type Written = { file: string; sha: string };
/** Sets the owner's word on this finding, or takes it out (`word` null); null = it is another finding now, and nothing is written.
    The finding is looked up in the very text that the new one is made from. */
function set(pd: string, p: string, f: Finding, word: OwnerWord | null, note?: Note): Written | null {
  const file = path.join(pd, f.file), same = (t: string): boolean => { const x = findingOf(f.file, lf(t), f.key); return typeof x !== 'string' && x.text === f.text; };
  for (let i = 0; i < 3; i++) { // somebody writes in it at this moment: look again, a few times
    if (CODE.test(f.key)) {
      // under a commit of the review stands what is said of the finding in that commit: nobody can change that one meanwhile
      const sha = savedBy(pd, file), to = `${pd}/${p}${FINDINGS_SUFFIX}`, was = raw(to);
      if (sha === '' || (word !== null && !committed(file)) || !same(reviewAt(pd, sha, file))) return null;
      const now = findingsSet(lf(was), p, 'code', shortSha(pd, sha), sha, f.key, word === null ? '' : `- code ${f.key}: declined — ${quoted(word.words)}`);
      if (findingsAnswers('code', sha, now).some((a) => a.id === f.key && a.verdict === 'declined') !== (word !== null)) return null;
      if (put(to, was, was.includes('\r\n') ? now.replace(/\n/g, '\r\n') : now, note)) return { file: to, sha };
    } else {
      const g = word?.group, was = raw(file), state = g === undefined ? '' : `before group ${g.nr}`;
      // the group they read about has to be the one that is there now
      if (g !== undefined && !plannedGroups(raw(`${pd}/${p}${GROUPS_SUFFIX}`)).some((x) => x.nr === g.nr && x.title.replace(/[|"]/g, ' ') === g.title && mayWait(pd, p, g.nr) === '')) return null;
      const now = worded(was, f, word === null ? '' : `owner: the owner (${word.id}): ${g === undefined ? '' : `${state} "${g.title}": `}${word.words.replace(/\|/g, '/')}`, g === undefined ? undefined : state);
      if (!same(was) || holds(lf(now), f, state) !== (word !== null)) return null;
      if (put(file, was, now, note)) return { file, sha: '' };
    }
  }
  return null;
}
/** a code review as that commit has it */
export const reviewAt = (pd: string, sha: string, file: string): string => lf(git(pd, ['show', `${sha}:./${path.basename(file)}`]).stdout);
const quoted = (words: string): string => `owner: "${words}"`;
/** Does this very "leave it" stand under this review in the findings file? */
export const leftUnder = (findings: string, sha: string, key: string, words: string): boolean =>
  findingsAnswers('code', sha, findings).some((a) => a.id === key && a.verdict === 'declined' && a.words === flat(quoted(words)));
/** The lines of a review of the screens with the owner's word on them that count now. */
export function leftIn(file: string): string[] {
  const t = lf(raw(file)), ls = t.split('\n');
  return /-UI-LOOK\.md$/i.test(file) ? badOf(t).filter((x) => ownersWord(x.text)).map((x) => ls[x.at] as string) : exceptionRows(t);
}
/** The findings of the reviews of the screens that stand as left and that these words name (no words: all of them); with a place, only the one there.
    A row with a number of the code review is none: the answer to it would be written into the code review (set). */
export function leftNamed(pd: string, p: string, words?: string): Finding[] {
  const says = (x: string): boolean => words === undefined || new RegExp(`(?<![\\w-])${x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`, 'i').test(words);
  const look = `${pd}/${p}-UI-LOOK.md`, audit = `${pd}/${p}-UX-AUDIT.md`, t = lf(raw(look)), rows = lf(raw(audit));
  // a place counts for its own rule only, also when the line there is not left any more
  const here = (x: LookLine): boolean => says(`${x.id} ${x.page} ${x.w}`), placed = uiLookLast(t).filter(here).map((x) => x.id);
  const lines = badOf(t).filter((x) => ownersWord(x.text) && says(x.id) && (here(x) || !placed.includes(x.id)));
  return [...lines.map((x) => findingOf(path.basename(look), t, keyOf(x))),
    ...exceptionRows(rows).map((l) => cellsOf(l)[0] as string).filter((k) => !CODE.test(k) && says(k)).map((k) => findingOf(path.basename(audit), rows, k))].filter((f) => typeof f !== 'string');
}
// a line without a stop at its end goes on in the next one: "Dont", and "leave UX-6" below it, are one sentence
const sentences = (words: string): string[] => words.replace(/([^.!;\s])[^\S\n]*\n\s*/g, '$1 ').split(/[.!;]+(?=\s|$)/).map((x) => x.trim()).filter((x) => x !== '');
// the only sentences code understands. Nothing is added here for a word more: what is not known is asked about
const NAME = '([A-Z]+-?\\d+)(?: (\\S+ \\d+)(?:px)?)?';
const LEAVE = new RegExp(`^(?:(?:please )?leave ${NAME}(?: (?:as it is|as is|alone|as I said))?|(?:please )?keep ${NAME} (?:as it is|as is)|${NAME} (?:stays|can stay|may stay)(?: (?:as it is|as is))?)$`, 'i');
const MEND = new RegExp(`^(?:please )?(?:mend|fix) ${NAME}(?: (?:now|too|after all))?$`, 'i');
const NOTHING = /^(?:yes|ok|thanks|the (?:pages|screens) are (?:right|fine))$/i; // says nothing about a finding
type Plain = { word: 'leave' | 'mend'; id: string; place: string };
/** What an answer in the owner's words says, when each of its sentences is a known one and no finding stands in two of them; else null. */
function plainly(words: string): Plain[] | null {
  const all = sentences(words).filter((x) => !NOTHING.test(x)).map((x): Plain | null => {
    const word = LEAVE.test(x) ? 'leave' : 'mend', m = (LEAVE.exec(x) ?? MEND.exec(x))?.slice(1).filter((y) => y !== undefined);
    return m === undefined ? null : { word, id: (m[0] as string).toUpperCase(), place: m[1] ?? '' };
  });
  return all.includes(null) || new Set(all.map((x) => x?.id)).size < all.length ? null : (all as Plain[]);
}
/**
 * What the owner's own words say of a finding they left before, when they say it plainly; '' = not sure, so they are asked: a question too
 * many is better than a "mend it" that nobody hears. `alone`: its number without the place means this finding and no other one (the caller looks).
 */
export function plainWord(words: string, f: Finding, alone: boolean): 'leave' | 'mend' | '' {
  const [id, ...place] = f.key.split(' '), x = plainly(words)?.find((y) => y.id === id);
  return x === undefined || (x.place === '' ? !alone : x.place.toLowerCase() !== place.join(' ').toLowerCase()) ? '' : x.word;
}
/** These words say nothing but that findings stay as they are. */
export const onlyLeaves = (words: string, left: { f: Finding; alone: boolean }[]): boolean => { const all = plainly(words) ?? []; return all.length > 0 && all.every((x) => left.some((y) => y.f.key.split(' ')[0] === x.id && plainWord(words, y.f, y.alone) === 'leave')); };
/** What to recommend when they are asked. To leave it only when each part that names it is a whole known form of that, and no part says mend
    without the number of another finding ("No, mend it"). Else to mend it: a wrong pick here is seen, a mend that nobody hears is not. */
export function leansLeave(words: string, f: Finding): boolean {
  const id = new RegExp(`(?<![\\w-])${(f.key.split(' ')[0] as string)}(?![\\w-])`, 'i'), parts = sentences(words).flatMap((x) => x.split(/,|\b(?:and|but)\b/i)).map((x) => x.trim());
  const mine = parts.filter((x) => id.test(x));
  return mine.length > 0 && mine.every((x) => LEAVE.test(x)) && !parts.some((x) => /\b(?:mend|fix|repair)\b/i.test(x) && !/\b[A-Z]+-?\d+\b/i.test(x));
}
/** The owner's word that stands on this finding now; '' = none. */
export function wordOn(pd: string, f: Finding): string {
  const line = leftIn(`${pd}/${f.file}`).find((l) => (/-UI-LOOK\.md$/i.test(f.file) ? badOf(lf(raw(`${pd}/${f.file}`))).some((x) => keyOf(x) === f.key && l.includes(x.text)) : cellsOf(l)[0] === f.key)) ?? '';
  return (/\bowner:[^:]*:\s*(.*?)[\s|]*$/i.exec(line)?.[1] ?? '').trim();
}
/** "Mend it after all" as a choice of its own for each of these: report, number and text go with it, so nobody reads them out of words. */
export const mendChoices = (left: Finding[]): Option[] => left.map((f) => {
  const what = f.text.split('\n')[0] as string;
  return { label: `Mend ${f.key} after all${left.some((x) => x !== f && x.key === f.key) ? ` (${f.file})` : ''}`, effect: `your "leave it" goes away and a job mends it; this is no yes. ${f.file}: ${what.length > 200 ? `${what.slice(0, 199)}…` : what}`, mends: f };
});
/** Writes the owner's word where the readers expect it: in the row, in the line, or under this review in <P>-FINDINGS.md. */
export const leaveIt = (pd: string, p: string, f: Finding, answer: OwnerWord, note?: Note): Written | null => set(pd, p, f, answer, note);
/** The last word was to mend it: the finding is open again. Older blocks of <P>-FINDINGS.md stay as they are. */
export const takeBack = (pd: string, p: string, f: Finding, note?: Note): Written | null => set(pd, p, f, null, note);
