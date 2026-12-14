---
name: gsdt-domain
description: "Be the business analyst a project does not have. Six uses. seed: fill the project's knowledge base (.planning/domain/) once, from its past decisions, its own notes and the sources the user names. study: before a phase is discussed, learn its field and write <P>-BRIEFING.md. draft: write the detailed requirements yourself (<P>-REQS-DRAFT.md) with marked guesses and the few decisions only the owner can make. review: check a draft for business gaps as a second reviewer who did not write it. keep: after discuss, save the lasting facts. accept: the owner test of built screens against what was agreed (gsdt-accept run, a fail, the owner's overrule), and gsdt-accept audit for closed phases and old apps. The flow steps study, draft, gap-review, approve, keep and acceptance name the part to follow. Use when the user wants requirements written, asks what a feature is missing or whether the app still does what was agreed, wants the agent to know the field first, or names a document or site to learn from."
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
In a flow step, check `gsdt-rules skill gsdt-domain --version`.
Reuse the whole skill if that version is still in your current session
context. Otherwise read the full file at the path printed by
`gsdt-rules skill gsdt-domain`. Follow the part named by the current gate.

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

A fact is one line:

```
- [kind·state] key — the fact, in one plain sentence. (source, YYYY-MM-DD; verify: who)
```

- It is exactly one line and starts with `- [`. Between kind and state: `·`.
  After the key: space, a long dash (—), space. The line ends with the bracket.
- kind: `decision` (the owner's call) · `rule` (a law or a rule of the field) ·
  `product` (how a named product behaves) · `code` (what the code does today)
- state: `confirmed` · `not-confirmed` · `disputed` · `replaced`
- key: `topic.short-name` — lower case, letters, digits and `-`, at least one
  dot. The part before the first dot is the topic file. Before you make a new
  key, look for the one that is already there for the same thing, and reuse it.
- In the bracket: the source, a comma, the date. Then, when they apply and
  split by `; `: `verify: <who can check it>`, `replaces: <the old source>`,
  `from: <project>`.
- `gsdt-domain status` names every line that does not fit. Fix it; a line that
  does not fit is not kept.

When a fact is `confirmed`:

- a `decision`: the owner said yes;
- `code`: you name the file and line;
- a `rule` or a `product` fact: a source in `SOURCES.md` says it, or a named
  person checked it. The owner's yes alone does not, and a web find or another
  project's fact stays `not-confirmed` until then. What he chooses to do about
  a rule is its own `decision` fact.

`gsdt-domain status` shows what the project knows; `gsdt-domain sources` lists
the sources with the full path of each. Read a source from the path it prints:
a source may be a git-ignored folder that only the main checkout has.

Do not read `disputed` or `replaced` facts as facts.

## seed — fill the knowledge base once

Runs in the worktree `gsdt-domain seed` made (`gsdt-init` runs it right after
the plan, when the owner said yes to the study question). Never in a phase.
Its input may carry `--finish` (step 10).

1. **Past decisions first.** Read every `*-CONTEXT.md` (and its
   `<decisions>`). Each lasting product decision becomes a
   `decision·confirmed` fact with the phase and decision id as its source.
   Skip what was only about how to build.
2. **What the project already keeps.** A primer, a glossary, a list of scope
   decisions, a domain flow: do not copy them into topic files. Point at them
   from `INDEX.md` with one line on what each is for.
3. **`.planning/research/`, `PROJECT.md`, `docs/`.** Take the facts about the
   field (not the tech stack). What came from the web back then is
   `not-confirmed`.
4. **Ask the user for sources**, once: "Which documents, sites or products
   should I trust for this field?" Write each into `SOURCES.md` with one line
   on what it is for. Another project's `.planning/domain/` may be a source:
   read only; a fact from it is `not-confirmed` and carries `from: <project>`.
5. **The web, last and little**: only for what is still missing and matters
   (see study, step 4).
6. Write `INDEX.md`: one line per topic file, the pointers, a line for
   `SOURCES.md`. Keep it under about 2 KB — every session reads it.
7. **Hold the roadmap against what you learned.** Read `.planning/ROADMAP.md`
   and `.planning/REQUIREMENTS.md` (when there is one) and write
   `.planning/domain/SEED-REPORT.md`, in three groups:
   - `## Missing` — a feature, rule or whole phase the business needs that no
     phase or requirement covers: what people in this field expect, a legal or
     money rule, a role nobody planned for, a step of the job with no screen.
   - `## Wrong` — a requirement or an assumption the facts contradict.
   - `## Better` — recommendations and enhancements: not needed to ship, but
     worth it. A simpler way the field usually does it, something to do
     earlier or later, a risk to check first, a feature users of such
     products ask for.

   Each item is one or two plain lines: what it is, where it comes from (the
   fact key or the source) and what to do. New work: `gsdt-start -n
   "<description>"`, or, when it needs talking through first, the
   `gsdt-idea` skill with the item's text. A wrong requirement: name the
   requirement to fix (its id). At most about 5 items per group, the most
   important first, no padding: an empty group says "nothing found". A guess
   is marked as a guess.

   **Never** edit the roadmap or the requirements, never create a ticket,
   never claim a phase. The owner decides what to do with the report.
   (The file's upper-case name keeps it out of the facts: no command reads it
   as a topic file.)
8. Commit everything (`.planning/domain/`, the report too), then run
   `gsdt-domain status` and fix every line it names as not fitting; commit
   again.
9. Your final message: a short summary (the topics, how many facts of each
   kind, what you were unsure about), then the report's three groups, as in
   the file, and the file's path.
10. **Landing.** Without `--finish` in your input: print the line that lands
    it, with this worktree's branch (`git branch --show-current`):
    `gsdt-finish <seed-branch>`. With `--finish` (what `gsdt-domain seed`
    and `gsdt-init` pass unless the user said `--no-finish`): the user said
    yes in advance to landing a CLEAN seed. Clean means ALL of these:
    - the knowledge base is written and committed in this worktree
      (`INDEX.md` at least);
    - `gsdt-domain status` here names no line that does not fit;
    - `git status --porcelain` prints nothing;
    - no question to the user is still open (the sources question was
      answered, or he said there are none).

    The report's items do not make a seed unclean: they are for the owner.
    Clean → say in one line that the seed is clean and you are landing it,
    then run `gsdt-finish <seed-branch>` as the session's LAST action (it
    removes the directory this session stands in). Show its last lines. When
    it stops (a failed test, a conflict, a refused push), show what it
    printed and end there: no retry, no `GSD_SKIP_GUARD`, no merge or push by
    hand. Not clean → do not land: say which point failed and print the
    `gsdt-finish <seed-branch>` line.

## Before asking the owner about product behavior

Use this check in study, draft, review follow-up, approval and acceptance/UAT,
including when resuming a phase. A choice is material when it affects the
workflow, money, a legal duty, permissions or what a user sees.

1. Read the agreed brief, scope and prior decisions first. Carry a settled
   choice forward with its source. Keep any comparison within that scope.
2. For a material open choice that product research can inform, look for the
   owner's recorded product preferences and comparators in the brief, decision
   files and domain sources. Use them first where applicable. For example,
   when the owner named Maximo as a comparator, check its relevant workflow
   before recommending a local approach. Start with existing evidence and
   fill consequential gaps with authoritative sources such as official
   product documentation. Record what each source supports, the relevant
   version or context where known, and any uncertainty or missing evidence.
3. Before posing the first question about that choice, show the evidence,
   explain its implications for the agreed scope, state your recommended
   default and why, and ask only for the decision that remains. Record this
   in the briefing or draft so the approval sheet and later sessions can
   reuse it. If evidence is unavailable, say what you checked, what is still
   unknown and what your recommendation assumes. Include any relevant comparison
   already available from another system. If it describes an adjacent feature,
   explain exactly which part transfers and which part remains open.

An owner-only fact or decision, such as who can sign for the organization
or whether the owner accepts a trade-off, needs no external lookup on its
own. Use the existing record and ask directly for the missing fact or
decision. When a decision also has a product or field question, research
that part first.

## study — learn before anyone is asked

Output: `<P>-BRIEFING.md`. You run alone; you do not stop for the user.

1. **Read what is agreed and known — no web yet.** The ask, `INDEX.md` and the
   topics that fit, the sources that fit, the `*-CONTEXT.md` of the earlier
   phases this feature touches, and the code it will touch.

   The ask is `<P>-BRIEF.md` (the agreed `gsdt-idea` brief, saved by
   `gsdt-start --brief`) or `<P>-TICKET.md` (a phase from before) when there
   is one, with the ROADMAP row. If not, it is what the user pasted or said
   and the ROADMAP row. Either way, copy it word for word into the briefing
   under `## The ask`, so the next session has it. A
   bare title is not enough: ask once for two or three lines.
2. **Write how the job is done today**: who does what, in what order, the
   workarounds, the handoffs. And what outcome would justify the change.
3. **List every unknown**: a thing you need in order to write complete
   requirements that step 1 did not answer. Walk these, so none is skipped:
   every kind of user · every state (new, changed, partly used, used up,
   expired, cancelled, ended, renewed) · wrong, late, done twice · money ·
   permissions and who sees what · messages · audit · every existing rule in
   the code or in an earlier decision that this feature could clash with.
4. **Sort each unknown into one kind:**
   - `OWNER` — only the owner can supply the fact or make the decision. It
     becomes a guess or a decision in the draft. Track a product or field
     question that informs it separately as `WORLD`.
   - `CODE` — the code or the docs answer it. Answer it now, with file and line.
   - `WORLD` — a law, the practice of the field, how other products do it.
     It **matters** when a wrong guess would change a rule, money, a legal
     duty, or what a user sees.
5. **Pick the level, and say it in one line** ("Study: targeted — 3 unknowns:
   …"):
   - `light` — no WORLD unknown matters. No web.
   - `targeted` — a few matter. One lookup each.
   - `full` — the knowledge base does not cover the topic, or the field is
     heavy (medical, money, legal).

   The user changes it with a word: "study this fully", "light", "skip". A skip
   is only on the user's word, and is written down: `level: skip` and a reason
   that says who said it.
6. **Look up the ones that matter.** Apply the product behavior check above.
   Read the named sources first — open the files themselves; look at a
   screenshot, do not guess what it shows. Then use the web for remaining
   gaps.
   Give the lookups to a helper on the cheapest model your agent offers
   (Claude: a subagent on Haiku), one self-contained question each: name the
   country and the field in the question, no project names. Tell the helper:
   - facts only; each with a quote and a link; primary sources first;
   - "not found" for what it did not find, with what it searched for;
   - at most about a dozen searches.

   You decide what to look for and you judge what comes back. A web quote is
   "as reported" (a fetch tool may hand back a summary): a web find is
   `not-confirmed`. "Not found" is a result: it becomes "I don't know — ask …".
7. **Write the briefing:** `level:` first; `## The ask`; how the job is done today; the
   existing rules the feature touches (each with its source); the facts, each
   with its kind and source; what relevant comparators do, how that informs
   your recommendation, and uncertainties; the common mistakes;
   the unknown list with its kinds. Commit it. Show a five-line "what I
   learned".

## draft — write the requirements

Output: `<P>-REQS-DRAFT.md`. Use gsd-core's spec format — open its
`templates/spec.md` and follow it: Goal, Background, Requirements, Boundaries,
Constraints, Acceptance Criteria, Edge Coverage, Prohibitions. Leave out the
Ambiguity Report and the Interview Log.

The planner reads the form, not only the headings:

- Requirements are numbered, `1. **Label**: statement`, each with `Current:`,
  `Target:` and `Acceptance:` lines: what is true today, what must be true
  after, how a tester sees it.
- Acceptance Criteria are `- [ ]` lines that are pass or fail.
- Edge Coverage and Prohibitions are the template's tables, with its columns
  and its status words. If you have nothing valid for one of them, **leave the
  whole section out**: a table in another form switches the planner's own
  safety net off.

Cover, by name: every kind of user; every state; wrong, late and twice; money;
permissions and privacy (who may open what, with which key, and whether the
key can be guessed); messages and letters; audit.

For a feature that accepts amounts, state the largest amount the user needs
to enter and what happens above it. Use the product brief, an existing rule
or an owner decision as the source. If the limit is open, put the proposed
value and its reason on the owner sheet. A numeric type’s capacity alone
does not establish a product limit. Link the decision to worked examples
at the limit and one input increment above it.

For a split or allocation, show when rounding happens, in which direction,
and who receives or sees the remainder. Include an exact split and one that
leaves a remainder. For example, under the Tip Split owner's round-up rule,
11.50 split three ways shows 3.84 each and 0.02 extra. Use the project's
own rule when drafting its examples.

Then add:

- **The rules this feature touches** — a table: every existing rule in the code
  or in an earlier decision that depends on something this feature removes or
  changes, and what happens to it now. Go through the code to build it; do not
  write it from memory. Most late gaps hide here.
- **Rule trace** — each rule that matters → one example with names and numbers
  → the check a tester would do. Every example gets an id, one line each:
  `- EX-<n>: <the example> — not: <the rejected outcome>`. Number them from
  `EX-1`, unique in the phase; once the sheet was shown, never renumber (add
  new ones at the end). An example that pins one of the owner's decisions (a
  pick other than the default, or any choice only he can make) always names
  the rejected outcome ("Sara cancels 3 days before; the €50 deposit is
  refunded — not: the deposit is kept"), so a test can tell the two apart. The
  plan names each id with the outcome it expects, and a test names the id it
  proves. For explicit numeric outcomes, add a named value and unit on the
  example line, such as `[expect duration = 5 ms]`. Use the same field in the
  plan and test. In a test that uses a numeric literal, attach the field and
  unit to the assertion itself, for example
  `assert.equal(duration, 5 /* 07/EX-2 expect duration in ms */)`.
  `gsdt-reqs examples <N>` reports conflicting values and missing coverage.
- **Guesses** — one per OWNER unknown: the answer you recommend, **marked as a
  guess**, and what it rests on (a source, an earlier decision, a web find).
  Do not turn the unknowns into questions. A sentence that rests on a guess
  carries the guess's id.
- **Decisions only the owner can make** — at most 10. Only where a wrong guess
  would cost money, break a legal duty or change what a user sees, AND the
  evidence does not settle it. For each: the question in plain words; 2–3
  options; the one you recommend and why; one line on what happens if he picks
  the other; who else must agree (a funder, a lawyer). Apply the product
  behavior check above when a decision can be informed by research. Bring
  forward the evidence from study, or close a consequential gap before the
  decision is shown to the owner.
  Carry forward open money choices from PROJECT.md and REQUIREMENTS.md that
  affect this phase. For each unresolved choice, start a line with a stable ID such as
  `MONEY-1: Who pays the leftover cent?` and keep it in the draft through
  approval. Reuse a specific decision the owner already made with its source.
- **Needs a real expert** — the legal, medical and money points where the
  sources are thin, and who to ask.

Commit it. Then run `gsdt-reqs review <N>`.

- Exit 0: `<P>-GAP-REVIEW.md` is there. Commit it and go to "Back with the
  writer".
- Exit 3: the reviewer could not run, or its answer does not count; the line
  says why. Do not wait. Start a fresh helper (`gsdt-rules helper` says how
  in your agent) that has not seen you make the draft, give it the text of
  `gsdt-reqs review <N> --print-brief`, save its answer to a file, and hand
  it in:
  `gsdt-reqs review <N> --from <file> --reviewer "<your agent> (fallback: <why>)"`.
  If no helper can run, tell the user and stop: you never review your own
  draft.

**A `full` phase gets two reviewers.** Two reviewers of one draft agree on
about half; each finds real gaps the other misses. So when the briefing says
`level: full`:

1. Start a fresh helper (`gsdt-rules helper`) that has not seen you make the
   draft, on your strong model. Give it the text of
   `gsdt-reqs review <N> --print-brief` and nothing of the first review. You may start it while `gsdt-reqs review <N>`
   runs. Save its answer to a file.
2. **Do not touch the draft until both reviews are in.**
3. After the first review is published, hand the second in:
   `gsdt-reqs review <N> --from <file> --second --reviewer "<your agent> helper"`.
   The command puts it under the first and renumbers its findings to go on
   after the first's, so you answer one list.
4. No second review yet (you cannot start a helper, or its answer came after
   the draft changed: exit 3 `reason=draft-changed`)? You have two choices,
   never a silent skip: (1) get two reviews of one draft — put back the draft
   the first review read, or delete `<P>-GAP-REVIEW.md` and run both reviews
   on the current draft (`gsdt-reqs review <N>`, then a fresh helper with
   `--print-brief`, handed in with `--from <file> --second --reviewer "<who>"`);
   or (2) ask the user whether one review is enough, and only on their word:
   `gsdt-reqs review <N> --no-second "<who said it: their words>"`.
   When the first review was itself the fallback, the command writes that line
   for you: you do not start a second helper.

## review — find what is missing (you did not write it)

This part is for whoever reviews the draft: the repo's reviewer, a fallback
helper, or the second reviewer of a `full` phase. `gsdt-reqs review <N>` runs
it with the repo's `review_provider`; its brief is printed by
`gsdt-reqs review <N> --print-brief`. If you are asked to be the fallback or
the second reviewer, you must not have seen the draft being made, and you do
not read another reviewer's findings.

- Your only job is to find what is missing or wrong for the business. Do not
  edit. Do not praise.
- You work from the draft and the evidence (the ask, the knowledge base,
  the sources, the code). Do **not** open the briefing: it holds the writer's
  conclusions. In a heavy field, study first and
  write your own list of what complete requirements must cover; then read the
  draft and compare.
- Under `## A. Checklist`, answer the ten lines of the brief, numbered `1.` to
  `10.`, each `N. checked — found: …` or `N. checked — nothing missing`: users ·
  states · wrong/late/twice · money · permissions and privacy · messages ·
  reports and audit · clashes with existing rules (and: does a recommendation
  contradict a decision the owner already made?) · automatic decisions · laws
  and field rules.
- Under `## B. Findings`, give each finding its own heading,
  `### G<n> — <high|medium|low> — <one line>`, most serious first.
- Every finding names its source: a file and line, a decision id, a quote, a
  source file, or a worked example with numbers that breaks the draft.
  No source → label it `OPINION`.
- Flag a material owner question about product behavior if the draft skips
  a relevant recorded comparator, overstates its evidence, or lacks a
  source-backed recommendation with uncertainty identified. Check that it
  preserves settled scope and decisions.
- Say "I don't know" where you cannot know, and who could answer. Say which
  part needs a real expert.

**Back with the writer.** Check each finding against the source it names:
real, partly real, or wrong (say why). Never accept one because the reviewer
said so, and never defend the draft out of pride. Fix the draft. A finding you
cannot fix becomes an owner decision or a "needs a real expert" line. Before
adding a material owner question, apply the product behavior check to the
new finding. Keep the decisions at 10 or fewer.

Then write one line per finding under `## Answers` in `<P>-GAP-REVIEW.md`:
`- G<n>: real | partly | wrong — <what you changed, or why it is wrong>`.
A finding both reviewers made is answered once; the later one gets
`- G<m>: same as G<n>`. The step is done when every finding has its line,
and a `real` or `partly` answer shows in the draft: while the draft is the
same as the one reviewed, the step stays open. Commit the draft and the review. One round of review per draft: your fixes do
not need another one (the owner sees them in the sheet), unless the user asks
for it.

## The sheet and the yes

Write `<P>-REQS-SHEET.md`. It is the only thing the owner reads, and he reads
it tired: short plain words, no code names, no file paths, about 900 words.
Before showing it, including on resume, apply the product behavior check to
each material open choice.

1. **The story** — one walk-through per kind of user, numbered steps, one
   example with names and numbers: what each person does and sees. Write it so
   that a wrong step is easy to spot ("no — the desk looks up the patient, not
   the code").
2. **What changed from the ask** — what the draft adds, drops or changes.
3. **Guesses that matter** — the few that change money, a legal duty or what a
   user sees. One line each, with what it rests on.
4. **Your decisions** — for each choice research can inform, put the relevant
   evidence (with source links), uncertainty and recommended default before
   the question. Give numbered, lettered options, the consequence of each
   option and who else must agree. Biggest first. Show each
   decision with its example in plain words (EX-<n>): what happens to the
   person with each option. Include each unresolved money choice with its
   question and draft ID on the same line, exactly as written in the draft.
5. **Checked and closed** — run `gsdt-reqs sheet-review <N>` and copy the
   printed review disclosure as a standalone paragraph. Describe the
   findings you fixed below it. Use the disclosure for reviewer names,
   the number of reviews, and any reason a reviewer could not run.
6. **Needs a real expert** — what, and who.

End with how to answer ("1a 2b … or: all recommended"). This one page with one
answer line is the exception to "one question at a time"; a follow-up question
goes one at a time again.

Run `gsdt-reqs sheet-review <N> --check` before showing the sheet, including
when resuming. If the sheet misrepresented who reviewed, replace that claim
and ask for a new answer on the corrected sheet. Commit the checked sheet,
then show it. He may ask "what about X?": answer from the briefing
and fix the draft. Settle the big unknowns before you ask for a blanket yes.

After his answers:

1. Write them under `## Your answers` in the sheet, in his words, with the
   date. For each money choice add a line such as `MONEY-1: Round each share
   up and show the extra cents.` Record the owner's choice or their actual
   option letter. A general standing approval leaves the money question open.
   Update the draft with what they change (a pick other than the one
   you recommended changes a rule). Commit.
2. Run `gsdt-reqs approve <N>`. It writes `<P>-SPEC-APPROVAL.md` and renames
   the draft to `<P>-SPEC.md`. Commit. It refuses a draft that has not
   changed since his answers were recorded in the sheet (a fix made while you
   answered his questions does not count): update the draft with them; when
   his answers change nothing (every answer is the one you recommended), say
   so: `gsdt-reqs approve <N> --as-written "<why>"`.

Discuss reads the SPEC as the locked requirements and only asks what is left.

If a session stopped and there is no `<P>-SPEC-APPROVAL.md`, show the sheet
again and ask again. Never take a yes from memory.

**If discuss changes a rule**, change `<P>-SPEC.md` and its checks together,
and bring the discussion's decisions in line with it. The flow then opens
`approve` again. Apply the product behavior check to the change before
asking the owner. Show the user what changed since his yes
(`git diff` of the SPEC), ask, and run `gsdt-reqs approve <N>` once more.

A phase whose folder already has a SPEC the user wrote himself
(`/gsd-spec-phase`) gets no draft: that SPEC stands.

## keep — save what was learned

After discuss, write `<P>-DOMAIN.md` in the phase folder:

- The lasting facts this phase adds or changes, in the one-line format. What
  the owner decided is `decision·confirmed` (source: the SPEC or CONTEXT id).
  A web find he did not confirm stays `not-confirmed`.
- First read the knowledge base as it is on the base branch now:
  `gsdt-domain facts --base`. Reuse the key of a fact that is already there. If
  your fact says something else than the one there, say so to the user now and
  ask which holds. If the new one holds, add `replaces: <the old source>` in
  its bracket; without it the two would clash.
- A new source he named: one line under `## Sources`.
- Nothing to keep is written down too, as the one line `nothing: <why>`.

Commit it. Never write `.planning/domain/` from a phase. The finish folds the
phase files in, one writer at a time. A clash it finds marks both facts
`disputed` and hides both; ask the user which holds, then
`gsdt-domain resolve <key> --keep <n>` in the main checkout.

## accept — the owner test (the `acceptance` step)

The builder tests what it built, so its test follows the code. Here the
repo's reviewer (`review_provider`) plays the business owner who never saw
the code. `gsdt-accept run <N>` puts it in a room outside the repo with only
the requirements (`<P>-SPEC.md`; with none, the phase's goal and success
criteria from the roadmap), the user and the jobs of `<P>-LAYOUT.md`, the
knowledge base and the pictures of the last passed UI check. It writes test
scenarios in plain words, the toolkit walks them in a browser, and it judges
the pictures. You never write the scenarios and never judge: you built the
screens.

**When the step comes up** (after `ui-look`, before `verify-work`): start the
app in the worktree, run `gsdt-accept run <N>`, and read what it says.

- Exit 0: every line is `pass` or `unclear`. Commit `<P>-ACCEPTANCE.md` and
  `<P>-ACCEPTANCE-TESTS.md`. The `unclear` lines are what `verify-work` asks
  the user ("of what was agreed, ask only these"): do not ask them now.
- Exit 1: a `fail` line (or a refusal: the line says which). Commit the
  files, then see "A fail" below.
- Exit 3 `reason=…`: the test could not run, and `<P>-ACCEPTANCE.md` says
  `status: error` with the reason. Fix what it names (`no-check`: the UI check
  first; `walk`: start the app, fix the sign-in; `not-installed`,
  `no-run-for-provider`, `usage-limit`: the fallback below; `reason=no-wall`:
  Codex's room no longer walls the reviewer in, so it was never started — tell
  the user Codex or the toolkit needs an update, or use the fallback) and run
  it again.
  `reason=no-requirements` writes nothing: the phase has no `<P>-SPEC.md` and
  no roadmap section, so there is nothing to test against and the step is
  none.

The reviewer may ask for one retry of a scenario whose steps were wrong (a
wrong name); the command walks it again by itself. A new capture, or a new
check on changed code (after a fix; the file's `code:` line), walks the kept
scenarios again and asks the reviewer only about those whose screens changed:
a scenario whose pictures are byte-for-byte the same keeps its line (a `fail`
and the owner's line too). When none changed, no reviewer is called ("all
screens the same, the verdicts stand"): a kept `fail` still exits 1, so fix
the screen it shows. Changed requirements, or `--fresh`, start over. When no requirement can be seen on a screen (only "cannot test"
lines), nothing is walked: each line is recorded `unclear`, for verify-work.
`gsdt-accept status <N>` shows the state and the lines. "Passed" means only
that no line failed: the summary counts the agreed requirements ("5 of 8
requirements seen working on a screen; 1 has no test: R7"). A requirement no
scenario names is recorded `no test` — it does not fail the step, and
verify-work asks the user about it with the `unclear` lines.

Before surfacing a material acceptance or UAT question, check the agreed
requirement, its examples, the reviewer's evidence and any settled owner
decision. For an open question that product research can inform, follow the
product behavior check above. Reuse the briefing and named comparators, and
fill consequential evidence gaps before showing the question. Give the owner
the evidence, what is still uncertain and your recommendation first. Where
the remaining issue is owner-only, present the agreed outcome and observed
result and ask for that call. The approved requirements define the test
outcomes. Route proposed rule changes through approval.

**A fail.** The reviewer says the pictures show a requirement does not hold.
Check the picture it names first. Then one of two:

1. The screen is wrong: fix it, then `gsdt-ui check <N>`, `gsdt-ui look <N>`,
   and `gsdt-accept run <N>` again. The flow has no command to run while a
   fail is open: these three are the way out.
2. The line is the owner's call (the reviewer misread the requirement, or the
   owner wants it this way): take it to the owner in plain words — what was
   agreed, what the reviewer expected, what the picture shows, and your
   recommendation. Apply the acceptance question check above before asking.
   Only after their yes, record it:
   `gsdt-accept overrule <N> <A-id> --by "<who>: <why>"`, then commit.

Never argue with the reviewer in the file, never edit a result line, never
overrule without the owner's yes. A requirement that was wrong is changed in
`<P>-SPEC.md` with the owner (the flow opens `approve` again), not by an
overrule.

**A reviewer with no run here** (`agy`, `custom`, or one that is not
installed or hit its limit): a fresh helper that has not seen the code or
this session takes the reviewer's place (`gsdt-rules helper` says how to
start one in your agent).
`gsdt-accept run <N> --print-brief` builds the room, keeps it, and prints the
brief the test waits for (it names the room's folder). Give the helper that
text and nothing else; it reads only the room. Save its answer to a file and
hand it in: `gsdt-accept run <N> --from <file> --reviewer "<your agent> (fallback: <why>)"`.
Do this once per stage — the scenarios, then the judging, then a retry round
when a line asked for one; after each answer the command says what waits
next. An answer that is not in the brief's form records nothing (exit 3
`reason=incomplete`): have the helper answer again. If no helper can run,
tell the user and stop: never judge your own screens in its place.

### When you are the reviewer (a fallback helper)

You test the way a business owner does before saying yes, not the way a
developer checks a feature.

- **Every requirement gets a scenario**, or a line under "Cannot test on a
  screen" that says why. Each requirement has an id at the end of
  `REQUIREMENTS.md` (`R1`, …): name it in the scenario's `req:`
  (`req: R1 "<quote>"`) and in a "Cannot test" line (`- R4 "<quote>" — why`).
  An answer that leaves an id out is sent back. Then, for each rule, the way it most often goes
  wrong: a date in the past, an empty field, the same thing twice, a value
  over a limit, the wrong kind of user.
- **Made-up data starts with `UAT`** (`UAT Ada Lovelace`): the test really
  writes to the app.
- **A name is the text the user reads** on the screen — the pictures show
  it. Never a code name, a selector or a guess at a hidden field.
- **Judge only what the pictures show.** Never "it probably works". `pass`
  and `fail` name the picture that shows it. When the pictures do not settle
  it, or no screen shows it, say `unclear` — the user is asked in
  verify-work. A scenario's `pass` or `fail` names a picture of its own walk
  (`a2-….png` for A2), never another scenario's. A step that could not be done because the thing is not there
  is a `fail`; a step you named wrong is a `retry`, once. A scenario whose
  walk stopped before its end never passes, even when its stop picture looks
  right: `fail`, `unclear` or `retry` (a `pass` is sent back).
- Do not open, ask for or guess at the code. Do not praise.

## accept, audit — closed phases and old apps

`gsdt-accept audit` is the same test with no phase step and no gate: for a
phase that has landed, for an app built before the step, or when the user
asks "does this app still do what we agreed?". Nothing reads an audit: it
clears no step and no doctor line.

- `gsdt-accept audit --phase <N>` — a closed phase of this checkout: its
  `<P>-SPEC.md` (else its roadmap section) and its `<P>-LAYOUT.md`. A phase
  older than the UI gates has no LAYOUT: the command says so (exit 3
  `reason=no-pages`) and names the page file to write.
- `gsdt-accept audit <file> --reqs <reqs-file>` — no phase at all, in any
  folder: a page file and a text file of what was agreed (a ticket, a brief).
- `gsdt-accept audit --phase <N> <file>` — the phase's requirements, your
  page file.

The page file is shaped like a `<P>-LAYOUT.md`, as for `gsdt-ui walk`:
`url:`, `user:`, `pages:`, optional `## Sign in` (`{env:NAME}` values stay in
the runner) and `## Tasks`. Write it in a temp folder, never in the repo.
Start the app first: the audit takes fresh pictures of the pages, then runs
the room, the scenarios, the walk and the judging.

- **It writes to the app** (it really books the visit). A `url:` that is not
  this machine is refused (exit 3 `reason=remote`); `--remote` only with the
  owner's yes, knowing the test writes there.
- **The reviewer**: the repo's `review_provider`. Outside a set-up repo,
  `--reviewer <claude|codex|agy|custom>` (default: the other agent than yours,
  `codex` when not known). `agy` / `custom`:
  `--print-brief`, then `--from <file> --reviewer "<who> (fallback: <why>)"`,
  as above — keep the same `--out <dir>` for every stage.
- **The result** is in `--out` (default a new folder in the temp dir, never
  inside the repo): `ACCEPTANCE.md`, `ACCEPTANCE-TESTS.md`, `FIXES.md`,
  `pictures/`, `walk/`. Exit 0 = it ran, also with fail lines: read the
  report. Exit 3 `reason=…` = it could not run; the files say so.
- Show the user the fails with their pictures. Use the acceptance question
  check above before asking about an unclear line. `FIXES.md` holds one item
  per fail line. After the user's yes:
  small fixes go to `gsdt-batch --file <out>/FIXES.md`; a missing feature or
  a changed flow goes to the `gsdt-idea` skill. A reviewer can be wrong:
  check the picture before you fix. An audit has no overrule.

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
