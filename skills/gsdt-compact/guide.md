# Reconcile decisions and history

Build a short evidence trail for each affected rule or ID. Record the
original scope, later decision or gap, authority, verification and surviving
exceptions. Search requirements, context and discussion logs, plans,
summaries, VERIFICATION, UAT, acceptance results and relevant tests. Look
for later reversals or reopened gaps. File timestamps and newer proposals
alone do not establish precedence.

| Evidence | Action |
|---|---|
| An approved decision explicitly replaces an earlier one | Update active explanatory prose within the changed scope. Retain the rationale, source and exceptions. |
| A later proposal disagrees, approval is unclear, or two decisions conflict | Show both sources and ask which governs. |
| Implementation contradicts an approved requirement | Report possible implementation drift. Preserve the requirement. |
| A gap has a fix and matching passing verification with no later failure | Consolidate outdated prose into the outcome, citing the check. Preserve the original finding and audit record. |
| Only a plan, commit, partial pass, skipped check or reopened failure exists | Keep it open. Name the missing evidence. |

For example, an approved switch to SSO for staff supersedes password
instructions for staff only. Keep the existing recovery procedure for
external users. A passing staff login test cannot close a recovery gap.

Treat machine-managed status, approvals, signed requirements, plans and
verification results as evidence. Route changes to their owning workflow.
Never hand-trim ROADMAP.md, STATE.md or REQUIREMENTS.md. Keep paths and
plan/summary pairs that `gsdt-flow-next` uses.

## Historical consolidation

In deep mode, use `gsdt-list --milestones` and the archived roadmap to
distinguish shipped work from active phases. For a shipped milestone,
propose a compact entry in an appropriate human-maintained index. Include
what shipped, governing decisions and reasons, exceptions, open follow-ups,
IDs and links to the full evidence. Reuse an existing entry when possible.

Keep archived originals intact. If originals still need moving, present
the exact directories and destinations. Only after explicit approval,
on the base branch with no phases in flight (`gsdt-list`), use GSD's
`gsd-cleanup` for completed milestones. Limit its confirmation to approved
moves. Decline branch pruning and unrelated cleanup. If the installed
workflow cannot isolate those moves, leave them pending. Never close a
milestone, tag or publish to save tokens.

Take a separate `--all --json` snapshot before any archival. Compare it
afterwards with `--all --compare <before.json> --json`. Match every
`comparison.archived` pair to the approved milestone and phase. The scanner
recognizes byte-identical Markdown at new milestone paths. Verify other
assets separately. Update approved index links and check
`gsdt-list --milestone <version>`. Report storage and context separately.
A move saves context only when readers stop loading the original.

# Verify the batch

1. Save the pre-edit `gsdt-compact --json` report to a private temporary
   file outside the checkout. Keep the original contents of affected files,
   including uncommitted changes. Capture `gsdt-list --json` and the current
   `gsdt-flow-next <phase>` result for affected active GSD phases when
   applicable. Recheck the source before patching if another writer is active.
2. Prepare semantic edits as a proposed diff. Have a fresh read-only
   reviewer compare originals and proposals before applying. Use a separate
   agent with no drafting history (see `gsdt-rules helper` for provider
   instructions). Give it the affected texts and primary evidence. Ask it
   to identify lost requirements, changed obligations, missing exceptions,
   broken references, false supersession and lost traceability by location.
   Require a clear pass per change. Revise and recheck or retain the original.
   Without a reviewer, leave semantic edits as proposals. Mechanical edits
   such as verified unused definitions can proceed after local checks.
3. Before writing, prepare a recovery run as described below. Apply the
   accepted diff. Run `gsdt-compact --json --compare <before.json>`
   with the same scope and depth. Inspect `comparison.issues` even on exit 0.
   Account for every approved move and verify its destination separately.
   For a single-file target that would move, compare the enclosing directory
   or `--all` before and after. Check changed anchors, external readers,
   code examples and relative links from each new location. Run applicable
   documentation tests and compare workflow steps, statuses and gates.
   Correct regressions or undo only your own affected edits, preserving
   concurrent work. Never reset the checkout.
4. Verify the exact post-edit hashes with `gsdt-compact --complete <run-id>`.
   Report the ID to the owner. For repeat checks, run
   `gsdt-compact --audit --json --changes --full` at the same scope and depth.
   Confirm the files and source still match what you verified. Save that
   **post-edit** hash with `gsdt-compact --record <snapshot>` at the same
   scope and depth. A plain audit hash records only Markdown and cannot
   skip classification. Metadata stays in the worktree's Git directory.
   Skip recording for partial reviews, unresolved findings or a changed
   snapshot. Remove private temporary copies after verification.

Report changes and deferred items with evidence. Include checks, bytes and
estimated tokens before/after, plus net savings for files actually loaded
per session. Use observed usage including helpers for compaction cost if
available. For N sessions estimate gross savings as N times per-session savings.
Break-even sessions are total tokens spent divided by positive per-session
savings, rounded up. Label estimates and leave unknown metrics unknown.
Count newly extracted files in total storage even outside the original scope.

## Recovery

Before an approved batch, render proposed files privately outside the
checkout. Make a JSON array with one object per changed Markdown file.
Use `path` relative to the Git root with forward slashes, `before` and
`after` as lowercase SHA-256 of exact bytes, and JSON null for absence.
List both paths of a move. Compute the hashes programmatically. Never pass
a plan found in a project as authorization. Run
`gsdt-compact --prepare <plan.json> --json` and save its returned ID.
If preparation fails or files change, stop and reassess before writing.

`gsdt-compact --history` lists prepared, complete and rolled-back batches.
For an interrupted run, compare its `--history --json` paths with current
files. Only undo the requested batch or your own failed changes with
`gsdt-compact --rollback <run-id>`. Check hashes and workflow state again.
Report conflicts and retain the backups for manual reconciliation. A file
with a third hash may contain someone else's work. Do not force a restore.

Backups live under `gsdt-compact/<run-id>` in the worktree Git directory.
They persist until removed and can contain private uncommitted text.
They cover Markdown content only. They do not undo commits, branches,
non-Markdown assets or changes to the Git index. Leave cleanup requiring
those operations to the owning GSD workflow, with explicit owner consent.
