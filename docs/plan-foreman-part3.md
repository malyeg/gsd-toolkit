# Build plan: gsdt-foreman part 3, the finish after the owner's yes

Status: **B is built** (2026-12-25) on `task/foreman-part3` and tried for real in the fake project (2026-12-26, below); in 0.47.0. Codex read the plan once: 8 serious, 3 medium, 1 small, all taken in below. Vision: [plan-foreman.md](plan-foreman.md), "How it works" 7. Before it:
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

- It shows: the short form of the proof with each warning (`proofShort`), the whole view as a file in the foreman's own folder (`proofView`;
  the page `<P>-PROOF.md` is written by the finish, after its tests), what is still open by hand (not tested, put off, no video), which
  branch goes into which base and that it is pushed, and that the project's tests run with the owner's own rights, as in every finish.
- "Yes, merge it" / "Not yet". Yes is recommended only when every proof is good and every finding has its answer.
- Own words are **not** a yes: nothing is merged, the foreman repeats them and ends.
- No question, but a stop with the reason: changes that are not committed; commits on the local base that origin does not have (a finish
  would push them along, and nobody agreed to that); the commit is in the base already.

### One yes = one try, for one commit and one base

- The question carries the full commit, the branch and the base. For another commit or base it is closed and asked anew, and an answer to
  the old one is refused (`gsdt-foreman answer`).
- A try that did not land uses the yes up, for whatever reason: failed, killed, or nobody knows. The next question says why.
- Only the foreman's code reads the answer and starts the program. A job cannot answer (`GSDT_JOB`), cannot write the foreman's folder and
  cannot push; no question of a job can have the step `finish`.

### `gsdt-finish <branch> --commit <sha> --into <base>`

Both flags together or none, and not with `--pr`. They only refuse more and delete less; without them a finish is as it was. The gates are the same.

- Another base than `--into`, or another commit on the branch than `--commit`, at the start: nothing happens. Right before the merge the
  branch is looked at again, and the merge itself takes the commit, not the name of the branch.
- The local base has commits that origin lacks: nothing happens.
- A test or check that moves `HEAD` of the merged tree: nothing is pushed.
- After each fetch, also between two tries of the push: the commit is in the base already? Then this try's own merge is thrown away, and only
  the tidying is left. So a push that arrived although its sender was killed is never merged a second time.
- **Landed already at the start: only the tidying**, with no gate, test, merge or push of the phase: the main checkout catches up, the knowledge
  base is folded, worktree and branch go. A worktree that a killed finish left off its branch is fine here.
- New files that appeared in the worktree during the finish: it is kept with its branch, and they are named (a plain finish removes them as
  left by the tests). The branch is deleted only while it is still at that commit.

### The run

- The foreman starts it like a job, with the same watcher (`startJob`), in the main checkout: the watcher outlives the foreman, follows all that the
  finish starts, holds the writer lock for it and writes down how it ended. If the watcher dies too, the next start ends what is left of it
  before anything else (`waitJob`). No time limit. It gets the token of the writer lock; `GSD_SKIP_*`, `GSD_LOCK_HELD` and `GSDT_JOB` are taken out.
- Ctrl-C ends the foreman, not the finish.
- The end is judged by looking, not by the exit code: `git fetch`, then: is the commit in `origin/<base>` (without an origin: in `<base>`)?

| Landed | Exit | Then |
|---|---|---|
| yes | 0 | "phase N is in main", exit 0 |
| yes | other | "it IS merged and pushed, the tidying failed: …", exit 1 |
| no | any | stop with its last lines |
| the remote does not answer | any | stop and say so; the next start looks again before anything else |

### Killed in the middle

Each try is a folder `finish/<number>/` in the foreman's folder: `try.json` (question, commit, branch, base, main checkout, worktree), the files of the
watcher, and `result.json` once it is judged. A start of the foreman looks first for a try that is not judged. Because a finish removes the
worktree, this works from the main checkout too: `gsdt-foreman <N>`.

1. Wait for the watcher (or end what it left), then judge as above.
2. Landed, and the branch still at that commit: the same command once more, which only tidies. Branch gone: done. Branch at another commit:
   nothing runs, the owner is told.
3. Not landed. `gsdt-finish` merges inside the phase's worktree, so a killed one can leave it off its branch. It is put back when it has no
   changes, no merge is half done and the branch is at that commit; the commit it stood on is kept under `refs/gsdt/interrupted/…`. Else the
   foreman stops and says what is there. Then the owner is asked again.

Tested with a kill: during the tests before the merge; after the merge and before the push;
after the push and before the tidying; the `gsdt-finish` process alone, with its child still running; after the worktree is gone and before
the result is written.

### After Codex's look at the code (NO-GO: 9 serious, 3 medium, all real)

Mended, simpler rather than longer: what is pushed is the tested commit by its name, never `HEAD`; `--tidy-only` for the tidying after a landing, which
refuses when the commit is not in the base; of an agreed finish nothing is deleted by force (git's own refusal counts), only a worktree that git
lists, and the branch only while it is at that commit; the main checkout is touched only while it is on the base; what is left of a killed finish
is found by its process group; an answer is refused when branch, commit or base is another one.

The confirm look: NO-GO, 7 of the 12 closed, 5 partly, 5 new (all serious). One cause: the finish went on when git gave no clear answer. Now that is a
stop. These last mends have tests; nobody has reviewed them. Known and left: between the last look at the main checkout's branch and
its fast-forward there are some milliseconds in which somebody could switch it; it matters only in a repository without origin.

### The first real finish (fake project, 2026-12-26)

- It landed: one merge, the project's tests on the joined code (92 passed), pushed, worktree and branch gone; a second start merged nothing. No
  AI job was needed, the yes was given by the session that builds this, not by the owner.
- Before that, in another copy, the phase clashed with `main` in `.gsd.conf` and `.planning/state.json` (tracked there; `gsdt-migrate
  --untrack-generated-state`). Nothing was merged, and the reason was said. But the owner had been asked for a yes that could not work: now the merge
  is tried in memory before the question.
- After `main` was merged into the phase there, the screens' checks were opened again although no code had changed, only `.gsd.conf` and
  `.planning/`: two jobs, about $3.55, then stopped by hand. In the ROADMAP.
- `run4` could not be used: the session had run `gsdt-flow-next` there and so held its lock.

### C as built (2026-12-26, `task/foreman-open-faults`)

`gsdt-foreman` shows the open faults of a plan that is not ready to build: one question for each, asked by code, no job.

1. **All of them left:** code writes the owner's words into the plan (the part becomes "Left as it is: the owner said so") and commits it. No planner
   runs, it costs nothing, the build opens. The price: a later replan makes the whole plan again, because its file is not the kept one any more.
   With at least one to mend `gsdt-plan --replan` runs, and gets each answer by finding (`--owner`, `--decline`).
2. **How often around:** the limit every step has (8 tries of `replan`), then "stuck". Three tries that changed nothing count from the newest faults on.
3. **The word belongs to the text:** a question holds only for the plan and review files it was asked about. Another plan, another question; so
   a number that is given anew takes no old answer along. Answers to a review that is folded in already do not go to the planner again.

A kill in the middle: the plan changes whole or not at all, and the next start goes on from the answers. Stub tests only, never in a real run.

Codex's look at the code: NO-GO, 7 serious, 2 medium, 1 small, all real, all mended. The common cure: nothing is taken for granted from a file's
date or a job's end. A review counts as worked in only when a committed plan names it; the question is dropped when the plan is another one than
the program read; what was changed since is compared with the commit file by file; the lines "Left as it is" are the owner's, and a job that writes
one is caught; two faults with one number stop the run.

The confirm look: NO-GO, 2 of the 10 closed, the others partly; 4 serious, 2 medium, 1 small left. One cause again: open faults and a review without
answers were handled as one. Made simpler: the faults get questions of their own only when a committed plan names the review; else the questions about the
review name them too, as before. A question is saved with the hash and the commit of what the program read. A planner that was cut off in the
middle of its files is a stop. Nobody has reviewed these last mends. Known and left: when the watcher of a planner job dies right after the planner's
commit, the review is asked about once more and the planner may run again; between the last comparison and the writing of the plan
there are some milliseconds in which somebody could change the file.

### Not in it

- `gsdt-finish --pr` stays by hand (a protected base: the push is refused, and the foreman says why).
- No time limit for the finish: a test that hangs is seen in the window, as by hand.
- The fold of the knowledge base after the landing pushes what the main checkout has, as in every finish.

## Files

`src/foreman-finish.ts` (new: the tries, the look, the run), `src/foreman-run.ts` (the question, the look at the start), `src/foreman.ts` (`decide`:
`finish`), `src/questions.ts` (a question about a commit), `src/foreman-job.ts` (a folder to run in), `src/commands/finish.ts` and `src/commands/wt-finish.ts` (`--commit`, `--into`, the tidying as a part of its own). Tests:
`tests/node/foreman.test.ts`, `tests/ts/p22-foreman.test.ts`, `tests/ts/p7-*.test.ts`. Docs: help text, `docs/features.md`, CHANGELOG, ROADMAP.

Reviews: Codex reads this plan once; then one look at the whole change and one at its mends, and no more.
