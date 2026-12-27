# Plan: fewer needless questions from the foreman, always with fresh pictures

Design only, 2026-12-27. Nothing here is built. Numbers: two real runs in the fake project, the whole run (18 questions, 2026-12-26) and the late steps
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
| 13 The cursor stays while typing | N | a finding of the review | the agreed requirements say it already |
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

Whole run: 11 R, 3 H, 4 N. Run before it: 9 R, 3 H, 5 N. Together 9 of 35 needless.

## 2. The mends

| Mend | A real question could be lost when … | So | Saves |
|---|---|---|---|
| **A. Same picture, same yes** (faults 14, 18). Keep a hash for each picture, not only one for all. The look judges only pictures that changed; the yes to the screens stays when no picture changed | the page does something else and looks the same; a finding is new on the list | the machine check, the owner test and the audit run as today. A new finding is never covered by the old yes: it is asked by itself | the second look at all screens; of question 17 only a short one about the new line stays. After one line of CSS up to 30 min and $10 (look 19 min, review 10 min); less when many pictures change |
| **B. Checks by hand: later, by itself.** Written as open in the UAT and as a to-do | the owner would have checked now, and a fault is merged | "not checked", never "passed"; each one named in the finish question | 2 questions, one in each run; a wait in the middle of the night |
| **C. The screens come with the requirements.** The question of the requirements says "this phase has screens: yes"; one yes writes both down | the requirements are read wrongly | the line is in the question itself; not clear in the brief or the requirements: asked as today | 1 question, one job ($0.33) |
| **D. No question that an agreed file or a newer answer settles.** A job must name what it looked in; the foreman hands it all earlier answers about that finding, the newest first | a job reads "settled" where it is not | only for the same finding or the same requirement, quoted word for word in the finish question. In doubt: ask | 2 questions (13, 6); parts of 14 |
| **E. Named findings asked together**, in one go with the choice first that the words seem to say | none is lost, each is still asked | no answer by code | no question, but up to 2 waits (9, 15, 16) |
| **F. Fresh pictures** (fault 4): `ui-agree` may use the browser, as `layout` may, and shows each changed screen before and after | the job makes a picture of something not agreed | the words count, the picture is beside them | no question; the yes is about what the owner sees. Costs some minutes |
| **G. Gap plans added by hand** between two runs: when all older plans and the review are the same, the answers to the review stay | the new plan holds something the owner never saw | only plans marked `gap_closure: true`; named in the finish question | one job (2 min, $1.67) and its questions; in neither run |

Not taken in:

- Question 11: "mend all" by itself. The owner did decline one of the findings, so a real no would be lost. Better: list only what a person can notice.
- Of [what is open for "leave it"](plan-foreman-leave-it.md#open), only one point makes needless questions: a number that differs each time ("2.3 s") makes
  another question. Hiding the number could hide that it got worse: it stays. The others need a kill or an edit by hand, or ask nothing.
- The audit that ran again after 4 changed lines (22 min, $5.33): it tries what the page does, and code had changed. It stays.

Known and left, from building A, B, C and F:

- Pictures are compared byte for byte. A screen that shows a time, and an owner test whose words changed, bring the whole question back.
- The visual review has no fixed form. A line that names a blocker or something critical counts as serious; a serious thing said in other words does not reopen the yes.
- A check for a person that got another name is said to be gone: one line too many before the merge, never one too few.
- A `gsdt-finish` run by hand says only how many things are not tested. The names stand on the proof page (`gsdt-list <N>`).
- What a job is told (B, C, F) was tried with stand-ins only.

## 3. The three that give the most

1. **A**, the only one that also saves much time, and it ends "the same yes twice".
2. **B**, a needless question in both runs, and the smallest to build.
3. **D**, two questions, and it stops a job from taking an older answer for the newest. It has the highest risk of the three, so it comes last.

C is next: small, one question. F saves nothing, but the owner says yes to what they see; it fits with A, which touches the same pictures.
With A, B, C and D, 5 of the 9 needless ones go, 17 becomes a short one, and 9, 15 and 16 stay, asked together with E. This is counted on paper from two runs, not tried.
