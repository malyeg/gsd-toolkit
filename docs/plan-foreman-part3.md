# Build plan: gsdt-foreman part 3, the finish after the owner's yes

Status: **plan** (2026-12-25), nothing built. Vision: [plan-foreman.md](plan-foreman.md), "How it works" 7. Before it:
[part 2](plan-foreman-part2.md), ["leave it"](plan-foreman-leave-it.md). Stubs only, no paid run. `gsdt-foreman` stays "for a fake
project only".

- **A. A money limit in the foreman: not built, the owner's choice of 2026-12-25** ("if we need it we could add it later"). The time limits,
  the tries and the repair rounds stay as they are. Two facts for later, so that nobody has to find them again: while a job runs, the
  output tokens in Claude's stream are far too low (260 live, 12,983 at the end), so a sum made live is too small; and `claude` has a flag
  `--max-budget-usd` (print mode only), not tried: how it ends a job, and whether its helpers count, is not known.
- **B. The finish:** below.
- **C. The open faults of a plan that is not ready** (exit 3 of `gsdt-plan`, "Open: not ready to build") are shown to the owner. Last, and
  only once that check of the planner is on main.

## B. The finish

Today the foreman ends with "ready to finish: gsdt-finish is yours". From now on it asks, and after the yes it runs `gsdt-finish` itself.

### The question

Asked when `gsdt-flow-next` says `done` (or only `film` is left) and nothing else is open. With `foreman_until = execute` it stays as today.

- It shows: the short form of the proof with each warning (`phaseProof`), the whole page as a file in the foreman's own folder, what is
  still open by hand (not tested, put off, no video), which branch goes into which base and that it is pushed, commits of the local base
  that origin does not have yet (they go along), and that the project's tests run with the owner's own rights, as in every `gsdt-finish`.
- "Yes, merge it" / "Not yet". Yes is recommended only when no proof is missing, old or failed and every finding has its answer.
- Own words are **not** a yes: nothing is merged, the foreman repeats them and ends.
- Changes in the worktree that are not committed: no question, it stops and names them.

### What the yes is for

- The question carries the full commit of the branch, the branch and the base. The yes holds for exactly these. Another commit, or another
  base in `.gsd.conf`: that question is closed and a new one asked. An answer to the old one is refused (`gsdt-foreman answer`).
- `gsdt-finish` takes minutes (tests) before it merges, and merges the branch by its name. So it gets a flag that can only refuse more:
  `gsdt-finish <branch> --commit <sha>`: another commit at the start, or right before the merge, ends it with nothing merged.
- Only the foreman's code reads the answer and starts the program. A job cannot answer (`GSDT_JOB`), cannot write the foreman's folder and
  cannot push; no question of a job can have the step `finish`.

### The run

- Command: `gsdt-finish <branch> --repo <main> --commit <sha>`, an argument array, in the main checkout. `GSD_SKIP_*`, `GSD_LOCK_HELD` and
  `GSDT_JOB` are taken out of its environment. No other flag. Its gates are as they are.
- It is a program of its own with its own process group and a log file, so Ctrl-C or the death of the foreman never cuts a merge in half.
  Its process is written down, and in the writer lock, **before** it may start (the `HOLD` of the jobs). The foreman shows its lines.
- The end is judged by looking, not by the exit code: `git fetch`, then: is the commit in `origin/<base>` (without an origin: in `<base>`)?

| Landed | Exit | Then |
|---|---|---|
| yes | 0 | "phase N is in main", the question is used, exit 0 |
| yes | other | "it IS merged and pushed, the tidying failed: …", exit 1; never merged again |
| no | any | stop with its last lines. The yes is used up: the next start asks again and shows why the last try failed |
| cannot tell (the remote does not answer) | any | stop and say so; the next start looks again before anything else |

### Killed in the middle

Each try is a folder `finish/<number>/` in the foreman's folder: `start.json` (question, commit, branch, base, main checkout, worktree),
`who.json` (the process), `go`, `out`, `end.json`. A start of the foreman looks first for a try without an end. Because a finish removes the
worktree, this look works from the main checkout too: `gsdt-foreman <N>`.

1. The program still runs: wait for it, then judge as above.
2. It landed. Branch gone: done. Branch still there and still at that commit: `gsdt-finish` runs again for the tidying (knowledge base,
   worktree, branch). It cannot merge a second time: git has the commit already, and `--commit` refuses another one. Branch at another
   commit: nothing runs, the owner is told.
3. It did not land. `gsdt-finish` merges inside the phase's worktree, so a killed one can leave it off its branch. It is put back on the
   branch only when it has no changes and the branch is at the commit of the yes; the commit it stood on is named. Else the foreman stops and
   says what is there. Then the same yes still holds, and the finish starts again.

Tested with a kill: after the yes and before the program starts; written down but not let go; during the tests before the merge; after the
merge and before the push; after the push and before the tidying; after the worktree is gone and before the end is written.

### Not in it

- `gsdt-finish --pr` stays by hand (a protected base: the push is refused, and the foreman says why).
- Nobody watches the finish for a time limit: a test that hangs is seen in the window, as by hand.

## Files

`src/foreman-finish.ts` (new: the tries, the look, the run), `src/foreman-run.ts` (the question, the look at the start), `src/foreman.ts` (`decide`:
`finish`), `src/questions.ts` (a question about a commit), `src/commands/finish.ts` and `src/commands/wt-finish.ts` (`--commit`). Tests:
`tests/node/foreman.test.ts`, `tests/ts/p22-foreman.test.ts`, `tests/ts/p7-*.test.ts`. Docs: help text, `docs/features.md`, CHANGELOG, ROADMAP.

Reviews: Codex reads this plan once; then one look at the whole change and one at its mends, and no more.
