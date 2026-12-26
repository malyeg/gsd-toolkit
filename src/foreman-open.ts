// src/foreman-open.ts — a plan that is written but not ready to build (planOpen, src/common.ts): its open faults as
// questions to the owner, and the owner's "leave it" written into the plan by code, so that no paid run is needed for
// that. docs/plan-foreman-part3.md, C. Tests: tests/ts/p22-foreman.test.ts, tests/node/foreman.test.ts.
import { PLAN_OPEN } from './common.ts';
import { flat } from './planner.ts';
import type { Ask } from './questions.ts';

export type Fault = { file: string; id: string; text: string };
export const LEFT = '## Left as it is: the owner said so';
/** one question for each fault, with its own words; they hold for these plan files only, so a number that is given anew takes no answer along */
export const openAsks = (n: string, faults: Fault[]): Ask[] => faults.map((f, i) => ({
  text: `The plan of phase ${n} is written, but not ready to build${faults.length > 1 ? ` (${i + 1} of ${faults.length})` : ''}. Its last look found this and could not close it:\n${f.id}: ${f.text}`,
  findings: [f.id], recommended: 1,
  options: [{ label: 'Mend it', effect: 'the planner changes the plan for this before anything is built' }, { label: 'Leave it as it is', effect: 'the phase is built with this fault, and the plan says that you chose it', leaves_out: [f.id] }],
}));

/** The plan file with its open faults left by the owner (`words` by id). A fault that has no word stays open: then the text is as it was. */
export function leftText(text: string, words: Map<string, string>): string {
  const eol = text.includes('\r\n') ? '\r\n' : '\n', ls = text.split(/\r?\n/), out: string[] = [];
  let on = false;
  for (const l of ls) {
    if (l === PLAN_OPEN) {
      on = true;
      out.push(LEFT, '', 'The last look at this plan found these. The owner read them and lets them be: build the plan as it says, and do not mend them on the way.', '');
      continue;
    }
    if (/^(#|<)/.test(l)) {
      if (on) out.push('');
      on = false;
    }
    if (!on) {
      out.push(l);
      continue;
    }
    const m = /^- (F\d+): (.+)$/.exec(l);
    if (m === null) continue;
    const w = words.get(m[1] as string);
    if (w === undefined) return text;
    out.push(`${l} — owner: "${flat(w).replace(/"/g, "'")}"`);
  }
  return `${out.join(eol).replace(/(\r?\n)+$/, '')}${eol}`;
}
