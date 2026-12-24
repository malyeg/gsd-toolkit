# Build plan: the foreman, part 2

Status: **being built** on `task/foreman-part2` (started 2026-12-24, night). Part 1:
[plan-foreman-part1.md](plan-foreman-part1.md). Why and the owner's decisions:
[plan-foreman.md](plan-foreman.md).

The owner handed the product questions of this night to the planning session and
allowed two real runs in the made-up project (each at most $40 or 3 hours). Not
allowed: a merge to `main`, a release, a real project, opening a limit of part 1.

**Goal:** the whole phase, not only its middle. 2a = after the build, 2b = before the plan.

## 2a. After the build, up to "ready to finish"

`gsdt-flow-next` stays the only one that knows the order. The late steps it can name:
`summary-coverage`, `verifier`, `gaps`, `ui-check`, `ui-look`, `ux-audit`, `acceptance`,
`verify-work`, `code-review`, `uat-refresh`, `ui-review`, `design-validate`, `ui-agree`,
`ui-approve`, `validate`, `secure`, `film`, `done`.

### Who does what

| Step | Who | How |
|---|---|---|
| Most of them | A job (`/gsdt-flow <N>`), one fresh session each | As `execute` in part 1 |
| `ui-approve` | **Code**, after the owner's answer | `gsdt-ui sheet <N>`, one question with the link to the pictures and the findings put off, then `gsdt-ui approve <N> --by "<words>"`, then code commits the file |
| `ui-agree` | A job writes the question (what changed), **code** runs the command | `gsdt-ui agree <N> --by "<words>"` |
| A used-up limit (`gapStop`, `repairStop`) | A job writes the question, the owner chooses; "one more round" is recorded by **code** | `gsdt-ui repair <N> --by "<words>"` |
| `film` | Code, no AI, when the scenes are written; it never holds the phase | see "The film" |
| `done` | Stop: "ready to finish", with the report. No merge | |

### Tools a job cannot start itself

`gsdt-ui check`, `gsdt-accept run`, `gsdt-ui walk` and a look at the page need a browser;
the owner test also needs the reviewer. **No wall is opened.** The way of part 1 is used:
the job asks, the watcher runs it beside the job.

- `gsdt-foreman tool <name> [arguments]` in a job; a fixed list in code, nothing else:
  `gsdt-ui check|shots|walk` (never `--skip`, `--waive`), `gsdt-accept run` (never `--from`,
  `--reviewer`), `gsdt-film check|run`, and `browser <script.mjs> [arguments]` (a script of the worktree).
- **`gsdt-ui` and `gsdt-film` run wholly in the second sandbox of part 1**, toolkit and browser.
  A job can write `.gsd.conf` and links in the worktree, so a command outside the sandbox
  could be led to start a program or to write elsewhere. What they keep outside the worktree
  (the saved pictures, the video) goes to the sandbox's temporary folder, and code copies it afterwards.
- **`gsdt-accept run` too; only its reviewer needs the internet.** The test runs in the sandbox and hands its
  question out (`GSDT_REVIEWS`). A program outside (`src/foreman-accept.ts`), with none of the job's
  variables, reads the question and the room through the sandbox, copies the room to the
  foreman's own folder, refuses a link in it, tests the reviewer's wall there, and gives the
  answer back. Nothing outside writes where a job can write. (The first way, the whole
  command outside with its files checked once, fell in the Codex review: a job can change them while it runs.)
  Found with the real Codex: it may always read `/tmp`, so the copy does not lie there.
- A wish that takes longer than Claude lets a command run says "still runs" and is waited on with
  `gsdt-foreman tool wait <id>`.
- `browser` runs wholly in the second sandbox: the same place that runs the job's check
  scripts today.
- The app: the job starts it itself (its sandbox may listen on this computer), in the
  background, and ends it. The foreman ends what is left.
- All of it only with `foreman_check` set, and only on macOS, as today.

Tried before building (2026-12-24, no AI): `gsdt-ui check 8` on the built phase of the second real
run, wholly in the sandbox of part 1, app started outside: it opened the page, walked the
jobs, wrote the report, the pictures and the sheet, and found four real faults of the app. It
needs the made-up password of the jobs (`{env:NAME}` in `LAYOUT.md`), so a wish may carry
variables (`NAME=value` first).

### Questions

- The record says what it is about. For `ui-approve` that is the checked pages
  (`UI-CHECK.md`), what was judged on them, and the sheet that was shown: an answer after
  any of it changed is refused.
- A yes that is written down (`records`) is said by code under the choice ("this choice writes
  down: …"), whatever a job calls the choice, and it is a question by itself.
- "No" to the screens, in words: the next job gets the words and mends; the pages are checked
  again, and the owner is asked again.
- A finding that changes what was agreed is a question of the job. A normal repair is not.
- What only a person can check (Excel, a screen reader) is one question: checked now, or
  written down as "by hand, later".

### An approval nobody gave

Unchanged: an owner's file that a job wrote or changed stops the phase
(`ownerFilesChanged`). New: the files code writes after an answer are written between jobs, with
the id of the answer, so they never look like the job's. Also watched, line by line: the owner's
lines in `ACCEPTANCE.md`, `UI-LOOK.md`, `UX-AUDIT.md` and `UI-ROUNDS.md`; a job may write an exception only
with the id of an answer, and the owner sees it again with the screens.

### After a gap round

`gaps` writes new plans. The owner's answer to the review of the first plans goes on
holding: they were not asked about other plans.

### The report

Time, tries, money for each job, waiting, the questions with their answers, and **what was not
tested**: the open or deferred items of the UAT, the owner test's unclear lines, the findings
put off, a film that is missing.

### Good when

- One phase goes from the plan review to "ready to finish" with only owner questions.
- An approval with no owner answer behind it stops the phase.
- A crash between the answer, the approve command and its commit neither repeats nor loses it.
- Tests, type check and browser checks pass when run again outside.
- An answer to pictures that have changed is refused.

## 2b. Before the plan

The steps the flow names before `plan`: `study`, `draft`, `gap-review`, `approve`, `stack`,
`discuss`, `keep`, `ui-decision`, `design-system`, `layout`, `design-validate`, `ui-phase`,
`ui-agree`, then `plan`. All open questions of one step come together, each with its
options and a pick. The board gets answer buttons (a secret for each start, a check of where a request
comes from); chat and board write the same record, and the first answer counts.

How each step goes (2026-12-24):

| Step | Who | How |
|---|---|---|
| `study`, `draft`, `keep`, `ui-phase`, `design-validate` | A job | as the flow says; "what I understood" of the study is one question with its open points |
| `gap-review` | Code | `gsdt-reqs review <N>` as a job's program (it asks Codex, so not in Claude's sandbox; `noLinks` first), then a job that answers the findings (the flow's `then=`) |
| `approve` | A job asks, a job writes, then code asks for the yes | the job makes the sheet and returns its questions together. The next job writes the answers under `## Your answers` and what they change into the draft, and commits (the flow wants that before the approval). Then code asks one question, as for the screens: the sheet, what changed in the draft since the answers, "is this what you want built?". After the yes code runs `gsdt-reqs approve <N>` (`--as-written "every answer was the recommended one"` when the draft did not change) and commits. About: the draft and the sheet |
| `stack` | the same | `records: stack_approved` → `gsdt-stack approve --by`; only the Foundation phase |
| `discuss` | A job | one job, all open questions together; the next job writes `CONTEXT.md` with the answers |
| `ui-decision` | A job reads what is written; if it is open, a question | `records: screens_yes` / `screens_no` → `gsdt-ui screens <N> yes|no --by` |
| `design-system`, `layout` | A job | sketches as pictures in the worktree; the pick of a sketch, the jobs and their budgets are questions of one set |
| `ui-agree` | as in 2a | |
| `plan` | `gsdt-plan <N>` as the job's program with `planner = gsdt`, else a job | as `replan` in part 1 |

The board: built. `gsdt-board` shows the questions with their choices, a field for own words and one
button. The secret of each start is only in the link the command prints and opens (after `#`, so
no server and no page source holds it): an AI job on this computer can fetch the page, but
not answer. The server also checks the name it was called by, the page the request comes from, the content
type and the size. Known: for the moment the browser is opened, the link stands in that program's
command line. Seen in a real browser, wide and on a phone's width, light and dark.

Done for 2b: the board; `EARLY` and `sheetReady` in `decide` (`src/foreman.ts`), with tests. The loop
(`src/foreman-run.ts`) does not know them yet: it never says `sheetReady`, and its `approve` branch is only the one
for the screens. To build: the records above; answers written into the sheet by code; the words for early jobs; stub tests; docs.

## Not in part 2

The merge and the money cap (part 3), learned rules (part 4), real projects.

## State of the build (updated while building)

Done, with tests: the list of tools a job may ask for (`src/foreman-tools.ts`, `gsdt-foreman
tool`), which late steps the foreman does (`LATE`, `decide`), `foreman_until = execute` (stops after
the build, as part 1).

Tested end to end with stubs (`the screens:` in tests/node/foreman.test.ts): yes, no in words,
old pictures, a crash before the commit. The question about the screens and `mend` (the owner's
words when something is wrong), `RECORDS` and `recordYes` (code writes down an answered yes,
again after a crash), questions about files other than the plans (`over`), the words for
late jobs (`lateWords`), the answer to the review after a gap round.

Open for 2a:
- [x] More tests with stubs: "stop here", `records`, a gap round, a crash on both sides of the commit
- [x] A test for the take-over of a finished review of a dead foreman (`keep` crashed before)
- [x] `gsdt-accept run` in the sandbox, its reviewer outside (tried with the real Codex on a small room)
- [x] The report's "not tested" part (UAT items, findings put off; still missing: the owner test's unclear lines). The film is not built: the foreman stops there as "ready to finish, the video is not made"
- [x] Doctor and docs/providers.md: `foreman_until`; HELP text. Open: docs/features.md
- [x] One Codex review: no-go with 14 points, all real, all mended with a test that failed first
- [x] The confirm round: 10 of 14 solved, 4 partly, 4 new faults (no-go). All mended with tests; no third round (one was allowed)
- [ ] The real run from the built phase 8 (`~/projects/fake-trial/foreman/run2`)

## The real run of 2a (2026-12-24, phase 8 of the made-up project, kit b0e87ac)

The questions were answered by the building session as the owner, not by the owner themselves.

- `ui-check`, first job: 5.1 min. It started the app itself, asked for the check, found that a step
  names a link shorter than it is, tried the longer name in a throwaway walk, and asked before
  changing an agreed step. Answer: 1, the recommended one.
- Fault: the question listed the check's lines as "goes into the plan". Mended: only the questions
  about the review sort findings.
- `ui-check` again 2.4 min, `design-validate` 9.4 min, `ui-look` 10.4 min: about $9.00 together with the first.
- Fault: the wall stopped the run after `ui-look`, wrongly: it took the head of the audit's table
  ("retest or owner: name: reason") for an exception. The job had asked a fair question instead. Mended,
  and after `--seen` a job's question is still asked, so the job is not paid twice.
- Question of `ui-look`: date and time in the file's name? Answer: 1, add it. `ux-audit` 5.5 min built and
  retested it. The change then cost `design-validate` 11.5, `ui-check` 2.3 and `ui-look` 11.3 min again.
- Second question of `ui-look`: a date for each bill in the file? The job recommended it; answer: 2, leave
  it, because the brief says "what the page shows, no more" (`leave:UX-14`). To think about: a late look may
  bring new wishes, not only faults, and each costs a round of about 25 min.
- `acceptance` 2.2 min, $0.72: the owner test ran in the box with the real Codex asked outside. 4 pass, 0 fail,
  5 unclear: it cannot look inside the file, and says so.
- Question of `verify-work`: three checks only a person can do (Excel twice, a screen reader), in one
  question. Answer: 1, later. They stay open as "not checked".
- `ui-review` 8.1 min. Question of `ui-agree`: yes to the changed words? Answer: 1, after a look at the
  pictures on phone and computer width.
- The yes to the changed words was written and committed by code, with the id of the answer; no job did it.
- Question about the screens: yes, after a look at the pictures. Fault: the question showed whole rows of the
  audit's table. Mended (`leftWords`): one short line for each thing left as it is.
