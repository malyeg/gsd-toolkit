# Provider capability and troubleshooting matrix

| Capability | Claude Code | OpenAI Codex |
|---|---|---|
| Project instructions | `AGENTS.md` | `AGENTS.md` |
| Skills | `~/.claude/skills` | `~/.agents/skills` (`GSD_CODEX_SKILL_DIR` overrides) |
| Interactive launch | positional prompt | positional prompt |
| Native guard hook | `PreToolUse(Skill)` | not installed by this toolkit |
| User-level hook (`gsdt-setup`: `/gsd-new-project` only after `gsdt-init`; in a set-up repo every guard rule) | `PreToolUse(Skill)` + `UserPromptExpansion` (matcher `gsd.*`: a plain word is an exact match) in `~/.claude/settings.json` | `UserPromptSubmit` → `gsdt-worktree-guard --global` in `~/.codex/hooks.json` (`gsdt-setup --agent codex`): a typed prompt whose first word is `$gsd-…` or `/gsd-…` (also `$gsdt-flow`) is judged like Claude's typed command; exit 2 refuses it. What the agent starts by itself is still only `gsdt-flow-next`'s guard. Codex runs the hooks only after the user approved them once with `/hooks` |
| Toolkit rules (`gsdt-rules`) | loaded by a user-level `SessionStart` hook (`gsdt-rules --hook`, every session source); the `AGENTS.md` entry is the fallback | the same `SessionStart` hook in `~/.codex/hooks.json` (once approved with `/hooks`; it reads the payload's `cwd`); the `AGENTS.md` entry (run `gsdt-rules` first) is the fallback; custom has only the entry |
| Desktop notifications (`gsdt-notify --hook`, set-up repos only) | `Notification`, `PreToolUse(AskUserQuestion)` | `PermissionRequest` (an approval prompt). Codex's own `tui.notifications` setting in `~/.codex/config.toml` also gives desktop notifications, with no toolkit hook |
| Full test runs are counted (`full_run`, `full_run_limit`) | user-level hooks on `Bash`: `PreToolUse`, `PostToolUse`, `PostToolUseFailure` | words only, in the `gsdt-quality` skill: Codex's record does not say who wrote a message, so an owner's yes cannot be told from an AI's |
| Session tracking (`gsdt-list` "in flight", `gsdt-board`, `gsdt-repos`) | `UserPromptSubmit`, `Stop`, `SessionEnd` (+ the two above) → a note in `~/.config/gsd/sessions/`; a dead session is found by `CLAUDE_PID` | `UserPromptSubmit`, `Stop`, `PermissionRequest`, `SessionEnd` → the same note, marked `codex`. The note keeps the hook's parent process only when it is the window itself (a window started with `-c` overrides); in Codex's normal mode the parent is the shared daemon (`codex app-server … --managed-daemon`), so the note has no pid and is shown while any Codex window runs on the machine (`ps`; no `ps` or Windows: hidden after 3 days) |
| Fresh context between flow steps | the `gsdt-flow-fresh` mod in `/gsdt-flow --auto`: a new step in a context of 100k tokens or more (`GSDT_FLOW_FRESH_MIN`) ends the turn, `/clear`, `/gsdt-flow <args>`; `GSDT_FLOW_FRESH=0` = off | `gsdt-start --auto --provider codex` in a terminal watches the window it opened (`src/flow-fresh.ts`): `gsdt-flow-next` prints `fresh=<step>` for a new step in a context of 100k tokens or more (read from the session's log), the agent ends its turn, and `gsdt-start` closes the window and opens a new one on the same phase in the same flow mode. Needs the toolkit's Codex hooks (approved with `/hooks`); not on Windows; a window opened by hand is never restarted; the closed session stays in `codex resume` |
| Model before `execute` | the same mod: a Fable session gets `/model opus` (`GSDT_FLOW_EXEC_MODEL=<model>`, `0` = off) | the same watch: `execute` starts in a fresh session with `-m <model>` when `GSD_CODEX_EXEC_MODEL` or `codex_exec_model` names one and the session is on another (`GSDT_FLOW_EXEC_MODEL=0` = off here too; a model name in it is Claude's and is not used); later steps stay on it |
| Prompt-cache countdown in the footer | none in the toolkit | opt-in: `gsdt-setup --cache-timer[=<minutes>]` registers `mods/codex-cache-timer` with `codex mcp add gsdt-cache-timer`; pick it once in `/statusline`; an estimate only; `--no-cache-timer` removes it |
| Skill file (an agent with no skill folder) | `gsdt-rules skill <name>` prints the path of a packaged skill's `SKILL.md` (`gsdt-domain skill` for `gsdt-domain`) | same |
| Playwright MCP tip (`gsdt-doctor`, deep verify on, a project with screens) | a tip when no Playwright server is in the repo's `.mcp.json` or `~/.claude.json` (user-wide or this project's) | a tip, per agent in `providers`, when no `[mcp_servers.<name>]` of `$CODEX_HOME/config.toml` (default `~/.codex/config.toml`) has `playwright` in its name; only the server names are read |
| Batch token report (`gsdt-batch-report`) | transcripts in `~/.claude/projects/<repo>/` | session logs in `$CODEX_HOME/sessions/` (a `$gsdt-batch` / `$gsd-quick-batch` prompt in the repo or its worktrees; helpers by their parent thread; tokens from each thread's last `token_count` total) |
| A fresh helper (a second gap review, a fallback reviewer, E1 of the look, the sketch try; `gsdt-rules helper` prints how, for the agent that asks) | a subagent, given only what the step names | a new process: `codex exec --ephemeral -s read-only -C <folder> -o <answer file> - < <brief file>` (`-i <picture>` right after `--ephemeral`; `-m` from `codex_helper_model`), never a helper inside the session; it needs the network, so the user allows it once. None can run: the step stops, the builder never does the job itself |
| Required safety | `gsdt-flow-next` command guard | same |

## Shared project instructions

All configured providers use one marked block in `AGENTS.md`. Claude Code
2.1.277 and later can load it directly. Prefer 2.1.281 or newer. A
`CLAUDE.md`, `.claude/CLAUDE.md` or `CLAUDE.local.md` in the working directory
or an ancestor takes precedence by default. Check the loaded files with
`/memory`. Upgrade older clients before migrating. Both root `CLAUDE.md`
and `.claude/CLAUDE.md` stop toolkit workflows, including import-only files
and case variants of either the file or directory. Personal `CLAUDE.local.md`,
ancestor instructions and home-directory instructions stay separate from
the project migration. See [Claude Code's loading rules](https://code.claude.com/docs/en/memory#agentsmd)
and [Codex instruction discovery](https://learn.chatgpt.com/docs/agent-configuration/agents-md).

For an existing repo, [preview and review the migration](migration.md#shared-instructions-for-codex-and-claude-code)
before removing an old instruction file.

## Session models

`gsdt-init` and `gsdt-start` accept `--model MODEL_ID` for the session they
launch. Selection precedence is `--model` > `GSD_MODEL` > the matching
`GSD_CLAUDE_MODEL` or `GSD_CODEX_MODEL` > the matching
`claude_model` or `codex_model` key in `.gsd.conf` > no model
flag (the CLI default). The repo keys are optional. `--model default` explicitly
omits the model flag, even when a model is configured. Custom providers reject
non-default model selections because their model flag syntax is unknown.

Both known CLIs use `--model`. This setting affects only the session launched by these
commands, not existing or manually started sessions or upstream GSD subagent
and review models. Model selection makes no authentication changes or direct model API calls;
each CLI uses its existing authentication.

The toolkit does not claim identical skill chaining. Claude may directly invoke
slash skills. Codex receives the explicit skill call first (`$gsdt-flow <N>`,
`$gsd-discuss-phase <N>`, `$gsdt-batch <text>`), then a short plain-words sentence as the fallback
(`$name` at the start of the prompt was tried on codex-cli 0.177.3: it loads the skill and passes the arguments). When a native GSD
planning skill is unavailable, the adapter prints the exact next action instead
of silently treating the gate as complete.

All configured providers can use the same phase with
`gsdt-start -p <N> --provider <name>`. They share the phase artifacts and worktree. This is a
sequential handoff model: commit or clean the worktree before another provider
takes over. Concurrent writers in one worktree are not safe; use parallel
providers on different phases for concurrent mutation.

Configure the set once as an ordered list, for example
`providers = codex,claude`. The first entry is the default when a
session does not pass `--provider`. Legacy repositories containing only
`provider = claude` continue to work; re-running `gsdt-init` converts that key
to the canonical list without changing the selected provider.

Launch commands validate the whole `providers` list, even with a session
override. Empty entries, duplicate names, unknown names, and whitespace within
the comma-separated list are rejected before worktree creation. Fix the list
in `.gsd.conf`; `gsdt-doctor` reports invalid provider configuration as `T050`.

By default, `gsdt-start` opens or prints a `gsdt-flow` session that runs the
first unfinished step, reports the next one, and waits. Invoke the skill again
for the next step. Use `gsdt-start --auto` or pass `--auto` to the skill to
continue until a required owner decision, a blocker, or completion. If the
repo sets `start_mode = discuss`, `--flow` or `--auto` selects the phase flow.
Use `--no-flow` to launch the provider's discuss-phase prompt directly.

### Gemini

Gemini is no longer supported, because gsd-core dropped it. `gemini` is
refused with a reason in `providers`, `--provider`, `--agent`, `GSD_AGENT` and
`review_provider`, and is never run as a `custom` command. To clean up a repo
an older release set up for Gemini, run `gsdt-init --no-launch` (or
`gsdt-doctor --fix`; doctor finding `T061`). It drops gemini from `providers`,
removes `gemini_command` / `gemini_model`, removes our marked block in
`GEMINI.md` (the file is deleted if nothing else is in it) and our hook in
`.gemini/settings.json`.

Run `gsdt-doctor --json` to inspect the provider, executable, instruction block,
skill adapter, native hook, mandatory guard, stale artifacts, and remediation.
The doctor is read-only. JSON includes `session_model` (empty means CLI default)
and finding `T059` for malformed model selection. Model availability and account
access remain the provider CLI's responsibility. A missing executable does not
prevent `--no-launch`.

Model flag verification: Claude Code 2.1.280 and Codex CLI 0.153.4 installed help, checked 2026-09-23. Codex also documents the flag in its
[official CLI reference](https://developers.openai.com/codex/cli/reference/).

Native hooks can be disabled, unsupported, or bypassed by arbitrary shell use.
The supported enforcement boundary is the `gsdt-*` launch and `gsdt-flow-next`
path. No agent tool can prevent a user from directly running unrelated shell
commands outside that path.

Launch and flow guards run for every provider, including repositories without
`.gsd.conf`. A running/failed install blocks execution even if partial
`node_modules` exists. After a successful manual install, record completion
with `printf 'ok\n' > .gsd-install.status` in that worktree. This does not skip
strict-flow gates. A missing phase directory is not evidence that prerequisite
work was completed: discuss may create it, but strict planning still requires
its context artifact (or the explicit `--prd` path).

## Configuration reference

`.gsd.conf` uses `key = value` with `#` comments; do not quote values or write
shell expressions. Names are case-sensitive. Commands are executable names or
paths without whitespace, not templates. Model IDs cannot contain whitespace.

| Selection | Precedence (highest first) |
|---|---|
| Session provider | `--provider` (legacy `--agent` mapping), `GSD_PROVIDER`, first `providers` entry, legacy `provider`, deprecated `GSD_AGENT`, Claude compatibility default |
| Executable | `--agent-command`, `GSD_AGENT_COMMAND`, `GSD_<PROVIDER>_COMMAND`, `<provider>_command`, legacy `agent_command` for repo default only, built-in name |
| Model | `--model`, `GSD_MODEL`, `GSD_<PROVIDER>_MODEL`, `<provider>_model`, CLI default |
| Start behavior | `--flow` / `--auto` / `--no-flow`, `start_mode`, one flow step by default |
| Compact point | `CLAUDE_CODE_AUTO_COMPACT_WINDOW` already exported (Claude), `GSD_COMPACT_AT`, `compact_at`, `300000` |

Initialization persists the integration set selected by `--providers`; without
that flag, an explicit `--provider` selects a one-provider setup. Session overrides
on `gsdt-start` do not rewrite the set. Refer to `gsdt-init --help` for setup flags.

| Repository key | Meaning / default |
|---|---|
| `providers` | Ordered comma-separated known identities, no empty/duplicate entries; first is default |
| `claude_command`, `codex_command`, `custom_command` | Provider executable; custom requires one |
| `claude_model`, `codex_model` | Optional model ID; `default` omits the flag |
| `codex_helper_model` | Optional model ID for a fresh helper in a Codex session (a second gap review, a fallback reviewer, E1 of the look, the sketch try): `gsdt-rules helper` then shows `codex exec … -m <model>`. Not set or `default`: no `-m`, the session's model. A value that is not one model ID is left out, and `gsdt-rules helper` says so (doctor: T059, a warning) |
| `codex_exec_model` | Optional model ID that `execute` gets in a Codex session opened by `gsdt-start --auto` (a fresh session with `-m <model>`; the steps after it stay on it). Not set or `default`: no switch. `GSD_CODEX_EXEC_MODEL=<model>` in `gsdt-start`'s environment wins (`0` or `off`, there or in `GSDT_FLOW_EXEC_MODEL`, = no switch; a model name in `GSDT_FLOW_EXEC_MODEL` is the Claude mod's and is never given to Codex); `GSDT_FLOW_FRESH=0` turns the fresh sessions off, `GSDT_FLOW_FRESH_MIN=<tokens>` moves the size (default 100000). A value that is not one model ID is no switch (doctor: T059, a warning) |
| `foreman_model` | The model for the jobs of `gsdt-foreman` (for a fake project only for now). Not set: Claude's own default. |
| `foreman_files` | More files, with commas, that a foreman job may not read. `.env*` and `.mcp.json` are always closed. |
| `foreman_hosts` | Hosts, with commas, that a foreman job's commands may reach (a package registry). Not set: none. |
| `foreman_check` | The command of the project's browser checks, for example `node scripts/check-pages.mjs`. No browser can start in a job of the foreman; with this key a job asks for the check (`gsdt-foreman check [arguments]`, added at the end of the command) and it runs beside the job in a sandbox of its own: this computer only, no secrets, writing only in the worktree. Read from the main checkout. macOS only. Not set: no browser in a job. |
| `foreman_until` | `execute` = `gsdt-foreman` stops after the build. Not set: it goes on through the late steps up to "ready to finish", and asks whether to merge. |
| `foreman_job_minutes`, `foreman_silent_minutes` | When a foreman job is stopped: after this long (150), or after saying nothing for this long (30). Time the computer sleeps is not counted. A Mac with its lid closed sleeps also under `caffeinate`: keep it open, and on power, for a long run. |
| `review_provider` | Independent reviewer: `claude`, `codex`, `agy` (gsd-core's Antigravity lane: Gemini models), or `custom`. `agy` is a reviewer only, not a session provider. Not set: the other agent than the one that runs the session (`claude` in a Codex session, `codex` in a Claude session or one not known). Set to the session's own agent: it is used, with a warning (see below) |
| `planner` | Who plans a phase in `gsdt-flow`: `gsd` (default, `/gsd-plan-phase`) or `gsdt` ([`gsdt-plan`](plan-planner-readers.md), experimental) for the plan and for folding in its review. A `--research` pass and the gaps after a build stay with gsd-core. It always runs Claude, also in a Codex session. Read from the main checkout first, so it counts for a phase that is already open. Another value: gsd-core, with doctor's T099 |
| `builder` | A test, not for daily use ([plan](plan-thin-builder.md)). `gsd` (default) or `gsdt`: then each plan that `gsdt-plan` writes names our own small builder, `gsdt-builder`. `gsdt-setup` does not install that builder yet, and where gsd-core does not find it, its own builder builds. Read from the main checkout first. Another value: gsd-core's builder, with doctor's T099 |
| `start_mode` | `flow` (default) or `discuss` |
| `session_name` | `on` (default) or `off`. On: a launched Claude session is named `<prefix>-<N>-<slug>` (`claude --name`; `phase-` and an old `tk-<id>` tag dropped, cut to 48 characters; `gsdt-init`: `<prefix>-planning`; a batch: `<prefix>-batch-…`). Env `GSD_SESSION_NAME` wins. Codex and custom: nothing |
| `session_prefix` | The start of that name; default: the repo folder's name |
| `remote_control` | `on` (default) or `off`. On: the named Claude session opens with Remote Control under the same name (`--remote-control <name>`); where Remote Control is not available Claude warns and opens the session anyway. Env `GSD_REMOTE_CONTROL` wins. Needs `session_name = on` |
| `compact_at` | Tokens at which a launched session compacts: 100000–1000000, default `300000`; `default` keeps the CLI's own. Claude gets `env CLAUDE_CODE_AUTO_COMPACT_WINDOW=<n>`, and `gsdt-start` saves it in the worktree's `.claude/settings.local.json` `env` (a plain `claude` there gets it too; a window exported in your own terminal or `default` removes it; run inside a Claude session, `gsdt-start` writes the project's); Codex `-c model_auto_compact_token_limit=<n>`, custom nothing. The AIs that `gsdt-foreman` and `gsdt-plan` start get it the same way; for the foreman's a window that is only exported in its terminal does not count. A window in the `env` of a settings file that Claude reads still wins over it |
| `base` | Base branch; detect develop, main, then current branch |
| `wtdir` | Sibling worktree directory; default `<repo>-worktrees` |
| `install` | Dependency install command; detect lockfile; `none` disables; run through `sh` (Git for Windows' on Windows) |
| `premerge` | [Custom validation hook](../README.md#custom-validation-hook) (default `scripts/gsdt-premerge-check.sh`). Receives `GSDT_VALIDATION_STAGE` and `GSDT_VALIDATION_DIR`. Windows runs it through `sh`. Set `none` to use the test fallback. Set to a file that does not exist (in the main checkout or the tree being checked): `gsdt-finish` refuses |
| `test` | Test command; detected by project type (in the main checkout, else in the phase); run through `sh` the same way. No pre-merge script and no test command: `gsdt-finish` refuses until you set one here, or `none`. With `none` it finishes without tests and says so each time. A finish whose push brings only `.planning/` changes needs neither. `gsdt-finish --pr` reads `test`, `premerge` and `install` from the `.gsd.conf` on the newest base (from the main checkout when git never tracked that file) |
| `flow` | `strict` enables prerequisite checks; unset preserves legacy non-strict behavior |
| `flow_since` | Minimum phase included in doctor's historical flow-debt report |
| `flow_skip` | Phases left out of that report, e.g. `flow_skip = 13.1, 14` (accepted as they are; doctor lists them as a note) |
| `tracker` | Which tracker `gsdt-tracker` talks to: `none` (default), `clickup`, or `custom`. GSD ignores it |
| `tracker_command` | Executable for `tracker = custom` (see `docs/trackers.md`); read by `gsdt-tracker` only |
| `tracker_profile` | This project's tracker login: ClickUp reads `~/.config/gsd/clickup-<name>.env`; custom gets `GSD_TRACKER_PROFILE`; read by `gsdt-tracker` only |
| `tracker_status_start`, `tracker_status_finish` | Status that `gsdt-tracker start` / `finish` set; read by `gsdt-tracker` only |
| `tracker_list` | Where `gsdt-tracker create` puts a new ticket (ClickUp: a list id); `git config gsdt-tracker.list <id>` sets it for one clone |
| `ui_gates` | UI quality gates: `warn` (default), `strict` (the guard and `gsdt-finish` enforce), `off` |
| `acceptance` | The owner test (`gsdt-accept run`, the flow step `acceptance` of a phase with screens): `on` (default) or `off` (no step, no gate, no doctor line). Read from the main checkout first. `gsdt-accept audit` does not read it |
| `study` | The requirements steps (study, draft, gap review, approval, keep) in a repo with a knowledge base (`.planning/domain/INDEX.md` on the base, made by `gsdt-domain seed`): `on` (default) or `off` (no steps, the plain rules). Read from the main checkout. `gsdt-init` asks when it is not set (`--study` / `--no-study`; no writes `off`); `off` also silences doctor's T092 and the `gsdt-start` line about a missing knowledge base |
| `copy_files` | Gitignored files `gsdt-start` copies into a new worktree besides the default ones: a comma list of paths/globs (`config/*.yml, apps/api/.env.staging`; copied as named, even a production env). `none` = no env files. Default: `.env` and `.env.<x>` where every part is `local`, `dev`, `develop`, `development`, `e2e` or `test` (any folder, not `node_modules`); prod, staging and other names are left out and listed |
| `ui_min_font` | Smallest text size `gsdt-ui check` accepts, in px: 8–32, default `12` |
| `experimental_memory` | `selective` adds an [on-demand recall reminder](memory.md#selective-recall) to phase builder steps. Default `off`. `GSD_MEMORY_MODE` overrides this setting in the current checkout. |
| `planning_size` | What to do when `.planning/ROADMAP.md`, `STATE.md`, `REQUIREMENTS.md` or `PROJECT.md` is over `planning_max_kib` (GSD reads them at nearly every step): `warn` (default: a warning in `gsdt-start` and `gsdt-flow-next`, doctor T028) / `strict` (`gsdt-start` refuses a NEW phase; `-p` still attaches; doctor T028 is a finding) / `off` |
| `planning_max_kib` | The limit for `planning_size`, in KiB. Default `64` (about 16k tokens per file). Also the limit for each file of a phase and for `DESIGN.md`, which only gets a line in `gsdt-flow-next` and `gsdt-doctor`, never a stop; a plan there goes by its words, and a UI spec over 8,000 words is named too. A `<P>-UI-LOOK.md` over it gets its `ok` lines moved to `<P>-UI-LOOK-ok.md` by `gsdt-ui look` (`planning_size = off`: never) |
| `phase_files` | The project's own kinds of file in a phase folder, such as `NOTES, RUNBOOK` for `03-NOTES.md` and `03-RUNBOOK.md`; a name also covers its tails (`TICKET` covers `TICKET-12`). Every other `.md` file that no step reads gets one line, once, in `gsdt-flow-next` and is listed by `gsdt-doctor`. Words only: nothing is blocked, moved or deleted |
| `full_run` | The commands that are a full test run, with `;` between them: `pnpm test; pnpm --filter portal run test:e2e`. Not set: the finish's test command and the `test` / `e2e` scripts of `package.json`. Name a command here when it is started in a way the count does not see ([limits](plan-full-runs.md#known-limits)); plain words only, no quotes; two packages with one short name: write the scope (`@web/api`) |
| `full_run_limit` | `on` (default) or `off`. On: in a Claude session a second full run on unchanged code needs a reason, a third your typed `full run ok` (when the suite alone is known to be long). Not in the jobs of `gsdt-foreman`: they run with every hook off |
| `batch_finish` | `manual` (default) or `auto`. Auto: `gsdt-batch` adds `--finish`, and the batch session runs `gsdt-finish` itself as its last action, but only for a clean batch (every item built and committed, none failed or left for review, no check skipped, no open question). `gsdt-finish` still runs the tests first and never pushes when they fail. `gsdt-batch --finish` / `--no-finish` decide for one run |
| `film` | `off` = no video: the flow's `film` step, the finish's warning and doctor's film lines (T040, T097, T098) are off. Anything else = on (default) |
| `film_dir` | Where `gsdt-film run` puts the videos: a folder outside the repo (`~/` = home; a relative path is read from the main checkout). Default `~/Movies/<repo>-journeys`, else `~/Videos/<repo>-journeys` |
| `ui_url` | App address for `gsdt-ui check` / `shots`; default `http://localhost:{port}`; `{port}` / `{port:<base>}` = the phase's derived port. A phase's `url:` in `<P>-LAYOUT.md` wins (projects with several apps) |
| `ui_reset` | A command that sets the test data back, run in the worktree before `gsdt-ui check` and before the walk of `gsdt-accept run` (at most 5 minutes). Without it an earlier walk may have bought or booked something, and the pictures differ. When it fails the check counts as "could not run", never as passed. Read from the main checkout only. Never name a command that touches real data. After 5 minutes, or when the check is stopped, it ends with all that it started. A helper that it leaves in the background when it ends well (exit 0) goes on writing: let the command wait for it. Every `#` begins a comment in `.gsd.conf` and cuts the command, also inside quotes: put such a command in a script. Phases that are built at the same time and share one database wipe each other's data: give each worktree its own, or leave this out. Under `gsdt-foreman` on macOS it runs in the sandbox of the browser checks: it writes only in the worktree and the temp folder, reaches only ports of this computer, and no socket of another program (no `docker`) and no secret file. Default: none |

`gsdt-doctor` reports any other key as a likely typo (T017).

For the requirements' gap review (`gsdt-reqs review <N>`) the toolkit does run
the reviewer itself, once, read-only, in the phase worktree, with the brief on
stdin: `codex exec --ephemeral -s read-only -C <worktree> --skip-git-repo-check -o <file> -`
for `codex`, `claude --tools Read,Grep,Glob -p -` (with `CLAUDE_CODE_DISABLE_CLAUDE_MDS=1`
and `CLAUDE_CODE_DISABLE_AUTO_MEMORY=1`) for `claude`. `agy` and `custom` have no run:
exit 3 `reason=no-run-for-provider`, and a fresh helper reviews with `--print-brief` /
`--from`. The seed session's prompt per provider: `/gsdt-domain seed` (Claude), a
plain request naming the skill (Codex), the skill file (custom).

For the owner test (`gsdt-accept run <N>`, and `gsdt-accept audit`) the toolkit
runs the reviewer itself, twice (write the scenarios, judge the pictures; a third
time for a retry round), in a room: a throwaway folder outside the repo with only
the requirements, the user and the jobs, the knowledge base and the pictures. The
pictures of the dev app go to the review provider. `codex`: `codex exec
--ephemeral` with a permission profile given with `-c`
(`default_permissions="gsdt_room"`: the room, `:minimal` and Codex's own program
folder readable, the network off) and `-C <room>`; when the user's Codex config
sets `sandbox_mode` (Codex then ignores profiles), `-s read-only` instead (the
room's wall: checked with codex-cli 0.177.3, 2026-12-12). Codex marks `-c` as
deprecated, so the wall is checked before each owner test, with no model call:
`codex sandbox -P gsdt_room` with the run's own `-c` lines must read a file the
check puts in the room and fail to read one it puts in a throwaway folder outside;
anything else stops the test with exit 3 `reason=no-wall` (`status: error`) and
the reviewer is never started (not on Windows, where `codex sandbox` was never
tried, and not with `-s read-only`). The compact point (`-c
model_auto_compact_token_limit`) needs no check: a Codex that refuses `-c` fails
the launch loudly. Every
MCP server the user's `~/.codex/config.toml` defines is turned off for the run by
name (`-c mcp_servers={"<name>"={enabled=false},…}`). `claude`: `claude --restricted
--strict-mcp-config --permission-prompts none --tools Read,Grep,Glob -p -`, run in
the room. `agy` and `custom` have no one-shot run: exit 3
`reason=no-run-for-provider`, and a fresh helper of the working agent takes the
room: `--print-brief`, then `--from <file> --reviewer "<who> (fallback: <why>)"`,
once per stage (an audit: keep the same `--out` for every stage). Outside a
set-up repo the audit's reviewer is `--reviewer` (default: the other agent than the session's, as below).

`review_provider` selects a request, not a built-in subprocess runner. The external
`gsd-review` skill supports the named flags (`--claude`, `--codex`, `--agy`); its installation and CLI access
must be checked by the active agent. If absent, or for `custom`, use a separate
reviewer session and record verified findings in `<P>-REVIEWS.md`. The toolkit
does not invent `--custom`, silently skip review, or promise automatic delegation.
A `<P>-REVIEWS.md` whose configured reviewer's section is empty or holds only
an error (a usage limit: Codex's "hit your usage limit", Claude's "hit your
5-hour limit") does not count. On a Codex usage limit, run
`gsdt-codex-wait --wait-only` as a background job, then review again.

A Claude login prompt can arrive with a successful exit code. The plan review
stays open if a plan section contains only that prompt. Check `claude auth status`
from the session that launches the reviewer. A terminal and an agent may have
different sign-in states even in the same directory. If the terminal is signed
in, use that terminal for the approved review in the same worktree. Run
`gsdt-flow-next <N>` first and follow any `--recover-review` instruction to
reuse completed work. Keep credentials and account details private.

Before a long run, check the reviewer early: `gsdt-flow-next <N> --reviewer`
prints `reviewer=`, `state=` and `why=` and does nothing else (no step, no
review, nothing written). `state=ready` means signed in here, now; `not-ready`
means no reviewer resolves, its program is missing, or its own status command
says signed out; `unknown` covers `agy` and `custom` (no check), a timeout and
any unclear answer. The check is local only: `claude auth status --json` or
`codex login status`, run with stdin closed, in a neutral folder, for at most
five seconds. The program is found once, with the caller's PATH and folder,
and that path runs with the caller's environment. A status answer counts only
when every line agrees with its exit code; a truncated or contradictory one
(also a sign-in line with no method beside a valid one) is `unknown`.
`gsdt-start --auto` prints the same answer as one line on stderr before it
opens a session in a terminal. On `not-ready` it then asks once,
`Start anyway? [y/N]`, before the session opens and after it has released the
checkout's command lock, so other commands never wait on the answer: no (the
default, also at end of input) leaves the worktree ready, prints one fixed line
(sign the reviewer in, then run the same `gsdt-start` command again) and exits
1; yes opens the session. `ready` and `unknown` never ask, and a print-only start,
no terminal or a start without `--auto` stays as it was. A watched Codex
session that restarts fresh is not checked or asked again; its first prompt
and every restart's name the same order as the skill: `gsdt-flow-next <N>
--reviewer` first (tell only), then the skill's own order, its entry
checkpoint first. The `gsdt-flow`
skill in an `--auto` run (not `--dry-run`) runs the check first in each session,
handoffs included: on `not-ready` it tells the user who, why and the fix in one
line and goes on, never asking or stopping; on `unknown` it says so and goes
on. Every review rule above still applies when the review runs.

The reviewer is never meant to be the builder's own AI. `reviewerFor`
(`src/provider.ts`) is the one answer to who reviews; the plan review, the gap
review, the owner test and the guard all ask it. Set `GSD_SESSION_PROVIDER` to `claude`, `codex` or `custom` to identify the
agent running a toolkit command. Otherwise the toolkit reads the Claude Code
and Codex session variables. If both are present, it checks the nearest agent
in the process tree. If the sandbox blocks inspection or no agent can be
identified, set `GSD_SESSION_PROVIDER` to the current builder for the review
command. For example, inside Codex run
`GSD_SESSION_PROVIDER=codex gsdt-reqs review 1`. With `review_provider` not set, the
reviewer is the other agent: a Codex session gets `/gsd-review … --claude` and
`gsdt-reqs review` runs `claude`. With `review_provider` set to the session's
own agent, it is still used, but `gsdt-flow-next` puts "the reviewer is the
same AI as the builder" first in the note of `gap-review`, `review` and
`acceptance`; `gsdt-reqs review` and `gsdt-accept run` print it on stderr and
write `same-ai: yes` into the file's header. It is a warning, never a gate.
`gsdt-doctor` warns (T094) when `review_provider` is set to an agent that is also
in `providers`.

`.gsd/INSTRUCTIONS.md` holds only the repo's values, a short core and a
pointer; the rules themselves are `gsdt-rules`' output, so they follow the
installed release. T016 fires only when the repo's values or the core
changed (or for a full block from before the split, once). T062: Claude is
configured but `gsdt-rules` is not on PATH, or no user-level `SessionStart`
hook runs it — re-run `gsdt-setup` (`--no-user-hook` makes it a note).
For Codex in `providers`, doctor adds a note (no code) when the toolkit's
`SessionStart` and `UserPromptSubmit` hooks are not in `~/.codex/hooks.json`
(`GSD_CODEX_HOOKS` overrides the path): the fix is the reinstall line with
`--agent codex`, then `/hooks` in Codex. Doctor cannot see whether the hooks
were approved; a changed hook command needs a new approval, so the toolkit
writes the same command from release to release (the bin dir path and fixed
flags only). A new bin dir (a different npm prefix, another Node under nvm)
changes the command, and Codex then skips the hooks until they are approved again.

Doctor checks complete instruction blocks and actual command routes. Native-hook
states are `present`, `absent`, `invalid`, or `unsupported`.
Its remediation uses `gsdt-init --no-launch`, preserving the configured provider set.
