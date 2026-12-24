# The flow can use our planner

Status: built 2026-12-24, on the owner's go: a setting, off unless set.

`gsdt-plan` (0.42.0) ran only when typed by hand, but the owner works through
`gsdt-flow`, which always named `/gsd-plan-phase`. So it never got a real phase.

## The setting

`.gsd.conf`: `planner = gsdt`. Not set or `gsd`: as before. The main checkout
is read first, so it also counts for a phase that is already open. Another value: the
flow plans with gsd-core and doctor warns (T099).

| Step | Not set | `planner = gsdt` |
|---|---|---|
| `plan` | `/gsd-plan-phase N [--skip-research]` | `gsdt-plan N` |
| `plan` with `--research` | `/gsd-plan-phase N --research` | the same: `gsdt-plan` makes no research pass |
| `review` (`then=`) and `replan` | `/gsd-plan-phase N --reviews` | `gsdt-plan N --replan` |
| `gaps` | `/gsd-plan-phase N --gaps` | the same: `gsdt-plan` plans only before the build |

## What Codex's review of the draft changed

The first draft got a "no go". The setting was fine; `gsdt-plan` was made to be run by
hand, and the flow runs it alone.

| Finding | What is built |
|---|---|
| "Commit the file and try again" could commit a plan after the review, and the flow would take the findings for handled | A refusal stops for the owner; nothing is committed to get past it. gsd-core steps in only after "no plan for phase N", where nothing was changed |
| The guard's check before planning (`tdd_mode`, the strict rules) was skipped | `gsdt-plan` is held to what `/gsd-plan-phase` is held to |
| "Written, but the step is still open" was exit 1, or 0 when nothing was committed | Exit 3 |
| The reviewer could write the owner's answers; a finding the owner declined was planned all the same | `--decline` and `--owner` on the command line, apart from the review. Code refuses a plan that takes in a declined finding, and the ledger gives the owner's words |
| `--no-ui` did not reach `gsdt-plan` | It is passed on |
| The skill still named gsd-core's planner and the foreground | The skill follows `run=` and `note=` |
| A replan leaves the old tasks in the draft `VALIDATION.md` | Not built: on the [roadmap](ROADMAP.md) |
