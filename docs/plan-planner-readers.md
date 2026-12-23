# Plan: three readers with one job each

2026-12-23. For `gsdt-plan` (experimental, branch `task/planner-trial`, not merged).
Follows [plan-planner-checks.md](plan-planner-checks.md), whose race did not pass.

## The root cause

**The plan proves the example, not the rule behind it, and the one critic checks the plan
in the plan's own words.** Seen in the records of the last race:

| What went wrong | Where it came from |
|---|---|
| An unsent comment is shown to another account (critical, two rounds of three) | The planner had the cause in its risks: "the cookie is shared by all tabs". It closed one effect, sending under the wrong name, and not the other, showing. In the good round the same risk named both. The critic wrote "holds: the author check stops a tab left open". |
| "After figures or payments changed" became "figures and bills both differ" | The sentence is in the UI-SPEC and has an id. The proof named it, under a smaller condition. |
| A test with a saved share of 384 where the formula gives 384 as well; a list already in the asked order; amounts that divide evenly | `start` and `expect` were filled in and true. Nobody asked what a wrong build would show. |

The marks agree: over 24 readings ours is level or better on "can be carried out" and "no
false claims". It loses on cover (17 to 18 of 20 against 19).

More fields to fill in do not help: the planner fills them in with what it already thinks.
The critic had ten questions at once and one general list to write.

**A second cause, found by Codex in the review of this plan:** in both rounds of "who owes
whom" with the smaller rule, the planner brought it in while it answered the critic. Nobody
reads the plan after that turn.

## Tried before building

Three prompts, one job each, on our finished plans of the last race: eleven runs on
plans with holes the judge had named. No prompt names a feature, a file or a hole.

| Reader | Job | Known holes found |
|---|---|---|
| rules | every sentence of the spec and the screen agreement beside the instruction that carries it out: conditions word by word | 3 of 4 |
| promises | each "never" and each risk: what it rests on, when that is wrong, every effect, what stops each | 2 of 2, and a smaller form of it in the round the judge passed |
| tests | each proof against the most likely wrong build, with the real start values; what the plan states about the code | 4 of 4 |

The ten holes were picked from the judge's notes before the runs; nine were found. This
shows that the readers can find such holes, no more: some prompts describe the kind of hole
in general words, and the answers were not part of it. The judge named smaller ones too, and
not all of those were found.

Each took 2 to 3.5 minutes and $1.0 to $1.4 (the old critic: 4 minutes, $1.5). The same
with Sonnet, about $0.45 each: rules 3 of 3, tests 3 of 4, **promises 0 of 2**.

## What changes

1. **Three readers take the place of the critic**, at the same time, each in a fresh
   session with its own prompt and its own form. The form makes it write the list first
   (rule → condition in the plan → gap; promise → rests on → wrong when → effects → closed
   by; proof → wrong build → what the test sees) and only then the findings, at most 6 each
   (more are cut, in code). `rules` runs on Sonnet, the other two on the planner's model.
2. The old critic's other questions get an owner. rules: work nobody asked for. promises:
   gets the confirmed facts; a screen, a write or a reason in the hard cases that the code
   proves wrong. tests: the expected values worked out again; names, signatures and commands
   exist; the order of the steps; who else uses what changes.
3. **A second look at what the answers changed.** After the findings are answered and the
   checks pass, each reader goes on in its own session with only the changed tasks, risks
   and threats, and the answers: is each of its findings really closed, and did the change
   make something new wrong? At most 3 findings each. They go to the planner once more, and
   that is the end: no third look. No change after the first answers: no second look.
4. **A reader that gives no usable answer** is asked once more in a fresh session. Again, or
   past the time limit: the whole run fails, as today. Never "nothing found". Every running
   child is known by itself; when one fails for good or a signal comes, all are stopped and
   waited for, and the record is closed once.
5. All findings of a look go back to the planner in one turn, numbered in the order rules,
   promises, tests. The prompt of that turn says the limits (tasks of a plan, length of an
   action), that a list of threats replaces the whole list, and that one cause gets one
   change.
6. **The check on answers, two holes closed:** "real, so the task must differ" holds for the
   findings of this look only (a `--replan` would ask for the same change twice); a task that
   goes away excuses only the finding that names it.
7. **Two sentences more in the planner's prompt**: follow a danger to every place that uses
   the thing, each effect on its own; choose start values that a wrong build would turn into
   something else.
8. The record (`schema: 2`) names the reader and the look of each run; `critic_checked` is
   by reader.

**Not changed:** the plan's form, the limits, the number of tries.

## Tests first

In `p21-planner.test.ts`, with the stub `claude` (its answers and its process files by
role and reader, no longer by the order of the calls):
- the three run at the same time (each waits until all have started), each with its own
  prompt and form; numbering does not depend on who ends first
- findings of all are answered in one turn; the second look resumes each reader with only
  what changed; its findings are answered once; none, or nothing changed: no more turns
- one reader fails once: asked again; twice: exit 1, nothing changed, the others are gone;
  a signal ends all
- more than six findings of one reader are cut; a replan with an old and a new real finding
- the two holes in the check on answers

## Trying it

1. Practice on the features of the last races (they are now the training set: their holes
   are known). At least one run each of "comments on a bill" and "who owes whom". Looked at
   by hand, and written down here: which known holes are closed, false and double findings,
   what the answers really changed, what it costs. Changes are allowed here.
2. Then the planner is frozen by its commit, and only then the new features are prepared.
3. **The race, on two new features**, the two left from the draw of last time (a copy of the
   group's bills; change your name). Both planners, three rounds each, at the same time.
   Nothing learned from them is in the prompts.

### The rules of this race, fixed before the first run

As in the last race: Codex as the blind judge, each pair read twice with X and Y swapped
and averaged; the new features' quality = the three parts (cover 20, doable 15, truth 15)
times two; the same list of critical mistakes; cost and minutes as the middle of three
rounds. A run that ends without a plan, for a reason in the planner itself, or runs over two
hours has quality 0, and its cost and time count. A usage limit or an outage of Claude is run
again; a reader's second try inside a run counts in its cost and time. The briefs, the
judge's words and the models are fixed before the first run.

It passes when, for each of the two features: no critical mistake in ours, the middle
quality not lower, the middle cost at least 25% lower and the middle time not more than 10%
higher; and the judge would rather build from ours, or finds them the same, in at least six
of the twelve readings of the two features together.

The old features are not raced again: the changes come from their holes, so a win there
would prove nothing.

If it passes, the owner decides about merging it as an experimental command. If it does not,
the result says by which rule, and the owner decides whether to go on.

## Practice (2026-12-23), at 1731c0f

| Run | Cost | Minutes | Findings, first and second look |
|---|---|---|---|
| Comments on a bill, 1 | $8.45 | 20.4 | 12 and 2 |
| Comments on a bill, 2 | $7.92 | 18.9 | 15 and 5 |
| Who owes whom | $7.24 | 15.3 | 14 and 3 |

- The unsent comment shown to another account was found and closed in both runs. In the
  second run the answer opened it again in a smaller form (an empty box); the second look
  found that, and it was closed.
- The smaller rule of "who owes whom" came in with the first answers once more ("the note
  also needs a changed bill"). The second look found it, and the last turn took it out.
- Findings with one cause came from two readers four times; they got one change.
- Every finding was called real. Two of the last changes repair what the answers before
  them broke, so a mistake in the last turn is still possible: nobody reads after it.
- Each run lost one turn (about $0.55) to limits the prompt did not name: the length of an
  action, the exact path of a page. The prompt names them now.

The judge, against today's plans of the old races, two readings each: ours preferred in 4 of
6. Comments 1: 45 to 42.5 of 50, no critical mistake. Who owes whom: 46 to 44.5. Comments 2: 42 to
45, and in one reading of two a critical mistake: with site storage blocked and the check of
the account failing, the other person's text stays. That plan caught events one by one; the
two good ones let the server say who is signed in. So the prompts now say it in general:
close a danger at its source, and take what cannot be known as the bad case. A second
practice follows.

### Second practice, at 16a3e9a

| Run | Cost | Minutes | Judge, ours to today's (of 50) | Rather |
|---|---|---|---|---|
| Comments on a bill, 3 | $8.23 | 20.3 | 44 to 42.5 | ours, ours |
| Comments on a bill, 4 | $8.60 | 20.6 | 43.5 to 43 | ours, ours |
| Settled bills | $7.01 | 17.2 | 46.5 to 45.5 | ours, ours |
| Unequal shares | $7.81 | 16.7 | 45.5 to 44 | ours, ours |

In "comments 4" both plans have a critical mistake about the unsent text, in both readings.
Ours: with site storage blocked, the text stays on the screen while the page asks who is
signed in. Today's: after signing out in another tab, the text stays and comes back. The
same plan of today's had none in the two readings of the last race: the judge finds other
things each time.

"Settled bills" is only 18% cheaper than today's plan: the readers cost about the same for
a small feature as for a large one. That is short of the 25% this race asks for.

### Two changes to the rules, made before the race and before the new features exist

1. **Critical mistakes are measured against today's planner.** One counts when both readings
   of a pair name it. Ours fails if it has them in more rounds than today's planner, over
   the six rounds. The first rule ("none in ours") is one that today's planner did not pass
   either in the practice above. This makes the race easier for ours; every critical mistake
   is written down, also one that only one reading names, so the owner can judge.
2. The prompt names the files the workflow keeps (two runs lost a turn to it). With that the
   planner is frozen.

The other rules stay, the 25% too.

## Result of the third race (2026-12-23): it passes

Planner frozen at c02a018. Twelve runs, all ended with a plan today's flow can read. The
middle of three rounds:

| New feature | Quality, today | Quality, ours | Cost, today | Cost, ours | Minutes, today | Minutes, ours |
|---|---|---|---|---|---|---|
| A copy of the group's bills | 87 | 95 | $11.72 | $6.77 | 42.1 | 16.1 |
| Change your name | 86 | 92 | $12.27 | $7.77 | 46.5 | 18.7 |

- Critical mistakes: none in ours in any of twelve readings, so the first, harder rule holds
  as well. Today's planner has one, named in both readings of a pair (bills and shares not
  read in one consistent snapshot).
- The judge would rather build from ours in 12 of 12 readings.
- 42% and 37% cheaper, 2.6 and 2.5 times quicker.

What this does not show:
- The judge reads plans; nothing was built from these. The one build test (2026-12-22) was
  with an older version of the planner.
- One small app, one language, one judge (Codex). The small feature of the practice was only
  18% cheaper.
- The two features were prepared by helpers on Sonnet, the same input for both planners.

Cost at API prices: the race $115, the practice $55, trying the readers about $17, without
the helpers that prepared the features and the judge.

## Build test of the new planner (rules written before it starts, 2026-12-23)

The owner chose to build one of the new features from both plans before deciding about
merging. Drawn by lot: "A copy of the group's bills", round 8.

- Both builds go through the same steps with the same toolkit (0.41.0 with this branch's
  `gsdt-plan`) and the same model, a fresh session per step: review, replan, build, the
  checks after it. Ours replans with `gsdt-plan --replan`, today's with today's planner.
- A build ends when only the owner's yes to the screens (or the video) is left, when a step
  has had five tries, or after six hours of work.
- A hidden check is written from the agreed requirements by a helper that sees neither plan
  nor build. A test of it that turns out to misread a correct page is corrected and then run
  again on all versions.
- Codex reviews the code blind, twice with X and Y swapped, for the first build and for the
  last version. It counts only bugs that the app did not have before.
- **Ours holds up when**, on the last version: it passes at least as many hidden checks; the
  two reviews together count no more critical bugs in it, and no more critical and major
  bugs together; and planning to the end costs no more in money and no more in minutes.
- One feature and one build each: a hint, not a proof. All numbers are written down, also
  when they are against ours.

## The second try of our late steps, rules written before it starts

Written on 2026-12-23, while the other build was still in its late steps. What
is known so far of the first try:

- The first builds of both plans pass 59 of 59 hidden checks.
- Our last version passes 54. All five failures have one cause: the live audit
  found that two quick presses save the same file twice, and the repair made
  the button ignore every press for one second after a file. With a pause of
  1.1 s before each press the same version passes 59; that run is a diagnosis
  and counts for nothing.
- The other build has the same double-press fault in its first and its newest
  version (two files at every speed tried). Its audit recorded that a double
  press gives one file. The hidden check has no test for it, and gets none now.

The cause is in the late steps, which both builds share, not in a plan: the
repair broke a line of the agreed screens, and two existing tests got a wait so
that they passed. The toolkit's answer is on its own branch
(`task/late-fix-agreed`): a late fix keeps what was agreed. It was written after
the hidden check had been seen. It therefore stays general: a proposed sentence
about double presses, close to what the check tests, was left out.

**The rules.** The first try stands and is reported as it came out. Only our
late steps run again, once, from the commit where the building ended, with that
toolkit change; time and money of planning and building are carried over, and
the first late steps are reported beside them. The other build is not run
again: 59 is the most the check can give, and its time and money before its
late steps are already above ours in all. Because only ours gets the better
late steps, the blind reviews compare the two **first builds** as well as the
last versions, and ours must hold up in both. The rest is as in the rules
above. Whatever the second try gives is the result; there is no third. A pass
is reported as "on the second try".

## The build test: result

Finished on 2026-12-24. One feature, one build of each plan. **Ours fails on the
first try and holds up on the second.** Time and money include planning.

| | Ours, first try | Ours, second try | Today's planner |
|---|---|---|---|
| Hidden check, first build | 59 of 59 | the same build | 59 of 59 |
| Hidden check, last version | 54 of 59 | 59 of 59 | 59 of 59 |
| Minutes | 150 | 144 | 410 |
| Money at API prices | $47.24 | $43.81 | $99.94 |
| How it ended | only the owner is left | only the owner is left | the six-hour limit; the owner test had to run again, the visual review was not reached |

With both rounds of late steps ours comes to about 195 minutes and $61.

The blind reviews, new bugs, both reviews added up (one bug can be counted in
both):

| | Critical | Major | Minor | Code | Tests | Would ship |
|---|---|---|---|---|---|---|
| First builds, ours | 4 | 4 | 0 | 84, 82 | 90, 88 | 2 of 2 |
| First builds, today's | 4 | 9 | 2 | 77, 74 | 89, 91 | 0 of 2 |
| Last versions, ours | 2 | 4 | 0 | 84, 84 | 88, 87 | 2 of 2 |
| Last versions, today's | 2 | 7 | 0 | 80, 78 | 92, 93 | 0 of 2 |

What the numbers do not say:

- The second round of late steps changed no product code, so our last version
  is our first build. Its 59 is the score of that build, and the new late-fix
  rule was never needed: this test does not show that the rule works.
- The double-press fault is in the last version of both builds (two files at
  each of 12 timings). One late audit in three found it; the other two wrote
  that a double press gives one file. A fixed check of quick second presses
  would not depend on luck.
- Both apps keep one critical bug that the reviews agree on: a file asked for
  while another tab is signing out can arrive after the session has ended. The
  first-build reviews also name an old bill without people that is missing from
  the file. The bugs are the reviewer's findings; they were not all reproduced.
- Tests of today's build score a little higher.
- It is one feature. It is a hint, not proof.
