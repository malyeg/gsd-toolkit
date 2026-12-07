# Plan: the tech stack is the owner's choice (`gsdt-stack`)

Status: agreed 2026-12-07, built on branch `stack-choice` (0.20.0).

## The problem

In a new project, gsd-core's research step writes `.planning/research/STACK.md`
with "the decision": the framework, the database, the hosting, the sync
engine. Nobody asks the owner. The requirements and the roadmap are built on
it, and the Foundation phase implements it. The owner finds out afterwards,
when changing it costs the most. Nothing in the toolkit made the stack the
owner's choice.

## What we build

### 1. One file per project: `.planning/STACK-CHOICE.md`

Not `.planning/STACK.md`: gsd-core already has `research/STACK.md` and
`codebase/STACK.md`. The installed gsd-core reads and writes no file called
`STACK-CHOICE` (checked with grep).

```
# Tech stack — the owner's choice

approved: 2026-12-07 Mohamed: yes, go
hash: 3f1c…

## Parts
- web app: Next.js (React) — the team knows React (options: Next.js (React) | SvelteKit)
- database: Postgres (Supabase) — already paid for; SQL (options: Postgres (Supabase) | Firestore)
## Open
- offline sync: a 1-day spike with PowerSync; fallback: online only
```

- A part line needs a part name and a choice that is not `TBD`, `?` or `<…>`.
  Why and options are optional. Comments are not content.
- `approved:` (the date and who) and `hash:` are written only by
  `gsdt-stack approve`. The hash is over the `## Parts` lines, each trimmed and
  with its spacing made one space, so an edit to the parts after the yes shows,
  and a change of spacing does not.
- One parser, `stackParse` in `src/stack.ts`.

States (`stackState`, the one answer): `missing` (no file) → `stub` (the stub
line is still there, or no valid part line) → `unapproved` (parts, no
`approved:`) → `changed` (approved, but the parts no longer match `hash:`) →
`ok`. `stackWhat` gives the words. The flow, the guard, the finish gate,
doctor, `gsdt-init` and `gsdt-stack` ask them; none re-derives them.

### 2. The command `gsdt-stack` (the 28th)

- `init` writes the stub: a stub line and a comment that explains the format.
  It never overwrites a file that is filled, and it needs `.planning/` (it
  never creates it: gsd-core does, and `/gsd-ingest-docs` would read a
  `.planning/` made before it as a project to merge into).
- `status [--json]`: the state in words, the parts, what is open.
- `approve [--by "<who / the owner's words>"]`: after the owner's yes. It
  refuses a missing file, the stub and a bad part line (and names it). It
  writes `approved: <date> <by>` (no `--by`: git's `user.name`, else "the
  owner") and `hash:`. Approving again after a change records the new hash;
  an approved file that did not change is left as it is.
- Exit 0 done, 1 refused or wrong place, 64 usage. Main checkout or a phase
  worktree; `--repo`.

The command cannot know that the owner said yes. Like `gsdt-reqs approve` and
`gsdt-ui approve`, the skill and the step text say "only after the owner's
yes".

### 3. The Foundation phase starts with it: the flow step `stack`

Open (`stackStep`, the one answer) when all hold:

- the phase's ROADMAP title is a Foundation title (the reserved test in
  `src/reserved.ts`, `isReservedTitle`);
- the main checkout has no code yet (`repoHasCode(main)`);
- the phase checkout's `STACK-CHOICE.md` is not `ok`;
- the phase has no `*-SUMMARY.md` (nothing executed).

Its place: after the business-analyst steps that come before discuss (ticket,
study, draft, gap-review, approve), before `discuss`. With a `<P>-CONTEXT.md`
already there it is still the open step, before the plan. One text per state:
`missing` runs `gsdt-stack init`; `stub` asks to fill it with the owner;
`unapproved` stops for the owner's yes, then `gsdt-stack approve`; `changed`
shows the owner what changed, then approve again.

Every other phase, a repo with code, a roadmap with no Foundation phase, and a
phase that already ran: no step. So existing projects and test fixtures do not
change (the flow-next goldens of every non-Foundation phase are the same).

### 4. `flow = strict`

The guard refuses `/gsd-discuss-phase`, `/gsd-plan-phase` (with `--prd` too)
and `/gsd-execute-phase` of that phase while the step is open, and
`flowFinishGate` refuses to finish it. Without `flow = strict` the flow names
the step and the finish only warns. `GSD_SKIP_GUARD=1` lets it through, as for
every rule.

### 5. The planning session asks first

While the repo has no `.planning/ROADMAP.md` and "Foundation" is reserved (no
code), `gsdt-rules` adds a short paragraph (`RULES_STACK`): the research's
stack is a proposal; before REQUIREMENTS.md and the roadmap, `gsdt-stack
init`, the options per part with a pick (the skill), the file filled, and
`gsdt-stack approve` only after the owner's yes; the choice in PROJECT.md's
Key Decisions; where it differs from `research/STACK.md`, the choice file
wins. It is about 440 bytes: the hook output stays under the size tests (8000
bytes for the longest, 6000 for a seeded repo).

`gsdt-init`'s end, for a repo with no code whose stack is not `ok`: one line,
"the tech stack is not approved by the owner yet — the Foundation phase asks
first (its stack step)". The exit code does not change.

### 6. Doctor T093 (a warning)

- A ROADMAP, no code on the main checkout, and the stack not `ok`: "the tech
  stack is not the owner's choice yet". The fix names `gsdt-start -p <N>` of
  the roadmap's unticked Foundation phase, `gsdt-flow-next <N>` in that
  phase's own worktree, or, with no Foundation phase, `gsdt-stack init`, fill
  it with the owner, `gsdt-stack approve`.
- `changed`, in any repo, with or without code: "the stack changed after the
  owner approved it", fix `gsdt-stack status`, then `gsdt-stack approve` after
  the owner's yes.
- `ok`, or a repo with code and no file: nothing (a pass line with
  `--verbose`). Never in `--fix`; the exit status is unchanged; the code shows
  on the repo's row in `gsdt-repos`.

Doctor reads the file of the main checkout, or of the Foundation phase's own
worktree when it runs there: the step makes the file in the worktree, and it
reaches the base only when the phase lands.

### 7. The skill `gsdt-stack`

The know-how, provider-neutral: start from what is known (the research is a
proposal), ask the owner's givens in one question (accounts they pay for,
what they can maintain, budget, deadline, where the data lives), split into
the parts the product has, 2–3 options per part in plain words (cost, speed,
risk, leaving, who maintains it), hard-to-change parts one question at a
time, easy ones as one list, what is not proven under `## Open` with its
spike and fallback, never approve before the yes, a change shown as old →
new. After the yes: PROJECT.md Key Decisions (planning session), the phase's
CONTEXT.md (Foundation's discuss), and one line at the top of
`research/STACK.md` when the owner chose differently.

## Left out

- No `.gsd.conf` key: the step is on for every new project; a repo with code
  never sees it.
- The toolkit never edits gsd-core's files (`research/STACK.md` gets its line
  from the agent, on the skill's word), and bootstrap never creates
  `.planning/`.
- No check that the code follows the choice: the plan and the review do that,
  from the CONTEXT.md decisions.
- An existing project (with code) gets no step and no warning unless it has a
  `STACK-CHOICE.md` that changed after the yes.
- A Foundation phase that already ran (a SUMMARY) has no step, so its finish
  gate does not ask either; doctor still warns while the base has no code.
