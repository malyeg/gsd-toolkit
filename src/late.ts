// The late steps come first, then ONE round of the screens, then the owner's yes (docs/plan-late-screens.md, piece 2).
// lateScreens is THE answer to "may the screens wait?": gsdt-flow-next, the guard and, through flow-next, the foreman.
// It is no gate: the finish still refuses an old check. Tests: tests/node/late-steps.test.ts.
import { acceptStep } from './accept.ts';
import { findMain } from './common.ts';
import { inspectReview, reviewRequired } from './design-review.ts';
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
