# Plan: a small plan for a small phase

2026-12-25. For `gsdt-plan` ([three readers](plan-planner-readers.md)). Roadmap number 22.
Branch `task/small-plan`. Not merged, not released.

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

## What changes

1. **The file says each fact once.** Proofs get ids (`P1`), the hard cases point at them, the
   texts of the spec are named by their ids.
2. **Answers send the changed words and entries**, never a whole task. Words that are not
   there, or are there twice, go back as a problem: no guess.
3. **A replan changes the kept plan.** The plan is kept as data in `.git/gsdt-plan/`, with the
   hash of its files. Files changed by hand, or none kept: the whole plan is made again. The
   readers get what changed, the tasks that use it, and the paths of the rest. A task that
   nobody named must come out as it went in, or the run fails.
4. **The second look**: the readers whose high or medium findings changed the plan, always
   the one of the rules, and the one of the promises (privacy, access) whenever a changed task
   has risk in it, whoever raised the finding.
5. **Code picks the readers.** All three, unless every sign says low risk; then the two
   without the promises. Risk words only add. The output says how many and why.
6. The prompt asks for short words, and says that a missing case is worse than a long plan.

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
