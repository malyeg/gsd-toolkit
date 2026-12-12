# Codex gaps

What a Codex session does not get that a Claude session does.
A phase runs safely with Codex: worktrees, claims, the guard, the flow steps
and gates, the finish, the compact point and the model choice all work.
The gaps below are comfort and visibility features.

Checked against the code on 2026-12-12 (`src/provider.ts`, `docs/providers.md`,
`docs/features.md`, `src/commands/batch.ts`, `src/commands/batch-report.ts`).

## Gaps

| # | Gap | Claude | Codex | Where |
|---|---|---|---|---|
| 1 | Fresh context between flow steps | `gsdt-flow-fresh` mod: over 100k it ends the turn, `/clear`, then `/gsdt-flow <args>` | none: the context grows until Codex compacts it | `mods/gsdt-flow-fresh/` |
| 2 | Model switch before `execute` | the same mod: a Fable session gets `/model opus` | none | `mods/gsdt-flow-fresh/` |
| 3 | Native guard hook | `PreToolUse(Skill)` in the repo, plus the user-level `--global` hook (rule 0, typed slash commands) | none: only the guard inside `gsdt-start` / `gsdt-flow-next`, and the skill's written rule | `src/guard.ts`, `gsdt-setup` |
| 4 | Rules loaded at session start | `SessionStart` hook runs `gsdt-rules --hook` | the `AGENTS.md` line asks the agent to run `gsdt-rules` | `src/rules-text.ts` |
| 5 | Desktop notification when a session waits | `gsdt-notify --hook` (`Notification`, `PreToolUse(AskUserQuestion)`) | none | `src/commands/notify.ts` |
| 6 | Session tracking | notes in `~/.config/gsd/sessions/`: shown in `gsdt-list` "in flight", `gsdt-board`, `gsdt-repos` "N sessions waiting" | a Codex session is not seen | `src/sessions.ts` |
| 7 | Session name and Remote Control | `--name`, `--remote-control <name>` | not passed | `providerArgv` in `src/provider.ts` |
| 8 | Slash skills | `/gsdt-flow <N>`, `/gsd-discuss-phase <N>`, `/gsdt-batch …` | a plain-words prompt naming the skill: works, but looser | `providerPrompt` in `src/provider.ts` |
| 9 | `gsdt-batch` model | Opus by default | the provider's usual model | `src/commands/batch.ts` |
| 10 | `gsdt-batch --advisor` | yes (experimental) | refused: "--advisor is Claude-only" | `src/provider.ts` |
| 11 | `gsdt-batch-report` | token report from Claude transcripts | "not supported yet" | `src/commands/batch-report.ts` |
| 12 | Doctor skill's context checks | `/skill-doctor`, `/context`, `/doctor` | skipped | `skills/gsdt-doctor` (section 6) |
| 13 | The user's own Claude mods (e.g. the cache-compact mod) | run | do not run (not part of the toolkit) | outside this repo |

## Can each gap be fixed for Codex?

Checked on codex-cli 0.177.3 (2026-12-12): `codex features list` shows
`hooks` stable and on (`~/.codex/hooks.json`), `plugins` stable,
`plugin_hooks` removed; `config.toml` has `notify` (runs a program when a turn
ends); `codex remote-control` is experimental and daemon-wide; there is no
`--name` flag. Which hook events Codex sends was NOT tested: every "Maybe"
waits on that.

| # | Gap | Fix for Codex? | How |
|---|---|---|---|
| 1 | Fresh context between flow steps | Partly | No mod API in Codex. Instead: start a new Codex session per flow step (`gsdt-start` loop or `codex resume`), not `/clear` in place |
| 2 | Model switch before `execute` | Partly | Same way: the new session for `execute` gets `--model` |
| 3 | Native guard hook | Maybe | Codex `hooks.json` exists; needs a check that a hook sees skill use / typed prompts and can block (exit 2). Today the command guard covers it (`docs/fix-plan.md` B01) |
| 4 | Rules at session start | Maybe (likely yes) | A session-start hook in `~/.codex/hooks.json` running `gsdt-rules --hook`, if Codex has that event. The `AGENTS.md` line already works |
| 5 | Desktop notifications | Yes | `notify` in `~/.codex/config.toml` on turn end. Catch: only one `notify` program, and yours is already the Computer Use client, so `gsdt-notify` must call it on |
| 6 | Session tracking (`gsdt-list`, board, repos) | Yes | Codex hooks or `notify` write the same session notes; or read `~/.codex/sessions/` (`gsdt-codex-wait` already reads those logs) |
| 7 | Session name and Remote Control | No / Partly | No `--name` flag. Remote control is one daemon for all sessions, not per session |
| 8 | Slash skills | Maybe | Check whether Codex can call a skill by name in the prompt; today the plain-words prompt works |
| 9 | `gsdt-batch` strong model by default | Yes | Pick a default Codex model for batches (a `codex_batch_model` key or the same Opus-style rule) |
| 10 | `gsdt-batch --advisor` | No | Codex has no advisor feature |
| 11 | `gsdt-batch-report` | Yes | Read Codex's session logs (`~/.codex/sessions/**.jsonl`), which hold token counts |
| 12 | Doctor skill's context checks | Partly | `codex doctor` checks install and config health, not context size |
| 13 | The user's own Claude mods | No | They use Claude Code's mod API; Codex has none |

**Summary:** Yes 4 (5, 6, 9, 11) · Maybe 3 (3, 4, 8) · Partly 3 (1, 2, 12) · No 3 (7, 10, 13).

## Not a gap

- Worktrees, claims, `gsdt-start`, `gsdt-finish`, `gsdt-list` table.
- The mandatory guard (`gsdt-worktree-guard`, called by `gsdt-start` and `gsdt-flow-next`).
- Flow steps and gates (domain, stack, UI, acceptance, reviews).
- Compact point: Codex gets `-c model_auto_compact_token_limit=<n>`.
- Model choice: `--model`, `GSD_CODEX_MODEL`, `codex_model`.
- Skills: installed for Codex in `~/.agents/skills`.
- Handoff: `gsdt-start -p <N> --provider codex` on the same phase (one writer at a time).

## Setup reminder

Codex is set up only when it is in the providers list:

```sh
gsdt-init --providers claude,codex --provider claude      # new repo
gsdt-init --providers claude,codex --no-launch            # add Codex later
gsdt-start -p <N> --provider codex                        # a phase on Codex
```
