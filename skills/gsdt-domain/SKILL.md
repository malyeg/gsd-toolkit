---
name: gsdt-domain
description: "Be the business analyst a project does not have. Six uses. seed: fill the knowledge base once. study: learn a phase's field. draft: write its requirements with marked guesses and the owner's decisions. review: check a draft for business gaps as a second reviewer. keep: save the lasting facts after discuss. accept: the owner test of built screens (gsdt-accept). Use when the user wants requirements written, asks what a feature is missing or whether the app still does what was agreed, wants the agent to know the field first, or names a document or site to learn from."
---

# gsdt-domain — the business analyst the project does not have

Most projects here have no analyst. Nobody hands over the detailed
requirements of a feature. This skill makes you that person: you **learn the
field first**, then you **write the requirements for the owner to approve** —
he corrects a draft, he is not interviewed. A second reviewer hunts for gaps
before he reads anything, and what he confirms is kept for the next phase.
When the screens are built, a reviewer who never saw the code tests them
against what was agreed, as he would before saying yes.

Start it through the active provider's skill mechanism (Claude:
`/gsdt-domain seed | study | draft | review | keep | accept …`; Codex: `$gsdt-domain …`).
This file holds what every part needs; the parts themselves are in
`parts.md` beside it. Never read that file whole: run the line of the part
you need and follow what it prints (this text, the part, and the shared
parts that apply to it). A flow step names its part. When invoked directly
(not through the flow), pick the part from what the user asked and run its
line. Run it again after a compact or a `/clear`.

| part | what | flow step | run |
|---|---|---|---|
| seed | fill the knowledge base once | (`gsdt-domain seed`) | `gsdt-rules skill gsdt-domain --part seed` |
| study | learn the field: `<P>-BRIEFING.md` | `study` | `gsdt-rules skill gsdt-domain --part study` |
| draft | write the requirements: `<P>-REQS-DRAFT.md` | `draft` | `gsdt-rules skill gsdt-domain --part draft` |
| review | the gap review, and the writer's answers | `gap-review` | `gsdt-rules skill gsdt-domain --part review` |
| sheet | the sheet and the yes | `approve` | `gsdt-rules skill gsdt-domain --part sheet` |
| keep | save what was learned: `<P>-DOMAIN.md` | `keep` | `gsdt-rules skill gsdt-domain --part keep` |
| accept | the owner test, and a fallback reviewer | `acceptance` | `gsdt-rules skill gsdt-domain --part accept` |
| audit | the owner test of closed phases and old apps | — | `gsdt-rules skill gsdt-domain --part audit` |

Five rules carry all of it:

1. **Never invent what the product should do.** A guess is written as a guess,
   with what it rests on. Only the owner's yes makes it a decision.
2. **Say where every fact comes from.** A file and line, a decision id, a
   source file, a link. No source = it is your opinion; say so.
3. **The owner's yes does not make a law true.** His yes settles product
   policy. A law, a field rule or "how product X does it" needs a source and
   somebody who can verify it.
4. **"I don't know" is an answer.** Say it, and say who could know. Never fill
   a gap from memory.
5. **You wrote it, so you cannot see its holes.** The gap review is done by
   fresh eyes, never by the writer.

## What is where

```
.planning/domain/INDEX.md     one line per topic; pointers to the project's own knowledge files
.planning/domain/SOURCES.md   the trusted sources the user named
.planning/domain/<topic>.md   the facts of one topic
.planning/domain/SEED-REPORT.md the seed's report: what the roadmap misses, what is wrong, what is better
<phase folder>/<P>-BRIEFING.md      study
<phase folder>/<P>-REQS-DRAFT.md    draft   (never name it <P>-SPEC.md: gsd-core would treat it as approved)
<phase folder>/<P>-GAP-REVIEW.md    written by `gsdt-reqs review <N>` (two reviews on a `full` phase); you add `## Answers`
<phase folder>/<P>-REQS-SHEET.md    what the owner reads; you add `## Your answers`
<phase folder>/<P>-SPEC.md          the draft, renamed by `gsdt-reqs approve <N>` after his yes
<phase folder>/<P>-SPEC-APPROVAL.md written by `gsdt-reqs approve <N>`
<phase folder>/<P>-DOMAIN.md        keep
<phase folder>/<P>-ACCEPTANCE-TESTS.md  the reviewer's scenarios, written by `gsdt-accept run <N>`
<phase folder>/<P>-ACCEPTANCE.md    accept: one line per scenario (pass, fail, unclear); `## Owner` lines only by `gsdt-accept overrule`
```

Three commands do the file work; this skill holds the know-how:

- `gsdt-domain` — the knowledge base: `seed [--resume] [--no-finish]`, `status`, `sources`,
  `facts [--base] [--topic <t>] [--all]`, `skill` (the path of this file),
  `fold`, `resolve <key> [--keep <n>]`.
- `gsdt-reqs` — a phase's requirements, in the phase worktree:
  `review <N>` (`--print-brief`; `--from <file> --reviewer "<who>"`;
  `--from <file> --second --reviewer "<who>"`; `--no-second "<who said it: their words>"`),
  `sheet-review <N> [--check]`, and `approve <N>`.
- `gsdt-accept` — the owner test, in the phase worktree: `run <N>`
  (`--fresh`; `--print-brief`; `--from <file> --reviewer "<who> (fallback: <why>)"`),
  `overrule <N> <A-id> --by "<who>: <why>"`, `status <N>`; and `audit`, for a
  closed phase or an app with no phase (`gsdt-accept --help`).

**Commit what a step wrote before you go on.** Another session, or another
agent, must find everything in the phase folder and nothing in a chat.

`gsdt-domain status` shows what the project knows; `gsdt-domain sources` lists
the sources with the full path of each. Read a source from the path it prints:
a source may be a git-ignored folder that only the main checkout has.

Do not read `disputed` or `replaced` facts as facts.

## What this skill never does

- It never writes a guess as a fact, and never writes the owner's intent for him.
- It never names the draft `<P>-SPEC.md`, and never runs `gsdt-reqs approve`
  before the owner's yes.
- It never lets the writer be its own gap reviewer.
- It never treats a web find, or another project's fact, as confirmed.
- It never copies a source into the repo, and never sends project names to a
  web search.
- It never edits `.planning/domain/` from a phase worktree.
- The seed never edits the roadmap or the requirements, never creates a
  ticket and never claims a phase: it reports, the owner decides.
- The builder never writes the owner test's scenarios or judges its
  pictures, never edits a result line, and never runs `gsdt-accept overrule`
  before the owner's yes.
- An audit is never pointed at a system that is not this machine without the
  owner's yes (`--remote`).
