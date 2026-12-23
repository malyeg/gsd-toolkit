# Plan: the foreman

Status: **discussion, nothing built**. Started 2026-12-24.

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
   with a time limit. For `plan` and `replan` it calls `gsdt-plan`, if that is
   merged.
3. **After each job code looks**: did the step move on, is the worktree clean,
   is the branch the same, is the shared base branch untouched?
4. **Tries are counted by step over the whole phase**, so plan and repair
   cannot chase each other for ever. At the limit it asks the owner. A usage
   limit is not a try: it waits and goes on.
5. **Owner steps** (`approve`, `stack`, open points of `discuss`, the design
   choices, `review` findings, `ui-approve`): the job prepares the question and
   ends. The answer goes to the next job. A job can never answer for the owner.
6. **The end:** the owner's yes, then the foreman itself runs `gsdt-finish`. No
   AI job may merge or push.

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
- Kept on this machine, outside the repo. What the owner agreed for the phase
  still goes into the phase's own files, as today.
- The first answer counts. An answer to a question that is no longer open, or
  whose screens or text changed since, is refused with the reason.
- `gsdt-board` gets answer buttons. It is read-only today, so this needs a
  secret for each start and a check of where the request comes from.
- The front desk is a normal Claude session that lists the questions, asks them
  in plain text and saves the owner's number. It works over Remote Control.

**What "goes on while a question waits" can mean.** One phase is mostly a line:
after `approve` nothing can start without the answer. Inside one phase the gain
is asking all questions of a step together, and building plans that do not
depend on the open one. The large gain comes with several phases at once.

## Decisions: store and learn (proposal)

Today `gsdt-memory record` saves a decision of a phase when someone runs it,
and `recall` shows it when an agent asks. Nothing saves every answer, and
nothing uses an old answer to skip a new question.

1. **Store.** Each question the foreman asks is saved with its options, the
   owner's answer, the reason, the date and where it holds (this phase, this
   project, all projects).
2. **Reuse.** The same question with the same facts is not asked again. The
   foreman uses the old answer and says so in its report.
3. **Learn.** After several equal answers it proposes a rule. The rule counts
   only after the owner's yes, and the owner can take it back.

Merging, deploying, spending money, privacy, legal matters, screens and
deleting what cannot come back are always asked, whatever was learned.

A rule is matched by what was asked and where, not by a guess of an AI that two
questions are "about the same": if the match is not certain, it asks. Rules of
one project live in its `.planning/`. Rules for all projects live in the
owner's own settings folder, never in this public repository.

## When something breaks

- One foreman per worktree, by a lock with a process id. A second one refuses.
- Each job is written down before it starts: id, step, start commit, session.
  After a crash or a restart the foreman looks whether the job still runs, then
  resumes its session or starts the step again. It never throws away work that
  is not committed.
- Stopping it (Ctrl-C) ends the job and everything the job started.
- It tells apart: failed, out of time, usage limit, permission refused, stopped.

## Limits for jobs, before the first real project

| Danger | Limit |
|---|---|
| Push or merge | No push credentials in a job; the base branch on the remote is compared after each job |
| Files outside the worktree | The provider's own sandbox, proven by a probe as in `acceptWallCheck` |
| Secrets | A cleaned environment; other projects and key folders cannot be read |
| Outside tools | MCP servers off unless the project names them |
| Money | A cap for each job and each phase; an API key is refused unless allowed |
| Answering for the owner | The answer command refuses inside a job |

To check before building: what Claude's and Codex's sandboxes really stop on
macOS today, and who pays for each way to start a job.

## Build order

| Part | What | Where it is tried |
|---|---|---|
| 1 | The loop: one phase, tries, time limits, recovery, a report. Owner steps stop with a popup and are answered in a chat | Fake project |
| 2 | The question list: save, answer once, the board, the front desk | Fake project |
| 3 | The limits for jobs | Probes, then one small real phase |
| 4 | Rules learned from answers | Real phases |
| 5 | Codex as a worker, several phases at once | Later, own plan |

The first idea was to start with read-only jobs only. Changed: the fake project
has nothing to lose, so all jobs run there from part 1. Real projects wait for
part 3.

**Part 1 is good when**, on one new feature in the fake project: the phase
reaches the owner's yes to the screens with no other help than the owner's
answers; no gate was skipped; killing it in the middle of a job three times
loses no work; the remote base branch did not change; the hidden check is as
good as for a phase driven in a chat.

**Not in this plan:** a new dashboard, a database, choosing models by results,
building outside this repository. Building waits for the owner's go and for the
decision on `gsdt-plan` (branch `task/planner-trial`).
