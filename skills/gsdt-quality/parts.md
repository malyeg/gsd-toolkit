# gsdt-quality — the parts

One part per use. `gsdt-rules skill gsdt-quality --part <part>` prints the
shared text of SKILL.md, the part, and the shared parts that list it under
`applies:`. Read only that, not this whole file.

## `plan` — choose how each behavior is proven (the `plan`, `review` and `replan` steps)

Pass this part to the planner, the plan checker and the plan reviewer.

1. **Choose the level for each behavior.** A local decision (a rule, a
   calculation, one component's states) is proven by a unit or component
   test. Parts working together are proven by an integration test. Only what
   a real run of the product can show needs an end-to-end test: a user job
   walked from start to finish, focus and keyboard order, layout at a width,
   reading direction, history and navigation, a real save through the
   server. When unsure, keep the end-to-end test and add the cheaper one.
2. **Map every requirement** to at least one named assertion and its level.
   A requirement with no assertion is a gap in the plan.
3. **A level the project cannot run yet** (no harness) becomes an explicit
   setup task, or the plan states the fallback and why. Never assume it.
4. **Plan the test data.** Each test makes or owns the records it changes.
   It finds a record by identity or by search, never by its position in a
   list. When the behavior depends on finding a record in a list that pages,
   the fixture puts the target beyond the first page (a test of first-page
   order does not need that). Concurrent runs get their own copy of each
   mutable resource the project uses (for example a database, ports,
   storage, build output, a saved sign-in).
5. **One-worker or serial runs need a named reason** in the plan: a named
   shared resource, an ordering requirement, a capacity limit, or an
   explicit project rule. "To be safe" is not a reason. The plan review flags
   a serial or one-worker command that gives none. A prescribed serial run
   stays until the plan is revised.
6. **Write the schedule.** First, every command the project or the plan
   prescribes stays at its prescribed stage. The schedule below applies to
   the verification you add, and never moves a required check to a later
   gate. The focused test after each task. The affected
   checks and the project's fast checks after each wave, wider when shared
   code changed. Every prescribed full check at the gates the project's
   validation names. No full run "to be sure" between gates.
7. **Aim for an answer from a focused command in about a minute.** A slower
   one is a finding to investigate (setup cost, data, level), never a reason
   to shorten a timeout or skip coverage.

## `build` — the test loop while building (the `execute` and `gaps` steps)

Pass these rules to each executor, including for gap fixes.

1. **Failing first.** For each behavior, run the focused test and confirm it
   fails for the intended reason before implementing. A setup error, an
   unrelated timeout or an empty selection proves nothing. Rerun to green
   before refactoring.
2. **Prove a shared prerequisite first.** When several cases wait on one
   shared prerequisite (a form that must open, a sign-in, a seeded record),
   prove it with one representative case first, and fix it before starting
   every language, width or variant. Once the prerequisite passes, run all
   affected dependent cases.
3. **Widen with the change.** After changes, rerun affected checks,
   including callers of shared code. Widen the run when the impact is
   uncertain. Avoid extra full-suite runs while iterating.
4. **Keep every required gate.** At every required gate run all prescribed
   checks, and repeat any a fix invalidated. Keep project isolation and
   timeout settings intact.
5. **Never use a full run to reproduce or watch a failure.** Narrow first:
   the failing file or test, repeated, under made load if it fails only under
   load. Then ONE full run to confirm. A required gate always runs; an old
   result never stands in for it. Full runs are counted: on the same code a
   second one needs its reason in the command (`FULL_RUN_WHY="…"`: a crash of
   the machine, a port or a container; a clean pass a gate still owes after a
   flaky one), a third needs the owner's typed yes. When it is refused, pass on
   the sentence it prints, go on with other work, and never start it another way.
6. **Start a long run once.** Wait for its completion signal where the agent
   has one; otherwise poll at a bounded, sensible interval. Keep the result
   and reread it as needed (a cut-off result may be read again). Never report success while a required run is still
   going, and never from a launch acknowledgement.
7. **Record it.** In the plan SUMMARY record each verification command, its
   elapsed time when available, exit status and counts with failures and
   skips. Use short failure excerpts and keep required evidence. Never rerun
   only to collect timing.

## `flaky` — a failure that comes and goes

1. **Reproduce before changing anything, never with a full run.** Take the
   failing file or test and repeat it many times under made
   load: the same worker count, a few other files next to it or a busy
   processor, the same data, the same order if known. A pass on a quiet rerun
   proves nothing. Does it not come back? Add output that shows the cause and
   leave it to the next full run a gate needs anyway.
2. **Name the cause.** The usual ones: shared data changed by another test
   (two reads compared while others write); acting before the last action
   finished (pressing before a save completed); dependence on test order or
   on leftovers; a real defect in the product (focus, timing, a race). Check
   for the real defect first: a flaky test is often the only one that sees
   it.
3. **Fix the cause:** own data per test, wait for something observable (an
   enabled control, a shown result), remove the order dependence, or fix the
   product.
4. **Prove the fix.** Repeat the case several times under the same made load,
   then ONE full run of the required suites. A successful retry alone closes nothing.
5. **Never add an automatic retry, a longer sleep or a skip** to make it
   pass. Marking a test as known-unstable is the owner's decision, recorded
   with a reason.

## `run` — the required runs at a gate (the `validate` and `verify-work` steps)

1. **Run everything prescribed** on the integrated build, including the
   serial runs the plan prescribes, security, accessibility and the human
   checks. Report failures and skips as they are. One full run of each suite
   on the same code: after a failure, narrow first (the file, repeated, under
   made load), mend it, then ONE full run to confirm. Never a full run to
   reproduce or watch a failure; a second one on unchanged code needs its reason
   (`FULL_RUN_WHY="…"`), a third the owner's typed yes.
2. **Sort every failure before acting:** a new regression, an expected
   failure, a fixture or data problem, or a defect already present on older
   code. Record separately the cause, the result on the baseline, and what it
   means for the gate. Reproducing a failure on older code tells its age, not
   whether it blocks. A requirement that is not met stays open until it is
   fixed or deferred through the project's authorized process.
3. **Change how a suite runs only on evidence.** For more workers or
   another order, compare both ways on the same revision, the same test ids
   and the same fixture. Each trial starts from equivalent, independently
   reset data, with every other setting held the same. A test that passes only one way is a finding to
   fix, and a serial pass does not clear a parallel failure. Keep the safe
   way until the comparison is clean, then change the plan through its
   normal process.
4. **Count time honestly.** Report elapsed time and summed runtime
   separately. Count each execution once, including separate executions of
   an identical command, however many times its result was read.
5. **Before landing**, verify the actual merge result as the project
   requires, and repeat any check a fix invalidated.
