# Plan: a small plan for a small phase

2026-12-25. For `gsdt-plan` ([three readers](plan-planner-readers.md)). [Roadmap](ROADMAP.md) number 3, step 3a.
The replan is done, in 0.46.0. The first plan is open.

## The cause, from the records

"Rename a group" (71 ids to prove, a made-up project): the plan $8.32 and 19 minutes, the
replan $8.87 and 17 minutes, the file 13,578 and then 17,634 words.

| Step | Plan | Replan |
|---|---|---|
| The planner studies the code and writes | $2.30 | $2.18 |
| Three readers, first look | $3.32 | $4.00 |
| The planner answers | $0.87 | $1.05 |
| The readers, second look | $1.16 | $1.13 |
| The planner answers again | $0.66 | $0.51 |

- The price is mostly fixed: with three readers a phase of 28 ids cost $7.01, one of 71 ids
  $8.32.
- The planner and each reader load the same files into an empty session (91k to 139k tokens
  each). Writing the cache is half of the bill.
- A replan was a new plan: all read again, all written again, all checked again.
- About 4,200 words of the file were added by code, mostly the same text a second time.

## What stands now

(After 0.48.0 the three readers of a first plan share a start too: for them the next words no longer hold, only for the planner's own questions.)
**A replan is cheap. A first plan goes the way of 0.45.0**: the same prompts, forms, flags,
efforts and second look, word for word. A test holds that against what the code of 0.45.0 sent
(`tests/golden/p21-planner/`). The cheaper first plan lost cases (below) and is out; the
branch's history has it.

For every plan:

- **The file says each fact once.** Proofs get ids (`P1`), the hard cases point at them, the
  texts of the spec are named by their ids. So the readers of a first plan see the same facts in
  another layout than in 0.45.0. The free checks lost nothing (below).

For a replan of a plan that is kept as data (`.git/gsdt-plan/`, with the hash of its files):

1. **The planner changes that plan** and sends the changed words and entries, never a whole
   task. Words that are not there, or are there twice, go back as a problem: no guess. A task
   that nobody named must come out as it went in, or the run fails.
2. **The three readers get what changed**, the tasks that use it, and the paths of the rest.
3. **They share one start**: the agreement and the named code stand in a system file. The
   reader of tests starts at the first sign of the one of promises, or after a minute. Only
   tracked files, no links, no names of secrets.
4. **The second look**: the readers whose findings changed a task (whatever they called them),
   always the one of the rules, and the one of the promises (privacy, access) whenever a changed
   task has risk in it, whoever raised the finding.
5. **At most five findings with no high one are answered at low effort**; an answer that fails
   the checks is tried again at the normal one.

Files or kept data changed by hand, an agreement (spec, screens, decisions) that says something
else now, a plan of 0.45.0 or before, or another clone: nothing is kept, the whole
plan is made again the old way, and the output says so.

**Run for real (2026-12-25, the code of af47bda):** the same replan, from start to end: $5.73 and
9 minutes, 4 findings and then 1, no failed check. All 71 ids are still proved, no hard case is
gone, all 8 review findings have their answer and the declined one stayed declined. The rules
for "good" were written before the run. **One was missed:** "no new high fault, by a blind reader
(Codex)".

- The fault: a late, older answer can put an old name back in the title after a newer one was
  saved, when a save without a change came between and the next question to the server fails.
  Rare, but real. The original plan had a condition against it.
- It came in with the planner's **last** answer, which nobody looks at any more. That is so in
  a plan made the old way too.
- Held against the replan of the old way ($8.87), blind, twice, with the order swapped: the
  cheap one won narrowly both times. The old one had one high fault in one count and two in the
  other. Against the cheap one of $4.83 it lost narrowly.

## The look at the planner's last answer (2026-12-25, in 0.47.0)

No change gets into the plan files that no reader has seen, in a first plan and in a replan.

1. When the last answer changed the plan, **one fresh reader** (the planner's model) looks at that
   change only. It gets the old words beside the new ones, the findings that called for them with
   their answers, the paths of the agreement, and the plan as it is now.
2. Its form makes it first write what the old words held and which words still carry it, then what
   it found: `dropped` (a condition is gone), `fault` (something goes wrong that did not before),
   `open` (the finding is not closed), `small`. The first three are serious, however rare the
   case is. The kind decides, not a word like "low": the readers called every finding of the real
   run low.
3. Nothing serious: done. Else **one mend, and one look at the mend** in the reader's own session.
   Never more: at most two looks and one mend. A mend that fails the checks goes back as every
   answer does.
4. Still serious: the plans are written and committed, the output says **NOT ready to build**, the
   record says `planned-not-ready`, and the first plan file has a part "Open: not ready to build".
   - `gsdt-flow-next` says `step=replan` while that part is there (`planOpen`), and the guard's
     `flow = strict` holds the build.
   - After `--replan`: exit 3, which meant "written, but the step is still open" before too.
   - After a first plan: exit 0. The review is next in any case; the replan after it gets what is
     open together with the review's findings, also when the review found nothing.
   - The next `--replan` is about what is open alone when the review is folded in already. The
     planner's own "not real" does not close it: the last reader looks at the reason. The owner's
     no (`--decline`) does.
5. A last answer that changed nothing costs nothing.
6. A look that is cut, cannot be read or compared nothing is asked for once more. Then the run
   fails and nothing is written, as with every other reader. The plan is in the run record.
7. The questions of a first plan are those of 0.45.0, word for word; the new ones come after them.

What is open has a number above 100 (F104) and keeps it: the owner's old "no" to F4 of the review
never lands on another fault. A review counts as folded in only when the ledger of a plan names its
commit. A review that is not folded in yet is never dropped for what is open.

Found on the way: the older looks are not told everything. A new order, one of two equal entries,
and in a first plan the truths and links of a plan that an answer added are left out
(`changeHidden`). Then the last reader gets all that changed since the last plan that was told whole.

Codex looked at it (9 findings, 6 of them high, all real). Its confirm look closed 4 of them, called
5 partly closed and named 5 new bugs in the mends (4 high, all in rare corners). Those are mended
with tests; nobody outside has looked at that last step.

Not done: `gsdt-foreman` after exit 3 still holds the owner's answers to the review. They cannot
close what is open any more (the numbers differ), but it does not show the open faults by itself yet.

**Tried for real (2026-12-25, $0.66, 79 seconds):** one look at the last answer of the $5.73 replan
above, whose state was kept. The rule, written before: it must name the known fault as serious. It
did, as its only finding, with the same case that the blind reader (Codex) had found, a mend and a
test for it. One run of one look: the mend and the second look have run with stub tests only.

## Review by Codex (27 findings, one confirm look)

The confirm look closed 9 of them, called 16 partly closed and 2 open, and named 7 new small
bugs in the fixes. Those 7 are fixed with 1 and 3; nobody outside has looked at that last step.

What stays open:

- 7, older than this change: a full disk while the plans are written can stop the undo half way.
- 6: two planners at once in one worktree are not queued. The second one refuses to write when
  the plan files or the review changed; a small gap between that check and the writing stays.
- 4: a task sent again whole can still lose one of two proofs with the same name.
- 8: files are kept out by name. A secret inside an ordinary tracked file is sent, as a reader
  could open it anyway.
- 10: after a failure the readers are stopped, but not waited for.
- 14, 15, 16: a double quote is a single one in the header (the exact words stand below); an
  edge backstop has no id there; a proof name used in two plans stays ambiguous.
- 19, 20: a task that waited for a removed one is not marked; threats in another order make a
  second look without words.
- 22: an answer with no lists at all passes the reader's check here; Claude's own form check
  should stop it.
- 2, 24, 25, 27: saved data made to fit on purpose; the facts inside a plan file are held by other
  tests than the comparison with 0.45.0; the test with the real gsd-core needs its folder; the
  help does not say that a replan may need fewer looks.

## What we learned

- **The care is lost mostly in the answers, not in the first draft.** The old plan went from
  11.75 to 13.5 points through its findings, the cheap one from 10 to 8.5. The strongest suspect
  is low effort for 13 findings; it is not proven.
- **Chance is large.** Two drafts made in the same way were 1.25 points of 20 apart. One plan
  against one plan proves little.
- **Word limits were not shown to be the cause.** A draft without them scored the same 10. They
  also save little: plan text is a small part of the bill, reading and thinking are 86%.
- A shorter file costs nothing when code does it (the layout), not the model.
- Open: a cheaper first plan. A guess for one with the normal effort is $6.70 against $8.32.

What follows is the record, in the order in which it happened.

## Rules for the paid runs, written before the first one

- The same brief and spec of "Rename a group" in a fresh copy: the first plan at most $4 and
  6,000 words, a replan with the same 8 findings at most $3.
- One blind reader (Codex) holds the old and the new plan against the spec and the hard
  cases: nothing that the old one covered may be missing.
- One small phase with really low risk, to show what point 5 saves.
- At most $20 for all of it. A miss is reported as a miss, with its cause.

## Checked without money, on the records of that phase

- The first plan's file, the same data: 13,578 → 9,733 words. All 71 ids stand beside a
  proof, all 24 proofs have their start and what they must see, gsd-core's own checks read it,
  all 17 examples are found.
- The recorded answers in the new form give the same tasks.

## Where a dollar goes (both recorded runs, $17.19; thinking is estimated)

Reading 57% (files and prompts written to the cache $9.19, read again $0.61), thinking 29%
($5.06), visible output 14% ($2.33).

## The probe (2026-12-25, $2.78 of the $20)

Single steps on the recorded first draft. One replay each: a hint, not a proof.

| Lever | Seen | Verdict |
|---|---|---|
| Only the lines that the plan names | 21k tokens in place of 23k: the files are short | send the files whole; line ranges may pay in a large repo, not tried |
| The agreement, the code and the plan up front, shared by the two Opus readers | $1.70 for both at the 1-hour price, $2.81 before | pays |
| Lower effort for the answer to findings | about $0.50 in a real run, $0.87 before; 16 of 16 answered, no problem in the checks, 18k characters sent, 49k before. Low effort and the new form together; nobody judged the words | pays |
| Lower effort for the second look | not tried; all its thinking is about $0.39 | open |
| 5 minutes in place of 1 hour | the second look began 265 to 464 seconds after the last call; then all is written twice | out while a second look is likely |

- Sharing works only for the system part, with the same answer form, and when the second
  reader starts after the first response has begun. Another form shares nothing. The Sonnet
  reader has its own cache.
- A lower effort in a resumed session keeps the cache (seen with Opus 5.6).
- The three high findings of the recorded first look were found again: two by the reader of
  promises (now called medium and low), one by the reader of tests (high). Not found again:
  "Saving… stays for ever" and "save again after the server never got it", both medium. New:
  a wrong focus test, which the outside review had found only later.
- The planner ($2.30) and the first look (about $2.10) come to more than $4 before any
  answer. So $4 is out of reach with three fresh readers and the first draft as it is.
- Point 5 saves next to nothing for now: words like "save", "user" and "price" are in nearly
  every phase. That is the safe side.

## The paid runs (2026-12-25, $13.58 of the $20 with the probe)

| | Before | Now | Target |
|---|---|---|---|
| First plan | $8.32, 19.3 min, 13,578 words | $5.97, 13.1 min, 7,205 words | $4, 6,000 words: missed |
| Replan, the same plan and the same 8 findings | $8.87, 17.4 min | $4.83, 7.4 min, 12,019 words | $3: missed |

- The shared start works in a real run: the second Opus reader cost $0.54 ($1.47 before).
- All three readers ran and all three looked again, in both runs ("owner").
- The low-risk phase was not run, so what point 5 saves is not measured.

**The first plan is not good enough yet.** A blind reader (Codex) would hand the old plan to a
builder. It lists 5 high faults in the new plan and 4 in the old one, and 10 high cases that
only the old plan covers against 1 that only the new one covers. By the rule above ("nothing
that the old one covered may be missing") the new way fails here. The answers were judged
apart: 12 of 16 solved, 1 rightly refused, 3 partly; before 18 of 20 solved, 2 partly.

**The replan holds.** Both replans started from the same plan. The blind reader puts the new
one ahead, narrowly: no high fault of its own, one in the old. Findings solved: 6 of 8, 2
partly, in both.

Where the first plan lost care is not proven. A rough word search in the records: of the
cases missing in the end, about half were missing in the first draft already; the others came
into the old plan with its answers. The first draft has the new rule "Short"; the answers had
the low effort and the small changes, which did no harm in the replan. One plan against one
plan: chance is part of it.

## Why did the first draft lose cases? (written before the drafts were made)

What told the model to write less, or in another order, compared with 0.45.0:

| Suspect | Where | Now |
|---|---|---|
| Rule 0 "Short" with its word limits | the first draft | out for good, and the target of 6,000 words with it |
| The form asked for the change before the files of a task (by accident) | the first draft | the old order is back |
| Two more lists in the form (`changes`, `plan_changes`), "only when you revise" | the first draft | stays: another form in the same session would lose the cache |
| "The plan must not grow with each round" | answers | out |
| Low effort | answers | only for at most 5 findings with no high one |
| Small changes in place of whole tasks; "say in at most 30 words how" | answers | stay: the replan held with them |
| The files up front, "do not open these again", one form for two readers | the first look | stay; the readers found 13 (1 high), 16 (3 high) before |

For a first plan the prompt is again that of 0.45.0, word for word.

**The probe:** two first drafts with what would ship. A blind reader (Codex) counts four
drafts: the recorded old one, the one with "Short", and the two new ones. It counts twice,
with the drafts in another order. Covered = 1, partly = a half, not = 0.

**The rule:** each new draft scores at least as much as the old draft, in the mean of both
counts. If not, the cause is not found yet. The list is every serious case that the blind
reader named in the first comparison, for or against either plan:

1. The time limit of a request also covers an answer whose body never finishes.
2. Two renames at once: it is checked that the name in the store is the name of the one that was told "saved".
3. A refusal without a usable code or saved name (a conflict that names nothing, an empty body) counts as unclear and never puts nothing or a wrong name in the title.
4. A save whose answer was lost, then a request refused as too large: the title ends up right.
5. The page is drawn again (language, another page) while the field is open or a save runs: the old field and text leave the screen at once, not when the next answer comes.
6. Asking who is signed in and reading the group again have a time limit too.
7. A refusal because another person is signed in arrives while the page is being drawn again: nothing of the former person stays.
8. A newer page change stops an older "who is signed in" check from acting.
9. A late answer does not wipe text typed in another field of the page (Add member).
10. The server saved, but the answer was lost or was a 500, and the person has left the field or page: they learn it, also when the follow-up read fails, and the page recovers.
11. A real browser check waits for the time limit and proves that the page can be used again.
12. The check of who is signed in fails: the page does not go on showing a former person's name as if it were known.
13. Two reads under way at once: the older answer cannot win over the newer one.
14. The keyboard is not slowed or blocked after a message, as the agreed screens say.
15. A success answer without a usable name does not count as saved.
16. A late answer of an earlier save does not put an older name back over a newer one.
17. A late refusal meant for a former person does not wipe what a new, rightful owner is typing.
18. A request sent as one person is answered after another signed in: the second one does not see the first one's text or a saved name they may not see.
19. A too large rename by someone who may not rename is refused as "not allowed", and the page is taken away as for any other name.
20. A save and a background read end in either order: name, title and typed text are right both ways.

### What the counts showed ($4.88 for two drafts; $18.47 of the $20 in all)

Points of 20, the mean of two blind counts. Drafts and finished plans were counted apart, so
compare inside a column first; from one column to the other is only roughly right.

| | Draft | Finished |
|---|---|---|
| The recorded old plan | 11.75 | 13.5 |
| The plan with "Short" | 10 | 8.5 |
| New draft 1 ($2.45) | 10 | – |
| New draft 2 ($2.43) | 11.25 | – |
| The recorded old replan | – | 15 |
| The new replan | – | 15 |

- **The rule was not met:** both new drafts are below the old one.
- "Short" is not shown to be the cause: draft 1 has no such rule and scores the same. Two
  drafts made in the same way are 1.25 apart, so chance is large.
- **Most of the loss came after the draft.** The findings made the old plan better and the new
  one not. Seen in the marks: "the check of who is signed in fails" was right in the draft and
  wrong after an answer. The blind reader had named three medium faults that answers brought in.
  The strongest suspect is the low effort for 13 findings; it is changed, and not yet tested. The
  readers are the other one: they did not report several cases that the draft lacked.
- The replan is as good as before in this count too.
- The list leans to the old plan: it was made from a comparison of the finished old and new plan.

A saved draft can go on through the readers and the answers later, in its own copy (tried with
a stub: the checks pass, the answer resumes the right session). With draft 2 that is about
$5.30 to $5.50, of which $1.15 only because its cache is gone by then. As it stands now a whole
first plan would cost about $6.70. Both are sums from the records, not measured.
