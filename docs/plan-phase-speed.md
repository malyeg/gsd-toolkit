# Faster phases with the same quality

Started 2026-12-21 against `1fdc562` (v0.37.1), on branch
`task/phase-speed-1221`. The goal is to cut the wasted time measured in one
real phase while keeping every check, review and approval.

The evidence is an analysis by Codex and Claude of one long phase with
screens in a private project ("the measured phase"). Most of its build time
went to test commands and to waiting for them, and its screen reviews ran
one after another in many repair rounds. No saving has been measured yet.
The project's details and numbers stay outside this repository.

## Progress

Update this table with each commit.

| # | Change | Status | Commit | Notes |
|---|---|---|---|---|
| 1 | New `gsdt-quality` skill | Done | see Log | Codex accepted it. One field check is open. |
| 2 | Reviewer check before a long run | Done | `ab0344c`, `f6507a2`, `f82e9b3`, `6a2fc1d` | Reviewed and confirmed. Tried for real on one machine. A real `--auto` launch and Windows are not tried. |
| 3 | Explain a stale design review | Done | `497e1e4`, `f6507a2`, `f82e9b3`, `6a2fc1d` | Reviewed and confirmed. |
| 4 | Look and live audit on the same build | Done | `3e4c5b0`, `45a24d6`, `f6507a2` | Reviewed and confirmed. Words and timing only; no gate changed. |
| 5 | Read-only time report | Parked | branch `task/phase-report-1221` | Not in this release. Three fix rounds did not reach numbers that are both proven and useful. |
| 6 | Project brief | Done | | Written and kept outside this repo. It runs in that project after its phase lands. |

Status is one of: Not started, In progress, In review, Done.

## Log

| Date | What happened |
|---|---|
| 2026-12-21 | Plan agreed. Worktree created. The skill is named `gsdt-quality`. |
| 2026-12-21 | `gsdt-quality` built: four parts. The flow's "Focused verification" now points to its `build` part. |
| 2026-12-21 | Codex reviewed the skill: seven findings, all applied. The live-planner exercise of finding 6 became a field check. |
| 2026-12-21 | Codex's confirm round accepted the skill: six findings resolved, finding 6 resolved in part with the field check pending. |
| 2026-12-21 | The branch history was rebuilt to take a private project's name out of this file. The detailed design of changes 2 to 5 was added for review. |
| 2026-12-21 | Codex reviewed the design: twelve findings (five high, seven medium). All applied. Dropped: the Git-history diff advice, the commit-based round count, the replay percentage as a pass mark. Change 5 was narrowed to what the records can prove; Codex's advice to defer it is recorded and left to the owner. |
| 2026-12-21 | Changes 2 and 3 built test-first, side by side in two worktrees, then joined. The affected test files pass on the joined code. The full suite has not run. |
| 2026-12-21 | Changes 4 and 5 built test-first, side by side. Each went back once after review. |
| 2026-12-21 | Codex reviewed the code: sixteen findings. No new path lets a stale or incomplete review pass. Changes 2 to 4: accept with changes. Change 5: rejected (it can claim a launch, a pass or a wait the records do not prove), so it moved to its own branch. |
| 2026-12-21 | Fixes for changes 2 to 4 applied, each with a test that failed first. Seventeen affected test files pass on the branch. The full suite has not run. |
| 2026-12-21 | Change 5 parked. The loose version claimed runs and results the records do not prove. The strict version proves almost nothing on real records, because real test commands are long mixed shell lines. It needs a real shell-command reader first. |
| 2026-12-21 | Codex's confirm round: three fixes confirmed, five smaller gaps found and fixed, three tests made stricter. Codex also confirmed that `main` asks for a retest after an audit's repairs, not a new full audit, so the branch asks for the same or more review at every point. Nineteen affected test files pass. The full suite has not run. |
| 2026-12-21 | Commit messages on the task branches were rewritten to drop a session link, on the owner's word. The commit ids in this file are the new ones. |
| 2026-12-21 | Codex's second confirm: the earlier fixes hold; five small gaps left, fixed in `6a2fc1d` and reviewed by the plan's author. The review loop stops here: one review and two confirms is past the cap. Twenty-one affected test files pass, 810 tests, run side by side. Not checked by anyone: the full suite, a real `--auto` launch with real agents, Windows. |
| 2026-12-21 | The owner said yes to the merge and the release. Changes 1 to 4 go out in 0.38.0. Change 5 stays parked on its branch. |
| 2026-12-21 | Merged to `main` and released as 0.38.0. |

## How the work runs

| Topic | Rule |
|---|---|
| Where | This worktree only. The main checkout is not touched. |
| Tests | Each change starts with a failing test. Only the affected test files run. |
| Commits | One commit per change. |
| Full suite | Only with the owner's yes. |
| Merge and release | Only with the owner's yes. The release would be 0.38.0. |
| Private data | No project name, path, number or record of a private project goes into this repository, a fixture, a golden, a CI log or a commit message. Fixtures are made from invented data. A replay against real records runs locally and its output stays local. |

## 1. The `gsdt-quality` skill (done)

The testing know-how moved out of `skills/gsdt-flow/steps.md` ("Focused
verification") into a skill split into `SKILL.md` and `parts.md`, loaded one
part at a time with `gsdt-rules skill gsdt-quality --part <part>`.

| Part | For | What it says |
|---|---|---|
| `plan` | The planner and the plan review | Choose the fastest test level that proves each behavior. Map each requirement to an assertion. Plan the test data. Give a named reason for any one-worker or serial run. |
| `build` | The builder | Failing test first, for the intended reason. Check a shared prerequisite before the variants. When to widen a run. No extra full runs. Start a long run once and keep its result. |
| `flaky` | Anyone who meets a failure that comes and goes | Reproduce it under the same load. Find the cause. Give tests their own data. No automatic retries. |
| `run` | Verification and landing | Run every prescribed check on the integrated build. Compare serial and parallel on the same code before changing a default. |

The skill teaches and enforces nothing. The gates stay in code. It names no
test tool.

**Open field check.** On the next phase planned with this skill, one project
with browser tests and one without, confirm that prescribed commands survive
the plan review.

## 2. Reviewer check before a long run

**Problem.** An unattended run can stop hours in because the reviewer is not
chosen or not signed in. The toolkit finds that out only when a review step
runs: `gsdt-reqs review` and `gsdt-accept` check that the reviewer's program
exists, and review recovery detects a Claude login prompt after the fact.
What is missing is an early diagnostic.

**Design.**

- A new function `reviewerReadiness` in `src/provider.ts` returns
  `{ reviewer, state, why }`. `state` is `ready`, `not-ready` or `unknown`.
  `why` is one of a fixed set of texts.
- It resolves the reviewer with the existing `reviewerFor` and never asks.
  At `gsdt-start` it resolves against the destination worktree and the
  chosen builder. Inside the agent it resolves against the real session. The
  ambiguous case, the invalid and Gemini errors and the same-AI warning stay
  as they are.
- It probes local sign-in status only, for Claude and Codex, with their own
  status commands (`claude auth status`, `codex login status`). The builder
  confirms the signed-in and signed-out answers and exit codes on this
  machine first, and only answers confirmed that way count.
- `not-ready`: no reviewer resolves, the program is missing, or the status
  command clearly says signed out.
- `unknown`: `agy` and `custom` (no probe), an unsupported subcommand, a
  timeout of five seconds, a mismatch between exit code and text, or any
  other answer. Unknown is never shown as ready.
- The probe runs a fixed argument list with stdin closed, a neutral working
  folder, bounded captured output and the intended environment. No project
  file or text is passed.
- `ready` means "signed in here, now". Every review, recovery and fallback
  rule still applies when the review really runs.
- `gsdt-start --auto` prints one line on stderr, once, before a real launch
  in a terminal. Print-only (`--no-launch`), no terminal and every start
  without `--auto` keep their output byte for byte. When the reviewer is
  `not-ready` it then asks once, `Start anyway? [y/N]`: the line alone is
  easy to miss, because the agent's screen opens right after it. No leaves
  the worktree ready and prints how to start later. `ready` and `unknown`
  never ask. A supervised restart never asks again.
- `gsdt-flow-next <N> --reviewer` is a standalone diagnostic: it prints
  `reviewer=`, `state=` and `why=`, exits 0, emits no step and prepares no
  review. It cannot be combined with `--auto`, `--all`, `--json`,
  `--checkpoint` or `--recover-review`.
- The flow skill: in an `--auto` run that is not a dry run, run the
  diagnostic before the first next-step query of the session. On `not-ready`
  tell the user in one line and go on; on `unknown` say so and go on. It
  never asks and never stops: a session opened by a fresh-session handoff
  cannot know it is one, and a question there would stop an unattended run.
  On a `fresh=` line the turn still ends at once.
- The fresh-session launcher reads the last `gsdt-flow-next` output of the
  Codex log (`lastFresh` in `src/flow-fresh.ts`). A `--reviewer` call must
  never hide a `fresh=` line: `lastFresh` skips an output that has the
  diagnostic's three lines and no `step=` or `fresh=`.
- The program is found once, with the caller's environment, and exactly
  that file is run.

**Files.** `src/provider.ts`, `src/commands/start.ts`,
`src/commands/flow-next.ts`, `src/flow-fresh.ts`, `skills/gsdt-flow/SKILL.md`
(12,263 of 12,288 bytes are used: the new sentence needs room made
elsewhere in the file, without losing a rule), `docs/providers.md`,
`docs/features.md`, `CHANGELOG.md`.

**Tests first.** Stub programs on an isolated `PATH` and a throwaway home in
every test; no test runs a real agent program. `tests/node/providers.test.ts`:
signed in, signed out, program missing, unsupported subcommand, mismatched
exit and text, timeout, `agy`, `custom`, ambiguous session with and without
a set `review_provider`, the same-AI case, an invalid `review_provider`, and
that the probe gets no project path. `tests/node/flow-next.test.ts`: the
three lines, the refused flag combinations, no step and no file written.
`tests/ts/p3-flow-fresh.test.ts`: a `--reviewer` call after a `fresh=` line
keeps the restart signal. `tests/ts/p6-start.test.ts`: the line appears once
for a real `--auto` launch, with the probe called once, and not for
print-only or ordinary starts. Only goldens that really change (the help
text) are regenerated and reviewed by diff.

## 3. Explain a stale design review

**Problem.** `inspectReview` in `src/design-review.ts` ties a review to one
digest, `inputs:`. It covers an ordered list: the layout, the requirements,
the project's `DESIGN.md`, each sketch file, and for the live audit the
capture, the code hash and the probes. When it differs the message says only
`stale review`, so nobody can see what changed. In the measured phase almost
all the staleness came from one input, in many small edits. The UI
specification has its own `spec:` line and its own message; that stays
separate.

**Design.** No gate changes. A message gains words.

- The snapshot that makes `inputs:` also makes an optional source record:
  one `source:` line per entry, in the same order. Each line carries the
  entry without loss (paths with spaces, empty values for a missing file,
  the typed live values). The template writes them, and the stale message
  prints the current block to copy beside the `inputs:` value.
- A stored record is first checked against the **stored** `inputs:` of the
  same file. Only a record that reproduces it is used.
- A verified record is compared with the current snapshot. The stale text
  then names the changed, added and removed inputs by fixed labels (layout,
  requirements, design system, sketch, capture, code, probes). A changed
  sketch file is "sketch". The words `stale review` and
  `Retest changes before updating inputs:` stay as they are.
- No record: `no per-input record; full review`. A malformed, duplicate,
  partial or inconsistent record gives no names and the same full-review
  words. Neither case is a new problem on a review that passes today, and an
  older file never starts to fail.
- A stale `spec:` is reported by its own existing message, also together
  with stale inputs.
- The names help the reviewer look. They never say a change is editorial,
  never narrow the review's scope and never refresh a digest. The existing
  freshness, comparison, exploration and finding checks all still apply.
  `prepareReview` stays create-only.
- No file content and no diff is printed. No Git history is read.
- The gate answer of `uiGate` is `step|state|why`: a label must never hold a
  `|`.

**Files.** `src/design-review.ts`, `src/commands/ui.ts`,
`skills/gsdt-ux/parts.md` (`validate`, `audit`: what the names mean and do
not mean), `docs/design-review.md`, `CHANGELOG.md`.

**Tests first.** In `tests/node/design-review.test.ts`: the template has a
record that reproduces its `inputs:`; a passing file without a record still
passes; a stale file without one says full review; a stale file names each
kind of change (changed, added, removed; tracked, edited-not-committed,
untracked, ignored and deleted sketch files; an unchanged winner label; a
file type the snapshot leaves out); an altered, omitted, duplicated or
reordered record gives no names; a path with spaces; CRLF text; an empty
value; probes added and removed; a spec-only change; spec and inputs stale
together; a one-line change still blocks exactly as before; the flow's
`ux-audit` and `design-validate` answers still parse.

**Check without private data.** A synthetic sequence in a test: review,
change one input, review again, and so on, with the snapshot recorded at
each review.

## 4. Look and live audit on the same build

**Problem.** `uiGate` in `src/ui.ts` opens `ux-audit` only once the look is
complete for the current capture, and the flow gives one step per call. So
the look's findings are repaired first, and only then does the live audit
start and find a second set, which costs a second repair pass.

**Design.** A change to timing and instructions. Every gate keeps its order
and its meaning.

- `gsdt-screens audit <N>` already needs only a passed check, so a live
  audit can be recorded while the look is open.
- When a review is required, the look is open and the audit is not current,
  the `ui-look` note gains one sentence: after a passed check, collect the
  look and a fresh reviewer's full independent live audit of this same build
  before changing the build. Phases without a required review keep their
  note byte for byte. Under `--all` the note can show before the check has
  passed, so it says "after a passed check", never "now".
- The look step and the look part of the skill today say a bad line means
  fix the page and check again. Both are reworded together: record it,
  finish both reports, then repair.
- A report with open findings is ready for repair planning and still fails
  its gate.
- The coordinator freezes the build and the capture, gives each reviewer its
  own browser session and test data, collects two separate reports, and
  makes the file changes and commits one at a time. The blind helper for the
  ease line E1 and the unscripted audit stay independent: neither reviewer
  sees the other's findings.
- The two records stay two records. The repair list cross-references look
  lines and audit ids. Every verdict, severity, state, evidence and owner
  decision is kept as written.
- The early audit is extra. It never replaces the audit after the repairs.
  After the combined repairs: run the prescribed check, complete the look,
  retest every fixed finding, and a fresh reviewer does a full independent
  audit of that repaired build. This is where the audit sits today.
- Repairs that follow that audit keep the audit's existing rule, unchanged:
  retest every fixed finding and what the fix touched on the new build, keep
  prior findings, and record the results before changing a fingerprint. An
  audit that is complete stands only while all its inputs are current.
- Codex's code review first asked for a full independent audit on every
  repaired build. Its confirm round found that `main` asks for a retest
  there, so that would be a stricter new policy. This plan keeps the
  existing rule.
- If the build changes while the reports are being written, both are judged
  against their original inputs by the existing stale rules.
- `gsdt-screens findings` keeps showing both records and every row,
  accepted exceptions too. No round number or count is added, and nothing
  of the kind steers the flow.

**Files.** `src/commands/flow-next.ts` (one note), `skills/gsdt-flow/steps.md`
(`ui-look`, `ux-audit`), `skills/gsdt-ux/parts.md` (`review`, `audit`, one
shared part), `docs/design-review.md`, `CHANGELOG.md`.

**Tests first.** In `tests/node/design-review.test.ts`: the note appears only
with a required review, an open look and no current audit; an audit recorded
during the look counts once the look completes, with every input current;
`gsdt-accept run --print-brief` and the strict finish refuse with only the
look complete and with only the audit complete, and pass with both and all
else in place; the ordinary finish still warns where the strict one blocks;
a stale check, changed probes with identical pictures, an unresolved finding
and a gallery waiver behave as today. The `p3-flow-next` goldens are
expected to stay unchanged.

## 5. Read-only time report

**Parked. Not in this release.** It was built on branch
`task/phase-report-1221` and went through three fix rounds. The first
version counted runs, results and waits that the records do not prove. The
strict version is honest but proves almost nothing on real records: real
test commands are long shell lines that mix a test with other work, and
their result is often hidden by a pipe. Before this is picked up again it
needs a real reader for shell commands (control operators, heredocs,
pipelines), built and tested on its own. Codex advised to defer this change
before it was built. The design below is kept for that later work.

**Problem.** Nothing measures where a phase's time goes, so no rule about
speed can be checked.

**Design.** A new read-only command, `gsdt-phase-report`.

```
gsdt-phase-report [<N>] [--repo <path>] [--dir <path>]
                  [--provider claude|codex] [--test-pattern <regex>] [--json]
```

- Scope first. It resolves the phase number to its worktree. `--dir` is the
  phase worktree's path as it was, also when it is gone from disk. It takes
  only root sessions it can tie to that path, then their linked helpers, and
  counts a handed-over session once. Codex logs are filtered by their first
  metadata line before any body is read. Both agents' home overrides are
  honoured. A session it cannot tie to the phase is listed as missing, never
  guessed.
- It reports what was observed, with how much of the phase the evidence
  covers:
  - spans of sessions and helpers, and the phase's wall time, kept apart
    from the sum of helper time;
  - paired tool intervals (a call and its result). A call with no result,
    no id or a bad time is listed as missing evidence;
  - test-launch calls: a call whose own command is a test command, keyed by
    agent, session and call id. A read of a log never adds a launch. A
    command that only prints a test command is not a launch. Two identical
    launches are two;
  - a completion only where the call's own result shows one. A later poll
    or result is linked only by a job it can identify. The rest is listed
    apart: ambiguous commands, unlinked results, launches with no end;
  - a wait is given to a test only when it is linked to that run. Other gaps
    are "unclassified". A gap that ends in a typed message is reported as
    just that; an owner wait is named only with evidence of an open
    question;
  - overlapping test and wait intervals are counted once in wall time.
- Per-plan rows only where a helper's plan number is unambiguous. The rest
  is "unassigned". A recorded edit is an observed write, not a role.
- No "model time", no "large run" class and no percentage pass mark.
- Output, in text, JSON and errors: fixed labels, allow-listed role names
  (anything else is "other"), ids made by the report itself, checked numbers
  and times. Raw commands, paths, descriptions, prompts, results and agent
  diagnostics are thrown away.
- Exit 0 when it ran, also with nothing found. Exit 64 for bad usage.

**Files.** `src/phase-report.ts`, `src/commands/phase-report.ts`,
`bin/gsdt-phase-report`, `package.json` and its lock, `src/batch-report.ts`
(exports only; its output and goldens keep their bytes), the command counts
in `tests/os/os.test.ts` and `tests/node/commands.test.ts`, `README.md`,
`docs/features.md`, `docs/maintainer-guide.md`, `AGENTS.md`, `CHANGELOG.md`.

**Tests first.** A new `tests/node/phase-report.test.ts` with invented
fixtures written in TypeScript. Cases: two identical launches; several
commands in one call; a command that only prints a test command; background
completions out of order; repeated partial reads of one log; failed and cut
output; the same call id in two threads; nested helpers; mixed overlaps;
missing and reversed times; a plain sleep; a typed message while a helper
works; sibling worktrees with similar names; an unrelated session; a
deleted worktree; a switch of agent; a malformed log; empty JSON; a secret
string in each of the command, path, description, prompt, result and agent
type fields, never on stdout or stderr; bad usage exits 64.

**Local use.** Run on real records only on this machine. Its output stays
there.

## 6. Project brief

A brief for the measured project, written and kept outside this repository.
It runs there after that project's phase has landed.

1. Each test owns its records, finds them by search and waits for the
   visible result of a save. Known flaky checks are fixed at the cause. No
   automatic retries.
2. The same prescribed checks, on one integrated commit, are run repeatedly
   with one worker and with many. Failures are recorded and their causes
   fixed. A prescribed worker setting changes only through that project's
   own approval.
3. A test moves to a faster layer only when each of its assertions and the
   failure it guards against is proven at the new layer. Every end-to-end
   case needed for browser, integration or language behavior stays. Where
   equal proof is uncertain, the case stays.

## Not in this plan

These wait for a need shown by the next phases: a flag for repeated full
runs, review reuse from pictures, shorter summaries, new notification
machinery, smaller models, a check of parallel plans, retest advice from Git
history, and a count of review rounds (it needs a recorded review event
first).
