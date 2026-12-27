# Codex gaps

What a Codex session does not get that a Claude session does.
A phase runs safely with Codex: worktrees, claims, the guard, the flow steps
and gates, the finish, the compact point and the model choice all work.
The gaps below are comfort and visibility features.

Checked against the code on 2026-12-12 (`src/provider.ts`, `docs/providers.md`,
`docs/features.md`, `src/commands/batch.ts`, `src/commands/batch-report.ts`).
Second pass the same day: each of the 13 rows read again in the code (all
hold), the fixes looked up in Codex itself, and 9 more gaps found (14–22).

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

Later (2026-12-27): full test runs are counted by a hook in Claude only ([plan](plan-full-runs.md)). In Codex the rule is
words, in `gsdt-quality`: its record does not say who wrote a message, its hook on shell commands was never tried here,
and a new hook waits for an approval by hand.

## Can each gap be fixed for Codex?

Checked on codex-cli 0.177.3 (2026-12-12). Sources: the local binary
(`codex --help`, `codex features list`, `codex app-server generate-json-schema`)
and the official docs. Later the same day the hooks, the env names, a skill
called by name and the network were tried on a live session: the results are
in `docs/plan-codex-gaps.md`, Step 0. "From docs" below means read, not tried.

What Codex has (local binary unless said):

- **Hooks**, stable and on. 14 events: `SessionStart`, `SessionEnd`,
  `UserPromptSubmit`, `PreToolUse`, `PermissionRequest`, `PostToolUse`,
  `PreCompact`, `PostCompact`, `Stop`, `SubagentStart`, `SubagentStop`,
  `Interrupt`, `PreModelRequest`, `PostModelRequest`. No `Notification` event.
  Files: `~/.codex/hooks.json` (user), `.codex/hooks.json` (repo, trusted
  projects only), `[hooks]` in `config.toml`. From docs: the hook gets JSON on
  stdin (`session_id`, `transcript_path`, `cwd`, `hook_event_name`, `model`;
  `prompt` on `UserPromptSubmit`; `tool_name` and `tool_input` on `PreToolUse`);
  exit 2 blocks; stdout of `SessionStart` and `UserPromptSubmit` is added to
  the context (limit 2,500 tokens, more is spilled to a file).
- **The hook catch (from docs):** a hook runs only after the user approved it
  once in Codex with `/hooks`. The approval is tied to a hash: a changed hook
  is skipped, silently, until approved again.
- **Skills:** `~/.agents/skills`, called with `$name`; only name and
  description load at start, the whole file on use.
- **Helpers:** `multi_agent` is on (marked deprecated), `multi_agent_v2` is
  stable but off. Agent files `~/.codex/agents/*.toml` can name a `model`. A
  helper has the parent's sandbox (from docs). Whether its context is fresh:
  not known.
- **No way to clear a running session from outside:** no mod API, a hook
  cannot type `/new` or `/compact`, `step_model_switching` is under
  development and off. The app-server (`thread/start`, `turn/start`,
  `thread/compact/start`) can, and is experimental.
- **Session logs:** `~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl` hold
  `token_count` events, the model (`turn_context`), the `cwd` (`session_meta`),
  and a helper's `parent_thread_id`.
- **Notifications built in:** `tui.notifications` (`agent-turn-complete`,
  `approval-requested`). `notify` fires on turn end only and takes one program.
- **Questions:** the question tool (`request_user_input`) works in Plan mode
  only; `default_mode_request_user_input` is under development and off.

| # | Gap | Fix for Codex? | How |
|---|---|---|---|
| 1 | Fresh context between flow steps | Partly | Nothing can clear a running Codex session from outside. (a) Half by hand: a `PostToolUse` hook on `gsdt-flow-next` adds one line, "new step: ask the user to type `/new`, then `$gsdt-flow <N>`". (b) The real fix: drive Codex through its app-server, one thread per step. Large work, experimental protocol. (c) Today: only the compact point |
| 2 | Model switch before `execute` | Partly | A hook cannot change the model. The user types `/model`; or helpers get their own model (`agents.default_subagent_model`, an agent file's `model`) |
| 3 | Native guard hook | Yes for typed prompts, no for the agent's own skill use | `UserPromptSubmit` sees the typed text (`$gsd-plan-phase 3`) and exit 2 refuses it. `PreToolUse` sees shell commands, patches and MCP tools, not a skill being read. So rule 0 and the strict rules can hold for what the user types; what the agent starts itself is still only `gsdt-flow-next`'s guard |
| 4 | Rules at session start | Yes | A `SessionStart` hook running `gsdt-rules --hook`: its stdout becomes context. `gsdt-rules` prints about 5 KB (about 1,300 tokens), under the 2,500 limit |
| 5 | Desktop notifications | Yes, two ways | No toolkit work: `tui.notifications` in `~/.codex/config.toml`. Or hooks `Stop` and `PermissionRequest` → `gsdt-notify --hook`. Not `notify`: one program only, and it is taken here |
| 6 | Session tracking (`gsdt-list`, board, repos) | Yes | The same hook on `SessionStart`, `UserPromptSubmit`, `Stop`, `PermissionRequest`, `SessionEnd`: the fields `recordHook` reads are there. Open: no `CLAUDE_PID` twin, so pruning dead sessions needs another way |
| 7 | Session name and Remote Control | Partly | No `--name` at launch. `/rename` typed in the session, then `codex resume <name>`. Remote control is one daemon for all sessions |
| 8 | Slash skills | Yes | `$gsdt-flow <N>` is Codex's own way and the skills already name it. `providerPrompt` can send it. To try first: `$name` in the prompt given on the command line |
| 9 | `gsdt-batch` strong model by default | Yes | The owner picks a default Codex model for batches (a `codex_batch_model` key) |
| 10 | `gsdt-batch --advisor` | No | Codex has no advisor. The nearest thing is a helper on a stronger model |
| 11 | `gsdt-batch-report` | Yes | The session logs hold tokens, model, cwd and the parent of each helper |
| 12 | Doctor skill's context checks | Partly | `codex doctor --json` (health), `codex debug prompt-input` (the prompt the model sees, so its size can be counted), `/status`. No per-part token list |
| 13 | The user's own Claude mods | No | They use Claude Code's mod API; Codex has none |

**Summary:** Yes 7 (3 in part, 4, 5, 6, 8, 9, 11) · Partly 4 (1, 2, 7, 12) · No 2 (10, 13).

Gaps 3, 4, 5 and 6 are one piece of work: `gsdt-setup --agent codex` writes one
hooks file, and doctor checks that the hooks are there and approved.

## More gaps (second pass)

Found by reading every provider branch in `src/`, the step texts of
`gsdt-flow-next` and the skills. Each was checked in the code. Most serious first.

| # | Gap | Claude | Codex | Kind | Fix |
|---|---|---|---|---|---|
| 14 | The reviewer is the builder's own AI | `review_provider` defaults to `codex`: another AI checks Claude's work | A Codex builder is checked by Codex: the gap review and the owner test (`reviewerRun`). The plan review is worse: gsd-core's `/gsd-review` tells the AI to skip its own CLI, so `--codex` leaves no reviewer. Nothing compares the two settings: not doctor (T060 checks the name only), not `gsdt-start`, not `gsdt-flow-next` | accuracy: three gates | When the session's provider is the reviewer, use the other one (`claude` is already a reviewer in `reviewerRun`), else refuse with one clear line. Doctor: a warning when `providers` has `codex` and `review_provider` is `codex` or unset. Open: how `gsdt-flow-next` learns which agent runs it |
| 15 | "A fresh helper" steps | A subagent: the second gap review, E1 of the look (the first-time user), the fallback of the owner test | The texts only say "if you cannot start a helper, leave the step open" (`skills/gsdt-domain`) and "no helpers in this agent: do it yourself" (E1). So the builder judges its own screens, or the step stays open. Codex has helpers, but the text does not say how, and a helper shares the parent's sandbox | accuracy | For Codex a fresh helper is a new process: `codex exec --ephemeral -s read-only` (what `reviewerRun` does), or the other AI's CLI. Best: the command starts it, so no text is needed |
| 16 | The helper's model | Named: Haiku for lookups, Sonnet or Opus for the batch scout, "the strong model" for the second review | No rule: the session's model | quality, cost | Agent files with a `model` (`~/.codex/agents/*.toml`), or `agents.default_subagent_model` |
| 17 | The `-c` flag is marked deprecated in 0.177.3 | does not apply | The toolkit passes three things with `-c`: the compact point, the owner test's wall (`default_permissions`, `permissions.*`), and MCP servers off (`src/provider.ts` 715, 754, 763–765) | safety, later. Tried on 0.177.3 with no model call: `-c` still works and the wall holds (`codex sandbox -P gsdt_room …` reads the room, refuses a file outside, a write and the network). The risk is a later Codex that drops the keys: the room would have no wall, in every repo that uses Codex as the reviewer, today's default | Check the wall before each owner test with that same command and stop with `reason=no-wall` when it does not hold. `docs/providers.md` says "checked on Codex CLI 0.153.4": write the new check down |
| 18 | The strict rules on typed commands | The hooks refuse a typed `/gsd-plan-phase` while a gate is open | Nothing refuses a typed `$gsd-plan-phase`: only the rules text | safety | The same as gap 3: `UserPromptSubmit` |
| 19 | `run=/gsd-…` is Claude's form | Works as typed | Codex must turn it into `$gsd-…`; the flow skill says so only in general words | looser | Name the `$` form in the flow skill, or print the form of the agent that asks |
| 20 | Questions | A question box, or plain text | In its normal mode Codex is told to assume, not to ask (from docs). Risk for every step that stops for the owner | accuracy, not tried | One rules line for Codex: ask in plain text and end the turn. Then try one phase |
| 21 | The Playwright tip | Doctor says when Claude has no Playwright MCP server (`uiPlaywrightMcp` reads Claude's files only) | No tip: a click-through is skipped without a word | visibility | Read `[mcp_servers.*]` of `~/.codex/config.toml` too (`codexMcpNames` parses it already) |

| 22 | Commands that need the network | A Claude session runs them | Not tried: Codex's own sandbox has no network by default, and `gsdt-reqs review`, `gsdt-accept run`, `gsdt-start` and `gsdt-finish` start a reviewer or push. Codex may ask to step out of its sandbox, or the command may fail | not known | Try it first (probe P6 of the plan) |

Also seen, smaller: `reviewsProblem` knows Codex's usage-limit words only
("hit your usage limit"). It matters once Claude is the reviewer (gap 14).
Claude's exact words were not checked.

## Built so far

On branch `codex-fixes` (from `domain-skill-load`; pushed, not merged), 2026-12-12:

- **Gap 14:** `reviewerFor` (`src/provider.ts`) is the one answer to "who
  reviews". `review_provider` not set: the other agent than the session's
  (`claude` for a Codex session). Set to the session's own agent: used, the
  notes of `gap-review`, `review` and `acceptance` say so first, and the
  review file gets a `same-ai: yes` line. Doctor warns (T094). The session's
  agent comes from `sessionProvider`; the Codex variable in it (`CODEX_THREAD_ID`)
  is confirmed on a live session.
- **Gap 17:** `gsdt-accept run` and `audit` check the room's wall with
  `codex sandbox` before Codex enters it, and stop with `reason=no-wall` when
  it does not hold. Not on Windows (never tried there).
- A Claude reviewer's usage limit ("hit your 5-hour limit", the one wording
  seen) is no pass any more.
- **Gaps 3, 4, 5, 6, 18 (the hooks):** `gsdt-setup --agent codex` writes
  `~/.codex/hooks.json`: the rules at session start, the guard on a typed
  `$gsd-…` / `/gsd-…` prompt, notifications on an approval prompt, and the
  session's note (`gsdt-list`, `gsdt-board` show it as Codex). The hooks wait
  for one approval: type `/hooks` in Codex. A hook whose command changed (npm's
  bin folder moved) waits again. Doctor notes missing hooks; it does not read
  the approval state.
- **Gaps 8, 19, 20 (Codex's own words):** the start line is the skill call
  first (`$gsdt-flow 3 — …`); a `run=` line `/gsd-x` means `$gsd-x` in Codex;
  the rules say: ask in plain text and end the turn, and never skip a step the
  sandbox refused.
- **Gaps 15, 16 (a fresh helper):** `gsdt-rules helper` prints how, for the
  agent that asks: in Codex a new process (`codex exec --ephemeral -s read-only …`),
  `-m` only from `codex_helper_model`. No helper can run: the step stops; the
  builder never judges in its place.
- **Gap 21:** doctor's Playwright tip looks at Codex's MCP servers too.
- **Gap 11:** `gsdt-batch-report` reads Codex's session logs. No real Codex
  batch has been run yet: tested on made-up logs only.
- **Gaps 1, 2 (a fresh context between flow steps, the model before
  `execute`):** `gsdt-start -p <N> --auto --provider codex`, in a terminal,
  stays the parent of the Codex window and watches it (`src/flow-fresh.ts`,
  `runSupervised` in `src/stdio.ts`). When `gsdt-flow-next <N> --auto`, run by that
  session, names a new step and the context holds 100k tokens or more (read
  from the session's own log), or the step is `execute` and `codex_exec_model`
  (or `GSD_CODEX_EXEC_MODEL`) names a model the session is not on, it prints
  `fresh=<step>` and tells the agent to end its turn. Once the turn ended and
  nothing was typed after it, `gsdt-start` closes the window and opens a new
  one on the same phase with `--auto`, any UI override, and the selected model. The same steps keep the context as
  in the Claude mod (`ui-decision`, `ui-agree`, `replan`, `done`), and the same
  env names (`GSDT_FLOW_FRESH=0`, `GSDT_FLOW_FRESH_MIN`). Limits: only a window
  opened by `gsdt-start --auto` in a terminal (a Codex window opened by hand is
  never restarted); it needs the toolkit's Codex hooks, approved with `/hooks`
  (without them `gsdt-start` says so and launches as before); not on Windows;
  the window is closed by a signal, so Codex's own "session ended" housekeeping
  does not run for it (the toolkit removes its own note); the old session stays
  in Codex's history (`codex resume`). A session that is working or waiting on
  an approval is never closed.
- **The note's pid:** Codex runs its hooks from a shared background process
  (`codex app-server --managed-daemon`), not from the window. A note now keeps
  the hook's parent only when it is the window itself; a note with no pid is
  shown while any Codex window runs on the machine.

Checked by hand in a real Codex session (codex-cli 0.177.3, toolkit 0.24.0,
2026-12-12): after `gsdt-setup --agent codex`, Codex shows "Hooks need review:
6 hooks are new or changed" and "Trust all and continue" approves them; a new
session knows the rules without running anything; a typed `$gsd-new-project`
in a folder with no setup shows "Blocked by hook" with the guard's `BLOCKED:`
lines, and no model turn; `gsdt-list` shows the session as `codex`, "your
turn" after its answer (the note's pid was Codex's shared background process,
not the window: fixed in 0.25.0, see "The note's pid" above).

Still to check by hand: a notification on an approval prompt (this also shows
whether `PermissionRequest` fires); a helper started as `gsdt-rules helper`
says.

Checked by hand for gaps 1 and 2 (codex-cli 0.177.3, 2026-12-13, small
sessions with a stand-in `gsdt-flow-next`, no phase): `runSupervised` closed a
real Codex window after its answer and opened a new one in the same terminal,
the terminal back to normal in between (echo on, line mode); a command run by
Codex sees `CODEX_THREAD_ID` = the `session_id` its hooks get; the `fresh=`
line is found in a real session log (Codex logs a command's output as parts,
one of them JSON holding the text).

Still to check by hand for gaps 1 and 2: a whole phase (`GSDT_FLOW_FRESH_MIN=1`
forces a restart at the next step) — that Codex ends its turn on `fresh=`, and
`gsdt-list` during and after.

Not built: gap 9 (`codex_batch_model`, the owner's pick: wait for a real
Codex batch), 7, 10, 12, 13 (Codex has no such thing).

## The order it was built in

The full plan, with files and tests per group: `docs/plan-codex-gaps.md`.

1. Gap 14 (the reviewer is another AI). It is the only one that makes a gate
   say yes when nobody else looked.
2. Gap 17 (`-c`). It is not broken today. It breaks without a word later.
3. The hooks: gaps 3, 4, 5, 6 and 18 in one go, with the doctor check.
   First try one hook on a real Codex session.
4. Gap 15 (the fresh helper as a new process), then 8 and 19 (the `$` form).
5. The rest: 11, 9, 16, 21, 12.
6. Gaps 1 and 2: not from inside Codex (nothing can clear it), but from
   `gsdt-start`, the parent of the window: it closes it and opens a new one.

## Not a gap

- Worktrees, claims, `gsdt-start`, `gsdt-finish`, `gsdt-list` table.
- The mandatory guard (`gsdt-worktree-guard`, called by `gsdt-start` and `gsdt-flow-next`).
- Flow steps and gates (domain, stack, UI, acceptance, reviews) for the steps
  `gsdt-flow-next` names. (Gaps 18 and 14, a command typed past the flow and
  the same AI as reviewer, are built: see "Built so far".)
- Compact point: Codex gets `-c model_auto_compact_token_limit=<n>` (but see gap 17).
- Model choice: `--model`, `GSD_CODEX_MODEL`, `codex_model`.
- Skills: installed for Codex in `~/.agents/skills`.
- Handoff: `gsdt-start -p <N> --provider codex` on the same phase (one writer at a time).

## Setup reminder

On the machine, Codex needs the skills, the hooks and gsd-core once:
`gsdt-setup --agent codex` (it writes `~/.agents/skills` and
`~/.codex/hooks.json`), then `/hooks` in Codex to approve the hooks. Doctor says so when
a repo's providers list has `codex` and the skills are missing.

Codex is set up only when it is in the providers list:

```sh
gsdt-init --providers claude,codex --provider claude      # new repo
gsdt-init --providers claude,codex --no-launch            # add Codex later
gsdt-start -p <N> --provider codex                        # a phase on Codex
```
