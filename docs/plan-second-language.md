# Plan: a second language that reads naturally

**Status: Idea, written 2027-01-02. Nothing is built; the owner has not approved a build.**

## The problem

A product has English and Arabic screens. Five phases passed all checks. Then the owner, a native speaker, said the Arabic "feels odd".
About 1,200 lines were rewritten in one change that touched 36 files. About half of the changed lines were in code and tests, most of them saved test rows that held the exact old words.

- The Arabic stood in the UI-SPEC of each phase, 65 to 371 lines each. No step judged how it reads.
- Two outside AIs, asked apart, named the same cause: the very simple English was copied word by word. There was no word list.

## Why no check saw it

- Nothing in the kit looks at the wording of a second language. `.gsd.conf` knows no languages.
- `skills/gsdt-design/standards.md` covers right-to-left layout and number formats, not how the text reads.
- Videos know languages ([plan](plan-film.md)), but only to film a version.
- Word tests compare the screen with the words the phase wrote. Odd words pass, and are then locked.

## What worked

The repair that was done by hand. The owner says the result is good.

1. Two AIs, apart, read all pairs of source and current text with a full brief: role, product, readers, the problem, the voice wanted.
   Each gives voice rules, a table of terms and the 40 worst lines. Both may say "keep".
2. The main agent makes one word list out of both and decides where they differ. A test for the forbidden words is written and seen failing.
3. A writer of its own (there Codex) rewrites with the word list in hand, in 8 parts at once. It sees key, source and current text,
   not the code. It is not the builder, writing words on the side.
4. Code checks the answer: no unknown key, every placeholder kept.
5. Another AI (there Gemini, through Google's `agy` command) reviews every line, kept ones too. It reports only real faults, each with
   a full new line and a reason: about 120 objections in about 2,300 lines. Most were taken.
6. The main agent reads, decides and writes down what it did not take. Then the old tests are moved, and unit and browser tests run.
   They caught what no AI saw: a doubled word before a name, two statuses with one word, a line too long on a small phone.

Measured: steps 1, 3 and 5 took about 5 minutes each. Codex used about 95,000 tokens for step 1 and about 400,000 for step 3
(about 2,300 lines). The whole job took about 97 minutes, most of it browser tests.

## What to build

Three parts. Each can be released alone, in this order.

**A. The languages and a word list.**
- `.gsd.conf` names the project's languages and which one is the source. One language: nothing changes.
- One word list per extra language in `.planning/design/`. It holds voice rules (buttons, confirm questions, errors, how to address the
  user, gender, quotes, digits) and a table: source word, our word, words not to use and why.
- It is made in the design system phase, by steps 1 and 2: two AIs apart, then the main agent makes one list and decides the differences.
  A project that already has screens gives them all its current text.
- The test for the forbidden words comes with the list and is seen failing first when old text holds such a word.
- Planner, UI-SPEC and builder read it first. They write what a native reader expects instead of copying the source sentence.
  A new term goes into the list in the same phase.

**B. A writer of its own, and another AI that reviews.** Before the owner agrees the UI-SPEC, so odd words never get into tests.
For the new or changed lines of a phase, steps 3 to 6 run in small:
- The text of the extra language is written by a writer of its own, not by who writes the UI-SPEC.
- Code checks for unknown keys and lost placeholders. A large set goes in parts; the plural forms of one key stay together.
- Another AI reviews every one of these lines, kept ones too. It gives only real faults: wrong meaning, wrong grammar or plural, sounds
  translated, breaks the word list, broken `{{placeholder}}`, too long for its place, two wordings for one thing.
- The main agent decides each finding and writes down what it did not take. The tests of the build then check what no reader sees.
- Writer and reviewer get only the brief, the word list, and key, source and translation, from an empty folder, never the repo.
  Private names are checked first. The owner is asked once before text goes outside.
- A writer or reviewer that did not answer is said so. The lines are then "not reviewed", never passed.

**C. Keep it right, and mend old text.**
- A guard test as a template for the project's own test tool: forbidden words stay away, every `{{placeholder}}` is kept, every plural form of the language is there.
- Advice: a word test checks the key and the placeholders, and takes the text from the language file. One new wording then does not break many rows.
- A batch way to fix old text: all six steps of "What worked" over the whole product, with the old test rows moved by key.

## Traps seen

- A type word before a name doubles it: "team {{name}}" with "Team Lifts" gives "team Team Lifts".
- Two statuses end up with the same word ("Not taken" and "Refused"), so one of them is false.
- One word gets two meanings (the word for "floor" also used for "role"), or one thing gets two or three names.
- A natural sentence can be longer. Check the smallest phone with big text: one pushed a contact line off the screen.
- Do not guess the gender of a `{{name}}`.
- A word can mean something else in the field: "disable" read as "broken" in a maintenance app.
- A reviewer tool can stop working. Check that it answers before counting on it.

## Cost

A whole product once, measured: about 95,000 Codex tokens for the first look and 400,000 for the rewrite of about 2,300 lines, and
about 97 minutes, most of it browser tests. The tokens of the reviewer were not counted. A phase sends only its new lines, so its cost
grows with the new text, not with the product. That cost is not measured.

## Open questions

- **Who writes and who reviews?** Proposal: two different AIs. Codex writes and Gemini reviews where `agy` answers; without it, Codex
  writes and a fresh Claude session reviews. `agy` is already allowed as a `review_provider`, a reviewer only; what is missing is a one-shot run for it (docs/providers.md).
- **Does a missing review stop the phase, or only warn?** Proposal: stop before the UI-SPEC is agreed, only in projects that set a second language.
- **How does it fit a project whose owner leaves the screen words to the builder?** (The flow resolves routine UX choices itself, also visible ones.)
  Proposal: that stays. Writer and review replace no question and add none, besides the one about sending text outside.

## Done when

- A project with one language sees no change.
- A project with two cannot get its UI-SPEC agreed without a word list, text from its own writer and a review by another AI, and `gsdt-flow-next` names the missing step.
- Tests cover both cases, failing first. Docs and version are updated.

A native person's reading is still needed before a real launch. AIs do not replace it.

## The questions, as templates

Fill in `<product>` (what it does, on which devices, its terms), `<readers>`, `<language>` and `<country>`.

**First look** (two AIs, apart):

> You are a senior `<language>` UX writer from `<country>`. You have localised software of this kind.
> PRODUCT: `<product>`. READERS: `<readers>`.
> PROBLEM: the owner, a native speaker, says the `<language>` "feels odd". It was written by translating the English word by word.
> TARGET VOICE: clear, simple `<language>` as used in good apps in `<country>`. Not colloquial, not literary, not a word-by-word copy.
> Words the readers use at work win over dictionary words. One consistent grammatical form on buttons.
> INPUT: one file, each line: key | English | current text. Plural forms are marked. Read only this file; write and change nothing.
> Read all of it, then answer with these parts only:
> 1. At most 12 voice rules for this product, each with one before and after from the file.
> 2. A table: English | current | your pick | why (max 12 words), for every recurring term. Keep the current word where it is right, and say "keep".
> 3. The 40 worst lines: key | current | your rewrite.
> Be honest: do not change a term only to be different. Write the explanations in English.

**Writer** (one AI, once per part):

> You are a senior `<language>` UX writer from `<country>`. `<product>`, for `<readers>`. Make a reader feel it was written in `<language>`.
> First read the word list: its voice rules and words are decided; follow them exactly. Then read all of your input file
> (one line each: key, source, current text). Open nothing else and change nothing.
> - Rewrite every line that breaks the word list, sounds translated, is vague, or has wrong grammar or agreement. Leave lines that are
>   already natural; do not change only to be different.
> - Keep the exact meaning of the source (facts, conditions, numbers, what is safe, who acts). Add no facts.
> - Keep every `{{placeholder}}` exactly. Attach no article or pronoun to it. A name inside may be a person of any gender, or a thing.
> - Treat the plural forms of one key as one family, with correct number grammar.
> - The same source text gets the same translation, unless the context really differs.
> - Screens are small: no longer than the current line; statuses, tabs, buttons and column names stay short. The key tells the place.
>
> Answer only as JSON: {"key":"new text"}, just the changed lines. No code fence, no comments.

**Reviewer** (another AI):

> You are a senior `<language>` UX writer from `<country>` reviewing another writer's text for `<product>`, for `<readers>`.
> First read the word list: it is decided. Then read all of your input file: "new" replaces "old"; "kept" means the writer left the line
> alone. Open nothing else, write no files.
> Report only lines you would really change: a meaning that differs from the source, wrong grammar or number agreement, a line that
> still sounds translated, a break of the word list, a broken `{{placeholder}}`, a line too long for its place, or two wordings for one
> thing. Do not report taste.
> Answer only as JSON: [{"key":"...","fix":"full new line","why":"max 12 words, English"}]. No code fence, no comments.
