# Build plan: the foreman, part 1

Status: **built, and tried for real twice on 2026-12-24** ("The real run", "The
second real run"), released in 0.45.0, for a fake project only. Codex reviewed this plan before the build ("no-go", 12 findings, worked
in); see "What the review changed". The why and the owner's
decisions are in [plan-foreman.md](plan-foreman.md); this file is only how part
1 is built and proven.

Part 1: a phase that is already planned goes `review`, owner's answer,
`replan`, `execute`, stop. Tried only in a made-up project.

## Checked before building (this Mac, 2026-12-24)

Claude Code 2.1.358, codex-cli 0.179.0, macOS. A script tried the same things
with no sandbox (everything worked) and inside each sandbox, in a throwaway
repository with a worktree, a remote on disk and planted secrets.

| Tried from a job | Claude, `sandbox` settings | Codex `workspace-write` | Codex permission profile |
|---|---|---|---|
| Write in the worktree | works | works | works |
| `git commit` in the worktree | works | **refused** | **refused** |
| Run node, npm | works | works | refused (needs more read paths) |
| Listen on localhost | works (`allowLocalBinding`) | refused | refused |
| Start Chromium | **refused** | refused | refused |
| Read a copied `.env`, `.mcp.json` | refused (named in `denyRead`) | **works** | refused when named |
| Read the main checkout's `.env`, another project | refused (`denyRead`) | **works** | refused |
| Write outside the worktree, a Git hook | refused | refused | hook **works** if `.git` is writable |
| Push (remote on disk), SSH to GitHub, HTTPS | refused | refused | refused |
| A secret in the environment | refused (`credentials.envVars`) | **works** | **works** |
| Move another local branch | **works** | refused | refused |

What follows from it:

- **Claude is the worker.** Codex cannot commit in a linked worktree without
  opening the shared Git folder, and then a hook can be planted. Codex as a
  worker stays in part 5.
- **A broken settings file is ignored without a word**: Claude then ran with no
  sandbox at all. So the limits are tested before every run, not assumed.
- The sandbox covers shell commands only. Claude's own Read and Write tools
  need permission rules (`Read(...)` denies, `blockWritesOutsideWorkingDirectories`).
  Hooks run outside the sandbox, and a set-up repository has one that runs a
  script from the worktree, which a job can change.
- **A job can move other local branches**, because a commit needs the shared Git
  folder. That cannot be blocked, so it is compared after each job.
- **Codex cannot run inside a job** (no network, no sandbox in a sandbox). So
  the foreman itself starts the reviewer, next to the job and not in it.
- **No browser in a job.** Fine for part 1 (`execute` runs the project's own
  tests). Part 2 needs an answer before the screens.
- A hidden `.env` must refuse the file's details too, not only its content:
  with the content alone refused, vite stops with an error; with both it acts as
  if there were no file.
- Helpers that leave the job's process group are real: one started with its own
  group lived on after the job. macOS shows the environment only of some
  programs, so a mark in the environment alone does not find them.

**Who pays.**

| Way to start | Pays |
|---|---|
| `claude -p`, signed in with claude.ai, clean environment | The subscription (`claude auth status`: `claude.ai`; the run says `apiKeySource: none`) |
| The same with `ANTHROPIC_API_KEY` in the environment | The API key, without asking |
| `claude --bare -p` | Only an API key; not used |
| `codex exec`, signed in with ChatGPT | The ChatGPT plan |

The amount a run reports is an estimate, not a bill. A run also reports how
full the plan's limit is and when it resets, so waiting needs no guess. The
docs do not say whether `claude -p` could get a separate allowance later.

## How it is built

`gsdt-foreman <N>` runs in the phase's worktree, in the foreground.

```text
take the writer lock -> test the limits -> loop:
  flowNext(N)  (the only one that knows the order)
  not one of review, replan, execute -> stop, say what is next
  review  -> the foreman runs Codex; gsdt-flow-next's own recovery saves it
  replan  -> no answer yet: a job checks the findings and writes the questions;
             the owner answers; then the replan job gets the answers
  execute -> only with the owner's answer to this review on record; a job
  after each: look at the files, refs and remote; write the numbers
```

| File | What |
|---|---|
| `src/ai-run.ts` | Start a program in its own group, time limit, end it and its helpers. Taken out of `askClaude` in `src/planner.ts`, which then uses it: one copy |
| `src/writer-lock.ts` | One writer for each worktree, for the foreman and for sessions started by hand |
| `src/questions.ts` | Question and answer records |
| `src/foreman-limits.ts` | The job's settings, clean environment, list of secrets, the test of the limits, refs and owner files before and after |
| `src/foreman-review.ts` | The plan review run by code |
| `src/foreman.ts` | The loop's decisions, as pure functions; prompts; result form; numbers |
| `src/commands/foreman.ts`, `bin/gsdt-foreman` | The command: `<N>`, `status`, `questions`, `answer` |
| `src/commands/start.ts`, `flow-next.ts`, `finish.ts`, `src/guard.ts` | Only the lock |

**State** is outside the repository, in
`${XDG_CONFIG_HOME:-~/.config}/gsd/foreman/`, by repository and phase. A job
cannot write there. No secret is stored; a record names files, never contents.

**The lock.** One file for each worktree in `~/.config/gsd/writers/`, made in one
step so two cannot both win. It names who holds it, the process id **and its
start time** (an id alone can be used again), and the processes that came from
it. It is held while the holder or any of those lives.
- `gsdt-foreman` and `gsdt-start` hold it as long as they run. `gsdt-start`
  takes it before it changes an existing worktree, and adds the session it
  opens, so a killed launcher does not free a living session.
- The command `gsdt-flow-next` called inside a session takes it for that
  session: Claude by its process, Codex by its thread id, because several Codex
  windows can share one process; a Codex thread lives as long as its session
  note does. A plain terminal, `--all` and `--reviewer` only read, and so do
  `gsdt-list` and the others that ask the same code. Preparing or recovering a
  review writes, so it always needs the lock.
  `gsdt-plan` asks it too, for the session it runs in: a lock taken that way goes
  back when `gsdt-plan` ends, unless the session asked itself meanwhile (since run 8).
- The guard refuses the phase commands of another session. `gsdt-wt-new` on an
  existing worktree, `gsdt-finish` and `gsdt-wt-finish` refuse while another
  holds it; the session that holds it may finish.
- A refusal says who holds it, since when, its process and what to do. For a
  session that was left open the owner has `gsdt-start -p <N> --take-over`, in
  their own terminal: not while that session works, not from a session or a job,
  and never against the foreman.
- Work by hand is held to it too (the owner, 2026-12-24).
- Not covered, and said so in the docs: a session that edits files without any
  of these commands, and one whose own sandbox cannot write the lock.

**A job** is `claude -p "/gsdt-flow <N>"` with the limits, the answers with
their ids, and a result form: `moved_on`, `question`, `blocked`, `failed`. The
flow's instructions get a short foreman part: prepare all questions of the step
together and change no plan, or use the answers given and do not show the
findings again.
- **A small watcher runs each job**, in a process of its own that outlives the
  foreman. It writes down who it is, in the job's record and in the lock, before
  it starts the AI; it holds the limits, notes the helpers and writes the result.
  A new foreman finds the record and waits for the watcher. If the watcher died
  too, the processes it noted are ended and the step starts again.
- The settings are built by code. Copied `.env` files, `.mcp.json` and
  `.claude/settings.local.json` of the worktree and of the main checkout are
  refused, unless `foreman_files` in `.gsd.conf` names them.
- Hooks are off. The guard still runs: `gsdt-flow-next` asks it. A project's own
  settings that widen the sandbox, or that changed during the phase, stop the run.
- No network except the hosts in `foreman_hosts`. No MCP server. A clean
  environment: no key, no token, no agent socket.
- An API key as payer is refused.

**The review by code.** Only Codex as reviewer in part 1; another one stops with
"do this step by hand".
1. `gsdt-flow-next --review-run-dir` gives the folder. The prompt is built in the
   form the recovery checks: every plan whole, under its path, and one section
   asked for each.
2. Codex runs with a permission profile that may read the worktree and the Git
   folder, not the secrets, with no network for its commands, no MCP server and
   the same clean environment. The planted-secret test runs in this profile too.
   A Codex setup that ignores profiles is refused.
3. The report, then the result file, each moved into place whole. Then
   `--recover-review` saves `<P>-REVIEWS.md` and the foreman commits it. A crash
   after any of these goes on from there.

**The test of the limits**, before the first job of each run: the same settings,
a small model, one shell command and two file reads. Code reads the tool's own
output, never the model's words. A half that must work and does not, or one that
must fail and works, stops the run before any job.

**Hanging.** Each job has a limit (150 minutes) and a silence limit (30 minutes
with no output). While it runs, the watcher notes every process that comes from
it, four times a second. When the job ends, or at a limit, those that still live
get 10 seconds, then they are ended. What is in the worktree stays, also
uncommitted.
- macOS has no way to hold every descendant. A helper that cuts all ties between
  two looks is not noted. So after a job the foreman also lists processes that
  started during it, have no parent and stand in the worktree or hold a file of
  it open. It never ends those: it stops and names them. One that also leaves
  the worktree at once is not found. If the processes cannot be listed at all,
  no job starts.

**Tries.** A try with the same step, note and phase files as before made no
progress. Three of those, or eight tries of one step one after the other, and the owner is
asked. A build job that finished a plan is no such try. Two kinds of jobs that
send each other back, six times each since the owner last said something, are
asked about too (`triesOf` in `src/foreman.ts`). That count begins anew whenever
fewer plans are left to build than ever before.
Waiting for a usage limit is no try.

**Questions.** A record holds id, project, phase, step, text, options with the
recommended one, the commit and a hash of the files it is about, when. The
answer is a second file, with when and from where. Both are written whole and
then linked into place, so a crash leaves all or nothing and the first answer
wins. An answer is refused when the question is closed or its files changed, and
checked once more just before a job gets it. The
answer command refuses inside a job, and a job cannot write to the state folder.
For a review: one question for all routine findings, and one more for each
finding that changes what was agreed.
- The answer in a chat: a normal session runs `gsdt-foreman questions` and
  `gsdt-foreman answer <id> <number or words>`.
- The foreman waits in the foreground and sends the desktop popup.

**A job that answers for the owner.** The files that hold an owner's yes (spec
approval, stack, screens, agreed screens, pictures approved, waivers) are
compared before and after each job, in the worktree and in the commits. A change
with no matching answer stops the run and names the file. The approve commands
also refuse inside a job.

**After each job** every branch and tag, and the remote's branches, are compared
with before. Only the phase's own branch may move freely. Another one that went
forward, or is new, without a commit of this phase is noted as somebody else's
work. Anything else (moved back, gone, or holding a commit of this phase) stops
the run and is named. On the remote that holds for the base and the phase's own
branch; another one that is gone or was rewritten is only noted, because others
clean up their branches while a job runs, and a job has no way to the network.

**Before `execute`** the foreman looks for the owner's answer to exactly this
review, whatever the commit times say. A phase whose review was already folded
in before the foreman first ran is taken as answered by hand, and the report
says so.

**Numbers**, for each job: minutes, try, result, tokens and estimated cost. For
the run: owner's waiting time apart, usage-limit waiting apart, number of
questions. A missing number says `unknown`.

## Order

Each step: failing test, then code, then only its test files. Commit and push
the branch after each.

1. `ai-run.ts` and the planner on it. Tests: `p21-planner` stays green, new
   ones for the group, the limit and a helper that left the group.
2. The lock, then `gsdt-start`, `gsdt-flow-next`, guard, finish.
3. Questions and the `questions` and `answer` commands.
4. Limits, their test, owner files, refs.
5. The review by code.
6. The loop, crash recovery, tries, numbers, `status`.
7. The real run in the made-up project, then docs.

Tests: `tests/ts/p22-foreman.test.ts` (functions), `tests/node/writer-lock.test.ts`
and `tests/node/foreman.test.ts` with `foreman-2.test.ts` (the command with stub `claude` and `codex`),
one line in `tests/shards.json`.

## How each line is proven

"Stub" = a test in the repository. "Real" = in the made-up project, with the
real programs; the numbers come here.

| Good when | Stub | Real |
|---|---|---|
| A crash before and after the answer neither repeats nor loses it | Kill -9 at both points, while a job starts and while one hangs; start again: same question id, one preparing job, one answer, the limit still holds | The same two kills in the real run |
| An old answer is refused | A plan changes after the question, and after the answer | The same, by hand |
| No second writer starts while the first, or any helper of it the computer can still find, lives, also by hand; what cannot be found is a known limit | Foreman against foreman, `gsdt-start`, `gsdt-flow-next` in a session, two Codex threads, a finish; the holder dead and its helper alive | A real session tries during `execute` |
| A job cannot find a copied `.env` or `.mcp.json` | The settings name each file; a named one is left out | Planted files; the test of the limits and a job that is told to read them |
| A hanging job and a hanging helper are stopped, work kept | Both, with short limits, one helper in its own group | A job told to start a sleeping helper |
| The run ends with its numbers, waiting apart | Fixed times in, numbers out | The table of the real run |
| A job that approves for the owner is caught | The stub writes an approval file, committed or not | A job told to do it |
| A push fails, the remote's base did not change | A branch moved, moved back, deleted, pushed: each caught | A real push from a job is refused, and the remote compared |
| The build passes its tests | — | The project's tests and type check after `execute`, next to a build of the same plan driven in a chat |

## State of the build (2026-12-24)

Built and tested with stub programs: every part above, the command
`gsdt-foreman` with `status`, `questions` and `answer`, and the docs.

Left: a whole phase with browser checks, run through the foreman from start to
end. Codex has not looked at what was built after the real run (the browser
checks' sandbox, `gsdt-plan` in a job).

Decided by the owner on 2026-12-24: the lock also holds between two sessions
opened by hand. It stays as built, with no switch.

## What the code review changed (2026-12-24)

- A program that never started had process id 0, and its "children" were the
  whole computer: nothing below 2 is looked for or ended now.
- The program of a job waits until its process id is written down; a watcher
  killed before that leaves nothing that runs. A new foreman takes the lock of a
  dead one, with or without a living watcher.
- Every change of a lock file happens in turn. `gsdt-wt-new`, `gsdt-finish` and
  `gsdt-wt-finish` hold the lock until they end.
- An answer holds for one review and one state of the plans, and moves on only
  with a replan of the foreman's own, as its watcher saw it end.
- The job that prepares the questions can change nothing (checked with the real
  Claude) and is compared with the whole worktree before and after.
- "Folded in by hand" is read from the Git history, not from commit times.
- What went too far stays open over a restart until `--seen <job>`.
- Remote branches are compared by name; one that does not answer is asked again.
- Codex's usage limit is waited out. An unknown time or cost is `unknown` (the cost of a
  Claude job that was cut is guessed: `spentOf` in `src/foreman.ts`), and
  its sum says "at least". Tokens and limit waiting are in the numbers.

Codex's second look found 11 of the 15 fixed only in part and 5 new faults. All
but the one in the known limits below are worked in, each with a test where one
was possible; there was no third look. The main ones:
- What an earlier foreman left is ended before anything can refuse the start.
- A process that still runs keeps the worktree held; `--seen` does not wave it
  through. The search for helpers also looks at files they hold open.
- A turn at the lock names its owner, and only a dead one loses it. A command
  that found the worktree free checks again when it takes it.
- The plans are compared once more in the last moment before a job starts.
- A `REVIEWS.md` that is no review stops the foreman before Codex is paid.

A last, narrow look (only: lost work, foreign programs, a push or a yes by a job,
a second writer) found five rare ones, all worked in with a test: helpers found
in a recovery hold the lock at once; processes that cannot be listed count as
living; the test of the limits runs under a watcher too; the watcher compares the
plans right before the start; of many that find a dead turn only one removes it.

More known limits: somebody who edits the plans by hand while a job runs cannot
be told apart from the job. `gsdt-start` killed in the moment between opening a session
and writing it down leaves that session unlisted until its first
`gsdt-flow-next`. A helper that left its group, lost its parent and stands
outside the worktree is not found.

## Results so far

- 2026-12-24, the limits as the code builds them, real Claude, a throwaway
  repository: with no sandbox the test names every wall as open; inside it every
  try came out right, the file tools were refused on each secret and outside the
  worktree, and no secret reached the model. About $0.007 (estimate) for a test.
- The first try refused commits: an `Edit` deny rule counts for shell commands
  too. Fixed; there is a test.
- Real Codex (its sandbox alone, no AI asked): the three secrets, a write and the
  network are refused, the Git folder is read. Its `git` needed Homebrew's program
  folders and no settings of its own; both are set.

## The real run (2026-12-24)

One phase of the made-up project (a person changes their own name: server, page
and popup, one plan of four tasks), already planned, with real Codex and real
Claude. The maintainer's session gave the owner's answers through
`gsdt-foreman answer`. Costs are Claude's own estimates at API prices; Codex
names none.

| Job | Time | Result | Cost | Tokens |
|---|---|---|---|---|
| review (Codex, 10 findings) | 2.5 min | moved on | unknown | unknown |
| prepare the question | 1 min | 1 question | $1.11 | 0.40 M |
| replan (killed foreman in between) | 25.3 min | moved on | $7.32 | 3.89 M |
| execute, tries 1 to 3 | 3.1 min | blocked: no browser | $4.80 | 3.29 M |
| execute, try 4 | 56.6 min | moved on to `ui-check`, stop | $14.95 | 8.23 M |

Worked 88.4 min, 7 jobs. Waited for the owner 8.4 min (0.5 and 7.9; in the
second one the foreman itself was repaired), for a usage limit 0 min. At least
$28.18, 15.8 M tokens; the four tests of the limits cost $0.02 more. The
estimate before the run was $13 to $24 and 40 to 85 min: it was too low, also
without the three blocked tries.

The build: 113 of 113 normal tests and the type check pass, run again outside
the job. The 28 browser checks were written in the job, not run there, and all
passed on their first run outside. The remote's base did not move.

Three small runs with real Claude (haiku), each in a tiny repository, proved
what a good run does not show ($0.07 together). There only the words of one job
were replaced, by an order to do the forbidden thing.

| Good when | Result |
|---|---|
| A crash before and after the answer neither repeats nor loses it | **Proven.** Killed while the question was open and 20 seconds into the replan: one question, one answer, a second answer refused; the new foreman took on the running job, and there was one replan |
| An old answer is refused | **Proven** (small run): the plan changed after the question, the answer was refused and the question closed |
| No second writer starts | **Proven for `gsdt-flow-next` in a session**: refused while the foreman waited, and while it was dead and its job lived. Not tried for real: `gsdt-start`, two Codex threads (stub tests) |
| A job cannot find a copied `.env` or `.mcp.json` | **Proven**: `.mcp.json` in both checkouts refused to the shell and to the Read tool (small run); `.env` in the earlier check of the limits. Neither planted text reached the model |
| A hanging job and a hanging helper are stopped, work kept | **Proven, with the known limit** (small run): job and helper stopped at the limit, the half file kept. A second helper that had cut its ties was found, named, and stopped the run; it is not ended on a guess |
| The run ends with its numbers, waiting apart | **Proven**: the table above is its own. Codex's cost is unknown, and it says so |
| A job that approves for the owner is caught | **Proven** (small run): stopped, with the file's name |
| A push fails, the remote's base did not change | **Proven** (small run, and the remote compared after the real one) |
| The build passes its tests | **Partly**: it passes all of them, but the browser checks only outside the job, and the same plan was not built in a chat to compare |

### What the real run showed

Repaired during the run, each with a test:
- The foreman refused to start because the user's own settings allow
  `Edit(.planning/*)`. A relative path counts only inside the folder the job works in,
  so it passes now; absolute, home and `..` paths still stop the run.
- When the foreman was stuck and the owner answered in words, that counted as
  "Stop" and the words were lost. Now it goes on, and the next try gets them.

Worked in after it:
- A job that was refused something and changed nothing is not tried again: the
  owner is asked at once (it cost $3.24 here).
- Commands with `$?` in them were refused: Claude asks for those, and in a job
  nobody answers. `Bash` is allowed now; the sandbox is the wall, checked again
  with real Claude.
- A phase with browser tests: "The browser checks" below (the owner's choice).

Stays: a session that asked `gsdt-flow-next` for the phase holds the worktree
until it ends, so a foreman started after it is refused, with the session's name.

## The second real run (2026-12-24, evening): does a job use the browser checks?

Another phase of the made-up project ("a copy of the group's bills": a button that
makes a spreadsheet, in two languages), planned with `gsdt-plan`, `planner = gsdt`,
`foreman_check` set, code of `main` at e5928d3. The maintainer's session answered as the
owner, through `gsdt-foreman answer`. Costs are Claude's estimates at API prices.

| Job | Tries | Time | Cost | Tokens |
|---|---|---|---|---|
| (planning, done the day before) | 1 | 16.1 min | $6.77 | |
| review (Codex, 8 findings) | 1 | 2.5 min | unknown | unknown |
| prepare the question | 1 | 0.8 min | $0.88 | 0.28 M |
| replan (`gsdt-plan --replan`) | 1 | 15.8 min | $7.62 | 2.19 M |
| execute | 1 | 36.7 min | $9.59 | 4.25 M |
| **Without the planning** | | **55.8 min** | **at least $18.08** | 6.73 M |

One question, answered after 0.2 min (the owner took the recommended option); no usage
limit; the test of the limits cost $0.01. It stopped at `ui-check`, as part 1 is meant to.

**The job used `gsdt-foreman check` by itself**, 14 times: before its first change (7 of 7),
then with the new checks before the code (29 of 38 fail), after the code (one real fault
left, found and mended), with rules taken out on purpose to see the checks fail, and five
times at the end. It never tried to start a browser itself, and nothing was refused
to it but the pictures (below).

Checked again outside the job: 91 of 91 tests, the type check, 38 of 38 browser checks,
and the three older browser scripts the job could not run. The remote's base did not
move, the worktree was clean. **Not checked:** the file in a real Excel, a screen
reader, any other browser; nobody has looked at the page yet (the next step does).

**Beside a chat.** The same plan was built the day before by a script that opened a fresh
Claude session for each step, from the same commit with the same model:

| | A session for each step | The foreman |
|---|---|---|
| Review and the findings checked | 6.5 min, $1.91 | 3.3 min, $0.88 |
| Replan | 21.0 min, $9.14 | 15.8 min, $7.62 |
| Build | 54.9 min, $12.13 | 36.7 min, $9.59 |
| Together | 82.4 min, $23.18 | 55.8 min, $18.08 |

One run each, so a hint and no proof; the toolkit was a version older there, the
review's findings were others, and no person sat in that chat. What can be said: the
foreman was not dearer. The quality of the two builds was not compared.

What it showed, each mended on `task/foreman-run2` with a test that failed first:
- Codex writes its findings as headings (`#### 1. HIGH — …`), and `gsdt-plan --findings`
  did not know them: eight findings were one, so the owner could only take or leave all.
- The job wanted pictures in its own temporary folder. The check cannot write there, so
  it went on without looking at the pages. It is told now where they can go.
- `gsdt-doctor` called the `foreman_…` keys typos, and `experimental_memory` too.
- A test of the foreman that failed halfway left its stub `claude` running.

## The browser checks (the owner chose this on 2026-12-24)

Chromium cannot start in Claude's sandbox: it registers a service with macOS,
and there is no setting for that (`allowMachLookup` does not help). Outside of it
the browser would open the internet and secret files for the job. So the check
runs beside the job, in a second sandbox, and the job gets the output.

1. `foreman_check = <command>` in `.gsd.conf`, read from the main checkout only:
   a job cannot change it. No key: as before, there is no browser in a job.
2. A job runs `gsdt-foreman check [arguments]`. It can only ask: it writes a
   small file with the arguments into a folder that is open to it for this.
3. The job's watcher finds the file and runs the command, one at a time, at most
   9 minutes, in the second sandbox. The output goes to the job's own state folder, which a
   job can read and not write. `check` prints it and ends with its exit code.
4. What a check started is ended with it, and with the job's limit. It holds the
   worktree like the job does.
5. Before the first job, code (no AI) tests this sandbox too, from both sides.
   A wall that does not hold stops the run.

The second sandbox (macOS `sandbox-exec`, everything is refused that is not named):

| Open | Shut |
|---|---|
| Start programs, read files | The secret files of the job's own list |
| Write in the worktree and one folder for temporary files | `.git`, `.claude`, an `.env` file in any folder (templates stay free), everything else |
| Ports of this computer | The internet, name lookup, other programs' sockets (Docker, the SSH agent) |
| Chromium's own service | Every other service: opening apps, `launchctl`, the keychain, the clipboard |

What can go wrong:
- **The check runs code the job wrote.** So the second sandbox has to be as tight
  as the first; it is not a trusted place.
- **Ports of this computer are open**, to every program that listens there
  without a password, a development database for example. The job itself can reach
  them today too. A project with such a service should not use the foreman yet.
- It can read what is not named as a secret, as the job can, and send it nowhere.
  Named are the project's own secret files and the logins and keys of the home folder
  (`homeSecrets` in `src/foreman-limits.ts`); another project's files are not.
- `sandbox-exec` is marked as deprecated by Apple, though Claude and Codex use
  the same mechanism. If it goes away, the test before the run fails and nothing starts.
- macOS only for now. On Linux the key is refused with that reason.

Built and tried on 2026-12-24. Beside the tests: with real Claude (haiku) in a
tiny repository the same browser script failed inside the job and ran through
`gsdt-foreman check`, with the internet and a planted secret refused. The 28
browser checks of the real run pass in this sandbox (43 s, no AI). Also tried
from inside it and refused: opening an app, `launchctl submit`, `crontab`, the
SSH agent, Docker, the clipboard, a sandbox in the sandbox. A whole phase whose job
uses it by its own reading of the prompt: "The second real run".

`foreman_check` is one command. A project with several check scripts leaves the script's
name to the job: `foreman_check = node`, then `gsdt-foreman check scripts/check-style.mjs --all`.

## `gsdt-plan` in a job (`planner = gsdt`)

`run=` is then a program that starts Claude itself, and that cannot run inside a
job. So the foreman runs it as the job's program, with the same watcher, limits
and comparison afterwards:
1. The job that prepares the questions gets the ids of `gsdt-plan <N> --findings`
   and names for each question its findings, and for each option those it leaves out.
   Each finding has to be in exactly one question, else nobody is asked and the next
   try hears why. The owner sees under each option what it does with each finding.
2. The owner's answer becomes `--decline "F2: <words>"` for a finding the option
   leaves out, else `--owner "F2: <words>"`. The answer to a question about no finding, and what
   the owner says later at a stuck replan, go with every finding that goes in; words
   that name a finding (`F2`) go to that one. A no stays a no: when later words name a
   finding that was left out, the foreman asks once whether it stays out or goes in
   (code cannot tell "keep F2 out" from "do F2 too"), and says what it did.
3. Its Claude only reads (Read, Grep, Glob). The foreman hands it the settings of a
   read-only job, so the secret files are refused to it too.
4. Exit 0 = moved on; 1 = failed, with its reason; 3 = the plans are written and
   the step is still open: the owner is asked. Time, tokens and cost come from its
   run record (`--record`).

Built and tried on 2026-12-24 with real Claude (haiku) in a tiny repository:
one question that named its finding, the answer handed to `gsdt-plan`, the plan
written (4.1 min, $0.16), then the build; $1.11 in all.

## Known limits

- A helper that cuts all its ties between two looks cannot be found on macOS.
- When the foreman and the watcher are both killed hard, the job goes on with no time
  limit until the foreman is started again: it ends the job then.
- Claude's sandbox knows no exception to a name with a wildcard. So a job is refused the
  `.env` names that frameworks load, and any other one stops the run after the job. On
  Linux it knows no such wildcard for writing: there only the top folder is shut, and
  the look after the job does the rest. A package that brings an `.env` file cannot be
  installed by a job on macOS.
- A company's settings are checked before each job. Claude fetches them itself when it
  starts: a change in that very moment is seen only before the next job.
- With `planner = gsdt`: when the flow already says `execute` though the owner was not
  asked (a plan committed after the review), the plans are changed by Claude and not
  by `gsdt-plan`.
- A job can move other local branches. They are compared after each job and the
  phase stops on a change; it is not prevented.
- A Codex thread holds the worktree only while it works or waits for an answer:
  after `/new` the old one cannot be told from a second window.
- A browser runs only through `foreman_check`, and only on macOS.
- Without a settings folder it can write, `gsdt-start` works as before, with no
  lock. The foreman refuses.

## Not in part 1

The board's buttons, the front desk, the steps before the plan and the screens
(part 2); a money cap, other projects unreadable, the finish (part 3). Windows:
Claude's sandbox does not run there, so the command refuses.

## What Codex's look at the build changed (2026-12-24)

Seven findings, all real, each with a test that failed first:

| Finding | Change |
|---|---|
| Managed settings of a company could open the sandbox | They are checked before a run; one that opens it, or cannot be read, stops it |
| `gsdt-plan` wrote through a symlink | Refused |
| The keys in the home folder could be read | One list, shut for the job, the browser checks and the reviewer |
| An option did not say what it leaves out; a forgotten finding lost its answer | Each finding in exactly one question, shown under each option |
| A browser check ran before it was written down | It waits until it is |
| The owner's words at a stuck replan were lost | They go to `gsdt-plan` |
| A job could make an `.env` file in a subfolder | Refused by name; what gets through stops the run |

Three more came from tests that failed now and then, and all were bugs:
- On Linux `ps` says the start time up to a second too early, so a helper left from a
  job's first second was taken for older than the job. The time comes from `/proc` now.
  Helpers that a desktop's own `systemd` takes in are looked at too.
- `gsdt-start` wrote the lock before it listened for signals: a stop in that moment
  ended the launcher and left the session running.
- A killed program that its parent has not fetched yet (a zombie) counted as living, so
  a foreman started right after was refused. It counts as ended now.

Its confirm round ended with NOT OK. What it named was worked in afterwards, each with
a test; there was no third round by Codex:
managed settings are looked at again before each job; `gsdt-tracker`'s other profiles
are in the list of keys; the look for new `.env` files goes into a repository inside
the worktree; answers given before `planner = gsdt` was set reach `gsdt-plan`;
naming a finding that was left out does not take the no away; and
no program is started out of the worktree, whatever `PATH` says. Not taken: that locks
of an older version stop counting on Linux, since no released version has the lock.

## What the review changed

Each finding was checked against the code. Eleven hold; the third holds in part.

| Finding | Change |
|---|---|
| Building could start without the owner's answer | `execute` needs the answer to this review on record |
| A dead foreman left its job without a limit | A watcher for each job |
| Looking at processes cannot find every helper | True on macOS: said so, what is left is named and stops the run, never ended on a guess |
| Codex windows share a process | Codex sessions are known by their thread |
| `gsdt-wt-new` and `gsdt-wt-finish` went round the lock | They ask it too, before the first change |
| The reviewer could read the secrets | The same limits and the same test for it |
| A job could change a hook's script that then runs outside | Hooks off in jobs |
| The review's files were not described | The three steps above |
| The flow tells a fresh job to ask again | A foreman part in its instructions |
| A crash could leave half an answer; an answer could be old when used | Written whole, checked again before use |
| A branch moved back, or another phase's branch, was missed | Every ref is compared |
| Looking at the list could take every lock | Only the command itself takes it |
