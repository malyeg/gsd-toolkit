# Plan: the toolkit from scratch, without GSD

Status: **draft for discussion, nothing built**. Written 2026-12-22 against
v0.40.1. Reviewed by Codex the same day; see "What the review changed".

This answers one question: if we built this toolkit again without gsd-core,
what would we build, and what would we try first? The wider vision is in
`toolkit-next-generation-vision.md` (branch `docs/next-generation-vision-1221`).

## In short

- **The design:** code runs the steps. The AI does one small job at a time.
- **The goal:** more checked work for each hour of the owner's attention.
  Dropping gsd-core is one way to get there, not the goal.
- **The road:** replace gsd-core piece by piece inside this toolkit. No new
  repository.
- **The first try:** our own planner next to today's planner, on the same
  work, in a fake project. Everything else stays as it is.

## What we know today

| Fact | Where it comes from | How sure |
|---|---|---|
| About 40,000 lines of TypeScript and 44,000 lines of tests | Counted at v0.40.1 | Sure |
| In one long phase, most build time was tests and waiting for them | [Faster phases](plan-phase-speed.md) | One phase |
| Four gsd-core workflow files (discuss, plan, execute, verify) are 273 KB | Counted on one installed copy | Sure for that copy |
| Reading the plan workflow added about 47,000 tokens | One session, October 2026 | One look |
| Moving heavy steps into subagents cost 10% **more**; quality was equal | One run each way, a made-up project | Weak |
| Shared Markdown state clashes when phases run in parallel | [The planning merge problem](planning-merge.md) | Sure |

So nothing proves yet that gsd-core is the main cost. Dropping it does not
make slow tests fast. And "one job, one fresh chat" is a guess to test,
because each fresh chat reads its context again.

## The end design

### Five steps

| Step | What comes out | Who decides |
|---|---|---|
| 1. Agree | What we want, and a numbered list of ways to tell it works | The owner says yes |
| 2. Plan | Small jobs, each with its files, its checks and what it waits for | A different AI reviews it |
| 3. Build | Code and tests, a failing test first | Code runs the checks |
| 4. Check | Tests on the joined code, a review by a different AI, screens tried in a real browser | Code reads the results; the owner accepts screens |
| 5. Land | One merge to the base branch | The owner says yes |

Small work uses fewer steps and risky work uses more. The owner picks the
size at first. Code may raise it, never lower it.

### The step engine

One TypeScript program answers one question: what may happen next, and why?
Commands, guard and finish all ask it. Only the engine may land work.

### Job cards

A card is all that one AI job gets: the goal, the files to read, the files
it should change, the points to prove, the checks to run, and a limit on
tries. The engine never trusts "done". It runs the checks and reads the diff.
A file list on a card is a request, not a wall. Real limits come from the
sandbox.

### Who runs a job

| Kind of job | How it runs |
|---|---|
| Talks to the owner (agree, design choices, review findings, acceptance) | Always in the open session |
| Read-only (review a plan, review code) | The engine may start it by itself, as it does for some reviews today, walled off from secrets and MCP servers |
| Changes files (build) | In the open session until the limits below exist |

Before the engine may start a job that changes files, it needs enforced
limits on files, network, passwords, tools and MCP servers.

### Where facts live

Each fact has one home.

| Git (shared, survives a lost machine) | SQLite (this machine only) |
|---|---|
| Specs and agreed points | Tries and their logs |
| The owner's decisions | Time and cost |
| Which work exists and who claimed it | Open questions not answered yet |
| Proof that the checks passed, and for which commit | A cache of the status |

A fresh clone must be able to rebuild the status from Git alone. Losing the
database loses history and open questions, never agreed work. The merge
driver goes only when nothing writes the shared planning files any more.

### Landing

Today's Git work is good and stays: merge in the worktree, check the joined
code again after every retry, leave the base branch untouched on failure.

One trap: today's finish gates answer "ok" when there is no phase folder
(`flowFinishGate`, `completionGate`, `uiFinishGate`), and an unknown project
type gets no test command (`testCmd`). Without gsd-core's files the checks
would vanish without a word. So the new landing takes a list of needed
proofs, each tied to the exact commit. A missing proof blocks the landing.

### When a job is cut off

Each try gets an ID, the commit it started from, and sole use of its
worktree. After a crash, the engine looks at the process, the worktree and
the remote before it tries again. It keeps half-done work. It tells apart:
refused permission, usage limit, cancelled, failed. If a push got no answer,
it asks the remote whether the commit arrived before doing anything else.
Tests cut the job off at each point that cannot be undone.

## What we keep

- One worktree per piece of work, one writer at a time.
- Safety rules in code. "Not checked" is never shown as "passed". A review
  cut short is never a pass.
- Claude and Codex both work, and the reviewer is a different AI by default.
  Today a project may set the same one and only gets a warning.
- The business questions, the design choices and the owner's test.
- Today's bug tests, read as a list of traps before each part is written.

## What we do first

### Step 0: measure

Write down start, end and result when our own commands run a test, start a
review or wait for the owner. Do not guess from old logs: that was tried and
parked (`plan-phase-speed.md`, change 5).

Planning needs its own marks. The toolkit only names the plan command; the
agent runs it. So the flow must mark the start and end of each plan and
replan. Count the owner's busy minutes apart from the time work sat waiting.
Only then do we know if planning is worth replacing.

### Step 1: a planner trial, in the fake project

Owner's choice, 2026-12-22: use the fake project from the December test (a
small tip calculator) and add features until it is big enough to be a fair
test. Codex reviewed this part the same day: go, with changes. They are in.

**A. Grow the app.** Work on a new copy with its own remote. The December
copies stay as they are.

1. Write a new product brief first. The old records say "no server" and "no
   sign-in"; list which old decisions it replaces.
2. Build these directly, with tests, without the full flow, because this part
   is not being measured: a small server and a database, sign-in with made-up
   users, groups with an owner and members, saved bills that say who paid,
   who took part and whether the bill is settled, changing and deleting a
   bill, a second language written right to left. The offline calculator
   keeps working.
3. Seed old and new bills with balances worked out by hand.
4. Bring the planning files, the stack choice and the knowledge base up to
   date, so that today's planner is not fed false facts. Keep the history.
5. Prove a clean install, the tests and the browser checks. Then freeze it:
   one commit that every run starts from.

**B. Three features to plan.** One small and mostly logic (unequal shares),
one medium with screens (who owes whom across all bills), one risky (only the
group's owner may change or delete a settled bill). Each must stand alone on
the frozen commit. What a good plan must notice is written in an answer key
kept outside this repository and outside the project.

**C. Build our planner.** Someone who has not seen the answer key builds it,
test first. It writes files that today's flow can read, and a test proves it.
It is tried on a fourth, throwaway feature, never on the three above.

**D. Run the race.** Each feature goes through the steps before planning
once. Its approved spec, context and screen decisions are frozen and given to
both planners. Same commit, provider, models, reviewer and gate settings.
Each run is a fresh session in its own clone, with no push access and no way
to read the answer key or this document. Three pairs per feature, with the
order swapped. Any run stops after two hours and counts as not finished; a
usage limit or an outage is run again.

That is 18 planning runs. The owner says yes to that cost before it starts.

**E. Judge.** The score sheet is frozen before C. Codex scores each pair with
names, paths and telling formatting removed, in random order. Hidden checks
from the answer key are scored apart. Research, helpers, review and replan
all count as cost. One pair of plans for "who owes whom" is then built with
the same checks.

Go on only when all of these hold:

- No required check is missing and there is no critical mistake.
- For each feature, the middle quality score is not lower.
- The middle cost is at least 25% lower.
- Time and the owner's effort are at most 10% higher.

The mess is made up, so a win here does not prove a win on a large, old
project. If it passes, use the new planner on real work, one phase at a time,
before it becomes the default. If it does not, stop and keep today's planner.

### Result of the race (2026-12-22)

Eighteen planning runs, three rounds, all on the same model. Every run ended
with a plan that today's flow can read, and no judge found a critical mistake.
The middle of three rounds, per feature:

| Feature | Quality, today | Quality, ours | Cost, today | Cost, ours | Minutes, today | Minutes, ours |
|---|---|---|---|---|---|---|
| Unequal shares | 95 | 94 | $12.46 | $3.43 | 43.6 | 8.4 |
| Who owes whom | 92.4 | 95 | $12.00 | $3.29 | 45.8 | 8.8 |
| Settled bills | 91.4 | 90.4 | $8.55 | $3.20 | 29.8 | 7.0 |
| All nine runs | | | $96.20 | $29.80 | 328.7 | 73.0 |

Costs are what the API would charge; the runs used the normal plan.

**It does not pass.** The quality rule fails by one point on two of the three
features. Cost and time pass by far. The judge would rather build from today's
plan in eight pairs of nine.

What to know when reading this:

- One point is about as much as the same judge moved between two readings of
  the same plan. Eight of nine is the stronger sign.
- The weak spot repeats: our plans ask for fewer checks (long names, large
  text, small screens, two people at once, setting up test data).
- The answer key told the planners nothing apart: both noticed nearly every
  point, because the steps before planning had already raised them.
- Round 1 was judged twice. The first time the judge did not get the notes
  that today's planner writes beside its plan, and took points off for it.
- Only the planning step is counted here, not the review and the replan.

### Result of the build test (2026-12-22)

"Who owes whom" was built from both plans of round 2 (drawn by lot), with the
same model and the same steps, at most three tries per step. One feature, one
build each, so this is a hint and not a proof.

| | From today's plan | From our plan |
|---|---|---|
| Review, replan and first build | 63 min, $20.45 | 39 min, $13.81 |
| Own check after the first build | 28 of 29, sent back | 14 of 14, passed |
| Hidden check, first and last version | 22 of 22, 22 of 22 | 22 of 22, 22 of 22 |
| New bugs, first version (two blind reviews) | critical 0 and 1, major 3 and 2, minor 0 and 0 | critical 0 and 0, major 2 and 2, minor 1 and 1 |
| New bugs, last version (two blind reviews) | critical 0 and 1, major 2 and 2, minor 0 and 0 | critical 2 and 2, major 2 and 4, minor 1 and 1 |
| The reviewer would ship, first version | no | yes, twice |
| The reviewer would ship, last version | yes, twice | no |
| Total until it stopped | 132 min, $44.99 | 165 min, $56.43 |
| Where it stopped | building the third gap fix | agreeing the screens, fourth round |

Neither build reached the end of the phase.

- **The first build from our plan was as good or better**, cheaper and quicker.
  The planner did not cause what came after.
- **Both builds got stuck in a loop.** Today's plan has many small promises
  (29, later 37), and each check found one more small gap, which got its own
  plan. Our build passed that check and then went round the screen steps:
  look, fix, design review, agree, check, look again. Those steps cost $42.62
  of its $56.43.
- **The screen loop made our build worse.** The helper that judged the screens
  also changed the code each time, beyond the feature: a note of one paragraph
  became three, and now tells people to finish an old payment list even when
  the amounts have changed; a late error can show a bill's title after
  signing out. It also fixed real bugs that were there before (a stale delete
  could remove another bill; a double save made two bills).
- The hidden check first failed 1 and 13 tests on our build. All were the
  check misreading the page (a second copy of a note for screen readers, help
  text that contains "pays", another wording of the Arabic heading). The
  corrected check was run again on all four versions.
- One minor bug counted against our last version (a preview script that does
  not start) comes from files removed to keep the review blind.

**What follows.** The rule set before the race stands: today's planner stays.
The loops cost more than the planner saves, so they come first: a limit on
rounds, small fixes checked only where they changed something, and fixes that
go beyond the feature saved as to-dos. Then our planner learns to ask for more
checks and races again.

**Not in the trial:** SQLite, a new repository, automatic sizing, builders
started by the engine, a new landing path, parallel scheduling.

### Result of the loop fix (2026-12-23)

The repeating screen checks got a limit (`docs/plan-loop-limits.md` on `main`,
from 0.41.0). The same build was run again from right after `execute`: the
screen steps cost $28.72 and 80 minutes and passed, against $42.62 and 126
minutes without passing. The hidden check gave 22 of 22. The blind review
preferred the new build both times and found no new critical bug in it (the old
one had one). It was one run on each side. The planner comes next: more checks
in its plans, then the race again.

### Result of the second race (2026-12-23)

Our planner got more checks (`docs/plan-planner-checks.md` on `task/planner-trial`) and
raced again, on the three old features and a new one drawn by lot. It is still 60 to 68%
cheaper and three to four times quicker, but **it does not pass**: its plans for the new
feature had a critical privacy mistake in two of three rounds, and its quality is lower on
two of four features. The judge would rather build from ours in 9 of 24 readings (before:
1 of 9). By the rule, today's planner stays.

## After that

Each piece needs a list first: every gsd-core command, file and recovery path
it replaces. The parts are tied together more than their names suggest.
Execute also runs the code review and the verifier. Verify can send work back
to planning. Our own finish and claim code calls `gsd_run`.

| Order | Piece | Also covers |
|---|---|---|
| 1 | Plan | Research, requirement coverage, replan after review, gap plans |
| 2 | Build and its checks, together | Summaries, code review, verifier, gap repair, UI review, test audit, security review |
| 3 | Agree and the owner's test | Sorting the acceptance results |
| 4 | Claiming, inserting and closing phases | Roadmap and state updates |
| 5 | Local database, then builders started by the engine | Recovery, limits |

Until piece 4 is done, gsd-core stays installed.

Beside this, and not waiting for it: the inbox. `gsdt-board --attention`
already lists open questions across projects, read-only. Answering them there
needs more than a reply box. Today's notes cut a question at 160 characters
and mix in permission prompts. It needs the whole question, an ID for each,
and a guard against late or double answers.

**Left out:** videos, tickets, Windows and a new dashboard for the new parts.
Today's versions keep working.

## Who pays

Checked in Anthropic's help pages on 2026-12-22.

| Way to run a job | Paid from |
|---|---|
| Open Claude session and its subagents | The Claude plan's normal limits |
| `claude -p`, signed in with the plan | The same plan limits ([source](https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan)) |
| `claude -p` with an API key | The API account, not the plan's limits. A plan's monthly API credit may cover it when the accounts are linked |
| `codex exec` | Not checked yet |

Before the engine starts a job it works out which sign-in will be used and
refuses one the owner did not allow. One environment variable is not enough
to know that. Reported usage, real charges and "unknown" are stored apart.
These rules have changed before: check again before building.

## Risks

| Risk | What we do about it |
|---|---|
| We rebuild old bugs | Read today's tests for a part before writing it |
| Our planner is worse | The trial, and a stop rule |
| A card misses something the job needed | The job may answer "blocked, I need X". Count how often |
| We lose upstream fixes | Only for the pieces we replaced |
| We work on the wrong slow part | Step 0 comes first |

## What the review changed

Codex agreed with the design and rejected the first version of the trial.
Its main claims were checked against the code and hold.

| Finding | Change |
|---|---|
| Finish gates pass when there is no phase folder | Landing needs a list of proofs |
| Jobs started by the engine cannot talk to the owner and had no real limits | Owner steps stay in the open session; builders come last |
| No plan for a job that is cut off | "When a job is cut off" |
| Decisions lived in both SQLite and Git | One home per fact; Git holds what is shared |
| gsd-core's steps are tied together | New order, and a list before each piece |
| Three different features per side was not a fair test | Same work, same start, blind review |
| Knowing the cost and the payer was made to sound easy | "Who pays" and step 0 |

A second look by Codex found smaller gaps (marks for planning, separate
clones, lost push answers, what the inbox lacks). They are fixed above and
were not reviewed a third time.

## Decided

- 2026-12-22: the planner trial comes first, in the fake project, grown with
  more features. Codex reviewed that part: go, with changes. The inbox waits,
  unless step 0 shows that waiting for the owner is the bigger loss.
- Step 0 runs beside the trial, on real phases.
