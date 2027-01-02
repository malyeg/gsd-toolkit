// src/sheet.ts — the short sheet of a plan, made by code for its builder: docs/plan-thin-builder.md. Parts of the papers stand in it
// whole or not at all; what is left out is named, and so is what could not be found. Pure functions. Tests: tests/ts/p28-sheet.test.ts.
import { lf } from './common.ts';

export type Paper = { path: string; text: string };
export type SheetInput = { /** 11-10 */ plan: string; text: string; items: { id: string; text: string }[]; /** the files under <context>, without the SUMMARYs */ papers: Paper[]; summaries: Paper[]; /** files under <context> that are not there */ gone?: string[];
  /** a code file of the worktree, null = not there */ read: (path: string) => string | null; /** the same file on the day the plan was written; missing = as it is now */ then?: (path: string) => string | null; /** the rules of gsd-core that are no more what our builder was written from (src/builder.ts) */ rules?: string[]; /** letters */ most: number };
export type Sheet = { text: string; missing: string[]; /** still longer than `most` with all dropped that may be */ over: boolean };

const esc = (x: string): string => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const base = (f: string): string => f.slice(f.lastIndexOf('/') + 1);
/** AC#2, EX-10, D-29, T-11-303 */
const NUMBER = /(?<![\w#-])([A-Z]{1,5}[#-])(\d+(?:-\d+)*)(?![\w-])/g;
/** the line that says what a number means: "- EX-10: …", "| T-11-3 | … |", '- "D-29: …"' */
const says = (id: string): RegExp => new RegExp(`^[ \\t]*(?:[-*][ \\t]+|\\|[ \\t]*)?["'*]{0,3}${esc(id)}\\*{0,2}[ \\t]*(?::|\\||—)[ \\t]*(\\S.*)$`, 'm');

/** What each number means that the plan names but does not say itself. Missing = nobody says it, though these papers use such numbers. */
export function sheetIds(plan: string, items: SheetInput['items'], papers: Paper[]): { said: { id: string; text: string }[]; missing: string[] } {
  const t = lf(plan), all = papers.map((p) => lf(p.text)).join('\n'), said: { id: string; text: string }[] = [], missing: string[] = [];
  const found = [...new Map([...t.matchAll(NUMBER)].map((m) => [m[0], m[1] as string])).entries()].sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }));
  for (const [id, kind] of found) {
    if (says(id).test(t)) continue;
    const own = items.find((x) => x.id === id)?.text ?? says(id).exec(all)?.[1]?.replace(/[ \t]*\|[ \t]*$/, '').trim();
    if (own !== undefined) said.push({ id, text: own });
    else if (items.some((x) => x.id.startsWith(kind)) || new RegExp(`^[ \\t]*(?:[-*][ \\t]+|\\|[ \\t]*)?["'*]{0,3}${esc(kind)}\\d+\\*{0,2}[ \\t]*(?::|\\||—)`, 'm').test(all)) missing.push(id);
  }
  return { said, missing };
}

type Section = { head: string; text: string };
/** the `## ` parts of a paper; one inside a code block is an example */
function sections(text: string): Section[] {
  const all: Section[] = [];
  let fence = false;
  for (const l of lf(text).split('\n')) {
    if (/^\s*(```|~~~)/.test(l)) fence = !fence;
    const head = fence ? undefined : /^##[ \t]+(.*?)[ \t]*$/.exec(l)?.[1];
    if (head !== undefined) all.push({ head, text: l });
    else if (all.length > 0) (all.at(-1) as Section).text += `\n${l}`;
  }
  return all.map((x) => ({ head: x.head, text: x.text.trimEnd() }));
}
/** the pages that the plan itself names as its own (planner.ts writes that line) */
const pagesIn = (plan: string): string[] | null => {
  const line = /^Of \S+-UI-SPEC\.md read by heading: (.*?)(?:\. Before you change|$)/m.exec(lf(plan))?.[1];
  return line === undefined ? null : [...line.matchAll(/"## (Page: [^"]+)"/g)].map((m) => m[1] as string);
};
const plain = (x: string): string => x.replace(/`/g, '').toLowerCase();
/** Of the UI-SPEC: what holds for all pages, and the pages of this plan, whole. A plan without a page gets none. One that has no
 *  page headings cannot be cut: a plan that names a row of it gets all of it. */
export function uiPart(plan: string, ui: string): { text: string; taken: string[]; missing: string[] } {
  const pages = pagesIn(plan), all = sections(ui);
  if (!all.some((s) => /^Page:/i.test(s.head)) && /(?<![\w#])UI#\d/.test(plan)) return { text: lf(ui).trim(), taken: all.map((s) => s.head), missing: [] };
  if (pages === null) return { text: '', taken: [], missing: [] };
  const mine = all.filter((s) => s.head === 'Shared' || pages.some((p) => plain(p) === plain(s.head)));
  return { text: mine.map((s) => s.text).join('\n\n'), taken: mine.map((s) => s.head), missing: pages.filter((p) => !all.some((s) => plain(p) === plain(s.head))).map((p) => `"## ${p}" in the UI-SPEC`) };
}

/** the code files that the tasks say to read first, each once; the papers among them are what the sheet stands in for */
export const plannedReads = (plan: string): string[] => [...new Set([...lf(plan).matchAll(/<read_first>([\s\S]*?)<\/read_first>/g)]
  .flatMap((m) => (m[1] as string).split(/[,\n]/)).map((x) => x.trim().replace(/^[-@][ \t]*|`/g, '')).filter((x) => x !== '' && !/^\.planning\/.*\.md$/i.test(x)))];
const made = (plan: string): string[] => (/^files_modified:[ \t]*\[(.*)\]/m.exec(lf(plan))?.[1] ?? '').split(',').map((x) => x.trim().replace(/^["']|["']$/g, ''));
/** what a file offers others: its exports, or the outer functions and constants of a script that exports nothing */
function offers(ls: string[]): string[] {
  const pick = (re: RegExp): string[] => ls.flatMap((l, i) => (re.test(l) ? [`${i + 1}: ${l.length > 220 ? `${l.slice(0, 219)}…` : l}`] : []));
  const out = pick(/^export\b/);
  return out.length > 0 ? out : pick(/^(?:async )?(?:function|const|class|let)\b/);
}
/** Where the lines `a`-`b` of `was` stand in `now`, from 1. The same lines more than once: the neighbours they had must settle it, up to three on each side. A number = how often they stand there. */
function placeNow(was: string[], now: string[], a: number, b: number): { at: number } | number {
  let all = now.map((_l, i) => i + 1).filter((i) => was.slice(a - 1, b).every((l, k) => now[i - 1 + k] === l));
  const many = all.length;
  for (let k = 1; k <= 3 && all.length > 1; k++) all = all.filter((i) => was[a - 1 - k] === now[i - 1 - k] && was[b - 1 + k] === now[i - 1 + b - a + k]);
  return all.length === 1 ? { at: all[0] as number } : many;
}
/** The code that the plan speaks of, as it is now: what each file offers, and the lines around each place the plan names. Other plans moved
 *  lines since: a place is the text that stood there then (`then`), never the line that has its number now. */
export function codePart(plan: string, read: SheetInput['read'], then: SheetInput['read'] = read): { text: string; places: string; missing: string[] } {
  const t = lf(plan), own = made(plan), missing: string[] = [], files: string[] = [], places: string[] = [];
  const lines = (f: string, of = read): string[] | null => { const x = of(f); return x === null ? null : lf(x).replace(/\n$/, '').split('\n'); };
  for (const f of plannedReads(plan)) {
    const ls = lines(f);
    if (ls !== null) files.push(`### ${f} — ${ls.length} lines, ${(read(f) as string).length} letters\n${offers(ls).join('\n')}`.trimEnd());
    else if (own.includes(f)) files.push(`### ${f}: this plan makes it, or one before it was to`);
    else missing.push(`${f}, which the plan says to read first`);
  }
  for (const [at, f = '', from = '', to = from] of new Map([...t.matchAll(/(?<![\w/.-])((?:[\w.-]+\/)+[\w.-]+\.(?!md\b)\w+):(\d+)(?:[-–](\d+))?/g)].map((m) => [m[0], m])).values()) {
    const ls = lines(f), was = lines(f, then), a = Number(from), b = Math.max(a, Number(to || from));
    if (ls === null) { missing.push(`${at} (there is no such file)`); continue; }
    if (was === null) { missing.push(`${at} (the file was not there when the plan was written)`); continue; }
    if (a < 1 || b > was.length) { missing.push(`${at} (the file had ${was.length} lines)`); continue; }
    const now = placeNow(was, ls, a, b), said = `"${(was[a - 1] as string).trim().slice(0, 80)}"`;
    if (typeof now === 'number') missing.push(`${at} (${now === 0 ? `not there any more; when the plan was written it said: ${said}` : `stands there ${now} times now, and it is not clear which was meant: ${said}`})`);
    else places.push(`### ${at}${now.at === a ? '' : `, now line${b > a ? `s ${now.at}-${now.at + b - a}` : ` ${now.at}`}`}\n${ls.slice(Math.max(0, now.at - 3), now.at + b - a + 2).map((l, i) => `${Math.max(1, now.at - 2) + i}: ${l}`).join('\n')}`);
  }
  return { text: files.join('\n\n'), places: places.join('\n\n'), missing };
}

/** the parts of a SUMMARY that speak to the plans after it */
const FOR_LATER = /\bdeviations?\b|\blater plans?\b|^next phase\b/i;
/** What an earlier plan left for others: what it made, how, what it settled, what it did other than planned, and what it says to the plans after it. */
function leftBy(s: Paper, deviations = true): string {
  const t = lf(s.text), front = /^---\n([\s\S]*?)\n---/.exec(t)?.[1] ?? '';
  const key = (k: string): string => new RegExp(`^${k}:.*(?:\\n(?:[ \\t]+|- ).*)*`, 'm').exec(front)?.[0] ?? '';
  const stack = key('tech-stack').split('\n'), i = stack.findIndex((l) => /^[ \t]+patterns:/.test(l)), deep = /^[ \t]*/.exec(stack[i] ?? '')?.[0].length ?? 0;
  const end = stack.findIndex((l, k) => k > i && /^[ \t]*[\w-]+:/.test(l) && (/^[ \t]*/.exec(l)?.[0].length ?? 0) <= deep);
  const patterns = (i < 0 ? /^tech-stack:[ \t]*\{.*?(patterns:[ \t]*\[.*?\])/.exec(stack[0] as string)?.[1] ?? '' : stack.slice(i, end < 0 ? undefined : end).join('\n').trim()).replace(/^patterns:[ \t]*\[[ \t]*\]$/, '');
  return [`### ${base(s.path)}`, key('provides'), patterns, key('key-decisions'), key('patterns-established'), ...sections(t).filter((x) => FOR_LATER.test(x.head) && (deviations || !/\bdeviations?\b/i.test(x.head))).map((x) => x.text.replace(/^##/, '###'))].filter((x) => x !== '').join('\n');
}

const LOOK = 'Open one of them only when this sheet and the plan leave a question open, and then only the part you need, by its heading.';
export function sheetOf(o: SheetInput): Sheet {
  const ui = o.papers.find((p) => /-UI-SPEC\.md$/i.test(p.path)), ids = sheetIds(o.text, o.items, o.papers), screens = uiPart(o.text, ui?.text ?? ''), code = codePart(o.text, o.read, o.then);
  const missing = [...ids.missing, ...screens.missing, ...code.missing, ...(o.gone ?? []).map((f) => `${f}, which the plan lists under <context>`)];
  const rest = [...o.papers, ...o.summaries].map((p) => {
    const heads = sections(p.text).map((s) => s.head).filter((h) => (p === ui ? !screens.taken.includes(h) : o.papers.includes(p) || !FOR_LATER.test(h)));
    return `- ${p.path} (${p.text.length} letters): ${heads.length === 0 ? 'no headings' : heads.join(', ')}`;
  });
  const before = o.summaries.map((s) => leftBy(s)), names = (a: Paper[]): string => a.map((s) => base(s.path)).join(', ');
  /** without the deviations of the first `short` earlier plans, and without the first `cut` of them: the last ones are the nearest */
  const make = (short: number, cut: number, places = true): string => [
    `# Sheet of plan ${o.plan}`,
    'Made by code from the papers and the code as they are now. It stands in for the files that the plan lists under <context>, and for reading the whole files under <read_first>. A file that you change you read before you change it. The plan itself you read whole.',
    '# 1. What the numbers in the plan say',
    ids.said.map((x) => `- ${x.id}: ${x.text}`).join('\n') || 'The plan says each of its numbers itself.',
    '# 2. The screens',
    screens.text || 'This plan names no page of the UI-SPEC.',
    '# 3. The code',
    [code.text || 'The plan names no file to read first.', places ? code.places : 'Left out, it was too long: the lines around the places that the plan names. Open those places yourself.'].filter((x) => x !== '').join('\n\n'),
    '# 4. What earlier plans left you',
    [...(cut > 0 ? [`Left out, it was too long: what these earlier plans left you. Read in ${names(o.summaries.slice(0, cut))}: provides, patterns, key-decisions, patterns-established, "Deviations from Plan", "For later plans" and "Next Phase Readiness".`] : []), ...(short > cut ? [`Left out, it was too long: "Deviations from Plan" of ${names(o.summaries.slice(cut, short))}.`] : []), ...o.summaries.slice(cut).map((s, i) => (i + cut < short ? leftBy(s, false) : before[i + cut] as string))].join('\n\n') || 'This plan waits for no other.',
    '# 5. What is not in this sheet',
    rest.length === 0 ? 'Nothing: the plan lists no other paper.' : `${LOOK}\n${rest.join('\n')}`,
    '# 6. Not found',
    missing.length === 0 ? 'Nothing of what code looks for: numbers like AC#2 and EX-10, pages of the UI-SPEC, files to read first, and places like server/app.ts:12. Not looked for: places in papers (.md), and files named without their folder.'
      : `The plan names these, and code could not find them. Look them up yourself before you build on them.\n${missing.map((x) => `- ${x}`).join('\n')}\n\nCopy this line into your SUMMARY, under "Issues Encountered":\nSheet: not found: ${missing.join('; ')}`,
    ...(o.rules === undefined || o.rules.length === 0 ? [] : ['# 7. Rules of gsd-core that changed', `They changed after your own rules were written from them. Read each of them under ~/.claude, only that part. Where it says something new, it counts.\n${o.rules.map((x) => `- ${x}`).join('\n')}`]),
  ].join('\n\n') + '\n';
  const n = before.length, upTo = [...Array(n + 1).keys()], last = make(n, n, false);
  const text = [...upTo.map((i) => make(i, 0)), ...upTo.map((i) => make(n, i)), last].find((x) => x.length <= o.most) ?? last;
  return { text, missing, over: text.length > o.most };
}
