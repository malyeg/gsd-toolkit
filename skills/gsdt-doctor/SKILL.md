---
name: gsdt-doctor
description: "Check this repo's GSD setup with gsdt-doctor and fix what it finds, asking first — including a context that got too big: oversized ROADMAP/STATE files, and (Claude) skills, plugins and CLAUDE.md text via Claude's /skill-doctor, /context and /doctor. Use when asked to run the doctor, fix GSD setup problems, or slim down the context GSD adds."
---

# gsdt-doctor — find with gsdt-doctor, fix with the user's yes

`gsdt-doctor` only reads. This skill does the fixing, one item at a time, after
the user agrees. It follows `gsdt-doctor --json`; it adds no rules of its own.
Start it through the active provider's skill mechanism (Claude:
`/gsdt-doctor`; Codex: `$gsdt-doctor`).

To see every GSD repo at once (one line each, finding codes only), run
`gsdt-doctor --all` (or `gsdt-doctor --all ~/projects` to scan a folder). It is
read-only and has no `--fix`; then work through one repo at a time as below.

## 1. Read

```
Bash: gsdt-doctor --json
```

From the JSON use:

- `findings` [{code, message, fix}] — real problems (exit status 1).
- `warnings` [{code, message, fix}] — worth doing, not broken (e.g. T027:
  phases merged but never verified). Exit status stays 0.
- `context.agents` [{name, skills, skill_tokens, agents, agent_tokens, …}] —
  what gsd-core adds to every session. Ignore `hideable`: see step 3.
- `context.big_files` [{path, kib, tokens, fix}] — GSD files too big to keep
  reading at every step.
- `safe` — the fixes `gsdt-doctor --fix` would run (empty: none).
- `updates` — newer gsd-toolkit / gsd-core (the user's call).
- `notes` — everything else, as text.

Show the user a short list: findings first, then warnings, then context, then updates. Plain
words, one line each. Then go through the steps below in order. Skip a step
with nothing in it.

## 2. Safe toolkit fixes

If `safe` is not empty, name what it will do (these are mechanical and
undoable: regenerate shims and instructions, repair `.planning` counters,
remove a dead lock, …), ask once, then:

```
Bash: gsdt-doctor --fix --yes
```

It changes files but never commits. Show `git status --short` and ask before
committing.

T095 blocks setup, phase work and doctor fixes. Inspect the registered
checkouts with `gsdt-migrate --instructions --all-worktrees`. If a worktree
needs synchronization, pick up the migration from the base through the
project's usual Git workflow. Reconcile any unique instruction edits manually.
If the file was created by mistake, confirm with the owner before moving it
aside. When the base needs migration, preview `gsdt-migrate --instructions`
once on a clean branch based on the current base.
Review both policies for conflicts, private notes and agent-specific rules.
After the owner approves the combined file, use
`gsdt-migrate --instructions --apply` and review the unstaged changes.
For T096, check Claude's `/memory` and the Project instructions setting.
Keep personal overrides intact.

## 3. gsd-core skill groups — do not offer

Do not ask to hide gsd-core skill groups. The saving is a few hundred tokens,
not worth a question. Only if the user asks to hide skills: show `hideable`
and follow gsd-core's `gsd-surface` skill with `disable <group>`. Never edit
`.gsd-surface.json` or the skills folder yourself.

## 4. Big GSD files

For each `big_files` entry, say its size and why it costs (GSD reads it at
nearly every step). Recommend `$gsdt-compact` in Codex or `/gsdt-compact` in
Claude for concise edits to oversized context text. `gsd-complete-milestone` is only right
when the current milestone has shipped: it archives the milestone, moves its
phase folders and rewrites STATE.md. Ask the user whether the milestone is
done; run it only on a clear yes. Never trim ROADMAP.md, STATE.md or
REQUIREMENTS.md by hand.

For a big `AGENTS.md`: suggest which parts could move to a doc file it links
to; edit only with the user's yes, and never inside the
`gsd-toolkit:provider:start` / `end` markers.

## 5. Other findings

Show each finding's `fix`. Run a command only after the user says yes. Never
commit, push, delete branches, or edit ROADMAP.md by hand — when a fix needs
that, show the command and let the user decide. Missing gsd-core skills
(T009): the fix names `/gsd-surface enable <group>` or the gsd-core installer;
run it on a yes.

A design system that is missing or not ready (T080; a warning, a finding with
`ui_gates = strict`): tell the user in plain words that the project has
screens (the message says why) but no shared look, so each phase will make its
own styles and they will clash. Give them the command in `fix` and say what it
does: in the main checkout `gsdt-start -n "Design system"` claims a phase of
its own, where they pick one of three built style options; when the roadmap
already has a "Design system" phase that is not done, it is
`gsdt-start -p <N>`, which starts that one. Never run that command yourself
(it claims or starts a phase), and ask once; if the user says the
project has no screens, the fix is `ui_gates = off` in `.gsd.conf`, on their
yes.

No knowledge base (T092, a warning): the repo has a roadmap but its
knowledge base was never filled, so every phase skips the business steps
(study, draft, review, approve, keep). Tell the user that in plain words and
give the command in `fix`: `gsdt-domain seed` in the main checkout fills it
once, in its own worktree and session (it lands itself when clean, and ends
with a short report of what the roadmap misses). If they never want those
steps, the fix is `study = off` in `.gsd.conf`, on their yes. Never run the
seed yourself without the user's yes: it opens a session that asks them
questions. A note "the knowledge base is being seeded" means a seed is in
flight: the command is `gsdt-domain seed --resume`.

The tech stack is not the owner's choice yet (T093, a warning): a new project
(a roadmap, no code yet) has no approved `.planning/STACK-CHOICE.md`, so the
Foundation phase would build what the research picked without asking. Tell
the user that in plain words and give the command in `fix`: in the main
checkout `gsdt-start -p <N>` starts the roadmap's "Foundation" phase, whose
`stack` step asks them first; in that phase's worktree it is
`gsdt-flow-next <N>`. With no Foundation phase: `gsdt-stack init`, fill it
with them (the `gsdt-stack` skill), then `gsdt-stack approve`. "The stack
changed after the owner approved it": run `gsdt-stack status`, show the user
what changed and what switching costs, and ask. Never run `gsdt-stack approve`
for the owner: only after their own yes to the choices.

A merged phase with `acceptance(failed)` (T040, `flow = strict`): the phase
landed while its owner test had a `fail` line the owner never accepted. It is
listed only for that — never for a test that could not run, a missing one
(the phase landed before the step) or an old one. Show the user the lines
(`<P>-ACCEPTANCE.md`: what was agreed, what the reviewer saw, the picture) and
the two ways in `fix`: the owner accepts the line —
`gsdt-accept overrule <N> <A-id> --by "<who>: <why>"` in the main checkout on
the base; it writes the line and prints the `git add` / `git commit` line, and
never commits — or the screen is fixed (a new phase or a `gsdt-batch`), and
`gsdt-accept audit --phase <N>` shows that it holds now. An audit writes
nothing into the phase folder, so the line goes only with the owner's word
(after a fix, for example `--by "<who>: fixed in phase 9, audit passed"`).
Never run `overrule` without the owner's yes.

## 6. The agent's own context (Claude only)

Claude's built-in checks see what gsdt-doctor does not: CLAUDE.md files,
memory, MCP servers, plugins, unused skills. They run from the shell with
`claude -p` (one command, print, exit). Skip this step and step 8 when the
agent is not Claude or `claude` is not on PATH.

These two are free (no model call). Run them and give a short summary — the
biggest costs and the skills never used:

```
Bash: claude -p "/skill-doctor"
Bash: claude -p "/context"
```

`/context` measures a fresh session: what every session costs before the user
types, not this session.

## 7. Check again

```
Bash: gsdt-doctor
```

Report what is fixed, what is left, and what the user chose to keep.

## 8. Last: Claude's /doctor (ask first)

Ask once: run Claude's `/doctor` to clean up the rest (unused plugins and
skills, CLAUDE.md text to cut or move)? Say it is a real model run (a minute
or two) and that it applies its own fixes without asking each one. Only on a
yes:

```
Bash: claude -p "/doctor"
```

(timeout 10 minutes). It uses the user's permission mode: when that mode
blocks edits, it only reports. Show its summary: what it changed, how to undo
it, and what it left for the user.
