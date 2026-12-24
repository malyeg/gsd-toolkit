# Plan: no proof, no merge

Status: **part 1 released in 0.44.0; part 2 built on `task/proof-part2`, not merged; the rest is a draft for the owner**. 2026-12-24. Number 2 of the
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
   the finish reads no answer to a finding. (`gsdt-plan` does check that each one is
   answered and writes that into the plans; gsd-core's planner and the code review have
   nothing like it.)
4. **Old proof can count.** The screens and the owner test know which code they saw,
   but outside the strict settings an old one only warns, and a pass with no code hash
   in it counts. Reviews know no code at all. A phase with plans but neither a
   verification nor a UAT passes.
5. **`--pr` runs no tests** and checks no joined code. It can push a helper branch that
   holds other changes than the phase that was checked.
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
| Verification and UAT | every phase | the folder and at least one plan exist, every plan ran, the verification names the code it saw, the UAT passed |
| Plan review | a phase with plans | the review is usable and every finding has an answer |
| Code review | a phase with plans | every finding has an answer, and the code is the one last looked at (below) |
| Screens, owner test, the owner's yes | a phase with screens | as today's gates; a pass that names no code, or other code, does not count |
| Security, validation | when the project has them on | the file is there and passes |

A batch needs the tests only, as today.

**One function answers for all of it.** It runs before the merge and again on every
joined tree, where the UI and completion checks run a second time already. The page is
written again before each push. First a test has to show what today's second check of the
screens does when the base moved in files the phase never touched: an honest phase must
not get stuck there, and a real change must not slip through.

**Code that changes after the code review.** Validation adds tests and security adds
fixes after it, so "nothing may change" would strand honest phases, and a commit named
in an answer proves too little. So the review writes down the code it saw. When that
changed, the flow asks for one short look at only the difference, as its last step before
the finish.

## An answer for every finding

A new file, `<P>-FINDINGS.md`, one line for each finding of both reviews:

```
- plan F2: fixed — task 1.2 tests zero
- plan F3: wrong — the server refuses this already, server/bills.ts:41
- code WR-01: fixed — 3fa9c1e
- code IN-02: declined — owner: "leave it for later"
```

- It is not in the review files: a change there reopens the replan.
- Each block names the commit of the review it answers. A new review needs new answers.
- It reuses what `gsdt-plan` has (`reviewFindings`, the check of the answers, the ledger).
  A review that says it found nothing, and one that cannot be read, must be told apart:
  today the second becomes one made-up finding.
- Code checks that each finding has one answer, that a named commit exists on the
  branch, and that `declined` has the owner's words. It cannot check that "wrong" is
  true: the page below shows those lines first.
- `gsdt-plan` writes its lines itself from `--decline`, `--owner` and its answers. With
  gsd-core's planner the flow's `replan` and `code-review` steps write them.

## One page for each phase

`gsdt-list <N>` shows it; the finish saves it as `<P>-PROOF.md`. There is no
command of its own (decided 2026-12-24; the first draft had `gsdt-proof`).
`gsdt-list` with no number stays as it is.

1. **Look at these**: missing and old proofs, what was not tested, findings called
   "wrong", findings with no answer. First, because this is what the owner must see.
2. **Asked**: the requirements, each with its proof or "not tested".
3. **Changed**: files and lines, counted; new packages; database changes.
4. **Tested**: the command, passed or not, when, for which code.
5. **Findings**: fixed, wrong, declined.

The finish shows its short form before the push and commits the page with the phase.

### How part 2 builds it

- `src/proof.ts`, `phaseProof` = the one answer; the view, the page and the finish's
  short form only print it. `src/findings.ts` = `<P>-FINDINGS.md` (read, check, write);
  the findings of a review come from `reviewFindings` (`src/planner.ts`).
- Code reviews keep their own ids (`code WR-01`): that is what a reader looks for.
- A block names its review: `## Plan review — <commit>`, `## Code review — <commit>`.
  Only the block of the review's last commit counts; older ones stay as history.
- The code a review saw = the commit that saved it. What changed after it counts as
  old, except the commits its own answers name, the base's commits, and test files
  only (the test audit writes those after the review, by design).
- The finish reads the proofs of the phase before the merge, on the phase's own code,
  and the tests on the joined code. So a base that moved never makes a proof old here.
- The page is one commit on top of the tested merge, only `.planning/`. Not saved when
  the finish has nothing to push (a pull request that is merged already), or when
  `.planning/` is ignored. A page that cannot be made or saved never stops the finish.
- `--pr` prints the short form; the page goes into the pull request as a comment, only
  when the planning files are in that branch too.
- A landed phase shows its saved page. One from before this version is worked out
  without comparing code.
- The flow gets no new step: `done` names findings with no answer in its note.

## When a proof is missing

The finish stops, names it and the command that makes it. Two ways on:

- make the proof
- the owner lets it go: `gsdt-finish <N> --without <proof> --by "<their words>"`. It is
  on the page for good. A job of the foreman cannot do this.

`GSD_SKIP_GUARD=1` no longer opens a finish, also not `gsdt-wt-finish` on its own: any
agent can set it, so it would make the owner's word worthless. It still opens the guard.

`test = none` stays a choice of the project; the finish then says "no tests, by
`.gsd.conf`" each time. No test command found and nothing set is a missing proof. Only
a finish whose push brings nothing outside `.planning/` (the first knowledge base of a new
project) needs no tests; the finish says so.

A phase that had a plan before this version only gets the page and warnings.

## Build order

| Part | What | Released |
|---|---|---|
| 1 | Close the silent holes: no tests, no phase folder, a wrong `premerge` path; `--pr` tests a trial merge of what it really pushes with the newest base, and names both commits; a skip leaves a line | alone, first |
| 2 | `gsdt-list <N>` and the page; `<P>-FINDINGS.md` and the flow steps that write it; the finish only warns | together |
| 3 | The finish stops on a missing or old proof; `--without`; the short look at late changes; `GSD_SKIP_GUARD` no longer opens it | after part 2 was used on a real phase |
| 4 | The foreman's finish asks the same list, with no way around it | with the foreman's part 3 |

Part 1 is in 0.44.0 (2026-12-24).

## Good when

- each hole above has a test that merges today and is refused after
- code changed after the screens, the owner test or the code review: refused, with
  the name of the old proof
- the base moves during the finish: tests run on the new joined code, and the page
  names that code
- a finding with no answer, two answers or an unknown commit: refused
- an empty phase folder, a plan that never ran, a pass with no code hash: refused
- `GSD_SKIP_GUARD=1` does not get past a missing proof
- a refusal leaves the base branch on the remote as it was
- a real phase that did every step passes with no extra question

## Notes for the changelog (part 2)

- **`gsdt-list <N>` shows what one phase proved, and what not.** First what to look at:
  missing or old proofs, what was not tested, review findings with no answer or called
  "wrong". Then what was asked, changed and tested. Each proof names the code it saw.
  `gsdt-list` with no number is as before.
- **`gsdt-finish` says the same before the push and saves it as `<P>-PROOF.md`**; `--pr`
  puts it into the pull request as a comment. It only warns: what is merged does not change.
- **Every review finding gets an answer** in `<P>-FINDINGS.md`: fixed, wrong and why, or
  declined with the owner's words. `gsdt-plan` writes its own; the flow's steps the rest.
- A review that found nothing and a review that cannot be read are no longer the same.

## Not proven yet (part 2)

- A finish of a real phase: only in tests. On a copy of a made-up project `gsdt-list <N>`
  was tried on an open and on landed phases.
- Whether an agent writes the code review's answers on its own from the step's text.
- The page as a comment on a real pull request (a stub `gh` in the tests).
- The fixes after Codex's confirm round: tests only, no third review.

Left as it is, on purpose:

- Two reviewers and one shared table of checked findings: the table may join what both said, so code
  only sees a table that is shorter than one reviewer's own list, not every row that is missing.
- A check opened on the first joined code, when the base then moves: the page tells of the last joined
  code, which is checked again in full. The first one is in the log of opened checks.
- To do, not this part: the older messages of the finish gates print words from `<P>-UI-CHECK.md`
  without taking control characters out (the proof's own lines do).

## Limits

- A merge pressed on GitHub, or a plain `git push`, does not pass through the toolkit.
  `--pr` puts the page in the pull request; only branch rules on GitHub can stop it.
- An agent can write a false "wrong" or "fixed". Code sees the form, not the truth.

## For the owner to decide

1. **How hard it stops.** Proposed: for every project, with `--without` as the way on.
   The other way: only with `flow = strict`; elsewhere it warns.

## Codex's review of this plan

2026-12-24: "no go" on the first draft, seven points, all taken in: a missing
verification, the skip variable, checks on the joined code, `--pr`, passes without a code
hash, honest changes after the review, and the answers that `gsdt-plan` has already. It
has not seen this version. Each part gets its own look by Codex when it is built.
