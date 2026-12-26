# Ending the repeating checks

Started 2026-12-22 against `a049a66` (v0.40.1), branch `task/loop-limits`.
Goal: a phase with screens reaches the owner's yes in at most two repair
rounds, with no check dropped and no unfinished check called a pass.

## What was seen

One feature of a made-up app was built twice (docs/plan-from-scratch.md on
branch `docs/scratch-plan-1222`). Both builds passed a hidden test after the
first build and neither reached the end of the phase.

- Screens: look, fix, design review, agree, check, look again, four times.
  $42.62 of $56.43. Each round ran a new full live audit. The audits listed
  17, 13, 2, 10 and 7 new findings, most of them marked by the reviewer
  itself as outside the feature. The repairs of the later rounds added
  behavior nobody had agreed, and with it new serious bugs.
- Verification: gaps found, gap plan, build, verify, three times, each time
  for one smaller gap.

Causes, in today's code and words:

1. A medium or worse audit finding can only be `fixed` or `accepted` by the
   owner. There is no way to say "real, but not this phase's work".
2. Nothing counts the rounds, for the screens or for the gaps.
3. The words "full review" in a stale audit's message lead to a new full
   audit after every repair, against the audit part's own rule.
4. A repair that changes one agreed sentence reopens the design comparison
   and the owner's yes before the next check, in every round.
5. No rule keeps a repair inside its finding.

## Changes

Codex reviewed the first version on 2026-12-22: build with changes, ten
findings, all applied below. The main one: count the repairs themselves and
let the limit decide who may start another one, not how a step is named.

**1. `later`: a real finding that is not this phase's work.** A new state in
`<P>-UX-AUDIT.md` (never in `<P>-DESIGN-REVIEW.md`), with
`outside: <why this phase did not cause it>; to-do: <where it is saved>` in the
last cell, both parts required. It does not block, except at severity
critical. A `bad` look line can end the same way, or with
`owner: <name>: <reason>` when the owner accepts it; it stays written as
`bad`. A finding the phase caused or made worse is never `later`.
The owner sees every medium or worse `later` finding and every such look line
at the yes: the `ui-approve` step and `gsdt-ui sheet` list them, and
`<P>-UI-APPROVAL.md` stores a digest of the set (`later:`). A set that
changes after the yes makes the approval stale, a waiver too. An empty set
writes nothing, so older approvals stand.

**2. Repairs are recorded, and the third needs the owner.** New command
`gsdt-ui repair <N>`, run after both reports are finished and before anything
is changed. It refuses while the look has unanswered lines or a required audit
is not filled in for this build, lists what is open (bad look lines, open
audit findings) and adds one line to `<P>-UI-ROUNDS.md` (round, capture, code,
what is open). The same build is recorded once. With two repairs recorded
since the last owner's yes it records nothing, prints what is left and exits
1; `--by "<who: their words>"` records the owner's word for one more.
`gsdt-ui check` on changed code whose last judged build still had something
open and no repair line records it itself, marked `not asked first`, so a
skipped command cannot hide a round. The owner's yes ends the count.
`gsdt-flow-next` gives `ui-look` and `ux-audit` a `stop=` when the allowance is
used, both reports of the build are finished and something is open. A failed
machine check gets no stop: making it pass finishes the repair already counted,
and it is not a judgment (Codex asked for one in the code review; declined). The gate stays open: the limit
never closes a step. Work that is only stale or unanswered goes on.

**3. A full audit at most twice.** Each full audit adds a line
`full: <capture>` to `<P>-UX-AUDIT.md`. When two different captures have one
and only capture, code or probes changed since the record, a stale audit asks
for a `retest` (each fixed finding and what the repair touched) instead of a
`full review`. No such lines, another changed input or no valid record: full
review, as today.

**4. Changed words are agreed once, at the end.** One predicate for the flow
and `gsdt-accept run` (`uiAgreeLate`): every plan has a SUMMARY, the
verification report is there and has no gaps, no plan deviation, the design
review is complete but for its `spec:` line (`specOnly`, which looks at the
findings too), and the agreement is `ok` or `changed`. Then `design-validate`
and `ui-agree` come after the UI review and before `ui-approve`, whether or
not an approval is open. In every other case they come first, as today. The
guard and the strict finish are unchanged, and `gsdt-ui approve` now also
refuses while the agreement is open.

**5. Gap rounds end at the owner.** A round = a committed
`<P>-VERIFICATION.md` with `gaps_found` that was followed by a gap plan before
the next report. Plans made after UAT do not count; squashed history counts
too few, which only delays the stop. After two rounds both places that name
`gaps` carry a `stop=` and no command: show the owner each gap with a pick.
Another round is the gap command. Leaving it out of the phase means the plan's
promise is changed on the owner's word, the gap is saved as a to-do, and a
fresh gsd-verifier writes a new report. Nobody edits a status by hand.

**6. A repair stays inside its finding.** Change only what the finding names;
no new behavior, message or paragraph beyond it. If the remedy needs one, it
is a to-do or the owner's. Shorter words before more words. Retest what the
repair touched.
Added on 2026-12-23: it also keeps what was agreed. In a test project a repair
of a double press made a button deaf for a second, against the agreed screens,
and two older tests got a wait so that they passed. So the agreed lines are read
before the fix and tried after it, and a test that has to change is a warning.
The rule is in `skills/gsdt-flow/steps.md` for every step that fixes a built phase.

**7. The design review before the build ends at the small points.** Added on
the owner's word on 2026-12-22. Low and suggestion findings never blocked it,
but fixing them changed the sketch and made the review stale, which cost one
more round. `gsdt-screens validate`, the flow's note and the skill now say to
stop there; since 2026-12-26 they stay on the review's list and do not go into
the UI spec. Medium or worse is fixed and retested: the mend and what it
touched, two rounds at most.

## Not changed

Every step, gate and approval; which findings block; what makes a check,
look, audit or agreement stale; the owner test; the order before the build.
No setting is added: two rounds is fixed until there is a reason.

## Tests first

`design-review` (later, full and retest, specOnly, accept, strict finish),
`ui` (repair, rounds, look lines, approval digest), `flow-next` (stops, late
agreement, gap rounds), `worktree-guard`, `p7-finish-gallery`,
`p7-verification-freshness`, `commands` (skill sizes and words).

## Trial before the merge

The made-up app's build from its commit right after `execute`, with these
rules, against the old run from the same commit: rounds, cost, minutes, the
hidden test, and a blind bug review of both end states. It is merged only if
it reaches the end of the screen steps for clearly less and the review does
not find more serious new bugs than in the old run.

## Result of the trial (2026-12-23)

The same made-up app, from the same commit right after `execute`, one run each.

| | old rules | these rules |
|---|---|---|
| Screen steps, up to the final yes | $42.62, about 126 min, stuck at `ui-agree` | $28.72, about 80 min, passed |
| Other steps reached | none | owner test, verify-work, code review, UI review |
| Full live audits | a new one each round | two, then retests |
| Hidden test | 22 of 22 | 22 of 22 |
| Blind review 1: new critical / major / minor | 1 / 6 / 1 | 0 / 3 / 1 |
| Blind review 2: new critical / major / minor | 1 / 5 / 2 | 0 / 2 / 1 |
| Which one the reviewer would ship | 0 of 2 | 2 of 2 |

What to keep in mind:

- The stop came after two rounds, as built. The run answers for the owner, and
  it allowed two more rounds, each for a medium finding. A real owner would
  have been asked.
- The run ended at `ui-approve`: the agent may not sign that yes for a person.
- The old run also repaired three older critical bugs outside the feature
  (a stale delete, a double save, another tab after sign-out). The new run left
  them in place, by the rule that a repair stays inside its finding.
- The new rule for the design review before the build (7) was not part of this
  run. It has its own test only.
