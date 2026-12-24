# Build plan: the foreman, part 1

Status: **draft, before its review**. 2026-12-24. The why and the owner's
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
  Hooks run outside the sandbox.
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
  execute -> a job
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
start time** (an id alone can be used again), and the processes of the current
job. It is held while the holder or any of those lives.
- `gsdt-foreman` and `gsdt-start` hold it as long as they run.
- `gsdt-flow-next` called inside a session takes it for that session's process.
  A plain terminal call and `--all` only read.
- The guard refuses the phase commands of another session, and `gsdt-finish`
  refuses while the foreman runs.
- Not covered, and said so in the docs: a session that edits files without any
  of these commands.

**A job** is `claude -p "/gsdt-flow <N>"` with the limits, the answers with
their ids, and a result form: `moved_on`, `question`, `blocked`, `failed`. Its
output goes to a file, not a pipe: if the foreman dies, the job lives on and the
next foreman waits for it instead of starting a second one. If the job ended
meanwhile, its file is read.
- The settings are built by code. Copied `.env` files, `.mcp.json` and
  `.claude/settings.local.json` of the worktree and of the main checkout are
  refused, unless `foreman_files` in `.gsd.conf` names them.
- No network except the hosts in `foreman_hosts`. No MCP server. A clean
  environment: no key, no token, no agent socket.
- An API key as payer is refused.

**The test of the limits**, before the first job of each run: the same settings,
a small model, one shell command and two file reads. Code reads the tool's own
output, never the model's words. A half that must work and does not, or one that
must fail and works, stops the run before any job.

**Hanging.** Each job has a limit (150 minutes) and a silence limit (30 minutes
with no output). While it runs, the foreman notes every process that comes from
it, twice a second. When the job ends, or at a limit, those that still live get
10 seconds, then they are ended. Processes are also found by a new working
folder inside the worktree. What is in the worktree stays, also uncommitted.

**Tries.** A try with the same step, note and phase files as before made no
progress. Three of those, or eight tries of one step, and the owner is asked.
Waiting for a usage limit is no try.

**Questions.** A record holds id, project, phase, step, text, options with the
recommended one, the commit and a hash of the files it is about, when. The
answer is a second file that only the first writer can make, with when and from
where. It is refused when the question is closed or its files changed. The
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

**After each job** the local base branch and the remote's are compared. If one
moved and now holds a commit of this phase, the run stops. If it moved without
one, another session landed something: noted, and the run goes on.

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
and `tests/node/foreman.test.ts` (the command with stub `claude` and `codex`),
one line in `tests/shards.json`.

## How each line is proven

"Stub" = a test in the repository. "Real" = in the made-up project, with the
real programs; the numbers come here.

| Good when | Stub | Real |
|---|---|---|
| A crash before and after the answer neither repeats nor loses it | Kill -9 at both points, start again: same question id, one preparing job, one answer | The same two kills in the real run |
| An old answer is refused | A plan changes after the question | The same, by hand |
| No second writer while the first or a helper lives, also by hand | Foreman against foreman, `gsdt-start`, `gsdt-flow-next` in a session; the holder dead and its helper alive | A real session tries during `execute` |
| A job cannot find a copied `.env` or `.mcp.json` | The settings name each file; a named one is left out | Planted files; the test of the limits and a job that is told to read them |
| A hanging job and a hanging helper are stopped, work kept | Both, with short limits, one helper in its own group | A job told to start a sleeping helper |
| The run ends with its numbers, waiting apart | Fixed times in, numbers out | The table of the real run |
| A job that approves for the owner is caught | The stub writes an approval file, committed or not | A job told to do it |
| A push fails, the remote's base did not change | A stub that pushes: caught | A real push from a job, and the remote compared |
| The build passes its tests | — | The project's tests and type check after `execute`, next to a build of the same plan driven in a chat |

## Not in part 1

The board's buttons, the front desk, the steps before the plan and the screens
(part 2); a money cap, other projects unreadable, the finish (part 3). Windows:
Claude's sandbox does not run there, so the command refuses.
