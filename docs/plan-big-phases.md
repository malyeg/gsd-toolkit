# Plan: big phases, and fewer tokens for each build

Status: **released in 0.48.0: the first small piece of the size guards, steps 1, 2 and 4, step 3 as words only, the side files and the
list of files. Released in 0.49.0: bigger groups, two first reviews for a big group, the cut of a plan that is too long, a repair that keeps
the agreed screens, and the two looks at all plans together.** The code that cuts a UI-SPEC into files is parked. [Roadmap](ROADMAP.md) number 2.
Measured on saved builds of a made-up project, on made-up plans and on the logs of three real phases; no paid run.

## What it must solve

1. A costly model for every builder. (Not proven to be a cause: see "Three real phases".)
2. Plans too big for one builder's memory.
3. Phases of 100 tasks and more. `gsdt-plan` allows 9 plans of 4 tasks.
4. Rules and briefs that each builder reads.
5. A big `UI-SPEC.md` that is searched again and again.
6. An old compact point that stays in a worktree.
7. What a builder gets again after each squeeze of its memory.
8. Files that grow too big, and are read again and again.
9. Several files in a phase with the same content.

## What we know

**The planner.** Tried with made-up plans on `checkPlan`:

| Plan | Answer |
|---|---|
| 25 plans that cover all of 100 promises | refused: at most 9, "or say in assumptions which part does not fit" |
| 9 plans, 64 promises left out and said in assumptions | refused, 64 times "no task proves it" |
| 9 plans, 360 promises, 10 on each test | passes |

So nothing is left out in silence, but the advice is a dead end, and the only
way through is to stuff the plans.

**The builder.** 14 saved builders, all on Sonnet, one small project. The words
of the plan tell best how full the memory gets (fit 0.95; tasks 0.82): about
140,000 tokens, plus 14,600 for each 1,000 words. The worst miss was 34,000.

| Plan words | 2,159 | 4,890 | 8,062 | 8,309 | 13,132 | 16,386 |
|---|---|---|---|---|---|---|
| Fullest memory | 138k | 201k | 248k | 287k | 340k | 366k, squeezed |

**What it reads.** gsd-core gives each builder about 50,000 tokens of its own
texts. Of one of our plans of 8,062 words, half is not tasks; 1,189 words are
the review ledger, which a builder does not need.

**Why plans are long.** Many promises, each with its own test (320 to 600 words
for each), not the wording. In a phase from a brief of 40 words the plans had
26,859 words, and 30 of 68 proofs had only a line of our own design steps
behind them. That is step 3a of the roadmap; the scope rule (released in 0.48.0)
comes first.

**The design steps** grew the same way: they had no rule for what belongs to a
phase and no end for their rounds. In one job 81% of 46 minutes was the
reviewing helper.

**Three real phases** (2026-12-27, from their logs: 148 builders, $850, $833 and $595 so far):

| What | Number |
|---|---|
| The builders' share of the phase | 38 to 62% |
| Squeezes: the summary, filling up again, reading again | 13% of the phase with a compact point of 300,000; 43% twice with 200,000. That is all they cost, not what can be saved |
| A compact point of 300,000 in place of 200,000 | builders 9 to 35% cheaper in a replay on paper, whose upper end is too rosy; about 10% in real life for the same amount written, on other work. The first rough replay had said 3 to 13% |
| Over 300,000 | no clear gain any more |
| gsd-core's own text for each builder | about 75,000 tokens: 19,000 at the start, 43,000 to 56,000 later through the brief |
| Sonnet against Opus as the builder | $4.09 against $4.29 for each task, $4.58 against $4.17 for each 1,000 words of plan. Sonnet wrote 2.3 times as much. 6 plans against 31, not the same ones: a hint, no proof |

## The pick

Small parts that work while gsd-core still starts the builders. Our own build
step could also drop most of gsd-core's 50,000 tokens, but then commits,
worktrees and recovery are ours too. Only if the trial still shows squeezes.

## Steps, in this order

### 1. A size check before the build

- Most words in a plan = (compact point - 140,000) / 20: 8,000 at 300,000 and
  3,000 at 200,000. No saved build within it went over its compact point.
- `gsdt-plan` sends a much bigger plan back to be split. For gsd-core's plans `gsdt-flow-next` warns.
- Dropped: at most 3 promises for each test. See "As built".
- The dead-end advice goes; the message names the groups of step 2.
- The review ledger moves out of the plan to a file of its own.

**As built** for `gsdt-plan`:
- **The refusal holds only from 6,000 words up (a compact point of 260,000).** The rule gives 3,000 words at 200,000,
  and splitting does not get there: in 34 of 36 saved plan runs at least one task alone is bigger (median 3,400
  words, at most 5,300). A refusal there would end such a run with no plan. Under 6,000 only the warning of `gsdt-flow-next` stands.
  **Open: what to do at 200,000.**
- **Up to 25% over the limit a plan is saved at once, with a warning.** The first ask and the message name the limit
  itself, 8,000 at 300,000. Counted again on 37 saved plans (4,677 to 10,982 words):

  | Spare part | 0% | 10% | 15% | 20% | **25%** | 30% | 40% |
  |---|---|---|---|---|---|---|---|
  | Plans that go back | 12 | 8 | 7 | 5 | **2** | 1 | 0 |

  25% is a good place: five plans lie close together between 9,406 and 9,829 words, and nothing but two real
  outliers above 10,000.
- **What the spare part rests on is cost, not room.** With the setting at 300,000 the real squeeze comes at about
  267,000 tokens (169,000 at 200,000; measured in the logs of real phases). By the fit above about 8,700 words fit
  without a squeeze, and 10,000 words mean about one. One squeeze costs an estimated $0.30 to $0.85. The mend rounds of the
  saved runs cost $0.20 to $0.62, and those were small; a split writes whole tasks again, and one plan more is one
  builder more with its own start. So it is about even at worst, not a clear gain.
- **A paid plan is not thrown away for its size.** Still too long after the last try, and nothing else wrong: it is
  saved with the same warning, and its size is not asked for again in that run. Any other fault that is left stops, as before.
- **What is still over the limit when the plans are saved, code cuts in two** (`src/plan-cut.ts`), between two tasks, where the longer
  half is the shortest, and again until each half fits. No AI and no new round: it is part of the same commit, after the look at all plans.
  Each task stays word for word; only "task 4.3" becomes the new number where that task moved. The second half is a new plan of the same
  group ("goes on from plan 04"), waits for the first, and who waited for the first waits for both. A plan that speaks of
  "plan 04" gets one sentence that says where the rest is now. A number that stands alone ("as in 4.3", "until 4.3") is never changed, for it may be
  a version, a price or a time: the head of its plan says which task it is now, a line warns with the place, and the run record keeps it (`left`). After each replan code goes over the
  sentences that cuts wrote (`trueHeads`): a new task with the number of a moved one gets the next number its plan never had, and what speaks of a task or a plan that is gone is taken out.
  A plan that is built is never cut: `gsdt-plan` does not run once a plan of the phase has a SUMMARY. The rows of `<P>-VALIDATION.md` follow while it is an untouched draft; else a line warns. The must-haves of the whole plan go to the second half; the first has the
  first done line of each of its tasks. All checks run on the result; when one does not like it, or a plan of a later group would then be
  built before the second half, or the group has as many plans as a group may have, the plan stays whole, with the warning. The run record says it (`cut`). On the 13 plans of the second whole run:
  six over the limit became two each, the longest half about 6,100 words. There is no limit, so no cut, where the
  limit would be under 6,000 words (`compact_at = 200000`).
- The planner is not told the limit before: its first prompt is held word for word by the tests of 0.45.0.
- **No limit of 3 promises for a test: dropped.** All 36 saved runs break it, in 143 of 920 tests, with up to 14 ids on one
  test. As a refusal it would send back every plan.
- The ledger is `<P>-PLAN-LEDGER.md`, one for the phase, with a part for each plan: so the answers of a plan that is
  dropped stay, and gsd-core does not take it for a plan. It is written word for word and never shortened.
- The plan keeps the heading and one line for each round, with the commit of the review. The flow needs a plan that
  changes at each replan, and `gsdt-plan` and the foreman read in that line that a review is folded in.
- An older plan with the ledger inside, or one where gsd-core folded a review in, gives its rounds to the file at the
  next replan. In 12 saved plans no line was lost.
- gsd-core's review reads the plan files only. The plan names the ledger, and the `review` step says to give it to the
  reviewer. The three readers of `gsdt-plan` see the answers as before.
- A replan never stops for a plan that was over the limit before it. One that grows over it is sent back.

### 2. One phase, planned in groups

- A short first turn writes `<P>-GROUPS.md`: 2 to 8 groups, what each delivers,
  its promise ids. Code checks that each id is in exactly one group.
- `gsdt-plan` runs once for each group, in order. A later group gets what the
  earlier ones create, as if it exists.
- All groups are planned before the build, so plan, review, build and their gates
  stay as they are. The price: a later group cannot learn from built code.
- Promise ids stay the phase's; plan numbers run on.
- A hard case is answered in the group that changes that screen or stored thing.
  At the end one check over the whole phase: each id proven, each page named.
- One review for each group and a short look at the seams, in one
  `<P>-REVIEWS.md`. It counts only when all groups are in it.
- A replan touches the group with the finding, and a group that uses something
  whose shape changed.
- After such a replan one fresh reader gets all plans in one text and looks only for places where two of them do
  not fit (`together` in `src/commands/plan.ts`). In the second whole run nobody did, and four plans said opposite things
  about one function. Over 350,000 characters (at `compact_at = 200000`: 233,333) the proofs, tests, hard cases, check commands
  and done lines are left out of that text; the 13 plans of that run are 260,000 without them, and one reader holds that. The groups it names
  mend once, a later group that uses what such a mend changed is asked whether it still fits, the same reader looks again, and the rest stays open.
  Each step is kept in the progress file. Plans that are too long for one reader even so go to several, so that each two plans stand in front of one of them.
- **That look finds about half.** Measured on the saved plans of that run, against seven places that were known: one reader with the
  short text found 3 in each of two tries ($1.82 and $1.90), and three readers with the tests and done lines too, each with a part of
  the plans, also 3 ($8.10). One blind try with all plans at 303,000 characters and more memory found all seven. So it is one reader, and
  "the plans fit together" means that it found nothing, not that nothing is there.
- **A name that no plan makes any more is found by code** (`goneNames`, `goneHits` in `src/plan-groups.ts`): what stood in `creates:` before the
  replan and stands there now in no entry. Each plan that still names it is a place the reader must answer; one that it leaves out is
  asked once more, then the look does not count. Only names that look like code: a plain word such as "today" would hit everywhere. Of `tripApi.addCost` a call of
  `addCost` alone counts too. `Trip.total` is never called gone while any entry still says "total".
- **One look finds about half to two thirds of what is there.** Measured on groups 5 and 6 of the second whole run: its first
  looks made 15 findings; the same readers with the same text, started fresh, found 7 of them again, and others that it had not.
  That is why there are three kinds of look, a second look after the mends and the look at all plans, and why none is
  dropped to save money. It also means that "it lost a finding" proves nothing about a change in the readers' text: compare
  several tries of the old text with several of the new one, and let somebody judge the findings who does not know which is which.
- The three readers of a replan share one start (`changeStart`): the agreement, the code, the findings with their answers, what
  changed, and each changed task whole. The text is long, so it is written once for the two readers of one model.
- `creates:` in `<P>-GROUPS.md` follows the plans: what an earlier group makes after all is added there (`madeWhere`). An id that
  the split gave too early is not moved: code cannot see that.

**As built** (`src/plan-groups.ts`, `src/commands/plan.ts`):

**When a phase is planned in groups.** Code decides, before any AI runs, by the number of promise ids. Counted again on
the 37 saved plans (22 to 58 ids each):

| | least | middle | most |
|---|---|---|---|
| Words of plan for each id | 104 | **169** | 314 |
| Ids that one task proves | 7.5 | **15** | 28.5 |

**From 150 ids on, groups.** Three things can fill one run, and the lowest limit decides:

| Limit | From | How it is counted |
|---|---|---|
| **Time** | **150 ids** | The first turn took about 134 seconds and 5.9 more for each id, so the 20 minutes of one AI run are over at about 180. That line is drawn from phases of 58 ids at most, so some room is left. |
| Words | 427 ids | 9 plans of 8,000 words (compact point 300,000), 169 words for each id. At 260,000 it is 320. |
| Tasks | 540 ids | 36 tasks, 15 ids each. By the worst saved plan 270. |

- **Time decides today, always.** Words would decide only with a limit under 2,817 words for a plan, and under 6,000 there is no limit
  (see step 1). The code compares all three all the same.
- **No grey zone is left.** By the worst saved plan the words are full at 230 ids and the tasks at 270, both over 150. A phase below 150
  whose plan still has more than 9 plans is refused, and the message names `gsdt-plan <N> --groups`.
- Below, nothing is different: the same ask, the same runs, the same files.
- `--groups` and `--no-groups` force it. A `<P>-GROUPS.md` that is there always means groups. No ids to count: one run.
- **`--timeout` does not move the start.** Who asks before the plan, such as the foreman, does not know the flag. More time and one run:
  `--no-groups --timeout 60`. Such a run says first that the time may not be enough.
- A first plan that runs out of time names `--groups` and `--timeout`, whatever its size.

**The groups file.** `<P>-GROUPS.md` has for each group what it delivers, what it uses, its pages, its ids, what it
creates, and its plan files. It is written and committed right after the first turn. A person may change it: the same
checks run on it before any AI does.

**One group after the other.**
- The checks see the plans of all groups so far as one plan. So a file that an earlier group creates counts as there, but
  only for a plan that surely runs later. An id, a plan number or a new file of another group is refused.
- The plan files are written only when all groups are planned, in one commit. Until then nothing in the repo looks like
  a plan, so the flow, the guard and the build needed no change. Finished groups wait in `.git/gsdt-plan/<P>-groups.json`.
- The finished groups are saved whole or not at all: a kill in the middle leaves the older copy. A group that is not planned yet can be split in the file;
  those before it stay when their entries are the same.
- After a stop the same command goes on with the first open group. A group whose entry was changed, and all after it,
  is planned again. The message then is not "no plan for phase N", for that one hands the phase to gsd-core.
- The rule "each plan proves a requirement" does not hold in groups: a group can have only examples and edges.
- At the end all plans are checked together once more.

**The review.** `## <Reviewer> Review (group 1)` and so on, then `## <Reviewer> Review (seams)`. `reviewsProblem` wants a good
section for each. A replan does not make up for a missing one; once a plan ran nobody is sent back. Only a phase whose
`<P>-GROUPS.md` names plans is held to it: 192 saved reviews get the same answer as before. gsd-core's review has no
switch for one group, and a second run writes a new file over the first. So:
- For such a phase the flow does not name `/gsd-review`. It names each round, its plan files and its heading. The step text says which
  steps of gsd-core's review to follow and which two to leave out.
- A round that failed still says `"ok": true`, and one that never started says `"stubbed": false`. A review needs both.
- Only the headings of the rounds are parts. A reviewer's own "## Overall Review", or a table inside its report, belongs to its round.
- **One reader** (`groupReview` in `src/group-review.ts`). For each group and the seams it says good, failed, missing or old.
  Before, four places read the text by themselves: `reviewsProblem` (for the flow and the guard), `reviewRead` (for the proof and the
  count of answers), the replan, and `reviewGroups`. Now all of them ask it. What it does not know for sure is missing.
- **Two first rounds for a big group.** In a trial with a group of 80 promises each of two fresh rounds named 14 findings, and only 7 were the same. So a
  group over 40 promises (`GROUP_IDS.deep`, the number from which on a reader may name more) wants `(group 1, round 1 of 2)` and `(group 1, round 2 of 2)`, with
  the same words for both, and neither reviewer sees the other round. `groupReview` says "second round missing" until both are good; a round that failed, or one text under both
  headings, is not the second one. Both go into one replan, and both keep their numbers: a finding that both name is mended once, and the other answer says "the same as F2" (`planProblems` looks that
  F2 has an answer of its own that says the same).
  - The flow asks only for the rounds that are missing, failed or old, never again for a good one.
  - A finding that is dropped may point to another one only when that one weighs as much; else it needs a reason of its own.
  - **After a replan** one round is enough, as before: `<P>-PLAN-LEDGER.md` has more lines `### Round` than when these plans were first made.
  - **A phase from before:** `gsdt-plan` writes `<!-- gsdt: read-twice answered=<n> -->` into the head of `<P>-GROUPS.md` (n = the rounds in the ledger when these plans were first made). Where it is missing, an older version planned the phase, and a
    round with the plain heading `(group 1)` is a whole review. Where it stands, a plain heading counts as the first round. The head is in no mark, so no round gets old by it.
  - **The second reader must not read the first answer.** In the practice runs a reviewer could open `<P>-REVIEWS.md` in 5 rounds and did in 3 of them, once every finding in it. None of 19 opened the
    run folders in the git directory. (No prompt told them not to.) So both rounds start at the same time, neither goes into the file before both are good, and a good one that stands there alone is taken out while the
    other is made again. No answer is lost: it stays in its run folder, beside the next folder for the same plans, and in git.
  - **No lock by code.** gsd-core starts the reviewer with fixed arguments and none of them closes a file. A folder without read rights would also shut out a round that still writes, the session that needs the
    answer, and `--recover-review` after a kill. A clean copy of the project for each round would hold, but it is much more than this. What is left open: when one round is made later, the first answer still lies in its run folder and in git.
  - **In groups of 58, 65 and 69** both rounds were fresh, for the first answer was kept out of the project until all were done. Of the high and medium findings 12 stood in both,
    2 only in the first and 5 only in the second (one that stands in two groups counts twice). So the first round alone saw about three quarters.
    That is one run.
- **Only a phase whose `<P>-GROUPS.md` names plans has rounds.** Without it every review is read as before, whatever its headings say.
- **Failed:** the words of a failure anywhere in the round, its consensus and the table after it too, however long it is. **A quote is none:** the words
  stand in backticks or quotation marks inside a sentence. All else is failed: one round more costs little, a failed one that counts costs much.
- **Nobody is sent back once a plan ran**, and only the summary of a plan of this phase says that. The proof still names a round that is missing.
- **Old:** the plans of the round, or its entry in `<P>-GROUPS.md`, changed after it. Two things tell what it read. Its first line, `Plans read: <mark>`: the
  flow prints it for each round before the review, and the session copies it. The mark is a hash of the plans and the entry. When it is the mark of the plans as
  they are now, the round counts, also when it says word for word what the old one said. When it is the mark of an older state, each change since then is
  looked at. A round with no such line, or a wrong one: git tells, by content, not by dates. The round was made in the oldest commit from which on its text is the
  same. A wrong mark in a round that nobody committed yet is old, for nobody can tell. **A replan is told apart by its line** `### Round <n> — <commit>`, which `gsdt-plan` adds to
  `<P>-PLAN-LEDGER.md` in the commit that changes the plans. The line counts only when that commit holds the very review that stood there before the replan.
  Any other change is somebody's hand, and so is what is not committed. So `gsdt-plan --replan` in groups wants the review in git first. It holds
  after a rebase too, as long as git still has the old commit; in a new clone it has not, and the round is reviewed again.
- A replan by gsd-core leaves no such line. So for a phase in groups the flow and the guard name `gsdt-plan --replan` in every project.
- **No sorting of prose.** Each part (a round, or what stands outside of them) is read by itself, by the reader of every other review (`reviewRead`). It says
  "nothing found" and names no severity (blocker, critical, high or medium, in capitals or with a capital first letter, or right after the word severity), or the part is something to answer: its findings with their numbers, and the whole part word for word when more stands there. Outside is
  what comes before the first round, and all from a "checked" table at the end on. A first version sorted the words and looked for the group that a text
  names; two rounds of review found new holes in it each time.
- Walked by these words with gsd-core's real lane and a fake codex: five rounds, one that failed and one that never
  started, both run again. Still not
  tried: a real session and a real reviewer.

**The replan.**
- **Who is asked:** a round goes whole to its group. The seams, and what stands outside the rounds, go whole to every group, and nobody has to say whose a finding is.
  A finding has one number for all; each group that was asked has to answer it. One "real" makes it real, and `<P>-FINDINGS.md` has all answers in one line.
  A group is not asked only when its own round, the seams and the rest all found nothing.
- **A group with nothing to change keeps its plan files byte for byte.** Only the ledger says how it answered. So its round stays good, and nobody reviews it again. When no
  plan changed at all, the flow reads in the ledger that this very review is folded in (`foldedIn`).
- **The price.** A group is asked over its kept plan, in the form of small changes. When it changes nothing no reader runs, so it is one turn of the planner. **An estimate: $1.90
  for one ask** ($1.27 to $1.89 in three saved replans of a kept plan, middle $1.88; each changed 4 tasks or was stopped later, over a plan of 71 ids). No
  saved one changed nothing, so the real price of that is not measured. So one finding in the seams of a phase with 8 groups costs up to about $15 when all have to look.
- A later group is asked as well when one of its tasks uses something of a task whose files, names or action changed. A
  changed test alone is no reason. A name of one or two letters counts where it stands as code (`g2(…)`, or in code marks); in a plan that waits for the
  changed one two letters are enough as a word, and its links count too. That question is the program's own: it does not go into `<P>-FINDINGS.md`.
- **What a group breaks in a later one is mended by the later one, in its turn** (a renamed file). The checks of a group leave out what they find in the plans
  of a later one; that one is asked with these very words. The last check looks at all plans together, as before.
- **Each problem has its group as data** (`planProblems`, `fileProblems`; `homesOf` in `src/plan-groups.ts` knows the group of a plan, a file, a promise, a page, a
  risk). It is said where the problem is found. Nothing reads it out of the words: they are for people, and may change.
- **No two findings have one number.** The review keeps its numbers, since its answers are counted by them. What is left open and meets one of them gets the
  next free one, the same in `--findings` and in the replan.
- A group whose plans were changed by hand is made again whole, as a phase without groups is today.
- **A no to what the plans change in the agreed screens** goes to every group that changes a screen, for the no is to all of these changes; when none does, to all.
  No group can answer it with "not real".
- What the last look leaves open in group 2 counts from F2001 on, in group 3 from F3001 on: a no of the owner has F201 and up.
- The warning for a plan over the word limit comes once, at the end, for all groups, counted in the saved files.

#### How big a group is

The first real split made 7 groups of about 27 promises: the question said "about 25 to 60", for the plans saved until then had 22 to 58.
Its first plan cost $52 for each 100 promises; two phases of 121 and 128, planned whole, cost $13 and $16. So a trial, on 2026-12-30, in
the made-up project: groups 1 to 3 (80 promises) planned again as one group, from the same commit.

| | three groups | one group, 6 findings for a reader | one group, 15 findings |
|---|---|---|---|
| Cost, minutes | $39.79, 87 | $18.46, 33 | $23.37, 49 |
| Looks of readers, findings (high) | 22, 41 (14) | 7, 19 (3) | 8, 34 (10) |
| Words of plan for each promise, rows of proof | 456, 95 | 223, 64 | 251, 81 |
| First turn (limit 20 min) | 6 to 10 min | 13.2 min | 18.3 min |
| Blind judge, own search: serious faults, promises lost | 2, 0 | 1, 0 | 2, 0 |
| Blind judge, 32 known faults: how many are left | 8 | 6 | 7 |

**What we set** (`GROUP_IDS`, `bigGroups` in `src/plan-groups.ts`; `findingsMost`, `firstMinutes` in `src/planner.ts`):
- **50 to 70 promises in a group, as few groups as that allows, never more than 80.** Code counts. A split with a group over 80 goes back
  once. After that the plan goes on with the better split and a warning, also when the answer cannot be used: size never stops a phase.
  Only when nobody answers (out of time, a usage limit) it stops there, saves no split, and the next run asks again.
- **30 minutes for the first turn of a group over 50.** `--timeout` goes before it. All other turns keep 20.
- **10 findings for each reader in a group over 40, else 6.** With 6, the readers of promises and of tests used them all; with 15, only the
  reader of tests did. A reader that uses all it may is named on the screen, at the end, and in the run record (`at_the_limit`).
  The second look keeps its limit of 3, and a reader that uses all 3 is named too.
- A `<P>-GROUPS.md` that is there keeps its groups. One with a group over 80 gets the warning.

**Not proven:**
- One run each. A small difference says nothing.
- That more findings make a better plan: with 15 the readers found 7 more high ones, and the plan was judged no better.
- 18 of the 32 known faults were found by the plan review in the plans of the three groups themselves, so that list is hard on them. On the
  other 14 all three are equal.
- The build of such a group. The planning of a whole big phase with 3 groups cost $205, more than our estimate of $125 to $190: see the next part.
- A phase of up to 149 promises, planned in one run, keeps 6 findings: its readers may be cut off in the same way.

#### The big practice phase, planned a second time

On 2026-12-31 the big practice phase of 192 promises was planned again, up to "ready to build": 3 groups, two first rounds of the
plan review for each, plans cut by code. Nothing was built.

| | first time | second time | wish |
|---|---|---|---|
| Groups | 7 | 3 | 3 to 4 |
| Money, minutes | $271.3, about 410 | $204.7, 324 | $215, 360 |
| Words of all plans | 113,027 | 93,248 | 77,000, **missed** |
| Longest plan, in words | over 10,000 | 7,535 | 8,000 |
| Questions to the owner | not compared | 6 | 4, **missed** |
| Findings of the plan review that were mended | not compared | 44 of 45 | 9 of 10 |
| Promises lost | not compared | 0 of 192 | 0 |
| Clashes between plans: serious, medium | 0, 7 | 1, 3 | no more serious ones, **missed** |

- **The saving came from the first plan and the first replan.** The four small replans after it, with their design looks, cost about $81; the first time that part cost $73.6.
- **The plans are not as good yet.** Two fresh readers, who did not know which set was which, looked only at where plans meet. The serious clash: one plan makes a
  rule that each route must ask for, and four places in other plans do not say it. For two of them no test would go red. That it is serious is one reader's word: the check of the review's findings
  called the same kind of hole medium. The first set has more clashes, but most of them would stop the builder by themselves.
- **So `planner = gsdt` is not for a real big phase yet.**
- One run each. The mends that keep the agreed screens came after it and were not in it.

### 3. A long UI-SPEC, read by page heading

One read gives about 100 KB at most, so a bigger spec can only be searched. 105
different saved specs of real projects were counted (2026-12-27): 4,752 words in the
middle, 25 of them over 8,000, the longest 26,344. **None has a page heading**:
gsd-core writes a spec by topic (layout, color, words).

**What we do: words only.** No file is cut, no gate looks at it, nothing stops.

- The `ui-phase` step asks for one `## Page: /path` for each page of the layout, and
  above them `## Shared` with all that holds for every page. `## UI Considerations`
  keeps its own heading: gsd-core and our planner look for it by that name.
- A spec over 8,000 words gets one size line. With page headings it says: read
  Shared and your page by heading. Without: write them at the next `ui-phase`. An
  agreed spec is never rewritten for this.
- `gsdt-plan` asks the planner which pages each plan changes, only when the spec has page
  headings. The plan then gets one line that names these headings. The whole spec stays
  in the `<context>` of the plan.
- With gsd-core's planner the `execute` step tells the builders to read by heading.

**As built** (`specPages`, `phaseSizes` in `src/context.ts`; `withPages`, `renderPlans` in `src/planner.ts`):
- The line in a plan names "`## Shared` and every other part that is no page", not Shared alone. So
  a rule that stands under a heading of its own is not missed. It also says: before you change
  something on another page, read its heading too.
- The pages are a reading list, no rule. No check looks at them: a page with no heading is left out, and an
  empty answer means no line. A finding about this list alone is answered as not real, for the check of the
  answers looks at tasks. The form tells the planner so.
- A spec with no page heading: the question, the form and the plans are the same as before, byte for byte.

**Measured** on copies of two saved specs, with the headings put in by hand. Only whole parts were moved; a part
that speaks of more than one page stayed in the shared part.

| Words | Spec A (3 pages) | Spec B (9 pages) |
|---|---|---|
| whole | 19,521 | 16,635 |
| shared | 8,290 | 7,725 |
| shared + one page | 14,457, 13,145 and 8,490 (74%, 67%, 43%) | 8,138 to 9,589 (49% to 58%) |

So a builder of one page saves a quarter to a little over half of it. The shared part alone is about 8,000 words. In spec A
most of that is tables for all pages and records (decisions, what the design review changed, what differs
from the sketch), which no builder of one page needs whole.

**Parked: code that cuts the spec into page files.** It stands on the branch `task/big-phases-files` (c753405): a file for the
shared part and one for each page, and each plan names its files. Four looks from outside each found new faults; in three of
the last eight a builder reads old or missing rules without a word. Still open there:

1. In a phase whose name ends in `-ui`, plain references to its own files count as missing page files.
2. After a changed spec, a new gap plan with old page files passes the guard with `--gaps-only`.
3. A merge conflict that is not solved under a page heading is cut as if it were text.
4. A `## Page:` line in an HTML `<pre>` example is taken for a real heading.
5. A page edit that was staged and then replaced by another draft is lost from git's index.
6. A formatter that adds a blank line before headings makes the step come back for ever.
7. A replan that only changes the pages of a plan is refused as "nothing changed".
8. A project that ignores `*-ui/` gets the same step again for ever.

Look at it again after the next real phase, if its spec comes with page headings: then we know whether the
builders read by heading, and what is left to gain.

### 4. Two warnings of `gsdt-doctor`

- Every builder runs on Fable: twice Opus's price for each token, and nobody has compared the
  builds. For Opus only a note: that Sonnet builds cheaper is not proven (see
  "Three real phases"). First compare a few plans of the same phase. One harder plan
  may ask for more with gsd-core's `agent_hint`, which names a builder type with its own model.
- A worktree's compact point is lower than the project's. Only `gsdt-start` writes
  it there today. `--fix` may write the new one.

### A repair keeps the agreed screens

In two practice runs of a big phase, small repairs of the plan kept adding small things to screens that were agreed: a new state, a new message. The
owner then said no to most of them, and each no cost a replan. All of these first stood in an answer to a reader, none in an answer to the checks.

- **Code sees a new change of an agreed screen** by its `was` (the agreed words): one that the plan before did not have is new, one that only says more is not.
  It goes back to the planner once for each run (`keepScreens` in `src/commands/plan.ts`). It holds for a first plan (the answers to its readers) and
  for a replan (also its first turn). A replan for which no plan was kept makes the whole plan again: its first turn cannot be compared, so only its answers to readers are held.
- **Asked for** means: the change names (`for`) a finding that the owner or the foreman said yes to, a no of the owner, or the owner's words about no finding.
- **A hole may be left** ("left for the owner: …") only for a finding of that very answer that its reader called low or medium. `planProblems` refuses it
  for every other one: a high one, one that the last look found (all of those count as high), one the owner or the foreman wants, an open fault, a finding of
  the look at all plans together. Then a reader judges it: the one who found it, or the fresh last reader, also when nothing else changed. It is told what makes such a hole
  serious: something saved is lost, a screen says something untrue, or it can be mended inside the agreed screens. When its reader calls it
  serious and the planner says no, a fresh reader decides. What the last reader calls serious is an open fault as before and holds up the build.
- **The list** is written by `leftList` and read by `leftAsAgreed` (`src/common.ts`). It is no gate, and an unreadable file is one warning. A line goes away when the owner's
  words name it and the plan then changes that screen; it is no longer shown when they say "leave L1". No number is used twice in a phase. Readers and reviewers are told that these holes are known.

### Who may refuse a serious finding

One rule in one place (`unsettled` in `src/commands/plan.ts`): a finding that is not rated low or medium ends as mended, or a reader who is not the planner was shown the very answer
that refuses it, or the owner declined it (for a finding of the review also the foreman). It asks about the answers as they are at the end, not how they came about: a turn, a send-back, a later
answer that turns a yes into a no. What nobody judged goes to the last look, also when the plan is as it was; what is still there after it is an open fault.
A point that went to several groups is judged in the last of them, when none mended it: that reader gets the answer of every group
and the plans before. When each group says "another group", nobody has it: a serious one,
or one that an earlier run left open, stays open; a small one is said in one line and in the ledger, and holds nothing. The look at all plans together judges its own findings.

**A reader must still hold the plans when it answers.** Claude replaces a full memory by a short summary. In six real looks that happened once, in the second
question ("is each one closed?"). Code reads it in the session's log (`src/compactions.ts`) and asks a fresh reader with the whole text, the findings and the
answers. A second time: "not looked at as a whole". It does not stop there, or a big phase would never get further. No log is "not known", not "never".

### The last look before the build

`gsdt-plan <N> --last-look` (step `last-look`; `src/last-look.ts`, `src/plan-rules.ts`) runs once, after the last replan and before the first plan is built.

1. Two readers, one after the other, neither told of the other. Each gets all plans. When they are too long, the shorter text still has what each test
   expects: a test of one plan can forbid what another one changes.
2. Then each is asked, in a fresh session with the whole text, for the rules that a plan sets for each one of a kind, and for each task the words that
   keep it. Code looks for these words in the task. No words and no reason: asked once more, then said, and never counted as looked at.
3. A fault is serious or small. A small one is said and changes nothing. A rule broken seriously in one task is mended in all of them.
4. The same finding of both readers is one. One mend for each group, one fresh look at it, one last small mend. Nobody looks at that last one, so what
   was open before it is a must-have of the plan of the clash that is built last: a test that is red first, or a check by hand.
   "Last" goes by the waves. That plan is made to wait for the others of the clash (`depends_on`); where that would go round in a circle or break
   another check, a person looks when all of them are built.
5. A mend may not change an agreed screen, reword such a change or take one back. When nothing else helps the owner is asked, once and before the build.
   When they want it added and the plans are not kept as data here, nothing is written over: the question stays open.
6. A finding is closed only when its mend was taken. A mend that gave no usable answer, was cut off, failed the checks, changed an agreed screen or left
   plans that do not fit together is not taken, and code keeps its findings open whatever the next reader says (`unmended`). They go to the last small
   mend; where a screen was in the way, each finding alone. Not taken there either: a must-have, or the owner's question when even alone it came only
   with another screen. What happened decides, not the planner's words: a screen that was sent back, and then "not real", is such a question too.
   `--add` takes its entries one by one, and each needs a change of a screen that the planner named for it (one change may do for two). One that
   has none is not added, nothing of that `--add` is written, and the questions stay open. A usage limit is no such answer: the run stops and goes on later.
   While the file asks the owner anything, no look starts, whatever the command says; also not when an entry is damaged: it has to be put back first.
7. What was not seen is written down: a reader without a good answer, a memory cut down twice, a rule without an answer, a session log that cannot be
   read. The build goes on, and the proof of the phase does not show the look as passed. The first answer of a reader whose memory was cut down counts
   beside the one of the fresh reader.

These readers get more room (600,000 tokens before Claude compacts; the models hold 1,000,000), and may not open the records of other sessions or the
kept older plans. The review stays good after such a mend: the commit brings `<P>-LAST-LOOK.md`, which names just these plans by their hash.
A change by hand after it is seen as before.

**What we know of it.** It failed the pass line we had set, in both tries. Second try, four looks at two real sets of plans with faults hidden on purpose,
against four of the look after a replan:

| | this look | the look after a replan |
|---|---|---|
| the known switch that four tasks forgot | all four, in both runs | none |
| known clashes, of 7 | 6 and 5 | 4 and 4 |
| hidden faults | one found in both runs, one in one run and only as small, one never | the first of them never |
| false alarms (2 allowed) | 1, 0, 1 and 4 | |
| price and time of one look | $4.82, 9 minutes | $1.82, 3 minutes |

So it finds more, it misses things, and it has false alarms. In all four the reader's memory was cut down on the way; the bigger room is new since then,
and nobody has tried whether it finds more with it. A third part, questions that code made from names that most tasks of a kind have, brought nothing
serious in any run and is not built. The toolkit's owner keeps the look as an extra check.

One run of the whole command on real plans (17 at its end) then went to the end by itself: $19.23 and 30 minutes. The two readers took $10.59, the second one
alone $4.92; it brought two of the six serious findings, the other four came from both. The mends and the look at them took $8.64. No memory was cut down, one
finding stayed open, and no earlier step opened again. Whether these findings are right was not judged.
 The look after a replan stays as it was.

### More than one mend at the end of a replan

In the same two runs the last look of a replan found something serious again and again, and one more replan cost far more than the mend itself: a mend with
its look costs about $0.50, the first looks of the next replan several dollars. So in a replan the planner may mend again while each look finds fewer serious faults than the one
before it, three mends at most (`LAST_MENDS`). Each has a look by the same reader, who is told "the last look" only when it is. Not fewer, or the third mend is used: what is left stays
open and holds up the build, as before. A first plan keeps one mend; the look at all plans together keeps its own end.

## Size guards

The owner's requirement of 2026-12-26: big files came up often and cost usage
for nothing. In three real projects 18 planning files were over 100 KB, the
biggest 563 KB. This part takes in the older draft `plan-markdown-guards.md`
(branch `task/guard-plan-1219`, local).

**Why 100 KB is the wall:** one read gives about 25,000 tokens, some 100 KB. A
bigger file is searched, piece by piece, and again after each squeeze.
**Our limit: 64 KB** for a phase file, well under the wall and the same as
today's `planning_max_kib`. In the made-up project only plans (101 KB at most)
were over it; the next biggest file had 53 KB.

### The files

"Reads" are tokens read in the saved sessions of the made-up project, counting
only calls that name one file. They show the order, not a bill.

| File | Who writes it | Who reads it (reads) | Limit | Over the limit |
|---|---|---|---|---|
| `PLAN` | the planner | each builder, reviewer, checker (5.7M) | words rule of step 1 | **stops** before the build |
| `UI-SPEC` | AI, gsd-core's ui-phase | planner, builders, checkers (1.3M) | 8,000 words, or 64 KB | warns: read it by page heading (step 3) |
| `SPEC`, `CONTEXT`, `LAYOUT` | AI, with the owner | planner, builders, reviewers (1.3M, 0.3M, 0.4M) | 64 KB | warns |
| `UI-LOOK` | our code makes the lines, an AI answers them | the look step, the checks (0.1M) | 64 KB | code moves the `ok` lines out |
| `UI-CHECK`, `PROOF`, `UI-ROUNDS` | our code | the look step, the owner | 64 KB | code moves details out |
| `DESIGN-REVIEW`, `UX-AUDIT` | our template, an AI fills it | the design steps (0.5M) | 64 KB | code moves closed rounds out |
| review ledger (`PLAN-LEDGER`; before in `PLAN`) | our planner | the next replan | own file | not read by builders |
| `REVIEWS`, `REVIEW`, `UI-REVIEW`, `VERIFICATION` | AI, gsd-core's steps | the replan or the repair (0.2M each at most) | 64 KB | warns |
| `ROADMAP`, `STATE`, `REQUIREMENTS`, `PROJECT` | gsd-core, over the project's life | nearly every step | 64 KB, as today; a note from 32 KB | warns: `/gsd-complete-milestone` |
| `DESIGN.md` | AI, over the project's life | each step with screens (0.7M) | 64 KB; a note from 32 KB | warns: the `gsdt-compact` skill |

### Three kinds of answer

1. **Our code writes the file: it never gets too big.** Lines that are closed go
   to a file beside it, such as `<P>-UI-LOOK-ok.md`, that nobody reads by
   default. The main file keeps what is open, bad or fixed, the counts, and the
   hash of the side file.
   `UI-LOOK` needs it most. It has one line for each page, each width **and each
   rule**, so it grows by multiplying. In one saved file 98 of 102 answers were
   `ok`, 60% of the text. The gates count those answers, so they
   must read both files.
2. **An AI writes the file: a check right after the step.** One line says the
   size and the biggest parts by heading, and where they can go. `REVIEWS` is of
   this kind, not of the first: gsd-core's review writes it.
3. **The file grows over the project's life: warn early**, with the one command
   or skill that shortens it.

### Stop or warn

- Only a plan stops, before the build. All else warns once, at the step that made
  the file, with the cure. The same file at the same size is not named again.
  `planning_size = strict` and `off` keep their meaning of today.
- **Nothing that is needed may be lost.** Code moves whole lines, never rewrites
  them, and checks that main file plus side file hold each old line. If not,
  nothing is changed. No message tells an AI to shorten a file: it says what to
  move and where to.
- Approval records and hashes: a file that the owner agreed (`UI-SPEC`, `SPEC`)
  is never changed by a guard.

### Cheap by itself

Code only, no AI. It asks the disk for sizes, and reads a file only when it is
over its limit. No output when all is well, one line when not. It runs in
`gsdt-flow-next`, which each step calls anyway.

### The first small piece

**A size line in `gsdt-flow-next`.** It looks at the files of the phase, as it
does today for four project files (`planningSize` in `src/context.ts`), and adds
`DESIGN.md`. Per file: the size, the limit, the two biggest headings, the cure.
For plans it uses the words rule and only warns in this piece. `gsdt-doctor`
prints the same list. It changes no file and no gate, so it helps projects that
plan with gsd-core from the first day.

Proof, on saved files only:
- made-up files one byte under, at and over the limit;
- the saved phases of the made-up project: exactly the files that are over get a
  line, and a phase with none gets no line;
- a copy of a big project, read only and by its owner: the known files are named,
  nothing else, and `git status` is the same before and after;
- the time of `gsdt-flow-next` before and after.

The second piece is `UI-LOOK` with its side file: the gates give the same answer
for each saved phase before and after the move.

**As built** (`phaseSizes` in `src/context.ts`):
- Tried on 918 saved phases of the made-up project and on a copy of one big real
  project: 24 and 12 files named, each of them over its limit, none missed. At
  most 3 ms for a phase. Same step as before, `git status` clean.
- A plan that is built (it has a summary) is not named: nothing to split any more.
- The words rule holds only where Claude builds and a compact point is known. Else
  a plan goes by 64 KB like the other files.
- Files that a gate or the owner's yes rests on are never named for moving a part
  out; the line says to read them by heading.
- What was said is kept in git's own folder of the worktree. Only the command that
  a person or a session types marks it as said; `gsdt-list` or the foreman do not.
- The builders' model: gsd-core is asked, since the profile name alone does not
  tell. The compact point of a worktree has no `--fix`: it may be a choice.

### From the older draft

- **Kept:** exact bytes for limits; the message names the file and the cure; user
  text is never cut or moved by a guard; warn early for files that grow; strict
  and `off` as today.
- **Changed:** 32 KB for each phase document becomes 64 KB. 16 KB for `STATE` and
  `PROJECT` becomes the note from 32 KB that doctor has today.
- **Dropped here:** its phases 1 to 4, on how much of `AGENTS.md` Codex really
  reads and on stopping a setup, a launch or a merge for it. That is about lost
  rules, not about usage; it stays in the roadmap under number 8. Also its size
  advice for skills and reference documents, the count on the board, and its
  four separate follow-ups.

**As built, the side files** (`src/look-split.ts`; `uiLookRead` in `src/ui.ts` is the one reader):
- The move runs in `gsdt-ui look <N>` when the look is for this capture, every line has its answer (`complete` or `bad`) and no sentence stands on too
  many lines. That is the one moment our code has the answered file. The step text says to run it again. Once for each look.
- An `ok` line stays when its line has a second answer, or when its rule has the owner's word on any line (the foreman reads the look alone).
- `planning_size = off`: nothing moves. A side file that git does not hold as it is, is not written over.
- A lost side file is its own state (`lost`). `gsdt-ui look` then writes a new look; the old answers stand under `was:`.
- **`DESIGN-REVIEW` and `UX-AUDIT`: nothing built.** The design says "code moves closed rounds out", but no code of ours writes these files after it
  makes the empty one, and our template has no round to move: one table of findings (the gates read every row) and at most two one-line `round:` rows.
  Biggest saved: `UX-AUDIT` 54,781 bytes (11 files), `DESIGN-REVIEW` 23,909 (133). None over 65,536.
  By size only, in real projects: of 13 looks one is over the limit (71 KB); two `DESIGN-REVIEW`s are (97 and 79 KB), both from before the scope rule and the limit of two retests. The size line warns. Look again after the next real phase with screens.
- **`UI-CHECK`, `PROOF`, `UI-ROUNDS`: nothing built.** Biggest saved: 3,234 bytes (293 files), 16,716 (3), 1,055 (8).
- `UI-LOOK`: 292 saved files, the biggest 27,386 bytes, none over the limit.
  Forced (limit 1 KiB) on copies of all 292: 15,588 `ok` lines moved, and for each phase the look's state and answers, `ui status`, the UI gate,
  the finish gates, the guard (`verify-work`, `ui-review`, `execute-phase`) and `gsdt-flow-next` (text and `--json`) answered as before. 0 differences.

## A list of files for a phase

The owner's requirement of 2026-12-26: many projects had several files with the
same content. Paper only.

**Counted** in three real projects, 113 phases: 3,404 `.md` files of 117 kinds, 76
kinds in one phase only; half of the phases in the biggest project have over 41
files, one phase has 180.

**Said again:** 420 statements of three phases, read by a helper, not compared as
text. 59% stood in full in another file as well, under 1% only pointed there. The
five contradictions were nearly all an old copy that nobody brought up to date.
That is the real harm: a builder can read the wrong one. It does not mean that 59%
of the text can go, and each figure below may be off by 2 of 15.

### 1. The list

One fact has one home; another file holds its id. "Until": how long a step needs it.

| Kind | Who writes it | Home of | Until |
|---|---|---|---|
| `BRIEFING`, `REQS-DRAFT`, `GAP-REVIEW`, `REQS-SHEET`, `SPEC-APPROVAL` | our business steps | the way to the requirements, the owner's yes | `SPEC` is approved |
| `SPEC` | our draft, or gsd-core | what the phase must do: requirements, examples, edges, must-nots | the end, and later phases |
| `DOMAIN` | our keep step | new facts of the field | folded in at the finish |
| `CONTEXT` | discuss | decisions that are not in `SPEC` | the build; later discussions |
| `DISCUSSION-LOG` | discuss | the talk itself; gsd-core says no agent reads it | nobody needs it |
| `RESEARCH`, `PATTERNS` | gsd-core, before the plan | how to build it, what is like it in the code | the plan |
| `LAYOUT`, `SCREENS` | our layout step | pages and jobs, for all themes and languages | the screen checks |
| `DESIGN-REVIEW`, `UX-AUDIT` | our design steps | findings on the screens and their retests | the owner's yes |
| `UI-SPEC`, `UI-AGREED` | ui-phase; the owner's yes | how each page looks and what it says | the screen checks, later phases |
| `PLAN` | the planner | tasks, order, proofs | the verification |
| `REVIEWS` | the other AI | what it found in the plans | the build |
| `PLAN-LEDGER` | our planner | the answer to each finding of the plan reviews, by round | the build |
| `SUMMARY` | each builder | what was built, what went another way | the verification, later phases |
| `REVIEW`, `REVIEW-FIX`, `FINDINGS` | review and repair | what was found in the code; the commit of each fix; the answers | the finish |
| `VERIFICATION`, `VALIDATION`, `SECURITY` | gsd-core's checks | the result; the map of tests; the threats | the finish, the milestone's audit |
| `UAT`, `ACCEPTANCE`, `ACCEPTANCE-TESTS` | the walks | what a person or a walk saw | the finish; our audit |
| `UI-CHECK`, `UI-LOOK`, `UI-ROUNDS`, `UI-REVIEW`, `UI-APPROVAL` | our screen checks | pictures, answers, rounds, the owner's yes | the finish |
| `FILM`, `FILM-RESULT`, `PROOF`, `deferred-items` | film, finish, builders | the video; the proofs; what was left out | the finish |

In code it is one small file, `src/phase-files.ts`: kind, home of, steps that read
it. `gsdt-flow-next` and `gsdt-doctor` use it for the line below. The guard does
not: nothing is blocked. The gates keep their own checks; moving those into the
list would be a big change for no gain.

### 2. A file that is not on the list

One line, once, as for sizes: "`03-LAYOUT-DARK.md` is not a file the flow reads;
its content belongs in `03-LAYOUT.md`". Never deleted, moved or blocked. No known
home: only "no step reads it". `phase_files = NOTES, RUNBOOK` in `.gsd.conf` adds a
project's own kinds.

### 3. Where the extra files come from

From the commits that added a sample of them:

| Extra files | Made in | Cause | Mend first |
|---|---|---|---|
| a design review in 12 pieces (retests, stages), 252 KB | **our** design steps | an AI by itself; our text says "retest", not where the result goes | say it: rounds go into the one `DESIGN-REVIEW` |
| five copies of `LAYOUT` for themes, languages, phone | **our** layout step | an AI by itself, copies the jobs | say it: one `LAYOUT`, with a line for each variant |
| `REVIEW-FIX-R1` to `R8`, `REVIEW-iter2`, `-VERIFY` | gsd-core's review and fix | an AI by itself, one file for each round | our `code-review` step text: one file, a heading for each round |
| hand-off notes, follow-ups | sessions that ended | no agreed place | `SUMMARY` or `deferred-items` |
| tickets, stories, scope notes | older releases and habits | history | leave them |

### 4. What each step reads

Mean tokens of one run in the made-up project, only calls that name one file:

| Helper (runs) | `PLAN` | Next | Does not need |
|---|---|---|---|
| plan checker (71) | 30.0k | `SPEC` 2.5k, `UI-SPEC` 2.1k | the ledger of older rounds |
| planner (62) | 19.1k | `SPEC` 0.9k | in a replan: plans with no finding |
| builder (18) | 17.1k | `SUMMARY` 2.0k | ledger, risks that are handled, other pages |
| verifier (17) | 16.6k | `VERIFICATION` 3.6k, `SUMMARY` 3.2k | steps of the tasks, ledger |
| code reviewer (15) | 10.7k | `SUMMARY` 1.7k | all but promises and files |
| screen auditor (6) | 15.1k | `SUMMARY` 7.2k, `DESIGN` 3.5k | nearly all of the plan |

So the plan is the biggest read of **every** helper. A plan without its ledger and
its copies of the spec saves at each step, not only in the build. Which file a
gsd-core step reads is gsd-core's choice; we can change what stands in our plan,
and the steps whose text is ours.

### 5. The same in other words

| Second file, after the first | Said again | Home | The other keeps |
|---|---|---|---|
| ledger in `PLAN`, after `REVIEWS` | 83% | `REVIEWS` | nothing: ids of the findings |
| head of `PLAN`, after `SPEC`, `CONTEXT`, `UI-SPEC` | 78% | `SPEC`, `UI-SPEC` | ids, and what is new |
| `VERIFICATION`, after `SUMMARY` | 71% | `SUMMARY` | its own checks: they must not be copied |
| `CONTEXT`, after `SPEC` | 70% | `SPEC` | new decisions |
| fix files, after `REVIEW` | 64% | `REVIEW` | id, commit |
| `UAT`, after `VERIFICATION` | 64% | `UAT` | `VERIFICATION` points there |
| `UI-SPEC`, after `SPEC` | 53% | `SPEC` | look and words |
| `VALIDATION`, after `VERIFICATION` | 53% | tests: `VALIDATION`; results: `VERIFICATION` | |

One limit: a builder that sees only an id must open the other file. So a plan keeps
the **short text of the promises it proves**, copied by code from their home with
the id (our planner does this for `UI#n` today). Code can then also tell when the
copy is old. All else in the head becomes an id.

### 6. After the merge

Later phases read `SPEC`, `CONTEXT`, `UI-SPEC`, `SUMMARY`; audits read `VERIFICATION`
and `ACCEPTANCE`. Nobody needs the rest again. It stays where it is: doctor's T040
looks for some of it, and `/gsd-complete-milestone` and `/gsd-cleanup` already
archive a milestone. From the texts of the steps, not measured.

### Two proposals

1. **The pick: the list with its one line, and mend the causes that are ours.** The
   list in code, the texts of our design, layout and code-review steps, and our plan
   without ledger and with ids in its head.
2. **A reading list that is enforced**: each helper gets only the files of its step.
   Needs our own build step and our own checks. Later, if 1 is not enough.

**The first small piece:** the three sentences in our own step texts, and the line
for a file that is not on the list. Proof on saved phases: each extra file of the
three projects is named, no file on the list is, and a project's own kinds are quiet.
Then one phase of the made-up project with screens makes no extra file.

**As built** (`src/phase-files.ts`):
- The list holds more than the table: what gsd-core writes (`AI-SPEC`, `DISCOVERY`, `SKELETON`, `COVERAGE`, `DEEP-VERIFY`, the `.iterN` copies of its
  code fix, and more), our older `TICKET`, `STORY` and `SHOTS`, the film's versions, and `GROUPS` and `UI-LOOK-ok` of the steps above. **A new kind of
  file must be added here.**
- A plan, a summary, an old ticket, the brief and a side file are no home for more text: a file that starts like one gets "no step reads it".
- A review of one plan (`03-01-REVIEW.md`) belongs in `03-REVIEW.md`. Every `<P>-*UAT.md` counts as read, as in the flow. Hidden files never count.
- One line for each file up to three; over it, one line with the count, the first three, and where the rest is (`--json`, field `extra`).
- Said once for each file, in the same record as the sizes. `planning_size = off` does not silence it: it is not about size.
- Saved phases of the made-up project: 520 folders, 7,945 `.md` files, none named. File names of real projects: 1,685 phases, 64,511 files, 1,457 named
  in 614 phases (81 phases with more than three); 562 of them have a home, most often `REVIEW-FIX`, `REVIEW` and `LAYOUT`.
- Not checked yet: a new phase with screens that makes no extra file.

## Later: the foreman

- Its own review prompt (`reviewPrompt`) holds the plan files only. It should add `<P>-PLAN-LEDGER.md`, so that a second
  review sees how the findings of the first were answered. Until then the plan names the file, and the reviewer can open it.
- `reviewIn` reads the round lines in the plan. They stay there, so nothing has to change.
- **A phase in groups cannot pass its review yet.** The foreman makes one round over all plans and saves one section. It
  must make one round for each group and one for the seams, each under its own heading (step 2). Until then the review
  step stays open: it never counts as done by mistake.
  The review step has two more traps for it: gsd-core's review writes its file new each time, and a failed round says `"ok": true`.
- **It says so before planning is paid** (built, `groupsStop` in `src/foreman-run.ts`): with `planner = gsdt` it asks `groupsAhead(top, pd, P, n)` right before the plan
  job, and first in `reviewJob` for a phase that was planned in groups by hand. On a yes it stops and says what the owner can do: plan and review it themselves, and start
  the foreman again at step=execute, or first move a part into a phase of its own. A phase that is already past its review in groups is not stopped.
- **`reviewIn` asks the plans** whether the review is folded in. In groups they may all have stayed as they were: ask `foldedIn` (`src/group-review.ts`) too.
- **"Leave it" writes the owner's word into the plan.** For a phase in groups that is a change by hand after the review: the round would be old. The one who
  builds this has to add a round line to `<P>-PLAN-LEDGER.md` in the same commit, or to ask `groupReview` for another mark.
- A job may take 150 minutes. Eight groups can take longer. The finished groups stay, so the job can be started again.

## Later: what a reader of reviews does not see

- **A phase without groups has the gap that is closed for groups:** a review that says "No findings." for one plan and has a concern in an unknown form for another
  (`- **Severity: HIGH** — …`) reads as "nothing found".
- **Plain prose with no severity word** after "No findings." or "Concerns: none" is not seen, with groups or without. It stays a known limit; so does a severity in small letters, but for one right after the word severity.

## Proof

| Cause | Where in the code | How we prove it | Needs our own build step |
|---|---|---|---|
| 1 | `src/commands/doctor.ts`, `renderPlans` | three settings; a made-up plan with a hint | no |
| 2 | `checkPlan`, `src/commands/flow-next.ts` | the made-up plans above, and the 14 builds | no |
| 3 | `src/commands/plan.ts`, `src/planner.ts`, `reviewsProblem` | the trial | no |
| 4 | `renderPlans` | words of the same plan before and after | only for gsd-core's texts |
| 5 | two step texts, `src/context.ts`, `renderPlans` | the words a builder reads, whole and by page (step 3) | no |
| 6 | `src/commands/doctor.ts` | a worktree at 200,000 in a project at 300,000 | no |
| 7 | nothing: ours is about 3,000 tokens at most; fewer squeezes is the gain | the trial counts the squeezes | perhaps, not checked |
| 8 | `src/context.ts`, `src/commands/flow-next.ts`; then `src/ui.ts` | the saved files, see "The first small piece" | no |
| 9 | a small `src/phase-files.ts`, `src/commands/flow-next.ts`, three step texts, `renderPlans` | the saved phases, see "The first small piece" there | only to enforce a reading list |

**The trial**, when the owner says go: one phase of the made-up project, about 100
promises, 6 pages, a UI-SPEC over 100 KB, compact point 300,000. **100 promises are one run by themselves: start it with
`gsdt-plan <N> --groups`, or give the phase 150 ids and more.** Some plans built by Sonnet and some by Opus, to compare.
Five rules in the spec that are easy to miss. Good when every id is proven, no
builder is squeezed, none of the five rules is missed, and a wrong id
stops it. Planning costs about $25 to $35 (3 to 4 groups,
from $8.32 for a small phase), plus reviews. The build is not priced yet.

## Not sure

- The size rule rests on one small project. In a big codebase a builder reads
  more: measure the 140,000 again there.
- Words stand for work. The same work in fewer words may not save as much.
- Cause 7 rests on one saved squeeze.
- What a real planner does with today's dead-end advice was not tried.
- If a Sonnet builder is cheaper on a big phase. The 140,000 of the size rule comes from Sonnet builders.

## Later: the foreman

- `leftNamed` (`src/foreman-leave.ts`) reads `<P>-UI-LOOK.md` alone. A rule with the owner's word keeps all its lines there, so it sees what it saw
  before. One case is left: the owner's word comes after the move, and their later words name a moved `ok` line of that rule. The foreman then asks
  about the left line of another picture. It only asks. Reading through `uiLookRead` would end it.

