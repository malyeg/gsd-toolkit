# Plan: no proof, no merge

Status: **draft for the owner, nothing built**. 2026-12-24. Number 2 of the
[roadmap](ROADMAP.md); the foreman may merge only once this is in.

A finish gets a list of the proofs a phase needs. Each proof is for the exact code
that lands. A missing or old one stops the finish and is named.

## What happens today (read in the code at 0.43.0)

1. **No tests, no word.** No pre-merge script, no `test` setting and no test command
   found: `validateFinish` answers yes and prints nothing. The same with `test = none`,
   and a `premerge` path that does not exist is passed over silently.
2. **No phase folder, no checks.** `flowFinishGate`, `uiFinishGate` and
   `completionGate` answer ok when they do not find the folder.
3. **The reviews are not read.** The finish looks at neither `<P>-REVIEWS.md` nor
   `<P>-REVIEW.md`. Any plan saved after the plan review counts as "dealt with", and
   no code reads what became of one finding.
4. **Old proof can count.** The screens and the owner test know which code they saw,
   but outside the strict settings an old one only warns. Reviews know no code at all.
5. **`--pr` runs no tests** and checks no joined code.
6. **Nothing is kept.** Test results are only on the screen. `GSD_SKIP_GUARD=1` leaves
   no trace.

What is good and stays: tests run again on the joined code after the merge and after
every retry, and a failure leaves the base branch untouched.

## The proofs

"The code" is the hash the screens already use (`uiCodeState`: everything outside
`.planning/`), so saving a proof does not make it old.

| Proof | Needed when | Good when |
|---|---|---|
| Tests | always | the script or test command passed on the joined code that is pushed |
| Verification and UAT | a phase with plans | as today (`completionGate`), and the folder exists |
| Plan review | a phase with plans | the review is usable and every finding has an answer |
| Code review | a phase with plans | every finding has an answer, and later code changes are only fixes named in an answer |
| Screens, owner test, the owner's yes | a phase with screens | as today's gates, for the branch's code |
| Security, validation | when the project has them on | the file is there and passes |

A batch needs the tests only, as today. When the base moved, the joined code is new:
tests run on it again; reviews and screens stay tied to the branch's code.

## An answer for every finding

A new file, `<P>-FINDINGS.md`, one line for each finding of both reviews:

```
- plan F2: fixed — task 1.2 tests zero
- plan F3: wrong — the server refuses this already, server/bills.ts:41
- code F1: fixed — 3fa9c1e
- code F4: declined — owner: "leave it for later"
```

- It is not in the review files: a change there reopens the replan.
- Code checks that each finding has one answer, that a named commit exists on the
  branch, and that `declined` has the owner's words. It cannot check that "wrong" is
  true: the page below shows those lines first.
- `gsdt-plan` writes its lines itself from `--decline`, `--owner` and its answers. With
  gsd-core's planner the flow's `replan` and `code-review` steps write them.

## One page for each phase

`<P>-PROOF.md`, written by code at the finish and on demand with `gsdt-proof <N>`:

1. **Asked**: the requirements, each with its proof or "not tested".
2. **Changed**: files and lines, counted; new packages; database changes.
3. **Tested**: the command, passed or failed, when, for which code.
4. **Not tested**: checks by hand, screens not checked, `test = none`, waivers.
5. **Findings**: fixed, wrong, declined.

The finish shows its short form before the push and commits the page with the phase.

## When a proof is missing

The finish stops, names it and the command that makes it. Two ways on:

- make the proof
- the owner lets it go: `gsdt-finish <N> --without <proof> --by "<their words>"`. It is
  on the page for good. A job of the foreman cannot do this. `GSD_SKIP_GUARD=1` still
  works and is written on the page too.

`test = none` stays a choice of the project; the finish then says "no tests, by
`.gsd.conf`" each time. No test command found and nothing set is a missing proof.

A phase that had a plan before this version only gets the page and warnings.

## Build order

| Part | What | Released |
|---|---|---|
| 1 | Close the silent holes: no tests, no phase folder, a wrong `premerge` path; `--pr` runs the tests; a skip leaves a line | alone, first |
| 2 | `gsdt-proof` and the page; `<P>-FINDINGS.md` and the flow steps that write it; the finish only warns | together |
| 3 | The finish stops on a missing or old proof; `--without` | after part 2 was used on a real phase |
| 4 | The foreman's finish asks the same list, with no way around it | with the foreman's part 3 |

## Good when

- each hole above has a test that merges today and is refused after
- code changed after the screens, the owner test or the code review: refused, with
  the name of the old proof
- the base moves during the finish: tests run on the new joined code, and the page
  names that code
- a finding with no answer, two answers or an unknown commit: refused
- a refusal leaves the base branch on the remote as it was
- a real phase that did every step passes with no extra question

## Limits

- A merge pressed on GitHub, or a plain `git push`, does not pass through the toolkit.
  `--pr` puts the page in the pull request; only branch rules on GitHub can stop it.
- An agent can write a false "wrong" or "fixed". Code sees the form, not the truth.

## For the owner to decide

1. **How hard it stops.** Proposed: for every project, with `--without` as the way on.
   The other way: only with `flow = strict`; elsewhere it warns.
