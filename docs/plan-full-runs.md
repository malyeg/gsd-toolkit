# Plan: full test runs are counted

Status: **being built** (2026-12-27). [Roadmap](ROADMAP.md) 2h.

## Why

Measured in one real phase: 7 full browser runs at one gate, 120 minutes, to trace a page that froze under load. Three
of them (58 minutes) were on unchanged code, only to watch the failure again. They were started through scratch scripts.
A rule in words was already there and did not stop it. So code counts now.

## The rule

| Full run on the same code | What happens |
|---|---|
| first | runs, as today |
| second | refused: "test only what failed first". Goes on when the command carries a reason: `FULL_RUN_WHY="…"` |
| third and later | refused, a reason does not help. The owner types `full run ok`; that is good for one run |
| the same one while the first still runs | refused: it is already running |

- **Full** = a command of `full_run` in `.gsd.conf`. Without that key: the finish's test command, and the `test` / `e2e`
  scripts of `package.json`, with no file, filter, shard or group. `pnpm --filter portal run test:e2e` is a full run of
  that package. Each package and script has its own count. A called script is read one level deep.
- **Any doubt = not full.** A focused run is never held.
- **Under 3 minutes never counts.** A background start counts as long, unless the session's record shows that it ended
  or was stopped before 3 minutes.
- **The same code** = a hash of the tracked and new files, without `.planning/`, `docs/` and `*.md`. A commit alone
  changes nothing. A change of code starts the count again.
- **The count** is `gsdt-full-runs.jsonl` in the worktree's own git folder: helpers share it, another worktree has its
  own. The reasons are kept there too.

## The owner's yes is told by its source

Never by the words alone: an AI, a helper or another session can write the same words. The hook reads Claude's record of
the session. The line has to be later than the refusal, its text exactly `full run ok`, and it has to come from a person:

- a message with `origin.kind = human` and `promptSource = typed` or `queued`, or
- a queued message (`queued_command`) with `origin.kind = human`.

Not from another session (`peer`), a task's news, a program (`sdk`), and not `human` without a `promptSource`: that is a
first prompt that a program gave. No such line, or a record that cannot be read = no yes. The owner can also start the
run with `!`, or set `full_run_limit = off`.

## The hook

`gsdt-setup` adds it for the user, for the Bash tool: before a command, after it, and after a failed one. It speaks only
in a set-up repo. A small `sh` filter looks at the command first; Node starts only for a command that may be a test or
that calls a script. **It fails open:** when it breaks, is slow or cannot read something, the command runs and one line
says so.

Never held: `gsdt-finish` and its own runs, a gate's run on new code, another worktree.

**Codex:** words only. Its record does not say who wrote a message, its hooks for shell commands were never tried here,
and a new hook has to be approved by hand.

## Known limits

- Deeper than one script, `$(…)`, a loop that runs the suite three times: not seen, or seen as one. `full_run` helps.
- An AI that edits a code file to start the count again, or that writes into the record or the count, is not stopped.
- Test output that git does not ignore changes the code's hash.

## As built

- Three hook events, not two: Claude reports a command that fails with `PostToolUseFailure` (from its docs, not tried
  live). Without it no red run would have a time.
- "Still running" = the run's shell is a child of the same Claude process in the list of processes. No list: not running.
- A command that also runs another check (`npm test; node scripts/check-pages.mjs`) has a count of its own. Nobody knows
  whose time it was, and a quick suite must not be held for it.
- A yes that was used is noted in the shared git folder, so it does not open a second worktree. A run cut short before
  3 minutes gives it back.
- `full_run` holds several commands with `;` between them.
- Measured on a busy Mac: 8 ms for a command that is no test (4 to 5 ms are the shell itself), 95 ms for a focused test,
  about 160 ms for a full one (Node alone: 30 ms).

## Later: the foreman

The foreman's jobs have no person at the terminal. Its third run has to become a question of the foreman to the owner,
with the sentence of the refusal, and the answer has to reach the hook. Until then a job is refused and says so.
