# Tip Split simulation follow-up

## Resume here

**Phase 3 is in progress.** The disposable calculator replay, browser execution report and merge-time UAT reminders are implemented. Next, finish checking visual review and final owner approval on unchanged and changed captures. The owner deferred paid comparisons until after the final changes. Phase 2’s local fixtures remain available via `node --test tests/node/fake-ab-context-replay.test.ts`.

**Worktree:** `/Users/siminds-ops/projects/gsd-toolkit/.claude/worktrees/fix-fake-ab-findings`

**Branch:** `fix-fake-ab-findings`. Implementation baseline for the 12 numbered findings: `145887f`.

**Last checkpoint:** 2026-12-13. Phase 1 landed locally in `0ffcd54` and `4a2cf8b`. Phase 2’s local implementation is `5c6044a`. Its fixtures and instructions cover context reuse, fresh sessions, changed skill versions and lost context. The original simulations remain available for comparison.

From a new session, open the worktree above, read this file, run `git status -sb` and `git log -5 --oneline`, then continue the next action. From the main checkout, `git show fix-fake-ab-findings:docs/plan-fake-ab-follow-up.md` also retrieves the committed plan.

## Phase tracker

| Phase | Status | Deliverable and completion check |
|---|---|---|
| 0. Baseline | Complete | All 12 original findings audited, local fixes through `145887f`, and all 34 Codex invocations analyzed. Preserve the open live-verification items in phase 6. |
| 1. Preserve approval evidence and verify the final revision | Complete | Approved gallery remains readable after worktree cleanup. Changing a covered file surfaces stale verification and identifies the affected evidence. A clean retry is safe. |
| 2. Reduce repeated context | Local replay complete · paid replay deferred | Prepare local fixtures for p2.0 and p2.3. Scope skill reuse to the current context and version. Return concise helper results with accessible full diagnostics. Demonstrate unchanged gate progression, and retain these cases for a later targeted comparison if needed. |
| 3. Strengthen requirements, browser evidence and approval order | In progress | Requirements explicitly settle business limits and rounding. Browser checks record what ran. The owner sees the final capture after visual fixes. Device deferrals remain visible at merge. |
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

The owner proposed a smaller calculator for the final before-and-after comparison. Give each toolkit version the same one-phase brief in a fresh checkout of the same empty starter. Pin the original toolkit revision before the changes being evaluated and the final revision after them. Hold the model, settings, owner answers and acceptance checks fixed. One suitable brief is a bill splitter that handles exact division, cent rounding and zero people. Record correctness, elapsed time, usage, cost when available and how often the owner had to intervene. This measures the combined effect of the toolkit changes on that task. The earlier three-phase simulation remains historical context.

Before the first metered replay, obtain a total spend or usage ceiling and agree on how the runner can enforce it. Revisit that decision when the final changes are ready. Continue local implementation and fixtures in the meantime. A 25% cost improvement was suggested as a pilot target; the owner has not adopted it as a release criterion. Report actual results and quality trade-offs.

Broad helper delegation and headless session restarts stay deferred pending measured benefits. Retain scoped cross-provider approval. Record any later decision to revisit these items here.

## Checkpoint history

| Date | Phase | Evidence | Next action |
|---|---|---|---|
| 2026-12-13 | 0 | [Simulation audit](/Users/siminds-ops/projects/fake-ab/VERIFICATION.md) and [Codex run analysis](/Users/siminds-ops/projects/fake-ab/CODEX-RUN-ANALYSIS.md). Fix branch baseline `145887f`. | Begin phase 1 with the disposable finish reproduction. |
| 2026-12-13 | 1 | Before the fix, reading the owner’s original link after a successful CLI finish raised ENOENT. The same test now reopens the sheet and walk pictures after cleanup. Older approvals survive archive and branch-cleanup interruptions. The archive link has the form `<git-common-dir>/gsdt-galleries/<phase>/<capture>/<sha256>/index.html`. A disposable copy of the historical phase 2 gallery passed the native runner’s digest check for `ba1e86b7f2ab`. In a disposable repository the installed GSD Core reported `src/style.css` stale after the verified bytes changed. Finish warns before landing and checks the combined revision on every push attempt. Run `node --test tests/ts/p7-{finish-gallery,verification-freshness,wt-finish}.test.ts tests/ts/p18-accept.test.ts`. | Run the local phase 2 context fixtures. |
| 2026-12-13 | 1 | After `0ffcd54`, the sheet command also checks that the current UI check passed and matches the stored approval before reopening an archive. A failed recapture keeps the original link readable and reports that the current sheet is unavailable. Normal CLI finish preserved the [historical phase 2 gallery in a disposable local clone](/private/tmp/fake-ab-approval-gyjznzkl/project/.git/gsdt-galleries/02/ba1e86b7f2ab/fa40fca5e215e31d5a9bea5fe2bf02b682ed86f6cfb08f9c4bf43cd025010e9e/index.html). The sample lasts until temporary-directory cleanup. | Complete the phase 2 local comparison. |
| 2026-12-13 | 2 | The local fixture exercises the CLI and models an agent following the reuse rule. With the same gate progression, returned skill bytes including version checks fell from 145,836 to 36,821 for p2.0 (domain) and 70,167 to 23,644 for p2.3 (UX). It also retrieves complete local diagnostics from failed reviewer stubs. The measure covers skill returns and version checks only. Provider tokens, elapsed time, cost and live compliance remain unmeasured. | Agree on a combined usage ceiling and enforcement, then compare the two cases at fixed revision, model, effort and inputs as specified above. |
| 2026-12-13 | 1 compatibility check | The installed verifier also recognizes bare, unpadded and phase-scoped report names. Finish now asks GSD Core which report it selected and identifies covered CSS changes in each layout. Thirteen CLI freshness tests cover legacy and current records, unavailable results and push retries. | Resume at phase 2’s live comparison once the ceiling is agreed. |
| 2026-12-13 | 2 regression checks | After `d92765f`, the helper guidance and doctor snapshots were checked against the updated skills. The build passed. All 33 focused gallery, freshness, acceptance and replay tests passed. The wider run overlapped edits. Its affected acceptance, flow, helper and doctor cases passed on rerun. Eight other failing assertions reproduced at baseline `f6b198e`: five batch snapshots, the GSD upgrade notice, and two end-to-end assertions involving the missing decimal-phase Progress row. | Live comparison pending an owner-approved, enforceable usage ceiling. |
| 2026-12-13 | 2 → 3 | Owner deferred paid runs and proposed a final one-phase calculator comparison. Local implementation and regression checkpoint `16e5971`. | Begin phase 3 locally with requirements and worked examples. |
| 2026-12-13 | 3 requirements | Updated the draft and reviewer instructions after `a91f34d`. The writer sources the business limit and gives boundary examples. The reviewer checks exact and uneven splits against the agreed rounding rule. | Exercise browser evidence and outstanding device checks in a disposable fixture. |
| 2026-12-13 | 3 browser and device evidence | From `a2a2961`, [the disposable calculator command](../tests/fixtures/fake-ab/README.md) passed 15 development and four production browser checks. TAP also counts two enclosing tests. The toolkit lists executed check IDs per page and viewport. A missing Chromium binary exits 2 with an error report. Normal finish displays the names of skipped or deferred UAT checks and the path to their report. Replaying the historical UAT surfaced all three deferred phone observations. | Verify the visual review and owner approval order before closing phase 3. |

At each completed work chunk or pause, update **Resume here** and the phase status. Append one row with the date, commit or worktree state, relevant test or artifact, and the exact next action. Record failed attempts or pending owner decisions that affect that action. Commit the tracker update with the work it describes so a new session can recover both.
