# gsd-toolkit

[![tests](https://github.com/malyeg/gsd-toolkit/actions/workflows/tests.yml/badge.svg)](https://github.com/malyeg/gsd-toolkit/actions/workflows/tests.yml)
[![release](https://img.shields.io/github/v/release/malyeg/gsd-toolkit)](https://github.com/malyeg/gsd-toolkit/releases)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**Run GSD phases in parallel, each in its own git worktree, with any coding agent.**

gsd-toolkit is a set of commands (TypeScript, on Node.js) built around
[GSD](https://www.npmjs.com/package/@opengsd/gsd-core) (Get Shit Done), a
planning workflow for AI coding agents. GSD plans and runs phases. The
toolkit lets you run many phases at once without them stepping on each
other, and turns the multi-step chores around each phase into single
commands.

- [Features](#features)
- [Quick start](#quick-start)
- [Requirements](#requirements)
- [Commands](#commands)
- [Providers](#providers)
- [Configuration](#configuration)
- [What it adds to your repo](#what-it-adds-to-your-repo)
- [Install](#install)
- [How it stays safe](#how-it-stays-safe)
- [Documentation](#documentation)
- [Development](#development)

## Features

- **One phase, one worktree.** `gsdt-start` claims a phase, pushes the claim,
  creates a `phase-<N>-<slug>` worktree and opens an agent session in it.
  `gsdt-finish` tests, merges it back, pushes and cleans up.
- **Safe in parallel.** Two sessions claiming at once get different phase
  numbers. A merge conflict aborts cleanly and never leaves the base branch
  broken. Each worktree gets its own dev port.
- **No broken planning files.** A custom merge driver and a repair step keep
  `.planning/ROADMAP.md` and `STATE.md` correct when phases finish in
  parallel ([how](docs/planning-merge.md)).
- **Works with more than one agent.** Claude Code and OpenAI Codex are built
  in, and `custom` covers any other CLI. Agents can hand one phase over to
  each other.
- **A guard that enforces the rules.** It refuses work in the wrong worktree
  or out of phase order, and blocks steps whose required artifacts are
  missing. The commands check it themselves; agent hooks are only an extra
  layer.
- **The whole phase, in order.** `gsdt-flow-next` reads the phase folder and
  says which step is next: discuss, plan, cross-AI review, execute, UI
  checks, the owner test, verify, and finish. It can resume at any point.
- **An analyst before the questions.** In a repo with a knowledge base,
  each phase first studies its field, writes the requirements itself, has a
  second agent check them, and asks you one sheet of decisions. What it
  learned is kept in `.planning/domain/` for the next phase. `gsdt-init` asks
  whether you want this; on yes it fills the knowledge base right after the
  plan (`gsdt-domain seed`), lands it by itself when clean, and leaves a short
  report of what the roadmap misses, what is wrong and what would make it
  better.
- **The tech stack is your choice.** In a new project the research only
  proposes a stack. Before the requirements and the roadmap, the agent shows
  you the options for each part (database, hosting, sign-in, …) in plain
  words, with its pick, and writes down your choice in
  `.planning/STACK-CHOICE.md` after your yes (`gsdt-stack approve`). The
  Foundation phase asks first when that did not happen.
- **A video of each phase.** `gsdt-personas init` writes the project's people
  and their world in `.planning/PERSONAS.md` (the agent fills it; nobody
  approves it). The screen design takes its user from that file, and the
  owner test plays those people. `gsdt-film init <N>` writes the phase's film file from its
  jobs and examples, and `gsdt-film run <N>` plays it in a headless browser
  and puts together a main video and an "other cases" video, with captions,
  in a folder outside the repo. A scene that shows test-looking data, a raw
  id, an error or a spinner is left out, not hidden. When the project asks,
  each video is filmed again in other versions (another language, a dark
  look), and `gsdt-film journey` joins filmed scenes of several phases into
  one story. It needs the project's Playwright and `ffmpeg`.
- **UI quality gates.** For phases with screens: a design system whose look
  you pick from three built style options, who the user is and the jobs they
  come to do, a sketch of that job, a real-browser check at three widths that
  also walks each job step by step and holds every color and font to the
  style page, a review of looks and of ease, and your sign-off, before the
  phase can land.
- **An owner test by someone who never saw the code.** After the look, the
  repo's reviewer reads what was agreed (the phase's requirements, the user
  and the jobs), writes its own test scenarios in plain words, the toolkit
  walks them in a browser, and the reviewer judges the pictures: pass, fail
  or unclear for each (`gsdt-accept run`). A fail goes back to the builder,
  or you accept it (`gsdt-accept overrule`); you are asked only the unclear
  lines when you try the phase. `gsdt-accept audit` runs the same test on a
  closed phase or an app built before it, and writes a fix list.
- **Cheaper small tasks.** `gsdt-batch` runs a list of quick tasks in one
  batch worktree, and `gsdt-batch-report` shows what it cost.
- **A health check.** `gsdt-doctor` finds setup problems and names the
  command that fixes each one. It also shows what GSD adds to your context,
  and what you could hide.

See [docs/features.md](docs/features.md) for the full list.

## Quick start

```sh
# 1. Install (also installs gsd-core for your agent if it is missing)
curl -fsSL https://raw.githubusercontent.com/malyeg/gsd-toolkit/main/install.sh | bash

# 2. Set up a repo and make its plan
cd ~/projects/my-app
gsdt-init                # asks: screens, study the business;
                         # then the plan (you choose the tech stack first),
                         # then (on yes) the knowledge base

# 3. Work on a phase
gsdt-start -p 1          # an existing phase; or: gsdt-start -n "description" for new work
# ... run /gsdt-flow again for each next step (Codex: $gsdt-flow) ...
gsdt-finish              # test, merge, push, remove the worktree

# Any time
gsdt-list                # what is in flight
gsdt-list 7              # what phase 7 proved, and what not
gsdt-board --attention   # questions and follow-ups across repos
gsdt-board               # searchable local dashboard
gsdt-doctor              # what is wrong, and how to fix it
```

> **On 0.10.x (the bash version)?** Run `gsdt-update`: it moves you to the 0.11.0 npm package.
> Your repos need no change. See [Moving from 0.10.x](#moving-from-010x).
>
> **Upgrading from 0.9 or older?** The commands are now `gsdt-*` (`gsd-start`
> → `gsdt-start`, …); `gsd-*` is gsd-core's prefix. Run the old `gsd-update`
> one last time, then in each repo `gsdt-migrate` (shows the changes),
> `gsdt-migrate --apply`, and commit. See [docs/migration.md](docs/migration.md#0100-commands-renamed-to-gsdt-).

`gsdt-start` opens the current step by default. After it finishes, the agent
shows what comes next and waits. Run `/gsdt-flow [N]` again to take that step
(Codex: `$gsdt-flow [N]`). Add `--auto` to the skill or to `gsdt-start` to keep
going until a required owner decision, a blocker, or the phase is done. Pass
`--auto` again when starting a new run in that mode.

If verification goes stale after a fix, stay in the phase worktree and run
`gsdt-flow-next <N>`. It directs you to `/gsd-execute-phase <N>` to refresh
verification. Completed plans stay complete. If acceptance checks still
block the phase, follow `/gsd-verify-work <N>` there. `gsdt-finish` keeps
the worktree when either check fails, including on a push retry.

Every command has `--help`. The full order of a phase, and which steps run
in the worktree vs the main checkout, is in
[docs/command-order.html](docs/command-order.html) (open it in a browser).

## Requirements

- macOS, Linux or Windows (no WSL needed; see [Windows](#windows))
- Node.js 24 or newer (with `npm` and `npx`; gsd-core needs it too)
- Git. On Windows, [Git for Windows](https://gitforwindows.org): its `sh`
  runs the repo scripts and hooks.
- At least one agent CLI: [Claude Code](https://claude.com/claude-code) or
  [Codex](https://github.com/openai/codex)
- Optional: `gh` (`gsdt-finish --pr`), `curl` (the ClickUp API through `gsdt-tracker`,
  and the release-line update check; Windows 10+ ships it),
  [Playwright](https://playwright.dev) (`gsdt-ui check`, for phases with screens)

Python, Perl and `jq` are not used at runtime. `curl` is optional, as listed.

## Commands

**Daily use**

| Command | What it does |
|---|---|
| `gsdt-init` | Sets up a repo from zero, then opens the session that writes the plan (`/gsd-new-project`, or `/gsd-ingest-docs` when docs exist). It asks whether the project has screens and whether the agent should study the business before each phase (on yes it seeds the knowledge base right after the plan). A new project's roadmap starts with reserved phases: "Foundation" in a repo with no code yet, then "Design system" in a project with screens. The session is told, and `gsdt-init` checks the roadmap when it closes. |
| `gsdt-start` | Claims a phase and opens a session in its worktree. `-n "desc"` for a new phase, `-p <N>` for an existing one, `--insert <N>` for a hotfix, `--brief <file>` to save the agreed brief in the phase, `--provider <name>` to pick the agent, `--auto` to continue through the flow until owner input, a blocker, or completion. |
| `gsdt-list` | Shows phases, plan progress, worktrees, next steps and Claude or Codex sessions. Use `--brief` for the full list without table borders, `--attention` for follow-ups, `--milestones` for history or `--milestone v1.0` for one milestone. |
| `gsdt-board` | Search repos, phases and sessions. Refreshes every 15 seconds while visible. Ctrl-C stops it. `--attention` prints a terminal report with the oldest questions first. |
| `gsdt-finish` | Tests, merges into the base branch, pushes, then removes the worktree and branch. `--pr` opens a GitHub PR instead. |
| `gsdt-doctor` | Checks the repo's setup and names the fix for each finding. Prints findings, newer versions and notes that need action, plus one line counting the checks that passed; `--verbose` lists them all. `--json` for CI; `--fix` runs the safe fixes (incl. `git worktree prune` for stale worktree records) after asking. |
| `gsdt-update` | Installs the latest toolkit release from GitHub and updates gsd-core. `--check` compares versions. `--verbose` includes the installation path and release source. |

Both views are read-only. Reply in the named session. For claimed phases
the queue suggests a recovery check. For phase 7, run `gsdt-list --recover 7`
from the main checkout to inspect the checkpoint, edits and sessions. Check for writers
missed by hooks before attaching.

Use `gsdt-list --schedule` to preview parallel work. Only the first wave is
ready by dependency. Check for overlapping files and writers, then start
each selected phase in its own worktree. Rerun after prerequisites land.

**Occasional use**

| Command | What it does |
|---|---|
| `gsdt-memory --help` | [Manage optional shared notes](docs/memory.md), record phase decisions, recall relevant topics and [compare token use and cost](docs/memory-benchmark.md). Selective recall reminders are off by default. |
| `gsdt-compact [PATH] [--deep] [--verbose]` | Summarize Markdown size and recommend fixes for repeated prose, unused link definitions and missing targets. [See the agent workflow](#compact-markdown) for edits. |
| `gsdt-batch` | Runs one small job or several quick tasks as one batch, in its own `batch-*` worktree and a fresh session. One small job in a plain sentence goes straight in (test, fix, commit); for several it scouts files first, sends tiny items to `gsd-fast`, and reports the cost. Land it with `gsdt-finish batch-…`, or let a clean batch land by itself (`--finish`, or `batch_finish = auto` in `.gsd.conf`). Use it instead of `/gsd-quick-batch`. |
| `gsdt-batch-report` | Tokens a batch used, per role and per item (read-only, from Claude Code's transcripts). |
| `gsdt-domain` | The project's knowledge base (`.planning/domain/`): `seed` fills it once (in its own batch worktree; `gsdt-init` runs it after the plan, and a clean seed lands itself); `status`, `facts`, `sources`, `skill` show it; `fold` and `resolve <key>` care for it in the main checkout. |
| `gsdt-reqs` | A phase's requirements: `review N` runs the gap reviewer on the phase's requirements draft, `approve N` turns the draft into the phase's SPEC after your yes. Runs in the phase worktree. |
| `gsdt-stack` | The project's tech stack, your choice: `init` writes the stub of `.planning/STACK-CHOICE.md`, `status` shows the parts and what is open, `approve` records your yes (the agent runs it only after you said yes). Main checkout or a phase worktree. |
| `gsdt-accept` | The owner test of a phase with screens: `run N` (the reviewer, who never saw the code, tests the screens against what was agreed), `overrule N <A-id>` (a fail you accept, after your yes), `status N`. `audit` tests a closed phase or any app with no gate, and writes `FIXES.md` for `gsdt-batch`. |
| `gsdt-personas` | The project's people, `.planning/PERSONAS.md`: `init` writes the stub, `status [--json]` shows the people and what is wrong, `show [<Name>] [--json]` prints them for a step to paste. Nobody approves it. |
| `gsdt-film` | A video of a phase: `init [<N>] [--version <name>]` writes `<P>-FILM.md` (or a version's copy to translate), `check` is the lint, `run [<N>] [--part main\|other] [--scene <id>] [--version <name>]` films and joins (the base, then each version), `status` reads the state, `journey [<name>] [--list]` joins filmed scenes of several phases. Needs Playwright and `ffmpeg`. |
| `gsdt-tracker` | A standalone ClickUp tool: reads and updates tickets ([docs/trackers.md](docs/trackers.md)). Works in any repo, GSD or not; GSD never runs it. |
| `gsdt-screens` | [Screen checks and review records](docs/design-review.md). Use `validate` before planning, `audit` before acceptance and `findings` to inspect progress. |
| `gsdt-ui` | UI quality steps for phases with screens: design, layout (the user, the jobs, the sketch), browser check and job walk, review, approval. `gsdt-ui walk <file>` walks the jobs of screens you already have. |
| `gsdt-foreman <N>` | **For a fake project only** (experimental, known faults): runs a phase from its brief to "ready to finish" and stops for your decisions. Runs `gsdt-finish` only after your yes to that commit. `questions`, `answer`, `status`. Not on Windows. |
| `gsdt-planning-repair` | Fixes `ROADMAP.md` / `STATE.md` after a bad merge. `--check` for CI. |
| `gsdt-bootstrap-repo` | Writes the repo files (config, shims, instruction blocks). Called by `gsdt-init`; safe to re-run. |
| `gsdt-rules` | Prints the workflow rules of the installed release, which agents load at the start of a session. |
| `gsdt-notify` | Shows a desktop notification when a Claude session in a set-up repo waits for you (a user hook `gsdt-setup` adds; `GSD_NOTIFY=off` turns it off). |
| `gsdt-codex-wait` | Waits out a Codex usage limit, then runs the command again. |
| `gsdt-setup` | Machine setup after `npm i -g`: skills and the Claude user hooks for each agent, and gsd-core where it is missing. Safe to re-run. |
| `gsdt-migrate` | Moves a repo set up before 0.10.0 to the `gsdt-*` names. Use `--check` for CI or `--apply` to change files and offer a commit. The separate `--instructions` mode summarizes a pending [migration to shared instructions](docs/migration.md#shared-instructions-for-codex-and-claude-code). Add `--verbose` to see the full proposed file. |

**Called by other commands:** `gsdt-wt-new`, `gsdt-wt-finish`,
`gsdt-worktree-guard`, `gsdt-flow-next`, `gsdt-planning-merge` (the git merge
driver) and `gsdt-derive-port` (per-worktree dev ports).

### Agent skills

`gsdt-setup` also adds these skills to each agent, so you can ask in plain
words instead of typing commands:

| Skill | Use it to |
|---|---|
| `gsdt-worktrees` | Start, finish, list or set up phases with the commands above. |
| `gsdt-flow` | Run the current phase step, then report what comes next. Use `--auto` to continue through subsequent steps until owner input, a blocker, or completion. |
| `gsdt-doctor` | Run `gsdt-doctor` and fix what it finds, asking first. |
| `gsdt-tracker` | Read, update, create or search ClickUp tickets with the standalone `gsdt-tracker`. |
| `gsdt-batch` | Run a batch of small tasks (started with `gsdt-batch`). |
| `gsdt-compact` | Shorten Markdown, reconcile later decisions and verified gaps, and review historical material. Starts with a read-only audit. |
| `gsdt-idea` | Start from an idea or a rough requirement: talk it through, then get the agreed brief and the `gsdt-start` line. Claims nothing until you run that line. |
| `gsdt-domain` | Be the business analyst: learn the project's field once (the seed), then for each phase study, write the requirements, get them reviewed, and ask you only what the owner must decide. When the screens are built: the owner test (what to do with a fail) and the audit of a closed phase or an old app. |
| `gsdt-stack` | Choose the tech stack with you: your givens first (accounts you pay for, who maintains it, budget, deadline, where the data lives), then 2–3 options per part in plain words with a pick, the hard-to-change ones one question at a time. |
| `gsdt-film` | Make the video of a finished phase: draft the project's people and their world, write the phase's film file (scenes, steps, captions in the product's words, real-looking data), run the check and the film, fix the take or report the product bug it shows, and take the one look at the tile sheet. |
| `gsdt-quality` | Prove the work with the cheapest check that really proves it: choose the test level for each behavior, keep a tight test loop while building, find the cause of a failure that comes and goes, and run every required check at a gate. It never drops or weakens a check. |
| `gsdt-design` | [Design and test screens](docs/design-review.md) with task-based patterns, prototype critique and independent exploration of the built app. |
| `gsdt-ux` | Make screens easy to use: take the user from the personas and agree their jobs before a sketch, pick the right pattern (a popup or its own page, a dropdown or a search), judge the built jobs with fresh eyes, or audit a screen you already have and get a fix list. |

### Compact Markdown

In a Git checkout, use `$gsdt-compact` in Codex or `/gsdt-compact` in Claude.
The default audit covers agent instructions (also `.claude/rules/` and
`.claude/agents/`), skills and active planning files.
A path limits the scope. Use `--all` for project Markdown, `--deep` for
cross-file comparisons and historical review, or `--full` to include files
unchanged since the last verified run.

| Agent request | Result |
|---|---|
| `$gsdt-compact --deep` | Review repetition, conflicting instructions, decisions and gaps without editing. |
| `$gsdt-compact docs/ --apply` | Propose a batch and wait for approval before editing. |
| `$gsdt-compact AGENTS.md --auto` | Apply high-confidence cuts. Leave changes to behavioral rules for approval. |

Semantic edits require independent review. Deletions of whole files,
archival, requirement changes and conflicting decisions need explicit
approval. `gsdt-doctor` can suggest a review of oversized files.

Two points in the workflow now include automatic, read-only checks.

- **Phase finish.** At `step=done`, `gsdt-flow` runs `gsdt-compact --audit`
  before offering the finish command. When you authorize `gsdt-finish`,
  it checks the current phase files before merging or pushing a PR.
  A clean check stays quiet. Push retries do not repeat it.
- **Milestone completion.** On the base branch, the Codex and Claude guard
  hooks run a deep audit when you invoke `gsd-complete-milestone`. This
  catches repeated passages across active files before they move into
  the archive. If no hook result is available, the toolkit rules tell
  the agent to run `gsdt-compact --audit --deep` before archiving.

Findings and scan errors are advisory. Neither check edits files, records
a review baseline or authorizes a merge. Direct calls to the upstream
`gsd_run query milestone.complete` bypass the skill hooks.

In the terminal, `gsdt-compact` prints a read-only table of file counts,
files to review, bytes and estimated tokens by group. **To review** counts
files that need checking against the last recorded snapshot. On a first
run it includes every file, even when the scan finds no issues.

The summary shows one example per finding type and suggests next steps.
Use `gsdt-compact --verbose` for every file and finding, or
`gsdt-compact --deep` to check for repetition across files. Run the
suggested `--apply` request in Codex or Claude to review proposed edits.

Run `gsdt-compact --all --deep --json` for a mechanical report. Git supplies
tracked and non-ignored untracked Markdown. The scanner skips symlinks
and common dependency and build directories, estimates tokens as bytes
divided by four, and checks relative Markdown links and exact repeats of 32+
characters in paragraphs, list items and table cells. Unlinked documents may still have readers.

Only the agent handles `--apply` and `--auto`. Ordinary snapshots cover
selected Markdown. For repeat checks, verify `gsdt-compact --audit --json --changes`
and save its hash with `gsdt-compact --record <snapshot>` at the same scope
and depth. Hashes and dependencies stay in the worktree's Git directory.
Repeat scans check files, links and requirement IDs. Exact matches return
`unchanged`. Otherwise `reason` says why the full result came back, for
example an uncommitted file outside the scope. Use `--full` for changed external decisions or ignored inputs.
Verify new edits. See `gsdt-compact --help` for snapshot options.

Before approved edits the skill saves local Markdown originals, including
uncommitted text, under the worktree's Git directory. Use
`gsdt-compact --history` to find a run. `gsdt-compact --rollback <run-id>`
restores its original files and removes files created by the batch. It
refuses conflicting content. Stop concurrent writers first. Backups persist
locally and may contain sensitive text. Rollback leaves the Git index,
commits and non-Markdown assets alone.

## Providers

| Provider | Instructions file | Skills folder | Native hook |
|---|---|---|---|
| Claude Code | `AGENTS.md` | `~/.claude/skills` | yes (optional) |
| OpenAI Codex | `AGENTS.md` | `~/.agents/skills` | no (the command guard still applies) |
| `custom` | `AGENTS.md` | none | no |

```sh
gsdt-init --provider claude
gsdt-init --providers claude,codex --provider codex   # install both, start with Codex
```

One phase can move between agents: `gsdt-start -p 7 --provider codex` reuses
the phase's worktree and work. Take turns, though: only one agent may write
in a worktree at a time. Run agents in parallel on *different* phases.

Codex only, opt-in: `gsdt-setup --cache-timer` adds an estimated prompt-cache
countdown to the Codex footer (pick it once in `/statusline`;
`--no-cache-timer` removes it).

Claude Code 2.1.277+ reads `AGENTS.md` directly when no Claude-specific
instruction file takes precedence. See [provider details](docs/providers.md).
For existing projects, run `gsdt-migrate --instructions --all-worktrees`
to report migration status across registered worktrees against the local base
branch without fetching. On a dedicated branch based on the current base, run
`gsdt-migrate --instructions` for a short summary of pending files or blockers.
Use `gsdt-migrate --instructions --verbose` to preview the full proposed
`AGENTS.md`, then run `gsdt-migrate --instructions --apply` after review.
Both preview commands are read-only. Applying requires clean, tracked inputs,
with an exception for recognized generated Claude instruction files in an
initialized repo. It backs up those files automatically and leaves the changes
unstaged. Land the migration on the base and sync other worktrees, reconciling
any unique instruction edits manually. See the
[migration guide](docs/migration.md#shared-instructions-for-codex-and-claude-code).

## Configuration

Each repo has a committed `.gsd.conf`. Every key is optional and falls back
to auto-detection.

```ini
providers = claude,codex      # installed agents; the first is the default
review_provider = codex       # who does the cross-AI plan review: claude, codex, agy (Gemini) or custom
flow = strict                 # enforce the phase step order
compact_at = 300000           # compact agent sessions at this many tokens (default)
study = off                   # no study / requirements steps, even with a knowledge base
```

Base branch, worktree folder, install and test commands, models, UI gates
and more are listed in the
[configuration reference](docs/providers.md#configuration-reference).

## What it adds to your repo

All logic lives in the installed toolkit. A repo carries only:

- **`.gsd.conf`**: the settings above.
- **`.gsd/INSTRUCTIONS.md`**: the repo's settings, a few core rules, and a
  pointer to `gsdt-rules` for the rest. An update changes the rules in every
  repo, with no step there. All providers share one marked block in
  `AGENTS.md`. Setup preserves text outside the markers. Either root `CLAUDE.md`
  or `.claude/CLAUDE.md` stops setup and phase work, regardless of
  capitalization of the file or directory. [Preview the migration](docs/migration.md#shared-instructions-for-codex-and-claude-code)
  with `gsdt-migrate --instructions`.
- **`scripts/gsdt-*.sh`**: small, frozen scripts that call the installed
  commands, so `package.json` scripts and hooks work on every checkout.
  Git for Windows' `sh` runs them on Windows.
- **`.gitattributes`** and a `post-merge` hook: the planning merge driver
  and repair.
- **`scripts/gsdt-premerge-check.sh`** is an optional [custom validation
  hook](#custom-validation-hook). Without it, `gsdt-finish` runs the project's
  tests; with neither it stops, unless `.gsd.conf` says `test = none`.

### Custom validation hook

`gsdt-finish` runs `scripts/gsdt-premerge-check.sh <branch> <base>` before
merging and again before pushing. Set `premerge` in `.gsd.conf` to use a
different script. A path that
does not exist stops the finish. Make it executable on macOS and Linux. Windows runs it
through Git's `sh`. A nonzero exit stops the finish and keeps the worktree.

The hook receives two environment variables on each call.

| `GSDT_VALIDATION_STAGE` | `GSDT_VALIDATION_DIR` (absolute path) | Hook working directory |
| --- | --- | --- |
| `before-merge` | Checkout of the phase or batch branch at its tip | Main checkout |
| `combined` | Detached checkout of the merge result, including any remote changes merged on a push retry | Same as `GSDT_VALIDATION_DIR` |

Start the script with `cd "$GSDT_VALIDATION_DIR"`. A script that goes to its
own folder instead (`cd "$(dirname "$0")/.."`), or stays where it was started,
tests the main checkout in the `before-merge` run: the old code, without the
phase. That run can then pass and prove nothing. Such a script is right only in
the `combined` run, before the push, because the merged code's own copy runs
there, when the merged code has one.

Use `git -C "$GSDT_VALIDATION_DIR" rev-parse HEAD` to identify the commit
under test. The branch argument stays the same even when Git detaches the
worktree, so looking up the branch in `git worktree list` can miss the merge.
If the original worktree was removed, the toolkit supplies temporary
checkouts. Read the directory on each invocation. `gsdt-finish --pr` calls the
hook once, as `combined`, on a trial merge in a temporary checkout, with the
branch it is about to push (the `-pr` helper when there is one).

## Install

The GitHub release is the one source. On macOS, Linux and Git Bash (Windows):

```sh
curl -fsSL https://raw.githubusercontent.com/malyeg/gsd-toolkit/main/install.sh | bash
curl -fsSL …/install.sh | bash -s -- --agent claude --agent codex   # skills for more than one agent
```

It needs bash, curl, Node.js 24+ and npm. It downloads the release's
`gsd-toolkit-X.Y.Z.tgz` and `SHA256SUMS`, refuses a checksum mismatch, runs
`npm install -g` on the package, then the new package's `gsdt-setup`. Options:
`--version X.Y.Z`, `--agent <name>` (repeatable), `--all-agents`, `--no-core`,
`--no-user-hook`. If npm's global bin folder is not on your `PATH`, it prints the
line to add.

Windows without bash: install the same release file with npm, then run setup:

```sh
npm i -g https://github.com/malyeg/gsd-toolkit/releases/download/vX.Y.Z/gsd-toolkit-X.Y.Z.tgz
gsdt-setup
```

(`npm i -g gsd-toolkit` from the npm registry only works once the package is
published there; nothing here depends on it.) npm puts the `gsdt-*` commands on
your `PATH` (and makes the Windows wrappers). `gsdt-setup` does the
machine-level part, and is safe to re-run. There is no npm `postinstall` script:
nothing runs until you run it.

```sh
gsdt-setup                                  # skills + Claude user hooks, gsd-core if missing
gsdt-setup --agent claude --agent codex     # skills for more than one agent
```

| `gsdt-setup` option | Effect |
|---|---|
| `--agent <name>` | Set up this agent (repeatable). Default: the agents recorded by the last run, else `claude`. |
| `--all-agents` | Set up every supported agent. |
| `--no-core` | Do not install gsd-core. |
| `--no-user-hook` | Leave out the Claude user-level hooks (below), and remove ours. |

For Claude, `gsdt-setup` adds four user-level hooks. One counts full test runs
in a set-up repo ([how](docs/plan-full-runs.md); `full_run_limit = off` in
`.gsd.conf` turns it off). One refuses
`/gsd-new-project` and `/gsd-ingest-docs` in a repo that `gsdt-init` has not
set up. One loads the workflow rules (`gsdt-rules`) when a session
starts in a set-up repo. One shows a desktop notification when a session in a
set-up repo waits for you (`gsdt-notify`; `GSD_NOTIFY=off` turns it off). The
same hook also notes, on this machine only, whether each session of a set-up
repo is working or waiting for you (`~/.config/gsd/sessions/`); `gsdt-list`
shows it.

### Updates

Commands tell you when a newer version is out (at most one GitHub call a
day; `GSD_NO_UPDATE_CHECK=1` turns it off).

```sh
gsdt-update --check            # installed vs latest
gsdt-update                    # the latest toolkit + gsd-core
gsdt-update --version 0.11.0    # a given version; going back works too
```

In a terminal, `gsdt-update --check` compares versions for the toolkit and each
configured agent. If GitHub or npm is unreachable, the report marks unverified
versions. `gsdt-doctor` groups findings by section and shows fixes alongside
them. Both commands use color automatically. Set `NO_COLOR=1` to turn it off.
Pipes keep the line-oriented output by default. Use `--color` or `--no-color`
to capture the terminal layout with or without color. For automation, use
`gsdt-doctor --json`.

`gsdt-update` finds the latest release on GitHub, downloads its `.tgz` and
`SHA256SUMS`, checks the checksum, runs `npm install -g` on the file, and then
the new version's `gsdt-setup`, so skills and hooks always match. See
[CHANGELOG.md](CHANGELOG.md) and [docs/releases.md](docs/releases.md).

### Moving from 0.10.x

0.10.x was installed with `install.sh` into `~/.local/bin`. From 0.11.0 the
toolkit is an npm package. On the machine, just run the 0.10.x updater:

```sh
gsdt-update
```

(or the curl line above). The 0.10.x updater downloads the 0.11.0 release, whose
`lib/install.sh` hands over to the new `install.sh`; that installs the npm
package and runs `gsdt-setup`. Nothing is removed until the npm package is
installed, so a missing Node.js leaves the 0.10.x install as it was.
`gsdt-setup` removes the old `~/.local/bin/gsdt-*` links and
`~/.local/share/gsd-toolkit` (only what the old install made), rewrites the
user hooks to the npm path, and re-installs the skills. Repos need no change
when `gsdt-doctor` shows no T090. If it does, run `gsdt-migrate --apply`
first, best on 0.10.x. Details: [docs/migration.md](docs/migration.md#100-npm-package-nodejs-24-windows).

> **Coming from `gsd-worktrees`** (before 0.8.0)? 0.11.0 does not move that
> install. Go through 0.10.x first, as in
> [Moving from gsd-worktrees](docs/releases.md#moving-from-gsd-worktrees).

### Windows

Windows is supported without WSL. You need Node.js 24+ and
[Git for Windows](https://gitforwindows.org). Run the commands in
PowerShell, cmd or Git Bash.

```sh
git config --global core.longpaths true   # recommended: worktree paths get long
npm i -g https://github.com/malyeg/gsd-toolkit/releases/download/vX.Y.Z/gsd-toolkit-X.Y.Z.tgz
gsdt-setup
```

- Git for Windows' `sh` runs everything shell-shaped in a repo: the
  `scripts/gsdt-*.sh` shims, the post-merge hook, the planning merge driver
  and Claude Code's hooks.
- The pre-merge script (`scripts/gsdt-premerge-check.sh`) runs through
  `sh` and needs no exec bit.
- Git stops at paths longer than 260 characters unless `core.longpaths` is on.

## How it stays safe

- **One phase = one worktree = one branch.** The main checkout stays on the
  base branch.
- **Claims go through the base branch.** Pull, push, rebase and retry; if
  two sessions race, the loser takes the next number.
- **A local lock** (`.git/gsd-cmd.lock`) stops two commands from changing
  the same checkout at once. Locks left by crashed runs are reclaimed.
- **Finishing fails clean.** Tests run before the merge and again on the
  merged result. A conflict or failed check never reaches the remote base
  branch.
- **Planning files merge correctly.** See
  [docs/planning-merge.md](docs/planning-merge.md).

Architecture: [docs/architecture.md](docs/architecture.md).

## Documentation

| Doc | About |
|---|---|
| [features.md](docs/features.md) | Every feature and where it lives |
| [providers.md](docs/providers.md) | Agents, precedence rules, full `.gsd.conf` reference |
| [architecture.md](docs/architecture.md) | Core vs adapters, the guard, adding a provider |
| [command-order.html](docs/command-order.html) | The phase flow, step by step |
| [trackers.md](docs/trackers.md) | `gsdt-tracker`: the standalone ClickUp tool |
| [planning-merge.md](docs/planning-merge.md) | How `.planning/` files merge |
| [releases.md](docs/releases.md) | Releases, updates, moving from gsd-worktrees |
| [migration.md](docs/migration.md) | Moving to 0.11.0, 0.10.0 and 0.5.0 |
| [copy-install.md](docs/copy-install.md) | Retired: the 0.10.x installer |

## Development

[Toolkit improvement plan, verification results and resume instructions](docs/toolkit-improvement-progress.md)

```sh
git clone git@github.com:malyeg/gsd-toolkit.git && cd gsd-toolkit
npm ci                        # TypeScript and the Node types (dev only)
npx tsc --noEmit              # type check
node --test tests/node/commands.test.ts   # one file; all: see AGENTS.md
```

The commands are TypeScript. A checkout runs `src/*.ts` directly (Node 24
strips the types); `node tools/build.mjs` compiles to `dist/`, which is
what npm ships. The scripts in `bin/` are bash launchers for running from a
checkout: put `<checkout>/bin` first on `PATH` to try your edits. Edits
never reach an installed copy until a release. Commands that call other
toolkit commands find them on `PATH`.

The test suites, lint commands and release steps are listed in
[AGENTS.md](AGENTS.md#commands). CI runs all of them (`node:test`) on Linux. Windows and macOS runs are started
by hand (Actions → `tests-windows` / `tests-macos`).

## License

[MIT](LICENSE)
