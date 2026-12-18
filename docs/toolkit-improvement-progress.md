# Toolkit improvement plan and handoff

Last updated 2026-12-18. Continue on `task/toolkit-improvements-3-5`
in `.claude/worktrees/toolkit-improvements-3-5` (base `cfbdbef`, v0.30.0).
Run `git worktree list` and `git status --short --branch` before resuming.
The primary checkout holds earlier work on v0.29.1. Do not overwrite it.
Phases 1–2 were carried onto the release in `8bae182`.

| Phase | Goal | Status | Evidence required to close |
|---|---|---|---|
| 1 | Surface questions and follow-ups across repos | Verified locally | Board, CLI, browser and package checks, unchanged startup cost |
| 2 | Reduce the cost of checking work before claiming | Verified locally | All phases, progress, branches, sessions and warnings retained, fewer measured tokens |
| 3 | Recover from interrupted phases | Verified locally | Identify the guarded next step, preserve edits and avoid duplicate writers |
| 4 | Schedule independent work with dependencies | Verified locally | Block cycles, conflicting writers and unfinished prerequisites, preserve serial behavior |
| 5 | Avoid repeating reviews on unchanged evidence | Verified locally | Invalidate on changed inputs, rules or missing evidence, retain required reviews |
| 6 | Resolve the six Claude findings and two smaller notes | Verified locally | All 2,117 tests passed, token comparison complete and Claude re-review passed |

**All five planned phases and the review fixes are complete locally.** The task branch
contains the full change set. Use `git log --oneline origin/main..HEAD`
and `git diff --stat origin/main...HEAD` to inspect it. No push, merge,
release, global installation or changes to running sessions were performed.
Keep the primary checkout and separate cache timer work intact.

## Checks at both ends of every phase

1. Record the base revision, local changes and representative outputs before
   editing. Use isolated copies of the working tree including untracked
   sources. Package tests rebuild dist. Use temporary repos and homes.
2. Run the checks below before and after, plus tests for affected commands,
   hooks, guards and workflows. Use the same environment, fixtures and flags.
   Require real GSD Core and Chromium for the integration checks.
3. For each behavior change, run a focused regression test and verify its
   failure before implementing. Re-run it and review any golden changes.
4. Compare startup rules, existing CLI and JSON output, phase coverage,
   warnings and token counts with the entry snapshot. Measure the changed
   path separately. Use o200k_base on identical inputs. These are output
   sizes, not total session usage. Check runtime separately when relevant.
5. Record results, skips, failures, fixes and the next action here. Investigate
   regressions before advancing. Repeat checks if files change during testing.

Run from the isolated checkout with GSD Core 1.18.0's bin directory on PATH,
Playwright and Chromium available, and both GSD_TEST_REQUIRE_GSD and
GSD_TEST_REQUIRE_BROWSER set to 1.

```sh
npm run typecheck
git diff --check
node --test --test-concurrency=5 tests/node/{list,attention,board,board-capacity,e2e,npm}.test.ts tests/ts/{p1-parity,p5-list,p13-sessions}.test.ts
node --test --test-concurrency=5 tests/node/{flow-next,worktree-guard,accept-step,commands}.test.ts tests/ts/{p3-flow-fresh,p3-flow-next,p3-guard,p5-guard-env}.test.ts
node --test tests/node/{schedule,compact,compact-markdown,compact-recovery,review-recovery}.test.ts
```

For changes to shared rules or cross-command behavior run the full suite.
This includes both groups above.

```sh
node --test --test-reporter=tap --test-concurrency=9 tests/node/*.test.ts tests/ts/*.test.ts tests/os/*.test.ts
```

## Verification log

### Phase 6 review fixes

The starting checkpoint `6de8084` passed 343 checks. New regressions then
reproduced the review findings. The fixes are saved in `4beb0a2`.

| Review item | Change | Check |
|---|---|---|
| Hidden writer | Match a lone `-pr` slug and padded phase IDs. Ignore a helper with an existing base branch. | Active sessions remain visible and hold recovery. |
| Unsafe attach | The queue and board offer a live `--recover` check for claimed work. | Dirty or ambiguous worktrees receive no launch command. |
| Lost review | Preserve the v0.30.0 evidence format where inputs match. Workflow wording alone does not invalidate a review. | Recovered a real release-format fixture and retained the owner stop. |
| Orphan summary | Count only plan files with matching summaries. | List, doctor T027 and finish agree on incomplete and complete fixtures. |
| Compact scope | Keep plain audit and matching record scoped to Markdown. Reserve source validation for repeat shortcuts. | Git trace confirms no repository-wide source listing for plain audit and matching record. |
| Terminal controls | Clean user-controlled brief fields. | Escape sequences and embedded line breaks cannot overwrite or forge rows. |
| Flag conflicts | Reject `--attention` with table formatting. | Checked both argument orders and the `-c` alias. |
| Legacy evidence | Include ticket and story files. | Changed evidence blocks review reuse. |

Claude Opus 5.5 reviewed the fixes and identified an unattached branch
with no way to resume. It also requested stronger release evidence. In
`1059dd1`, recovery checks Git for a sole, unambiguous, unattached branch
before suggesting reattachment. Mismatched phase padding or a conflicting
tag suppresses the suggestion. A lone `-pr` branch can also be a leftover
helper. Inspect it before attaching. Recovery never deletes branches.

An isolated copy of `cfbdbef` produced the digest pinned in the POSIX
regression test. The new CLI also recovered a two-plan review written by
that release. Previously untracked evidence such as a validation file,
brief, ticket, story or stack choice requires a fresh review. STATE repair
pairs files per phase. Mixed-case summaries work on case-sensitive disks.
Keep executable plans in the canonical `<phase>-<number>-PLAN.md` format.
Inventory counts other spellings that the guarded flow does not execute.

Claude's final read-only review of `4beb0a2..1059dd1` found no concrete
regressions and judged it OK to merge. The offline npm install passed
recovery, scheduling and repeat-audit checks. No merge was performed.

| Output measured with o200k_base | Before fixes | After fixes |
|---|---:|---:|
| Startup hook | 929 | 929 |
| Full inventory, 20 phases | 3,192 | 3,192 |
| Brief inventory, same fixture | 300 | 300 |
| README | 7,168 | 7,151 |
| Feature reference | 18,791 | 18,782 |
| Compact guide | 1,476 | 1,471 |
| Compact skill | 752 | 752 |

All 46 rule outputs matched. The source CLI returned 11,300 tokens for
the full repeated 101-file report and 17 for the verified shortcut
(99.85% less output). The offline package returned 10,786 and 17.
These measurements exclude reviewer usage and overall session cost.

Full verification passed on both fix checkpoints. The first passed 2,113
tests. The final run on `1059dd1` passed all 2,117 tests in 160 suites,
including 14 new regression cases. There were no failures, skips or
cancellations. Runs overlap. Typecheck and whitespace checks also passed.
Tested on macOS with Node 24.22.1, GSD Core 1.18.0 and Chromium.
Use the environment above to reproduce the final run.

```sh
node --test --test-concurrency=9 tests/node/*.test.ts tests/ts/*.test.ts tests/os/*.test.ts
```

### Earlier verification

- **Phase 3** started on v0.30.0 with 306/306 checks passing and no skips.
  Startup was 929 tokens and the 20-phase brief 300. Three new tests failed
  on the missing recovery action and on a resume suggestion after a failed
  flow check. All nine attention tests passed after the change. Reviewed
  two list help snapshots. The change is read-only and uses the real guard.
  Exit had 331 passes, one board fixture failure and no skips. The fixture
  expected a resume command but had no plan in the attached worktree.
  Committed the plan in the fixture before branching. The 22 board and
  attention tests passed on rerun. Startup, brief and 46 rule sections
  were unchanged. List help grew by eight tokens. A fresh fetch confirmed
  `cfbdbef` with `gsdt-compact` from `c317170`. Use this verified state as
  phase 4 entry. Each exit doubles as the next entry for identical code.
- **Phase 4** repeated the 22 compact checks successfully. The three
  schedule tests first failed on the missing flag. A fourth exposed example
  checkboxes and ambiguous conditions unlocking work. All four tests passed
  after fixes, including cycle detection, blocked descendants, claimed phases
  and decimal IDs. Checked CI shard coverage and reviewed list help snapshots.
  This is a read-only dependency preview. File overlap needs human inspection.
  Exit and phase 5 entry passed 336/336 tests without skips, including
  compact, recovery, schedule, browser, package and guard tests. Startup
  stayed at 929 tokens, the brief at 300, and help fell from 721 to 686.
  A repeat audit of 101 verified Markdown files returned 11,292 tokens even
  with no files in the review set.
- **Phase 5** three compact tests first failed for the missing repeat audit
  option and skill instructions. Three review tests exposed duplicate
  dispatch, ignored context files and a partial prompt match. The focused
  suites then passed 25 compact and four review tests. The short response
  requires an explicitly verified prior record. No audit creates one.
  Recovery still requires the independent review result and owner stop.
  The starting set grew from 306 tests in phase 3 to the three groups above.
  All 343 checks on the final source passed with zero skips. An extra
  scheduler case first failed on a real feature slug ending in `-pr`.
  Commit `223b4e4` aligns detection with `gsdt-start`. The full run began
  before this correction. The 343 checks include the regression case.
  The isolated full run passed all 2,102 tests in 160 suites, with zero
  failures, skips or cancellations on macOS and Node 24.22.1. Typecheck,
  diff checks, real Core and Chromium tests passed. The final fetch still
  showed v0.30.0 at `cfbdbef`. Both test runs overlap and should not be
  added together. Other operating systems have not been exercised here.

### Final measurements for phases 3–5

| Measured path | Before | After |
|---|---:|---:|
| Codex startup hook | 929 | 929 |
| 20-phase pre-claim list | 300 | 300 |
| List help | 713 | 686 |
| Plan review step instructions | 1,132 | 1,072 |
| Replan step instructions | 1,379 | 1,319 |
| Compact skill | 767 | 752 |
| Repeat compact audit of 101 unchanged files | 11,292 | 17 |

Tokens use o200k_base. The full, brief, compact and JSON inventories and
both attention views were unchanged on the 20-phase sample. Of 46 helper
and workflow sections, 44 were identical and two were shorter. The new
compact result compares a full repeated JSON audit with the opt-in short
response. It measures tool output, not total model cost. Digests vary
slightly by location. Another 101-file sample in an offline npm install
returned 10,790 tokens in full and 17 with the flag. That package also
preserved local edits on recovery and held an occupied phase out of the
schedule. A change to tracked source reopened review of all 101 files.

- **Phase 1** added the attention queue, board filtering and bounded repo
  reads. On macOS and Node 24.22.1 the first full run had 2,073 passes,
  one missing GSD executable on PATH and one stale doctor snapshot for the
  concurrent compact command. Both passed on targeted reruns after correcting
  PATH and the snapshot. The final 47 affected checks passed. Typecheck,
  packaging and Chromium checks passed. Six existing ShellCheck warnings
  remained. All 48 rule outputs matched the pre-phase working copy. Startup
  stayed at 929 tokens and the 20-phase table at 3,192. Median board time
  for ten local repos fell from 609 to 468 ms over seven runs.
- **Phase 2 entry** passed typecheck, whitespace checks and all 301 tests
  above (101 core, 200 workflow and guard) with no skips on the phase 1 snapshot.
- **Phase 2 implementation** added `gsdt-list --brief` and routed pre-claim
  checks in rules, worktrees and idea guidance. Per-listing session grouping
  cut filesystem lookups from 12 to 3 for three checkouts and four notes.
  All five new cases failed first, then all 11 list tests passed. Two
  provider tests caught a change to the opening rule. Restored the wording
  and both passed. Reviewed the three changed help and rule snapshots.
  Typecheck and whitespace checks passed. The full run caught a shortened
  rough-idea rule. Restored “before claiming a phase” and confirmed the
  original test passed. The fresh copy passed all 817 checks (both entry
  groups, new cases, providers, batch, compact, doctor, reserved names and
  stack) without skips. Two more doctor tests detected the new lengths and
  hashes for the two edited skills. Reviewed all four changed entries and
  reran both tests successfully with updated snapshots. An offline npm
  install in a temporary directory produced byte-identical brief output to
  source on both the 20-phase and 120-phase fixtures.
- **Phase 2 comparison** matched 46 of 46 helper, step and skill rule outputs.
  The default table, compact table, list and board JSON and both attention
  modes matched after normalizing timestamps. In a separate replay with
  missing paths, aliases, repeated session IDs and both providers, 150 of
  150 session states and 750 of 750 formatted outputs matched.
- **Phase 2 exit** the full run had 2,086 passes, three failures (the rule
  and two doctor snapshots described above) and zero skips. All three
  passed together on the final working tree. The 817-test rerun overlaps
  the full suite. No known outstanding failures. The full suite was not
  repeated from scratch after the corrections. Tested on macOS only.
  Median run times over 13 interleaved runs were effectively flat for 20
  phases (258 to 257 ms) and 120 phases (152 to 149 ms). In an isolated
  matching benchmark with 20 attached batches and 100 session notes,
  median grouping time fell from 18.27 to 0.22 ms over 31 runs.

## Phase 2 token baseline

Counts use js-tiktoken 1.0.21, o200k_base, 120 columns and Codex. The
reference is the local phase 1 tree including separate compact work.

| Output | Before | After | Change |
|---|---:|---:|---:|
| Startup hook | 929 | 929 | 0 |
| 20 phases, mixed progress and one open question, default table | 3,192 | 3,192 | 0 |
| Same inventory, pre-claim guidance now uses `--brief` | 3,192 | 300 | −90.6% |
| 120 phases, eight completed plans each, pre-claim | 16,182 | 1,480 | −90.9% |
| List help | 740 | 713 | −27 |
| Idea skill | 1,337 | 1,329 | −8 |
| Worktrees skill | 3,292 | 3,290 | −2 |

The README and feature reference grew by 31 and 19 tokens respectively.
These docs are outside the startup hook. No model calls are needed to list
phases. Actual session costs depend on what is read and how often.

For a repeatable check after reopening the session, create a fresh Git repo
on main with only a roadmap. Use a temporary home and a separate install of
js-tiktoken outside the toolkit. From the checkout, run the commands below
in bash or zsh. Set `TOKENIZER` to the absolute path of the installed
`node_modules/js-tiktoken` directory. Count stdout including its final newline.

```sh
(
  set -eu
  export HOME="$(mktemp -d)"
  export XDG_CONFIG_HOME="$HOME/.config" GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null
  export GSD_SESSION_PROVIDER=codex GSD_NO_UPDATE_CHECK=1 COLUMNS=120
  repo="$HOME/repo"
  git init -qb main "$repo"
  mkdir -p "$repo/.planning"
  for n in 1 5 20 120; do
    awk -v n="$n" 'BEGIN {for(i=1;i<=n;i++) print "### Phase " i ": Feature " i}' > "$repo/.planning/ROADMAP.md"
    for mode in --full --brief; do
      node src/launch.mjs list --repo "$repo" "$mode" > "$HOME/out"
      node -e 'const e=require(process.argv[1]).getEncoding("o200k_base")
        console.log(process.argv[2], process.argv[3], e.encode(require("node:fs").readFileSync(0,"utf8")).length)' "$TOKENIZER" "$n" "$mode" < "$HOME/out"
    done
  done
)
```

The empty-plan fixture gives full/brief counts of 142/52, 658/100,
2,638/280 and 16,069/1,480 respectively. Use it to check for drift.
Also inspect a populated repo for missing information before accepting savings.
