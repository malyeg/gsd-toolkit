# Plan: fewer needless questions from the foreman, always with fresh pictures

2026-12-27. Built, not tried in a real run: mends A, B, C and F (part 1), and part 2 (section 4). Of section 5 only the small first step is built. Numbers: two real runs in the fake project, the whole run (18 questions, 2026-12-26) and the late steps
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

Known and left, from building A, B, C and F:

- Pictures are compared byte for byte. A screen that shows a time, and an owner test whose words changed, bring the whole question back.
- The visual review has no fixed form. A line that names a blocker or something critical counts as serious; a serious thing said in other words does not reopen the yes.
- A check for a person that got another name is said to be gone: one line too many before the merge, never one too few.
- A `gsdt-finish` run by hand says only how many things are not tested. The names stand on the proof page (`gsdt-list <N>`).
- What a job is told (B, C, F) was tried with stand-ins only.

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

### What is built

**The level.** The job of `approve` writes five lines into the requirements sheet, above `## Your answers`, each once, each exactly `<name>: no — <why>` or
`<name>: yes — <the words that say so>`. The names: `Payments`, `Sign-in or rights`, `Private data`, `Deleting or moving stored data`, `Messages to real people`.
Code reads them (`src/foreman-level.ts`): all five there, once, `no` with a reason is **brave**. A `yes`, a missing, double or other line (any other line there that
names a class followed by `yes` or `no`), or the words
"important", "careful" or "critical" in your answers on the sheet is **careful**. A list of words in code instead of the five lines does not work: tried on the
five phases of the fake project with a sheet, it calls all five careful, the tip calculator too ("payment").
A reason that begins with "but", "yes", "not sure", "unsure" or "maybe" is no clear no: careful. Whether a reason is true, code cannot see: when the level is brave, the question shows the five lines.
Requirements that changed after the yes make a brave phase careful, because the five lines were written before; you can still choose brave there. A review that code cannot read is always asked.

The question of the requirements shows the level and why: 1 Yes, 2 "Yes, but" the other level, 3 Stop here. `gsdt-reqs approve` writes `level: brave|careful — why`
and `known: <the yes lines>` into `<P>-SPEC-APPROVAL.md` (`--level` only for your own choice). That file is the owner's: a job that writes it is stopped. No
`level:` line is careful.

**Up later, never down by itself.** A brave phase becomes careful when a file that a plan names (`files_modified`, `files_deleted`), or that changed since the
phase began, is of a class that was not `yes` at your yes; `.planning/` does not count. It is kept in the foreman's state folder (`careful.json`) and said once.
The list, short on purpose:

| Class | Paths (no case) |
|---|---|
| Deleting or moving stored data | a folder `migration`, `migrations`, `migrate`, `prisma`, `drizzle` or `alembic`; `*.sql`; a file `schema.*` or `migration(s).*`; a file name that ends in the word `db` or `database`; `store.*` under a folder `server` |
| Payments | a word `payment(s)`, `billing`, `checkout`, `stripe`, `paypal` in the path |
| Sign-in or rights | a word `auth`, `login`, `logout`, `signin`, `sign-in`, `signup`, `session(s)`, `password(s)`, `permission(s)`, `role(s)`, `rbac` |

A word ends at `/ . _ -` or at a capital (`LoginForm` is login). Private data and messages to real people have no path: only the sheet says them.

**One yes at the end** (both levels). When the job of `ui-agree` after the build asks one question, advises a choice that is a plain "Yes" (or "Agreed") to it,
nothing else is open, and `ui-approve` is the very next step (`gsdt-flow-next --all`) with all pictures, both are one question: the job's words whole (its other choices named) and the pictures with
what was put off. 1 "Yes to both" writes `screens_agreed`, then `screens_approved`, each with its commit; 2 "Yes to the words only"; 3 Stop here. Own words write
neither: a `mend` job gets them with both parts, and both are asked again. Else both are asked as before.

**Routine findings** (brave only). The job of `prepare` asks one question for each finding and gives a verdict for each: `real`, `partly` or `wrong`, a reason,
`adds` (the mend adds what nobody asked for), `changes` (what was agreed, a screen or words on one, money, deleting data, law or privacy), `sure`. Code decides:

| Verdict | What happens |
|---|---|
| none, not whole, `sure` false, or `changes` | asked, as in careful |
| `wrong` | skipped, listed with the reason |
| `real` or `partly`, nothing added | mended without asking |
| `real` and adds | asked |
| `partly` and adds, the reviewer called it `MEDIUM` or `LOW` | put to the end, listed |
| `partly` and adds, `BLOCKER`, `CRITICAL`, `HIGH` or no severity | asked: after the build it costs far more. The severity is read by code from the finding, never from the job |

Also asked: a finding whose question does not offer what the foreman would do (the recommended choice mends; for skip and put off, a choice leaves it out), and
all of them when only a question about no finding would be left. The planner gets the settled ones as the foreman's (`gsdt-plan --foreman…`, or a part of its own
in the job's prompt). Your words about no finding take back none of it: they reach the planner by themselves (`--said`). A settled point counts as applied only
when a replan ran with it and changed something; a phase that turns careful before that asks about all findings, also answered ones. In `<P>-FINDINGS.md` they read `(foreman, brave: …)` or `wrong — foreman, brave: …`, never `owner:`. One put to the end gets no line: it
is not answered, so the proof and the finish question name it.

Why a mend that adds waits: the two findings that owners declined in the older runs were both "partly real", and both mends added something extra.

A finding about sign-in does not make a phase careful by itself. Each of the three reviews had one, and each mend only kept what the owner had agreed.

**Asked in every level:** the yeses (requirements, screens, a repair round, a failed owner test, the merge), and money, privacy, deleting data, new screens, what
is in or out.

**The list and the way back.** What the foreman settled is in its state folder (`decided/`: what, the rule, why, the question as it would have been asked). The
finish question lists each (where `gsdt-plan` answered a mend with "wrong", in the plan's words), with a third choice "Something here is wrong". It merges nothing: each point is asked as a question of its own. An answer that is what was
done takes the point off the list; any other goes to a `mend` job, the code changes, the checks that depend on it run again, and the finish is asked for the new
commit. No review runs again here: the question names the files that changed after the code review and after the security check. A job that changes nothing leaves the point on the list with your words. Own words at the finish mean what they meant.

**What it gives.** Measured: the 52 saved questions through the real functions, the verdicts "real" and "partly real" taken from the saved questions.

| | Questions | Stops (asked at one moment) |
|---|---|---|
| Asked then | 52 | 48 |
| Without what part 1 takes away (5, by their kind: checks by hand, "has it screens?") | 47 | 43 |
| **Careful**, now: three times the words and the pictures become one question | **44** | **40** |
| **Brave**, now, if every phase were brave | **41 to 43** | **39 to 40** |

So brave saves little: 1 to 3 questions more than careful, and at most one stop. Two of the three plan reviews had another question at the same moment (privacy, a clash
of two agreed texts, a wait nobody had agreed), and that one stays. 41 or 43 hangs on how strictly the job reads "adds something nobody asked for". Of the 26 findings in those
three questions 8 were partly real. Read loosely 2 of them add something, both `LOW` or `MEDIUM`; read strictly 5, and 2 of those were called `HIGH`, so they are asked at once.
The two findings that were declined are put to the end in both readings. The run that moved stored data is careful by its paths too: then it is 42 to 44.

What is still asked, of the 44: **13 times a yes to screens** (6 before the build, 7 built ones), **12 times a late find about the screens** (mend it or leave it, the date in the file
name), 7 new product rules and choices, 6 at the plan review, 2 requirements, 2 stuck jobs, 1 name in a check, 1 merge. The first two groups are more than half. They come one after the
other because each late mend opens the yes again: gathering the late wishes first and checking once would save more than any more bravery. Not taken into the count: three yeses
of the whole run (8, 9, 10) that another mend already joins into one after the replan.

One made-up phase for each line (card payment, a second owner, phone numbers, joining two groups, a reminder by mail) is careful for that reason, and one with five times "no" is brave.

**Not proven:**

- Whether a real job writes the five lines and the verdicts honestly: tried with stand-ins only. No whole run had a level yet.
- The count takes for the joined question that the pictures were ready at that moment, as they were asked for a minute later.
- The code a `mend` wrote after "Something here is wrong" is seen by no code review and no security check; you only read which files those are. That a job changed
  something is no proof that it did what you said.
- Known and left: a yes to both screens questions, given after somebody took a report away by hand, is still written down; the missing step runs after it.
- Known and left: a fault that the planner itself had left open, which the foreman wants mended and the planner then calls wrong, is still listed as mended.
- Known and left: a replan that was killed before it started, and whose plans were then replaced by hand, can stand on the finish list as done.
- A yes under another name ("Sign-in: yes", "Money: yes"), or under `## Your answers`, is not counted. A list over several lines in brackets in a plan's `files_modified` is not read.
- In a phase planned in groups, a whole part of the review that the foreman had mended gets no line in `<P>-FINDINGS.md`.
- The paths are only the second net under the five lines. They miss stored data, payments or sign-in kept in files with other names; they are not made longer for that.

## 5. Late wishes: gather, mend once, check once

Design (2026-12-27). Built is only the small first step, at the end of this section; the rest is decided after a real run. Step 1c of the [roadmap](ROADMAP.md). A second reader looked at the first draft; its points are in, and nobody has read this version again. It starts at the first look at the built screens.

**Why.** Each late find is asked by the job that saw it, mended alone and checked alone, and each mend makes the pictures old. In the run of the late steps the owner said "not yet"
three times. From the first one to the yes 21 jobs ran: 120 minutes, $38. Not all of that is waste: the wishes had to be built and checked once.

**How it goes**

1. **Look first, ask later.** All checks that can run do so, before anything is changed. New is a third state beside "passed" and "failed": *looked at, waits for the owner*. It lets the next check
   run, but never a yes or a merge. When a check cannot run without an answer, everything gathered so far is asked then. Asked at once: money, privacy, lost data.
2. **One question with everything:** the pictures, the changed words, and each find with its own "mend" or "leave", known by its report, number and text. Finds that contradict each other stand together.
   The yes to the screens is a choice of its own: to leave every find is not yet a yes. Your newest answer replaces the older one everywhere, so nobody asks which one holds.
3. **One mend** gets all of it. Where the agreed words say how it must be, a fault in it is repaired without a question; a new choice (dots or dashes in the date) is always yours.
   A wish that changes the requirements does not go to the mend: it is asked as that, and goes through the requirements or becomes a to-do. The limit of today stays: after two repair rounds you are asked.
4. **One check of what the mend can have changed** (below).
5. **The last yes:** each changed screen before and after, changed behaviour in words also when the picture is the same, what was left, and what is new. "Not yet" starts another round: your choice, never a job's.

**What is checked again after the mend**

| | Careful | Brave |
|---|---|---|
| Tests, machine check of all pages, owner test | whole | whole |
| The look | the pictures that differ (built) | the same |
| Audit and walk | whole | each mended find and the jobs it touches; when nobody can say which, whole. What was left out is named before the merge |
| Code review, security | one look over everything changed since each last review (roadmap 4b), after the last change | the same |

The level is read again after the mend; when it went up, the careful column holds. A new find after the mend never starts a round by itself.

**The 25 saved questions, one by one**

| | Then | With this |
|---|---|---|
| Run 4: 9, 15, 16 "which find do you mean, what holds now?" | 3 | go: the newest answer replaces the old one |
| Run 4: 14, "not yet" only because the list was old | 1 | goes when the job that asked at 8 marks the choice that leaves UX-5 (`leave:UX-5`); else it stays |
| Run 4: 11, one more repair round | 1 | goes only when one round is enough |
| Finds with a real choice: run 2: 3, 4. Run 4: 1, 4, 5, 8, 10, 12 | 8, in 7 stops | all stay. How many stops is not proven: four of them (4, 5, 10, 12) were seen only after the first mend |
| Built screens: run 2: 7. Run 4: 3, 7, 17. Run 7: 16 | 5 | stay. At 3 and 7 the owner changed their mind about a find; that must stay possible |
| Built screens: run 7: 17 | 1 | short already ("same picture, same yes", part 1): only its new line is asked, and it is about shared money |
| Before the build: run 3: 7. Run 7: 7, 8, 9, 10, 14 | 6 | not touched. An earlier mend (one yes after the replan) may join some of run 7; not counted |

**So 3 to 5 of the 25 go**; of all 52 a careful phase then asks 39 to 41, not 44. "Same picture, same yes" takes none of the 13 yeses to screens away whole and makes one short.
The bigger gain is time: fewer rounds of checks. How much is not measured; it needs one real run.

**What it can cost**

- You hear of a find later, and a wish that turns a screen around is built on finished checks.
- Brave: the short audit misses what only a whole one sees. In run 4 the later audits found three things (UX-5, UX-6, UX-34) that the first had not; you later wanted one of them.
- The third state touches the gates of the screens, the most sensitive part of the toolkit. This is the larger part of the work.

**A small first step with most of the counted gain:** the question about the built screens gives each find that was left its own choice "mend it after all", so that code need not read it out of
your words; and an answer given later, in whatever step, takes the old "leave it" off the list. That is 9, 15 and 16, and 14 when the job marks its choice; it touches no gate. The third state, the one mend and the one check can follow.

### The small first step, built 2026-12-27 (released in 0.48.0, not tried in a real run)

- The question about the built screens, also when it is joined with the changed words, has a choice "Mend UX-5 after all" for each finding that was left. The choice
  holds the report, the number and the text. Code takes the old word out of the report at once; when the text is another one by then, nothing is written and you are asked anew.
- It is no yes and is never written as one. It goes to the mend and to a new question, as "not yet" does.
- One answer takes one choice. When others are still left, one short question comes before any job: "is another one to be mended too?", with "No, that is all".
  So a pick costs one question more while others are left, and none when it was the only one.
- The newest answer about a finding counts, from the screens or from a job's own question: on the list, in the report, and in what the jobs are told. "Leave it" said after
  "mend it" stands again, and the screens are asked about anew, with no job.
- "Mend it after all" always leads to the mend, as a choice here, at "what holds now?" or at a job's own question about a finding of the screens, also when another report
  changed before the work started. The limits on repeated tries hold there too.
- Your own words go to a mend in the same way, also when a report changed or another sheet was made since: the job gets them as you said them, with the question they
  answered and one sentence that says so. They are never a yes, and only a mend that ended well, your answer to a newer question about the screens, or your later
  yes or waiver by hand (`gsdt-ui approve`) ends them. What you want mended about one finding stays, with either yes, while that finding is open.
- A job is told to mark the choice that leaves a finding (`leave:UX-5`); only then does its answer take the old word off. A question that names a left finding and
  marks nothing is asked as it is, with one line: "UX-5 stays left; to have it mended, use its choice at the question about the screens".
- The proof page and the question before the merge do not name findings of the screens that were left; that is as before.

**Not built:** the state "waits for the owner", one mend for all, one check for all. And your own words are still not understood by code: when they name a left finding, you
are asked what holds, unless a newer answer has settled it.

**Run 4, counted again** (17 questions, by reading, not by a run): 9, 15 and 16 go when the choices are used, 14 only when the job at 8 marks its choice. New ones can come: one at 7
("what holds now?" or "another one too?"), and one at 14 when it stays, because others are still left there. So 4 fewer at best, 1 fewer at worst.

16 ("UX-34 is fine as it is", in your words) goes away only because the list is right and the choices are there; the same
words would be asked about again.

**Open:**

- A mend that changed something but left the row of the finding open: the next question about the screens does not name that finding.

### To measure in the next real run, to decide on the big part

Count from the first "not yet" at the built screens (own words or "mend it after all") to the yes:

- the jobs, their minutes and their dollars, from the table that `gsdt-foreman` prints at its end (run 4: 21 jobs, 120 minutes, $38);
- how many questions stand between, and of these how many are "is another one to be mended too?" and "what holds now?";
- how many of the jobs only checked again what an earlier one had checked, and how many finds came up only after the first mend.

Few jobs between them: the big part is not worth its risk at the gates. Again a long row of mend, check, mend, check: it is.

## After run 8 (2026-12-30): 14 of 37 questions were needless

The saved verdicts of its plan review show why nine findings were asked: "changes what was agreed" was true for all that touched a
sentence or a rule, also when the job itself advised to change nothing. So, only while the phase is brave and only for medium and low findings:
- The job says whose a finding is (`owner`): product, money, privacy, law, data or rights = asked, whatever else it says. `none` = technical.
  A verdict without it is judged by the rules above, as before.
- `none`, sure, and the job recommends to leave it: it **stays as agreed** (`keep`), and is listed before the merge.
- `none`, the mend adds and changes nothing, but the job could not try whether it is real: mended.
- `none`, and the mend only makes a sentence true (`corrects`): mended. A new sentence is asked.
- `security`: may be mended without a question. To leave it open, put it off or call it wrong is always asked. A finding whose own words
  are about security (token, password, injection …) counts as one, also when the job says `none`.
- Findings with one cause (`same`) are one question, and one answer goes to all of them. The question shows what each of them asks. Only
  with the same `owner`, never a finding under a less serious one, not in a circle, and not when another way is recommended for one.

At every level: "one more round of mending?" is not asked when the owner left each finding beside it as it is and nothing else is open.
