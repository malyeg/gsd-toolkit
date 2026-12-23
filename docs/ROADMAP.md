# Roadmap

What we want to do with the toolkit, in one place. One line per item; the
details are in the linked plan. Last checked: 2026-12-24.

**How to use it.** A new idea gets a line under "Ideas" the day it comes up.
The owner decides what moves up. When an item is released, move it to "Done"
with its version. Nothing here is a promise or a go to build. This file is
public: no names of other projects.

## Now

| Item | Why | State | Plan |
|---|---|---|---|
| Our own planner, `gsdt-plan` | Plans cheaper and quicker than gsd-core's | Won its last race; the build test is running; the merge waits for the owner | [plan](https://github.com/malyeg/gsd-toolkit/blob/task/planner-trial/docs/plan-planner-readers.md) (branch `task/planner-trial`) |
| A late fix keeps what was agreed | A late repair broke agreed behavior in the build test | Built, being tried; the merge waits for the owner | branch `task/late-fix-agreed` |

## Next

| Item | Why | State | Plan |
|---|---|---|---|
| The foreman, `gsdt-foreman` | Runs a phase without the owner watching; asks only for real decisions | Plan written and reviewed; starts after the planner is decided | [plan](https://github.com/malyeg/gsd-toolkit/blob/docs/foreman-1224/docs/plan-foreman.md) (branch `docs/foreman-1224`) |
| Store decisions and learn from them | The same question is not asked twice | Part of the foreman (its part 4) | same plan |

## Later

Agreed as a direction or found in a test, but no go yet.

| Item | Why | Plan |
|---|---|---|
| Replace gsd-core piece by piece | Code runs the steps, not a long chat. The planner is the first piece | [plan](https://github.com/malyeg/gsd-toolkit/blob/docs/scratch-plan-1222/docs/plan-from-scratch.md) (branch `docs/scratch-plan-1222`) |
| Several phases at once, one list of questions | One phase waits for the owner while another goes on | the foreman's part 5 |
| Small-project mode | A one-screen app went through three full phases | [test follow-up](plan-fake-ab-follow-up.md), phase 5 |
| Limits for helpers | One helper ran 45 minutes for 13 small fixes | same, phase 5 |
| Heavy steps in helpers | They fill the main session and use its costly model | none yet; a measured benefit comes first |
| Measure real phases | Know where time, money and the owner's minutes go | [faster phases](plan-phase-speed.md), change 5 (parked) |
| Phone screens in phase videos | Videos show computer screens only | [phase videos](plan-film.md) |
| Checks on the size of instruction files | An agent can lose rules when a file is too long | branch `task/guard-plan-1219` (local, not pushed) |

## Ideas

Not agreed. Each needs a talk first.

- A product of its own, for one owner with many agents and many projects:
  `toolkit-next-generation-vision.md`, branch
  `docs/next-generation-vision-1221` (local, not pushed).
- Planning on the API credit and a nightly scan for bugs:
  [draft](plan-api-credit.md). Its part on who pays is out of date.
- Send phases one way to a ticket tool; a page to search requirements and specs.
- Node switching for bash, and Claude hooks that survive `nvm use`.
- Fresh sessions for Codex when it runs without a terminal.
- Ask only once for the yes to send plans to the other AI. First check what
  Codex accepts.

## Done

The last ones; the rest is in the [changelog](../CHANGELOG.md).

- 0.41.1: a `DESIGN.md` changed by the build no longer restarts the design review
- 0.41.0: the screen checks stop going round
- 0.40.0: a brand-new phase starts at its first step
