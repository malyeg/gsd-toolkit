// gsdt-foreman — runs one phase by itself: gives out the jobs one at a time, checks what each left, and calls the
// owner when a decision is needed. docs/plan-foreman.md, docs/plan-foreman-part1.md.
// Launcher: bin/gsdt-foreman -> src/launch.mjs foreman.
import { watchJob } from '../foreman-job.ts';

export async function main(argv: string[]): Promise<number> {
  if (argv[0] === '--watch' && argv[1] !== undefined) return watchJob(argv[1]);
  process.stderr.write('gsdt-foreman is being built: docs/plan-foreman-part1.md\n');
  return 64;
}
