# Record and share reviewed memory

Use these optional commands in the worktree that contains the phase's current
planning files. The commands use local Markdown and Git metadata. They require
no model call and make no changes to native agent memory settings. Keep one
writer in the worktree at a time.

## Record a phase decision

```sh
gsdt-memory record 7 "The full build passed after the dependency update"
gsdt-memory record 7 "project: Run the full build before landing dependencies"
```

Each command writes a single bullet to the existing phase directory's
`<P>-MEMORY.md`, creating that file if needed. Choose the phase number as shown
in `ROADMAP.md`. A new decision must fit within 512 UTF-8 bytes, with a total
phase file limit of 4096 bytes. Repeating an existing decision is harmless.
The command preserves the existing note and its line endings. Use ordinary
bullets for phase-specific handoff details and the literal `project: ` prefix
when you explicitly want a durable decision available for promotion.

## Promote durable decisions

Review the phase file before transferring project knowledge.

```sh
gsdt-memory promote 7 build-tools
gsdt-memory promote 7 build-tools --apply
```

The preview lists the paths and expected byte counts. `--apply` copies bullets
beginning with `- project: ` into `.planning/memory/build-tools.md`, removing
the marker from the copied text. Markers in fenced code, HTML comments and
frontmatter are ignored. The original phase note is preserved. Existing topic
notes retain their content, repeated decisions are skipped, and `MEMORY.md`
gets a link to the topic if needed.

## Import a reviewed export

If a native agent has recorded useful private knowledge, manually extract only
the material approved for the project into a UTF-8 `.md` export. Read the export
in full and remove any private, personal or secret details before proceeding.
Supply its explicit path and the intended shared topic name.

```sh
gsdt-memory import /path/to/reviewed-export.md build-tools
gsdt-memory import /path/to/reviewed-export.md build-tools --apply
```

The preview reports proposed file changes without displaying the export.
`--apply` copies the reviewed export as supplied into the named shared topic
and adds its link to `MEMORY.md`. A repeat with identical contents is harmless.
A different export for an existing topic requires manual review and editing.
Import reads the named file only, including when that file is outside the
checkout. Supply paths that do not pass through symlinks.

For both promotion and import, use lowercase topic names starting with a
letter, with digits and hyphens allowed, such as `build-tools`. The topic can
be up to 16384 bytes and the project index up to 1024 bytes. The commands refuse
oversized content, unresolved Git conflicts and unsafe file paths. They report
paths and byte counts in either text or JSON. Review and commit any shared
memory changes using your project's normal Git workflow.

## Compact shared memory manually

Inspect existing notes and look for duplicates, possible overlaps and changes
in the current worktree.

```sh
gsdt-memory check
gsdt-memory worktrees
gsdt-memory snapshot
gsdt-compact --audit .planning/memory --deep --verbose
gsdt-compact --audit MEMORY.md --verbose
```

Review candidate removals against the phase notes, original decisions, sources
and current behavior. Preserve unique decisions and rationale, and keep links
to any detail still needed in other notes. Make focused Markdown edits yourself
or invoke the `gsdt-compact` agent skill with a path and `--apply` to review a
proposed batch before approving edits. The skill provides local recovery of
approved edits. For example, `$gsdt-compact .planning/memory --deep --apply`
in Codex or `/gsdt-compact .planning/memory --deep --apply` in Claude.

Run `gsdt-memory check` and `gsdt-memory changes` again, inspect `git diff`, and
commit after review. See [the shared memory guide](memory.md) for snapshots,
linked worktrees, native settings and baseline usage.
