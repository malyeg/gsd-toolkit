---
name: gsdt-flow
description: "Drive one GSD phase through the provider-neutral resumable order. Run one step by default, continue through successive steps with --auto, or preview the phase with --dry-run. gsdt-flow-next is the authoritative state machine and command-level guard."
---

# gsdt-flow — one phase, in order, resumable

Use the active provider’s skill mechanism.
Claude may use `/gsdt-flow [<N>] [--auto]`; Codex uses `$gsdt-flow [<N>] [--auto]`. The phase number is
optional: with none, `<N>` is the number in the current branch `phase-<N>-*`
(precondition 1) — take it from there and never ask the user for it. The shell
entrypoint is `gsdt-flow-next <N>` for every provider: always pass the number, also
when the user gave none (the fresh-session watch reads it from that call).

You are the driver. Invoke the named GSD skill with this agent's real skill
mechanism when it is installed. Without skill chaining, follow the `run=` text
as a plain instruction, and print the next step when a capability is missing. In Codex, a `run=` line of the
form `/gsd-x args` or `/gsdt-x args` means: call the skill of the same name with `$` in
place of `/` (`$gsd-x args`, `$gsdt-x args`). Never invent a universal
provider-native invocation API. Run steps in order; the approval gates are listed
below.
The order comes from `gsdt-flow-next`, which reads the phase folder — so the
same command resumes a half-finished phase after a crash or a `/clear`.

## Preconditions (check, do not assume)

1. You are inside the phase worktree: `git branch --show-current` is
   `phase-<N>-*` (no number given: this is where `<N>` comes from). If not, stop and relay
   `gsdt-start -p <N>` to the user (no number known: `gsdt-list` shows the phases) —
   never do phase work from the main checkout.
2. `command -v gsdt-flow-next` exists (toolkit installed). If not, relay the install line from the toolkit README to the user.

## Choose the scope of this invocation

- **Default:** Run one current workflow step. Finish its required work, including its helpers and evidence. Report the result and the next step, then end the turn. Running the skill again resumes from the phase artifacts.
- **`--auto`:** Run successive workflow steps until a required owner decision, a blocker, or `step=done`. Continue after a decision only when the owner supplies it. The flag applies to this invocation and its automatic session handoffs. A new invocation without the flag runs one step.
  Unless `--dry-run`, first in each session: `gsdt-flow-next <N> --reviewer`. `state=not-ready`: tell the user who, why, fix, in one line; `unknown`: say so. Never ask or stop for it; `fresh=` still ends the turn.
- **`--dry-run`:** Show the remaining steps and stop, even if `--auto` is present.

For example, `/gsdt-flow 7` runs the current step for phase 7. If it completes planning, report that review is next and stop. `/gsdt-flow 7 --auto` can start that review immediately and must still present its findings to the owner.

## Run the current step

On entry or after an interruption, run `gsdt-flow-next <N> --checkpoint` with
the same UI flag as the session. Tell the user how many plans have summaries,
the current gate, and what you are doing next. For this report the phase
artifacts win over the position or totals in STATE.md.

```
Bash: gsdt-flow-next <N> [--ui|--no-ui] [--auto]
```

Pass `--auto` to an executable next-step query only when this skill was invoked with `--auto`. Omit it from checkpoint and preview queries. Never forward this flag to a GSD subskill.

Read `step=`, `run=`, `then=`, `stop=`, and `note=`.

A `fresh=<step>` line means this step starts in a fresh session: end your turn
at once with one short line ("starting a fresh session for <step>"), do nothing
else, and do not run `run=`; the launcher opens a new session on this step.

Start the selected step immediately. Honor the approval gates below in both modes.
A `then=` instruction that finishes the current step, such as committing its evidence, belongs to that step. If it starts a different step, apply the invocation mode before running it. When an invoked GSD skill reaches its next-step suggestion or configured auto-advance, return control to this driver before launching another step. Keep the project's GSD settings intact. `gsdt-flow-next` decides what comes next.

Never end your turn while a helper of the step still runs (a planner, a
checker, a reviewer): wait for its result. In a headless run (`claude -p`,
`codex exec`) launch step helpers in the foreground. If the host returns a
task handle, wait on it until completion and read the result before ending
the turn or advancing the flow.

A step note that names `gsdt-rules skill <name> --part <part>` needs only
that part: run it and follow what it prints. For an unsplit skill, check
`gsdt-rules skill <name> --version`. Reuse it when you previously read the
whole skill at that version and still have it in this session's context.
Otherwise read the whole file at the path printed by `gsdt-rules skill <name>`.
Reload after a version change, in a new session, or when a compaction lost it. Keep the loaded version in context. After a state change, consult the phase artifacts and the next-step query before doing further work. A changed gate is a stopping point in single-step mode, including when a fix reopens an earlier gate.

## The step itself

At the start of every step — and again after a compact or a `/clear` — run
`gsdt-rules step <step>` with the `step=` name and follow what it prints: what
the step asks of you, plus the shared parts for that step (planning scope,
product decisions, the plan checker, screens that change after the yes). Do not
read the whole steps file; that one part is all the step needs.

| uses this skill | for the steps |
|---|---|
| `gsdt-domain` (`--part`) | `study`, `draft`, `gap-review` (review), `approve` (sheet), `keep`, `acceptance` (accept) |
| `gsdt-design` (`--part`) | `design-system` (style), `layout`, `design-validate` (validate), `ui-look` (review), `ux-audit` (audit) |
| `gsdt-stack` | `stack` |

At the end of a step:
- In single-step mode, run `gsdt-flow-next <N> --checkpoint` to identify what is next, report it and stop. If the step remains open, explain what it still needs.
- In `--auto` mode, honor any owner stop, then query `gsdt-flow-next <N> --auto` and follow the next step. Loop until `step=done`. Finishing or merging still requires the user's instruction.

In both modes at `step=done`, run `gsdt-compact --audit` once before the
finish line. Report only findings or errors. Never edit or block finish.

When this skill was started with `--ui` or `--no-ui` after the phase number,
pass that flag to every `gsdt-flow-next` call.

In automatic mode on Claude, the mod `gsdt-flow-fresh` may end the turn after a
`gsdt-flow-next` call that names a new step, with the note `gsdt-flow-fresh: …
Do nothing more in this turn.` Then do nothing more: the session is cleared (or,
before `execute` on Fable, switched to Opus) and `/gsdt-flow <N> --auto` resumes
that step from the phase folder.
Before executing a `then=` follow-up, validate that exact command too:
`gsdt-worktree-guard --command <gsd-command> --args "<phase and flags>" --repo "$PWD"`.
Stop on a nonzero exit. A preview (`--all`) is not permission to execute future
steps; use a normal `gsdt-flow-next` call at each step.

## Planned approval gates

1. `approve` — the user says yes to the requirements sheet (a repo with a knowledge base).
2. `stack` — the owner chooses the tech stack (the Foundation phase of a repo with no code).
3. `discuss` — ask only for open business or domain decisions and owner-only facts.
4. `design-system` and `layout` (screens) — the user picks the look out of three styles, then agrees who uses the screens, their jobs, and the sketch.
5. `ui-agree` — the user agrees the screens of the UI-SPEC before the plan.
6. `review` and `replan` — the user sees the reviewer's findings, checked, before the replan.
7. `ui-approve` (screens) — the user says yes to the sheet of the reviewed capture, the owner test's lines on top. Waivers, skips and overruling a `fail` of the owner test are the user's too.

`ui-decision` asks whether the phase has screens, and `gsdt-ui screens`
records the answer. Never guess that answer. A `stop=` line describes required user
input; pause when that input is unavailable.

## `--dry-run`

```
Bash: gsdt-flow-next <N> --all [--ui|--no-ui]
```

Print the remaining steps as a numbered list, one line each, and stop. Run
nothing. This is the safe way to answer "what is left on phase N".

## Rules

- If the guard blocks a step, read the named prerequisite and resolve it
  before retrying. A running or failed install needs a completed install;
  missing planning artifacts need the named earlier step. Do not repeat an
  unchanged blocked command or use `GSD_SKIP_GUARD=1` unless the user asks.
- Never auto-answer owner decisions. Resolve routine engineering and UX
  choices yourself, even when users see the result.
- Every time you stop for the user — a discuss question, review findings, an
  approval, a `stop=` line — ask so it can be answered in one word. One
  question at a time, in plain words: what changes for the product or its
  users, not which file or function. At most three options, your
  recommendation first with a one-line reason, and what each choice changes.
  Example: "Who can approve refunds? I recommend managers only for oversight.
  Allowing cashiers too speeds up returns."
  Say so plainly when a choice is costly or cannot be undone;
  never make it sound routine. Put everything needed to answer in the
  question itself, not in text printed before it. Review findings: a short
  list in plain words (what is wrong, what you would do), then the one
  question. If the user does not understand, ask again shorter. The one
  stated exception: the requirements sheet (`approve`) is one page with one
  answer line ("1a 2b …" or "all recommended"); a follow-up question goes one
  at a time again.
- Any browser work (UAT, screenshots, checking a page) runs in a browser of
  its own: headless Playwright, which opens no window. Never use the user's
  browser — Claude in Chrome, the in-app browser pane, or `open <url>` — it
  takes over the window they work in. Only if the user asks to watch: launch
  Playwright with `headless: false`, which opens a separate window.
- A step that names a fresh helper (the second gap review, a fallback
  reviewer, E1 of the look, the sketch try): start it as `gsdt-rules helper`
  says for your agent (Claude: a subagent; Codex: a new `codex exec`
  process, never a helper inside the session). Give it only what the step
  names. Before queuing a Codex helper batch, confirm that the user's explicit
  approval covers all of its inputs, the OpenAI recipient, and the step.
  Ask only for scope the user has yet to approve. If the host refuses a
  transfer, stop queuing helpers, report the reason, and leave the step open.
  Never do a reviewer's or E1's job yourself. Only the sketch try may go on
  if a helper is unavailable for another reason.
- A context warning is not a stop. gsd-core's context monitor injects
  `CONTEXT WARNING` / `CONTEXT CRITICAL` and says to tell the user so they
  can pause; in this loop, ignore it: the session compacts by itself
  (`compact_at`), and `gsdt-flow-next` rebuilds the state from the phase
  folder. Keep going — never stop to suggest `/clear`, `/gsd-pause-work` or
  re-running this skill. After a compact, check the current gate and resume within
  the original scope. If the single step is already complete, report the next
  step and stop.
- `gsdt-flow-next` may print `⚠ planning files over …` on stderr. It is not a
  stop either: tell the user once, in one line, and keep going.
- Honor required full reads. For other long sources, find the heading, row or
  symbol for the current task or decision. Read its constraints and dependencies;
  widen the read for missing or conflicting evidence. Reuse verified evidence
  already in context. For an excerpt, never `cat` a whole long document.
- One phase per session. For the next phase the user opens a new worktree
  session via `gsdt-start`.
