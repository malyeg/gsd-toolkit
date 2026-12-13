---
name: gsdt-stack
description: "Help the owner choose the project's tech stack, part by part, and write it down in .planning/STACK-CHOICE.md for their yes. Starts from what is known (the research's STACK.md is a proposal, the requirements, the knowledge base) and the owner's givens (accounts they pay for, who maintains it, budget, deadline, where the data lives), shows 2–3 real options per part in plain words with a pick, asks the hard-to-change ones one at a time, and runs gsdt-stack approve only after the owner's yes. Use when gsdt-flow-next's stack step names it, in a new project's planning session before the requirements and the roadmap, or when the owner asks to choose, review or change the stack."
---

# gsdt-stack — the tech stack is the owner's choice

In a new project, gsd-core's research writes `.planning/research/STACK.md`
with "the decision": framework, database, hosting, sync. Nobody asks the
owner, and the requirements, the roadmap and the Foundation phase are built
on it. This skill turns that into the owner's choice: the options per part,
in plain words, with your pick, and their yes, written down in
`.planning/STACK-CHOICE.md`.

Start it through the active provider's skill mechanism (Claude:
`/gsdt-stack`; Codex: `$gsdt-stack`).
In a flow step, check `gsdt-rules skill gsdt-stack --version`.
Reuse the whole skill if that version is still in your current session
context. Otherwise read the full file at the path printed by
`gsdt-rules skill gsdt-stack`. Follow the part named by the current gate.

## When

- `gsdt-flow-next` names the `stack` step: the roadmap's "Foundation" phase,
  in a repo with no code yet, before discuss and the plan.
- A new project's planning session (`gsdt-init`): after the research, before
  REQUIREMENTS.md and the roadmap are written.
- The owner asks to choose, review or change the stack.

## The commands

```
gsdt-stack init                         # the stub of .planning/STACK-CHOICE.md
gsdt-stack status [--json]              # the state, the parts, what is open
gsdt-stack approve --by "<who / words>" # ONLY after the owner's yes
```

The file, one line per part under `## Parts`:

```
- <part>: <choice> — <why, one line> (options: <a> | <b> | <c>)
```

and under `## Open` what is not proven yet. Delete the stub line when the
parts are filled. `approved:` and `hash:` are written by `gsdt-stack approve`,
never by hand; an edit to the parts after the yes shows as "changed".

## 1. Start from what is known

Read, do not ask, what is already written:

- `.planning/research/STACK.md` (and `SUMMARY.md`): a proposal, a good first
  pick, never the decision.
- `.planning/PROJECT.md`, `REQUIREMENTS.md` when it exists, the knowledge base
  (`.planning/domain/INDEX.md`) when the repo has one, the phase's ask
  (`<P>-BRIEF.md`, or `<P>-TICKET.md` in a phase from before, when there is
  one).

Then ask the owner for their **givens, in one question**, before any option:

- accounts and clouds they already pay for (or must use);
- what they or their team can maintain (languages, tools they know);
- the budget per month for running it;
- the deadline for a first version;
- where the data must live (a country, a company rule, a law).

"I don't know" is an answer: use a safe default and say which.

## 2. Split it into parts that fit the product

Only the parts this product has. For example: phone app, web app, backend or
API, database, offline or sync, sign-in, files and photos, hosting and region,
CI and tests, payments, notifications, search, e-mail. A part the product does
not have is left out, not written as "none".

## 3. Two or three real options per part

For each part, 2–3 options that would really work here, **your pick first**,
each in plain words:

- **cost** per month at this project's size (now, and at the size the owner
  expects in a year);
- **speed**: how fast it is to build with, for this team;
- **risk**: what can go wrong, and how likely;
- **leaving**: how hard it is to move off it later;
- **who maintains it**: the owner's team, a vendor, nobody.

A word the owner may not know gets a one-line meaning ("an ORM: the library
that turns database rows into code objects"). No jargon without it.

Mark each part **hard to change later** (the database, sign-in, the phone app
framework, where the data lives) or **easy to change later** (CI, e-mail,
error tracking).

## 4. Ask, the toolkit's way

- **Hard to change**: one question per part, one at a time, in plain words:
  at most three options, your pick first with a one-line reason, and what
  each choice changes for the product. Say plainly when a choice is costly or
  cannot be undone. Everything needed to answer is in the question itself.
- **Easy to change**: one list with your pick for each, then one question:
  "Should any of these be different?"

Example: "Where should the data live? I recommend Postgres on Supabase: you
already pay for it, your team knows SQL, and moving to another Postgres later
is a copy. 2) Firestore: faster for live updates, but your data is then tied
to Google. 3) Your own server: cheapest at scale, but someone has to keep it
running."

## 5. What is not proven goes under Open

A pick that is not proven for this product (offline sync for this data, a
library on this phone OS, a cost at this load) goes under `## Open`, with the
spike that proves it and the fallback:

```
- offline sync: prove PowerSync with 10k rows on a mid-range phone (a 1-day spike); fallback: online only, cache the last list
```

The Foundation phase plans that spike first.

## 6. The yes

Write the parts into `.planning/STACK-CHOICE.md`, delete the stub line, then
show the owner the whole file in plain words (each part, the pick, why, what
is open) and ask for the yes. **Only after the yes**:

```
gsdt-stack approve --by "<the owner's name, or their words>"
```

and commit the file. Never choose for the owner, never run `approve` before
the yes, never take a yes from memory of an earlier session.

**A change after the yes** (a spike failed, the owner changed their mind):
show it as old → new (`git diff -- .planning/STACK-CHOICE.md`) with what the
switch costs now (work already done, data to move), ask, and on the yes run
`gsdt-stack approve` again: it records the new hash.

## 7. Record it where gsd-core reads decisions

- In the planning session: one row per hard-to-change part in
  `.planning/PROJECT.md` "Key Decisions", in the owner's words.
- In the Foundation phase: the choice goes into `<P>-CONTEXT.md` during
  discuss as the line `Stack: .planning/STACK-CHOICE.md @ <the first 12
  characters of hash:>`, then each part as a locked decision, so the plan
  builds exactly that: gsd-core's planner reads CONTEXT.md, never the choice
  file. The discuss step's note gives the exact line after the yes; a
  CONTEXT.md without that line for the current approval (the file never
  named, or an older hash after the owner approved again) opens the
  `stack-context` step before the plan (with `flow = strict` the plan is
  refused until then). After a new approval, replace the old stack line and
  parts in CONTEXT.md, never add to them.
- When the owner chose differently from the research, add one line at the top
  of `.planning/research/STACK.md`: "Superseded by .planning/STACK-CHOICE.md
  (the owner's choice, <date>)". The choice file wins wherever they differ.
