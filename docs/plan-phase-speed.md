# Faster phases with the same quality

Started 2026-12-21 against `1fdc562` (v0.37.1), on branch
`task/phase-speed-1221`. The goal is to cut the wasted time measured in one
real phase while keeping every check, review and approval.

The evidence is an analysis by Codex and Claude of a 14-plan phase with
screens in a private project ("the measured phase"). It took 36 hours of
elapsed time and about 21.5 hours of work. The build of its 14 plans took
11.6 hours in one chain, with about 68–70% of that time in test commands and
waiting for them. A review loop of six design retests and one audit was still
open at the snapshot. No saving has been measured yet. The project's own
details stay outside this repository.

## Progress

Update this table with each commit.

| # | Change | Status | Commit | Notes |
|---|---|---|---|---|
| 1 | New `gsdt-quality` skill | Done | see Log | Codex accepted it. One field check is open. |
| 2 | Reviewer check before a long run | Not started | | |
| 3 | Explain a stale design review | Not started | | |
| 4 | Look and live audit on the same build | Not started | | |
| 5 | Read-only time report | Not started | | |
| 6 | Project brief | Not started | | Kept outside this repo. |

Status is one of: Not started, In progress, In review, Done.

## Log

| Date | What happened |
|---|---|
| 2026-12-21 | Plan agreed. Worktree created. The skill is named `gsdt-quality`. |
| 2026-12-21 | `gsdt-quality` built: four parts. The flow's "Focused verification" now points to its `build` part. |
| 2026-12-21 | Codex reviewed the skill: seven findings, all applied. The live-planner exercise of finding 6 became a field check. |
| 2026-12-21 | Codex's confirm round accepted the skill: six findings resolved, finding 6 resolved in part with the field check pending. |
| 2026-12-21 | The branch history was rebuilt to take a private project's name out of this file. The detailed design of changes 2 to 5 was added for review. |

## How the work runs

| Topic | Rule |
|---|---|
| Where | This worktree only. The main checkout is not touched. |
| Tests | Each change starts with a failing test. Only the affected test files run. |
| Commits | One commit per change. |
| Full suite | Only with the owner's yes. |
| Merge and release | Only with the owner's yes. The release would be 0.38.0. |
| Private data | No project name, path or record of a private project goes into this repository. Replays against real records are run locally and only their conclusions are written here. |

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

**Problem.** In the measured phase an unattended run stopped after planning
to ask which reviewer to use, and the next morning lost time to a reviewer
that was not signed in. Nothing checks the reviewer before the run starts.
`commandOnPath` is the only availability check in `src/`, and it is not used
for the reviewer.

**Design.**

- A new function `reviewerReadiness(repo, session, env)` in `src/provider.ts`
  returns `{ reviewer, state, why }`. `state` is `ready`, `not-ready` or
  `unknown`.
- It resolves the reviewer with the existing `reviewerFor`. It never asks.
- `not-ready` when the session is ambiguous and no reviewer resolves, when
  the reviewer's program is not on `PATH`, or when its own status command
  says clearly that it is signed out.
- `ready` only when the status command says clearly that it is signed in.
- `unknown` for `agy` and `custom` (they have no run of their own here), for
  a status command that times out after five seconds, and for any answer that
  is not clearly yes or no. Unknown is never shown as ready.
- The probe runs only the reviewer's status command, with no arguments from
  the project and no project file. The builder confirms each command and its
  exit codes on this machine before relying on them (for Claude the help text
  of `REVIEW_LOGIN_HELP` already names `claude auth status`).
- `gsdt-start --auto` prints one line on stderr before it launches:
  `reviewer <name>: ready`, or `⚠ reviewer <name>: <why>` with the fix.
  A not-ready reviewer does not cancel the launch.
- `gsdt-flow-next <N> --reviewer` prints `reviewer=`, `state=` and `why=`
  and exits 0. It is a new flag, so no existing output changes.
- The flow skill says: at the start of an `--auto` run, run it once. On
  `not-ready` tell the user and ask now, while they are still there. On
  `unknown` say so and go on.

**Files.** `src/provider.ts`, `src/commands/start.ts`,
`src/commands/flow-next.ts`, `skills/gsdt-flow/SKILL.md` (it must stay under
its 12 KiB limit), `docs/providers.md`, `docs/features.md`, `CHANGELOG.md`.

**Tests first.** In `tests/node/providers.test.ts`, with stub programs on a
clean `PATH` as `tests/ts/p6-helpers.ts` builds them: signed in, signed out,
program missing, unclear answer, timeout, `agy`, `custom`, ambiguous session.
In `tests/node/flow-next.test.ts`: the three lines of `--reviewer`. The
`--auto` goldens of `tests/ts/p6-start.test.ts` gain the one stderr line and
are reviewed by diff. No test may run a real agent program.

**Risks.** A status command can change its words between versions: anything
unclear is `unknown`. The line appears only with `--auto`, so other start
output keeps its bytes.

## 3. Explain a stale design review

**Problem.** `inspectReview` in `src/design-review.ts` ties a review to one
digest over the layout, the requirements, the sketch files and the whole
project file `.planning/design/DESIGN.md` (and for the live audit also the
capture, the code and the probes). When the digest differs the message says
only `stale review`. In the measured phase the layout, the requirements and
the sketch did not change after the build, while `DESIGN.md` changed 19 times
and the UI specification 11 times. Thirteen of the `DESIGN.md` changes were
one line. At least one one-line change altered behavior, so a line count
cannot tell an editorial change from a real one.

**Design.** The gate does not change. The message and the command explain.

- The review file may carry one `source:` line for each reviewed input:
  `source: <path or name> <digest>`. The template writes them. The stale
  message of `gsdt-screens validate|audit` prints the current lines to copy,
  beside the `inputs:` value it already prints.
- A file with matching `inputs:` and no `source:` lines passes as today. An
  older file never starts to fail.
- A file whose `source:` lines do not add up to its `inputs:` has a problem:
  `source lines do not match the reviewed inputs`.
- When the review is stale and has `source:` lines, the problem text names
  what changed, was added or went away:
  `stale review. Changed since the review: <names>. Retest changes before updating inputs: <digest>`.
  With no `source:` lines it says `no per-input record: full review`.
  The words `stale review` and `Retest changes before updating inputs:` stay
  as they are.
- `gsdt-screens validate <N>` and `gsdt-screens findings <N>` also print a
  proposed retest scope, marked as advice. For each changed tracked file the
  command finds the reviewed version: it walks back at most 50 commits of
  that file until the content digest equals the recorded one, then prints the
  changed lines from `git diff`. When no version matches it says so and
  proposes the full review.
- The advice ends with one fixed sentence: a changed sketch, layout or
  requirement, a missing prior version, shared behavior or any doubt means
  the full review. The reviewer still compares the change with the reviewed
  design and the UI specification, records the retest and updates `inputs:`
  by hand. Nothing refreshes a digest automatically.

**Files.** `src/design-review.ts`, `src/commands/ui.ts` (the three
subcommands), `skills/gsdt-ux/parts.md` (`validate`, `audit`: how to use the
advice), `docs/design-review.md`, `CHANGELOG.md`.

**Tests first.** In `tests/node/design-review.test.ts`: the template has
`source:` lines; a file without them still passes; a stale file names the
changed source; a `DESIGN.md`-only change prints the changed lines; a
one-line behavior change is still stale and blocks as before; no matching
prior version proposes the full review; inconsistent `source:` lines are a
problem; the audit names `capture` and `code`.

**Local replay.** Run the built command against a private copy of the
measured phase's records and confirm that each stale point names
`DESIGN.md`, the UI specification, or both. Only the conclusion is written
here.

## 4. Look and live audit on the same build

**Problem.** `uiGate` in `src/ui.ts` opens `ux-audit` only after the look is
complete for the current capture, and `gsdt-flow-next` prints one step per
call. So the look is fixed first, the fixes make a new capture, and only then
does the audit start and find more. The measured phase ran three look rounds,
six design retests and one audit one after another, with eight repair rounds.

**Design.** `uiGate` and every gate keep their order and their meaning.

- `gsdt-screens audit <N>` already needs only a passed check, so the audit
  can be recorded while the look is open.
- When a review is required and the look is open, the note of the `ui-look`
  step gains one sentence: start the live audit with a fresh reviewer on this
  same capture now, and collect both reports before any fix. Phases without a
  required review keep their note byte for byte.
- When the look completes and the audit is already complete for the same
  capture, `uiGate` passes it as it does today and the flow moves on.
- `skills/gsdt-ux/parts.md` gains one shared part for `review` and `audit`:
  both reviewers work alone and do not see each other's findings; merge the
  findings afterwards and keep every id, severity and evidence; group repairs
  by shared behavior and component; fix them in one batch, test first; make
  one new capture; retest every fixed id and everything the fixes touched on
  that capture; widen when a shared style or layout changed or the reach is
  unclear. One full independent audit stays before acceptance.
- If the capture changes while a review is being written, both files are
  stale by the existing rules. A test holds that.
- Rounds. A new function `reviewRounds(repo, file)` in `src/design-review.ts`
  counts the commits that changed the `capture:` line of the audit file and
  lists the finding ids that are new since the last of them. It reads Git and
  writes nothing. `gsdt-screens findings <N>` prints one line: the round, the
  new ids, and the open and fixed counts by severity. From the third round
  the `ux-audit` and `ui-look` notes carry the same line. There is no stop
  and no cap.

**Files.** `src/commands/flow-next.ts`, `src/design-review.ts`,
`src/commands/ui.ts`, `skills/gsdt-ux/parts.md`, `skills/gsdt-flow/steps.md`
(`ui-look`, `ux-audit`), `docs/design-review.md`, `CHANGELOG.md`.

**Tests first.** In `tests/node/design-review.test.ts`: the `ui-look` note
names the audit only when a review is required; an audit recorded during the
look is accepted once the look completes; acceptance stays blocked until both
are complete; a new capture reopens both; the round line appears in
`findings` from round one and in the notes from round three; new ids are
counted against the previous round. The golden files of `p3-flow-next` are
expected to stay unchanged: a changed golden is reviewed by diff.

## 5. Read-only time report

**Problem.** Nothing measures where a phase's time goes. The numbers of the
measured phase came from one-off scripts over the session records.

**Design.** A new read-only command, `gsdt-phase-report`.

```
gsdt-phase-report [<N>] [--repo <path>] [--dir <path>]
                  [--provider claude|codex] [--test-pattern <regex>] [--json]
```

- It finds the phase's worktree (`phaseBranch`, `git worktree list`) and
  reads the session records kept for that folder, as `gsdt-batch-report` does
  (`projdir`, `sessionLogs`). `--dir` names the folder when the worktree is
  gone.
- `src/batch-report.ts` exports the helpers it already has (`readJsonl`,
  `tsEpoch`, `blocks`). Its own output keeps its bytes.
- Per helper agent it takes each tool call's start and end, merges
  overlapping calls so that no minute counts twice, and sorts the time into
  test command, waiting on a run, other commands and model time.
- A test command is one matching a built-in general pattern or
  `--test-pattern`. A waiting call is a sleep or polling loop with no test
  command in it.
- A run is counted once per launch, by the tool call's id. A result line read
  later from a log adds a run only when the same result was not seen before
  in that helper. Two launches with identical results count as two. A
  background launch with no end is listed under missing evidence.
- Results are read as counts only. Large runs are those within 80% of the
  biggest result of the phase.
- Rows per plan come from the plan number in the executor's description. The
  description itself is never printed. Other helpers are grouped by agent
  type and by whether they changed files, which separates review from repair
  without reading their text.
- Owner waits are gaps of more than five minutes that end with a typed
  prompt. Other long gaps are listed as idle.
- For Codex sessions it reports spans, turns and command intervals where the
  log has both ends, and lists what is missing. Claude sessions get the full
  split.
- It prints counts, times, ids and agent types. It never prints session text.
- Exit 0 when it ran, also with nothing found. Exit 64 for bad usage.

**Files.** `src/phase-report.ts`, `src/commands/phase-report.ts`,
`bin/gsdt-phase-report`, `package.json` and its lock, `src/batch-report.ts`
(exports only), the command counts in `tests/os/os.test.ts` and
`tests/node/commands.test.ts`, `README.md`, `docs/features.md`,
`docs/maintainer-guide.md`, `AGENTS.md`, `CHANGELOG.md`.

**Tests first.** A new `tests/node/phase-report.test.ts` writes its fixtures
in TypeScript, with no Python. Cases: a fixture shaped like the last plan of
the measured phase gives two large and two small runs; repeat reads add
none; two identical launches count as two; overlapping calls are merged; an
owner wait is found; a secret string in the fixture never reaches the
output; the description is not printed; no records gives a plain message and
exit 0; an unknown flag exits 64; the `--json` shape. The batch report's
goldens stay unchanged.

**Local replay.** Run it on the measured phase's records. The share of test
and waiting time in the build should land near 68–70%.

## 6. Project brief

A brief for the measured project, to run there with `gsdt-batch --file`. It
is written outside this repository:

1. Each test owns its records, finds them by search and waits for a save to
   finish. The known flaky tests are fixed. No automatic retries.
2. One worker is compared with many on the same commit. Only then is the
   serial rule of the validation plan revised, through the normal process.
3. A small set of rule variants moves to the fast test layer. One end-to-end
   case per language stays.

## Not in this plan

These wait for numbers from the next phase run on the new rules: a flag for
repeated full runs, review reuse from pictures, shorter summaries, new
notification machinery, smaller models and a check of parallel plans.
