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
| 7 | Try `gsdt-plan` on a real phase | So far it planned a small app only, and the late-fix rule has not met a real late fix yet | Can start: 0.43.0 has the setting `planner = gsdt`, so that the flow uses it | [plan](plan-planner-setting.md) |

## Next

| Value | Item | Why | State | Plan |
|---|---|---|---|---|
| 1 | The foreman, `gsdt-foreman` | Runs a phase without the owner watching; asks only for real decisions. It saves every answer from its first part on, so a phase does not ask the same thing twice | Parts 1 and 2 are in 0.45.0, for a fake project only: known faults, see number 24. Part 2 was tried for real on made-up phases: the late steps up to "ready to finish" (87 min, $35), and from the brief to the mended plan (106 min, $41). Open: a money limit, the tech stack step | [part 2](plan-foreman-part2.md), [plan](https://github.com/malyeg/gsd-toolkit/blob/docs/foreman-1224/docs/plan-foreman.md) (branch `docs/foreman-1224`) |
| 2 | No proof, no merge | A finish needs a list of proofs (tests, review, screens), each for the exact commit; a missing one stops it. Before part 1, a project with no pre-merge script, no `test` setting and no test command the toolkit recognises merged with no tests and no word, and some finish gates said ok when the phase folder was missing. Each review finding also needs its answer (fixed, or wrong and why): today any plan saved after the review counts as "dealt with". Also one page per phase: asked, changed, tested, not tested | Part 1 is in 0.44.0. Part 2 (`gsdt-list <N>`, the saved page, an answer for every finding; it only warns) is in 0.45.0. Before the foreman may merge | [plan](plan-proof-before-merge.md) |
| 3 | Limits for helpers | A helper that runs away wastes an evening nobody watches. In a test run of 2026-12-13 one took over 45 minutes for 13 review fixes | For the foreman's jobs: its part 1. For helpers in a normal session: no plan yet | the foreman's plan |
| 5 | Measure real phases | Where time, money and the owner's minutes go; without it nobody can show what the foreman saves | Starts with the foreman's first trial, written down as it happens. An earlier try is parked | the foreman's plan; [faster phases](plan-phase-speed.md), change 5 |

## Later

Agreed as a direction or found in a test, but no go yet.

| Value | Item | Why | Plan |
|---|---|---|---|
| 6 | Several phases at once, one list of questions | One phase waits for the owner while another goes on. Pays off once one phase runs well alone | the foreman's part 5 |
| 8 | Steps that match the risk | A typo needs fix, check, done; payments and sign-in need everything and more reviews. Starts as one short path for small changes that keeps the project's own checks; more classes only if that works. Code may make a job stricter, never looser. Takes in the small-project mode: a one-screen app went through three full phases | [small jobs](plan-small-jobs.md): one small job goes straight in with `gsdt-batch`, in 0.45.0; the careful files come next. [Test follow-up](plan-fake-ab-follow-up.md), phase 5 |
| 9 | Learn from the owner's decisions | Equal answers become a rule, after the owner's yes | the foreman's part 4 |
| 10 | Replace parts of gsd-core | Not a goal of its own: one step at a time, and only where a measurement says it pays | [plan](https://github.com/malyeg/gsd-toolkit/blob/docs/scratch-plan-1222/docs/plan-from-scratch.md) (branch `docs/scratch-plan-1222`) |
| 11 | Heavy steps in helpers | They fill the main session and use its costly model. The one comparison so far cost 10% more | none yet; a measured benefit comes first |
| 14 | Checks on the size of instruction files | An agent can lose rules when a file is too long | branch `task/guard-plan-1219` (local, not pushed) |
| 15 | Phone apps in phase videos | Web pages at phone width already work; an app on a real phone cannot be filmed yet | [phase videos](plan-film.md) |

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
| not ranked | Two reviewers and one shared table of checked findings: see each finding that the table leaves out, not only a table that is shorter than one reviewer's list ([plan](plan-proof-before-merge.md), part 2) |
| not ranked | Take control characters out of the older finish-gate messages: they print words from `<P>-UI-CHECK.md` as they are |
| not ranked | A fixed check that presses a button twice at a few speeds. In the build test only 1 of 3 live audits found the double-press bug: [result](plan-planner-readers.md) |
| not ranked | After a replan by `gsdt-plan` the draft `<P>-VALIDATION.md` still lists the tasks of the first plan; the later test audit has to put it right |
| 20 | Gather the owner's late wishes first, then check once. In the foreman's trial one wish at the look at the screens (a date in a file's name) cost about $9 and 25 minutes of checks done again |
| 21 | Later, not next: a money limit in the foreman itself. The owner chose on 2026-12-25 to go on without one (jobs run on a subscription; the limits on time, tries and repair rounds stay). What is known for it: [plan](plan-foreman-part3.md), A |
| 25 | A phase that takes in a newer `main` got its screen checks opened again even when only `.gsd.conf` changed. In the foreman's first real finish that started two jobs (about $3.55) for nothing new. Found 2026-12-26, [plan](plan-foreman-part3.md). Built after 0.47.0: lines of `.gsd.conf` that no screen depends on no longer count. Open: a comment line there, and the toolkit's own files outside `.planning/` (`.gsd/`, its scripts and hooks), still open the checks |
| 26 | A pre-merge script that goes to its own folder tests the old code in the run before the merge; the run on the joined code, before the push, is right. Said in the README and in `gsdt-finish --help` after 0.47.0. Not changed in code: another folder or another copy of the script would break scripts that are right today |
| 22 | A small plan for a small phase. The replan is in 0.46.0: $4.83 and $5.73 in two runs in place of $8.87. Open: a cheaper first plan; the first try ($5.97 in place of $8.32) lost cases and is out: [plan](plan-small-plan.md) |
| not ranked | `gsdt-plan`: a look at the planner's last answer, in which a real replan got a rare but serious fault. In 0.47.0; one real look found that fault ($0.66). Open: a whole run with the mend in it. That the foreman shows the open faults is built on a branch ([plan](plan-foreman-part3.md), C). [plan](plan-small-plan.md) |
| 23 | A retest looks only at the mend: one small change in a sketch was tested again for 16 minutes. Built after 0.47.0 for the design review: the mend and what it touched, two rounds at most. Open: the audit of the built screens, and how much time it saves in a real run |
| 27 | A scope rule for the design steps: a 40-word phase got a kept bill form and a message box that nobody asked for, and most of the late serious findings were about them. Built after 0.47.0: each finding says whether the phase caused it; what it did not cause goes to a to-do. Tried on saved reports only, not in a real run |
| not ranked | Plans are long even for a tiny phase: 26,859 words as built for a 40-word brief, 17,634 for one of 96 words. Studied: the cause is many promises, each with its own test (320 to 600 words of plan for each proof), not the wording. In the first of the two, 30 of 68 proofs had only a line of our own design steps behind them. Idea: each screen line and decision names what asked for it, and our own ideas go on the "leave it out" list of `ui-agree`. Waits for a real run with the scope rule (27) |
| not ranked | A plan can be too big for one helper's memory. In one real build the helpers filled their memory about 5 to 13 times each. After each squeeze they get the rules, the skill list and the instructions again and read files a second time; the first call after a squeeze was about 17% of the helpers' cost. Open: warn before the build when a plan is too big for one helper, and give each builder only the parts of the spec it needs. A higher compact point alone saves little (3 to 13% in a rough replay). Not started |
| not ranked | Three old gaps in when a screen check counts as old: a `.gsd.conf` that git ignores is not looked at; when git cannot compute the hash, an old pass stays; a very old check without the layout's hash does not see a changed layout |
| 24 | The foreman's "leave this finding" is written by code, with the finding's own text, never by a job; and the other known faults of 0.45.0, first of all before a real project. List at the end of [plan-foreman-part2.md](plan-foreman-part2.md); in 0.46.0; what the last review left open is at the end of its [plan](plan-foreman-leave-it.md). A real run then went to "ready to finish" and found more faults; their mends are built after 0.46.0, and nobody has reviewed the last five |

## Done

The last ones; the rest is in the [changelog](../CHANGELOG.md).

- 0.47.0: a look at the last answer of `gsdt-plan` ([plan](plan-small-plan.md)); the foreman's finish after the owner's yes, for a fake project only ([plan](plan-foreman-part3.md))
- 0.46.0: a cheaper replan by `gsdt-plan` ([plan](plan-small-plan.md)); the owner's "leave it" in the foreman, written by the program ([plan](plan-foreman-leave-it.md)); stricter reading of code examples and of old answers
- 0.45.0: one small job goes straight in ([plan](plan-small-jobs.md)); what a phase proved, `gsdt-list <N>` ([plan](plan-proof-before-merge.md), part 2); the foreman, for a fake project only ([part 2](plan-foreman-part2.md))
- 0.44.0: `gsdt-finish` no longer merges with no tests or no phase folder in silence, and `--pr` runs the tests first ([plan](plan-proof-before-merge.md), part 1)
- 0.43.0: `planner = gsdt` in `.gsd.conf`: the flow plans with our own planner, and the owner's answers to the review reach it ([plan](plan-planner-setting.md))
- 0.42.0: our own planner `gsdt-plan` as an extra command; a late fix keeps what was agreed ([loop limits](plan-loop-limits.md), point 6)
- 0.41.1: a `DESIGN.md` changed by the build no longer restarts the design review
- 0.41.0: the screen checks stop going round
- 0.40.0: a brand-new phase starts at its first step
