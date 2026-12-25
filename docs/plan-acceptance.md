# Plan: the owner's test, by a reviewer who never saw the code (`acceptance`)

Status: agreed 2026-12-08. Built: part 1 (the room, the command `gsdt-accept`, the walk, the
files, `acceptStep`), part 2 (the flow step, the guard and finish gate, doctor T040, the sheet,
the board label, the rules line), part 4 (`gsdt-accept audit`, §8; `overrule` for a landed
phase; T040 for merged phases; the `none` with nothing to test against) and part 3 (the
skills: `gsdt-domain` accept and audit, `gsdt-flow`, `gsdt-doctor`, `gsdt-worktrees`, a
pointer in `gsdt-ux`; the docs). Not released.

## The problem

The flow checks a phase's screens three ways: `gsdt-ui check` (the pages load
and follow the rules), `gsdt-ui look` (they look right and are easy), and
`/gsd-verify-work` (the UAT walk). All three are done by the agent that built
the phase, or by a helper it briefs.

1. **The builder tests what it built.** It knows what the code does, so its
   test follows the code. A screen that works but does the wrong thing for the
   business passes.
2. **Nobody holds the result against what was agreed.** `gsdt-domain` writes
   the requirements and the owner approves them (`<P>-SPEC.md`). After the
   build, no step reads them again next to the running app.
3. **The owner is the first outside tester.** What a business analyst would
   catch in ten minutes reaches the owner in `verify-work`, or after the merge.

## What we build

One new flow step, `acceptance`, for phases with screens. The repo's reviewer
(`review_provider`) plays the business owner: it reads the requirements, writes
its own tests in plain words, the toolkit runs them in a browser, and the
reviewer judges the pictures. It never sees the code.

Scope (agreed 2026-12-08): phases with screens only. A backend phase is tested
when the phase that gives it screens is.

### 1. The room: what the reviewer sees

`gsdt-accept run <N>` (its own command, in the phase worktree only) builds a
throwaway folder outside the repo (the room, `$TMPDIR/gsdt-room-*`) and runs the
reviewer there:

- Codex: a permission profile given with `-c` (`default_permissions="gsdt_room"`,
  the filesystem `:minimal` + the room + Codex's own program folder read-only,
  the network off) and `-C <room>`. Checked with codex-cli 0.170.0: it reads the
  room and opens the pictures there (no `-i` needed); the repo, `~` and other
  temp folders are "Operation not permitted"; writes and the network are
  refused. A user config that sets `sandbox_mode` makes Codex ignore profiles:
  then `-s read-only` (the old wall).
- The wall is checked, not trusted (codex-cli 0.177.3 marks `-c` deprecated: a
  later Codex may keep the flag and drop the keys). Before the first reviewer
  stage, with the profile path only, `codex sandbox -P gsdt_room` runs `cat`
  with the run's own `-c` lines (`roomPermissionArgs`, one builder for both): a
  file the check writes into the room must be read, and one it writes into a
  second throwaway folder outside must not. Anything else (the outside file
  read, no `sandbox` subcommand, an error, a timeout) is exit 3
  `reason=no-wall`, `status: error`, and the reviewer never starts. Not run on
  Windows (`codex sandbox` there was never tried). Tried by hand on codex-cli
  0.177.3 (macOS, 2026-12-12).
- Claude: `--restricted --strict-mcp-config --permission-prompts none --tools
  Read,Grep,Glob`, run in the room. Checked with Claude Code 2.1.339: it reads
  the room's pictures; a read of the repo is refused as "outside the working
  directory".
- MCP: a profile does not cover the MCP servers of the user's own
  `~/.codex/config.toml`, so each one it names is turned off for the run with
  one `-c mcp_servers={"<name>"={enabled=false},…}` (an inline table merges into
  the user's key by key; `-c mcp_servers={}` turns nothing off, and a dotted
  `-c` path cannot name `"a.b"`). Checked with codex-cli 0.170.0: a dummy server
  started without it, none with it. `--ignore-user-config` would also do it, but
  drops the user's model and provider too.

The room holds copies of:

- the requirements: `<P>-SPEC.md`; with none, the phase's goal and success
  criteria from `.planning/ROADMAP.md`;
- `user:` and the jobs (`## Tasks`) of `<P>-LAYOUT.md`, without `## Sign in`;
- the knowledge base (`.planning/domain/`), when the repo has one;
- the pictures of the last passed check (`<P>-SHOTS/`): the pages and the
  walked jobs, so the reviewer knows what is on each screen and what the
  buttons are called;
- the list of pages (name and path).

No code, no plan, no SUMMARY, no path to the repo: every text copied in has
the checkout's path replaced by `<the project>`. The env names the LAYOUT's
`{env:NAME}` slots use are taken out of the reviewer's environment. The room is
deleted after
the run. This is the same wall as E1 of the look (a helper that saw only the
user, the job and the pictures), but for the whole phase and by another
provider.

### 2. Run 1: the reviewer writes its tests

The reviewer answers with scenarios in the format `gsdt-ui walk` already runs
(`docs/plan-ux.md`): a name is the text the user reads.

```markdown
### A1: A visit is booked for a known patient
req: "The receptionist can book a visit in three steps"
start: /visits
- click: New visit
- fill: Patient = UAT Ada Lovelace
- click: Save
- see: Visit booked

### A2: A visit cannot be booked in the past
req: "A visit date is today or later"
start: /visits
- click: New visit
- fill: Date = 2020-01-01
- click: Save
- see: The date must be today or later

## Cannot test on a screen
- "The patient gets a text message" — nothing on a screen shows it
```

- Every requirement gets at least one scenario or a "cannot test" line. One
  scenario should be the way the rule most often goes wrong.
- **Requirement ids** (2026-12-12): coverage is counted against what was
  agreed, not against the lines the reviewer chose to write. `acceptReqs`
  gives each requirement a stable id: the ids the text already has
  (`R1:`, `**REQ-01**:`), else its numbered lines (in the `## Requirements`
  section of a SPEC when it has one, else the whole text: a roadmap section's
  success criteria) numbered `R1`, `R2`, … in file order, else its outer
  bullets. The same text gives the same ids (the spec hash pins the text); the
  SPEC is never rewritten. The room's `REQUIREMENTS.md` lists them at its end;
  a scenario's `req:` names its ids (`req: R1 "<quote>"`), and so does a
  "cannot test" line (`- R4 "<quote>" — why`). An answer that leaves an id out
  (or a `req:` with no id) is sent back once with the list; what is still out
  after that is recorded as `no test`, never an error. `<P>-ACCEPTANCE-TESTS.md`
  keeps the ids it was written against under `## Requirements`. No ids found
  (only a goal): the lines are counted as before.
- At most 15 scenarios. No `budget:` (the look already counts the steps). A
  scenario may only look (`see:` steps); no `{env:…}`, no `## Sign in`.
- `uiTasksText` parses it in its accept mode (`req:` needed, `budget:` not);
  the LAYOUT's own `## Tasks` keep every rule (a job still needs `budget:`).
  An answer that cannot be used is sent back once; a second → `status: error`,
  `reason=incomplete`.
- The "cannot test" lines get the ids after the scenarios (A3, …) and are
  judged in run 2 too (mostly `unclear`; never `retry`).
- No scenario is a usable answer when there is at least one "cannot test"
  line (`## Scenarios` then `None.`; e.g. the only requirement is a measured
  colour contrast). Then nothing is walked or judged: each line is recorded
  `unclear` ("no screen can show it"), the file says `passed` with 0 of N
  judged on a screen, and verify-work asks the user about them. No scenario
  and no "cannot test" line is still an answer that cannot be used.

### 3. The toolkit walks them

The runner of `gsdt-ui check` walks each scenario against the app in the
worktree (job mode `accept`): the phase's `url:` / `app:`, its `## Sign in`
first, one width (the first `at:` of the phase's first job, else 375), a picture
of the start and after each step (`a1-0.png`, `a1-1.png`, …), a `see:` too (in a
check, a `see:` that changes nothing adds none; here the judge must see that
each `see:` was found). The pictures go to
`<P>-SHOTS/accept/` (git-ignored, like the others), with `WALK.md` beside them:
the capture, the check's `code:`, the width, and per scenario its hash, done or
where it stopped, and its pictures, each with the sha256 of its content. A
scenario whose text did not change is not walked again for the same capture,
code and width.

**Only what changed is judged again** (the owner's request, 2026-12-12: the
judging is a paid model call; the walk is the toolkit's own and costs no
tokens). A verdict stands as long as its scenario's own walk is the same. When
the result is stale for the capture or the code (not the requirements: those
start over), the kept scenarios are walked again, and each new walk is held
against what `<P>-ACCEPTANCE.md` recorded at the judging under `## Walks
judged`: `- A1 | <scenario hash> | <walk print>`, the print being a hash of the
scenario, the width, done or the same stop, and each picture's content
(`acceptWalkSig`; the old picture files are overwritten by the new walk, so
the record is what counts). Then (`acceptKeep`, inside `acceptStage`):

- a scenario with the same print keeps its line as it is — a `fail` too, and
  its `## Owner` line;
- only the scenarios whose print changed go to the reviewer: the judge brief
  names them and says the others are already judged and not asked (a line for
  one of those is left out, never a problem). The "cannot test" lines are
  asked again only when at least one scenario's walk changed;
- when no print changed (stage `kept`): no room, no wall check, no reviewer
  call. The file is written again with the new `capture:` / `code:`, `kept:`
  (every id) and `judged:` (the date of the last judging), and one line saying
  the screens are the same; the run prints "N scenario(s) walked again: all
  screens the same, the verdicts stand — no reviewer call" and exits as the
  kept result does (an unanswered `fail` still exits 1).
- Never the same: a picture with no hash (a `WALK.md` from before them), a
  walk with no picture, a file with no `## Walks judged` (from before it: its
  lines are judged again once), a scenario changed in the tests file (its hash
  is in the print), another width, a `status: error` or `retry` file, other
  requirements. `--fresh` starts over. With the same capture and code a
  scenario edited in the tests file is walked and judged again; the others
  stand.

A `{env:NAME}` value stays in the runner. The reviewer never gets `## Sign in`.

### 4. Run 2: the reviewer judges

The reviewer gets the requirements, its scenarios and the pictures, and writes
one line per scenario and per "cannot test" line:

- `pass` — the pictures show the requirement holds;
- `fail` — they show it does not, or the step could not be done because the
  thing is not there;
- a scenario whose walk stopped before its end (`done` false) cannot `pass`,
  whatever its stop picture shows: only `fail`, `unclear` or `retry`. The
  judge brief names those scenarios; a `pass` for one is sent back once
  (`acceptJudgeParse`, `stopped`). Only new answers are read so: a result file
  already written is not read again;
- `retry` — "my steps were wrong" (a wrong name), with the new steps. Walked
  and judged once more; a second miss is `unclear`;
- `unclear` — it cannot be seen on a screen, or the pictures do not settle it.

Each line says what the reviewer saw and names the picture (a `pass` or `fail`
must name a picture the walk took, of that scenario's own walk — `a2-….png`
for A2; a "cannot test" line may name any; an answer that names another
scenario's picture is sent back). While the retried scenarios wait, the file
says `status: retry`.

A run that stops at a reviewer stage with a fallback helper (`--print-brief`,
`--from`) records what it has and goes on from there next time: the scenarios
are kept in `<P>-ACCEPTANCE-TESTS.md`, the walk in `WALK.md`.

### 5. The file: `<P>-ACCEPTANCE.md`

Never `<P>-…UAT.md`: `gsdt-flow-next` and gsd-core read any `<P>-*UAT.md` as
verify-work's file.

```markdown
reviewer: codex
capture: 7c2e…        (the check it ran against)
code: 3f0a…+b41c…     (the check's code: — its inputs hash)
spec: 91ab…           (hash of the requirements it read)
read: .planning/phases/07-visits/07-SPEC.md
status: failed
date: 2026-12-09

## Results
- A1 | pass | A visit is booked for a known patient | "Visit booked" shows (a1-4.png)
- A2 | fail | A visit cannot be booked in the past | 2020-01-01 was saved (a2-4.png)
- A3 | unclear | The patient gets a text message | not on a screen

## Requirements
- R1 | passed | A1 | The receptionist can book a visit in three steps
- R2 | failed | A2 | A visit date is today or later
- R3 | needs other evidence | A3 | The patient gets a text message
- R4 | no test | - | A visit can be moved

## Owner
- A2: accepted 2026-12-09 Mohamed: past dates are for back-office entry

## Accepted failures
- A2 | A visit cannot be booked in the past | 2020-01-01 was saved
```

`## Requirements` (written since the ids; a file without it is read as
before): per requirement id, `passed` (every line naming it passed), `failed`
(a line naming it failed), `needs other evidence` (only `unclear` or "cannot
test" lines, or a pass mixed with an unclear), `no test` (nothing names it). A
`no test` never fails the step by itself; the status rules are unchanged.
`## Accepted failures` holds the failure each owner line is about, in the words
the owner was shown. The line counts only while the result still says exactly
that (`acceptOverruled`); a test that could not run in between changes nothing.
Judged with other words, or tried with new steps (a retry round), it is asked
again. A file from before
the section: the line counts as before, and the next run writes the section.
`## Walks judged` (§3) comes last.

The toolkit writes it from the reviewer's answers; the scenarios are kept next
to it in `<P>-ACCEPTANCE-TESTS.md`. `acceptanceProblem` (`src/common.ts`, next
to `gapReviewProblem`) is the one check. A run cut short by a usage limit is
never a pass. A run that could not start (no app, sign-in failed, no reviewer)
writes `status: error` with `reason:` and `error:` lines (no capture, no
results) and never leaves an older pass in place; exit 3 `reason=…`. A
fallback answer that does not count records nothing (exit 3), and so does a
phase with nothing to test against (no `<P>-SPEC.md`, no roadmap section: exit 3
`reason=no-requirements`; the step is `none`, §6). A `fail` with no `## Owner`
line exits 1.

`## Owner` lines are written only by
`gsdt-accept overrule <N> A2 --by "<who>: <why>"`, after the owner's yes (only
for a `fail` line). A reviewer can be wrong; the owner has the last word. The
lines are kept while the scenarios hold (a new walk, a new capture); new
scenarios (`--fresh`, changed requirements) drop them.

The command (`src/commands/accept.ts`, `bin/gsdt-accept`; exit 1 refused, 3
`reason=…`, 64 usage; the phase worktree only — `overrule` of a landed phase also
in the main checkout, below):

- `gsdt-accept run <N> [--fresh] [--print-brief] [--from <file> --reviewer "<who>"]`
- `gsdt-accept overrule <N> <A-id> --by "<who>: <why>"` — for a landed phase
  (its branch and worktree gone, its `<P>-ACCEPTANCE.md` on the base) in the
  main checkout on the base branch: it writes the `## Owner` line and prints the
  `git add` / `git commit` line; it never commits. This clears the debt doctor
  T040 lists for a merged phase.
- `gsdt-accept status <N>` (read-only: the step's state and the result lines)
- `gsdt-accept audit …` (§8: no phase step, no gate)

### 6. The step and the gates

`src/accept.ts` holds `acceptStep`, THE answer to "is the acceptance step
open" (as `stackStep` is for the stack). States: `none` → `missing` → `stale`
→ `failed` → `ok`.

- `none`: no screens, `ui_gates = off`, `acceptance = off` in `.gsd.conf`,
  the phase's `<P>-UI-REVIEW.md` is already on the base (the UI exemption),
  the UI check is `skipped` (the user agreed the pages cannot be checked: no
  app and no pictures to test on), or there is nothing to test against: no
  `<P>-SPEC.md` and no section for the phase in `.planning/ROADMAP.md`
  (otherwise the step could never become `ok`: a loop in the flow).
  `gsdt-accept run` there exits 3 `reason=no-requirements` and writes nothing.
- `stale`: the file names another capture or another requirements hash, or
  its `code:` line is not the check's `code:` (the check ran again on changed
  code, even when the pictures are byte-identical; compared as `uiCheckState`
  does: when either side has no `+`, only the code hash). A file with no
  `code:` line (written before the line) is not stale for it. A changed
  capture or code re-runs the walk with the kept scenarios, and run 2 only for
  those whose walk changed (§3; none changed: no run 2); changed requirements
  re-run everything (`--fresh` forces that). An audit has no
  check and writes no `code:` line.
- `failed`: a `fail` line with no `## Owner` line about that failure, or `status: error`.
- `missing` also when the file does not count (`acceptanceProblem`: a usage
  limit, `status: retry`, a bad line).

Order: … `ui-check` → `ui-look` → **`acceptance`** → `verify-work` →
`code-review` → `ui-approve` …

- `verify-work` then says: "ask the user only these" and lists the `unclear`
  lines. The owner tests less.
- `gsdt-ui sheet` shows the result lines on top, so the owner's yes on the
  pages is given with them in view.
- `passed` means only that no line failed. Wherever the result is summed up
  for a person (the last lines of `gsdt-accept run` and `audit`, `status`,
  the sheet, the `verify-work` note) it also says how much of what was agreed
  was seen on a screen, counted against the requirements (`acceptCoverage`
  with the file's `## Requirements`): "5 of 8 requirements seen working on a
  screen; 1 failed; 1 needs other evidence; 1 has no test: R7", and a warning
  line when most requirements were not seen (needs other evidence + no test
  more than passed + failed; "no line failed" only when none did). The
  requirements with no test are listed too, and `verify-work` asks the user
  about them with the `unclear` lines. A file from before the ids keeps the
  old line ("12 of 28 judged on a screen; 16 not judged: the user checks them
  in verify-work", warning when the `unclear` lines outnumber pass + fail).
  The file, the verdicts and the gate are unchanged.
- Default: the flow orders the step and the finish warns. With
  `flow = strict`: the guard refuses `/gsd-verify-work` while the step is open,
  and `flowFinishGate` refuses the finish. Doctor T040 lists a merged phase's
  owner test (`acceptMergedFailed`; read as merged: a landed phase's own UI
  review is on the base, so the UI exemption is not asked) only when its
  `<P>-ACCEPTANCE.md` has a `fail` line with no `## Owner` line, as
  `acceptance(failed)`; never `status: error`, `missing` or `stale`. Doctor
  runs T040 only with `flow = strict`, where the finish already refuses an open
  step, so a merged phase without the file was landed before the step existed,
  and `gsdt-accept run` cannot run for it. A test that could not run
  (`status: error`) never ran, and nothing could clear it (`overrule` needs a
  `fail` line; an audit never writes the phase file): no debt. The fix: the
  owner's yes with `gsdt-accept overrule N <A-id> --by "<who>: <why>"` in the
  main checkout; after a fix, `gsdt-accept audit --phase N` shows the result
  and the overrule records it. In an open phase worktree `status: error`
  still keeps the step open (`failed`).
- `agy` / `custom` as reviewer have no one-shot run: a fresh helper of the
  working agent takes the room (`--print-brief`, `--from <file>`), as in the
  gap review, and the file says so: `gsdt-accept run <N> --print-brief`, then
  `gsdt-accept run <N> --from <file> --reviewer "<who> (fallback: <why>)"`,
  once per reviewer stage.

### 7. The skill

`skills/gsdt-domain/SKILL.md` gets a sixth use, **accept**: how a business
owner tests (the rule, then the way it goes wrong; made-up data marked `UAT`;
never "it probably works"), and what the builder does with a `fail` (fix the
screen, or take the line to the owner — never argue with the reviewer in the
file). `skills/gsdt-flow/SKILL.md` gets the step.

### 8. Old projects and closed phases: `gsdt-accept audit` (part 4)

Agreed 2026-12-08. `gsdt-accept run` needs a phase worktree and the pictures
of that phase's check; a landed phase has neither. `audit` is the same test
with no phase and no gate, as `gsdt-ui walk <file>` is for the walks.

```
gsdt-accept audit --phase <N>                  a closed phase of this checkout
gsdt-accept audit <file> --reqs <reqs-file>    no phase at all (any folder)
gsdt-accept audit --phase <N> <file>           the phase's requirements, your page file
    [--out <dir>] [--reviewer <who>] [--remote] [--print-brief] [--from <f>]
```

- **The requirements**: `--phase <N>` = that phase's `<P>-SPEC.md`, else its
  roadmap section (`acceptSpec`); `--reqs <file>` = any text file.
- **The pages**: `<file>` is LAYOUT-shaped (`url:`, `user:`, `pages:`,
  optional `## Sign in` and `## Tasks`), as for `gsdt-ui walk`. With
  `--phase <N>` and no file, the phase's own `<P>-LAYOUT.md`. A phase older
  than the UI gates has none: the command says so and names the file to write.
- **Fresh pictures first**: the runner pictures the pages (and walks the
  `## Tasks`, when there) into the out folder. Those are the room's pictures.
- Then the same `acceptPipeline`: room → run 1 → walk → run 2 → retry round.
- **Out** (`--out <dir>`, default a new folder in the temp dir, never inside
  the repo): `ACCEPTANCE.md`, `ACCEPTANCE-TESTS.md`, the pictures, and
  `FIXES.md` — one item per `fail` line (the requirement, what was seen, the
  picture), shaped as a list `gsdt-batch` or `gsdt-idea` takes. `capture:` is
  `audit`. No `overrule`: nothing is gated, so there is nothing to overrule.
- **The reviewer**: the repo's `review_provider`; outside a set-up repo,
  `--reviewer` (default `codex`).
- **The knowledge base**: `.planning/domain/` of the checkout, when there.
- **It writes to the app** (it really books the visit). A `url:` that is not
  this machine (`localhost`, `127.0.0.1`, `::1`) is refused without
  `--remote`: an audit is never pointed at a live system by accident.
- Exit: 0 ran (also with fails — the report is the result), 3 `reason=…` it
  could not run, 64 usage. `acceptStep`, the flow, the guard, the finish and
  doctor never read an audit.

As built (part 4):

- `--remote` refused: exit 3 `reason=remote` (not 64), so an older audit in
  `--out` is marked `status: error` like any run that could not run. The host
  is read with `new URL` (`acceptUrlLocal`): `localhost.example.com`,
  `127.0.0.1.example.com` and `localhost@host` are not this machine.
- 64 for the command line: the form (`--phase` with `--reqs`, a file without
  `--reqs`, two files), `--out` inside the repo (also the repo itself) or a
  non-empty folder no audit wrote (an audit leaves `.gsdt-audit` in it),
  `--reviewer` in a set-up repo (there it is `review_provider`; with `--from`
  it names the helper, as for `run`), `gemini` or an unknown `--reviewer`, a
  `review_provider = gemini`, `--fresh` / `--by` (run / overrule only), and
  `--from` when the audit in `--out` is done.
- 3 `reason=`: `no-phase`, `no-requirements`, `no-pages` (a phase older than
  the UI gates: the text names the page file to write), `pages` (the page file
  cannot be walked), `app`, `remote`, `pictures` (the fresh pictures could not
  be taken), and the pipeline's own (`walk`, `usage-limit`, `not-installed`,
  `no-run-for-provider`, `empty`, `incomplete`). A reviewer with no run here,
  or not on PATH, is said before the pictures are taken.
- The folder: `ACCEPTANCE.md`, `ACCEPTANCE-TESTS.md`, `FIXES.md`,
  `pictures/` (the fresh pictures, `SHOTS.md` = the runner's report, the
  sheet), `walk/` (`WALK.md` and the scenario pictures). Files carry no phase
  prefix and no `## Owner` section; they name the audit's own command line. A
  new audit removes these from the folder first; on exit 3 `ACCEPTANCE.md`
  says `status: error` and `FIXES.md` says it could not run (no item). A
  fallback helper's stages stay in the same `--out` (the printed lines carry
  it); any other run starts over.
- The fresh pictures are `gsdt-ui walk`'s runner (`pagesWalk`, shared with
  `gsdt-ui walk`); the room's requirements for `--reqs` are read as agreed
  (not "thin"), and the briefs say "these screens" when there is no phase.

## Where it lands

| File | Change |
|---|---|
| `src/accept.ts` (new) | the room, the pipeline (`acceptPipeline`: every input a parameter, no phase folder read), `acceptStep`, the states, the files' parsers and writers |
| `src/accept-text.ts` (new) | the two briefs (write the tests, judge) and the send-back |
| `src/common.ts` | `acceptanceProblem` |
| `src/provider.ts` | `reviewerRun` takes the folder to run in (the room) and its wall |
| `src/ui.ts`, `src/ui-check.ts`, `src/commands/ui.ts` | scenarios without `budget:` (`uiTasksText` accept mode), the `accept` run mode, `acceptWalk`; the sheet's result lines (part 2) |
| `src/commands/accept.ts` (new), `bin/gsdt-accept` (new), `package.json` | `gsdt-accept run` / `overrule` / `status`; gathers the phase's inputs for the pipeline |
| `src/commands/accept.ts`, `src/accept.ts`, `src/commands/ui.ts` (part 4) | `gsdt-accept audit`: the inputs from a closed phase or from files (`acceptAuditInputs`), fresh pictures (`pagesWalk`, shared with `gsdt-ui walk`), `FIXES.md` (`acceptFixesText`), the `--remote` rule (`acceptUrlLocal`); `overrule` on the base; T040 for merged phases (`acceptMergedFailed`) |
| `src/domain-cli.ts` | `phasePlace`, `readFromFile`, shared by `gsdt-reqs` and `gsdt-accept` |
| `src/commands/flow-next.ts` | the step, the `verify-work` text |
| `src/guard.ts`, `src/common.ts` | `flow = strict`: the guard rule, `flowFinishGate` |
| `src/commands/doctor.ts` | T040 |
| `src/board-page.ts` | the step's label ("owner test") |
| `src/rules-text.ts` | one line in the screens paragraph (keep the hook small) |
| skills | `gsdt-domain` (accept), `gsdt-flow` |
| tests | `tests/ts/p18-accept.test.ts` (+ a line in `tests/shards.json`), `p3-flow-next`, `p3-guard`, `p5-doctor` goldens; `tests/node/domain.test.ts` (`gsdt-accept` with a stub reviewer and a stub walk), `tests/node/commands.test.ts` and `tests/os/os.test.ts` (29 commands), `tests/node/ui-browser.test.ts` (`gsdt-accept run` and `audit` with a stub reviewer and the real walk in a real browser: a scenario walked to the end, one stopped at a button that is not there, a see-only one, the `## Sign in` first, no walk again for the same capture, the audit's files in `--out` and none in the repo, the `{env:…}` value in no file) |
| docs | `CLAUDE.md`, `README.md`, `docs/features.md`, `docs/providers.md` (`acceptance` key), `docs/command-order.html`, `CHANGELOG.md` |

## Checked before the build (2026-12-08)

- Codex opens the picture files in its folder: a real `codex exec` in a room
  with one picture named its colour. `-i` is not needed.
- The wall: a Codex permission profile (see §1) and Claude's `--restricted`
  keep the reviewer in the room; both refused a read of the repo. The user's
  Codex MCP servers are turned off by name (§1).
- `gsd_run query phase.complete` (gsd-core 1.24.0; verify-work completes the
  phase through it) changes, inside the phase's roadmap section, only the
  `**Plans**:` count and the plan rows: the requirements hash leaves both out,
  so a verified phase does not turn its owner test stale.

## Not in this build

- Phases with no screens (an API, a command).
- A reviewer that clicks through the live app itself. It finds more by
  wandering, but it needs a browser tool in every provider, cannot be repeated,
  and has no wall. The scripted test can be re-run for free after a fix.
- Resetting the app's data before the test (the known limit of the walks).

## Risks

- **Cost.** Two reviewer runs and one walk per phase with screens; three runs
  when a scenario is retried. After a code change: one walk, and one run only
  when a scenario's screens changed (for those scenarios). A walk that writes
  to the app (a counter, a list that grows) or shows the time changes its own
  pictures: those scenarios are judged again.
- **A wrong `fail`.** The reviewer misreads a picture or a requirement. The
  retry catches wrong steps; `--overrule` with the owner's yes catches the
  rest.
- **Thin requirements, thin test.** With no `<P>-SPEC.md` the reviewer has
  only the roadmap's success criteria. The file says which it read.
- **Pictures of the dev app go to the review provider**, as the plans and the
  code already do in the plan review.
- **The test changes the app's data** (it really books the visit). Made-up
  data is marked `UAT`.
