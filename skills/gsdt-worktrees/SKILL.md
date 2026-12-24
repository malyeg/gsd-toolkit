---
name: gsdt-worktrees
description: "The gsdt-* shell commands that run GSD phases in parallel git worktrees — gsdt-start, gsdt-finish, gsdt-list, gsdt-doctor, gsdt-init, gsdt-bootstrap-repo, gsdt-planning-repair, gsdt-update, gsdt-migrate. Use when asked to start/begin/pick up a feature or phase, to finish/land/ship a phase, to see what phases exist or what is in flight, to set GSD up in a repo or start a new project (gsdt-init, never a bare /gsd-new-project or /gsd-ingest-docs), or to diagnose a broken .planning/ or worktree. These are shell commands run via Bash, distinct from the /gsd-* planning skills."
---

# gsd-toolkit — the shell commands around GSD

GSD's provider-native planning skills do the planning. This toolkit does everything around
them: one-command feature start/finish, a git worktree per phase, parallel-safe
phase claims, and provider-neutral command guards. Commands live in `~/.local/bin`; toolkit repo
is `malyeg/gsd-toolkit`.

Only relevant in a **GSD-fitted repo** — one with `.gsd.conf` and `.planning/`.
Check with `ls .gsd.conf .planning` before assuming. If it isn't fitted, the
answer is `gsdt-init`, not a manual setup.

**Never run `/gsd-new-project` or `/gsd-ingest-docs` in a repo without
`.gsd.conf`.** Run `gsdt-init` in the terminal instead: it installs the
toolkit's files first, then opens a session that runs the right one of the
two. Run alone, they write the plan without that setup. Claude has a
user-level hook (from `gsdt-setup`) that blocks it; Codex has no hooks, so
there this rule is the only guard.

**GSD skills that clash with worktrees.** In a GSD-fitted repo the guard
blocks these (Codex: these rules are the guard). Use the toolkit command:

| Don't run | Why | Run instead |
|---|---|---|
| `/gsd-autonomous` | every phase in one checkout; skips review, validate, secure | `gsdt-start --auto` per phase, or `/gsdt-flow --auto` in its session |
| `/gsd-manager` | several phases as background agents in one checkout | `gsdt-list --brief`, then `gsdt-start` per phase |
| `/gsd-workspace`, `/gsd-workstreams` | GSD's own isolation fights the toolkit's | `gsdt-start -n "<desc>"` |
| `/gsd-phase` (add), `--insert` | the claim is not pushed (number races), ROADMAP rows missing | `gsdt-start -n` / `gsdt-start --insert <N>` |
| `/gsd-phase --remove` | renumbers later phases that may have worktrees | only when `gsdt-list` shows no later phase in flight |

`/gsd-phase --edit` is fine, on the base branch. Not blocked, but take care:
`/gsd-ship` opens a PR without `gsdt-finish`'s gates — use `gsdt-finish --pr`
(`/gsd-pr-branch` is fine: `gsdt-finish --pr` uses its `-pr` branch).
`/gsd-complete-milestone` and `/gsd-cleanup` reshape ROADMAP.md and move phase
folders — only on the base branch with no phase in flight. `/gsd-quick` on the
base branch lands code without `gsdt-finish`'s checks — use it inside a phase
worktree.

Before `gsd-complete-milestone` archives anything, use the deep audit from
the milestone hook or run `gsdt-compact --audit --deep` if it is absent.
Surface actionable findings before archival. The audit is read-only and
does not block completion. Only compact files on explicit request.
`gsdt-finish` also checks phase Markdown before a merge or PR push.
For "what next", trust `gsdt-flow-next` over `/gsd-progress`.

## The rule that matters most

**Before every claim**, run `gsdt-list --brief` and read all phases and sessions.

| The work is… | Command |
|---|---|
| already a phase in the roadmap | `gsdt-start -p <N>` (attach) |
| genuinely new | `gsdt-start -n "<description>"` |
| a hotfix under an existing phase | `gsdt-start --insert <N> "<description>"` |

`gsdt-start "<description>"` with no flag is **refused** — deliberately. A bare
description used to claim, which made it far too easy to restate existing work
in fresh words and get a second phase for it. State the intent explicitly.

## The loop per feature

1. `gsdt-start -n "<desc>"` — claims a uniquely-numbered phase in `ROADMAP.md`
   (deterministic, auto-renumbers on a race with a parallel session), pushes
   the claim, creates `../<repo>-worktrees/phase-<N>-<slug>` off the base
   branch, and prints a safely quoted command for the configured provider.
2. **Relay that one-liner to the user** to run in a fresh terminal. Do not open
   a nested session, and do not do the phase work in the current session.
3. The default start opens the flow at the step reported by `gsdt-flow-next <N>`.
   It runs that step, shows what comes next, and waits. Invoke `gsdt-flow`
   again in the session for the next step. Add `--auto` to `gsdt-start` or
   the skill when the user asks to continue until required owner input, a
   blocker, or completion. Use `--no-flow` to open discuss-phase directly.
4. After the engine reports `done`, tell the user the phase is ready to land.
   Run `gsdt-finish` only on explicit user request, from the phase worktree,
   as the session's **last** action: it removes that directory after merging.

## Commands

| Command | Use |
|---|---|
| `gsdt-list <N>` | One phase: what it proved and what not (missing or old proofs, not tested, findings without an answer). Read-only. |
| `gsdt-list --brief` | Read-only phase numbers, titles, plan counts, stages, worktrees and sessions. Use `gsdt-list` for a table or `--compact` to clip cells. `--milestones` lists archives. `--milestone <v>` shows one milestone. |
| `gsdt-start` | `-n "<desc>"` new · `-p <N>` attach · `--insert <N> "<desc>"` decimal hotfix · `--slug` · `--brief <file>` (the agreed brief → `<P>-BRIEF.md`, committed on the phase branch) · `--repo <path>` · `--provider <name>` · `--agent-command <path>` · `--model <id>` · `--flow` / `--auto` / `--no-flow` · `--launch` / `--no-launch` (opens the session by default in a terminal; from an agent's shell, with no terminal, it only prints) · `--no-push`. A repo with a roadmap and no knowledge base gets one stderr line, `⚠ no knowledge base: phases skip the business steps … — run: gsdt-domain seed …`: tell the user, and run the seed only on their yes (or `study = off` to never). It never blocks the start. |
| `gsdt-finish [<N>]` | Land the phase. No argument = infer from the current worktree branch. Runs the repo's pre-merge check or its test suite first. `--pr` opens a GitHub PR instead of merging (worktree stays; re-run after it lands). |
| `gsdt-doctor` | Read-only health check: toolkit install, shims, `.planning` merge safety, planning-file coherence, worktree hygiene. Each finding names the command that fixes it, with a code; `--json` for scripts; `--fix` runs only the mechanical, undoable fixes, after asking. Also notes what GSD adds to the context. To fix findings with the user (incl. a too-big context), use the `gsdt-doctor` skill. |
| `gsdt-board [<folder>...]` | A page in the browser with every GSD repo on this machine: one card each — phases done, the phases in work with their next step, phases not marked done — and on top the Claude sessions waiting on the user. Refreshes itself; read-only; Ctrl-C stops it. `--json` prints the same once. Suggest it when the user asks for an overview of all projects. |
| `gsdt-repos [<folder>...]` | Same as `gsdt-doctor --all`: one read-only line per GSD repo on this machine (ok, or its finding codes). Repos come from `~/.config/gsd/repos` (added by `gsdt-init`/`gsdt-start`/`gsdt-finish`) plus any folder given. |
| `gsdt-init` | Repo with no GSD → ready for `gsdt-start`. Use `--providers claude,codex` for a provider set and `--provider codex` to choose the planning session. In a terminal it opens that session (`/gsd-new-project` / `/gsd-ingest-docs`); from your shell (no terminal) it prints the command — have the user run it, or run the printed skill in this session. `--ui` / `--no-ui` say whether the project has screens; `--study` / `--no-study` whether the agent studies the business before each phase (`--no-study` writes `study = off`). A terminal asks both. A new project's roadmap starts with the reserved phases it prints ("Foundation", then "Design system"): keep them first when you make the roadmap. The tech stack is the owner's choice: before the requirements, `gsdt-stack init`, show the owner the options per part (the `gsdt-stack` skill), and `gsdt-stack approve` only after their yes; a closing line `⚠ the tech stack is not approved by the owner yet …` means the Foundation phase asks first. With study on (the default), once the plan is ready `gsdt-init` runs `gsdt-domain seed` itself: the knowledge base is filled in its own `batch-<date>-domain-seed` worktree, a clean seed lands itself, and its report (`.planning/domain/SEED-REPORT.md`: what the roadmap misses, what is wrong, what would make it better) is named at the end. Run it later with `gsdt-domain seed` (main checkout) when `gsdt-init` says so. |
| `gsdt-stack` | The project's tech stack, the owner's choice: `init` writes the stub of `.planning/STACK-CHOICE.md`, `status [--json]` says where it stands, `approve [--by "<who>"]` records the owner's yes (only after it). Main checkout or a phase worktree. The `gsdt-stack` skill says how to choose with the owner. |
| `gsdt-personas` | The project's people, `.planning/PERSONAS.md`: `init` writes the stub, `status [--json]` says what is filled and what is wrong, `show [<Name>] [--json]` prints the people to paste. Nobody approves it. |
| `gsdt-film` | A video of a phase for the client: `init [<N>] [--version <name>]` writes `<P>-FILM.md` (or a version's copy to translate), `check [<N>]` is the lint (no browser), `run [<N>] [--part main\|other] [--scene <id>] [--version <name>]` films and joins (the base, then each version of `PERSONAS.md` `## Film`), `status [<N>] [--json]` reads the state, `journey [<name>] [--list]` joins filmed scenes of several phases (`.planning/FILM-JOURNEYS.md`). Needs Playwright and `ffmpeg`; videos go outside the repo. |
| `gsdt-accept` | The owner test of a phase with screens: `run <N>` (in the phase worktree; the flow's `acceptance` step), `overrule <N> <A-id> --by "<who>: <why>"` (only after the owner's yes), `status <N>`; `audit` tests a closed phase or an app with no phase, gates nothing, and writes `FIXES.md` for `gsdt-batch --file`. The `gsdt-domain` skill, part accept, says how. |
| `gsdt-bootstrap-repo` | Just the file installation `gsdt-init` wraps. Idempotent. |
| `gsdt-planning-repair` | Reconcile `ROADMAP.md` + `STATE.md` after a union merge, recompute counters. `--check` = CI guard, `--commit` = land the repair. Runs automatically from `gsdt-finish` and the `post-merge` hook. |
| `gsdt-update` | Install the newest toolkit release (keeps the chosen agents), then the latest gsd-core. `--check` only compares versions; `--no-core` skips gsd-core. |
| `gsdt-migrate` | A repo set up before 0.10.0 (old `gsd-*` command names; the commands refuse it, doctor says T090): plain = dry run, `--apply` moves it (never commits), then commit. Each teammate runs `--apply` once in their clone. |

Every command self-documents: `gsdt-start --help`, `gsdt-finish --help`, ….
Prefer them over chaining the manual steps — they carry parallel-session race
handling the manual path lacks.

## Rules that bite if ignored

- **One feature = one phase = one worktree.** Configured providers may hand the
  same phase between sessions. Never run simultaneous mutating sessions in the
  same folder or branch. Never feature work in the main checkout.
- **Touch only your own phase** in `ROADMAP.md` / `STATE.md`. Never renumber or
  edit someone else's. Merges auto-resolve via the `merge=gsd-planning` driver.
- **The command-level guard blocks misplaced or premature commands** (phase
  setup off the base branch, per-phase commands outside their
  `phase-<N>-*` worktree, execution before install completion). Follow the
  reported prerequisite; location is only one possible cause. The guard runs
  through supported GSD shell routes; arbitrary direct shell commands can
  bypass those routes. `GSD_SKIP_GUARD=1` bypasses it; use only when the user
  asks. Claude's native hook provides optional early feedback.
- **With `flow = strict` in `.gsd.conf` the guard also enforces the phase
  order.** `/gsd-plan-phase` needs the discuss artifact (`<P>-CONTEXT.md`),
  `/gsd-execute-phase` needs the cross-AI review (`<P>-REVIEWS.md`; `--gaps-only`
  exempt), `/gsd-secure-phase` needs the code review (`<P>-REVIEW.md`), for a
  phase with a UI-SPEC `<P>-UI-REVIEW.md`, `/gsd-verify-work` of a phase with screens needs the owner test (`<P>-ACCEPTANCE.md`), and the test audit
  (`/gsd-validate-phase`: `<P>-VALIDATION.md` compliant or audited). A block names the step to run first.
  Do the step; never work around it.
- Repo settings live in `.gsd.conf`. `scripts/gsd-*.sh` are frozen shims that
  delegate to the toolkit — never edit them.

## When something looks wrong

Run `gsdt-doctor` first and report what it says. In a `flow = strict` repo it
also lists every merged phase that skipped a mandatory step (T040) — that is
the backlog, not something to fix from the main checkout. `.planning/` looking
contradictory after a merge is the known failure mode — `gsdt-planning-repair
--check` confirms it, `--commit` fixes it.
