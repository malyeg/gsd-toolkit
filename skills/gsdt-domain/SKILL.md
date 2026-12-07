---
name: gsdt-domain
description: "Be the business analyst a project does not have. Five uses. seed: fill the project's knowledge base (.planning/domain/) once, from its past decisions, its own notes and the sources the user names. study: before a phase is discussed, learn its field — what is agreed, how the job is done today, what is still unknown — and write <P>-BRIEFING.md. draft: write the detailed requirements yourself (<P>-REQS-DRAFT.md) with marked guesses and the few decisions only the owner can make. review: check a draft for business gaps as a second reviewer who did not write it. keep: after discuss, save the lasting facts. The flow steps study, draft, gap-review, approve and keep name the part to read. Use when the user wants requirements written, asks what a feature is missing, wants the agent to know the field before asking, or names a document or site to learn from."
---

# gsdt-domain — the business analyst the project does not have

Most projects here have no analyst. Nobody hands over the detailed
requirements of a feature. This skill makes you that person: you **learn the
field first**, then you **write the requirements for the owner to approve** —
he corrects a draft, he is not interviewed. A second reviewer hunts for gaps
before he reads anything, and what he confirms is kept for the next phase.

Start it through the active provider's skill mechanism (Claude:
`/gsdt-domain seed | study | draft | review | keep …`; Codex: `$gsdt-domain …`),
or read the part the flow step names.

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
```

Two commands do the file work; this skill holds the know-how:

- `gsdt-domain` — the knowledge base: `seed [--resume] [--no-finish]`, `status`, `sources`,
  `facts [--base] [--topic <t>] [--all]`, `skill` (the path of this file),
  `fold`, `resolve <key> [--keep <n>]`.
- `gsdt-reqs` — a phase's requirements, in the phase worktree:
  `review <N>` (`--print-brief`; `--from <file> --reviewer "<who>"`;
  `--from <file> --second --reviewer "<who>"`; `--no-second "<why>"`) and
  `approve <N>`.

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

## study — learn before anyone is asked

Output: `<P>-BRIEFING.md`. You run alone; you do not stop for the user.

1. **Read what is agreed and known — no web yet.** The ask, `INDEX.md` and the
   topics that fit, the sources that fit, the `*-CONTEXT.md` of the earlier
   phases this feature touches, and the code it will touch.

   The ask is `<P>-TICKET.md` when there is one. If not, it is what the user
   pasted or said (the `gsdt-idea` brief) and the ROADMAP row: copy it word for
   word into the briefing under `## The ask`, so the next session has it. A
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
   - `OWNER` — only the owner can decide it. No lookup. It becomes a guess or
     a decision in the draft.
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
   is written down: `level: skip` and the reason.
6. **Look up the ones that matter.** The named sources first — open the files
   themselves; look at a screenshot, do not guess what it shows. Then the web.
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
   with its kind and source; what comparable products do; the common mistakes;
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

Then add:

- **The rules this feature touches** — a table: every existing rule in the code
  or in an earlier decision that depends on something this feature removes or
  changes, and what happens to it now. Go through the code to build it; do not
  write it from memory. Most late gaps hide here.
- **Rule trace** — each rule that matters → one example with names and numbers
  → the check a tester would do.
- **Guesses** — one per OWNER unknown: the answer you recommend, **marked as a
  guess**, and what it rests on (a source, an earlier decision, a web find).
  Do not turn the unknowns into questions. A sentence that rests on a guess
  carries the guess's id.
- **Decisions only the owner can make** — at most 10. Only where a wrong guess
  would cost money, break a legal duty or change what a user sees, AND the
  evidence does not settle it. For each: the question in plain words; 2–3
  options; the one you recommend and why; one line on what happens if he picks
  the other; who else must agree (a funder, a lawyer). Before you recommend,
  check that the recommendation does not go against a decision he already made.
- **Needs a real expert** — the legal, medical and money points where the
  sources are thin, and who to ask.

Commit it. Then run `gsdt-reqs review <N>`.

- Exit 0: `<P>-GAP-REVIEW.md` is there. Commit it and go to "Back with the
  writer".
- Exit 3: the reviewer could not run, or its answer does not count; the line
  says why. Do not wait. Start a fresh helper that has not seen you make the
  draft, give it the text of `gsdt-reqs review <N> --print-brief`, save its
  answer to a file, and hand it in:
  `gsdt-reqs review <N> --from <file> --reviewer "<your agent> (fallback: <why>)"`.
  If you cannot start a helper, say so to the user and leave the step open.
  You never review your own draft.

**A `full` phase gets two reviewers.** Two reviewers of one draft agree on
about half; each finds real gaps the other misses. So when the briefing says
`level: full`:

1. Start a fresh helper that has not seen you make the draft, on your strong
   model. Give it the text of `gsdt-reqs review <N> --print-brief` and
   nothing of the first review. You may start it while `gsdt-reqs review <N>`
   runs. Save its answer to a file.
2. **Do not touch the draft until both reviews are in.**
3. After the first review is published, hand the second in:
   `gsdt-reqs review <N> --from <file> --second --reviewer "<your agent> helper"`.
   The command puts it under the first and renumbers its findings to go on
   after the first's, so you answer one list.
4. No second review? Say so, never skip it silently:
   `gsdt-reqs review <N> --no-second "<why>"` — you cannot start a helper,
   its answer came after the draft changed, or the user said one is enough.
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
- You work from the draft and the evidence (the ticket, the knowledge base,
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
- Say "I don't know" where you cannot know, and who could answer. Say which
  part needs a real expert.

**Back with the writer.** Check each finding against the source it names:
real, partly real, or wrong (say why). Never accept one because the reviewer
said so, and never defend the draft out of pride. Fix the draft. A finding you
cannot fix becomes an owner decision or a "needs a real expert" line. Keep the
decisions at 10 or fewer.

Then write one line per finding under `## Answers` in `<P>-GAP-REVIEW.md`:
`- G<n>: real | partly | wrong — <what you changed, or why it is wrong>`.
A finding both reviewers made is answered once; the later one gets
`- G<m>: same as G<n>`. The step is done when every finding has its line.
Commit the draft and the review. One round of review per draft: your fixes do
not need another one (the owner sees them in the sheet), unless the user asks
for it.

## The sheet and the yes

Write `<P>-REQS-SHEET.md`. It is the only thing the owner reads, and he reads
it tired: short plain words, no code names, no file paths, about 900 words.

1. **The story** — one walk-through per kind of user, numbered steps, one
   example with names and numbers: what each person does and sees. Write it so
   that a wrong step is easy to spot ("no — the desk looks up the patient, not
   the code").
2. **What changed from the ticket** — what the draft adds, drops or changes.
3. **Guesses that matter** — the few that change money, a legal duty or what a
   user sees. One line each, with what it rests on.
4. **Your decisions** — numbered, lettered options, "I recommend … because …",
   "If you pick the other: …", who else must agree. Biggest first.
5. **Checked and closed** — who reviewed (one reviewer or two; if a `full`
   phase had only one, say why), and what they found that is fixed now.
6. **Needs a real expert** — what, and who.

End with how to answer ("1a 2b … or: all recommended"). This one page with one
answer line is the exception to "one question at a time"; a follow-up question
goes one at a time again.

Commit it, then show it. He may ask "what about X?": answer from the briefing
and fix the draft. Settle the big unknowns before you ask for a blanket yes.

After his answers:

1. Write them under `## Your answers` in the sheet, in his words, with the
   date. Update the draft. Commit.
2. Run `gsdt-reqs approve <N>`. It writes `<P>-SPEC-APPROVAL.md` and renames
   the draft to `<P>-SPEC.md`. Commit.

Discuss reads the SPEC as the locked requirements and only asks what is left.

If a session stopped and there is no `<P>-SPEC-APPROVAL.md`, show the sheet
again and ask again. Never take a yes from memory.

**If discuss changes a rule**, change `<P>-SPEC.md` and its checks together,
and bring the discussion's decisions in line with it. The flow then opens
`approve` again: show the user what changed since his yes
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
