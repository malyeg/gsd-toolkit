# Roadmap

What we want to do with the toolkit, in one place. This is the one plan with
the state of every piece. Last checked: 2027-01-02.

Nine jobs, each with its [steps](#steps) below. **Status** is one of: idea,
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
| 1 | [The foreman ready for a real project](#1-the-foreman-ready-for-a-real-project) | high | 1a to 1c released, and the first piece of 1e; 1d waits |
| 2 | [Big phases, fewer tokens, and guards against files that grow too big](#2-big-phases-fewer-tokens-guards-against-big-files) | high | released in 0.48.0 and 0.49.0, but for the tests 2f (built, not merged) and 2g; 2c-2 is parked |
| 9 | [What the second whole run showed](#9-what-the-second-whole-run-showed) | high | released in 0.49.0, and 9r in 0.50.0; what is open stands at each step |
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

- **1a. Three serious faults of the foreman** (fix): released in 0.48.0. Faults
  7, 8 and 9 of [the list](plan-foreman-part3.md#faults-serious). Older faults:
  [part 2](plan-foreman-part2.md), at the end, and
  ["leave it"](plan-foreman-leave-it.md#open). Nobody has reviewed the last five
  mends of the first real run.
- **1b. Fewer needless questions from the foreman, always with fresh pictures**
  (fix): released in 0.48.0, with part 2, brave or careful. Not tried in a real run.
  [Plan](plan-fewer-questions.md);
  [the list](plan-foreman-part3.md#faults-fewer-needless-questions-fresh-pictures);
  [what is open](plan-foreman-leave-it.md#open). Its faults 21 and 22, on the proof
  page, are mended: see number 4.
- **1c. Gather the owner's late wishes first, then check once** (feature): the small first
  step is released in 0.48.0: "mend it after all" is a choice, and the newest answer
  counts. The big part is decided after a real run.
  [Plan, and what to measure](plan-fewer-questions.md#5-late-wishes-gather-mend-once-check-once).
- **1d. The foreman on a real project** (test): the last step. Waits for 1a, 1b and
  the owner's yes. [Plan](plan-foreman.md). Open, for the owner: the
  [plan of number 4](plan-proof-before-merge.md) says that the foreman may merge only
  once number 4 is in. Does this step wait for it?
- **1e. The foreman reviews the plan of a phase in groups** (feature): the first piece is released in 0.50.0.
  [Plan](plan-foreman-groups.md). Not tried on a whole phase yet: it makes each round itself, and goes on after a kill or a usage limit without paying twice. Next: a brave
  phase sends a fault that stayed open back to the planner by itself. A big phase of a real project needs this.

### 2. Big phases, fewer tokens, guards against big files

- **2a. Big phases, fewer tokens for each build, and guards against files that grow
  too big, the first piece** (feature): released in 0.48.0.
  [Plan](plan-big-phases.md). A line for each file or plan that is too big, and two
  warnings of `gsdt-doctor` (costly model for all builders, old compact point). Why: in
  one real build the helpers filled their memory about 5 to 13 times each. After each
  squeeze they get the rules again and read files a second time. In two real phases
  the squeezes made up 43% of the cost; not all of it can be saved. A compact point of
  300,000 in place of 200,000 makes the builders 9 to 35% cheaper in a replay on paper,
  about 10% in real life.
- **2b. A phase planned in groups, and a limit for the words of a plan** (feature):
  released in 0.48.0. [Plan](plan-big-phases.md), steps 1 and 2.
- **2c. A long UI-SPEC, read by page heading** (feature): released in 0.48.0.
  [Plan](plan-big-phases.md), step 3. Words only: a heading for each page, a size line over
  8,000 words, and each plan names the headings its builder reads.
- **2c-2. Code that cuts the UI-SPEC into a file for each page** (feature): parked on the branch
  `task/big-phases-files`, with eight open faults. [Plan](plan-big-phases.md), step 3. Look again
  after the next real phase, if its spec comes with page headings.
- **2d. A side file: the ok lines leave a big `UI-LOOK`** (feature): released in
  0.48.0. [Plan](plan-big-phases.md), "Three kinds of answer".
- **2e. A list of the files a phase may have** (feature): released in 0.48.0.
  [Plan](plan-big-phases.md), "A list of files for a phase". 117 kinds were counted in
  three projects.
- **2f. A thin brief for the builder** (test): built on its branch, not merged ([plan](plan-thin-builder.md)). Read twice;
  three small mends are left before its test. Each builder reads
  about 75,000 tokens of gsd-core's text, 43,000 to 56,000 of them through its brief.
  One short brief of ours may save 8 to 18% of the builders' cost with their builder kept
  (a replay on paper). Test: one saved plan of the made-up project, three builds as today and
  three with the thin brief. It wins when the middle cost is at least 20% lower and no
  hidden check is lost. Needs the owner's yes, and no real phase being built.
- **2g. Our own planner on a real phase** (test): not yet for a big one. In a big practice phase it left one serious
  clash between two plans that nothing would show ([numbers](plan-big-phases.md#the-big-practice-phase-planned-a-second-time)).
  [Plan](plan-planner-setting.md). `gsdt-plan` allows 36 tasks at most, and real
  phases had more. Also to see there: the late-fix rule at a real late fix, and a
  whole run with the mend after the look at the planner's last answer.
- **2h. Full test runs are counted** (feature): released in 0.48.0. [Plan](plan-full-runs.md).
  One gate had 7 full browser runs, 120 minutes; 58 of them on unchanged code, only to
  see a failure again. Now a second full run on the same code needs a reason, and a
  third the owner's typed yes.

### 3. Small jobs stay cheap

- **3a. Shorter plans for small phases** (feature): waits for a real run with the
  scope rule (released in 0.48.0). [Small plan](plan-small-plan.md). 26,859 words as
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
  Three wrong lines of the proof page are mended, released in 0.48.0: faults 20, 21
  and 22 of [the whole run](plan-foreman-part3.md#faults-serious).
- **4b. One look at the late mends** (feature): the code review is released in 0.49.0 (9h): `gsdt-foreman` has what
  changed after the review reviewed again before it asks. Open, an idea: one security look over the same changes.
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

### 9. What the second whole run showed

The made-up project, 0.48.0 and the compact point, 2026-12-29 and 30. Two phases went
from the brief on, one normal and one big.

- **The normal phase (128 promises) landed**: 7.9 h, at least $167. For each promise that is $1.30,
  or $1.05 without the part that the test itself forced; the run before took $1.22.
- **The big phase (192 promises) was planned in 7 groups**; 2 were built, by choice. Planning took
  at least $313, building those 2 groups $17.76. Nothing had to be repaired where
  the groups meet. 95% of the money was gone before the first line of code.
- **Of 35 fixed pass lines 16 passed, 17 failed, 2 were not seen**; some of the fails are small.
- **37 questions, 14 of them needless.** All 8 builders filled their memory at least once.

The fixes, the most valuable first:

- **9a. One look at all plans together after a replan in groups** (fix): released in 0.49.0. Four plans
  said opposite things about one function: the replan changed one plan and wrote two others on
  the old rule. The papers showed it, but nobody reviewed after a replan. Now a fresh reader does.
- **The last look at all plans, once right before the build** (feature): released in 0.49.0. Two fresh readers, also for
  what a plan forgot to say. An extra check: it failed its own pass line twice, finds more than the look after a replan,
  misses things and has false alarms. [Plan](plan-big-phases.md).
- **9b. "Mend it before group N"** (feature): released in 0.49.0. A finding that touches only later groups
  held up all of them, about $63 for two groups that did not change at all. The new choice
  lets the earlier groups be built, and code holds the named group until the mend is in. Tried
  with stand-ins only, not with a real AI.
- **9c. Fewer questions when "brave"** (fix): released in 0.49.0. Settle technical findings alone, ask once for
  findings with one cause, no "one more round" when nothing was picked. Belongs to 1b.
- **9d. Hold the size of a plan** (fix): released in 0.49.0. Two replans took one plan from 7,064 to 13,075
  words; over the limit the planner only warned. Belongs to 2b.
  Code now cuts a plan over the limit in two between two tasks, word for word. **Open: at compact point
  200,000 no plan is ever cut**, for there is no limit there; to be measured with a real build.
  **Open: less text said twice.** A cut repeats "Assumptions" and "Out of scope" in each half, about 3,000 of 88,000 words in
  a big practice phase. It could be one line, "see plan NN".
- **9e. Cheaper readers in a replan** (fix): released in 0.49.0. The readers share one start, in a first plan too.
  Before, the readers of one replan took $59, and $40 of
  that went into writing the same text to the cache again. 19 of their 50 looks found
  nothing, but each kind of look found something real, so none of them goes.
  Not built: two ideas from the first plan of the same phase ($99.95), not agreed yet:
  - The planners of the groups share one start text too, together with the readers' one. About 60% of
    what they open was already opened for an earlier group; at most about $4 (an estimate).
  - A planner whose memory is squeezed just before it answers the findings: answer in a fresh session
    with the plan, the findings and the files they name. It hit 5 of 19 answers; at most about $6,
    and more a matter of quality. Whether those answers were worse was not checked.
- **9f. Less text before the first line of code** (fix): the first part is released in 0.49.0. In the big phase a builder read
  about 172,000 to 188,000 characters of gsd-core's rules first; the 36,000 on checkpoints are now
  read only for a plan that has one. One small real build: the builder got the short words and
  was not stopped. Belongs to 2f. The next part is under [Ideas](#ideas).
- **9g. The count of full test runs sees more** (fix): released in 0.49.0. A setting in front with a quote or a `$( … )` no
  longer hides a run, and all worktrees of a repo share one count, so a builder's runs are
  not lost with its worktree.
- **9h. A code review after late mends** (fix): released in 0.49.0. Six files changed after the review, and the
  phase was merged all the same. The first half of 4b.
- **9i. Helpers in the background are no longer cut off after 10 minutes** (fix): released in 0.49.0,
  for the foreman's jobs.
- **9j. A job's time limit does not count the computer's sleep** (fix): released in 0.49.0. A look of 20 minutes
  was killed after a night asleep.
- **9k. The file of the groups stays true** (fix): released in 0.49.0, with 9a. The planner made something
  a group earlier than the file says, and the file was not put right.
- **9l. The writer's lock goes back** (fix): released in part, in 0.49.0. `gsdt-plan` gives back a lock that it took for
  the session it runs in. Open: a session that only asked for the next step still keeps the
  lock, and another one is refused. The first way to let it go could end in two writers and
  was taken out; a safe one is still missing.
- **9m. The proof page names what is proved** (fix): released in 0.49.0. It named nothing as proved for a whole
  row of promises: it did not read the rows as a verifier writes them. An example with a
  proof but no result is now said to be just that.
- **9o. Bigger groups** (fix): released in 0.49.0. 7 groups of about 27 promises cost about twice as much for the
  same plan. Now 50 to 70 in a group, 80 at most, and a reader says when it named all it may. One trial with two
  blind judges: [the numbers](plan-big-phases.md#how-big-a-group-is). A big practice
  phase of 192 promises was then planned in 3 groups, not 7, for $205 in place of $271: [the numbers](plan-big-phases.md#the-big-practice-phase-planned-a-second-time). Open: the build of such a group.
- **9p. Two plan reviews for a big group** (feature): released in 0.49.0. In a trial with a group of 80 two rounds named 14 findings
  each, 7 of them the same. A group over 40 now gets two fresh rounds before its replan. In three groups of 58 to 69 five weighty findings stood
  only in the second round; the first alone had about three quarters of them. Open: a second round that is made later can still
  read the first answer in its run folder and in git; only a clean copy of the project for each round would close that.
- **9q. A repair of the plan keeps the agreed screens** (feature): released in 0.49.0. A new change of a screen that nobody asked for goes back once,
  a small hole goes on a list the owner sees, and a replan may mend up to two times more at its end: [how](plan-big-phases.md#a-repair-keeps-the-agreed-screens). Open: a real run.
- **9n. Two more faults from this run** (fix): released in 0.49.0. `gsdt-plan --groups` failed over the groups file of its own
  run, and "mend it after all" stopped the foreman when it changed an agreed screen.
- **9r. Late fixes do not reopen the screens for nothing** (feature): released in 0.50.0, all three parts; it is under
  [Done](#done). [Plan](plan-late-screens.md). Open, for later: an
  icon before the label of a marked spot may pass; in a table the next cell is no text beside the value, and a footer, or a row whose first cell is
  another label, is left out;
  a submodule that the owner let go never comes back (`sub@gone`); phase files that git ignores stop at "commit 05-REVIEW.md";
  `gsdt-ui approve` does not warn when late reviews are still to come; code between a review and its first fix list counts as its fixes;
  a file that git knows and that is changed but not committed is not named before the finish;
  a product that names a test by a name put together (``import(`./${n}.test.js`)``) is not seen; the film's seed script
  after the yes costs a review and a check; a file under `routes/` or `pages/` is product whatever its name
  (`orders.$id.test.tsx`); `_test.rb` is a test only inside a test folder; `import.meta.glob('../*')` at the top loads the texts too, and `./*.js` the tests
  beside it; the time limit of the search does not count inside one long text; when a check is stopped, its `ui_reset` ends up to a second later, and a part of
  it with a process group of its own does not; on Windows only the shell of `ui_reset` is ended, not its helpers.

Not tried in the run: the same pictures keep the owner's yes. Not to be traced: whether a
finding of a review came from a memory lost in a squeeze.

## Small leftovers (number 8)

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
- The last look before the build: the steps of an `--add` that were kept after a stop are paid again when `--as-is` stood beside it.
- The limit of two rounds for a gap holds for the jobs of `gaps` only. A `verifier` or a mending job that mends and checks again by itself is not counted;
  it was not seen in a run.
- The last look before the build: when the head of `<P>-LAST-LOOK.md` is damaged and a question is open, two messages contradict each
  other ("answer L1" and "asks nothing about L1").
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

- One question with two parts, when two findings need one decision (questions 30 and 31 of the
  [second whole run](#9-what-the-second-whole-run-showed)).
- "Mend it" for an open fault that a job took out of a plan: when the changed plan needs a new review first, the question after that review holds the fault once more. Carry the
  answer over to the planner instead.
- After a job that the foreman stopped and that the owner let pass with `--seen`, a review worked in by hand no longer counts as that: one check too many, on the safe side.
- "Left as it is" in a plan, small ones: the same words left in two plans, and taking one back removes both lines; a line written by hand without a number is lost when the plan is made
  anew; taking one back after the last look makes no new look, and says "plans were changed by hand".
- A left fault that was mended in other words: the foreman asks at its next question whether the "leave it" still counts.
- A phase in groups that was in the middle of its build when the foreman was updated gets one question too many about jobs that go in circles.
- "Try again" is recommended once after a refused command. A job that was killed in between (not one that met a usage limit) makes it recommended once more.
- `gsdt-plan --findings` can show one number twice after the review is folded in: a finding of that review, and a line left by hand.
- A review that only counts in words beside its numbered findings ("two HIGH and one MEDIUM concerns. The export is worse.") still passes as read, though its second sentence says something.
- The session that leads a build reads about 110,000 tokens of gsd-core's steps before its first builder starts
  (gsd-core 1.26.0, three tries with two tiny plans: 150,000 to 166,000 in use at the first order, 170,000 to 183,000 at
  the end). Find out what of it is needed.
- Say it when a new gsd-core tells the leader to paste more into the orders of its builders.
- The check job of a big review: one job for each group above 40 findings, and the review only once in its prompt. Agreed, after the thin builder ([plan](plan-foreman-groups.md)).
- The foreman counts "nothing to ask" twice for one step, also when a new review came between the two.
- A question of the foreman shows the words that the owner agreed to before. A first try settled
  such a finding without a word, and was taken out on purpose.
- Short texts of about 2,000 characters for two more long rules that each builder reads (safe paths
  in a worktree, 33,700 characters; tests first, 21,400), each with the path of the full file. The path
  guard commands and the order of the test steps stay word for word; when gsd-core changes its
  file, the builder gets the full one and it is said. A trial, after the checkpoints part of 9f
  has run in real phases.
- A second language that reads naturally (feature): idea, medium importance, not
  approved for building ([plan](plan-second-language.md)).

## Finished, waits for a release

Nothing now.

Numbers before 2026-12-27, for older notes: 1 to 5 are in this list; 6 is 1a, 7 is 2a to 2e,
8 is 1b, 9 is 3a, 10 is 2g, 11 is 1d, 12 is 4a, 13 is 5a, 14 is 5b, 15 is 3b, 16 is 6a,
17 is 1c, 18 is 7a, 19 is 8.

## Done

The last ones; the rest is in the [changelog](../CHANGELOG.md).

In 0.50.0. The pieces of an open job stand at their step above.

- **9r. Late fixes do not reopen the screens for nothing** (feature): [Plan](plan-late-screens.md). In a real phase the owner
  was asked 4 more times over a new time and number, and 14 check rounds ran. Now marked spots that change by themselves and drawing noise do not
  count, and a change that no picture shows is said in words. The yes comes once, at the end, after security, and files that changed after
  their review are reviewed again before it, or named. A change in only tests keeps the live audit and the owner test. `ui_reset` sets the test data
  back. Not tried in a real phase. What is open stands at [number 9](#9-what-the-second-whole-run-showed).
- **The foreman takes a phase in groups through its review** (feature): the first piece of 1e. Not tried on a whole phase. [Plan](plan-foreman-groups.md).
- **Fewer needless stops and questions of the foreman, and smaller fixes** (fix): each one stands in the [changelog](../CHANGELOG.md).

In 0.49.0. What is still open stands at each step of [number 9](#9-what-the-second-whole-run-showed). The pieces with
a number have not run together in a whole phase yet; the planning, without 9q and the last look, ran once for a big practice phase.

- **Planning a big phase**: 9a (one look at all plans after a replan) and the last look right before the build, 9b (mend it before group N), 9d (a plan that
  is too long is cut), 9e (readers share their start), 9k (the file of the groups), 9o (bigger groups), 9p (two plan reviews), 9q (the agreed screens).
- **The foreman**: 9c (fewer questions), 9h (a review after late mends), 9i (helpers not cut off), 9j (the computer's sleep), 9n.
- **Every project**: the first part of 9f (the text on checkpoints), 9g (one count of full test runs), a part of 9l (the writer's lock), 9m (the proof page).
- **The compact point reaches the jobs of the foreman and of `gsdt-plan`** (fix). Tried in the
  [second whole run](#9-what-the-second-whole-run-showed): it arrives, and three memories still
  went a little over it (up to 308,578 for 300,000).

In 0.48.0, with what is still open. The pieces of an open job stand at their step above.

- **Scope rule for the design steps, and short retests** (feature): released in
  0.48.0, no plan needed. A phase of 40 words got a kept bill form and a message box
  that nobody asked for, and most of the late serious findings were about them. Now each
  finding says whether the phase caused it; what it did not cause becomes a
  to-do. A retest looks only at the mend and what it touched, two rounds at
  most (one small change was once tested again for 16 minutes). Tried on saved
  reports only. Open: the audit of the built screens, and the time it saves.
- **Fewer screen checks opened again for nothing, and small settings** (fix): released in
  0.48.0. [Part 3](plan-foreman-part3.md). Lines of `.gsd.conf` that no screen
  depends on no longer count. Before, a newer `main` started two jobs (about $3.55) for
  nothing new. Open: a comment line there, and the toolkit's own files outside
  `.planning/`.
- **`gsdt-batch-report` finds batches in their own worktree** (fix): released in
  0.48.0, no plan needed. It also says in the README and in `gsdt-finish --help`
  that a pre-merge script has to go to `$GSDT_VALIDATION_DIR`. One that goes to its own
  folder tests the old code in the run before the merge; the run on the joined
  code, before the push, is right. Not changed in code: that would break scripts
  that are right today.
- **The foreman shows a plan's open faults** (feature): released in 0.48.0.
  [Part 3](plan-foreman-part3.md), C. Not seen in the whole run: a job took the mark
  "not ready to build" away before the foreman could ask. Step 1a mends that.
- **The foreman runs one whole made-up phase, from the brief to the merge** (test):
  done, landed on 2026-12-26 in 7 h 38 min, about $150, 18 questions:
  [numbers and faults](plan-foreman-part3.md#the-first-whole-run-from-the-brief-to-the-landing-fake-project-2026-12-26).

Older releases:

- 0.47.0: a look at the last answer of `gsdt-plan` ([plan](plan-small-plan.md)); the foreman's finish after the owner's yes, for a fake project only ([plan](plan-foreman-part3.md))
- 0.46.0: a cheaper replan by `gsdt-plan` ([plan](plan-small-plan.md)); the owner's "leave it" in the foreman, written by the program ([plan](plan-foreman-leave-it.md)); stricter reading of code examples and of old answers
- 0.45.0: one small job goes straight in ([plan](plan-small-jobs.md)); what a phase proved, `gsdt-list <N>` ([plan](plan-proof-before-merge.md), part 2); the foreman, for a fake project only ([part 2](plan-foreman-part2.md))
- 0.44.0: `gsdt-finish` no longer merges with no tests or no phase folder in silence, and `--pr` runs the tests first ([plan](plan-proof-before-merge.md), part 1)
- 0.43.0: `planner = gsdt` in `.gsd.conf`: the flow plans with our own planner, and the owner's answers to the review reach it ([plan](plan-planner-setting.md))
- 0.42.0: our own planner `gsdt-plan` as an extra command; a late fix keeps what was agreed ([loop limits](plan-loop-limits.md), point 6)
- 0.41.1: a `DESIGN.md` changed by the build no longer restarts the design review
- 0.41.0: the screen checks stop going round
- 0.40.0: a brand-new phase starts at its first step
