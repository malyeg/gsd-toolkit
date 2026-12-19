# Shared project memory

Run `gsdt-memory` from a terminal in a Git worktree. The commands run locally,
call no models and preserve native Claude and Codex settings. By default shared
notes add no text to instructions, prompts, skills or session hooks. Explicitly
reading notes in an agent session consumes context. Markdown audits can also
include notes within their scan scope.

## Selective recall

When switching between Claude and Codex, use the same phase worktree.
Record any decisions missing from the plan or other shared artifacts.
The next agent can read them even if it has no access to the previous chat.

```sh
gsdt-memory record 7 "The sandbox retries the callback once"
gsdt-memory recall 7
```

These commands work with reminders off. To remind the agent about the
lookup during builder steps, set `experimental_memory = selective` in
that checkout's `.gsd.conf`, or start a session with
`GSD_MEMORY_MODE=selective`. The environment overrides the file.
Only `selective` enables reminders. The default is off. Set
`GSD_MEMORY_MODE=off` to suppress the project's reminders for one session.

On a `phase-7-*` branch, `gsdt-rules step plan` then adds one line.

> For shared context on demand, run gsdt-memory recall 7.

The agent decides whether to run the command. The toolkit never inserts
note contents into step rules or saves a conversation. A decision left
only in chat is unavailable to the next agent. Review and commit shared
notes alongside the relevant artifacts. Keep secrets and private notes
out of the project.

Reminders apply to study, drafting, stack selection and context, discussion,
knowledge capture, design, layout, UI specification, planning, replanning,
execution, gap repair and completion. They leave session hooks, instructions,
review and verification steps unchanged. Set `GSD_MEMORY_ROLE=reviewer`
to suppress reminders for an independent reviewer using builder steps.

## What recall returns

`gsdt-memory recall 7` reads the phase note and matching topics linked
from `MEMORY.md`. A word in a topic slug or link label can match a word in
the phase slug. For example, `[Payments](.planning/memory/payments.md)`
matches `07-payments`. A linked topic named `all` applies across phases.
Use `gsdt-memory recall payments` to read only that topic.

The summary fits whole entries within 1 KiB, starting with recent phase
decisions and then linked topics. It skips duplicates, code fences,
comments and frontmatter. Check the source files for omitted details.
Verify notes against current project rules and code. Keep mandatory
policies in `AGENTS.md` and enforce them with checks.

See [record, promote, import and compact notes](memory-writing.md) and
[compare measured workloads](memory-benchmark.md).

## Start with an index

```sh
gsdt-memory init
gsdt-memory index
gsdt-memory check
```

`init` adds missing `MEMORY.md` and
`.planning/memory/` and preserves existing notes. Edit UTF-8 Markdown by hand.
Keep secrets, personal notes and conversation logs out of shared files.
Review and commit the notes you want others to receive through Git.

| Path | Suggested use | Size warning above |
| --- | --- | --- |
| `MEMORY.md` | A short list of links to relevant topics | 1 KiB |
| `.planning/memory/*.md` | One subject per file with decisions, rationale and sources | 16 KiB |
| `.planning/phases/<phase>/*-MEMORY.md` | Current phase handoff, last verification and next step | 4 KiB |

For example, link to `[Build](.planning/memory/build.md)` from the index.
For a handoff, write a dated entry in `.planning/phases/07-build/07-MEMORY.md`
with the last passing test and the remaining work. Use the same phase worktree
when changing providers and keep one writer at a time.

`index` lists paths, categories, byte counts, limits and SHA-256 digests.
`check` reports oversized files and repeated lines of 24 or more characters,
including repeats within a file. It ignores headings and fenced code and
normalizes whitespace, case and common list markers. Reports omit note text.
The check never rewrites or truncates files.

## Track changes and check worktrees

```sh
gsdt-memory snapshot
gsdt-memory changes
gsdt-memory changes 00000001
gsdt-memory worktrees
```

`snapshot` records numbered manifests of paths and hashes under
`gsdt-memory/` in the current worktree's Git directory. `changes` compares
the latest or named snapshot with the files on disk and lists additions,
edits and deletions. Hashes treat CRLF and LF as equivalent. Use Git for
history and recovery. The local manifests omit note text and disappear
when the worktree's Git directory is removed.

`worktrees` compares every pair of registered checkouts with their Git merge
base. It includes committed changes and current files on disk, including
untracked notes. It flags different edits to the same path on both sides,
including edit/delete cases, and lists unresolved Git conflicts separately.
Review overlaps manually. Git may still be able to merge the lines cleanly.
Incomplete comparisons, including skipped memory paths in sparse checkouts,
return an error. The command never merges, stages or syncs changes.

## Inspect existing settings and usage

```sh
gsdt-memory native --json
gsdt-memory baseline /path/to/codex.jsonl /path/to/claude.jsonl --json
```

`native` reads selected switches from Claude user, project and project-local
settings and Codex user and project config, plus the Claude process environment
override. It respects `CLAUDE_CONFIG_DIR` and `CODEX_HOME`. It reports explicit
booleans by scope, absent keys as `unset`, missing or unreadable files as
`unavailable` and unsupported values as `unknown`. The focused TOML reader
handles simple tables and dotted keys. Provider defaults, trust and policy
can change effective behavior. No private memory files are needed.

`baseline` accepts explicit provider JSONL files from any directory. It reads
them locally and emits aggregate counts without messages, paths or session IDs.
Codex uses the largest cumulative token count per session or completed
execution turns when cumulative counts are absent. Claude assistant and
streaming records are combined by message ID. Use complete logs and avoid
overlapping excerpts, especially logs without IDs. The report counts ignored
and malformed lines and skipped usage records. Zero usage records means
there was no usable measurement.

Total input includes fresh input, cache reads and cache writes. Reasoning
tokens are part of output. Compare similar tasks separately by provider.
These are recorded counts, with no estimate of savings or billing.

Use `--json` for machine-readable results and `--repo DIR` to select a
worktree for any command except `baseline` and `compare`. Exit code 0 means success,
1 means findings or changes, and 2 means invalid usage or an error.
