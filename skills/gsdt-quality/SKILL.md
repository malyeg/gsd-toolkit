---
name: gsdt-quality
description: "Prove the work with the cheapest check that really proves it, and never by dropping one. Four parts. plan: choose the test level for each behavior, map requirements to assertions, plan the test data and justify any serial run. build: the test loop while building, failing first, focused runs, one launch of a long run. flaky: find and fix the cause of a failure that comes and goes. run: the required runs at a gate and how to change how a suite runs. Use when gsdt-flow names it, when planning or reviewing how a phase will be tested, when a test fails now and then, when test runs are slow or repeated, or before changing how a suite runs."
---

# gsdt-quality — checks that prove the work, fast

A phase can pass every test and still have spent most of its time waiting for
them, or pass because a check was weakened. This skill is about proving the
work with the cheapest check that really proves it, and never by dropping
one. It teaches; it enforces nothing. The gates stay in the toolkit's code
and the project's validation.

<!-- part-menu -->
Start it through the active provider's skill mechanism (Claude:
`/gsdt-quality plan | build | flaky | run`; Codex: `$gsdt-quality …`).
For a direct invocation, pick the part from the table. A flow step names the
part it needs. Run that command to load the shared rules and the selected part.

| part | what | flow step | run |
|---|---|---|---|
| plan | choose how each behavior is proven | `plan`, `review`, `replan` | `gsdt-rules skill gsdt-quality --part plan` |
| build | the test loop while building | `execute`, `gaps` | `gsdt-rules skill gsdt-quality --part build` |
| flaky | a failure that comes and goes | — | `gsdt-rules skill gsdt-quality --part flaky` |
| run | the required runs at a gate | `validate`, `verify-work` | `gsdt-rules skill gsdt-quality --part run` |
<!-- /part-menu -->

After compaction or a `/clear`, rerun the command for the current part.

Four ideas carry all of it:

1. **Every behavior has a check that failed first**, for the intended reason.
2. **Use the cheapest check that can prove it.**
3. **A required check is never skipped**, shortened or replaced by an older
   result.
4. **A failure that comes and goes is a finding**, never noise.

## What it never does

- It never drops, weakens or skips a check the project or the plan
  prescribes.
- It never lowers a timeout to make a run faster.
- It never adds an automatic retry to make a failure pass.
- It never counts a setup error, an unrelated timeout or an empty selection
  as the failing test.
- It never removes or narrows an end-to-end test until each of its assertions
  has a passing replacement, what only that level can prove (the parts really
  connected) is still covered there, and any review or approval the project
  requires has been given.
- It never changes the project's prescribed commands on its own: that goes
  through the plan's normal change, and the owner where the project says so.
- It never puts a project's tools or commands into the toolkit.
