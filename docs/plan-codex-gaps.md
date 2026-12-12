# Fix plan: the Codex gaps

The gaps are in `docs/codex-gaps.md` (gaps 1–22). This file says what to build,
in which order, in which files, and how to check it. It is written for a
session that has not seen the research.

## Before you start

- **Base branch.** `domain-skill-load` (pushed, not merged to `main` yet). It
  changes the same files (`src/commands/flow-next.ts`, `src/guard.ts`,
  `skills/gsdt-flow/SKILL.md`, the goldens). Branch from it, or from `main`
  once it is merged. Never from today's `main`.
- **One worktree per group**, under `.claude/worktrees/`, branch `codex-<group>`.
  Never edit the main checkout.
- **Tests.** Run only the files each group names, plus `npx tsc --noEmit`.
  Never the whole suite locally. Regenerate goldens with
  `UPDATE_GOLDEN=1 node --test <file>` and read `git diff tests/golden`.
  A skill text change always changes `tests/ts/p5-doctor.test.ts` goldens.
- **Rules that hold for every group** (from `CLAUDE.md`):
  - An adapter (`src/provider.ts`) holds no phase state and no gate.
  - A new check never pulls back a phase that is already past the step.
  - One definition per answer: callers ask it, they never work it out again.
  - No version number in a command's output (it breaks goldens at a release).
  - Tests never touch the real `~/.claude`, `~/.codex`, `~/.config`: use the
    env overrides (`GSD_CODEX_HOOKS`, `CODEX_HOME`, `XDG_CONFIG_HOME`).
  - Docs to keep in step: `docs/providers.md`, `docs/features.md`,
    `docs/codex-gaps.md`, `CLAUDE.md`, the command's `--help`.
- **No CHANGELOG section for unreleased work exists.** Collect one line per
  group in the commit message; they go in at the next release.

## Step 0: try it on a real Codex session first

Nothing below was run on a live Codex session: the account was at its usage
limit. Groups 3, 4 and 5 rest on these facts. Try each, write the result into
`docs/codex-gaps.md`, and change the plan where a fact is wrong. Use a
throwaway repo and a throwaway `CODEX_HOME` copy where you can.
Some need the owner at the keyboard (marked).

| # | Question | How to try | Needed by |
|---|---|---|---|
| P1 | Which env variables does Codex give a shell command it runs? | In a Codex session: `env \| grep -i codex`. Look for `CODEX_THREAD_ID`, `CODEX_SANDBOX`. In `codex exec` too | G1 |
| P2 | Does a `SessionStart` hook's stdout reach the model? How is a new hook approved? | `~/.codex/hooks.json` with one hook that prints a code word; ask the model for the word. Note what `/hooks` shows and whether an unapproved hook says anything (owner) | G3 |
| P3 | Does `UserPromptSubmit` get the typed text, also `$gsd-plan-phase 3`, and does exit 2 refuse it? What does the user see? | A hook that writes its stdin to a file and exits 2 on `$gsd-` (owner) | G3 |
| P4 | What do `Stop`, `PermissionRequest` and `SessionEnd` send on stdin? | The same hook on those events; keep the key names only | G3 |
| P5 | Does `$gsdt-flow 3` work as the prompt given on the command line (`codex '$gsdt-flow 3'`)? | Run it in a set-up test repo with the skills installed (`gsdt-setup --agent codex`) | G5 |
| P6 | Can a command inside a Codex session reach the network? (`gsdt-reqs review` starts `codex exec` or `claude -p`; `gsdt-start` and `gsdt-finish` push) | In a Codex session run `gsdt-reqs review <N> --print-brief`, then a real review; note whether Codex asks to step out of its sandbox | G1, G4 |
| P7 | Does Codex stop and ask in plain text when a step says "wait for the user"? | Drive one test phase to the `approve` step | G5 |
| P8 | Is a Codex helper's context fresh, and can it get another model? | Ask a session to start a helper from an agent file with a `model`; read the helper's session log | G4 |

Tried on a live session (2026-12-12, codex-cli 0.177.3, `codex exec` in a
throwaway repo, hooks given with `-c hooks.<Event>=[{hooks=[{type="command",command="…"}]}]`
and `--dangerously-bypass-hook-trust`; the user's settings were not touched):

- **P1, answered.** A shell command Codex runs gets `CODEX_THREAD_ID`,
  `CODEX_SESSION_ID`, `CODEX_SANDBOX`, `CODEX_SANDBOX_NETWORK_DISABLED`,
  `CODEX_VERSION`, `CODEX_CI`, `CODEX_TOOL_CALL_ID`. A hook's own
  environment has none of them.
- **P2, answered (not the approval part).** `SessionStart`'s stdout reaches
  the model and is obeyed (a rule "end every answer with KIWI" was kept in
  every run). How `/hooks` approval looks was not tried (it needs the TUI).
- **P3, answered.** `UserPromptSubmit` gets the typed text in `prompt`; exit 2
  refuses it ("hook: UserPromptSubmit Blocked", no model turn). What the
  user sees in the TUI was not tried.
- **P4, answered but for one event.** Stdin keys seen. All: `session_id`,
  `transcript_path` (null with `--ephemeral`), `cwd`, `hook_event_name`.
  All but `SessionEnd`: `model`, `permission_mode`. `SessionStart`:
  `source`. `UserPromptSubmit`: `turn_id`, `prompt`. `PreToolUse`:
  `turn_id`, `tool_name` (`Bash`), `tool_input.command`, `tool_use_id`.
  `Stop`: `turn_id`, `stop_hook_active`, `last_assistant_message`.
  `SessionEnd`: `reason`. `PermissionRequest` did not fire (nothing asked).
- **P5, answered.** `codex exec '$probe-skill alpha beta'` loaded a skill
  from the repo's `.agents/skills` and passed the arguments.
- **P6, answered.** In the sandbox a command has no network (`curl` exit 6).
  Codex then ran it again outside the sandbox and it worked: in `exec` by
  itself, in a normal session it asks the user. So a reviewer run or a push
  from a Codex session costs one approval.
- **P7 and P8:** not tried (they need the TUI, and a helper).
- The file form `~/.codex/hooks.json` was not tried (only the `-c` form):
  its shape is from the docs and the app-server schema.

Already tried, no model needed (2026-12-12, codex-cli 0.177.3):

- `-c` still works: `codex -c features.memories=true features list` flips the flag.
- The reviewer's wall holds:
  `codex sandbox -P gsdt_room -c 'permissions.gsdt_room.filesystem={":minimal"="read", "<room>"="read"}' -c 'permissions.gsdt_room.network.enabled=false' -C <room> -- <cmd>`
  reads a file in the room (exit 0), refuses a file outside ("Operation not
  permitted"), refuses a write in the room, and has no network.

## Group 1: the reviewer is never the builder's own AI (gap 14)

The only gap where a gate can say yes when nobody else looked. Build it first.

**What.**

1. `src/provider.ts`: `sessionProvider(env)`: which agent runs this command.
   `GSD_SESSION_PROVIDER` (tests, and a way out) → Claude's own variable
   (`CLAUDECODE` or `CLAUDE_CODE_ENTRYPOINT`: both are set in a command Claude Code runs, checked) → Codex's (from P1) → `''` (not
   known). No guessing: not known stays not known.
2. `src/common.ts` (or `src/provider.ts`): `reviewerFor(repo, session)`, THE
   answer to "who reviews". Today five places read `review_provider` with a
   `|| 'codex'` default (`src/commands/flow-next.ts` 283, `src/guard.ts` 454,
   `src/commands/reqs.ts` 173, `src/commands/accept.ts` 130 and 365). All five
   ask the new function and nothing else.
   - The key is not set: the reviewer is the other one (`claude` for a Codex
     session, `codex` for a Claude session or when the session is not known).
   - The key is set to another agent: as today.
   - The key is set to the session's own agent: it is used, and the function
     also returns a warning, "the reviewer is the same AI as the builder".
     `gsdt-flow-next` puts it first in the `note=` of `gap-review`, `review`
     and `acceptance`; `gsdt-reqs review` and `gsdt-accept run` print it on
     stderr and write a `same-ai: yes` line into the file's header.
     (Owner's call D1 below: warn, or refuse.)
3. The plan review: `run=/gsd-review --phase N --<flag>` takes the flag of the
   reviewer `reviewerFor` gives (`providerReviewFlag` in `src/provider.ts`).
4. Doctor: a new warning (`T094`, the next free code) when the `providers` list has an
   agent that is also the set `review_provider`. Add it to
   `tests/ts/p5-doctor.test.ts` goldens.
5. A Claude reviewer's usage limit: `reviewsProblem` (`src/common.ts` 405)
   knows Codex's words only. Find Claude Code's real limit line (its docs, or
   `grep` the limit message in a transcript under `~/.claude/projects/`; do
   not make one up) and add it to the one regex (`GAP_USAGE_LIMIT_RE`), used
   by all three checks. The `gsdt-codex-wait` sentence stays Codex-only.
6. Docs: `docs/providers.md` (`review_provider` row, the reviewer section),
   `docs/codex-gaps.md` (gap 14 → fixed), `CLAUDE.md` ("default `codex`").

**Never.** A REVIEWS.md, GAP-REVIEW.md or ACCEPTANCE.md that exists and counts
today must still count: the new warning is words, not a gate.

**Tests.** `tests/node/flow-next.test.ts`, `tests/node/domain.test.ts`,
`tests/node/accept-step.test.ts`, `tests/node/worktree-guard.test.ts`,
`tests/node/providers.test.ts`, `tests/node/doctor.test.ts`,
`tests/ts/p3-flow-next.test.ts`, `tests/ts/p3-guard.test.ts`,
`tests/ts/p5-doctor.test.ts`. New cases: each of the three rules above for a
Claude session, a Codex session and an unknown one (`GSD_SESSION_PROVIDER`).
Existing tests run with no session variable set: pin `GSD_SESSION_PROVIDER=`
empty in the helpers so a test run from inside Claude Code does not change
results.

**Done when** a Codex session with no `review_provider` set gets
`run=/gsd-review … --claude`, `gsdt-reqs review` starts `claude`, and a Claude
session behaves exactly as before (goldens unchanged for it).

## Group 2: the wall is checked, not trusted (gap 17)

`-c` works today (tried). The risk is a later Codex that keeps the flag and
drops the keys. So do not move off `-c` now: check the wall before each use.

**What.**

1. `src/accept.ts` / `src/commands/accept.ts`: before the reviewer enters the
   room with a permission profile (not the `codexLegacy` path), run one
   check with no model call: `codex sandbox -P gsdt_room <the same -c lines>
   -C <room> -- cat <a file outside the room>`. It must fail. If it reads the
   file, or the command is not there: exit 3, `reason=no-wall`, nothing
   written but the `status: error` file the other `reason=` paths write.
   Build the `-c` lines once (one function in `src/provider.ts`) and use them
   for both the check and the run, so they cannot drift.
   The file outside: one the toolkit makes for the check in a second
   throwaway folder, never a file of the user's.
2. The compact point (`src/provider.ts` 715): if Codex refuses `-c`, the
   launch fails loudly. Nothing to build. Say so in the doc.
3. `docs/providers.md`: "checked on Codex CLI 0.153.4" → the version and date
   of this check; how the wall check works.

**Tests.** `tests/node/domain.test.ts` and `tests/node/accept-step.test.ts`
use a stub reviewer: give the stub a `sandbox` verb (pass and fail cases).
`tests/ts/p18-accept.test.ts` for the argument builder. Windows: `codex sandbox`
differs there (see its `--help`); skip the check where the profile path is
not used.

**Done when** a stub Codex whose sandbox lets the outside file be read makes
`gsdt-accept run` stop with exit 3 `reason=no-wall`.

## Group 3: the Codex hooks (gaps 3, 4, 5, 6, 18)

One piece of work. Needs P2, P3, P4 first.

**What.**

1. `src/commands/setup.ts`: `userHook` returns at once for any agent but
   Claude. Add the Codex side: write `~/.codex/hooks.json`
   (`providerUserHookFile('codex')`, already there) in Codex's format:
   `{"hooks":{"<Event>":[{"matcher":"…","hooks":[{"type":"command","command":"…","timeout":30}]}]}}`.
   Keep every hook that is not the toolkit's; replace the toolkit's own in
   place; `--no-user-hook` removes them. The file is plain JSON written by
   Codex and by people: reuse the key-keeping writer of
   `src/claude-settings.ts` rather than `JSON.parse`/`stringify`.
   Hooks:
   - `SessionStart` → `gsdt-rules --hook` (gap 4).
   - `UserPromptSubmit` → `gsdt-worktree-guard --global` (gaps 3, 18) and
     `gsdt-notify --hook` (the session note).
   - `Stop`, `PermissionRequest`, `SessionEnd` → `gsdt-notify --hook` (gaps 5, 6).
   The command line must be the same bytes from release to release (Codex
   skips a changed hook until the user approves it again): the bin dir path
   only, no version, no changing flag.
2. `src/guard.ts`: read Codex's `UserPromptSubmit` payload: `prompt` that
   starts with `$gsd-<name>` or `/gsd-<name>` → the same command name and
   args the Claude path gives. Exit 2 blocks in Codex too (P3). Keep the
   fail-open rule for a payload it cannot read, and rule 0 only outside a
   set-up repo.
3. `src/commands/rules.ts`: `--hook` already prints nothing outside a set-up
   repo and exits 0. Check the output stays under Codex's 2,500-token limit
   (about 5 KB today): a test on the size.
4. `src/commands/notify.ts`, `src/sessions.ts`: accept Codex's event names
   (`PermissionRequest` = waiting, like `Notification`), keep the agent's
   name in the note (`provider`), and prune by something other than
   `CLAUDE_PID` for Codex (P4 says what there is; if nothing, by the
   transcript's age). `gsdt-list`, `gsdt-board`, `gsdt-repos` then show Codex
   sessions with no change of their own: check the three outputs.
   The built-in `tui.notifications` needs no code: one line in
   `docs/providers.md`.
5. Doctor: for an agent `codex` in the providers list, a note when the
   toolkit's hooks are missing from `~/.codex/hooks.json`, and a warning when
   they are there but not approved (the `[hooks.state]` table of
   `~/.codex/config.toml`, if P2 shows it can be read; else the note names
   `/hooks`). Read-only: doctor never writes that file.
6. `gsdt-setup --help`, `docs/providers.md` capability matrix,
   `docs/features.md`, `CLAUDE.md` ("Codex has none" under Enforcement),
   `docs/codex-gaps.md`.

**Tests.** `tests/node/providers.test.ts` (user hooks: write, replace, remove,
foreign hooks kept), `tests/node/worktree-guard.test.ts` (the Codex payload:
blocked, allowed, unreadable), `tests/node/doctor.test.ts`,
`tests/node/list.test.ts`, `tests/node/board.test.ts`,
`tests/ts/p13-sessions.test.ts`, `tests/ts/p13-notify.test.ts`,
`tests/ts/p5-doctor.test.ts`, `tests/node/update.test.ts` (setup after an update).

**Done when**, in a real Codex session of a set-up repo: the rules are in the
context with no `gsdt-rules` run, a typed `$gsd-new-project` is refused before
`gsdt-init`, and `gsdt-list` shows the session under "in flight" (owner checks
by hand).

## Group 4: a fresh helper in Codex (gaps 15, 16)

Needs P6 and P8.

**What.**

1. One answer to "how do I start a fresh helper here": `gsdt-rules helper`
   (next to `gsdt-rules skill <name>`), text in `src/rules-text.ts`, by agent:
   - Claude: a subagent, the model named in the step.
   - Codex: a new process, never a helper inside the session (it shares the
     parent's sandbox, and its context may not be fresh):
     `codex exec --ephemeral -s read-only -C <folder> -o <answer file> - < <brief file>`,
     pictures with `-i <file>`. With P1's result the command prints only the
     paragraph of the agent that asks.
2. The three steps that need one name that command instead of "a fresh
   helper" alone: the second gap review (`src/commands/flow-next.ts` 369), E1
   of the look (614, `skills/gsdt-ux/SKILL.md` "review"), the owner test's
   fallback (626, `skills/gsdt-domain/SKILL.md` "accept"). Remove "no helpers
   in this agent: do it yourself" for E1: the builder never judges E1.
3. The model (gap 16): for Codex the step names `-m <model>` only when
   `.gsd.conf` has `codex_helper_model` (owner's call D2); else the session's.

**Tests.** `tests/node/flow-next.test.ts`, `tests/node/commands.test.ts` (the
skill/command agreement tests), `tests/ts/p3-flow-next.test.ts`,
`tests/ts/p5-doctor.test.ts` goldens.

## Group 5: Codex's own words (gaps 8, 19, 20)

Needs P5 and P7.

1. `providerPrompt` (`src/provider.ts` 643): for Codex, `$gsdt-flow <N>` (and
   `$gsdt-batch …`, `$gsd-discuss-phase <N>`) in front of today's plain words,
   which stay as the fallback sentence.
2. `skills/gsdt-flow/SKILL.md`: one exact line, "Codex: `run=/gsd-x args`
   means `$gsd-x args`".
3. `src/rules-text.ts`: one line in the rules a Codex session gets: "When a
   step says stop or wait for the user: ask in plain text and end your turn.
   Never assume the answer."
4. Tests: `tests/node/providers.test.ts`, `tests/node/commands.test.ts`
   (start prints the prompt), goldens `p6-start`, `p5-doctor`.

## Group 6: small ones

- **Gap 21:** doctor's Playwright tip for Codex: `uiPlaywrightMcp`
  (`src/ui.ts`) also reads `[mcp_servers.*]` of `~/.codex/config.toml` through
  `codexMcpNames`; the tip names `providerUiTip('codex')`.
  Tests: `tests/node/doctor.test.ts`, `tests/node/ui.test.ts`.
- **Gap 11:** `gsdt-batch-report` for Codex: read
  `~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl` (`session_meta.cwd`,
  `turn_context.model`, `event_msg` of type `token_count` with
  `info.total_token_usage`, a helper's `parent_thread_id`). The parser of
  `src/codex-wait.ts` already walks these files. Transcript text is matched,
  never printed. Tests: `tests/ts/p10-batch-report.test.ts`, a small fixture.
- **Gap 9:** `codex_batch_model` in `.gsd.conf` (owner's call D3: which model).

## Not planned

- **Gaps 1 and 2** (fresh context, model switch): nothing outside Codex can
  clear or switch a running session. Look again when Codex's
  `step_model_switching` leaves "under development", or decide to drive Codex
  through its app-server (large, experimental).
- **Gaps 7, 10, 12, 13:** Codex has no such thing; the doc says what to use
  instead.

## Owner's calls

| # | Question | My pick |
|---|---|---|
| D1 | `review_provider` set to the builder's own AI: warn, or refuse the step? | Warn, and write `same-ai: yes` in the file. Refusing would stop a repo that has only one agent installed |
| D2 | A Codex helper model key (`codex_helper_model`)? | Yes, empty by default |
| D3 | Which Codex model for batches? | Leave unset until a batch on Codex is really run |
| D4 | Who approves the Codex hooks? | The owner, once, with `/hooks` after `gsdt-setup --agent codex`; setup prints that line |

## Order

1. Group 1 and Group 2 now: they need no live Codex session (Group 1 needs P1
   only for the Codex variable; build it with `GSD_SESSION_PROVIDER` and fill
   P1 in after).
2. Step 0, when Codex has quota again.
3. Group 3, then 4, then 5.
4. Group 6 whenever.
