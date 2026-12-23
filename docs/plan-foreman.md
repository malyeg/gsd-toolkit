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

## Proposed, not decided

- One phase first, many projects later. It grows from `gsdt-flow-next`.
- It starts with jobs that only read (reviews). Jobs that change files wait
  for enforced limits on files, network, passwords and tools.
- It never merges without the owner's yes.
- Building starts after the decision on `gsdt-plan` (branch
  `task/planner-trial`). That command already works this way for one step, so
  the foreman calls it and shares its code for starting, timing, stopping and
  retrying an AI. It starts only Claude today; Codex must be added.

## When it calls the owner (shown to the owner 2026-12-24, no objection)

1. The start: what will be built.
2. The screens.
3. A real choice: money, privacy, legal matters, or a change to what was agreed.
4. It is stuck: the tries are used up.
5. The end: the merge.

It does not call for small technical choices, a failed test it can repair, a
session that died, or anything a rule already answers.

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

## Open

- Remote Control reaches a Claude session, not the board's local page. So the
  same list must also be answerable from an open Claude session (proposal: one
  session that reads the list, asks in plain text and writes the answer back).
  One store for both, and an answer counts once.
