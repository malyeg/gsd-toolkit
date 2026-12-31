// src/last-look.ts — the look at all plans of a phase in groups, once, right before the build: two fresh readers with every word of the
// plans. Its result stands in <P>-LAST-LOOK.md. That file is what "once" means: only a phase that is planned anew loses it.
// docs/plan-big-phases.md. Tests: tests/ts/p26-last-look.test.ts.
import { readdirSync, readFileSync } from 'node:fs';
import { isFile, plansHash } from './common.ts';
import { GROUPS_SUFFIX, readGroups } from './plan-groups.ts';

export const LAST_LOOK_SUFFIX = '-LAST-LOOK.md';
/** none: this phase has no such look; missing: nobody looked; part: it was cut off and can go on; done */
export type LastLook = { state: 'none' | 'missing' | 'part' | 'done'; /** a plan is another one since the look: no gate, one line */ byHand: boolean };

export function lastLook(pd: string, P: string): LastLook {
  const is = (state: LastLook['state'], byHand = false): LastLook => ({ state, byHand });
  if (!isFile(`${pd}/${P}${GROUPS_SUFFIX}`)) return is('none');
  if (readGroups(readFileSync(`${pd}/${P}${GROUPS_SUFFIX}`, 'utf8')).groups.filter((g) => g.plans.length > 0).length < 2) return is('none');
  if (readdirSync(pd).some((f) => f.startsWith(`${P}-`) && f.endsWith('-SUMMARY.md'))) return is('none');
  const file = `${pd}/${P}${LAST_LOOK_SUFFIX}`;
  if (!isFile(file)) return is('missing');
  const head = /^---\r?\n([\s\S]*?)\r?\n---/.exec(readFileSync(file, 'utf8'))?.[1] ?? '';
  const look = /^look: (done|part)\s*$/m.exec(head)?.[1], plans = /^plans: ([0-9a-f]{64})\s*$/m.exec(head)?.[1];
  if (look === undefined || plans === undefined) return is('missing');
  return is(look as 'done' | 'part', look === 'done' && plans !== plansHash(pd, P));
}

/** The file: `lines` = what is left, one line for each. */
export function lastLookText(P: string, look: 'done' | 'part', plans: string, lines: string[]): string {
  return `---\nlook: ${look}\nplans: ${plans}\n---\n\n# Phase ${P}: the last look at all plans before the build\n\n${lines.length === 0 ? 'Nothing serious is left.' : lines.map((x) => `- ${x}`).join('\n')}\n`;
}
