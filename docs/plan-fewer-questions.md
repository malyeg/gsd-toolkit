# Plan: fewer needless questions from the foreman, always with fresh pictures

2026-12-27. Built, not tried in a real run: mends A, B, C and F (part 1). Section 4 is the design of part 2, not built. Numbers: two real runs in the fake project, the whole run (18 questions, 2026-12-26) and the late steps
before it (17 questions, 2026-12-25). The building session gave all answers, not the owner, and it judged "needless" itself.

**The rule that comes first:** product, money, privacy, screens and scope stay with the owner. The foreman answers by itself only what is in a file the
owner said yes to, or where the answer leaves the thing open. Each such answer is named in the finish question ("I answered for you: …"), so
nothing goes to the base branch before the owner saw it.

## 1. The questions

R = real, H = half, N = needless.

| Whole run | | Why asked | What could have answered it |
|---|---|---|---|
| 1, 2, 3 Three rules about equal names | R | new product rules | nobody |
| 4 Yes to the requirements | R | planned | nobody |
| 5 Has the phase screens? | N | a job may not write it | the brief and the requirements of question 4 say it |
| 6 Which way to the screen | R | a choice with two pictures | nobody |
| 7 Yes to the screens | R | planned; no fresh picture | nobody |
| 8 Yes to a screen the plan changed | H | the plan added rare cases; the yes was thrown away | mended: asked once, after review and replan |
| 9, 10 The same, two more times | R | jobs had added what nobody wanted | mended the same way |
| 11 Mend 11 holes of the review | H | one "yes to all"; four of them only a builder can judge | the standing rule "mend real findings"; the owner did decline one |
| 12 Another person signs in | R | privacy | nobody |
| 13 The cursor stays while typing | R | two agreed texts clash: phase 8 moves the cursor, phase 9 keeps it | nobody. First judged needless: that was wrong |
| 14 Five changes after the replan | H | three of them were answered at 11 to 13 | the earlier answers; two were new |
| 15 Two checks by hand: now or later? | N | no screen reader, no Safari | "later, and it stays open" |
| 16 Yes to the built screens | R | planned | nobody |
| 17 The same again | N | code changed after the yes, no picture did | question 16; one old problem was new on the list |
| 18 Merge? | R | planned | nobody |

| Run before it | | Why asked | What could have answered it |
|---|---|---|---|
| 1, 4, 5, 12 Four findings: mend or leave? | R | they change what a person sees | nobody |
| 2 Three checks by hand: now or later? | N | no spreadsheet program | as 15 above |
| 3, 7, 14, 17 Yes to the built screens | R | the owner had said "not yet" three times | nobody: no yes was given yet |
| 6 Keep the list that updates? | N | a job read an older answer | the newer answer, at 3 |
| 8 The date in the file name, once more | R | the owner wanted to be asked | nobody |
| 9, 15, 16 Mend it or leave it? | N | the owner's words name a finding, code cannot tell which they mean | the words themselves, read by a person |
| 10, 11 Dots in the date; one more repair round | H | follow from the owner's own wish | partly that wish |
| 13 Yes to the changed words of the screens | H | the owner had ordered the date; how it is shown was new | partly that order |

Whole run: 12 R, 3 H, 3 N. Run before it: 9 R, 3 H, 5 N. Together 8 of 35 needless.

## 2. The mends

| Mend | A real question could be lost when … | So | Saves |
|---|---|---|---|
| **A. Same picture, same yes** (faults 14, 18). Keep a hash for each picture, not only one for all. The look judges only pictures that changed; the yes to the screens stays when no picture changed | the page does something else and looks the same; a finding is new on the list | the machine check, the owner test and the audit run as today. A new finding is never covered by the old yes: it is asked by itself | the second look at all screens; of question 17 only a short one about the new line stays. After one line of CSS up to 30 min and $10 (look 19 min, review 10 min); less when many pictures change |
| **B. Checks by hand: later, by itself.** Written as open in the UAT and as a to-do | the owner would have checked now, and a fault is merged | "not checked", never "passed"; each one named in the finish question | 2 questions, one in each run; a wait in the middle of the night |
| **C. The screens come with the requirements.** The question of the requirements says "this phase has screens: yes"; one yes writes both down | the requirements are read wrongly | the line is in the question itself; not clear in the brief or the requirements: asked as today | 1 question, one job ($0.33) |
| **D. No question that an agreed file or a newer answer settles.** A job must name what it looked in; the foreman hands it all earlier answers about that finding, the newest first | a job reads "settled" where it is not | only for the same finding or the same requirement, quoted word for word in the finish question. In doubt: ask | on paper 1 question (6) and parts of 14; see section 4: not built |
| **E. Named findings asked together**, in one go with the choice first that the words seem to say | none is lost, each is still asked | no answer by code | no question, but up to 2 waits (9, 15, 16) |
| **F. Fresh pictures** (fault 4): `ui-agree` may use the browser, as `layout` may, and shows each changed screen before and after | the job makes a picture of something not agreed | the words count, the picture is beside them | no question; the yes is about what the owner sees. Costs some minutes |
| **G. Gap plans added by hand** between two runs: when all older plans and the review are the same, the answers to the review stay | the new plan holds something the owner never saw | only plans marked `gap_closure: true`; named in the finish question | one job (2 min, $1.67) and its questions; in neither run |

Not taken in:

- Question 11: "mend all" by itself. The owner did decline one of the findings, so a real no would be lost. Better: list only what a person can notice.
- Of [what is open for "leave it"](plan-foreman-leave-it.md#open), only one point makes needless questions: a number that differs each time ("2.3 s") makes
  another question. Hiding the number could hide that it got worse: it stays. The others need a kill or an edit by hand, or ask nothing.
- The audit that ran again after 4 changed lines (22 min, $5.33): it tries what the page does, and code had changed. It stays.

## 3. Part 1: what is built

A, B, C and F. Of the 8 needless questions 3 go (5, 15, 2), 17 becomes a short one, and 6, 9, 15 and 16 of the run before stay. Counted on paper; for 17 also
on the saved pictures of the run: none of 180 differed, one line was new.

## 4. Part 2: brave or careful

The owner's choice (2026-12-27): the foreman is braver, but careful when a phase is very important or the AI is not sure.

Looked at first: all 52 saved questions of four runs in the fake project (the 35 above, and 17 of two older runs).

**What the first idea (D, an agreed file or an older answer settles a question) would do: nothing.** Under its own strict rules (same finding, words found in
the file, one reading, an answer that still fits its screens) it skips 0 of the 35. Question 13 looked settled by a quote, and the quote was right, word for word, but another
agreed text said the opposite. Code can check where words stand, not what they mean. So D is left out, until a run shows a question that it would catch.

**What came again and again instead:**

| Mend | Seen | A real question could be lost when … | So |
|---|---|---|---|
| **H. One yes at the end.** After the build, "are the changed words of the screens right?" goes into "are the built screens right?" | 3 times (6 and 13 above, one in an older run), each about a minute before the other | none is skipped: the changes are listed in the question with the pictures | every level. One yes writes both down; a no in words goes to the mend, as today. Before the build nothing changes |
| **I. The review's routine findings are mended without asking** | 3 times, once in each run with a plan review (11 above) | the owner would have declined one: 1 of 11 and 1 of 7 were declined, both as not worth it | brave only, and always towards mending: a finding is never left out without the owner. Asked as today: a mend that changes what was agreed, adds a screen or words on one, costs money or deletes data, and what the job is not sure of |

**The level.** `level: brave` or `level: careful` in `<P>-SPEC-APPROVAL.md`, written by code with the yes to the requirements. No line there: careful.

- The requirements sheet has five fixed lines, each `no`, or `yes` with the words that say so: payments; sign-in or rights; private data; deleting or moving stored data; messages to real
  people. One `yes`, a missing line, or "important" in the owner's words: careful. All five `no`: brave.
- A list of words in code instead does not work: tried on the five phases of the fake project with a sheet, it calls all five careful, the tip calculator too ("payment").
- The question of the requirements shows the level and why. A third choice says yes with the other level. No question of its own.
- Up later, never down: when the code changes, deletes or moves stored data (the reader of the proof page finds it), code writes `careful` with the reason. Down only by the owner.
- A finding about sign-in does not make a phase careful by itself. Each of the three reviews had one, and each mend only kept what the owner had agreed. With such a rule every
  phase would end up careful.

**In every level asked, always:** the yeses (requirements, screens, a repair round, a failed owner test, the merge), and money, privacy, deleting data, new screens, what is in or out.

**Before the merge** the finish question lists each thing the foreman decided itself: the finding, what it did, and why. A third choice, "Something here is wrong": the foreman then asks
that question as it would have been asked; the answer goes to a mend, and the checks run again, as after a "no" to the screens. Nothing is merged before a new yes.

**What it gives:**

| | Careful | Brave |
|---|---|---|
| Of the 35 | H: 6 goes, 13 joins the pictures | the same, and 11 when that phase were brave |
| Of all 52 | 3 | 6 |

Phase 9 (the whole run) moves stored data, so it would be careful and 11 would still be asked. For the phases of the older runs the level is not known: no job has written the five lines yet.
No real question of the 52 is skipped in either level. H and I each save one stop in a run; I saves the one in the middle of the night, between the review and the build.

**Proof before it is called done:** the 52 saved questions replayed through the code, each in both levels: which are asked, joined or skipped; each of the five lines `yes`, missing and
unclear; a kill at each place; "something here is wrong" to the end. What the replay cannot show: whether a job writes the five lines honestly. That needs a real run.
