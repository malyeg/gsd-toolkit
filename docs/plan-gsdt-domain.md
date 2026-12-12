# Plan: Claude as the business analyst (`gsdt-domain`)

Status: agreed 2026-12-06 (shape), tested by hand the same day on one real
phase (see "The test"), then reviewed by Codex against the code (see "The plan
review"). Not built. Branch `gsdt-domain`.

Since 0.19.0 the work is two commands: `gsdt-domain` keeps the knowledge base
(`seed`, `status`, `sources`, `facts`, `skill`, `fold`, `resolve`), and
`gsdt-reqs` holds a phase's requirements (`review`, `approve`). The text below
uses the new names; the history sections at the end keep the names of their
day. No file name, step name or `.gsd.conf` key changed.

## The problem

Most projects that use the toolkit have no business analyst. Nobody hands over
the detailed requirements of a feature: who uses it, the rules, the odd cases,
what is left out, how we know it is done.

Today the flow goes `ticket` → `discuss` → `plan`. Three things are missing:

1. **Discuss asks cold.** By default gsd-core's research runs at plan time,
   after the questions were asked (its advisor research needs a user profile
   that is off here). Discuss reads a fixed set (PROJECT.md, REQUIREMENTS.md,
   STATE.md, earlier CONTEXT.md files or the decisions index, spike and sketch
   findings, matching todos, two or three `.planning/codebase/` maps from a
   fixed table, a `<P>-SPEC.md` when there is one). It has no way to find a
   knowledge base of the field.
2. **Nobody writes the requirements.** Discuss is about HOW to build. gsd-core
   has `/gsd-spec-phase` for WHAT, the flow never runs it, and it works by
   asking the user — who is the one without the answers.
3. **Nothing is kept.** What one phase learns about the field is gone for the
   next. In the projects looked at, nobody uses gsd-core's LEARNINGS files, and
   `.planning/research/` is written at project start and then left.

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
`gsdt-domain` (the command: worktree, checks, the reviewer run, the approval,
the fold) and the `gsdt-domain` skill (the know-how: seed, study, draft,
review, keep).

### 1. The knowledge base: `.planning/domain/`

A folder the toolkit owns. Not `.planning/research/` (gsd-core rewrites it at a
new milestone) and not `.planning/codebase/` (discuss ignores extra files
there). No project skill: that would be Claude-only.

```
.planning/domain/
  INDEX.md      one line per topic; pointers to knowledge files the project already has; under ~2 KB
  SOURCES.md    the trusted sources the user named
  <topic>.md    one small file per topic: its facts
  FOLDED        the phase files already folded in (written by the fold only)
```

**A fact** is one line:

```
- [<kind>·<state>] <key> — <the fact, one plain sentence> (<source>, <YYYY-MM-DD>[; verify: <who>][; replaces: <what>][; from: <project>])
```

```
- [decision·confirmed] approval.reserve-size — An open approval holds the highest network price. (19.2-CONTEXT D-16, 2026-09-15)
- [rule·not-confirmed] pdpl.health-data-sensitive — Health data is sensitive data. (legal500.com/…, 2026-12-06; verify: a data-protection lawyer)
```

The grammar, for the one parser (`domainFacts` in `src/domain.ts`; nothing else
may re-parse the format):

- The line starts with `- [`. Any other line is prose and is ignored.
- **kind**: `decision` (the owner's call), `rule` (a law or a rule of the
  field), `product` (how a named product behaves), `code` (what the code does
  today). **state**: `confirmed`, `not-confirmed`, `disputed`, `replaced`.
  Between them: `·` (U+00B7), nothing else.
- **key**: lower case, `a-z 0-9 -`, segments joined by `.`, at least two
  segments (`^[a-z0-9]+(-[a-z0-9]+)*(\.[a-z0-9]+(-[a-z0-9]+)*)+$`). The first
  segment is the **topic**: the fact lives in `<topic>.md`. A topic may not be
  `index`, `sources` or `folded`.
- After the key: ` — ` (space, em dash U+2014, space), then the fact.
- The line ends with one `( … )` group: the last ` (` whose `)` closes the
  line. Inside, parts are split on `; `. The first part is the source and the
  date: the date is what follows the last `, ` and must be `YYYY-MM-DD` (a
  source may hold commas). The other parts are `verify: …`, `replaces: …`,
  `from: …`, each at most once, in any order.
- A line that starts with `- [` and does not fit is **malformed**: it is never
  guessed at. It is reported (`file:line`) by `gsdt-domain status`, keeps the
  `keep` step open in a phase, and is skipped (and reported) by the fold.
- Tests carry valid and invalid examples of each rule.

**Who can confirm what** — one rule, by kind:

| kind | becomes `confirmed` when |
|---|---|
| `decision` | the owner said yes (an approved SPEC, a discuss CONTEXT decision) |
| `code` | it names the file and line it was read from |
| `rule`, `product` | a source in `SOURCES.md` says it, or a named person verified it. The owner's yes alone does not. A web find, and a fact from another project, stay `not-confirmed` until then |

What the owner chooses to do about a rule is its own `decision` fact.
`disputed` and `replaced` facts are left out of what a phase reads by default.

**Sources (`SOURCES.md`).** One line each: a path or a URL, and what it is for.

```
- docs/seha-docs/ — screens and letters of the product we follow (parity source)
- https://fra.gov.eg/ — the regulator
- ~/projects/other/app/.planning/domain/ — the knowledge base of a project in the same field
```

- Sources are read before any open web search.
- How a source is found (`domainSources`): `http(s)://…` is a URL; `~/…` is
  under the home folder; `/…` is taken as is; anything else is relative: the
  worktree first, then the main checkout (`findMain`). The second matters: **a
  source may be git-ignored** (the test project keeps its reference screens in
  an ignored `docs/`), and a phase worktree does not have ignored files.
- `gsdt-domain sources` prints each source with its kind, its resolved absolute
  path and `exists` or `missing here`. "Missing here" is not an error: another
  clone may not have an ignored folder.
- Another project's `.planning/domain/` is read only, never changed. A fact
  taken from it carries `from: <project>` and follows the table above.
- Only short dated notes are kept. A source is never copied into the repo.

**It adopts what the project already has.** The test project already kept
`DOMAIN-PRIMER.md`, `GLOSSARY.md` and `SCOPE-DECISIONS.md` by hand. The seed
does not copy such files into topic files: `INDEX.md` points at them, and they
are read as they are.

### 2. The seed: once per project, never inside a phase

Two phases that run at once would both see "no knowledge base" and both build
one. So the first fill is its own job:

```sh
gsdt-domain seed            # in the main checkout
gsdt-domain seed --resume   # open a session in a seed that is already in flight
```

Under the checkout lock it refuses when:

- `.planning/` is not on the base branch's commit (the same test as
  `gsdt-batch`: `git ls-tree -d <base> -- .planning`);
- `.planning/domain/INDEX.md` is already on the base ("already seeded: new
  facts come in through phases");
- a `batch-*-domain-seed` branch exists (it prints the worktree and
  `--resume`). One seed at a time: `gsdt-wt-new` would otherwise reuse a
  same-day worktree for a second launch, or make a second branch the next day.

Then it makes a batch worktree (`gsdt-wt-new --batch`, branch
`batch-<date>-domain-seed`) and opens a session there. No new worktree kind;
`gsdt-finish` lands it like any batch. If two clones seeded at once, the second
landing meets an ordinary merge conflict on `INDEX.md` and is resolved by hand.

- The launch prompt is its own kind in `providerPrompt` (`domain-seed`), not
  the batch one: Claude `/gsdt-domain seed`; Codex "Use the gsdt-domain skill,
  part seed, …"; `custom` has no skill folder, so its prompt names the file
  that `gsdt-domain skill` prints (the packaged `skills/gsdt-domain/SKILL.md`).
  Without a TTY it prints the launch command, as `gsdt-batch` does.
- The session fills `.planning/domain/` from what exists:
  1. the decisions agreed in past phases (`*-CONTEXT.md`), as
     `decision·confirmed` with the phase as the source;
  2. knowledge files the project already keeps (pointed at from `INDEX.md`);
  3. `.planning/research/`, `PROJECT.md`, `docs/`;
  4. the sources the user names during the seed;
  5. the web, only for what is still missing and matters.
- It ends with a short summary for the user: the topics, the number of facts by
  kind, what it was unsure about. The user looks once, then `gsdt-finish`.
  (Since 2026-12-07 `gsdt-init` runs the seed after the plan, a clean seed
  lands itself, and it ends with a report on the roadmap: see "The seed runs
  by itself" below.)

**A project switches on when it is seeded.** Two tests, both in `src/domain.ts`:

- `domainSeeded(main)` — `INDEX.md` is on the base branch (read from
  `refs/remotes/origin/<base>`, else `refs/heads/<base>`, as `uiExempt` reads
  the base). A dirty or uncommitted `INDEX.md` in the main checkout does not
  count. Doctor, `gsdt-repos` and `gsdt-rules` ask this.
- `domainOn(checkout)` — `HEAD:.planning/domain/INDEX.md` exists in that
  checkout, and the MAIN checkout's `.gsd.conf` does not say `study = off`
  (policy is read from main, as the guard reads `flow`). The flow steps ask
  this. So a worktree branched **before** the seed is not on: it has no
  knowledge base to read, and old phases are left alone.

A phase reads the knowledge base as its own worktree has it (the state at
branching). `gsdt-domain facts --base` prints the base's current facts; the
`keep` step uses it.

### 3. The steps: one table

`domainGate(checkout, phaseDir, P)` in `src/domain.ts` is THE answer to "which
domain step is open". `gsdt-flow-next`, the guard, the finish gates,
`gsdt-list` (through `flowNext`) and doctor ask it and never re-derive it.

The files of a phase:

| File | Written by | Holds |
|---|---|---|
| `<P>-BRIEFING.md` | the agent (study) | first lines `level: light\|targeted\|full\|skip` (+ `reason:` for a skip); `## The ask`; the rest |
| `<P>-REQS-DRAFT.md` | the agent (draft) | the requirements, before the yes |
| `<P>-GAP-REVIEW.md` | `gsdt-reqs review` | header, the ten checklist lines, the findings; on a `full` phase a second review under it; then the writer's `## Answers` |
| `<P>-REQS-SHEET.md` | the agent (approve) | what the owner reads; then `## Your answers` |
| `<P>-SPEC-APPROVAL.md` | `gsdt-reqs approve` | `spec:`, `sheet:`, `review:` hashes, `date:` |
| `<P>-SPEC.md` | `gsdt-reqs approve` | the approved requirements (the draft, renamed) |
| `<P>-DOMAIN.md` | the agent (keep) | the facts to keep, or `nothing: <why>` |

The gate, first match wins. "Discuss started" = a `<P>-CONTEXT.md`, a
`<P>-DISCUSS-CHECKPOINT.json` or a PLAN exists. "Own SPEC" = a plain `*-SPEC.md`
in the phase folder with no `<P>-SPEC-APPROVAL.md` and no draft (the user ran
`/gsd-spec-phase` himself).

| # | State | Step |
|---|---|---|
| 0 | not `domainOn` | none |
| 1 | no briefing, discuss started | none (the phase does not take part; never pulled back) |
| 2 | no briefing | `study` |
| 3 | briefing says `level: skip` | none, for good (no draft, no keep) |
| 4 | approval file and draft, no SPEC | `approve` (the publish was cut short: run `gsdt-reqs approve <N>` again) |
| 5 | SPEC and approval file, the SPEC's hash differs, no PLAN yet | `approve` (reopened: show what changed, ask again) — even when CONTEXT.md exists |
| 6 | a PLAN exists | go to row 11 |
| 7 | SPEC with a matching approval, or an own SPEC | go to row 11 |
| 8 | no draft, no CONTEXT.md | `draft` |
| 9 | draft; no review, or `gapReviewProblem` says it does not count, or the briefing says `level: full` and the review has no `second:` line, or a finding has no answer line | `gap-review` |
| 10 | draft, a counting review (with its `second:` line on a `full` phase), every finding answered | `approve` |
| 11 | CONTEXT.md, and no `<P>-DOMAIN.md` (or it has a malformed line, or it is git-ignored) | `keep` |
| 12 | otherwise | none |

- Rows 4–10 come before `discuss` in the flow; row 11 comes right after it.
- Row 8 with a CONTEXT.md and no draft (the user started discuss directly after
  a study): no draft step; it falls to row 11.
- A file that is git-ignored (`git check-ignore`) does not close its step: it
  would be lost when the worktree is removed. The step's note says so.
- `--all` (the preview) prints every domain step that is still to come for this
  phase, in order, by the same table.
- `gsdt-flow-next` still needs the phase folder (its existing rule; a claim
  makes it with a `.gitkeep`). The table is tested from a real fresh claim, not
  only from a hand-made folder.

What each step prints (`emit`):

| step | `run=` | `then=` / `stop=` / `note=` |
|---|---|---|
| `study` | — | note: the gsdt-domain skill, part study → `<P>-BRIEFING.md`; then: commit it |
| `draft` | — | note: part draft → `<P>-REQS-DRAFT.md`; then: commit it |
| `gap-review` | `gsdt-reqs review <N>` (not printed once a review counts) | note, on a `full` phase with no `second:` line: a second review by a fresh helper, handed in with `--from <file> --second`; then: check each finding, fix the draft, write `## Answers`, commit |
| `approve` | — | stop: show `<P>-REQS-SHEET.md` to the user and wait for the yes; then `gsdt-reqs approve <N>` and commit |
| `keep` | — | note: part keep → `<P>-DOMAIN.md`; then: commit it |

Each note starts (after the why) by saying to load the whole gsdt-domain
skill first, before any work of the step; with no skill mechanism, read the
whole file (`gsdt-domain skill` prints its path).

**Every step ends in a commit** of what it wrote. A hand-off to another
provider, or a session that stopped, then finds everything in the phase folder
and nothing in a chat history. With no approval file, the next session shows
the sheet again and asks again: a yes is never taken from memory.

### 4. `study` — the step before everything

The agent (the skill's `study` part):

1. **Always, no web.** Reads the ask, the knowledge base, the sources list, the
   earlier decisions the feature touches, and the code it will touch. Writes
   down how the job is done **today** (workarounds, handoffs) and what outcome
   would justify the change.

   **The ask** is `<P>-TICKET.md` when there is one. With no tracker it is what
   the user pasted or said (the `gsdt-idea` brief) and the ROADMAP row. The
   briefing keeps it word for word under `## The ask`, so a later session has
   it. A bare title is not enough: the agent asks once for two or three lines.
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
7. **Writes `<P>-BRIEFING.md`**: `level:` on the first lines, the ask, the
   as-is flow, the existing rules touched, the facts (each with its kind and
   source), the unknown list. A deliberate skip is written too (`level: skip`
   and `reason:`), never just "no file".

It runs alone and shows a short "what I learned". The user changes the level
with a word: "study this fully", "light", "skip".

A missing briefing never blocks the guard or the finish.

**One way around it, on purpose.** `gsdt-start --no-flow` and
`start_mode = discuss` open discuss directly. In a seeded repo `gsdt-start`
then prints one line ("this repo has a knowledge base: `/gsdt-flow <N>` would
study first") and does what was asked.

### 5. `draft` — the requirements, written by the agent

`/gsd-spec-phase --auto` is **not** used: it has no briefing input, it skips its
interview when the roadmap already looks clear, and with a spec present it
reuses it unchanged. The skill's `draft` part writes the draft itself, in
gsd-core's SPEC format (`templates/spec.md`), so discuss and the planner read
the result as they read any spec.

The draft is `<P>-REQS-DRAFT.md`. **It must never be named `<P>-SPEC.md`**:
gsd-core treats any file ending in `-SPEC.md` (other than `-AI-SPEC.md` and
`-UI-SPEC.md`) as locked requirements at once (`isPhaseSpecFile`,
`gsd-core/bin/lib/planning-workspace.cjs`; of several it takes the first by
name), so an interrupted run would leave an unapproved draft acting as
approved.

**The format the planner reads**, not only the headings:

- `## Requirements`: numbered, `1. **Label**: statement`, each with `Current:`,
  `Target:`, `Acceptance:` lines.
- `## Acceptance Criteria`: `- [ ]` lines that are pass or fail.
- `## Edge Coverage` and `## Prohibitions (must-NOT)`: the upstream tables, with
  their columns and their status words (`✅ covered`, `⛔ dismissed`,
  `🧪 backstop`, `⚠ UNRESOLVED`; `resolved`, `dismissed`, `⚠ UNRESOLVED` with
  `test` or `judgment`). gsd-core counts any table row as "supplied" and then
  drops its own fallback, so a table that is not in this form is worse than
  none: a section with nothing valid to say is **left out**.
- No Ambiguity Report, no Interview Log.

Besides the SPEC sections the draft has:

- **The rules this feature touches**: every existing rule in the code or in an
  earlier decision that depends on something the feature removes or changes,
  and what happens to each. (In the test this table is where the late gaps
  showed up.)
- **Rule trace**: each rule that matters → one concrete example with names and
  numbers → the check a tester would do. Each example carries an id (§5b).
- **Guesses**: one per OWNER unknown — the answer the agent recommends, marked
  as a guess, with what it rests on. A guess is never written as a fact.
- **Decisions only the owner can make**: at most 10. Only where a wrong guess
  would cost money, break a legal duty or change what a user sees, AND the
  evidence does not settle it. Each: the question in plain words, 2–3 options,
  the recommended one and why, one line on what happens the other way, and who
  else must agree (a funder, a lawyer).
- **Needs a real expert**: the legal, medical and money points where the
  sources are thin, and who to ask.

### 5b. Worked examples carried to the plan and the tests (2026-12-12)

The owner picks "refund the deposit"; the SPEC says so with an example; the
plan and the tests can still build "keep the deposit". So each worked example
is a thread from the SPEC to the plan to a test:

- **The line.** `- EX-<n>: <the example, names and numbers> — not: <the
  rejected outcome>`, a list item (also read: `**EX-<n>**`, and a table row
  whose first cell is `EX-<n>`). Unique in the phase, never renumbered once the
  sheet was shown. An example that pins one of the owner's decisions (a
  non-default answer on the sheet, or any choice only he could make) names the
  rejected outcome after `— not:`, so a test can tell the two apart. The fact
  parser reads only `- [` lines, so it ignores these; gsd-core reads the SPEC
  as plain text.
- **The one answer.** `specExamples(text)` (the ids, in order; a repeat counts
  once) and `exampleCoverage(checkout, pd, P)` in `src/domain.ts`: per id, the
  plans that name it (anywhere in a `*-PLAN.md` of the phase, frontmatter
  included), the files that name it outside `.planning/` (`git grep
  --untracked`: tracked, or untracked and not ignored), and a `<P>-VALIDATION.md`
  line that names it (checked by hand; the line says who). The id is a whole
  word: `EX-1` never matches `EX-10`, `EX-1a` or `TEX-1`. A SPEC with no id —
  every phase from before — gives an empty list: nothing below applies.
- **`gsdt-reqs examples [<N>]`** (read-only, in the phase worktree): one line
  per example with `plan:` and `test:`; exit 0 when every example has a plan
  and, once a plan has a SUMMARY, a test; 1 when one is missing.
- **The flow says it** (words): the `plan` note names the examples; the
  `replan` and `execute` notes start with the ones no plan names; the
  `validate` and `done` notes start with the ones no test names.
- **One gate, strict only, plan side only.** With `flow = strict` the guard
  refuses `/gsd-execute-phase` while an example has no plan — never once a plan
  has a SUMMARY (a phase that is building is never pulled back), never with
  `--gaps-only`. The test side stays words: tests may live anywhere and a wrong
  grep must not block a finish. `flowFinishGate` and doctor do not read the
  examples.

### 6. `gap-review` — a second reviewer, before the user reads anything

```sh
gsdt-reqs review <N>                      # run the repo's reviewer
gsdt-reqs review <N> --print-brief        # the reviewer's brief, as text
gsdt-reqs review <N> --from <file> --reviewer "<who> (fallback: <why>)"   # hand in a review made another way
gsdt-reqs review <N> --from <file> --second --reviewer "<who>"            # a `full` phase: add the second review
gsdt-reqs review <N> --no-second "<who: words>"                           # a `full` phase: no second, on the user's word
```

Only in the `phase-<N>-*` worktree, and only with a draft.

**The run.** One shot, read-only, in the phase worktree, with the repo's
`review_provider` (the same setting as the plan review; Codex by default). The
prompt is the brief (`src/domain-text.ts`) and goes in on stdin; the argv is an
array through `src/spawn.ts`. In this build a run exists for `codex` and
`claude`. For Codex the line used in the test was
`codex exec -s read-only -C <worktree> -o <answer file> -`; the builder checks
both CLIs' own help and gsd-core's `workflows/review.md` for the current flags.

The command:

1. hashes the draft (sha256 of its text with `\r\n` read as `\n`);
2. has the answer written to a temp file **outside** the phase folder;
3. checks it (`gapReviewProblem`) and checks the draft did not change meanwhile;
4. only then publishes `<P>-GAP-REVIEW.md`, with this header on top:
   `draft: <hash>`, `reviewer: <name>`, `date: <YYYY-MM-DD>`.

Exit 0 = published and it counts. Exit 1 = wrong place or no draft. **Exit 3 =
the reviewer could not run or its answer does not count**; one line says why
(`reason=usage-limit | not-installed | no-run-for-provider | empty | incomplete
| draft-changed`) and nothing is published. A review file that is already there
is left as it is.

**The brief:**

- **It did not write the draft and must not inherit its conclusions.** It works
  from the draft and the evidence (the ticket, the knowledge base, the sources,
  the code). It is told not to open the briefing; the command cannot stop a
  reviewer that does. In a heavy field it does its own study first and writes
  its own list of what complete requirements must cover, then compares.
- **It answers a fixed list**, under `## A. Checklist`, as ten lines numbered
  `1.` to `10.`, each `N. checked — found: …` or `N. checked — nothing
  missing`. "No gaps" never means "did not look":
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
- **Findings** go under `## B. Findings`, each with its own heading
  `### G<n> — <high|medium|low> — <one line>`, most serious first.
- **Every finding names its source**: a file and line, a decision id, a quote,
  a source file, or a worked example with numbers that breaks the draft. No
  source = labelled `OPINION`.
- **It says "I don't know"** where it cannot know, and who could answer.

**`gapReviewProblem(text)`** (in `src/common.ts`, next to `reviewsProblem`)
returns why a review does not count, or null. Unlike `reviewsProblem`, a
missing or unreadable file IS a problem. It counts when: it is not empty; it
has a `draft:` line; each number 1–10 appears exactly once in the checklist
with `checked`; it carries no usage-limit message. **A reviewer that hit its
usage limit exits 0 with an empty answer** (seen in the test with Codex) —
that is never a pass.

**When the reviewer cannot run** (exit 3), the phase does not wait. The working
agent starts a fresh helper that has not seen the draft being made, gives it
the brief (`--print-brief`), saves its answer to a file and hands it in with
`--from`; the command checks it the same way and the header says
`reviewer: <agent> (fallback: <why>)`. The test's Claude reviewer was exactly
that. An agent that cannot start a helper leaves the step open and tells the
user: run the command later, or have another session review it and hand it in.
The writer never reviews its own draft.

**Two reviewers on a `full` phase.** In the test two reviewers of one draft
agreed on about half, and each found real gaps the other missed. So when the
briefing says `level: full`, two read the draft: the repo's reviewer (the run
above) and a fresh helper of the working agent that has not seen the draft
being made. `light` and `targeted` phases keep one.

- The helper gets the same brief (`--print-brief`) and does not see the first
  review. The agent may start it while `gsdt-reqs review <N>` runs. It runs
  on the agent's strong model, not on the lookup model: this is judging, not
  searching.
- Both review **the same draft**: the writer does not touch the draft until
  both are in.
- `--from <file> --second` adds the helper's answer to the file the first run
  published. It needs that file to count, checks the answer with the same
  rules, and refuses with exit 3 `reason=draft-changed` when the draft's hash
  is no longer the file's `draft:` line. It writes the header line
  `second: <who>` and puts the answer under a line
  `## Second review — <who>`, before any `## Answers`.
- **One list of findings.** The command renumbers the second review's
  findings to go on after the first's: every `G<n>` in the second answer, in
  headings and in text, becomes `G<n + the first review's count>`. The
  writer then answers one list, `G1` to the last.
- A finding both made is answered once: the later one gets
  `- G<m>: same as G<n>`.
- **No second review** is always said, never silent: the header then has
  `second: none — <why>`. The command writes it by itself when the first review
  is a fallback (`--from` without `--second`: the repo's reviewer could not
  run, and two helpers of one agent are not two different readers). The agent
  writes it with `--no-second "<who said it: their words>"` only on the user's
  word that one is enough. When it cannot start a helper, or the second answer
  came after the draft changed, it gets two reviews of one draft (the draft
  the first review read put back, or both run again on the current draft) or
  asks the user; `gsdt-reqs` never prints a ready-made reason. The sheet then
  tells the owner that one reviewer read the draft, and why.
- `gapReviewProblem` checks both parts: a `second:` line that names a reviewer
  needs a second part with its own ten lines. Whether a `second:` line is
  needed at all is the gate's question (row 9), because it depends on the
  level.
- Measured once, with two different models (Codex and Claude). When the repo's
  reviewer and the working agent are the same model, the gain is not known.
- Cost, on that one phase: about 260k more tokens. Run side by side with the
  first review, it adds little time.

**Back with the writer.** It checks each finding against its source — real,
partly real or wrong, never accepted on trust — fixes the draft, and turns what
it cannot fix into an owner decision or a "needs a real expert" line. It writes
one line per finding under `## Answers` in the review file:
`- G<n>: real | partly | wrong — <what changed, or why it is wrong>` (or
`same as G<m>`). The step closes when every `G<n>` has its line.

**One round of review per draft** (one reviewer, or the two of a `full`
phase). The writer's fixes and the owner's answers come after it, and they do
not need another round: the owner sees them in the sheet
("checked and closed", "what changed"). The `draft:` hash is a record of what
was reviewed, not a lock. The user can always say "review it again".

The gap review runs on every phase that has a draft, `light` ones too. It is
skipped only when the study is skipped.

### 7. `approve` — the user's yes

The agent writes `<P>-REQS-SHEET.md`, the only thing the user reads. Short,
plain words, no code names:

1. **The story**: one walk-through per kind of user, numbered steps, one
   concrete example with names and numbers. A wrong step must be easy to spot.
2. **What changed from the ticket.**
3. **The guesses that matter** (not all of them).
4. **Your decisions**: numbered, 2–3 lettered options, the recommended one, one
   line on what happens the other way, who else must agree.
5. **Checked and closed**: who reviewed (one reviewer or two; if a `full`
   phase had only one, why), and what they found that is now fixed.
6. **Needs a real expert.**

The sheet is one page with one answer line ("1a 2b …" or "all recommended").
That is the stated exception to the flow skill's "one question at a time";
follow-up questions go one at a time again. High-impact unknowns are settled
before the user is asked for a blanket yes. The filled ten-line list stays in
`<P>-GAP-REVIEW.md`; it is not shown to him.

After his answers the agent writes them, in his words and with the date, under
`## Your answers` in the sheet, updates the draft, commits, then:

```sh
gsdt-reqs approve <N>
```

Only in the `phase-<N>-*` worktree. It never asks the user itself: the agent
asks first, as with `gsdt-ui approve`.

**First approval** (a draft, no SPEC). It refuses when the review does not
count, when a `full` phase's review has no `second:` line, or a finding has no
answer; when the phase folder holds another plain
`*-SPEC.md` (gsd-core would pick one by name); when the draft or the sheet is
git-ignored. Then, in this order:

1. write `<P>-SPEC-APPROVAL.md`: `spec: <sha256 of the draft>`,
   `sheet: <sha256 of the sheet>`, `review: <sha256 of the review>`, `date:`;
2. **rename** the draft to `<P>-SPEC.md` — the last write, and one atomic
   rename. The draft is gone after it: the SPEC is the one living file.

A stop between 1 and 2 leaves a draft and an approval file and no SPEC: row 4,
and the same command finishes the job (it rewrites the approval when the draft
changed since). There is never a toolkit-written SPEC without its approval. An
own SPEC is never overwritten: with a plain SPEC and no approval file the
command refuses.

**Later changes** (a SPEC and an approval, no draft). If discuss changes a
rule, the agent changes `<P>-SPEC.md` and its checks together and brings the
discussion's decisions in line with it. Until the first PLAN, a SPEC whose hash
is not the approved one reopens the step (row 5): the agent shows the user what
changed since the approval, asks, and `gsdt-reqs approve <N>` then writes the
new `spec:` hash and a `changed: <date>` line. No new gap review: the change
came from the owner. After the first PLAN the step is never reopened.

All hashes are sha256 of the text with `\r\n` read as `\n`, so a Windows
checkout gives the same answer.

Discuss then starts. The flow skill's `discuss` row already says "first read
`<P>-TICKET.md`"; it now also names `<P>-BRIEFING.md` and `<P>-SPEC.md`.
gsd-core's discuss picks the SPEC up by itself as locked requirements and only
asks what is left.

### 8. `keep` — save what was learned

After `<P>-CONTEXT.md` exists, for a phase that has a briefing: the agent
writes `<P>-DOMAIN.md` in the phase folder — the lasting facts this phase adds
or changes (the one-line format), new sources under `## Sources`, or the single
line `nothing: <why>`.

First it reads the base's current facts (`gsdt-domain facts --base`) and reuses
the key of a fact that is already there. If its fact says something else than
the one there, it asks the user now which holds; the new line then carries
`replaces: <the old source>`.

It is its own checked step, not a "then" line on discuss: a `then=` text
disappears once CONTEXT.md exists, so a skipped save would never be asked again.

**A phase never writes `.planning/domain/` itself.** The planning merge driver
covers only ROADMAP.md and STATE.md, so two worktrees writing one topic file
would conflict. One writer folds the phase files in: `domainFold`.

**The fold** (`gsdt-domain fold`, and the finish):

- It reads every `*-DOMAIN.md` in the checkout's HEAD under
  `.planning/phases/*/` and `.planning/milestones/*-phases/*/` (where
  `/gsd-cleanup` archives them) whose content hash is not yet in
  `.planning/domain/FOLDED` (one line per folded file: `<sha256>  <path>`).
  So it is safe to run twice, and it picks up a phase that reached the base any
  other way.
- Per fact, by key. Two lines make **the same claim** when key and fact text
  are equal after trimming, collapsing spaces, lower-casing and dropping a
  final full stop. `replaced` lines are history and are not matched.

  | In the topic file | Incoming | Result |
  |---|---|---|
  | no line with the key | any | the line is added |
  | the same claim | — | nothing changes; a `confirmed` incoming line replaces a `not-confirmed` one |
  | another claim | has `replaces:` | the old line becomes `replaced`; the new one is added |
  | another claim | no `replaces:` | **a clash**: both become `disputed` |

- A new topic gets its file and one new line in `INDEX.md`; a new source gets
  one line in `SOURCES.md` unless the same path or URL is there. Hand-written
  lines in both are never touched.
- It runs under the checkout lock and commits exactly `.planning/domain/`
  (`git commit … -- .planning/domain`, so anything else the user had staged
  stays staged). It never pushes by itself.
- If a write or the commit fails, it puts `.planning/domain/` back as HEAD has
  it, says `fold failed — run gsdt-domain fold`, and returns: the phase files
  stay on the base, unfolded, for the next fold.

**In the finish** (`gsdt-wt-finish`): the fold runs **after the phase is merged
and pushed**, before the worktree is removed. So it can never hold back a
landing, and the merge of the phase never touches a topic file.

1. fold and commit (nothing to fold = no commit);
2. push the base. If the push is rejected: take the fold commit back (only
   `.planning/domain/` is touched), pull — a fast-forward, since nothing local
   is left — fold again, push again; three tries;
3. still rejected (or a base that takes no direct pushes): take the fold commit
   back and warn. The base stays equal to origin; the next fold picks it up.

`gsdt-finish --pr` opens a PR and merges nothing, so it folds nothing; the fold
runs with the normal `gsdt-finish` after the PR. (A `/gsd-pr-branch` helper
leaves `.planning/phases/` out of the PR, so the phase file reaches the base
only with that finish.)

**A clash warns and never blocks.** The finish that first sees both claims
prints it; `gsdt-list`, `gsdt-doctor` and `gsdt-domain status` show it until it
is settled. Both facts are hidden from later phases meanwhile.

```sh
gsdt-domain resolve <key>            # list the disputed claims, numbered
gsdt-domain resolve <key> --keep 2   # after the user chose
```

In the main checkout, under the lock. The kept line becomes `confirmed` when
its kind is `decision` and `not-confirmed` otherwise (the table in §1); the
others become `replaced`. It commits that topic file only. Because the phase
files are already in `FOLDED`, a later fold does not bring the clash back.

### 9. Who refuses what

One list, shared by `gsdt-flow-next`, the guard, the finish gates and doctor.
Change them together.

| Situation | `gsdt-flow-next` | guard, `flow = strict` | finish (`flowFinishGate`, also `--pr`) | doctor |
|---|---|---|---|---|
| no briefing, no draft | `study` when discuss has not started | allows | allows | — |
| a draft waits (gate = `gap-review` or `approve`) | that step | **refuses** `/gsd-discuss-phase` and `/gsd-plan-phase` | strict: **refuses**; else warns | T040 for a merged phase with a `<P>-REQS-DRAFT.md` |
| `keep` open | `keep` | allows | warns, never refuses | T040 line under strict; a note otherwise |
| disputed facts | — | — | warns | T091 (a warning) |
| a SPEC example (`EX-<n>`) no plan names (§5b) | `plan`, `replan`, `execute` notes | **refuses** `/gsd-execute-phase` until a plan has a SUMMARY | — | — |
| a SPEC example no test names (§5b) | `validate`, `done` notes | — | — | — |

- The guard rule sits beside the existing `flow = strict` rules and keeps their
  exits and exemptions (`flow_since`, `flow_skip`, `--prd`, `GSD_SKIP_GUARD=1`,
  exit 2, nothing outside a set-up repo).
- A batch has no phase: no domain step, no gate.
- `gsdt-reqs review` and `approve` check their own place (the
  `phase-<N>-*` worktree of that phase); `seed` and `resolve` need the main
  checkout on the base; `fold` runs on the base, in the main checkout or a
  batch worktree. `status`, `sources`, `facts`, `skill` run anywhere.

### 10. The pieces in the code

- **`src/domain.ts`** — the one definition, like `src/ui.ts`: `domainSeeded`,
  `domainOn`, `domainFacts` (the parser), `domainSources`, `domainGate`,
  `domainFold`, the hash helper. `gapReviewProblem` is in `src/common.ts`.
- **`src/domain-text.ts`** — the reviewer's brief. Nothing else.
- **`src/commands/domain.ts`** + `bin/gsdt-domain` + the `package.json` `bin`
  entry (the 26th; `package-lock.json` too): the knowledge base —
  `seed [--resume]`, `status [--json]`, `sources`,
  `facts [--base] [--topic <t>]`, `skill`, `fold`, `resolve <key> [--keep <n>]`.
- **`src/commands/reqs.ts`** + `bin/gsdt-reqs` (the 27th, since 0.19.0): a
  phase's requirements — `review <N> [--print-brief | --from <file> [--second]
  --reviewer <who> | --no-second <why>]`, `approve <N>`, `examples [<N>]`
  (§5b). Until 0.18.0 these
  were `gsdt-domain review` / `approve`; those now only print the new command
  line (exit 64). What both commands share (the exit, the error line, the
  place) is `src/domain-cli.ts`.
- **`src/provider.ts`** — the one-shot reviewer run (`codex`, `claude`), and
  the `domain-seed` prompt kind.
- **`src/commands/flow-next.ts`** — the steps, from `domainGate`.
- **`src/guard.ts`**, **`src/common.ts`** (`flowFinishGate`) — §9.
- **`src/commands/wt-finish.ts`** — the fold after the push, the clash line.
- **`src/commands/start.ts`** — the one line for a discuss-mode start (§4).
- **`src/rules-text.ts`** — the ONE home of the rules text: `rulesText` takes a
  second switch, and `rulesFor` passes `domainSeeded` (and `study`). In a
  seeded repo the printed order reads `ticket → study → requirements draft →
  gap review → requirements approval → discuss → keep → …`, "the requirements"
  joins the human decisions, and one paragraph is added: read
  `.planning/domain/INDEX.md` before a product choice; a disputed fact is not a
  fact. The whole output stays well under 10 KB.
- **Doctor** — `study` joins the known `.gsd.conf` keys (today it would be
  T017); a value other than `off` or `on` is a finding. T091 = disputed facts
  (a warning; fix: `gsdt-domain resolve`). Notes: not seeded; an INDEX over
  ~2 KB; malformed fact lines; phase files not folded yet. `--json` gains
  `"domain":{"seeded":…,"on":…,"disputed":…,"unfolded":…}`. T040 as in §9. A
  draft waiting in a live worktree is not doctor's: `gsdt-list` shows the
  phase's step. Doctor stays read-only. A doctor change means new p5-doctor
  goldens.
- **`gsdt-repos`** (`src/doctor-all.ts`) — reads the new `domain` field and
  adds "no knowledge base" or "N disputed" to the row. It changes no mark by
  itself (T091 already makes the row a warning).
- **`gsdt-list`** — the phase's step still comes from `flowNext`; one line
  under the table when the repo has disputed facts.
- **`skills/gsdt-domain/SKILL.md`** — the know-how. Provider-neutral.
- **`skills/gsdt-flow/SKILL.md`** — rows for the five steps; the `discuss` row;
  "the requirements" in the approval gates; the sheet as the stated exception
  to one question at a time.
- Docs: README, `docs/features.md`, `docs/command-order.html`,
  `docs/architecture.md`, `docs/providers.md` (`study`), CLAUDE.md (25 → 26
  commands, the artifact list, the new invariants), CHANGELOG.

### 11. Tests

Never the real home folder: the existing throwaway-home helpers. The reviewer
executables (`codex`, `claude`) and `gh` are stubs on a test PATH.

- `tests/ts/p14-domain*.test.ts` (add `tests/ts/p14-*.test.ts` to a shard in
  `tests/shards.json`, or Windows never runs them):
  - the parser: valid and invalid lines for every grammar rule;
  - `domainGate`: one fixture per row of the table in §3, plus a skip, an own
    SPEC, an ignored file;
  - the fold: twice = no change; the same claim; `replaces`; a clash; a third
    claim; a new topic; a source already listed; a malformed line; a fold after
    `resolve` does not bring the clash back; a failed write puts the folder back;
  - `gapReviewProblem`: no file, empty, usage-limit text, a missing checklist
    number, a number twice, no `draft:` line; a `second:` line that names a
    reviewer with no second part, or with a second part that lacks a number;
    `second: none — <why>` counts.
- `tests/node/domain.test.ts`:
  - `review` with a stub reviewer: its argv, stdin and working directory; exit
    0 and the header; exit 3 for an empty answer with exit 0, for a usage
    limit, for a provider with no run, for a draft changed during the run —
    nothing published each time; `--from` hands a review in;
  - the second review: `--from --second` adds it under the first, renumbers
    its `G<n>` (headings and text) after the first's, and writes `second:`;
    it refuses with no first review, and with `draft-changed` after the draft
    was edited; a fallback first review on a `full` phase gets
    `second: none — …` by itself; `--no-second` writes the line and needs a
    reason;
  - the gate on a `full` phase: one review and no `second:` line →
    `gap-review`; with the line → on to the answers; a `light` phase never
    asks for a second; `approve` refuses a `full` phase without the line;
  - `approve`: the happy path **with** a reviewer finding that changed the
    draft and an owner who picked a non-recommended option; refuses without
    answers; refuses beside an own SPEC or a second plain SPEC; a stop after
    the approval file and before the rename, then a retry; a SPEC edited after
    approval reopens the step and a second `approve` closes it; CRLF text gives
    the same hash;
  - `review` and `approve` refuse outside the phase's own worktree;
  - `seed` refuses: `.planning/` not on the base, already seeded, a seed in
    flight; `--resume`; the launch line without a TTY.
- `tests/node/flow-next.test.ts`: every step in order from a fresh claim; the
  fixture commits `INDEX.md` **on the base before branching** (a file touched
  in the phase worktree proves nothing); nothing when not seeded; nothing in a
  worktree branched before the seed; nothing for a phase with a CONTEXT.md, a
  discuss checkpoint or a PLAN and no briefing; `study = off`; a `level: skip`
  briefing; `--all`.
- **Stopped half-way**: a draft with no review → `gap-review`; a draft with a
  review and its answers and no approval → `approve`; in both there is no
  `<P>-SPEC.md`, and with `flow = strict` the guard refuses discuss and plan
  and the finish refuses.
- **Hand-off**: one provider stops after the sheet, another starts: the step is
  `approve`, the sheet is in the folder, nothing is approved.
- **Two phases at once**: both write the same key with different text. Both
  finishes exit 0. The second prints the clash; the base has both facts as
  `disputed`. Once with two worktrees of one clone, and once with **two clones
  racing one remote** (the losing fold is taken back, pulled and redone).
- A remote that rejects the fold's push: the finish still exits 0, the base
  equals origin, the phase file is still unfolded.
- `tests/node/commands.test.ts`: the new command, the bin lint.
- `tests/os/os.test.ts`: it asserts 25 commands today → 26; the packaged
  `gsdt-domain --help`.
- `tests/node/providers.test.ts`: the rules text with and without a seeded
  repo; the `domain-seed` prompt per provider.
- `tests/node/doctor.test.ts`, `doctor-all.test.ts`: `study` is a known key;
  T091; the `domain` field; the row text. New p5-doctor goldens, read by
  `git diff`.
- `tests/node/e2e.test.ts` (real gsd-core): a promoted SPEC fixture with a
  covered edge, a backstop and an unresolved prohibition is found as the
  phase's spec and its two tables read as supplied.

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

**The same draft, reviewed by Codex** (run later the same day, once its usage
limit was over; same brief, same evidence, it did not see the first review).
All ten lines answered, 9 findings, each with a file and line or a worked
example. About half matched the first reviewer's (the second factor on the same
letter; the reserve released at first use; one request, two kinds of care; the
auto-approve ceiling; the prevented governorate; "priced" is not "offers the
service"). Each reviewer also found real things the other did not:

- Codex only: the member's share is not the co-pay percent the letter shows
  (the code adds the uncovered part: 960, not 480, in its example — checked
  against the code, it is right); a hold "no lower than" the room, where the
  room is the upper limit; one field cannot say which branch gave which session.
- The first reviewer only: the code in a URL; the shared family pool; the
  policy-year edge; the doctor's order opening only after the claim.

Two of Codex's nine were spot-checked against the code and held. The rest were
not put through the writer.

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
  `gapReviewProblem`, and the fallback reviewer (§6).
- Two different reviewers overlap only by about half → two reviewers on a
  `full` phase (§6).

**Cost of this one `full` phase** (helper totals as the harness reported them):
the writer about 630k tokens over three turns and 25 minutes (study 283k, draft
145k, fixes and sheet 206k), the reviewer about 260k and 7 minutes (both Opus),
four web lookups about 340k on Haiku in about a minute each. A whole phase runs
in the tens of millions, so this is a small add — measured once, on one phase.

**Not tested**: a live discuss with the SPEC in place (it needs the user); the
`light` and `targeted` levels; the seed; the stopped-half-way and
two-phases-at-once cases, which need the built code and are tests in §11.

## The plan review (Codex, 2026-12-06)

Codex read this plan, the skill and the code (read-only) and gave 26 findings.
Each was checked against the code before anything changed.

**Real, and fixed here:**

- The first plan made its own happy path fail: the review named the draft's
  hash, the writer then fixed the draft, and `approve` refused a review "for an
  older draft". → One review per draft; answers per finding; the hash is a
  record (§6).
- `approve` could overwrite a SPEC the user wrote himself, and could stop
  between writing the SPEC and its approval. → Own SPEC is left alone; the
  approval is written first and the rename is last (§7).
- A rule changed in discuss had no way back: `approve` copied the draft over
  the SPEC. → The draft is renamed, the SPEC lives on, a changed SPEC reopens
  the step (§7).
- The step order was told in three places that did not agree (a draft alone was
  `approve` in one test and `gap-review` by the rule; a briefing plus CONTEXT
  was both "nothing" and `keep`). → One table (§3), tests from it (§11).
- Nothing said what is committed when, so a hand-off depended on chat history.
  → Every step ends in a commit; the owner's answers are in the sheet (§3, §7).
- The fallback reviewer was a promise with no way to hand its answer in. →
  exit 3, `--print-brief`, `--from` (§6).
- The review's ten answers had no ids, `reviewsProblem` treats a missing file
  as fine, and "the reviewer does not get the briefing" could not be enforced.
  → numbered lines, `gapReviewProblem` treats missing as a problem, the claim
  is narrowed (§6).
- `gsdt-domain approve` typed in the wrong folder was unchecked, and the finish
  had no stated rule. → §9.
- A worktree branched before the seed would be "on" with no knowledge base to
  read; a dirty `INDEX.md` could switch a repo on. → `domainSeeded` and
  `domainOn` (§2).
- Two seeds could share one worktree or make two. → one in flight (§2).
- A fold before the push could conflict on a topic file in the retry's pull and
  fail the finish; the repair's check would also trip on an uncommitted fold;
  a new topic file could stay untracked. → the fold runs after the push, with
  its own commit and its own retry (§8).
- "Idempotent by key" did not say what the same claim is, how a clash is
  settled, or why a second fold would not undo that. → the claim rule, the
  `FOLDED` list, `replaces:`, `resolve` (§8).
- The fact line had no grammar. → §1.
- An ignored phase file would pass a "file exists" test and vanish with the
  worktree. → an ignored file closes no step (§3).
- The plan and the skill disagreed on what the owner's yes confirms. → one
  table by kind (§1).
- Doctor would call `study` an unknown key; `gsdt-repos` reads only finding
  codes; T040 looks at merged phases, not at a draft in a live worktree. → §10.
- The printed rules name the old order and the old human gates; the rules text
  had two homes; the sheet clashes with "one question at a time". → §10, §7.
- The build order needed things from later groups. → new order below.
- `tests/os/os.test.ts` asserts 25 commands; new `tests/ts` files need a shard;
  the flow fixture is already on the phase branch. → §11.
- SPEC headings alone are not enough for gsd-core's planner. → the row formats,
  an e2e fixture (§5, §11).
- gsd-core's predicate is `isPhaseSpecFile`, not `isPhaseSpec`. → fixed.
- The problem statement said more than was shown. → narrowed.

**Partly real:**

- "A fresh phase has no folder, so `study` has nowhere to write." A claim makes
  the folder (gsd-core's `phase.add` writes a `.gitkeep`); `gsdt-flow-next`
  already refuses without one, for discuss too. Nothing new is needed, but the
  flow test now starts from a real claim (§3, §11).
- "A PR may carry no phase file." True for the PR itself; the normal
  `gsdt-finish` that follows it merges the real branch, and the fold runs
  there. The sentence that claimed more is gone (§8).
- "Every phase" has two ways around it (`--no-flow`, `start_mode = discuss`).
  Kept as the user's explicit choice, with one printed line (§4); the brief of
  a repo without a tracker is now kept in the briefing.

**Not taken as proposed:**

- "Require a fresh review after the last edit of the draft." That is a second
  full review on every phase, and a third after the owner's answers. The owner
  reads what changed in the sheet; one review per draft stays (§6).
- "Send a requirements change in discuss back through draft, review, sheet and
  approval." Too heavy for one changed rule that the owner himself just
  decided: the SPEC changes, the step reopens, he says yes to the change (§7).

## Decisions (agreed with the owner, 2026-12-06)

- The study runs on every phase of a seeded repo, by need; the agent picks the
  level by the rule and says it; the user overrides with a word. No question
  per phase.
- A cheap model does the lookups, a stronger one judges and writes. Gemini is
  not used for the study. (As the reviewer, `review_provider = agy` has no run
  in this build and takes the fallback.)
- The draft is the toolkit's own, in gsd-core's SPEC format; never
  `/gsd-spec-phase --auto`.
- The gap review runs on every phase that has a draft, with the repo's
  `review_provider`. It gets the evidence, not the writer's conclusions; its own
  study only in a heavy field.
- On a `full` phase two reviewers read the draft: the repo's reviewer and a
  fresh helper of the working agent, in one review file. About 260k more
  tokens on that phase. (Asked after the test showed the two agree on only
  about half.)
- The knowledge base is `.planning/domain/`, with named sources; another
  project's knowledge base may be a source, read only.
- A clash warns and marks both facts disputed; it never blocks the finish.
- A project switches on when it is seeded. Old phases are left alone. A missing
  briefing or draft blocks nothing.
- When the reviewer cannot run, a fresh helper of the working agent reviews at
  once and the file says so; the phase does not wait for a usage limit.
- The name is `gsdt-domain`.
- A Fable session wrote this plan and the skill text; an Opus session builds
  the code from it.

Added by the plan review and reported to the owner the same day (all are how,
not what): one round of review per draft with an answer per finding; the SPEC
is the draft renamed; the fold runs after the push; `gsdt-domain resolve`
settles a clash; `gsdt-domain review --from` hands in a fallback review.

How the second review is done (§6: `--second`, one numbered list,
`second: none — <why>`) was written after his yes; it is how, not what.

## The seed runs by itself (2026-12-07)

**The problem.** The steps run only in a repo whose base has
`.planning/domain/INDEX.md`, and only `gsdt-domain seed`, typed by hand, made
it. Nothing ran it or named it: `gsdt-init` and `gsdt-start` said nothing and
doctor had a quiet note. So in a new project the flow skipped the steps
without a word, while the owner expected them to run.

**The decision.** The seed stays after the roadmap (it needs `.planning/` on
the base, and the planning interview, `PROJECT.md` and `REQUIREMENTS.md` are
its best input), but it now happens by itself, before the first phase.

1. **`gsdt-init` asks a third question**, next to the tracker and the
   screens: should the agent study the business before each phase? Default
   yes. Asked like the screens question: in a terminal, for a project with no
   plan yet, while `.gsd.conf` has no `study` key and the base is not seeded.
   `--study` / `--no-study` answer it; `GSD_STUDY_ASK=always` in tests. No
   writes `study = off` (through `gsdt-bootstrap-repo --no-study`; a set
   `study` is kept); yes writes nothing.
2. **After the plan, the seed.** When the planning session closes with a
   roadmap (also when the reserved-phases warning was printed) and the answer
   was yes, `gsdt-init` prints `▶ next: the knowledge base …` and runs
   `gsdt-domain seed` as a command, with the terminal. If it cannot start, it
   says why and `gsdt-init` prints `later: gsdt-domain seed`. The seed never
   changes `gsdt-init`'s exit code; its "Next:" lines follow.
3. **A clean seed lands itself.** `gsdt-domain seed` has `--finish` (the
   default) and `--no-finish`, built like `gsdt-batch`'s. With `--finish` the
   session runs `gsdt-finish <its branch>` as its last action, only when clean:
   the knowledge base is committed, `gsdt-domain status` names no line that
   does not fit, nothing is uncommitted, no question is open. Not clean: it
   prints the `gsdt-finish` line and why. `--resume` carries the same choice.
4. **The seed ends with a report: missing, wrong, better.** The session holds
   `ROADMAP.md` and `REQUIREMENTS.md` against what it learned and writes three
   groups: **Missing** (a feature, rule or phase the business needs that no
   phase covers), **Wrong** (a requirement or assumption the facts
   contradict), **Better** (recommendations and enhancements, not needed to
   ship). At most about 5 items each, each with its source and what to do
   (`gsdt-start -n "…"`, the `gsdt-idea` skill, or the requirement to fix); an
   empty group says "nothing found". It never edits the roadmap or the
   requirements, never creates a ticket, never claims a phase. The report is
   the session's last message and a committed file,
   `.planning/domain/SEED-REPORT.md`. That path is safe: only lower-case
   `<topic>.md` files are topic files (`isTopicFile`), so the fact parser,
   `gsdt-domain status`' "lines that do not fit", the fold and the sources
   list never read it. `gsdt-domain status` names it; `gsdt-init` prints its
   path after the seed (on the base when it landed, in the seed worktree when
   it did not). The report never blocks the landing; an open question does.
5. **A set-up repo that is not seeded says so** (a `ROADMAP.md`, the base not
   seeded, `study` not `off`, no seed in flight; `domainSeedNeed`, the one
   answer): doctor warns with **T092** ("no knowledge base: phases skip the
   business steps (study, draft, review, approve, keep)", fix `gsdt-domain
   seed  (once, in the main checkout; or study = off in .gsd.conf to never)`;
   in `--json` under `warnings`; the exit status is unchanged; never in
   `--fix`). A seed in flight is a note naming `gsdt-domain seed --resume`.
   `gsdt-start` prints the same as one stderr line and never blocks.
   `gsdt-init` prints it at its end when it did not seed. `gsdt-repos` shows
   T092 on the row, next to "no knowledge base".

Nothing else changed: `domainOn`, `domainGate`, the file names, `study = off`
and the seed's refusals are as before.

## Open

Nothing.

## Not built

- A check of the knowledge base against the code ("is this fact still true").
- Tidying a knowledge base that grew too big (doctor only notes it).
- Sharing a knowledge base between projects beyond "a source, read only".
- A reviewer run for `agy` and `custom` (they use the fallback until then).
- A fold on a base that takes no direct pushes: run `gsdt-domain fold` in a
  batch worktree and land that as a PR.

## Build order (one phase, in groups)

1. The formats and the table: `src/domain.ts` (hash, parser, sources,
   `domainSeeded`, `domainOn`, `domainGate`, `domainFold`) +
   `gapReviewProblem` + their tests. The skill text is already on this branch
   and matches this plan.
2. `gsdt-domain`: `status`, `sources`, `facts`, `skill`; `review` with the
   reviewer run, the brief, `--from`, `--second` and `--no-second`; `approve`;
   `seed` with its launch prompt.
3. `gsdt-flow-next` steps, the guard rule, the finish gate, the flow skill
   rows, the `gsdt-start` line.
4. The rules text, doctor, `gsdt-list`, `gsdt-repos`.
5. The fold in the finish, `fold`, `resolve`, the two-phases tests.
6. Docs and CHANGELOG.

The skill file must not reach `main` before groups 1–3 do.

Then by hand, in a project folder: seed one real project, run one new phase
through the whole order, and compare with this plan's test.
