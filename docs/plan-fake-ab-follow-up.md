# Tip Split simulation follow-up

## Resume here

**Current phase:** 1, ready for local implementation. **Next action:** in a disposable phase worktree, create an approved gallery, finish the phase through the CLI and try opening the original approval link. Capture the failing assertion before changing the toolkit. Start with the disposable fixtures in `tests/ts/p7-helpers.ts` and the screenshot and walk fixtures in `tests/ts/p18-accept.test.ts`. Run `node --test tests/ts/p7-wt-finish.test.ts tests/ts/p18-accept.test.ts`. Separately edit a verifier-covered stylesheet after verification and check what finish reports.

**Worktree:** `/Users/siminds-ops/projects/gsd-toolkit/.claude/worktrees/fix-fake-ab-findings`

**Branch:** `fix-fake-ab-findings`. Implementation baseline for the 12 numbered findings: `145887f`.

**Last checkpoint:** 2026-12-13. Audit and planning complete. The new implementation phases and paid pilots are pending. No pilot budget has been set. Local fixtures and regression tests can proceed.

From a new session, open the worktree above, read this file, run `git status -sb` and `git log -5 --oneline`, then continue the next action. From the main checkout, `git show fix-fake-ab-findings:docs/plan-fake-ab-follow-up.md` also retrieves the committed plan.

## Phase tracker

| Phase | Status | Deliverable and completion check |
|---|---|---|
| 0. Baseline | Complete | All 12 original findings audited, local fixes through `145887f`, and all 34 Codex invocations analyzed. Preserve the open live-verification items in phase 6. |
| 1. Preserve approval evidence and verify the final revision | Ready | Approved gallery remains readable after worktree cleanup. Changing a covered file surfaces stale verification and identifies the affected evidence. A clean retry is safe. |
| 2. Reduce repeated context | Queued after 1 | Prepare local fixtures for p2.0 and p2.3. Scope skill reuse to the current context and version. Return concise helper results with accessible full diagnostics. Demonstrate unchanged gate progression, then measure the live comparison within the agreed budget. |
| 3. Strengthen requirements, browser evidence and approval order | Queued | Requirements explicitly settle business limits and rounding. Browser checks record what ran. The owner sees the final capture after visual fixes. Device deferrals remain visible at merge. |
| 4. Pilot targeted TDD | Queued after 3 | Compare two runs of one calculator slice, from the same approved example through acceptance. Record red-to-green evidence, defects, usage and time including rework. |
| 5. Pilot process sizing and review budgets | Queued | Run two separate comparisons. First vary the phase structure for the tiny app. Then vary the limit on repeated reviews of the same unresolved finding. Document adopt, revise or drop for each proposal. |
| 6. Verify the integrated workflow | Queued | Run the updated toolkit through fresh Claude and Codex simulations. Verify the original 12 findings, with explicit evidence for helper completion and transfer scope. Publish the comparison and remaining device or provider limitations in the simulation audit. |

## Implementation notes

**Phase 1.** Start at the approval writer in `src/commands/ui.ts`, the approval reader in `src/ui.ts`, and the finish and cleanup paths in `src/commands/finish.ts` and `src/commands/wt-finish.ts`. Trace who owns the verifier digest before changing its handling. Prefer the existing capture ID, gallery layout and digest implementation. Exercise unchanged files, changed CSS, interrupted archive/cleanup, a second finish attempt and existing phases with older approval records. Preserve an accessible local copy before removing the only worktree copy. Test the normal CLI with a disposable local origin. Record the resulting gallery link, verification outcome and test command here.

**Phase 2.** The historical p2.0 turn returned the same domain skill four times. The p2.3 turn returned the same UX skill three times. Keep dynamic gate checks after state changes. Reload the skill on a version change, a fresh session or lost context. Cover those cases in the fixture. Check that a failed helper still exposes actionable diagnostics. A fixture can demonstrate fewer bytes and identical gates. Use paired model runs to establish actual time or token savings.

**Phase 3.** Work in small, separately tested changes. Start with the domain draft and a business maximum chosen from product needs. Link each important decision to an example. Exercise review-before-approval for unchanged and subsequently changed screenshots. Confirm the recorded approval covers exactly the capture shown. Give the browser verifier a supported launch path and record executed checks, failed launches and physical-device deferrals. Include a durable command for the calculator browser checks in the simulation fixture.

**Phase 4.** Use the signed-off rule that 11.50 split three ways gives 3.84 each and 0.02 extra. Keep permissions, model, effort, seed commit, inputs and acceptance checks fixed. Compare current practice against explicitly enabled TDD. Record whether the control already practices TDD, what failure the test caught before implementation, and any defects discovered after implementation. Keep the raw control and treatment results.

**Phase 5.** For sizing, compare the existing workflow with a one-phase option on the same brief. Keep financial, invalid-input, keyboard, offline/privacy, browser and capture checks. For review budgets, replay an unresolved finding and require a handoff identifying the remaining risk at cutoff. Measure all work through resolution. Where affordable, repeat an ambiguous result before adopting a default.

**Phase 6.** Check reviewer identity and fallback disclosure, session/worktree isolation, foreground helper completion, unpublished planning warnings, provider-specific files, owner money choices, state-file migration, transfer authorization and retryable attach defaults against the original numbered audit. Preserve the original fake projects as historical evidence. Use fresh disposable checkouts for replay.

## Measurements and decisions

Use the same revision, scenario, model and effort for each paired comparison except for the variable under test. Snapshot main and worker usage by thread, including cached input, uncached input and output. Record exit status, wall time, time inside invocations, owner stops, retries, defects and accepted or deferred checks. Record actual cost when available. Cumulative counters on resumed threads must be differenced. The Codex whole-run reference is 4h54m49s inside invocations, 6h29m16s elapsed, 33 final unit tests and 21 recorded calculator browser checks. Three physical-phone checks were deferred.

Before the first metered replay, obtain a total spend or usage ceiling and agree on how the runner can enforce it. Use local tests and fixture preparation while that decision is pending. A 25% cost improvement was suggested as a pilot target; the owner has not adopted it as a release criterion. Report actual results and quality trade-offs.

Broad helper delegation and headless session restarts stay deferred pending measured benefits. Retain scoped cross-provider approval. Record any later decision to revisit these items here.

## Checkpoint history

| Date | Phase | Evidence | Next action |
|---|---|---|---|
| 2026-12-13 | 0 | [Simulation audit](/Users/siminds-ops/projects/fake-ab/VERIFICATION.md) and [Codex run analysis](/Users/siminds-ops/projects/fake-ab/CODEX-RUN-ANALYSIS.md). Fix branch baseline `145887f`. | Begin phase 1 with the disposable finish reproduction. |

At each completed work chunk or pause, update **Resume here** and the phase status. Append one row with the date, commit or worktree state, relevant test or artifact, and the exact next action. Record failed attempts or pending owner decisions that affect that action. Commit the tracker update with the work it describes so a new session can recover both.
