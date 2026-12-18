# gsdt-compact plan and progress

Implementation and acceptance checks completed on 2026-12-18 for v0.30.0.
See the [skill](../skills/gsdt-compact/SKILL.md) and [guide](../skills/gsdt-compact/guide.md)
for the operating rules. Check the [release workflow](../.github/workflows/release.yml)
for the separate test and publication steps.

| Phase | Status | Evidence |
|---|---|---|
| 1. Discovery and size audit | Complete | Scope, links, duplicate prose, JSON and estimates in the compact tests |
| 2. Safe and semantic editing | Complete | Read-only audit, approval before edits and limited automatic changes |
| 3. Decision and gap reconciliation | Complete | Trial retained a contractor exception and an open gap |
| 4. Historical consolidation | Complete | Archive checks require byte-identical copies |
| 5. Integration and review | Complete | Dependency snapshots, independent review and doctor, finish and milestone reminders |
| 6. Acceptance | Passed | Repeat audits on copies of 60, 218 and 1,653 Markdown files preserved file hashes |
| 7. Semantic benchmark | Passed | All eight proposed edits and eight holds matched the decision key |
| 8. Recovery | Passed | Private backups, interrupted writes, uncommitted text, archive moves, conflicting changes and worktree isolation |
| 9. Reviewer validation | Passed | Blocked all ten critical mutations and accepted all four controls |
| 10. Cost and release checks | Passed | Both providers matched 30 of 30 synthetic labels. The development suite passed on macOS |

## Validation details

The isolated development snapshot passed 2,084 tests on Node 24.22.1 with
Playwright, Chromium and gsd-core required. That count includes parallel work
outside the release. The release workflow checks the specific commit on Linux.

For a blind trial, provide the skill, guide and the case sheets in
[tests/fixtures/compact](../tests/fixtures/compact/) to a fresh reviewer.
Keep the answer keys separate until scoring. The Codex and Claude results
measure classification on these cases. They do not establish production
accuracy or the cost of generating and reviewing edits.

A disposable automatic edit reduced 244 bytes to 149. Rollback restored
the original and reopened review. In a separate trial, moving two reference
paragraphs out of a startup document reduced it from 59,735 to 56,176 bytes.
Loading both files added about 200 tokens compared with the original. Net
savings depend on reference usage and the cost of editing and review.

## Regression checks

For future changes, run these checks before and after each phase. Record
failures and skips. Review any changed golden output against the intended
behavior. Use the full suite before release.

```sh
npm run typecheck
git diff --check
bash -n bin/gsdt-compact
shellcheck -x bin/gsdt-compact
node --test tests/node/compact*.test.ts tests/node/npm.test.ts
node --test --test-name-pattern='oversized|rules text, repo values|are commands: package.json' tests/ts/doctor-output.test.ts tests/ts/p7-finish.test.ts tests/ts/p1-parity.test.ts tests/node/commands.test.ts
```

For the full local run, put `gsd_run` on PATH, set `GSD_PLAYWRIGHT_ROOT`
to a Playwright installation with Chromium and allow local test servers.

```sh
GSD_TEST_REQUIRE_BROWSER=1 GSD_TEST_REQUIRE_GSD=1 node --test --test-concurrency=5 'tests/node/*.test.ts' 'tests/ts/*.test.ts' 'tests/os/*.test.ts'
```
