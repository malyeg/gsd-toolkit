# Build plan: the owner's "leave it" is written by code

Status: **built** on `task/foreman-leave-it` (2026-12-25), with stub tests only. Not reviewed, not merged, not tried in a real
run. What was built, what differs from this plan and what is open: at the end. Why: the known faults of
0.45.0 at the end of [plan-foreman-part2.md](plan-foreman-part2.md). Until this is done and reviewed, `gsdt-foreman` stays
"for a fake project only".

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
- "Leave it" is written after the other yeses, and waits while another question about the whole file is open: it would change the
  file which the owner has just read for that question.
- An answer in the owner's own words to such a question is no "leave it": a line that is there is taken out, and the words go to
  the next job.
- A code review that is saved again with the very same finding in it takes the answer along to the new commit, by code. The text
  is the one the owner read, so rule 2 holds; without this an honest run would ask the same thing after each mend.
- The guard knows the owner's lines as the readers of those files do, and each line of the look with its screen. A `was:` line
  that `gsdt-ui look` keeps is the same line. Words such as "Owner: Omar" on a screen are none.
- In the page of the proofs, a SPEC that was there at the check and is gone now counts as a changed ask too.

### Open

- Nobody has reviewed it, and no real run was made. Until both, `gsdt-foreman` stays "for a fake project only".
- `fixed — … (owner: "…")` that a job writes in `<P>-FINDINGS.md` is not caught. No reader takes it for the owner's decision.
- A job that was started by 0.45.0 and ends under the new code can be stopped once, for a line it was allowed to write then.
- A question that 0.45.0 saved about a finding does not hold the finding's text: it is closed and asked anew.
