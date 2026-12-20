# Plan waves within a phase

Started 2026-12-20 against `b4b078f`. The goal is to let independent plans
start together while keeping real prerequisites, ownership and verification
explicit. This work covers planning and the existing review in `gsdt-flow`.
`gsdt-list --schedule` covers dependencies between roadmap phases separately.

## Progress

| Step | Status | What to verify |
|---|---|---|
| 1. Explain dependencies | Implemented | Each direct dependency has a plan ID, a reason and a concrete output or conflict. |
| 2. Group independent plans | Implemented | Unblocked plans share the earliest safe wave. Conflicts and downstream dependencies remain ordered. |
| 3. Review the proposed waves | Implemented | The existing review challenges unnecessary waits and unsafe overlap. The owner sees the proposed schedule before replanning. |
| 4. Check delivery | Verified locally | Inspect the packaged step instructions and exercise both independent and conflicting examples. |
| 5. Measure a real phase | Pending field use | Compare a draft and a reviewed schedule, then record actual execution evidence. |

## How to check a proposed schedule

Use the same plan IDs, scope and verification requirements in both versions.
For a small example, start with four sequential plans. Plan 07-01 supplies a
contract. Plans 07-02 and 07-03 consume it in separate files with isolated
tests. Plan 07-04 integrates both.

| Plan | Reviewed `depends_on` | Wave | Reason |
|---|---|---|---|
| 07-01 | `[]` | 1 | Defines the shared contract. |
| 07-02 | `["07-01"]` | 2 | Uses the contract in a separate implementation. |
| 07-03 | `["07-01"]` | 2 | Uses the same contract independently. Numbering was the only reason to wait for 07-02. |
| 07-04 | `["07-02", "07-03"]` | 3 | Checks the implementations together. |

## Local checks on 2026-12-20

- A sample review proposed three waves for the isolated case. It retained
  four when both tests reset the same database and when 07-03 deleted a file
  07-02 edited. Neither proposal changed an active phase.
- In a temporary phase, GSD Core 1.25.0's `gsd_run query phase-plan-index 7`
  kept four waves and warned when only 07-03's wave number changed. Removing
  the artificial dependency and updating the declared waves produced the
  three groups above. Both consumers became ready after 07-01. The integration
  plan became ready only after both consumers had summaries.
- Type checking passed. All 30 selected flow and skill tests and all 18
  package and review recovery tests passed without skips. Six regression
  tests cover the new guidance in [commands.test.ts](../tests/node/commands.test.ts).
  To repeat just those, run
  `node --test --test-name-pattern='plan waves' tests/node/commands.test.ts`.
- Packaged and checkout instructions matched for seven steps. Against the
  baseline, the step text grew by 1,405 bytes for planning and gap fixes and
  1,886 bytes for review and replan. Discussion and execution were unchanged.
  These are instruction sizes, not session token counts.

## Field results

At the next multi-plan phase using this version, save the draft grouping
before review. After the owner decision, record the final grouping from
`gsd_run query phase-plan-index <N>` and note which plans actually ran
concurrently. Record a row for each phase. Use observed timings and comparable provider
usage reports where available. Leave missing evidence unknown. A shorter
schedule alone does not show an improvement in elapsed time or cost.

| Phase and revision | Plans | Waves before → after | Reasons for remaining waits | Elapsed time and tokens | Conflicts, retries and verification |
|---|---|---|---|---|---|
| Awaiting first run | — | — | — | — | — |

## Later decisions

Review the field results before considering a worker cap, parallel test suites
or concurrent tasks inside a plan. Each would need separate isolation checks
and approval. Keep the current execution engine and project settings intact.
