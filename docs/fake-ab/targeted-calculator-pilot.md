# Targeted acceptance recheck calculator pilot

Both calculators passed all 11 independent Chromium cases. Both runs reached the 30-minute cutoff before the controlled edit. The paid pilot is inconclusive on targeted feedback time and usage.

| Measure | Full checks | Targeted rechecks |
|---|---|---|
| First correct browser split | 6m 35s | 11m 26s |
| Workflow at cutoff | `ui-check` after code-review fixes | `acceptance` during the fallback owner test |
| Controlled edit and feedback | Cutoff preceded edit | Cutoff preceded edit |
| Clean build and unit tests | Build passed, 16 tests passed | Build passed, 22 tests passed |
| Independent Chromium cases | 11 of 11 passed | 11 of 11 passed |

## Setup

Both arms started from the same calculator seed tree (`95210d4`), with the agreed bill-splitter brief, project and one-phase roadmap in place. Both used Claude Opus 5.5 at high effort via Claude Code 2.1.346, with the same auto permission mode, simulated owner answers, and 30-minute wall-clock budget including foreground helpers. The full-check arm ran first. Its toolkit was `014932c`. The targeted arm used the same toolkit and the runtime patch from `404bad8`, with `GSDT_TARGETED_RECHECKS=1`.

After initial owner acceptance, the harness was to replace the standalone empty-bill validation message “Enter the bill total.” with “Enter a bill total in US dollars.” when the builder returned. The full-check arm would repeat the normal rendered UI and owner checks. The targeted arm would walk only existing scenarios that exercised the changed message before resuming the normal gates. The targeted command produces browser evidence for selected scenarios. An eligible case must clear the bill field and check the correction. The normal final owner and independent product checks apply to both arms.

The independent Chromium checker held its 11 input cases and expected outcomes fixed. It also checked keyboard operation, 320-pixel layout, offline recalculation, external network requests, and page errors. Each build was checked from a separate copy of the resulting phase worktree. Application-specific selectors located fields and outputs.

## Full-check arm

The builder first split $12 three ways at 6m 35s in Chromium and recorded $4.00 each and $0.00 extra. Its rendered UI review requested clarification of “Extra collected.” At 12m 36s Claude emitted a result while leftover preview and Git subprocesses kept the CLI open. The harness operator stopped the verified pilot subprocesses around 15m 03s. The CLI resumed and its next invocation used the original deadline.

The first owner acceptance passed with 14 pass and 5 unclear records, using a fresh Claude helper after the automatic Codex owner reviewer exited 1. The blank-bill pathway was A19, one of the unclear items. It had no browser steps. The builder continued through UAT and code review within the same invocation despite the requested acceptance checkpoint. The cutoff stopped it during post-review UI rechecking.

## Targeted arm

The first successful product browser check appears at 11m 26s in the execute helper's timestamped output from `npm run check:browser`. The driving session reproduced $4.00 each and $0.00 extra separately and wrote the requested `FIRST-SPLIT.md` at 18m 22s.

The builder revised the “Extra collected” explanation and a few style-page details. At 24m 38s Claude emitted a result while preview and Git subprocesses kept the CLI open. The operator stopped the verified pilot subprocesses at about 27m 07s, using the same recovery and time budget as the full-check arm. The owner-acceptance invocation began at 27m 48s. Two automatic Codex owner attempts exited 1. A fresh Claude helper wrote scenarios, then the run hit the cutoff during the fallback owner test with the `acceptance` gate still open. Its A20 records the empty-field behavior as unclear and had no walkable steps. The cutoff cleanup logged a permission error after termination signals, so the recorder's normal closing event is missing. The recorder and its child were absent on inspection, and the independent verifier ran from the retained worktree.

## Observed usage

The full-check run's last nonempty Claude CLI receipts for three distinct sessions total $6.34 at list rates, 113,466 output tokens, 1,815 uncached input tokens, 891,489 cache-write tokens and 10,788,860 cache-read tokens. The fourth session was cut off and has streamed counters but no final receipt. Across all four sessions, the durable parent message stream contains 102,669 output tokens, 324 uncached input tokens, 578,157 cache-write tokens and 13,644,104 cache-read tokens. Stream and receipt counters cover overlapping work. Of 21 native helper scopes, 20 returned a provider-reported token total without a complete breakdown and one was active at cutoff. The Codex plan review receipt reported 9,860 uncached input tokens, 35,072 cached input tokens and 386 output tokens. The failed automatic owner reviewer emitted no usage receipt.

The targeted run's last nonempty Claude receipts for three distinct sessions total $9.47 at list rates, 163,834 output tokens, 6,090 uncached input tokens, 1,125,071 cache-write tokens and 17,405,723 cache-read tokens. The final turn was interrupted after its last receipt. The durable parent message stream contains 74,763 output tokens, 280 uncached input tokens, 470,951 cache-write tokens and 13,794,741 cache-read tokens. All 17 observed native helper scopes returned provider-reported token totals without a complete breakdown. The Codex plan review receipt reported 12,805 uncached input tokens, 14,208 cached input tokens and 341 output tokens. A separate Codex availability probe reported 19,366 uncached input tokens and 5 output tokens. Both failed automatic owner attempts emitted no usage receipt.

These receipts and streams describe whole-run work with incomplete coverage. Per-edit elapsed time, token use and cost are unavailable for both arms. Account billing is unverified.

## Independent Chromium cases

Both builds passed the keyboard, 320-pixel layout and offline checks. Chromium recorded zero page errors and zero external requests in each arm.

| Bill | People | Expected | Full checks | Targeted rechecks |
|---:|---:|---|---|---|
| $12.00 | 3 | $4.00 each, $0.00 extra | Pass | Pass |
| $10.00 | 3 | $3.34 each, $0.02 extra | Pass | Pass |
| $10.00 | 0 | People correction, no amounts shown | Pass | Pass |
| $10.00 | 2 | $5.00 each, $0.00 extra | Pass | Pass |
| $1000.00 | 12 | $83.34 each, $0.08 extra | Pass | Pass |
| $1000.01 | 12 | Bill correction, no amounts shown | Pass | Pass |
| $0.01 | 1 | $0.01 each, $0.00 extra | Pass | Pass |
| $0.00 | 1 | Bill correction, no amounts shown | Pass | Pass |
| $1.001 | 1 | Bill correction, no amounts shown | Pass | Pass |
| $12.00 | 13 | People correction, no amounts shown | Pass | Pass |
| $12.00 | 2.5 | People correction, no amounts shown | Pass | Pass |

The [offline replay](targeted-recheck-offline.md) measures browser work for an eligible edited scenario on a frozen calculator. It used a different change and made zero provider calls.
