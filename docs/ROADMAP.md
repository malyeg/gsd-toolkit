# Roadmap

What we want to do with the toolkit, in one place. One line per item; the
details are in the linked plan. Last checked: 2026-12-24.

**How to use it.** A new idea gets a line under "Ideas" the day it comes up.
The owner decides what moves up. When an item is released, move it to "Done"
with its version. Nothing here is a promise or a go to build. This file is
public: no names of other projects.

**Value** is the rank by what the item gives the owner (1 = most). The sections
are the order of work, which differs: something nearly done, or needed first by
another item, comes earlier.

## Now

| Value | Item | Why | State | Plan |
|---|---|---|---|---|
| 6 | Our own planner, `gsdt-plan` | Plans cheaper and quicker than gsd-core's | Won its last race; the build test is running; the merge waits for the owner | [plan](https://github.com/malyeg/gsd-toolkit/blob/task/planner-trial/docs/plan-planner-readers.md) (branch `task/planner-trial`) |
| 7 | A late fix keeps what was agreed | A late repair broke agreed behavior in the build test | Built, being tried; the merge waits for the owner | branch `task/late-fix-agreed` |

## Next

| Value | Item | Why | State | Plan |
|---|---|---|---|---|
| 1 | The foreman, `gsdt-foreman` | Runs a phase without the owner watching; asks only for real decisions | Plan written and reviewed; starts after the planner is decided | [plan](https://github.com/malyeg/gsd-toolkit/blob/docs/foreman-1224/docs/plan-foreman.md) (branch `docs/foreman-1224`) |
| 2 | No proof, no merge | A finish needs a list of proofs (tests, review, screens), each for the exact commit; a missing one stops it. Today a project whose test command is not recognised merges with no tests and no word (`testCmd`), and some finish gates say ok when the phase folder is missing. Also one page per phase: asked, changed, tested, not tested | No plan yet. Before the foreman may merge | "Landing" in [this plan](https://github.com/malyeg/gsd-toolkit/blob/docs/scratch-plan-1222/docs/plan-from-scratch.md) |
| 4 | Store decisions and learn from them | The same question is not asked twice | Part 4 of the foreman | the foreman's plan |
| 9 | Measure real phases | Where time, money and the owner's minutes go; without it nobody can show what the foreman saves | A first try is parked | [faster phases](plan-phase-speed.md), change 5 |

## Later

Agreed as a direction or found in a test, but no go yet.

| Value | Item | Why | Plan |
|---|---|---|---|
| 3 | Several phases at once, one list of questions | One phase waits for the owner while another goes on | the foreman's part 5 |
| 5 | Steps that match the risk | A typo needs fix, check, done; payments and sign-in need everything and more reviews. Code may make a job stricter, never looser. Takes in the small-project mode: a one-screen app went through three full phases | none yet; [test follow-up](plan-fake-ab-follow-up.md), phase 5 |
| 8 | Limits for helpers | One helper ran 45 minutes for 13 small fixes | same, phase 5 |
| 10 | Replace the rest of gsd-core, piece by piece | Code runs the steps, not a long chat; only where it pays | [plan](https://github.com/malyeg/gsd-toolkit/blob/docs/scratch-plan-1222/docs/plan-from-scratch.md) (branch `docs/scratch-plan-1222`) |
| 11 | Heavy steps in helpers | They fill the main session and use its costly model | none yet; a measured benefit comes first |
| 14 | Checks on the size of instruction files | An agent can lose rules when a file is too long | branch `task/guard-plan-1219` (local, not pushed) |
| 15 | Phone screens in phase videos | Videos show computer screens only | [phase videos](plan-film.md) |

## Ideas

Not agreed. Each needs a talk first.

| Value | Idea |
|---|---|
| 12 | Claude hooks that survive `nvm use` (today a switch to an old Node can break the safety checks), and Node switching for bash |
| 13 | Ask only once for the yes to send plans to the other AI. First check what Codex accepts |
| 16 | Fresh sessions for Codex when it runs without a terminal |
| 17 | A nightly scan for bugs, and planning on the API credit: [draft](plan-api-credit.md). Its part on who pays is out of date |
| 18 | Send phases one way to a ticket tool; a page to search requirements and specs |
| 19 | A product of its own, for one owner with many agents and many projects: `toolkit-next-generation-vision.md`, branch `docs/next-generation-vision-1221` (local, not pushed) |

## Done

The last ones; the rest is in the [changelog](../CHANGELOG.md).

- 0.41.1: a `DESIGN.md` changed by the build no longer restarts the design review
- 0.41.0: the screen checks stop going round
- 0.40.0: a brand-new phase starts at its first step
