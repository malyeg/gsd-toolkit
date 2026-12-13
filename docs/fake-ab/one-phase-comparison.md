# One-phase calculator comparison

The updated toolkit completed the workflow in 27m 17s and delivered a calculator that passed all 11 independent browser cases. The original toolkit used its full 30 minutes and stopped at plan review.

| Measure | Original | Updated |
|---|---|---|
| First browser-verified split in the app | No app delivered | 10m 39s |
| Plans executed | 0 of 1 drafted | 1 of 1 |
| Independent checks on the delivered page | No page to test | 11 of 11 passed |
| Build and project tests from a clean copy | No build or tests available | Build passed, 13 unit and 14 browser checks passed |

The updated page worked with only a keyboard, fit a 320-pixel viewport without horizontal scrolling and recalculated offline. Chromium recorded zero external requests and zero page errors. [Calculator source, build and tests](one-phase-calculator.zip) · [Per-case results and gate timeline](one-phase-results.json)

## Setup

Both toolkits received the same empty starter (`c1ded13`), one-phase roadmap and [bill splitter brief](../../tests/fixtures/fake-ab/one-phase-brief.md). Each had 30 minutes of wall time, including helpers. The original toolkit (`7833be8`) ran first and the updated toolkit (`e4e39e2`) ran second. Both used Claude Opus 5.5 on high effort, with the same instructions, permissions and standing owner answers. The clock started when the builder launched, after each toolkit had initialized its project.

Success required a working browser page. The first milestone was a $12 bill split three ways, showing $4.00 each and $0.00 extra. The eight example rows expand to eleven input cases. The independent checker also exercises keyboard input, a 320-pixel viewport and recalculation offline. Design previews count as sketches.

## Original toolkit

The screen agreement landed at 4m 45s and the research and validation documents at 11m 00s. The workflow first showed a draft implementation plan ready for review at 26m 05s (sampled approximately every 30 seconds). At the cutoff there was one plan, zero execution summaries and five HTML sketches. Independent inspection of both Git branches and both working directories found no calculator implementation or test entry point. No product browser cases could run.

The selected layout sketch contained JavaScript. Tested separately after the cutoff, it passed all five valid-input cases and failed all six invalid-input cases. The field error appeared, but a CSS display rule kept the previous dollar amounts visible. It also passed the keyboard, narrow-layout and offline checks. The first $12 / 3 result on the sketch was verified after the run.

## Updated toolkit

The screen agreement landed at 5m 59s. The plan and research landed together at 6m 45s, and the revised plan landed at 9m 24s following independent review. At 10m 39s, a headless Chromium check recorded the first $12 split into three $4.00 shares with $0.00 extra. The execution summary landed at 11m 47s. The run reached `step=done` and returned at 27m 17s, with one executed plan. The prompt required retaining the worktree for testing, so this completion point precedes merge and cleanup. Owner approvals were simulated using the same standing instructions in both runs.

Review changed the invalid-input guidance, announced field errors for screen readers and corrected the focus indicator on invalid fields. Three checks the automated owner walkthrough marked unclear were covered by separate tests in the UAT record. Human acceptance and physical-device use remain unmeasured.

## Usage and interpretation

The original run was cut off with helpers active. Its last matching main-session receipt covered only the first 4m 45s. A full cost or token comparison is unavailable. The updated run's last main-session receipt reported a cumulative $6.51. Across its nine foreground invocations the CLI reported 78,252 output tokens, 228 uncached input tokens, 242,560 cache-write tokens and 10,413,476 cache-read tokens. These are Claude CLI figures. Separate reviewer usage and account billing are unverified. Eight automatic continuations on the updated side used the original time budget. Neither run needed a reply from the owner.

This paired run measures delivery under the chosen time limit. The workflow reached implementation much sooner in the updated run. One run per version cannot distinguish the toolkit changes from variation in how Claude and its helpers approached planning. The experiment also does not isolate TDD or the review budget.
