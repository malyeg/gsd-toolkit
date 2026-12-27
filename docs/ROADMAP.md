# Roadmap

What we want to do with the toolkit, in one place. This is the one plan with
the state of every piece. Last checked: 2026-12-26.

**Status** is one of: idea, designing, planned, running (a trial), building,
built (not merged), merged (not released), released, waits for <number>.
**Whoever changes the state of a piece changes its status here, in the same
branch.** Released pieces move to "Done".

A new idea gets a line under "Ideas" the day it comes up. The owner decides
what moves up. The number is the order of work. Nothing here is a promise.
This file is public: no names of other projects.

| Nr | Work | Type | Status | Plan |
|---|---|---|---|---|
| | **Now** | | | |
| 2 | Scope rule for the design steps, and short retests | feature | built (not merged) | none needed; [note](#notes) |
| 3 | Fewer screen checks opened again for nothing, and small settings | fix | built (not merged) | [part 3](plan-foreman-part3.md); [note](#notes) |
| 4 | `gsdt-batch-report` finds batches in their own worktree | fix | built (not merged) | none needed; [note](#notes) |
| 5 | The foreman shows a plan's open faults | feature | merged (not released) | [part 3](plan-foreman-part3.md), C |
| 6 | Three serious faults of the foreman | fix | building | [the list](plan-foreman-part3.md#faults-serious): 7, 8, 9; [note](#notes) |
| | **Next** | | | |
| 7 | Big phases, fewer tokens for each build, and guards against files that grow too big | feature | designing; first piece built (not merged) | [plan](plan-big-phases.md); [note](#notes) |
| 8 | Fewer needless questions from the foreman, always with fresh pictures | fix | planned | [the list](plan-foreman-part3.md#faults-fewer-needless-questions-fresh-pictures); [what is open](plan-foreman-leave-it.md#open) |
| 9 | Shorter plans for small phases | feature | waits for 2 | [small plan](plan-small-plan.md); [note](#notes) |
| 10 | Our own planner on a real phase | test | waits for 7 | [plan](plan-planner-setting.md); [note](#notes) |
| 11 | The foreman on a real project | test | waits for 6, 8 and the owner's yes | [plan](plan-foreman.md) |
| 12 | No proof, no merge: the last parts | feature | planned; three wrong lines of the proof page mended (not merged) | [plan](plan-proof-before-merge.md) |
| | **Later** | | | |
| 13 | Several phases at once, one list of questions | feature | idea | [the foreman's plan](plan-foreman.md), part 5 |
| 14 | Learn from the owner's answers | feature | idea | [the foreman's plan](plan-foreman.md), part 4 |
| 15 | Small jobs take a short way, risky ones get more checks | feature | idea | [small jobs](plan-small-jobs.md) for the first part; [note](#notes) |
| 16 | Replace more of gsd-core, the builder first | feature | idea | [from scratch](plan-from-scratch.md) |
| 17 | Gather the owner's late wishes first, then check once | feature | idea | no plan yet; [note](#notes) |
| 18 | Phone apps in phase videos | feature | idea | [phase videos](plan-film.md) |
| 19 | Small leftovers | fix | idea | the [list](#small-leftovers-number-19) |

## Notes

Only for work whose plan does not say it yet.

- **1, done.** Run 7, 2026-12-26: landed. One made-up phase from the brief to the
  merge in 7 h 38 min, about $150, 18 questions:
  [numbers and faults](plan-foreman-part3.md#the-first-whole-run-from-the-brief-to-the-landing-fake-project-2026-12-26).
- **2.** A phase of 40 words got a kept bill form and a message box that nobody
  asked for, and most of the late serious findings were about them. Now each
  finding says whether the phase caused it; what it did not cause becomes a
  to-do. A retest looks only at the mend and what it touched, two rounds at
  most (one small change was once tested again for 16 minutes). Tried on saved
  reports only. Open: the audit of the built screens, and the time it saves.
- **3.** Lines of `.gsd.conf` that no screen depends on no longer count. Before,
  a newer `main` started two jobs (about $3.55) for nothing new. Open: a comment
  line there, and the toolkit's own files outside `.planning/`.
- **4.** The same branch says in the README and in `gsdt-finish --help` that a
  pre-merge script has to go to `$GSDT_VALIDATION_DIR`. One that goes to its own
  folder tests the old code in the run before the merge; the run on the joined
  code, before the push, is right. Not changed in code: that would break scripts
  that are right today.
- **5.** Not seen in the whole run: a job took the mark "not ready to build" away
  before the foreman could ask. Number 6 mends that.
- **6.** Older faults:
  [part 2](plan-foreman-part2.md), at the end, and
  ["leave it"](plan-foreman-leave-it.md#open). Nobody has reviewed the last five
  mends of the first real run.
- **7.** Built: a line for each file or plan that is too big, and two warnings of
  `gsdt-doctor` (costly model for all builders, old compact point). The rest waits
  for the owner's go, also a list of the files a phase may have (117 kinds were
  counted in three projects). Why: in one real build the helpers filled their memory about 5 to 13 times
  each. After each squeeze they get the rules again and read files a second
  time; the first call after a squeeze was about 17% of their cost. A higher
  compact point alone saves little (3 to 13% in a rough replay).
- **9.** 26,859 words as built for a phase of 40 words, 17,634 for one of 96. The
  cause is many promises, each with its own test (320 to 600 words of plan for
  each), not the wording. In the first, 30 of 68 proofs had only a line of our
  own design steps behind them. Idea: each screen line and decision names what
  asked for it. It needs a real run with number 2 first. Also open: a cheaper
  first plan (one try lost cases and is out).
- **10.** `gsdt-plan` allows 36 tasks at most, and real phases had more, so it
  waits for 7. Also to see there: the late-fix rule at a real late fix, and a
  whole run with the mend after the look at the planner's last answer.
- **15.** A typo needs fix, check, done; payments and sign-in need everything. Code
  may make a job stricter, never looser. Takes in the small-project mode.
- **17.** One wish at the look at the screens (a date in a file's name) cost about
  $9 and 25 minutes of checks done again.

## Small leftovers (number 19)

- After a replan by `gsdt-plan` the draft `<P>-VALIDATION.md` still lists the
  tasks of the first plan; the later test audit has to put it right.
- Three old gaps in when a screen check counts as old: a `.gsd.conf` that git
  ignores is not looked at; when git cannot compute the hash, an old pass stays;
  a very old check without the layout's hash does not see a changed layout.
- The proof page asks when `<P>-UAT.md` was last changed: an edit of it, even a
  typo, makes old passes count as new.
- Control characters in the older finish-gate messages: they print words from
  `<P>-UI-CHECK.md` as they are.
- Limits for helpers in a normal session (the foreman's jobs have them). One
  helper took over 45 minutes for 13 review fixes.
- Checks that an agent really gets all of its instruction files: it can lose rules
  when a file is too long. The size of planning files went to number 7. Branch `task/guard-plan-1219` (local, not pushed).
- The tech stack step in the foreman.
- Measure real phases: where time, money and the owner's minutes go. The first
  numbers are those of number 1; an earlier try is parked: [faster phases](plan-phase-speed.md),
  change 5.

## Ideas

Not agreed. Each needs a talk first.

- Claude hooks that survive `nvm use` (a switch to an old Node can break the
  safety checks), and Node switching for bash.
- Ask only once for the yes to send plans to the other AI. First check what
  Codex accepts.
- Fresh sessions for Codex when it runs without a terminal.
- A nightly scan for bugs, and planning on the API credit:
  [draft](plan-api-credit.md). Its part on who pays is out of date.
- Send phases one way to a ticket tool; a page to search requirements and specs.
- A product of its own, for one owner with many agents and many projects:
  `toolkit-next-generation-vision.md`, branch
  `docs/next-generation-vision-1221` (local, not pushed).
- Heavy steps in helpers: they fill the main session and use its costly model.
  The one comparison so far cost 10% more; a measured benefit comes first.
- Two reviewers and one shared table of checked findings: see each finding that
  the table leaves out ([plan](plan-proof-before-merge.md), part 2).
- A fixed check that presses a button twice at a few speeds. Only 1 of 3 live
  audits found the double-press bug: [result](plan-planner-readers.md).
- A money limit in the foreman. The owner chose on 2026-12-25 to go on without
  one; the limits on time, tries and repair rounds stay:
  [what is known](plan-foreman-part3.md), A.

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
