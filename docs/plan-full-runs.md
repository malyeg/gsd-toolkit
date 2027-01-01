# Plan: full test runs are counted

Status: **released in 0.48.0**; one count for all worktrees in 0.49.0. [Roadmap](ROADMAP.md) 2h.

## Why

Measured in one real phase: 7 full browser runs at one gate, 120 minutes, to trace a page that froze under load. Three
of them (58 minutes) were on unchanged code, only to watch the failure again. They were started through scratch scripts.
A rule in words was already there and did not stop it. So code counts now.

## The rule

| Full run on the same code | What happens |
|---|---|
| first | runs, as today |
| second | refused: "test only what failed first". Goes on when the command carries a reason: `FULL_RUN_WHY="…"` |
| third and later, when the suite alone is known to be long | refused, a reason does not help. The owner types `full run ok`; that is good for one run |
| the same one while a background run has no known end | refused: wait for it. For 2 hours at most, and a reason opens it: a crash locks nobody out |

- **Full** = a command of `full_run` in `.gsd.conf`. Without that key: the finish's test command, and the `test` / `e2e`
  scripts of `package.json`, with no file, filter, shard or group. `pnpm --filter portal run test:e2e` is a full run of
  that package. Each package and script has its own count, in every command that starts it.
- **It is seen inside a longer line too**: `cd x && pnpm test 2>&1 | tail -50`, `FOO=1 npm test > log.txt`,
  `timeout 1800 pnpm test &`, `(cd x && npm test)`, `$D/all.sh` with `D=/some/folder` before it, and a script that the
  same command writes. The line is cut into its parts; only a quote, a `$` nobody knows or a here-document **in that
  part** makes it not full. A setting in front may hold any of them: `X="$(npm root -g)/y" npm test` is a full run.
  Not when its name chooses tests (`E2E_SPEC=`), or when its value cannot be read and may hold options (`RUN_ARGS="…"`,
  `X="--grep login"`).
- **A command inside `$( … )` or backticks is looked at like any other**: `OUT="$(npm test | tail -5)"` is a full run.
  The first 20 of a command; not one in `${X:-$( … )}`, which may not run, and none with a `case` in it.
- **Any doubt = not full.** A focused run is never held. An argument is harmless only as a known option, or as the value
  right after one that takes a value: `cargo test 123` chooses tests. A function that is only written down, and a part
  after `then` or `else`, in a `case`, after `[ … ] &&` or after any `||`, is no run: it may not be taken.
  `npm run build && npm test` is one.
- **A package keeps its scope**: `@web/api` is not `@mobile/api`. The short name `api` stands for a scoped one only when a
  single package has it.
- **The same suite twice in one command** (also a loop) counts twice, once the suite is known to be long.
- **Under 3 minutes never counts.** A background start counts as long, unless the session's record shows that it ended
  or was stopped before 3 minutes. A start that never ran (refused at the prompt, or by another hook) does not count.
- **The time of other work never leads to the owner.** With `npm ci`, a build, an upload, another suite or anything that
  is not surely light in the same command, nobody knows whose time it was. Such a run of 3 minutes or more counts, but
  only a reason is asked for, and the refusal says that the time was for the tests together with other work. The owner is
  asked only when one run of the suite alone took 3 minutes or more, on any code: then every counted start on this code
  counts. Once the suite alone was green in under 3 minutes, a run with other work does not count. Light: `cd`, setting a
  name, `echo`, `tail`, `grep` and the like, `wait`, a `sleep` under 100 seconds, reading git (`git status`), asking for a folder (`npm root -g`, `which`).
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
first prompt that a program gave. No such line = no yes. Only the last 64 MB of a record are read. When it
cannot be read at all, nobody could say yes: the run goes, and one line says so. The owner can also start the run with
`!`, or set `full_run_limit = off`.

## The hook

`gsdt-setup` adds it for the user, for the Bash tool: before a command, after it, and after a failed one. It speaks only
in a set-up repo. A small `sh` filter looks at the command first; Node starts only for a command that may be a test or
that calls a script. The filter is quick on a big command too (100,000 characters: about 15 ms). **It fails open:** when it breaks, is slow or cannot read something, the command runs and one line
says so.

Never held: `gsdt-finish` and its own runs, a gate's run on new code, another worktree.

**Codex:** words only. Its record does not say who wrote a message, its hooks for shell commands were never tried here,
and a new hook has to be approved by hand.

## As built

- No full reader of shell text: `src/full-cmd.ts` cuts the command at newlines, `&&`, `||`, `;`, `|` and `&` and looks at
  the parts. What it misses is not held.
- Three hook events, not two: Claude reports a command that fails with `PostToolUseFailure` (from its docs, and seen live). Without it no red run would have a time. The hook has a limit of 10 seconds.
- `full_run` holds several commands with `;` between them. One yes opens one run, also when two reach for it at the
  same moment: it is taken with a file that can be made only once (`gsdt-full-run-yes/` in the common git folder). A run
  that is known to have ended before 3 minutes gives it back; one that never says how it ended keeps it, and the owner
  types again. A command with several suites: each has to pass by itself, and the refusal names all that wait.
- The replay of the seven launches uses the shapes they really had (the words are made up): a script written and started
  in one command, a script through a variable, two starts in one command, a loop, the background. 3, 4 and 7 go to the
  owner, 2 and 6 need a reason.

Tried on saved commands that speak of tests (2026-12-27). "Missed" is an estimate from the samples:

| Commands | Different ones | Called full | Really full, missed |
|---|---|---|---|
| made-up projects | 4,382 | 290 | about 40 (4 of 20 near misses) |
| other saved sessions, read only | 56,453 | 1,476 | about 70 (1 of 20 near misses; 3 more start half of a suite) |

- Looked at by hand: 220 that are called full (180 at random, 40 browser suites), **none wrong**; 140 near misses (the
  words of a whole suite stand somewhere in the text), and 160 of the rest (1 real full run, its folder is gone).
- Worktrees that are gone were read as their main checkout. Where that is gone too, the command cannot be judged.
- Measured on a busy Mac: 8 ms for a command that is no test (4 to 5 ms are the shell itself). Node, as installed:
  95 to 145 ms, Node alone is 30 of them.

Tried once in a live Claude session (2026-12-27, version 2.1.358, a made-up project with one test of 190 seconds):

- Ordinary commands went through unnoticed: 7 ms each for the hook; a focused test 156 ms.
- The first full run was counted, the second refused, and it went on with `FULL_RUN_WHY`. On new code a failing run was counted
  too. A start beside a background run was refused, its end was seen, and then the third got the sentence for the owner.
- A run that Claude moved to the background by itself, because a line was typed, was still seen to its end.
- A typed line stands in the record as `origin: human` and `promptSource: typed`; one typed while the agent works as an
  attachment `queued_command` with `origin: human`. These are the two shapes that count. A program that types into the terminal
  looks the same. A yes itself was not tried: only the owner can give it. From the phone: not tried.
- In front of the refusal Claude prints the whole command of the hook, about 700 letters. The words after it are read all the same.

## Known limits

- **A job of `gsdt-foreman` is not counted at all**: it runs with every hook off (`disableAllHooks`, `src/foreman-limits.ts`).
- "The same code" is the tracked and new files. A changed submodule or an ignored `.env` changes nothing in it.
- The most common shape still missed: an own function (`run unit npm test`) or wrapper in front, and a folder or a
  script in quotes (`cd "$DIR" && npm test`). The second needs a reader of quotes; left out on purpose.
- Also not seen: `bash -c "…"`, `<( … )`, a `$( … )` in a here-document, a script that calls a script, half of a suite that is two programs
  (`vitest run && jest`). `full_run` names a script of your own: `full_run = bash scripts/all.sh`. The hook's `sh` filter
  has to let it through: a name with test, check, spec, verify, make or `.sh` in it, or a package manager.
- An AI that edits a code file to start the count again, or that writes into the record or the count, is not stopped.
- Test output that git does not ignore changes the code's hash.
- `npm test & wait $!`: only a plain `wait` is known to wait for all. A short run started this way counts as open for up
  to 2 hours; the next start needs a reason.

## Later: the foreman

The foreman's jobs run with every hook off, so today nothing is counted or refused there. The count has to come another
way: the foreman sees what a job starts, or a wrapper does. A job has no person at the terminal either: its third run has
to become a question of the foreman to the owner, with the sentence of the refusal.

## One count for all worktrees (after run 8, 2026-12-30)

- One log in the git folder that all worktrees share; each line names its worktree (`wt`). The logs of before are still read; runs older than 14 days are not.
- Runs in this worktree (of any session), and those of this session and its helpers in other worktrees, count fully, up to the owner's yes. Another session's run in another worktree asks for a reason at most, and never holds as "still running".
- Tried live: a helper in its own worktree gives the hook the session id and the record of the main session, beside its own `agent_id` and folder.
- Not seen: two helpers that start the same run in front at the same moment; a run in front counts when it ends.
- A new worktree with the name of a removed one starts its own count: older runs of that name count as another worktree's.
