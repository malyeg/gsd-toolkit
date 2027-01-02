// The late steps come first, then ONE round of the screens, then the owner's yes (docs/plan-late-screens.md, piece 2).
// lateScreens is THE answer to "may the screens wait?": gsdt-flow-next, the guard and, through flow-next, the foreman.
// It is no gate: the finish still refuses an old check. Tests: tests/node/late-steps.test.ts.
import { acceptStep } from './accept.ts';
import { baseRefs, changedAfter } from './code-changes.ts';
import { chomp, findMain, git, isFile } from './common.ts';
import { inspectReview, reviewRequired } from './design-review.ts';
import { savedBy } from './findings.ts';
import { codeAfterReview, TEST_FILE } from './proof.ts';
import { ROUND_LIMIT } from './ui-loop.ts';
import { uiCheckState, uiFm, uiLayoutSame, uiLookState } from './ui.ts';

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

/** words only: neither the code review nor security has anything to read in them */
const DOCS = /\.(?:md|txt|rst|adoc)$|(?:^|\/)LICENSE$/i;
/** `review`, `secure` = the files that changed after <P>-REVIEW.md and after <P>-SECURITY.md; `left` = the same, when the late reviews are used up */
export interface LateReviews { review: string[]; secure: string[]; left: string[] }

/**
 * One rule for every mend after secure: code review and security see the files that changed since their commit, before the yes, so
 * nobody is asked about code that nobody reviewed. Git's last commit of the report is the commit it saw (as the foreman counts); a
 * report that is not committed counts as it did. After ROUND_LIMIT late reviews since the owner last spoke (or a repair round began)
 * the list goes to the owner at the yes: no endless loop.
 */
export function lateReviews(main: string, checkout: string, pd: string, p: string): LateReviews {
  const none: LateReviews = { review: [], secure: [], left: [] }, review = `${pd}/${p}-REVIEW.md`, security = `${pd}/${p}-SECURITY.md`;
  if (!isFile(review) || !isFile(security)) return none;
  const code = (files: string[]): string[] => files.filter((f) => !TEST_FILE.test(f) && !DOCS.test(f));
  const seen = savedBy(checkout, security), first = chomp(git(checkout, ['log', '--diff-filter=A', '--format=%H', '--', security]).stdout).split('\n').at(-1) ?? '';
  if (seen === '' || first === '') return none;
  const out = { review: code(codeAfterReview(main, checkout, pd, p, true).product), secure: code(changedAfter(checkout, seen, baseRefs(main, checkout), []) ?? []) };
  if (out.review.length === 0 && out.secure.length === 0) return none;
  const spoke = ['UI-APPROVAL', 'UI-ROUNDS'].flatMap((x) => { const c = savedBy(checkout, `${pd}/${p}-${x}.md`); return c === '' ? [] : [`^${c}`]; });
  // a commit that only took the old review away (the foreman does that) is no review
  const used = chomp(git(checkout, ['log', '--diff-filter=AM', '--format=%H', 'HEAD', `^${first}`, ...spoke, '--', review]).stdout).split('\n').filter(Boolean).length;
  return used >= ROUND_LIMIT && out.review.length > 0 ? { ...none, left: [...new Set([...out.review, ...out.secure])] } : { ...out, left: [] };
}

/** <P>-REVIEW-FIX.md holds the fixes of an older review: a late one came after it, and what that one found is open. */
export function fixesOlder(checkout: string, pd: string, p: string): boolean {
  const review = `${pd}/${p}-REVIEW.md`, security = `${pd}/${p}-SECURITY.md`, at = (f: string, key: string): number => Date.parse(uiFm(f, key));
  if (!isFile(security) || !(at(review, 'reviewed') > at(`${pd}/${p}-REVIEW-FIX.md`, 'fixed_at'))) return false;
  // by git's order, not by the time: two commits can have one second
  const r = savedBy(checkout, review), s = savedBy(checkout, security);
  return s !== '' && (r === '' || (r !== s && git(checkout, ['merge-base', '--is-ancestor', s, r]).status === 0));
}
