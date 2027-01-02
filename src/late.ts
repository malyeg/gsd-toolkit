// The late steps come first, then ONE round of the screens, then the owner's yes (docs/plan-late-screens.md, piece 2).
// lateScreens is THE answer to "may the screens wait?": gsdt-flow-next, the guard and, through flow-next, the foreman.
// It is no gate: with ui_gates = strict the finish still refuses an old check, else it warns. Tests: tests/node/late-steps.test.ts.
import { acceptStep } from './accept.ts';
import { baseRefs, beside, changedAfter, plainFile } from './code-changes.ts';
import { chomp, findMain, git, isFile } from './common.ts';
import { inspectReview, reviewRequired } from './design-review.ts';
import { savedBy } from './findings.ts';
import { codeAfterReview } from './proof.ts';
import { ROUND_LIMIT } from './ui-loop.ts';
import { uiCheckState, uiExempt, uiFm, uiGates, uiLayoutSame, uiLookState, uiPhaseScreens } from './ui.ts';

/**
 * true = the screens were judged as a whole once (a check that passed, its look, the live audit, the owner test, nothing open),
 * and since then only code changed. Then the review fixes, validate and secure come before the next check, so one round sees all
 * late mends. Anything else (failed, missing, could not run, a changed layout or requirement, a finding) is done first, as ever.
 */
export function lateScreens(checkout: string, pd: string, p: string, main: string = findMain(checkout) || checkout, env?: NodeJS.ProcessEnv): boolean {
  const check = `${pd}/${p}-UI-CHECK.md`;
  if (uiCheckState(checkout, pd, p, '', env) !== 'stale' || uiFm(check, 'status') !== 'passed' || !uiLayoutSame(pd, p, uiFm(check, 'code'), env)) return false;
  if (uiLookState(checkout, pd, p) !== 'complete') return false;
  if (reviewRequired(pd, p) && inspectReview(checkout, pd, p, 'audit').problem !== '') return false;
  return !acceptStep(checkout, pd, p, main, env).open;
}

/** `review`, `secure` = the files that <P>-REVIEW.md and <P>-SECURITY.md did not surely see; `left` = the same, when the late reviews are used up;
 *  `loose` = this report was never committed: git cannot say what it saw; `bare` = of all these the ones that git does not know */
export interface LateReviews { review: string[]; secure: string[]; left: string[]; bare: string[]; loose: '' | 'REVIEW' | 'SECURITY' }

const inLine = (checkout: string, a: string, b: string): boolean => git(checkout, ['merge-base', '--is-ancestor', a, b]).status === 0;
const list = (checkout: string, a: string[]): string[] => git(checkout, a).stdout.split('\0').map((x) => x.replace(/^\n+/, '')).filter(Boolean);
const OUTSIDE = ['--', '.', ':(exclude).planning'];
const firstOf = (checkout: string, file: string): string => chomp(git(checkout, ['log', '--diff-filter=A', '--format=%H', '--', file]).stdout).split('\n').at(-1) ?? '';
/** `file@blob` of a file as it is now: what the owner let go counts until the file changes */
export const fileNow = (checkout: string, f: string): string => `${f}@${isFile(`${checkout}/${f}`) ? chomp(git(checkout, ['hash-object', '--', f]).stdout).slice(0, 12) : 'gone'}`;
/** the files that nobody reviewed and the owner let go: the `left:` line of <P>-UI-APPROVAL.md, written by `gsdt-ui approve` */
export function letGo(pd: string, p: string): string[] {
  try { const x = JSON.parse(uiFm(`${pd}/${p}-UI-APPROVAL.md`, 'left') || '[]') as unknown; return Array.isArray(x) ? x.filter((y): y is string => typeof y === 'string') : []; } catch { return []; }
}
/** of those the ones that are still as they were let go */
export const leftByOwner = (checkout: string, pd: string, p: string): string[] => letGo(pd, p).map((x) => x.replace(/@[^@]*$/, '')).filter((f) => letGo(pd, p).includes(fileNow(checkout, f)));

/**
 * One rule for every mend after secure: code review and security see the files that changed since their commit, before the yes, so nobody is
 * asked about code that nobody reviewed. A file counts as seen only when that is sure, by git's order and never by a date: not when it came in
 * the report's own commit, is not committed, or when only other words of an old review changed (its `reviewed:` stayed). In doubt it costs one
 * review more. After ROUND_LIMIT late reviews since the owner last spoke (or a repair round began) the files belong to the yes: the owner lets
 * them go, or asks for one more round. No endless loop, and never silence.
 */
export function lateReviews(main: string, checkout: string, pd: string, p: string): LateReviews {
  const none: LateReviews = { review: [], secure: [], left: [], bare: [], loose: '' }, review = `${pd}/${p}-REVIEW.md`, security = `${pd}/${p}-SECURITY.md`;
  if (!isFile(review) || !isFile(security)) return none;
  const seen = savedBy(checkout, security), first = firstOf(checkout, security), last = savedBy(checkout, review);
  if (last === '' || seen === '' || first === '') return { ...none, loose: last === '' ? 'REVIEW' : 'SECURITY' };
  const gone = new Set(letGo(pd, p)), open = list(checkout, ['ls-files', '-z', '-o', '--exclude-standard', ...OUTSIDE]);
  const code = (files: string[]): string[] => [...new Set([...files, ...open])].filter((f) => !plainFile(f) && !(gone.size > 0 && gone.has(fileNow(checkout, f)))).sort();
  // a day alone cannot tell two reviews of one day apart
  const dated = !/\d:\d\d/.test(uiFm(review, 'reviewed')) ? last : chomp(git(checkout, ['log', '-1', '-G', '^reviewed:', '--format=%H', '--', review]).stdout) || last;
  const since = (c: string): string[] => changedAfter(checkout, c, baseRefs(main, checkout), []) ?? [];
  const out = {
    review: code([...codeAfterReview(main, checkout, pd, p, true).all, ...beside(checkout, last), ...(dated === last ? [] : since(dated))]),
    secure: code([...since(seen), ...beside(checkout, seen)]),
  };
  if (out.review.length === 0 && out.secure.length === 0) return none;
  none.bare = code(open).filter((f) => open.includes(f));
  const spoke = ['UI-APPROVAL', 'UI-ROUNDS'].flatMap((x) => { const c = savedBy(checkout, `${pd}/${p}-${x}.md`); return c === '' ? [] : [`^${c}`]; });
  // a commit that only took the old review away (the foreman does that) is no review
  const used = chomp(git(checkout, ['log', '--diff-filter=AM', '--format=%H', 'HEAD', `^${first}`, ...spoke, '--', review]).stdout).split('\n').filter(Boolean).length;
  return used >= ROUND_LIMIT && out.review.length > 0 ? { ...none, left: [...new Set([...out.review, ...out.secure])] } : { ...none, ...out };
}

/** is the phase held to lateReviews: its screens are checked, and its reviews are not on the base from before */
export const heldLate = (main: string, checkout: string, pd: string, p: string, env?: NodeJS.ProcessEnv): boolean => uiPhaseScreens(pd, p) && uiGates(main, env) !== 'off' && !uiExempt(checkout, pd, p, env);
/** lateReviews for such a phase. Else nothing. */
export function lateFiles(main: string, checkout: string, pd: string, p: string, env?: NodeJS.ProcessEnv): LateReviews {
  return heldLate(main, checkout, pd, p, env) ? lateReviews(main, checkout, pd, p) : { review: [], secure: [], left: [], bare: [], loose: '' };
}

/** what a question about the yes is about beside the sheet: these files as they are now, let go or not */
export const nobodySaw = (main: string, checkout: string, pd: string, p: string): string[] => [...new Set([...lateFiles(main, checkout, pd, p).left, ...leftByOwner(checkout, pd, p)])].sort().map((f) => fileNow(checkout, f));
/** all of them by name, never "and 3 more": a yes lets each of them go */
export const named = (files: string[]): string => files.map((x) => x.replace(/[\x00-\x1f\x7f]+/g, ' ')).join(', ');
/** What the proof says and the finish says before it merges, in words: never as good, and no gate ([] = nothing) */
export function lateWords(main: string, checkout: string, pd: string, p: string): string[] {
  const by = leftByOwner(checkout, pd, p), { review, secure, left } = lateFiles(main, checkout, pd, p);
  const open = [...new Set([...review, ...left])], unsafe = secure.filter((x) => !open.includes(x));
  return [
    ...(by.length > 0 ? [`not reviewed, left by the owner: ${named(by)}`] : []),
    ...(open.length > 0 ? [`not reviewed, and the owner was not asked: ${named(open)} (changed after the code review)`] : []),
    ...(unsafe.length > 0 ? [`not seen by the security check: ${named(unsafe)}`] : []),
  ];
}

/** <P>-REVIEW-FIX.md holds the fixes of an older review: a late one came after it, or in the same commit, and what that one found is open. By git's order only. */
export function fixesOlder(checkout: string, pd: string, p: string): boolean {
  const [review, fix, security] = ['REVIEW', 'REVIEW-FIX', 'SECURITY'].map((x) => `${pd}/${p}-${x}.md`) as [string, string, string];
  const r = savedBy(checkout, review), x = savedBy(checkout, fix), s = firstOf(checkout, security);
  return r !== '' && x !== '' && s !== '' && !inLine(checkout, r, s) && inLine(checkout, x, r);
}
