// `gsdt-worktree-guard --full-run --global` — the user hook on Bash that counts full test runs (src/full-run.ts).
// src/launch.mjs loads it in place of the guard: it runs often, and needs none of the guard's rules.
import { readFileSync } from 'node:fs';
import { fullRunHook } from '../full-run.ts';

export function main(): number {
  const r = fullRunHook(readFileSync(0, 'utf8'));
  process.stdout.write(r.stdout);
  process.stderr.write(r.stderr);
  return r.rc;
}
