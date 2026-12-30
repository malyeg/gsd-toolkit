# Build plan: the owner's "leave it" is written by code

Status: **built** (2026-12-25), in 0.46.0. Its first real run came after that code was done ("The real run"); the mends of what that run
found are in 0.47.0. Codex looked three times at the first build, NO-GO
each time: 15 findings, then 10, then 7. The first two lists are mended but for some edges, two of the last seven are mended
too, and the owner took it to main with the other five written down. What was built, what differs from this plan and what is
open: at the end. Why: the known faults of 0.45.0 at the end of [plan-foreman-part2.md](plan-foreman-part2.md). `gsdt-foreman`
stays "for a fake project only".

## What is wrong today

The owner answers "leave WR-01 as it is". A job then writes that line, and the foreman compares afterwards: is there an
answer with this number, and are the files in a state that one knows? Four rounds of mends each closed one way around it and
opened another. The number says nothing about which finding it was, and the state of a file says too much.

## The rule

1. **Only code writes a line in the owner's name.** A job that adds or changes one is stopped, always. No list of allowed lines.
2. **An answer belongs to one finding, with its own text.** Same number, other text: another finding, and the owner is asked.
3. **The last word counts, and it is visible in the file.** "Mend it after all" takes the line out.

## How

One new file, `src/foreman-leave.ts`, with three functions and no state of its own:

| Function | Does |
|---|---|
| `findFinding(pd, p, key)` | Finds the finding in its file: a row of `<P>-UX-AUDIT.md` or `<P>-DESIGN-REVIEW.md`, a line of `<P>-UI-LOOK.md` (page, width, rule), a finding of `<P>-REVIEW.md`. Gives its file, its place and its text without the state and the evidence. None, or more than one: says so |
| `leaveIt(finding, answer)` | Writes the owner's line where the readers expect it: `accepted` with `owner: …` in the row, `declined — owner: "…"` under this review in `<P>-FINDINGS.md`. The owner's own words only |
| `takeBack(finding)` | The row is open again, the declined line goes. Older blocks of the file stay as they are |

The way of one answer:

1. A job ends with a question; the choice says `leave:<id>`. For a rule of the look that fails on two screens it has to name the
   place too: `leave:R4 /visits 375`.
2. The foreman calls `findFinding` when it saves the question and keeps the text with it. No such finding, more than one, or a
   code review that is not committed: the question is not taken, and the next try is told why.
3. The owner reads the finding's own text in the question, not only the job's words about it.
4. The answer comes. `recordYes` looks the finding up again. Same text: `leaveIt` or `takeBack`, then its own commit, as for every
   other yes. Other text: nothing is written, and the owner is told and asked again when a job asks.
5. The next job finds the line written. It is told: these lines are not yours.

What goes away: `Given`, `answered()`, `current()`, `leaves()`, `lastLeaves()`, the exemption for exception lines in
`ownerFiles`, and the code part of `saidOn()`. The plan review keeps its way: there `gsdt-plan` is the program that writes, with
the answers the foreman hands it; the foreman keeps the review's commit from before the job.

## The other known faults, in the same round

- A job changes the approved SPEC and writes the first plan at once: compared after each job that began with no plan.
- An indented note under a review's heading: the guard reads blocks with the reader of `src/findings.ts`, no second reader.
- Words of the owner in square brackets: the raw answer is kept apart from the foreman's labels.
- The phase's folder is renamed while a question waits: a question about another folder is closed and asked anew.
- Pictures changed between the answer and the start of its job: looked at once more right before the start.
- A phase with no SPEC: the proof compares the roadmap's criteria with those at the check.
- An example number too big for the computer to count: refused by the reader.

## Proof

Each line below is a test that fails on 0.45.0 first:

1. The answer about UX-1, then another UX-1: not written, not accepted.
2. The same for WR-01 in a new code review, also when a job with the answer in hand replaced the review.
3. "Leave it", then "mend it": the line is gone, and the proof page says so.
4. R4 on two screens, one left and one to mend: exactly one line.
5. A job that writes an owner's line itself is stopped, also with a real answer's id in it.
6. Killed between the answer and the commit, at each place: the next start writes it once.
7. An honest run, from the question to the written line and the next job, is never stopped.

Then the affected test files, one review of the whole change, and one look at its mends. A real run costs money and is asked first.

## Built (2026-12-25)

All of the above: the three functions, the way of one answer, all seven other faults, and each line under "Proof" as a test. What
"goes away" is gone; the guard has no list of allowed lines any more. The one thing left of it is `Said`, for the plan review,
as planned: handed to the one job that runs `gsdt-plan`, and to no other.

### What differs from the plan

- `findFinding` also takes the step: the same number may stand in the design review and in the audit of the screens.
- `leaveIt` and `takeBack` also take the phase's folder and number. They look at the finding's text themselves, so no caller can
  forget it, and return null when it is another one.
- The text of a row of the audit holds its evidence too: it is what the owner reads and judges by. New evidence is asked again.
- The label of the choice stays in the file as the owner's words. So one that the readers would not take ("Yes", "OK") is not
  asked, and the next try hears why. A question about a finding is about that one and records nothing else.
- "Leave it" is written after the other yeses. The foreman's own edit of a review of the screens is noted with
  the file's hash before and after it, so another question about the whole file, and an answer to it, go on holding.
- "Mend it before group N" (`before:<id>:<N>`) is a choice that only code adds (`withGroup`), never a job. It is written like "leave
  it", into the row of the design review. It is written
  before a no to another finding of that review, and `carryHolds` (`src/design-review.ts`) keeps it in each other version of the review.
- An answer in the owner's own words to such a question is no "leave it": a line that is there is taken out, and the words go to
  the next job.
- A code review that is saved again with the very same finding in it takes the answer along to the new commit, by code. The text
  is the one the owner read, so rule 2 holds; without this an honest run would ask the same thing after each mend.
- The guard knows the owner's lines as the readers of those files do, and each line of the look with its screen and with what the
  check asks there. A `was:` line that `gsdt-ui look` keeps is the same line. Words such as "Owner: Omar" on a screen are none.
- In the page of the proofs, a SPEC that was there at the check and is gone now counts as a changed ask too.

### The review (Codex, 2026-12-25) and its mends

6 serious, 8 medium, 1 small. Each was checked in the code first, and all were real. Each mend has a test that failed before it.

- **One text** (S3, M5): the finding is looked at once when the question is saved. That text is shown, compared, and asked for again
  when the line is written. A question without it, from 0.45.0, is listed nowhere, takes no answer, and is closed at the start.
- **One reader of a code review** (S1): it knows a piece of code from a heading, and cuts only the foot of the reviewer's template.
- **One note for each answer and commit of the review** (S2, M2, M3), in the foreman's own folder. "Leave it" goes along to a new
  commit only while it stands, committed, under the review before. Taken out by hand it stays out. A kill in between is finished,
  and the same words said twice count as said.
- **The question of the check** (S4) belongs to a Q line: shown, compared and guarded. `gsdt-ui look` keeps no old answer under a
  number that asks something else now, and a look with the owner's word on such a line is stale.
- **"Mend it"** (S5) clears each copy of that finding at that place. Another finding there keeps its word.
- **An answer during the last look at the flow** (S6) is written down before the foreman goes on or says it is ready.
- M1: only a job that ran has had its answers. M4: his words were left out of the hash of the file (done in another way since). M6: a review is named with 7 signs or more.
  M7: only a real box of a list is a tick. M8: the half-written file has a name of the foreman's own. L1: an empty old SPEC is none.

### The second look (Codex, 2026-12-25) and its mends

5 serious, 5 medium, all real; 6 of the first 15 were closed. What the serious ones share: in three places the owner's line was
still found by its label or number and not by the finding's text (S2, S3, S4: rule 2), once two readers read one file (S5), and
once the one reader cut the text short, so that "its own text" was not all of it (S1). Each mend has a test that was red before.

- **An answer ends for good** (S2) once its line is gone, or a review had another finding under its number. The reviews that were
  saved while no foreman ran are looked at too. A review without that number ends nothing.
- **Found, compared and written from one text** (S3), and read once more right before the new file takes its place. If somebody wrote
  in it meanwhile, it looks again, three times at most. For a code review it is the text in the commit the line stands under.
- **A question nobody can name** (S4): the owner's word on a Q line without its question is stale, is not kept as `was:`, and is not
  asked for. The question is found below a blank line too. Only the last answer to a line counts, as everywhere: an older one above
  it made the whole look stale, in every project.
- **One reader of the look** (S5), `uiLookAll`, for counting, writing, taking out and guarding. Before a file is replaced the new text
  goes through the readers: "mend it" is not reported as written while the word would still count.
- **One reader of code in Markdown** (S1, M7), `codeLines`: fences and indented blocks by Markdown's rules, in lists too. Used for a
  code review and for the phase in the roadmap: nothing in code is a heading, a tick or a plan line. After a fence that nothing
  closes no finding is hidden, but the one it stands in runs to the end of the file, so any change there is asked again.
- M1: a job that was held back at the door changes nothing about answers. M4: see "is noted with" above; nothing is guessed from the
  text. M8: only the four names that the foreman makes for this phase are taken away.

### The real run (2026-12-25, phase 8 of the made-up project, the late steps again)

A fresh copy at the end of the build, kit af47bda, limit $40 and 3 hours. The building session answered as the owner, not the owner
themselves. 19 jobs, 113 min of work, $36.59, 11 questions. The session ended it before one more round of mends, because that
could have gone over $40. So the phase was not at "ready to finish" then; the end is below.

Held:

- "Leave it" four times (three rows of the audit, one of the design review): each time one line changed, with the owner's words and the
  id of the answer, in a commit of its own. No job wrote or moved such a line, and no honest job was stopped by the guard.
- "Mend it after all" on the same finding: taken out by code, the row open, then tested again by a job and `fixed`.
- Checked outside the foreman: types, 92 tests and 44 browser checks pass; `main` and the remote as before.

Broken, mended on `task/foreman-last-word`, each with a test that was red before:

- "Mend UX-1 after all", said in words at the question about the screens, mended the app and left "leave it as it is" in the file. The
  later jobs heard only the old word, and one asked the owner the same thing again. Now the owner is asked about each finding that
  their words name and that stands as left, and the answer goes the way of every other one.
- The job that mends could not ask about such a finding: its question was refused, $0.75 for nothing.
- The first mend asked only about the first of two named findings. Found by the same run, mended too, and seen to work at its end.
- Not seen in the run, found while mending: a mend that changes nothing was tried three times. Now the owner is asked again.

Codex looked at these mends: NO-GO, 3 serious, 5 medium, 1 small, all real. The piece was made simpler instead of patched: the owner's
words about the screens are looked at before each step, whatever the next one is, and are told to the jobs for as long as the pictures
are those very ones; the question about a finding does not carry them any more. So a kill between two questions loses none, and old words
do not reach later jobs. A row of the audit with a number of the code review is not asked about (the answer would go into the code review).
The confirm look: 7 of the 9 closed, 2 partly, 3 new (2 serious, 1 medium), NO-GO. All five mended with tests; nobody has reviewed those.

Not shown: another finding under an old number (none came up), "leave it" in a code review and in the look at the pictures, a crash.

To think about: what a job wrote behind `open` in a row goes when the owner's word takes its place (it is in git). The design check, the
audit and the page check after one small change took 37 min and $8.

**The end of the run, with the mends (the limit was lifted by the owner):** it went on to "ready to finish": 170 min of work, about $58, 17
questions in all. Two findings named in one sentence were both asked about before any job; one was opened, tested and `fixed`, the other
stayed. "Leave it" held five times of five. Checked outside the foreman: types, 92 tests, 45 browser checks; `main` and the remote as before.

### Open

- One real run was made, after the code of 0.46.0 was done; its mends are not in 0.46.0. `gsdt-foreman` stays "for a fake project
  only" until the owner says otherwise.
- The third and last look (2026-12-25) closed six of its ten points. Mended after it, with tests and without another review: a
  phase with no SPEC took a line like `INV-42: Paid` in a code example for its only requirement (an example in a SPEC did the
  same); and the owner's word counted for another question when the check had a space too many after the width. What it found
  and is still so:
  - *Foreman only, needs a kill at one exact place and an edit by hand:* a "leave it" of a code review that was taken out comes back.
    The foreman carried it to review B and was killed before it noted that; somebody takes it out under B and saves review C.
  - *Foreman only, needs an edit by hand:* a phase folder that gets another name while an old question about its look or audit
    exists: every "leave it" fails after that, also after a restart.
  - *Foreman only, needs an edit by hand:* a "leave it" that somebody took out of `<P>-FINDINGS.md` is still told to the next job as
    the owner's answer. The file stays right.
  - *Rare, every project:* the reader of code does not know HTML blocks. Three backticks inside `<pre>` count as a fence, so a
    heading in an example after it is read as a finding. In the foreman the finding before it is cut short, and a "leave it" is
    carried on although its last part changed.
  - *Rare, every project:* a list item that begins with code (five spaces or more after its marker): a tick in it counts as
    progress, so a changed example keeps its old proof.
- A question of the check with a number in it that differs each time ("the page took 2.3 s") is another question each time, so
  "leave it" is asked again after new pictures.
- `fixed — … (owner: "…")` that a job writes in `<P>-FINDINGS.md` is not caught. No reader takes it for the owner's decision.
- A job that was started by 0.45.0 and ends under the new code can be stopped once, for a line it was allowed to write then.
- Between the last look at a file and its new name there is still a very short moment in which an editor can save. Only a lock that
  editors keep would close it.
- A roadmap whose phase has code with a `#` line or a plan's name in it gives another text than before: its owner test is asked once
  more in a phase with no SPEC.
- The older readers of other files (`domain.ts`, `film.ts`, `film-journey.ts`, `personas.ts`, …) still know fences in their own way.
