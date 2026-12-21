# Working in gsd-toolkit

Use a dedicated Git worktree and branch for each writing session in this
repository, including documentation and release work. Keep the primary
checkout for integration. Read-only inspection can happen in any checkout.

1. Before editing, run `git worktree list` and `git status --short --branch`.
   If you already have a worktree reserved for this session, use it.
   Otherwise fetch the intended base and create a new worktree with a
   unique path and branch. For example, for a task based on main, run
   `git fetch origin main` and
   `git worktree add --no-track -b task/my-fix ../gsd-toolkit-my-fix origin/main`.
   Replace `my-fix` with a unique task name.
2. Run edits, builds, tests and commits inside that worktree. Never stash,
   reset, overwrite or clean up another session's work. If you need changes
   from a different session, coordinate the handoff first.
3. Before landing, fetch the latest target branch, integrate any new commits
   in your worktree and retest. Review the diff and stage only your own files
   or hunks. Never force-push the shared branch. Land with `tools/land.sh`
   from your worktree: it pushes HEAD to `main` (fast-forward only) and brings
   the primary checkout up to date; if its local changes are in the way, it
   stays untouched and the script prints the catch-up command.
4. Remove only your own worktree, and only once it is clean and its commits
   have landed.

Keep project instructions in `AGENTS.md` only. Do not create `CLAUDE.md`. Read the [maintainer guide](docs/maintainer-guide.md) before changing the toolkit.

## What this is

An extension to GSD, written in TypeScript on Node ≥ 24 and shipped as the npm package `gsd-toolkit`, installed from the GitHub release (`curl … install.sh | bash`, which runs `npm install -g` on the release's `.tgz` and then `gsdt-setup`; the npm registry is optional). It runs on macOS, Linux and Windows without WSL (Git for Windows required). The bash launchers in `bin/` remain for running from a checkout; the repo's shims, the `tests/*.sh` suites and the installers (`install.sh`, `lib/install.sh` = the bridge from 0.10.x) are still bash. It does three things:

1. **Adds worktree support to GSD.** Each phase runs in its own `phase-<N>-<slug>` git worktree, so phases can run in parallel.
2. **Wraps repeated GSD steps in simple commands.** `gsdt-start`, `gsdt-list`, `gsdt-finish`, `gsdt-doctor`, and the others replace multi-step manual sequences (for example: claim phase → push → create worktree → open session).
3. **Is agent-agnostic.** Claude Code, Codex, and `custom` are adapters. Several providers can work in one project, and hand off one phase between them: `gsdt-start -p <N> --provider <name>` reuses the phase's worktree and artifacts. Handoff is **sequential**. Concurrent writers in one worktree are not safe; run parallel providers on different phases. The cross-AI plan review uses a configurable `review_provider`; not set, it is the other agent than the session's (`reviewerFor` in `src/provider.ts`: `claude` for a Codex session, `codex` otherwise), and set to the session's own agent it warns ("the reviewer is the same AI as the builder"; doctor T094).

This repo is the **single source of truth**: target repos carry only `.gsd.conf`, the frozen shims, and generated instruction blocks. User docs: `README.md`, `docs/features.md` (full feature list), `docs/providers.md` (capability matrix + full `.gsd.conf` key reference), `docs/architecture.md`, `docs/migration.md`, `docs/releases.md`, and `docs/command-order.html` (phase order).

GSD itself (gsd-core, `@opengsd/gsd-core`: the `/gsd-*` planning skills, including `gsd-review`, and the `gsd_run` CLI) is upstream and **not** in this repo. The toolkit knows nothing of the old GSD (`get-shit-done-cc`, `gsd-sdk`): no fallback, no detection. `gsdt-setup` installs gsd-core where an agent has none, and `gsdt-update` updates it (`src/core.ts`). `gsdt-start` claims phases with `gsd_run query phase.add` / `phase.insert` — no LLM call. Outside tools: Node ≥ 24 and `git` (on Windows, Git for Windows: its `sh` runs the shims, hooks, merge driver and pre-merge script), `npm`/`npx` (install, gsd-core), `gh` (for `gsdt-finish --pr`). No Python, Perl or `jq` is used at runtime (the repo hook merge into `.claude/settings.json` is native). Optional: `curl` (only for the ClickUp API through `gsdt-tracker`, token in `~/.config/gsd/clickup.env`), Playwright (`gsdt-ui check`).

## Commands

Everything is `node:test` (Node >= 24 runs the `.ts` files directly). The old bash suites are gone.

```sh
npm ci && npx tsc --noEmit                     # types
node --test 'tests/node/*.test.ts' 'tests/ts/*.test.ts' 'tests/os/*.test.ts'   # everything (what CI runs; ~6-10 min)
node --test tests/node/doctor.test.ts           # one file
UPDATE_GOLDEN=1 node --test tests/ts/p5-doctor.test.ts   # regenerate saved goldens, then check `git diff tests/golden`
GSD_PLAYWRIGHT_ROOT=<dir> node --test tests/node/ui-browser.test.ts   # real browser (<dir> has playwright + chromium); skips without it
GSD_PLAYWRIGHT_ROOT=<dir> node --test tests/node/film-browser.test.ts # the film runner: real browser + ffmpeg/ffprobe on PATH; skips without either
GSD_TEST_REQUIRE_GSD=1 node --test tests/node/e2e.test.ts             # real gsd-core `gsd_run`; the skip becomes a failure

# Lint (CI, Ubuntu only): what bash is left
for f in bin/* install.sh lib/install.sh shims/scripts/*.sh shims/scripts/hooks/*.sh tools/*.sh; do bash -n "$f"; done
shellcheck -x bin/* install.sh lib/install.sh shims/scripts/*.sh shims/scripts/hooks/*.sh tools/*.sh
```

Install = a GitHub release (`curl -fsSL …/main/install.sh | bash`, then `gsdt-update`). Edits here never reach an installed command until a release: try them with `<checkout>/bin` first on `PATH`. Release (maintainer): add "## X.Y.Z" to CHANGELOG.md, commit, then `tools/release.sh X.Y.Z --push`.

Test files (the local globs find a new one; CI runs the groups in `tests/shards.json`, so a new `tests/ts/pNN-` number needs a line there — a test in `p2-planning` fails when a file is in no shard, so run it after adding a test file; keep this table current):

| Folder | Covers |
|---|---|
| `tests/node/` | black-box suites, ported from the old bash ones: `planning-reconcile` (merge driver, repair, `gsdt-wt-finish`), `worktree-guard`, `flow-next`, `list`, `doctor`, `doctor-all` (`--all`, `gsdt-repos`, the registry), `board` (`gsdt-board`: `--json`, the server), `providers` (adapters, bootstrap, rules blocks, user hooks), `codex-wait`, `cache-timer` (the Codex footer provider in `mods/codex-cache-timer`, over JSON-RPC), `tracker`, `commands` (start/finish/derive-port/init/lint), `review-fixes`, `review-round2`, `stack` (gsdt-stack: init/status/approve; the Foundation phase's `stack` step in each state and its place; the guard and the finish gate with and without `flow = strict`), `film` (gsdt-personas, gsdt-film init/check/status, run up to a stub runner), `film-browser` (the film runner: real browser + ffmpeg; skips without), `domain` (gsdt-domain and gsdt-reqs: review with stub reviewers, approve, the moved `gsdt-domain review|approve` line, seed, the gate through flow-next, the guard and finish rules, the fold in the finish: two phases, two clones racing, a rejecting remote; `gsdt-accept` run, overrule (also on the base for a landed phase), status and audit with a stub reviewer and a stub walk), `accept-step` (the `acceptance` step: each state through flow-next, the guard and the finish gate, the sheet's lines on top, doctor T040 for a merged phase), `ui` (UI gates, stub runner; doctor's T040 owner-test debt and the `acceptance` key), `ui-browser` (real browser; also `gsdt-accept run` and `audit` with a stub reviewer and the real walk), `batch`, `migrate`, `install` (install.sh + the 0.10.x bridge, real v0.10.0), `update`, `npm` (pack + install -g), `e2e` (real gsd-core). Helpers: `g1-helpers`, `g2-helpers`, `g3-helpers`, `g4-env`, `g4-static-server`, `ui-fixture`, `g5-helpers`. |
| `tests/ts/` | per-module tests of `src/` against saved goldens (`tests/golden/`, `tests/ts/golden.ts`): planning, roadmap, flow-next, guard, ui, context, doctor, list, start, wt-new, finish, wt-finish, setup (also the Codex cache timer with a stub `codex`), update, tracker, batch-report, codex-wait, the fresh Codex session (`p3-flow-fresh`: `freshNeed`, the mod's numbers, the log reads, flow-next with and without a launch record; the launcher itself under a pty in `p6-start`), CRLF, Windows units, tty prompts, notify + session name (`p13-notify`), session notes + the list's in-flight section (`p13-sessions`), the knowledge base (`p14-domain`: fact parser, hash, `gapReviewProblem`, `domainGate` rows 0–12, the fold), the reserved phases (`p15-reserved`), the tech stack (`p17-stack`: the parser, every state, the hash, `stackStep` with each condition flipped, `RULES_STACK` and the hook sizes), the style options and C11 (`p16-style`: `uiDesignState`, `uiSketchVariants`, `uiDesignKey`, the job file's `stylepage`, `drift`, the report's C11 lines), the owner test (`p18-accept`: the scenarios and result files, `acceptanceProblem`, `acceptStep` with each condition flipped, the requirements and their hash, the briefs, the room and its wall, `codexMcpNames`, the sheet block, `acceptMergedFailed`, the audit's inputs, `acceptUrlLocal`, `FIXES.md`), the personas and the film (`p19-film`: both parsers, the lint, `filmState`, `filmDir`, the result file, the runner's bad-take checks, blank frames, the ffmpeg arguments, the retake merge), a brand-new phase (`p20-fresh-phase`: flow-next with no phase folder, the base a new phase starts from, the fast-forward offer, doctor T036) |
| `tests/os/` | the cross-platform black-box suite: the real npm package driven through its commands |
| `tests/fixtures/` | static inputs (ROADMAP samples, UI pages, `batch-gen.py` transcript generator) |

Rules for tests: never touch the real `~/.claude`, `~/.codex`, `~/.local`, `~/.config` or the global npm prefix (use throwaway dirs and env). A regenerated golden must be reviewed by `git diff`. CI (`.github/workflows/tests.yml`): lint + the suite on Ubuntu only (every push, PR and release). Windows and macOS run only by hand: `gh workflow run tests-windows.yml` / `tests-macos.yml`. Never put them back on push or on the release.

## Invariants to keep

- **Stay on 0.x versions.** The toolkit is still being tested. A breaking change raises the minor number (0.32.0 → 0.33.0), never the major one. Release 1.0.0 only when the owner asks for that number by name; "release it" is not enough.
- **`gsd-*` = gsd-core, `gsdt-*` = this toolkit.** Never name a command, shim or skill `gsd-*` (a lint in `tests/node/commands.test.ts` checks `bin/` and `shims/`). Since 0.10.0 there are no old-name aliases; what still reads an old name does so only to move it (`gsdt-migrate`, `gsdt-setup` removing a 0.10.x install and replacing old user hooks, `gsdt-migrate` moving the `gsd-tracker.*` git section to `gsdt-tracker.*`, legacy detection in bootstrap/doctor). Not renamed on purpose: the merge driver key `gsd-planning` (open worktrees' `.gitattributes` name it), `.gsd.conf`, `.gsd/`, `GSD_*`, `.git/gsd-cmd.lock`. (The bash `gsd_*` functions became camelCase in `src/`.)
- One phase = one `phase-<N>-<slug>` worktree; one batch = one `batch-<date>-<slug>` worktree (`gsdt-batch` → `gsdt-wt-new --batch`; `gsdt-finish` lands it without the per-phase gates). The main checkout stays on the base branch. Find a phase's branch with `phaseBranch` (a `/gsd-pr-branch` helper `X-pr` is skipped only when `X` exists, so a slug may end in `-pr`).
- Claims serialize through the base branch (pull, push, rebase-and-retry; the loser renumbers).
- A failed merge or validation must leave the remote base branch untouched.
- A `<P>-REVIEWS.md` counts only when `reviewsProblem` (`src/common.ts`) finds nothing: `gsdt-flow-next` and the guard share it. A review cut short by a usage limit is never a pass.
- The phase-flow artifact list (`<P>-BRIEFING.md`, `<P>-REQS-DRAFT.md`, `<P>-GAP-REVIEW.md` (`gapReviewProblem`), `<P>-REQS-SHEET.md`, `<P>-SPEC-APPROVAL.md`, `<P>-SPEC.md`, `<P>-DOMAIN.md` (all through `domainGate`), `<P>-CONTEXT.md`, `<P>-REVIEWS.md`, `<P>-REVIEW.md`, `<P>-VALIDATION.md` (`validationProblem`), `<P>-UI-REVIEW.md`, `<P>-LAYOUT.md`, `<P>-UI-AGREED.md` (`uiAgree`: flow-next and the guard only; a phase with a plan is never held to it), `<P>-UI-CHECK.md`, `<P>-UI-LOOK.md`, `<P>-UI-APPROVAL.md`, `<P>-ACCEPTANCE.md` (`acceptanceProblem`, through `acceptStep`), `.planning/STACK-CHOICE.md` (the Foundation phase's `stack` step, through `stackStep`), …) is shared by `gsdt-flow-next`, the guard's `flow = strict` and `ui_gates = strict` rules, the finish gates (`flowFinishGate`, `uiFinishGate`), and gsdt-doctor's T040 report. Change them together.
- A UI check that could not run must never leave an older pass in place, and "not checked" is never reported as passed.
- Planning reconcile: keyed lines keep the **first** occurrence's position and the **best** occurrence's content (`[x]` beats `[ ]`, longer wins among equals). Single-value lines keep the last copy (the incoming branch). STATE.md's `## Session Continuity` must stay byte-identical — a test asserts it.
- `gsdt-doctor` is read-only by default. `--fix` (opt-in, asks y/N or `--yes`) runs only named safe actions — `gsdt-init --no-launch --no-commit`, `gsdt-planning-repair`, `git branch --track <base>`, `chmod +x` the pre-merge script (not on Windows, which has no exec bit), remove a dead lock — dispatched by name, never by eval of fix text; it never commits, pushes, checks out, deletes branches or edits ROADMAP.md. Add a code to the safe list only if its fix is mechanical and undoable. Finding codes: `W0xx` are shared with `/gsd-health`, `T0xx` are toolkit-only (e.g. `T050` bad providers list, `T059` bad model, `T092` a set-up repo with no knowledge base — a warning, from `domainSeedNeed` in `src/domain.ts`, the one answer that doctor, `gsdt-start` and `gsdt-init` share; `T094` a set `review_provider` that is also in `providers` — a warning).
- `gemini` is refused with a reason everywhere (`providers`, `--provider`, `--agent`, `GSD_AGENT`, `review_provider`, `install.sh --agent`, `lib/install.sh --agent`); `gsdt-init --no-launch` removes an older release's Gemini setup.
- Legacy configs keep working: a singular `provider` key, `agent_command`, `--agent`, and `GSD_AGENT` are read-only compatibility inputs. With no provider configured, the default is Claude.
- **Bash that is left** — the `bin/` launchers, `shims/`, and `install.sh` / `lib/install.sh` (the installers: npm way and the bridge). The rules in the next two bullets apply to those only; the TypeScript has no bash 3.2 or BSD/GNU concerns. macOS runs bash 3.2. There, `"$VAR…"` (a variable touching a non-ASCII character) is read as an unknown variable, and with the lock's EXIT trap an "unbound variable" crash **exits 0**. Always brace: `${VAR}…`. `tests/node/commands.test.ts` lints for it. Bash 3.2 also brace-expands `{2,4}` inside nested `"$( … "$( … )" )"` quotes: put such a regex in a variable first. Phase numbers may be zero-padded (`08`, `02.1` from gsd-core): never feed them to `$(( ))` without `10#`, and compare them numerically, not as strings (in TypeScript too: parse with base 10, never as octal).
- Bash scripts must work on both BSD (macOS) and GNU userlands. Shellcheck exceptions go in `.shellcheckrc` with a reason.
- **TypeScript rules.** Node ≥ 24, no runtime dependencies (`node:*`, `fetch`, `node:test`; Playwright stays the project's own, resolved with `createRequire`). Only erasable syntax (`erasableSyntaxOnly`: no `enum`, no parameter properties), so `src/*.ts` runs directly and `tsc` builds `dist/`; imports between files use the `.ts` extension. Run `git` and providers with an argument array through `src/spawn.ts`, never a shell string or `eval`. Every command keeps its name, flags, output and exit codes. A path from git (`C:/…` on Windows) is compared only after `normalizePath`.
- Phases no longer link to tickets (removed in 0.23.0; requirements live in `.planning/`). `gsdt-tracker` is a standalone ClickUp tool: no GSD command runs it and nothing else in `src/` imports `src/tracker/`; it alone reads the `tracker*` keys of `.gsd.conf`. Never re-add `--ticket`, `tk-` tags or the ticket step; what still reads a `tk-` tag or `<P>-TICKET.md` does so only for phases from before.
- **Windows.** Git for Windows' `sh` runs everything shell-shaped in a target repo (shims, post-merge hook, merge driver command, Claude hooks, the pre-merge script). Hooks and the merge driver are written with forward-slash paths (`shellPath`). `tests-windows.yml` (by hand) runs every test on `windows-latest`, in shards (`tests/shards.json`; `tests/win-preload.ts` is loaded there; `tests/bail-reporter.mjs` stops a shard after `GSD_TEST_MAX_FAILS` failures). Arguments to a script run through `sh` are quoted by `shArgs` (`src/spawn.ts`); compare paths under a root with `relUnder`, never `startsWith(root + "/")`; HOME falls back to `USERPROFILE`.
- `lib/` holds only `install.sh` (the 0.10.x bridge, live for that line) and `lib/vendor/` (shipped). The old bash/python/perl code and its suites are gone: the TS tests compare against saved goldens in `tests/golden/` (`tests/ts/golden.ts`, `UPDATE_GOLDEN=1` to regenerate).
