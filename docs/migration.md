# Migration guide

## 0.11.0: npm package, Node.js 24, Windows

0.11.0 is a rewrite in TypeScript. The commands, their flags, output and exit
codes, `.gsd.conf`, the shims and the generated blocks stay the same. What
changes is how it is installed and what it needs.

**Needs:** Node.js 24 or newer, and Git (on Windows, Git for Windows). Python,
Perl and `jq` are not used; `curl` is optional (ClickUp through `gsdt-tracker`, the update check).

**On each machine:**

```sh
gsdt-update        # the 0.10.x updater; or: curl -fsSL …/install.sh | bash
```

The 0.10.x updater downloads the 0.11.0 release and its `lib/install.sh` (the
bridge) hands over to the new `install.sh`, which installs the npm package from
the release and runs `gsdt-setup`. Nothing is removed before the package is
installed: without Node.js 24 it stops and leaves the 0.10.x install as it was.
`gsdt-setup`:

`gsdt-setup`:

- removes the old `~/.local/bin/gsdt-*` links and `~/.local/share/gsd-toolkit/`
  (only what the 0.10.x install made);
- rewrites the toolkit's Claude user hooks in `~/.claude/settings.json` to the
  npm path, and does not duplicate them;
- re-installs the skills for the agents it knows (the 0.10.x install manifest
  is read for its agent list; custom skill folders are not carried over, so
  pass `GSD_CLAUDE_SKILL_DIR` / `GSD_CODEX_SKILL_DIR` again if you set them);
- installs gsd-core for an agent that has none.

After that, `gsdt-update` updates from npm.

**In each repo:** nothing, when `gsdt-doctor` shows no T090. If it does show
T090 (the repo is from before 0.10.0), run `gsdt-migrate --apply` first. Do it
on 0.10.x if you can: 0.11.0 no longer reads the machine-level old forms
(the `gsd-worktrees` install paths and tarball name, the `gsdw-*` skills,
the pre-0.10 command names on the machine). Config legacy still works:
`provider`, `agent_command`, `--agent` and `GSD_AGENT`. The repo-level
`gsd-worktrees:` markers are still read and rewritten by `gsdt-init`.

**On Windows** there is no WSL step. Install Git for Windows and Node.js 24,
run `git config --global core.longpaths true`, then the two commands above.
If you used WSL2 for 0.10.x, the WSL install stays as it is; the Windows one
is separate.

### `gsdt-migrate --apply` now offers to commit

In 0.11.0, `gsdt-migrate --apply` lists the repo files it changed and, in a
terminal, asks `Commit these N files? [y/N]`. `--commit` answers yes without
asking.

- It commits only the files this run changed (steps 1 to 5 of the 0.10.0
  list below), never anything else that is staged or modified.
- It does not commit when one of those files already had uncommitted changes
  before the migration, or when this checkout is not on the base branch. It
  says why and prints the command to run by hand.
- With no terminal and no `--commit` (a script, `gsdt-doctor --fix`), it does
  not commit and prints the command.
- Steps 6 and 7 (this clone's git config and hooks, your Claude user settings)
  are never committed: they are not in the repo.
- It never pushes and never checks out a branch.

## 0.10.0: commands renamed to gsdt-*

Every toolkit command is now `gsdt-*`: `gsd-start` → `gsdt-start`,
`gsd-finish` → `gsdt-finish`, and so on for all of them. `gsd-*` is gsd-core's
prefix (its skills `/gsd-update`, `/gsd-ui-phase`, …); now a name tells you
who made it. There are no aliases: the old names stop working when 0.10.0
installs.

1. **Update, everyone first.** Run the old `gsd-update` one last time. It
   installs 0.10.0, removes the old `gsd-*` links from `~/.local/bin`, and
   replaces the toolkit's Claude hooks in `~/.claude/settings.json`.
   A teammate on 0.9 in a migrated repo would get "install the toolkit" from
   the new shims, and an old `gsd-init` would write the old blocks back.
2. **In each repo's main checkout:**
   ```sh
   gsdt-migrate             # dry run: every change, nothing changed
   gsdt-migrate --apply     # make them; in 0.11.0 it offers to commit (see above)
   ```
   On 0.10.x, `--apply` never commits: run
   `git add -A && git commit -m "Switch to gsdt-* toolkit commands"` yourself.
   Until then `gsdt-start`, `gsdt-finish`, `gsdt-flow-next` and `gsdt-init`
   stop with "run: gsdt-migrate --apply", and `gsdt-doctor` reports T090
   (`gsdt-doctor --fix` runs it for you).
3. **Each teammate's clone:** after pulling that commit,
   `gsdt-migrate --apply` once (the merge driver, the tracker settings and the
   post-merge hook live in `.git/`, which is not committed).

What it changes: the five shims (`scripts/gsd-*.sh` → `scripts/gsdt-*.sh`);
your pre-merge script (`scripts/gsd-premerge-check.sh` →
`scripts/gsdt-premerge-check.sh`, content unchanged); those exact paths in
other tracked files (`package.json`, CI, `Makefile`, `.husky/`); the repo hook
in `.claude/settings.json`; the toolkit's marked blocks in
`.gsd/INSTRUCTIONS.md`, `CLAUDE.md`, `AGENTS.md`; and in this clone the merge
driver's command, the `gsd-tracker` git config section (→ `gsdt-tracker`) and
the post-merge hook. It never rewrites free text (`.planning/`, `*.md`
outside the markers): it lists those lines so you can fix them if you like.
A shim you edited is reported and left for you.

**Open phase worktrees** keep the old files on their branch. Commit the
migration on the base branch first, then merge it into each phase branch (or
finish the phases before migrating). Their planning merges keep working: the
merge driver's key is still `gsd-planning`; only its command changed.

Not renamed: `.gsd.conf`, `.gsd/`, the `GSD_*` variables, `~/.config/gsd/`,
and the skills (already `gsdt-*`).

## 0.5.0: move to gsd-core

GSD is now `@opengsd/gsd-core` (CLI `gsd_run`). The old `get-shit-done-cc`
(`gsd-sdk`) is archived. gsd-worktrees 0.5.0 needs gsd-core and has no
fallback. Gemini is gone too: gsd-core dropped it. Do these steps in order.

1. Back up your settings:
   `cp ~/.claude/settings.json ~/.claude/settings.json.bak`
   (and `$CODEX_HOME/hooks.json`, default `~/.codex/hooks.json`, if you use
   Codex).
2. Update gsd-worktrees first: `gsd-update` (commands linked into a git checkout: `./install.sh --reuse-install-config` there).
   It renames our skills to `gsdw-*` before gsd-core's installer can delete
   the old `gsd-*` ones. It also removes an old Gemini install.
3. Dry run gsd-core and read what it says:
   `npx -y --package=@opengsd/gsd-core@latest -- gsd-core --claude --global --dry-run`
   The dry run only previews the cleanup of the old `get-shit-done-cc` files.
4. Install: `npx @opengsd/gsd-core@latest --claude --global`. Add
   `--force-statusline` if you use GSD's status line and want it replaced.
   For Codex: `npx @opengsd/gsd-core@latest --codex --global`.
5. Remove the old package: `npm rm -g get-shit-done-cc`.
6. In each project: `gsd-init --no-launch` (refreshes the instructions and
   drops the Gemini setup), then `gsd-doctor`.

Notes:

- Do not set `GSD_INSTALLER_MIGRATION_RESOLVE=remove`. It deletes files the
  installer cannot classify.
- If the installer stops on unknown files under `skills/gsd-*`, do step 2
  first.
- Keep the skill profile `full` (doctor T009). The phase flow needs skills
  the smaller profiles leave out.
- Do not turn on `"phase_id_convention": "bracket"` in `.planning/config.json`
  (doctor T026). It is not supported.
- Gemini: `gemini` is refused in `providers`, `--provider`, `--agent` and
  `review_provider`. `gsd-init --no-launch` (or `gsd-doctor --fix`, T061)
  removes an older release's Gemini setup. Switch to `claude`, `codex` or
  `custom`.

## Providers and instructions

Run `gsdt-init` from the desired base checkout. It delegates to the idempotent
bootstrap layer, does not touch existing `.planning/`, and never silently
changes providers.

- Remain Claude-only: `gsdt-init --provider claude --no-launch`
- Switch to Codex: `gsdt-init --provider codex --no-launch`
- Support several: `gsdt-init --providers claude,codex --provider claude --no-launch`

Use repeated `--provider-command provider=executable` flags for nonstandard
executable paths. `--provider` must be a member of `--providers`; invalid
selections fail before repository files are written.

For per-provider executable overrides, use `claude_command` and `codex_command`. Then hand the same phase between providers with repeated
`gsdt-start -p <N> --provider <name> --no-launch` calls. This reuses the phase
worktree and planning state; do not run concurrent mutating sessions there.

Legacy Claude repositories receive `.gsd/INSTRUCTIONS.md`, a marked entrypoint
in `AGENTS.md`, and an ordered `providers` key. A legacy singular `provider`
key remains readable when `providers` is absent; re-running `gsdt-init` writes
the equivalent one-entry list and removes only that redundant key. Bootstrap never assumes that an
unmarked `## GSD planning system` section is wholly toolkit-owned: it preserves
that section byte-for-byte because it may contain repository-specific policy.
The marked adapter makes the canonical document authoritative for toolkit
command syntax and workflow order while retaining the older section's project
rules. After reviewing and relocating any project-specific rules, maintainers
may remove obsolete legacy wording manually. Invalid JSON settings are left
untouched with a warning.

Repos set up before the instructions split (0.9.0) hold the full rules in
`.gsd/INSTRUCTIONS.md`. They keep working unchanged: that copy is complete,
and Claude sessions also load the current rules from `gsdt-rules`. Doctor
reports T016 one last time; one `gsdt-init --no-launch` (or
`gsdt-doctor --fix`) rewrites the block to the small form and the provider
entries to point at `gsdt-rules`. Commit the result. After that, a rule change
needs only `gsdt-update` on each machine.

Bootstrap validates generated instruction markers before writing any files.
Unmatched, nested, duplicate, reversed, or inline markers stop the migration
with a filename to repair; user content is preserved. Resolve the markers and
rerun `gsdt-init`.

Canonical instructions now have `canonical:start` / `canonical:end` markers;
new bootstrap runs preserve text outside them. The older single-marker format
is backed up as `INSTRUCTIONS.md.bak` (numbered if necessary) before migrating
its recognizable generated span. Keep that backup until you verify local additions.

On migration, legacy `agent_command` is saved under its original provider's
`*_command` key and the generic key is removed. Changing the default provider
therefore cannot accidentally launch the old executable. An explicit command
override updates the provider-specific key, and `--provider-command` alone
preserves an existing configured provider set. To add a new provider, pass the
complete set with `gsdt-init --providers ...`.

To remove one integration, remove its name from `providers =`, then run
`gsdt-init --no-launch` to refresh the shared block for the remaining providers.
Remove the matching hook entry only if it calls `gsdt-worktree-guard`.
Keep unrelated settings intact.

To roll back, remove only the marked provider and canonical instruction
blocks, then remove `providers` (and a legacy `provider`, if still present),
`agent_command`, and any `*_command` keys from `.gsd.conf`. Their absence restores the Claude
compatibility default. Existing `.planning/`, merge behavior, and shims remain
compatible. Preserve any user content outside the canonical block rather than
deleting its whole file. Restore the canonical `.bak` when rolling back a
single-marker migration, after checking for subsequent user edits.

## Shared instructions for Codex and Claude Code

Keep shared project instructions in `AGENTS.md` only. Setup, phase commands,
worktree operations and managed phase hooks stop when they find either root
`CLAUDE.md` or `.claude/CLAUDE.md`, including empty, ignored, untracked,
symlink and import-only files. Capitalization of the file and directory
names is immaterial. This applies to every provider. The next run catches
accidental creation. Check each file and move it aside if it contains
nothing you need. The guard never moves or deletes these files.

Help, diagnostics and migration remain available. Doctor reports T095 and
refuses `--fix` until the legacy files are resolved.

The default `gsdt-migrate` dry run also detects pending project instruction
migration in the selected checkout (the current checkout or `--repo DIR`)
and the main checkout. It exits 1 when work remains. It reports
`CLAUDE.md` and `.claude/CLAUDE.md` when present, including ignored
and untracked files, and directs you to `gsdt-migrate --instructions` for the
explicit preview. `gsdt-migrate --check` and ordinary `gsdt-migrate --apply`
remain dedicated to the legacy command-name migration.

To plan the migration across all existing checkouts, run
`gsdt-migrate --instructions --all-worktrees` (optionally with `--repo DIR`).
The read-only report inspects registered Git worktrees against the locally
configured base branch without fetching, checking both instruction locations
in each worktree. It exits 0 when clear, 1 when action is needed and 2 for
usage or other errors. This mode cannot be combined with
`--apply`, `--commit` or `--check`.

For each repository, migrate once on a clean dedicated branch based on the
current base branch. Finish any older command-name migration first and commit
those changes separately. Land the reviewed instruction migration on the base
branch, then sync other worktrees through your normal Git workflow. Worktrees
with unchanged inherited instruction files should receive the migration by
syncing. Worktrees with unique committed or uncommitted instruction changes
need manual reconciliation that preserves those edits. The report does not
sync or write files in any worktree.

The report and preview flag independent `AGENTS.md` changes on other local
branches, remote-tracking branches already fetched, and linked worktrees.
A warning identifies a possible merge conflict. Review those changes before
merging. For example, run `git diff main...phase-3-example -- AGENTS.md`
for committed edits and `git -C <worktree> status --short -- AGENTS.md`
for local edits. Migration never modifies another checkout.

1. Run `gsdt-migrate --instructions` in the checkout you want to change.
   The read-only preview exits 1 if a migration is pending and 0 if there
   are no legacy project instruction files in either location. It prints a short
   summary of pending files or blockers. You can also select the checkout with
   `--repo DIR`. For a customized untracked or ignored file, review its
   contents and commit only shared rules, or preserve the file outside the
   repository and copy the project rules into `AGENTS.md` manually. Keep
   private rules out of Git. Preview again before applying.
2. Run `gsdt-migrate --instructions --verbose` to preview the full proposed
   file without writing changes. The proposed file keeps the existing AGENTS
   policy first, adds the policy from both Claude instruction locations when
   present, and generates one toolkit block from the configured providers.
   Identical instruction text is included only once. Check for conflicting rules,
   duplicate paragraphs, private details, and instructions that apply to only
   one agent. Resolve those with the owner before applying. For long files,
   use `gsdt-compact --audit --deep` to find repeated material and move
   reference details to linked docs. Commit input changes and preview again.
3. Run `gsdt-migrate --instructions --apply` in the same checkout. This writes
   `AGENTS.md` and removes the migrated Claude instruction files. Existing
   instruction files must be tracked and clean, with an exception when
   `.gsd/INSTRUCTIONS.md` exists and an untracked or ignored Claude instruction
   file matches a complete recognized generated provider block (current Claude,
   current configured providers or the v0.26.0 Claude block). In that case the
   migration automatically backs up the original file inside this checkout's Git
   metadata directory, prints its backup path and proceeds. Customized untracked
   or ignored files, symlinks, malformed markers, unsafe or conflicting imports,
   ambiguous capitalization variants and results over 32 KiB require manual
   review. Codex's default limit includes other files in its instruction chain,
   so leave some room.
4. Review `git status --short` and the instruction file changes, including
   any newly created `AGENTS.md`. The command leaves the index untouched. Verify with
   `gsdt-doctor` on the main checkout and `/memory` in a new Claude session.
   Commit the reviewed changes together. To undo before committing, restore
   the tracked inputs from Git, restore any automatically backed-up Claude
   instruction files from their printed paths and set aside any newly created
   `AGENTS.md`.
   If setup was incomplete and `.gsd/INSTRUCTIONS.md` was missing, run
   `gsdt-init --no-launch` after migration to generate the toolkit block.

Doctor flags legacy project instructions at either location (T095) and
local files that can override the shared file (T096). `CLAUDE.local.md`,
ancestor instruction files and personal instructions in the home directory
remain separate from this migration. Check [Claude Code version and loading
requirements](providers.md#shared-project-instructions) before removing a
compatibility import.
