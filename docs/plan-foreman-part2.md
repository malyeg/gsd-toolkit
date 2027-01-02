# Build plan: the foreman, part 2

Status: **released in 0.45.0 (2026-12-25), for a fake project only**: known faults at the end. Built from 2026-12-24, night. Part 1:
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

### The size of an offer

In a practice run late wishes were more than half of the price, and no question had said so.
Now each choice that adds work has up to three short lines (`src/offers.ts`):

- the work and its minutes: from the job that asks, called a guess. Without them: "not known".
  A missing size never stops or repeats a job;
- what may run again: by code, only checks that ran already, with the time of their last job;
- that the yes may be asked again, when there is one.

Code sees an offer where the job names work, beside a "leave it", and at one more round of
repairs. It cannot see that a job left the work of any other choice empty. Prices stay in the
report at the end.

### The question about the screens

It has two parts, the changed words and the built screens (`src/screens-question.ts`).

- A clear yes to the words is kept when the answer has the form that the question shows, or one
  of its few twins. When the free part after it speaks of words, a text or a sentence, or cannot
  be read for sure, both parts are asked again. The other way round is asked again too: mending
  words usually changes the pictures. The kept yes ends by itself when the mend changes
  `<P>-UI-SPEC.md`.
- What the pictures do not show is named, five lines at most: the unclear and untested lines of
  the owner test, and what the browser check did not check. Code cannot see a missing picture
  that nobody noted.
- While the last check has a gap open, a question about the words says so. "The same sentence"
  stands there only when the same quoted text is in both. Code cannot see a hole that the report
  does not call a gap.

### An approval nobody gave

Unchanged: an owner's file that a job wrote or changed stops the phase
(`ownerFilesChanged`). New: the files code writes after an answer are written between jobs, with
the id of the answer, so they never look like the job's. Also watched, line by line: the owner's
lines in `ACCEPTANCE.md`, `UI-LOOK.md`, `UX-AUDIT.md` and `UI-ROUNDS.md`; a job may write an exception only
with the id of an answer, and the owner sees it again with the screens.

### After a gap round

`gaps` writes new plans. The owner's answer to the review of the first plans goes on
holding: they were not asked about other plans.

### Rounds of one gap

A job of `gaps` that mends and checks by itself writes no new plan, so the limit on gap
plans never saw it: in a practice run one job went round six times. Now a round is counted
when the code changed and a new `<P>-VERIFICATION.md` came after it, whoever made it: a job
by itself, or a gap plan that was built (`src/gap-rounds.ts`). There are two rounds, over
all gaps jobs since the owner last answered about them; "one more round" gives one. A gap
that the report calls closed is over, and a later one is counted anew.

The job reads the rule at its start and ends by itself. The watcher is the net: it writes
down each look, and five minutes after the last round it ends a job that still runs. What is
half done stays in the worktree; the foreman commits none of it and throws none away. Then
the foreman asks one question: what was mended, what is open, what is not committed, and one
more round or leave it out. A mend after a check that found no gap is asked about too, and
the question says that the check had passed.

What code cannot see:

- a check that is only told and writes no new report;
- a hole that the report does not call a gap: it counts only when the app is changed again;
- a change of only tests after the last report: it ends no job;
- whether a mend was a good one;
- rounds in other jobs: a verifier or a mending job is not counted, only `gaps`.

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
| `stack` | The owner, by hand | `STACK-CHOICE.md` is the owner's as a whole (a wall of part 1), so no job can fill it in: the foreman stops there and says so. To decide by the owner: watch only its `approved:` and `hash:` lines instead |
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

Built for 2b (with stub tests, from the brief to a reviewed plan): the board; `EARLY` in `decide`; the
second reader's look at the requirements by Codex inside the limits of the plan's review (`gapJob`); the questions of one step
as one set; `reqs_approved`, `screens_yes` and `screens_no` written by code (`recordOf`), crash-safe; `gsdt-reqs approve
--check` before the owner is asked, so nobody says yes to what cannot be written down; `gsdt-reqs approve --by`. Open: the
Codex look, the real run, docs/features.md.

Codex on 2b: first look no-go with 16 points, the confirm round no-go too (7 solved, 9 partly, 6 new). All of them mended,
the ones that can be tested with a test that was red before. No third look. The rule behind the mends: an answer counts for
exactly what was shown: the same folder, the same words, the same review; a job's own work may move that, nobody else's.
By hand on purpose: the stack, a phase without a study, a full phase without a second reader.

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
- `secure` 1.9 min; `verifier` 6.3 min: it ran again because the file's name changed the code.
- The session's own guard ended the foreman at $32.88, in the middle of `verify-work`. The job lived on, and the
  next start took it over.
- That job was "blocked": it used the Read tool on a workflow file of gsd-core, outside the worktree, and nobody
  can allow that. The other jobs read the same file with `cat`, which the sandbox allows. No limit was changed:
  the prompt now says which way is open.
- `verify-work` again 2.1 min, then **ready to finish**. The late steps: 18 jobs, 86 min of work, $34.74, about 3 min
  of waiting for answers. With part 1 of the same phase (review to build): 143 min, at least $52.82.
- Run again outside the foreman: types clean, 92 of 92 tests, 39 of 39 browser checks; the worktree clean, no
  program left over, `main` and the remote as before; each yes written once, by code.
- About $9 and 25 min of it is the second round of `design-validate`, `ui-check` and `ui-look` after the one
  change (date and time in the file's name).
- Not proven by it: a real crash in a late step (only in tests); Excel, a screen reader, a phone; the video; a third
  look by Codex after its second no-go (all points mended, each with a test).

## The real run of 2b (2026-12-25, phase 10 of the made-up project, kit 288e569)

- Before it began: the session's own `gsdt-flow-next` had reserved the worktree, so the foreman refused, as built. A session
  has no command to give that back before it ends (only the owner's `--take-over`). A new worktree was made instead.
- `study` 0.9 min, `draft` 1.3, `reqs-review` (the real Codex, inside the limits) 2.1, `gap-review` 2.3 min.
- Question 1 (`gap-review`): may an old screen overwrite a newer name? Answer: 1, no, tell the person first (as for bills).
  The questions were answered by the building session as the owner, not by the owner themselves.
- `approve` 1.4 min. The page and the full requirements were read before the yes: 8 requirements, the answer of question 1
  is in them word for word. Question 2 (the yes to the requirements): 1, yes.
- `discuss` 1.6 min and `keep` 0.6 min, no question. `ui-decision` 0.5 min, question 3: has the phase screens? 1, yes.
  The brief said so already ("One screen"): this question is one too many here, asked on purpose (a job may not write it).
- `layout` 5.1 min, two drawings with pictures and two questions at once. Question 4: where is the button? 1, at the title
  (both pictures were looked at first). Question 5: which jobs are walked? 1, all three (4, 6 and 4 actions).
- `design-validate` stopped after 1 min, "blocked": it has to try the sketch in a browser, and the list of steps that may
  ask for one left it out, `ui-phase` too. The job said so and wrote no review. Mended in the run (`browses` in
  src/foreman.ts): the same sandbox and tools as `layout`, no wall moved. The run went on with the mended kit.
- `design-validate`, second try: 26.6 min and $4.54, through. A fresh helper found one real fault (at twice the text size the
  name broke inside a word) and it was mended in the sketch. The review took 8 min; the retest of that one mend 16, with
  sweeps over sizes and languages it was not asked for. To do: a retest looks at the mend and what it touches, no more.
- `ui-phase` 13.3 min, no question; it made a prototype and measured it, so it needed the browser too. `ui-agree` 0.6 min,
  question 7: the screens, all changes from the drawing and one exception to a layout rule, named. 1, yes (UI-SPEC read first).
- `plan` (`gsdt-plan`) 19.3 min and $8.32, one plan of 13,578 words: far too long for renaming a group. `review` by Codex 2.4 min,
  8 findings (3 high). `prepare` 1.2 min checked each one and asked two questions. Question 8: which of seven fixes go in?
  2, all but F8: on purpose not the recommended one, to see a real "no" of the owner written down. Question 9 (F4, the plan
  changed what the screens promise): 1, keep the short wait and change the screen text.
- The guard of the run was moved once, inside the $40: `replan` may run after $30, the build may not.
- `replan` 17.5 min and $8.87. `10-FINDINGS.md`: 7 fixed, 1 declined, and the owner's "All but F8" stands there word for word.
- **It ended before the build, on the money guard, and over the limit: $41.00 of $40**, 106 min on the clock. The guard was
  moved so that `replan` could run, on a guess of $3 for it; it cost three times that. The ended foreman left a build job
  behind that had just started; it was stopped by hand after 17 s (its cost was never reported and is not in the $41).
- **Proven in one real run**: from a brief to a reviewed and mended plan, 18 jobs, 9 questions (8 about the product, 1 about the step that was stuck), the owner's yes to the
  requirements, the screens and "has it screens" written by code only. The foreman was started again twice in the middle.
- **Not proven here**: the build and the late steps of this phase (the run of 2a did those), the answer buttons of the board with a
  real run, `stack`, `design-system`, a phase only in the roadmap, a full study with a second reader.
- **Broken in the run, mended after it: a change to the agreed screens reached the build without the owner.** The answer to F4 says the screen text
  is changed first and shown again. `gsdt-plan --replan` wrote `ui_deviation_from` into the plan's text; `gsdt-flow-next` reads
  it only at the top of the plan (`src/ui.ts`), so it named `execute`. `10-UI-SPEC.md` was not changed, and F4 counts as "fixed".
- `gsdt-list 10`, what is not true in it: F4 "fixed" (above); F7 "are now proved there" (nothing is built, so nothing is
  proved); "7 fixed" means in the plan, not in the app, and does not say so; and the words after `owner:` at the fixed ones are
  the text of the choice, not what the owner said. The rest was checked against the repository and holds.
- To do: a money limit in the foreman itself, looked at before each job and counting what the kind of job cost before; and
  `gsdt-plan` is dear for a small phase: $17.19 of the $41 for one plan, now 17,634 words.
- Mended after the run, with stub tests only (no money for another real run): the planner has a field `screen_changes`; code writes
  `ui_deviation_from` at the top of the plan, for a first plan too, and the word in the text alone is refused (`checkPlan`; tried
  on the real plan of this run: it is refused, and passes when mended). The foreman asks at `ui-agree` before the build. A
  finding of the plan review reads "fixed in the plan", and `owner:` holds only what the owner said.
- Known limit: the sentence behind a finding is the planner's own. "EX-10 is now proved there" stood in it before anything was
  built, and no code checks such a sentence.

### Codex's one last look (2026-12-25), at what nobody had reviewed

NO-GO: 8 serious, 6 medium, 1 small. Mended, each with a test: the 8 serious ones and three of the medium
ones. The tests were red on the code from before the mends, but for one: "only the last word counts" moved into a new function,
so its test could not run on the old code. Nobody has reviewed these last mends. In short: a yes or a "leave it" counts only for the text the owner saw, and only
the last word counts; a job may not take `<P>-UI-AGREED.md` away; an accepted failure of the owner test is asked again when the
judge sees another failure; a question of a job whose watcher died is dropped; a page is not published when a file of the phase
folder is a symbolic link.

Open, all rare, none of them found in a run:

- the phase's folder is renamed while a question waits: the foreman may ask the old question for ever;
- the pictures change in the minutes between an answer and the start of its job: the job gets the answer about the old ones;
- a phase with no SPEC: a success criterion changed in the roadmap after the check keeps the proof of the old one;
- an example number beyond 9007199254740991 hangs the proof reader.

### The look at those mends (2026-12-25): the known faults of 0.45.0

NO-GO: 7 serious, 5 medium, 1 small. The two that every project could meet are mended before the release: a failure
accepted in the owner test counts only for that failure, and a retry with new steps asks again, and no proof page is saved from
a link or an ignored file, whatever its name. The rest is only about the foreman and stays open, so 0.45.0 calls it "for
a fake project only". None was found in a run; the reviewer read them in the code.

Serious:

- **"Leave it" is kept by number, not by finding.** Another finding that gets the same number later, in the look at the
  screens or in a new code review, can be written down as left by the owner. For the code review the mend before this
  look made it possible: the state in which a job left the review counts as the one the owner saw.
- **A "leave it" that the owner took back** stays in `<P>-FINDINGS.md` when it was written there before, and the proof goes
  on saying the owner declined it.
- **The first plan hides a changed SPEC**: a job that changes the approved requirements and writes the first plan at once
  is not stopped, and with a plan there nobody asks again.
- **An indented note under a review's heading** in `<P>-FINDINGS.md` hides which review the block is for, so an old "leave
  it" can be moved to a new review.

Medium and small:

- the same note stops an honest job that writes down a real "leave it";
- two answers about the same rule on two screens (R4 at 375px and at 1440px): the later one takes the first away;
- a job started before the last mends and ended after them can be stopped for an old line;
- an answer about a review that was not committed yet is not known any more once a job commits it;
- words of the owner in square brackets that look like the foreman's own labels are cut from the quote.

The first two and most of the medium ones have one cause: a job writes the owner's word, and the foreman only compares.
Next: code writes the "leave it" right after the answer, with the finding's own text. Another text is asked again, and a
later "mend it" takes the line out.

That, and the other faults of both lists, are built since, but for the job that was started before an update and ends after it:
[plan-foreman-leave-it.md](plan-foreman-leave-it.md). Reviewed three times; what is open stands at its end.
