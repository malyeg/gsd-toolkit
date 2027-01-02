// gsdt-foreman — runs one phase by itself: gives out the jobs one at a time, checks what each left, and calls the
// owner when a decision is needed. docs/plan-foreman.md, docs/plan-foreman-part1.md.
// Launcher: bin/gsdt-foreman -> src/launch.mjs foreman.
import { askCheck, askTool } from '../foreman-check.ts';
import { acceptBoxed } from '../foreman-accept.ts';
import { watchJob } from '../foreman-job.ts';
import { Halt, foremanStatus, runForeman } from '../foreman-run.ts';
import { answerQuestion, ownerOnly, questionText, waiting } from '../questions.ts';
import { err, out } from '../stdio.ts';
import { notify } from './notify.ts';

/** A banner on the screen, on top of the text in the window. */
const popup = (text: string): void => {
  if (process.env.GSDT_NO_POPUP !== '1') notify('gsdt-foreman', text);
};

export const HELP = `gsdt-foreman — EXPERIMENTAL: takes a phase from its brief to the plan, and
on through review, build and the late steps, up to "ready to finish". It stops for
your decisions. At the end it asks whether to merge: only your yes, for that one
commit, starts gsdt-finish. Run it in the phase's worktree; after a finish that was
cut off also in the main checkout: it looks first whether the phase landed.
A plan that is not ready to build: you say for each open fault, mend it or leave it.

FOR A FAKE PROJECT ONLY for now: it has known faults, and your word can be
counted for something you did not see (docs/plan-foreman-part2.md, the end).

  gsdt-foreman <N> [--no-wait]   run; --no-wait ends (exit 3) when it needs you
  gsdt-foreman <N> --seen <job>  go on after a job that went too far: you looked at it
  gsdt-foreman status <N>        the next step, open questions, time and cost
  gsdt-foreman questions         what waits for your answer, in every project
  gsdt-foreman answer <id> <number or words>
  gsdt-foreman check [args]      in a job only: run foreman_check (.gsd.conf) beside it
  gsdt-foreman tool <name> …     in a job only: a late tool that needs a browser or the reviewer
`;

export async function main(argv: string[]): Promise<number> {
  let [a = '', ...rest] = argv;
  if (a === '--watch' && rest[0] !== undefined) return watchJob(rest[0]);
  if (a === '--accept' && rest[0] !== undefined) return acceptBoxed(rest[0], process.env as Record<string, string>);
  if (a === '' || a === '-h' || a === '--help') return out(HELP), a === '' ? 64 : 0;
  if ((a === 'check' || a === 'tool') && rest.length === 1 && ['-h', '--help'].includes(rest[0] as string)) return out(HELP), 0; // handed on, it ran all the browser tests
  if (a === 'check' || a === 'tool') {
    const r = await (a === 'check' ? askCheck : askTool)(rest);
    return out(r.text), r.code;
  }
  if (a === 'questions') {
    const qs = waiting();
    out(qs.length === 0 ? 'no open questions\n' : qs.map((q) => `${q.id}  (${q.set.project}, phase ${q.set.phase})\n${questionText(q)}\n`).join('\n'));
    return 0;
  }
  if (a === 'answer') {
    const r = answerQuestion(rest[0] ?? '', rest.slice(1).join(' '), process.env.CLAUDECODE || process.env.CODEX_THREAD_ID ? 'chat' : 'terminal');
    if (!r.ok) return err(`✖ ${r.why}\n`), 1;
    out(`✔ saved for ${r.answer.id}: ${r.answer.words}\n`);
    return 0;
  }
  const status = a === 'status';
  if (status) [a, rest] = [rest[0] ?? '', rest.slice(1)];
  const at = rest.indexOf('--seen');
  const seen = at >= 0 && !status ? (rest.splice(at, 2)[1] ?? '') : undefined;
  const extra = rest.filter((x) => x !== '--no-wait');
  if (!/^\d+(\.\d+)?$/.test(a) || extra.length > 0 || seen === '') return err(`✖ not understood: ${argv.join(' ')}\n${HELP}`), 64;
  const no = status ? '' : ownerOnly('gsdt-foreman');
  if (no !== '') return err(`✖ ${no}\n`), 1;
  try {
    if (status) return out(`${foremanStatus(a, process.cwd())}\n`), 0;
    out('⚠ gsdt-foreman is for a fake project only for now: known faults, see gsdt-foreman --help\n');
    return await runForeman({ n: a, cwd: process.cwd(), wait: !rest.includes('--no-wait'), ...(seen === undefined ? {} : { seen }), say: (l) => out(`${l}\n`), popup });
  } catch (e) {
    if (!(e instanceof Halt)) throw e;
    err(`✖ ${e.message}\n`);
    return 1;
  }
}
