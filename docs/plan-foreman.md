# Plan: the foreman

Status: **discussion, nothing built**. Started 2026-12-24. Reviewed by Codex the
same day ("go with changes"); see "What the review changed".

The foreman is a program that runs one phase by itself. Code gives out the
jobs one at a time, checks each result and calls the owner only when a
decision is needed. Today an AI session drives the steps and code only guards
them.

It is the "step engine" of `plan-from-scratch.md` (branch
`docs/scratch-plan-1222`) and priority 1 of
`toolkit-next-generation-vision.md` (branch `docs/next-generation-vision-1221`).

## Decided by the owner

- 2026-12-24: the goal is to run a phase without the owner watching the chat.
  The owner calls this the toolkit's weakest point.
- 2026-12-24: the command is `gsdt-foreman <N>`.
- 2026-12-24: the owner wants decisions stored and learned from. The details
  below are a proposal, except the next point.
- 2026-12-24: once the owner says yes to a learned rule, the foreman uses it
  by itself and lists each use in its report at the end. It does not ask again.
- 2026-12-24: while a question waits, the foreman goes on with the work that
  does not need the answer and collects its questions, so the owner gets them
  together. It never guesses an answer. When all that is left needs one, it
  stops and waits.
- 2026-12-24: questions and answers stay on the owner's computer: one list on
  the board where the owner can answer, and the desktop popup. No messages
  through another app. Away from the desk the owner answers through Claude's
  Remote Control.
- 2026-12-24: one writer for each worktree holds between two sessions opened by
  hand too, not only while the foreman runs.
- 2026-12-24: when a rule is made, the foreman asks whether it holds only in
  this project or in all of the owner's projects.

## How it works

```text
ask gsdt-flow-next -> start one job -> check what it left -> ask again
                          |
                 owner needed? -> save the question -> popup -> answer -> go on
```

1. `gsdt-foreman <N>` runs in the phase's worktree. `gsdt-flow-next` stays the
   only thing that knows the order. The foreman never decides that a step is
   done: it asks again after each job.
2. **One job is one step in a fresh session** (`claude -p "/gsdt-flow <N>"`),
   with a time limit. It gets the owner's answers that belong to its step, with
   their ids, so a fresh session does not ask or forget them (today
   `ui-decision`, `ui-agree`, `replan` and `done` keep the session for that).
3. **A job ends with a result in a fixed form:** moved on, question, blocked,
   failed, usage limit. That is only what it says. Code then looks for itself:
   the step's files, the worktree, the branch, the shared base branch.
4. **Progress is more than the step's name.** `layout` moves through several
   states under one name, and one commit can hold a review and its replan. So a
   try counts as "no progress" when the step, its note and the phase's files say
   the same as before. Those tries are limited, and so is the total for each
   step, so plan and repair cannot chase each other for ever. At a limit it asks
   the owner. A usage limit is not a try: it waits and goes on.
5. **Owner steps** (`approve`, `stack`, open points of `discuss`, the design
   choices, `ui-agree`, `review` findings, `ui-approve`): the job prepares the
   question and ends. The answer goes to the next job.
6. **A yes counts only with the owner's answer behind it.** Today an agent can
   run `gsdt-ui approve` itself and the file names the Git user. In a phase run
   by the foreman, code runs the approve commands after the answer, and an
   approval file with no matching answer stops the phase.
7. **The end:** the owner's yes to one commit, then the foreman itself runs
   `gsdt-finish`. No AI job may merge or push. Before it tries a finish again it
   looks whether that commit already landed: the cleanup can fail after the push.

A script of about 100 lines already drove a phase this way in the fake project,
from the review of the plan to the late steps, with every owner question
answered by a standing instruction. One run stopped at its time limit. So the
loop can work; the steps before the plan, the questions, the limits and the
recovery are new.

## When it calls the owner (shown to the owner 2026-12-24, no objection)

1. The start: what will be built.
2. The screens.
3. A real choice: money, privacy, legal matters, or a change to what was agreed.
4. It is stuck: the tries are used up.
5. The end: the merge.

It does not call for small technical choices, a failed test it can repair, a
session that died, or anything a rule already answers.

## Questions and answers

- One record per question: id, project, phase, step, the whole question, the
  options with the recommended one, the commit it is about, when it was asked.
  Then the answer, when, and from where (board or chat).
- Kept on this machine, outside the worktree, because a finish removes it. What the owner agreed for the phase
  still goes into the phase's own files, as today.
- Board and chat use the same record; today's session notes hold one shortened
  line and vanish with the session. The first answer counts, also when two come
  at once. An answer to a question that is no longer open, or
  whose screens or text changed since, is refused with the reason.
- `gsdt-board` gets answer buttons. It is read-only today, so this needs a
  secret for each start and a check of where the request comes from.
- The front desk is a normal Claude session that lists the questions, asks them
  in plain text and saves the owner's number. It works over Remote Control.

**What "goes on while a question waits" can mean.** One phase is mostly a line:
after `approve` nothing can start without the answer. Inside one phase the gain
is asking all questions of a step together (today the flow asks one at a time)
and building plans that do not depend on the open one. `gsdt-flow-next` names
only the first open step, so that needs marks for what a question blocks. The
large gain comes with several phases at once.

## Decisions: store and learn (proposal)

Today `gsdt-memory record` saves a decision of a phase when someone runs it,
and `recall` shows it when an agent asks. Nothing saves every answer, and
nothing uses an old answer to skip a new question.

1. **Store.** Each question the foreman asks is saved with its options, the
   owner's answer, the reason, the date and where it holds (this phase, this
   project, all projects).
2. **Reuse.** Inside the same phase, a question already answered is not asked
   again while its facts are the same. In another phase or project the old
   answer is only shown as the suggestion, until there is a rule.
3. **Learn.** After several equal answers it proposes a rule. The rule counts
   only after the owner's yes, and the owner can take it back.

Merging, deploying, spending money, privacy, legal matters, screens and
deleting what cannot come back are always asked, whatever was learned, and are
never offered as a rule.

A rule is matched by what was asked and where, not by a guess of an AI that two
questions are "about the same": if the match is not certain, it asks. Rules of
one project live in its `.planning/`. Rules for all projects live in the
owner's own settings folder, never in this public repository.

## When something breaks

- **One writer per worktree, whoever started it.** The foreman and a session the
  owner starts by hand (`gsdt-start`, `gsdt-flow`) take the same lock, with a
  process id. The second one refuses and names the first. Today nothing stops
  them: `gsdt-start` reuses the worktree and releases its lock before the agent
  starts. The lock is held as long as the session lives, and a dead one is
  cleared.
- Each job is written down before it starts: id, step, start commit, session.
  After a crash or a restart the foreman looks whether the job still runs, then
  starts the step again from what is in the worktree. It never throws away work
  that is not committed.
- A job is over only when its helpers are too. Each job runs in a process group
  of its own, and no new job starts while anything of the old one lives. A
  process id alone does not prove that.
- Stopping it (Ctrl-C) ends the job and everything the job started.
- It tells apart: failed, out of time, usage limit, permission refused, stopped.

## Limits for jobs, before the first real project

| Danger | Limit |
|---|---|
| Push or merge | No push credentials in a job; the base branch on the remote is compared after each job |
| Files outside the worktree | The provider's own sandbox. The probe we have (`acceptWallCheck`) tests only reading, with Codex |
| Secrets in the environment | A cleaned environment; other projects and key folders cannot be read |
| Secrets in the worktree | Today a worktree gets copies of `.env` files, `.mcp.json` and sometimes Claude's own permission settings (`src/local-files.ts`). A job run by the foreman sees none of them, unless the project names the file. A build that needs a local `.env` names it once |
| A job or helper that runs away | A time limit for each job and its helpers, from part 1; at the limit the job stops, its work stays, and the foreman tries again or asks |
| Outside tools | MCP servers off unless the project names them |
| Money | A cap for each job and each phase; an API key is refused unless allowed |
| Answering for the owner | The answer command refuses inside a job |

The limits must also let honest work through: the guard reads the main
checkout's settings, and commits and saved screens go into the shared Git folder.
So the probe has two halves: what must work works, what must fail fails.

To check before building: what Claude's and Codex's sandboxes really stop on
macOS today, and who pays for each way to start a job.

## Measured from the first trial

The foreman writes these down while it runs, for each job: how long it worked,
how often it was tried, how long it waited for the owner (kept apart), how many
questions the owner got, and the cost when the provider says it. An earlier try
to work this out afterwards from old sessions did not hold. A number that is
missing is shown as missing, never as zero.

## Build order

| Part | What | Where it is tried |
|---|---|---|
| 1 | The hard middle: a phase that is already planned goes `review`, owner's answer, `replan`, `execute`, stop. With the question record (every answer saved, none asked twice in the phase), the answer in a chat, the lock shared with manual sessions, no copied secrets, time limits for jobs and helpers, the measuring | Fake project |
| 2 | The whole phase, from the first question to the screens; the board's buttons, the front desk, the report | Fake project |
| 3 | The full limits for jobs, and the finish after the owner's yes, once "No proof, no merge" (roadmap) is in | Probes, then one small real phase |
| 4 | Rules learned from answers, when real phases show questions that repeat | Real phases |
| 5 | Several phases at once, Codex as a worker | Later, own plan |

**Part 1 is good when**, in the fake project:

- a crash before and after the owner's answer neither repeats nor loses it
- an old answer (the plan changed since) is refused
- no second writer starts while the first or one of its helpers lives, also not
  a session started by hand
- a job cannot find a copied `.env` or `.mcp.json` the project did not name
- a job and a helper that hang are stopped at the limit, and their work is kept
- the run ends with its numbers, with the owner's waiting time apart
- a job that approves for the owner is caught
- a push from a job fails, and the base branch on the remote did not change
- the build passes its tests, as one driven in a chat

**Not in this plan:** a new dashboard, a database, choosing models by results,
building outside this repository. The foreman uses the planner the flow names,
so it does not need `gsdt-plan`; building still waits for that decision, to
share the code that starts and stops an AI. Building needs the owner's go.

## What the review changed

Codex found twelve points. The nine about today's code were checked and hold.

| Finding | Change |
|---|---|
| An agent can write the owner's yes itself | A yes needs a matching answer; code runs the approve commands |
| A sandbox can block honest work too | A probe with two halves; limits start in part 1 |
| Fresh sessions repeat or lose answers | Answers go to the job with their ids |
| A step's name does not show progress | Fixed result form, and progress read from the files |
| A second finish could repeat a merge | Look first whether the commit landed |
| Helpers can live on after a kill | Process group; no new job while one lives |
| The question record was in part 2 | Now in part 1 |
| "Goes on while a question waits" needs marks | Said so; most of the gain is in part 5 |
| Old answers were reused before a yes to a rule | Only inside the same phase |
| Part 1 was too big | It starts from a phase that is already planned |

Codex's review of the roadmap, the same day, added four more. The facts about
today's code were checked and hold.

| Finding | Change |
|---|---|
| A session started by hand can collide with the foreman | One lock for both |
| Copied `.env`, `.mcp.json` and permission settings stay readable in the worktree | Not there for a job, unless named |
| Helper limits and measuring came too late | Both in part 1 |
| Saving answers and learning from them were one thing | Saving in part 1, learning in part 4 |
