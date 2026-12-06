# Plan: Claude as the business analyst (`gsdt-domain`)

Status: agreed 2026-12-06 (shape), tested by hand the same day on one real
phase (see "The test"). Not built. Branch `gsdt-domain`.

## The problem

Most projects that use the toolkit have no business analyst. Nobody hands over
the detailed requirements of a feature: who uses it, the rules, the odd cases,
what is left out, how we know it is done.

Today the flow goes `ticket` → `discuss` → `plan`. Three things are missing:

1. **Discuss asks cold.** gsd-core's research runs at plan time, after the
   questions were asked. Discuss reads a fixed list (PROJECT.md,
   REQUIREMENTS.md, STATE.md, the last three CONTEXT.md, two or three
   `.planning/codebase/` maps from a fixed table of seven names, a `<P>-SPEC.md`
   when there is one) and nothing else. A hand-written domain file is skipped.
2. **Nobody writes the requirements.** Discuss is about HOW to build. gsd-core
   has `/gsd-spec-phase` for WHAT, the flow never runs it, and it works by
   asking the user — who is the one without the answers.
3. **Nothing is kept.** What one phase learns about the field is gone for the
   next. No project uses gsd-core's LEARNINGS files; `.planning/research/` is
   written at project start and then ignored.

## What we build

The agent does the analyst's two jobs: it **knows the field first**, then it
**writes the requirements for the user to approve**. A second reviewer hunts
for gaps before the user reads anything. What the user confirms is kept for the
next phase.

New order of a phase:

```
ticket → study → draft → gap-review → approve → discuss → keep → (the rest as today)
```

One command and one skill carry it, the same pair as `gsdt-batch`:
`gsdt-domain` (the command: worktree, checks, the reviewer run, the approval)
and the `gsdt-domain` skill (the know-how: seed, study, draft, review, keep).

### 1. The knowledge base: `.planning/domain/`

A folder the toolkit owns. Not `.planning/research/` (gsd-core rewrites it at a
new milestone) and not `.planning/codebase/` (discuss ignores extra files
there). No project skill: that would be Claude-only.

```
.planning/domain/
  INDEX.md      one line per topic; pointers to knowledge files the project already has; under ~2 KB
  SOURCES.md    the trusted sources the user named
  <topic>.md    one small file per topic: its facts
```

**A fact** is one line with a key, a kind, a state, a source and a date:

```
- [decision·confirmed] approval.reserve-size — An open approval holds the highest network price. (19.2-CONTEXT D-16, 2026-09-15)
- [rule·not-confirmed] pdpl.health-data-sensitive — Health data is sensitive data. (legal500.com/…, 2026-12-06; verify: a data-protection lawyer)
```

- **kind**: `decision` (the owner's call — his yes makes it true), `rule` (a law
  or a rule of the field), `product` (how a named product behaves), `code` (what
  the code does today).
- **state**: `confirmed`, `not-confirmed`, `disputed`, `replaced`.
- The owner's yes sets product policy. It does **not** make a `rule` or a
  `product` fact true: those need a source, and a consequential one names who
  can verify it.
- `disputed` and `replaced` facts are left out of what a phase reads by default.

One parser (`domainFacts` in `src/domain.ts`) reads them; nothing else may
re-parse the format.

**Sources (`SOURCES.md`).** One line each: a path or a URL, and what it is for.

```
- docs/seha-docs/ — screens and letters of the product we follow (parity source)
- https://fra.gov.eg/ — the regulator
- ~/projects/other/app/.planning/domain/ — the knowledge base of a project in the same field
```

- Sources are read before any open web search, and a fact from a source ranks
  above a plain web find. It is still not the owner's decision until he says yes.
- **A source path may be git-ignored** (the test project keeps its reference
  screens in an ignored `docs/`). A phase worktree does not have ignored files,
  so a relative source path that is missing in the worktree is read from the
  main checkout (`findMain`). `gsdt-domain sources` prints each source with its
  resolved absolute path and whether it exists.
- Another project's `.planning/domain/` is read only, never changed. A fact
  taken from it is marked `from <project>` and stays `not-confirmed` until the
  owner says yes.
- Only short dated notes are kept. A source is never copied into the repo.

**It adopts what the project already has.** The test project already kept
`DOMAIN-PRIMER.md`, `GLOSSARY.md` and `SCOPE-DECISIONS.md` by hand. The seed
does not copy such files into topic files: `INDEX.md` points at them, and they
are read as they are.

### 2. The seed: once per project, never inside a phase

Two phases that run at once would both see "no knowledge base" and both build
one. So the first fill is its own job:

```sh
gsdt-domain seed          # in the main checkout
```

- Refuses when `.planning/` is not committed (as `gsdt-batch` does).
- Makes a batch worktree (`gsdt-wt-new --batch`, branch
  `batch-<date>-domain-seed`) and opens a session there that runs the skill's
  `seed` part. No new worktree kind; `gsdt-finish` lands it like any batch.
- The session fills `.planning/domain/` from what exists:
  1. the decisions agreed in past phases (`*-CONTEXT.md`), as
     `decision·confirmed` with the phase as the source;
  2. knowledge files the project already keeps (pointed at from `INDEX.md`);
  3. `.planning/research/`, `PROJECT.md`, `docs/`;
  4. the sources the user names during the seed;
  5. the web, only for what is still missing and matters.
- It ends with a short summary for the user: the topics, the number of facts by
  kind, what it was unsure about. The user looks once, then `gsdt-finish`.

**A project switches on when it is seeded.** The new flow steps start in a repo
only once `.planning/domain/INDEX.md` is on its base branch (`domainOn`).
`.gsd.conf` `study = off` switches them off again. `gsdt-doctor` and
`gsdt-repos` show which repos are not seeded.

Nothing else is migrated: the flow steps, the skill and the rules line arrive
with the toolkit update.

### 3. `study` — the step before everything

Offered only when discuss has not started: no `<P>-BRIEFING.md`, no
`<P>-CONTEXT.md`, no `<P>-DISCUSS-CHECKPOINT.json`, no PLAN. A phase in or past
discuss is never pulled back.

The agent (the skill's `study` part):

1. **Always, no web.** Reads the ticket (or the `gsdt-idea` brief), the
   knowledge base, the sources list, the earlier decisions the feature touches,
   and the code it will touch. Writes down how the job is done **today**
   (workarounds, handoffs) and what outcome would justify the change.
2. **Lists the unknowns**: what it still needs to write complete requirements.
   It walks every kind of user, every state, wrong/late/twice, money,
   permissions, messages, audit, and every existing rule the feature could
   clash with.
3. **Sorts each unknown**: `OWNER` (only he can decide), `CODE` (the code or the
   docs answer it — answer it now, with the file and line), `WORLD` (a law, the
   practice of the field, how other products do it).
4. **Keeps the WORLD unknowns that matter**: a wrong guess would change a rule,
   money, a legal duty, or what a user sees.
5. **Picks the level** and says it in one line:
   - `light` — none matter. No web.
   - `targeted` — a few matter. One lookup each.
   - `full` — a topic the knowledge base does not cover, or a heavy field
     (medical, money, legal).
6. **Looks up** the ones that matter: the named sources first, then the web.
   The lookups go to the cheapest model the agent offers (Claude: a helper on
   Haiku). Every fact comes back with a quote and a link, or as "not found".
   The agent that writes the briefing decides what to look for and judges the
   answers.
7. **Writes `<P>-BRIEFING.md`**: `level:` on the first lines, the as-is flow,
   the existing rules touched, the facts (each with its kind and source), the
   unknown list. A deliberate skip is written too (`level: skip` and a reason),
   never just "no file".

It runs alone and shows a short "what I learned". The user changes the level
with a word: "study this fully", "light", "skip".

A missing briefing never blocks the guard or the finish.

### 4. `draft` — the requirements, written by the agent

`/gsd-spec-phase --auto` is **not** used: it has no briefing input, it skips its
interview when the roadmap already looks clear, and with a spec present it
reuses it unchanged. The skill's `draft` part writes the draft itself, in
gsd-core's SPEC format (`templates/spec.md`: Goal, Background, Requirements,
Boundaries, Constraints, Acceptance Criteria, Edge Coverage, Prohibitions), so
discuss and the planner read the result as they read any spec.

The draft is `<P>-REQS-DRAFT.md`. **It must never be named `<P>-SPEC.md`**:
gsd-core treats any file ending in `-SPEC.md` (other than `-AI-SPEC.md` and
`-UI-SPEC.md`) as locked requirements at once (`isPhaseSpec`,
`gsd-core/bin/lib/planning-workspace.cjs`), so an interrupted run would leave an
unapproved draft acting as approved.

Besides the SPEC sections the draft has:

- **The rules this feature touches**: every existing rule in the code or in an
  earlier decision that depends on something the feature removes or changes,
  and what happens to each. (In the test this table is where the late gaps
  showed up.)
- **Rule trace**: each rule that matters → one concrete example with names and
  numbers → the check a tester would do.
- **Guesses**: one per OWNER unknown — the answer the agent recommends, marked
  as a guess, with what it rests on. A guess is never written as a fact.
- **Decisions only the owner can make**: at most 10. Only where a wrong guess
  would cost money, break a legal duty or change what a user sees, AND the
  evidence does not settle it. Each: the question in plain words, 2–3 options,
  the recommended one and why, one line on what happens the other way, and who
  else must agree (a funder, a lawyer).
- **Needs a real expert**: the legal, medical and money points where the
  sources are thin, and who to ask.

### 5. `gap-review` — a second reviewer, before the user reads anything

```sh
gsdt-domain review <N>
```

Runs the repo's `review_provider` (the same setting as the plan review; Codex
by default) once, read-only, in the phase worktree, with the reviewer's brief
(the text lives in `src/domain-text.ts`; `--print-brief` shows it) and writes
`<P>-GAP-REVIEW.md` with `draft: <hash of the draft it read>`.

The brief:

- **It did not write the draft and must not inherit its conclusions.** It gets
  the draft and the evidence (the ticket, the knowledge base, the sources, the
  code) — not the briefing. In a heavy field it does its own study first and
  writes its own list of what complete requirements must cover, then compares.
- **It walks a fixed list, line by line**, and writes "checked — found …" or
  "checked — nothing missing" for each. "No gaps" never means "did not look":
  1. every kind of user;
  2. every state (new, changed, partly used, used up, expired, cancelled, reversed, ended, renewed);
  3. wrong, late, twice (two people at once, retries, stale screens);
  4. money (prices, limits, shares, holds, releases, rounding, year ends);
  5. permissions and privacy (who may open what, by which key; can a key be guessed; what an outsider sees);
  6. messages, letters, notifications;
  7. reports and audit;
  8. clashes with existing rules — every rule that depends on something the feature removes or changes; **and whether a recommendation in the draft contradicts a decision the owner already made**;
  9. automatic decisions (thresholds, ceilings, auto-approve and auto-refuse paths);
  10. laws and field rules.
- **Every finding names its source**: a file and line, a decision id, a quote,
  a source file, or a worked example with numbers that breaks the draft. No
  source = labelled `OPINION`.
- **It says "I don't know"** where it cannot know, and who could answer.

`gapReviewProblem` (next to `reviewsProblem` in `src/common.ts`) decides whether
a review counts: the file is not empty, all ten lines are answered, its `draft:`
hash is the draft's, and it does not carry a usage-limit message. **A reviewer
that hit its usage limit exits 0 with an empty answer** (seen in the test with
Codex) — that is never a pass.

When the reviewer cannot run (usage limit, not installed), the step says so and
offers the fallback: a fresh helper of the working agent that has not seen the
draft's making, recorded as `reviewer: <agent> (fallback: <why>)`. See "Open".

Then the writer **checks each finding against its source** — real, partly real
or wrong, never accepted on trust — fixes the draft, and turns what it cannot
fix into an owner decision or a "needs a real expert" line.

The gap review runs on every phase that has a draft, `light` ones too. It is
skipped only when the study is skipped.

### 6. `approve` — the user's yes

The agent writes `<P>-REQS-SHEET.md`, the only thing the user reads. Short,
plain words, no code names:

1. **The story**: one walk-through per kind of user, numbered steps, one
   concrete example with names and numbers. A wrong step must be easy to spot.
2. **What changed from the ticket.**
3. **The guesses that matter** (not all of them).
4. **Your decisions**: numbered, 2–3 lettered options, the recommended one, one
   line on what happens the other way, who else must agree.
5. **Checked and closed**: what the reviewer found that is now fixed.
6. **Needs a real expert.**

High-impact unknowns are settled before the user is asked for a blanket yes.
The filled ten-line list stays in `<P>-GAP-REVIEW.md`; it is not shown to him.

After his answers the agent updates the draft, then:

```sh
gsdt-domain approve <N>
```

- Refuses when the draft has no counting gap review, or the review is for an
  older draft.
- Writes `<P>-SPEC.md` (that exact draft) and `<P>-SPEC-APPROVAL.md`
  (`spec: <sha256 of the SPEC>`, the date) — the same idea as
  `<P>-UI-APPROVAL.md` naming its capture.
- It never asks the user itself: the agent asks first, as with
  `gsdt-ui approve`.

Until a PLAN exists, a `<P>-SPEC.md` whose hash is not the approved one reopens
the step (the agent shows what changed and asks again).

Discuss then starts. The flow skill's `discuss` row already says "first read
`<P>-TICKET.md`"; it now also names `<P>-BRIEFING.md` and `<P>-SPEC.md`.
gsd-core's discuss picks the SPEC up by itself as locked requirements and only
asks what is left. If discuss changes a rule, the SPEC and its checks change
together.

### 7. `keep` — save what was learned

After `<P>-CONTEXT.md` exists, for a phase that has a briefing: the agent
writes `<P>-DOMAIN.md` in the phase folder — the lasting facts this phase adds
or changes (same line format), and any new source the user named. First it
reads the base's current knowledge base and reuses the key of a fact that is
already there. A deliberate "nothing to keep" is written down too.

It is its own checked step, not a "then" line on discuss: a `then=` text
disappears once CONTEXT.md exists, so a skipped save would never be asked again.

**A phase never writes `.planning/domain/` itself.** At finish, after the merge
and beside `gsdt-planning-repair`, one writer folds the phase files into the
topic files (`domainFold`: idempotent, by key; it also picks up phases merged
through a PR). The planning merge driver covers only ROADMAP.md and STATE.md,
so this is the only safe writer.

**Clash** = the same key with a different fact. Two checks: the `keep` step
compares against the base before it writes (an agent is running); the fold
catches two phases that wrote the same key differently (mechanical). A clash
**warns and never blocks the finish**: both facts become `disputed` and are
hidden from later phases until the user picks one. `gsdt-list`, `gsdt-doctor`
and the finish line show it.

### 8. The pieces in the code

- **`src/domain.ts`** — the one definition, like `src/ui.ts`: `domainOn`
  (seeded and not `study = off`), `domainFacts` (the parser), `domainSources`
  (with the main-checkout fallback), `domainGate` (THE answer to "which of
  study / draft / gap-review / approve / keep is open" — `gsdt-flow-next`, the
  guard, `gsdt-list` and doctor ask it and never re-derive it), `domainFold`,
  `gapReviewProblem` (in `src/common.ts`).
- **`src/domain-text.ts`** — the reviewer's brief and the rules line.
- **`src/commands/domain.ts`** + `bin/gsdt-domain` + the `package.json` `bin`
  entry (the 26th): `seed`, `status [--json]`, `sources`, `review <N>
  [--print-brief]`, `approve <N>`, `fold`.
- **`src/provider.ts`** — a one-shot, read-only run of a reviewer (argv array,
  prompt on stdin, answer to a file): `codex` and `claude` first.
- **`src/commands/flow-next.ts`** — the five steps, between `ticket` and
  `discuss` (and `keep` after `discuss`), only with `domainOn`.
- **`src/guard.ts`** — with `flow = strict`: `/gsd-discuss-phase` and
  `/gsd-plan-phase` are refused while a draft waits for its gap review or its
  approval. A missing briefing or draft blocks nothing.
- **`src/commands/wt-finish.ts`** — the fold, and the clash warning.
- **`src/rules-text.ts`** — one paragraph, printed only in a seeded repo: read
  `.planning/domain/INDEX.md` before a product choice; a disputed fact is not a
  fact.
- **Doctor** — notes: not seeded; disputed facts; an INDEX that grew too big; a
  draft waiting for approval (with T040). A doctor change means new p5-doctor
  goldens.
- **`skills/gsdt-domain/SKILL.md`** — the know-how. Provider-neutral.
- **`skills/gsdt-flow/SKILL.md`** — rows for the new steps; the `discuss` row.
- Docs: README, `docs/features.md`, `docs/command-order.html`,
  `docs/architecture.md`, `docs/providers.md` (`study`), CLAUDE.md, CHANGELOG.

### 9. Tests

- `tests/ts/`: the fact parser and `domainGate` against goldens; the fold
  (idempotent; same key twice → both `disputed`); `gapReviewProblem` (empty
  file, usage-limit text, a missing list line, an older draft hash).
- `tests/node/flow-next.test.ts`: each step in order; nothing when not seeded;
  nothing for a phase with a CONTEXT.md, a discuss checkpoint or a PLAN;
  `study = off`; a `level: skip` briefing.
- **Stopped half-way**: a draft and no approval → the step is `approve`, there
  is no `<P>-SPEC.md`, and with `flow = strict` the guard refuses discuss. A
  SPEC edited after approval reopens the step.
- **Two phases at once**: both write the same key with different text → after
  both finishes the two facts are `disputed`, both finishes exit 0 and print
  the warning, the remote base has both.
- `tests/node/commands.test.ts`: the new command, the bin lint; `seed` refuses
  an uncommitted `.planning/`.
- `tests/node/providers.test.ts`: the rules line only in a seeded repo.

## The test (2026-12-06)

One real, finished phase of a product repo that uses the toolkit: an insurance
approval that names no provider, "open-network approvals". A heavy field:
medical, money, personal data. It was a hard case to beat: its real discussion
had already been run with research on every area at the owner's request, and it
still met four business gaps late, at code review and at user testing.

How it ran: the project as it was the day before its discussion, in a scratch
folder (no later files, no git). A fresh helper did study → draft blind; a
second fresh helper reviewed blind; the answer key was the phase's real
CONTEXT.md, its discussion log, its review and its UAT.

**What the draft got, before any discussion**

| The real phase found late | Found by | In the blind draft |
|---|---|---|
| Auto-approve ceilings need a price; open requests always wait for a person | user testing, still open | yes — raised as an owner decision |
| A plan rule that depends on the branch (hospital outpatient, prevented governorates) must be re-checked per branch at the counter, and those branches left out of the reserve | code review + the plan review | yes — in the "rules this feature touches" table |
| The key that opens an approval across desks must not be guessable; attempts limited | code review | yes in substance — code plus a second factor, a limit on tries |
| No room left at approval must be an outcome, not an error | user testing, still open | yes — the request waits with a reason |

Against the 11 areas the owner really decided: about 7 were right in the draft,
3 were put to him as a decision with a recommendation he in fact chose against,
1 was missed (how the desk finds the approval: he said "the desk searches for
the member, not the approval"). The sheet's story is there to let him catch
exactly that kind of miss.

One point the real discussion first got wrong (how much to reserve) the draft
got right, from the reference screens.

**What the reviewer added**: 18 findings, every one with a source or a worked
example, one labelled opinion, one or two arguable. Among them: the "second
factor" was printed on the same letter as the code; the first use released the
whole reserve; a recommendation that locked a course to the first provider
broke on a two-service request and contradicted an earlier decision; the
code would travel in a URL, which an earlier decision forbids — the real phase
later had to fix exactly that in its logs.

**Back with the writer**: it checked the 24 points (18 findings and 6 "wrong
on the facts" notes) against their sources: 19 real, 5 partly real, none wrong.
It fixed the draft and wrote the owner's sheet: about 860 words, three short
stories, 10 decisions. Two things to watch when this is built: a writer that
finds no reviewer finding wrong may be too agreeable, and the review grew the
scope (26 → 28 requirements, 8 → 10 decisions). The sheet's "what changed from
the ticket" is what keeps that visible to the owner.

**What we learned and changed in this plan**

- The named source did the work; the open web did little. In a narrow field
  most web lookups came back "not found", honestly. Sources first is right.
- The web helpers could not give word-for-word quotes: the fetch tool hands back
  a summary. They said so. So a web quote is "as reported", and a web find stays
  `not-confirmed`.
- The reference screens were in a git-ignored folder → the main-checkout
  fallback for sources (§1).
- The project already kept domain files by hand → the seed points at them (§1).
- 49 owner-only unknowns became 8 decisions. The cap of 10 holds.
- "Does a recommendation contradict an earlier decision?" and "automatic
  decisions" joined the reviewer's list: both produced real findings.
- Codex hit its usage limit and returned an empty answer with exit 0 →
  `gapReviewProblem`, and the fallback reviewer (§5).

**Cost of this one `full` phase** (helper totals as the harness reported them):
the writer about 630k tokens over three turns and 25 minutes (study 283k, draft
145k, fixes and sheet 206k), the reviewer about 260k and 7 minutes (both Opus),
four web lookups about 340k on Haiku in about a minute each. A whole phase runs
in the tens of millions, so this is a small add — measured once, on one phase.

**Not tested**: a live discuss with the SPEC in place (it needs the user); the
`light` and `targeted` levels; the seed; Codex as the reviewer (it was at its
limit — re-run pending); the stopped-half-way and two-phases-at-once cases,
which need the built code and are tests in §9.

## Decisions (agreed with the owner, 2026-12-06)

- The study runs on every phase of a seeded repo, by need; the agent picks the
  level by the rule and says it; the user overrides with a word. No question
  per phase.
- A cheap model does the lookups, a stronger one judges and writes. Gemini is
  not used for the study; it can be the reviewer through `review_provider = agy`.
- The draft is the toolkit's own, in gsd-core's SPEC format; never
  `/gsd-spec-phase --auto`.
- The gap review runs on every phase that has a draft, with the repo's
  `review_provider`. It gets the evidence, not the writer's conclusions; its own
  study only in a heavy field.
- The knowledge base is `.planning/domain/`, with named sources; another
  project's knowledge base may be a source, read only.
- A clash warns and marks both facts disputed; it never blocks the finish.
- A project switches on when it is seeded. Old phases are left alone. A missing
  briefing or draft blocks nothing.
- The name is `gsdt-domain`.
- A Fable session wrote this plan and the skill text; an Opus session builds
  the code from it.

## Open

- **The fallback reviewer.** When `review_provider` cannot run, fall back to a
  fresh helper of the working agent at once (the test's reviewer was exactly
  that, and it was good), or wait for the limit to reset (`gsdt-codex-wait`)?
  Recommended: fall back at once, and say so in the review file.

## Not built

- A check of the knowledge base against the code ("is this fact still true").
- Tidying a knowledge base that grew too big (doctor only notes it).
- Sharing a knowledge base between projects beyond "a source, read only".
- A reviewer run for `agy` and `custom` (they use the fallback until then).

## Build order (one phase, in groups)

1. `src/domain.ts` (facts, sources, gate, fold) + `gapReviewProblem` + their tests.
2. `gsdt-domain`: `status`, `sources`, `fold`, `approve`, then `review` (the
   one-shot reviewer run), then `seed`.
3. `gsdt-flow-next` steps, the guard rule, the flow skill rows.
4. The skill, the rules line, doctor, `gsdt-list` / `gsdt-repos`.
5. The fold in the finish path + the two-phases test.
6. Docs and CHANGELOG.

Then by hand, in a project folder: seed one real project, run one new phase
through the whole order, and compare with this plan's test.
