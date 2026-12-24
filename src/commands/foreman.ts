// gsdt-foreman — runs one phase by itself: gives out the jobs one at a time, checks what each left, and calls the
// owner when a decision is needed. docs/plan-foreman.md, docs/plan-foreman-part1.md.
// Launcher: bin/gsdt-foreman -> src/launch.mjs foreman.
import { watchJob } from '../foreman-job.ts';
import { Halt, runForeman } from '../foreman-run.ts';
import { answerQuestion, waiting } from '../questions.ts';
import { err, out } from '../stdio.ts';

export const HELP = `gsdt-foreman — EXPERIMENTAL (part 1): takes a planned phase through review,
your answer, replan and execute, then stops. Run it in the phase's worktree.

  gsdt-foreman <N> [--no-wait]   run; --no-wait ends (exit 3) when it needs you
  gsdt-foreman questions         what waits for your answer, in every project
  gsdt-foreman answer <id> <number or words>
`;

export async function main(argv: string[]): Promise<number> {
  const [a = '', ...rest] = argv;
  if (a === '--watch' && rest[0] !== undefined) return watchJob(rest[0]);
  if (a === '' || a === '-h' || a === '--help') return out(HELP), a === '' ? 64 : 0;
  if (a === 'questions') {
    const qs = waiting();
    out(qs.length === 0 ? 'no open questions\n' : qs.map((q) => `${q.id}  (${q.set.project}, phase ${q.set.phase})\n${q.text}\n${q.options.map((x, i) => `  ${i + 1}. ${x.label}${i + 1 === q.recommended ? ' (recommended)' : ''}: ${x.effect}`).join('\n')}\n`).join('\n'));
    return 0;
  }
  if (a === 'answer') {
    const r = answerQuestion(rest[0] ?? '', rest.slice(1).join(' '), process.env.CLAUDECODE || process.env.CODEX_THREAD_ID ? 'chat' : 'terminal');
    if (!r.ok) return err(`✖ ${r.why}\n`), 1;
    out(`✔ saved for ${r.answer.id}: ${r.answer.words}\n`);
    return 0;
  }
  const extra = rest.filter((x) => x !== '--no-wait');
  if (!/^\d+(\.\d+)?$/.test(a) || extra.length > 0) return err(`✖ not understood: ${argv.join(' ')}\n${HELP}`), 64;
  try {
    return await runForeman({ n: a, cwd: process.cwd(), wait: !rest.includes('--no-wait'), say: (l) => out(`${l}\n`), popup: () => {} });
  } catch (e) {
    if (!(e instanceof Halt)) throw e;
    err(`✖ ${e.message}\n`);
    return 1;
  }
}
