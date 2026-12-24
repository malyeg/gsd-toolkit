# A short way for one small job

Status: steps 1 and 2 built 2026-12-24 on the owner's go; on main since
2026-12-24, not released. Step 3 comes later.

`gsdt-batch` was made for several jobs. For one small job in a plain sentence
its instructions asked for a helper agent first, then `gsd-fast` or
`gsd-quick`. Now one job goes straight in. No new command.

## What is built

- `gsdt-batch` decides from the words (`isOneJob` in `src/commands/batch.ts`)
  and gives the skill `--one`. A list, a brief, a file, a `gsd-quick-batch`
  flag, two orders in one sentence, a comma list ("fix login, signup, reset"),
  text that is not English, or any doubt: all the steps, as before. `--one` typed by hand forces it.
- With `--one` the session looks itself, writes a failing test when behavior
  changes, fixes, runs the affected tests and commits. No helper.
- It stops with nothing committed when the job is bigger than it looked: more
  than 3 files, a new package, a database change, an open product question.
  It names `gsd-quick` or `gsdt-start`.
- `--finish`, `--confirm` and the `gsdt-batch: done …` line stay (`--confirm`
  with `--one` is written, not tried).

## Measured

A made-up app, the same start commit, words and model (Opus), a fresh clone
for each round. Two runs per cell: a small sample.

| Job | | Before | After |
|---|---|---|---|
| A typo in a message | Cost | $0.62, $0.70 | $0.58, $0.60 |
| | Time | 50 s, 62 s | 63 s, 93 s |
| | Helpers | 0, 1 | 0, 0 |
| A small fix with a test | Cost | $1.11, $1.01 | $0.53, $0.56 |
| | Time | 146 s, 105 s | 37 s, 45 s |
| | Helpers | 1, 1 | 0, 0 |

Tokens, input (cached input included) / output, for each run:

| Job | Before | After |
|---|---|---|
| Typo | Opus 586k / 4.0k; Opus 569k / 4.2k + Sonnet 142k / 0.7k | Opus 544k / 4.6k; Opus 598k / 4.6k |
| Small fix | Opus 1,186k / 9.1k + Sonnet 157k / 0.9k; Opus 1,061k / 8.0k + Sonnet 108k / 0.9k | Opus 352k / 2.8k; Opus 362k / 3.2k |

All eight results were right (the fix against ten inputs the session never
saw).

- **The small fix: a clear win.** Half the cost, about a third of the time.
- **The typo: no win.** The old way was already cheap: once the session left
  the helper out by itself. Most of the time goes into opening the app in a
  browser to look at one word.
- **Part of the win is less checking.** Before, the session also opened the
  small fix in a browser and wrote down another bug it met there. After, it
  did neither; it ran tests only. `gsdt-finish` still runs the project's tests
  before a merge.

## Does one job need Opus?

The same two jobs on Sonnet (`--model sonnet`), the new way, one run each:

| Job | Cost | Time | Right? |
|---|---|---|---|
| Typo | $0.19 | 19 s | yes |
| Small fix | $0.20 | 24 s | yes, failing test first |

About a third of the cost of Opus. The default stays Opus: one easy run each
does not show what Sonnet does with a job that is harder than it looks.
Proposal: Sonnet for `--one`, after a few real jobs with `--model sonnet`.

## Also tried, once each

- **A job that is too big** (different shares for each person on a bill): it
  stopped after 18 s and $0.46, changed and committed nothing, named the open
  questions and the right `gsdt-start` command.
- **`--finish`** on the typo: 109 s and $0.60, with the tests, the merge and the
  push; the worktree was removed.
- **`--one` by hand on three jobs in one sentence:** it said "This is three
  jobs, not one" and went back to all the steps: one Sonnet helper, two jobs
  fixed in two commits, the third dropped because the app already did it. 71 s,
  $0.99, right.

## Not proven

- Real projects: only a small made-up app was used.
- Other agents: Codex gets `--one` too, but no run was made. A custom agent
  keeps all the steps.
- The words `isOneJob` looks for are a first list; size is not judged there
  ("add payments with …" counts as one job, the stop rule has to catch it). A
  wrong "one job" costs little: the one time it was tried, the session went
  back to all the steps.
- `--confirm` together with `--one`.

## Later

3. Risky files get a second look (`careful = …` in `.gsd.conf`); the code
   decides from the files that really changed; a changed screen is named at
   the finish. No `careful` line: warn once and suggest a list.
