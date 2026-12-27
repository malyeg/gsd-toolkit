# Roadmap

What we want to do with the toolkit, in one place. This is the one plan with
the state of every piece. Last checked: 2026-12-27.

Eight jobs, each with its [steps](#steps) below. **Status** is one of: idea,
designing, planned, running (a trial), building, built (not merged), merged (not
released), released, or what it waits for. **Whoever changes the state of a piece
changes its status here, in the same branch**: at the step, and in the table when
the job changes with it. Merged pieces move to
"[Finished, waits for a release](#finished-waits-for-a-release)", released ones to
"[Done](#done)".

A new idea gets a line under "Ideas" the day it comes up. The owner decides
what moves up. The number is the order of work. Nothing here is a promise.
This file is public: no names of other projects.

| Nr | Job | Importance | Status |
|---|---|---|---|
| | **Now** | | |
| 1 | [The foreman ready for a real project](#1-the-foreman-ready-for-a-real-project) | high | building |
| 2 | [Big phases, fewer tokens, and guards against files that grow too big](#2-big-phases-fewer-tokens-guards-against-big-files) | high | building; first piece merged (not released) |
| | **Next** | | |
| 3 | [Small jobs stay cheap](#3-small-jobs-stay-cheap) | medium | waits for a real run with the scope rule |
| 4 | [No proof, no merge: the last parts](#4-no-proof-no-merge-the-last-parts) | medium | planned |
| | **Later** | | |
| 5 | [The foreman, later](#5-the-foreman-later) | medium | idea |
| 6 | [Replace more of gsd-core, the builder first](#6-replace-more-of-gsd-core) | medium | idea |
| 7 | [Phone apps in phase videos](#7-phone-apps-in-phase-videos) | low | idea |
| 8 | [Small leftovers](#small-leftovers-number-8) | low | idea |

## Steps

### 1. The foreman ready for a real project

- **1a. Three serious faults of the foreman** (fix): merged (not released). Faults
  7, 8 and 9 of [the list](plan-foreman-part3.md#faults-serious). Older faults:
  [part 2](plan-foreman-part2.md), at the end, and
  ["leave it"](plan-foreman-leave-it.md#open). Nobody has reviewed the last five
  mends of the first real run.
- **1b. Fewer needless questions from the foreman, always with fresh pictures**
  (fix): merged (not released), with part 2, brave or careful. Not tried in a real run.
  [Plan](plan-fewer-questions.md);
  [the list](plan-foreman-part3.md#faults-fewer-needless-questions-fresh-pictures);
  [what is open](plan-foreman-leave-it.md#open). Its faults 21 and 22, on the proof
  page, are mended: see number 4.
- **1c. Gather the owner's late wishes first, then check once** (feature): the small first
  step is merged (not released): "mend it after all" is a choice, and the newest answer
  counts. The big part is decided after a real run.
  [Plan, and what to measure](plan-fewer-questions.md#5-late-wishes-gather-mend-once-check-once).
- **1d. The foreman on a real project** (test): the last step. Waits for 1a, 1b and
  the owner's yes. [Plan](plan-foreman.md). Open, for the owner: the
  [plan of number 4](plan-proof-before-merge.md) says that the foreman may merge only
  once number 4 is in. Does this step wait for it?

### 2. Big phases, fewer tokens, guards against big files

- **2a. Big phases, fewer tokens for each build, and guards against files that grow
  too big, the first piece** (feature): merged (not released).
  [Plan](plan-big-phases.md). A line for each file or plan that is too big, and two
  warnings of `gsdt-doctor` (costly model for all builders, old compact point). Why: in
  one real build the helpers filled their memory about 5 to 13 times each. After each
  squeeze they get the rules again and read files a second time. In two real phases
  the squeezes made up 43% of the cost; not all of it can be saved. A compact point of
  300,000 in place of 200,000 makes the builders 9 to 35% cheaper in a replay on paper,
  about 10% in real life.
- **2b. A phase planned in groups, and a limit for the words of a plan** (feature):
  merged (not released). [Plan](plan-big-phases.md), steps 1 and 2.
- **2c. A long UI-SPEC, read by page heading** (feature): merged (not released).
  [Plan](plan-big-phases.md), step 3. Words only: a heading for each page, a size line over
  8,000 words, and each plan names the headings its builder reads.
- **2c-2. Code that cuts the UI-SPEC into a file for each page** (feature): parked on the branch
  `task/big-phases-files`, with eight open faults. [Plan](plan-big-phases.md), step 3. Look again
  after the next real phase, if its spec comes with page headings.
- **2d. A side file: the ok lines leave a big `UI-LOOK`** (feature): merged (not
  released). [Plan](plan-big-phases.md), "Three kinds of answer".
- **2e. A list of the files a phase may have** (feature): merged (not released).
  [Plan](plan-big-phases.md), "A list of files for a phase". 117 kinds were counted in
  three projects.
- **2f. A thin brief for gsd-core's builder** (test): planned, no plan of its own yet. Each builder reads
  about 75,000 tokens of gsd-core's text, 43,000 to 56,000 of them through its brief.
  One short brief of ours may save 8 to 18% of the builders' cost with their builder kept
  (a replay on paper). Test: one saved plan of the made-up project, three builds as today and
  three with the thin brief. It wins when the middle cost is at least 20% lower and no
  hidden check is lost. Needs the owner's yes, and no real phase being built.
- **2g. Our own planner on a real phase** (test): waits for 2b.
  [Plan](plan-planner-setting.md). `gsdt-plan` allows 36 tasks at most, and real
  phases had more. Also to see there: the late-fix rule at a real late fix, and a
  whole run with the mend after the look at the planner's last answer.
- **2h. Full test runs are counted** (feature): merged (not released). [Plan](plan-full-runs.md).
  One gate had 7 full browser runs, 120 minutes; 58 of them on unchanged code, only to
  see a failure again. Now a second full run on the same code needs a reason, and a
  third the owner's typed yes.

### 3. Small jobs stay cheap

- **3a. Shorter plans for small phases** (feature): waits for a real run with the
  scope rule (merged, not released). [Small plan](plan-small-plan.md). 26,859 words as
  built for a phase of 40 words, 17,634 for one of 96. The cause is many promises,
  each with its own test (320 to 600 words of plan for each), not the wording. In the
  first, 30 of 68 proofs had only a line of our own design steps behind them. Idea:
  each screen line and decision names what asked for it. Also open: a cheaper first
  plan (one try lost cases and is out).
- **3b. Small jobs take a short way, risky ones get more checks** (feature): idea.
  [Small jobs](plan-small-jobs.md) for the first part. A typo needs fix, check, done;
  payments and sign-in need everything. Code may make a job stricter, never looser.
  Takes in the small-project mode.

### 4. No proof, no merge: the last parts

- **4a. The last parts** (feature): planned. [Plan](plan-proof-before-merge.md).
  Three wrong lines of the proof page are mended, merged (not released): faults 20, 21
  and 22 of [the whole run](plan-foreman-part3.md#faults-serious).
- **4b. One look at the late mends** (feature): idea. After the last mend, one code review
  and one security look over the whole diff since the last review, before the finish
  question. Until then `gsdt-foreman` only names the files that no review saw.
  [Where it comes from](plan-fewer-questions.md#4-part-2-brave-or-careful).

### 5. The foreman, later

- **5a. Several phases at once, one list of questions** (feature): idea.
  [The foreman's plan](plan-foreman.md), part 5.
- **5b. Learn from the owner's answers** (feature): idea.
  [The foreman's plan](plan-foreman.md), part 4.

- **5c. Full test runs in the foreman's jobs are counted** (feature): idea. They run with
  every hook off, so the count of 2h does not see them.
  [Where it comes from](plan-full-runs.md#later-the-foreman).

### 6. Replace more of gsd-core

- **6a. Replace more of gsd-core, the builder first** (feature): idea; waits for the
  result of 2f. [From scratch](plan-from-scratch.md). Counted on 2026-12-27: gsd-core's
  text is 4 to 14% of a big phase, so leaving it out fully saves 4 to 14% at most, for
  two large and about six medium pieces. If the thin brief does not win, a builder of
  our own is not worth it on cost.

### 7. Phone apps in phase videos

- **7a. Phone apps in phase videos** (feature): idea. [Phase videos](plan-film.md).

## Small leftovers (number 8)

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
  when a file is too long. The size of planning files went to number 2. Branch `task/guard-plan-1219` (local, not pushed).
- The tech stack step in the foreman.
- Measure real phases: where time, money and the owner's minutes go. The first
  numbers are those of the foreman's whole run, below; an earlier try is parked:
  [faster phases](plan-phase-speed.md), change 5.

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

## Finished, waits for a release

- **The foreman runs one whole made-up phase, from the brief to the merge** (test):
  done, landed on 2026-12-26 in 7 h 38 min, about $150, 18 questions:
  [numbers and faults](plan-foreman-part3.md#the-first-whole-run-from-the-brief-to-the-landing-fake-project-2026-12-26).
- **Scope rule for the design steps, and short retests** (feature): merged (not
  released), no plan needed. A phase of 40 words got a kept bill form and a message box
  that nobody asked for, and most of the late serious findings were about them. Now each
  finding says whether the phase caused it; what it did not cause becomes a
  to-do. A retest looks only at the mend and what it touched, two rounds at
  most (one small change was once tested again for 16 minutes). Tried on saved
  reports only. Open: the audit of the built screens, and the time it saves.
- **Fewer screen checks opened again for nothing, and small settings** (fix): merged
  (not released). [Part 3](plan-foreman-part3.md). Lines of `.gsd.conf` that no screen
  depends on no longer count. Before, a newer `main` started two jobs (about $3.55) for
  nothing new. Open: a comment line there, and the toolkit's own files outside
  `.planning/`.
- **`gsdt-batch-report` finds batches in their own worktree** (fix): merged (not
  released), no plan needed. It also says in the README and in `gsdt-finish --help`
  that a pre-merge script has to go to `$GSDT_VALIDATION_DIR`. One that goes to its own
  folder tests the old code in the run before the merge; the run on the joined
  code, before the push, is right. Not changed in code: that would break scripts
  that are right today.
- **The foreman shows a plan's open faults** (feature): merged (not released).
  [Part 3](plan-foreman-part3.md), C. Not seen in the whole run: a job took the mark
  "not ready to build" away before the foreman could ask. Step 1a mends that.
- Also merged, as part of an open job: the first piece of 2a, and the three lines of
  the proof page in 4a.

Numbers before 2026-12-27, for older notes: 1 to 5 are in this list; 6 is 1a, 7 is 2a to 2e,
8 is 1b, 9 is 3a, 10 is 2g, 11 is 1d, 12 is 4a, 13 is 5a, 14 is 5b, 15 is 3b, 16 is 6a,
17 is 1c, 18 is 7a, 19 is 8.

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
