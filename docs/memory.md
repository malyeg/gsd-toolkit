# Shared project memory

Run `gsdt-memory` from a terminal in a Git worktree. All commands are optional.
They run locally, call no models and add no text to toolkit prompts, instructions,
skills or session hooks. Claude and Codex retain their own memory settings.
Switching agents in a phase keeps the files in that worktree available for
manual reference. Each agent still needs to be told which note to read.
Reading notes in a session or passing command output to an agent can use tokens.
Existing Markdown audits can also include notes within their scan scope.

## Start with an index

```sh
gsdt-memory init
gsdt-memory index
gsdt-memory check
```

Only `init` creates project files. It adds missing `MEMORY.md` and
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
worktree for any command except `baseline`. Exit code 0 means success,
1 means findings or changes, and 2 means invalid usage or an error.
