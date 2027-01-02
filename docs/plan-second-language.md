# Plan: a second language that reads naturally

**Status: Idea, written 2027-01-02. Nothing is built; the owner has not approved a build.**

## The problem

A product has English and Arabic screens. Five phases passed all checks. Then the owner, a native speaker, said the Arabic "feels odd".
About 1,200 lines were rewritten in one change that touched 36 files. About half of the changed lines were in code and tests, most of them saved test rows that held the exact old words.

- The Arabic stood in the UI-SPEC of each phase, 65 to 371 lines each. No step judged how it reads.
- Two outside AIs, asked apart, named the same cause: the very simple English was copied word by word. There was no word list.
- For the fix, one AI drafted and the other objected to 122 of about 2,300 lines. Most objections were taken.

## Why no check saw it

- Nothing in the kit looks at the wording of a second language. `.gsd.conf` knows no languages.
- `skills/gsdt-design/standards.md` covers right-to-left layout and number formats, not how the text reads.
- Videos know languages ([plan](plan-film.md)), but only to film a version.
- Word tests compare the screen with the words the phase wrote. Odd words pass, and are then locked.

## What to build

Three parts. Each can be released alone, in this order.

**A. The languages and a word list.**
- `.gsd.conf` names the project's languages and which one is the source. One language: nothing changes.
- One word list per extra language in `.planning/design/`. It holds voice rules (buttons, confirm questions, errors, how to address the
  user, gender, quotes, digits) and a table: source word, our word, words not to use and why.
- It is made in the design system phase. A project that already has screens makes it from the current text.
- Planner, UI-SPEC and builder read it first. They write what a native reader expects instead of copying the source sentence.
  A new term goes into the list in the same phase.

**B. A language review, before the owner agrees the UI-SPEC**, so odd words never get into tests.
- Only new or changed lines are reviewed.
- Outside readers get only key, source and translation, from an empty folder, never the repo. Private names are checked first.
- The owner is asked once before text goes outside.
- The reader only reports: wrong meaning, wrong grammar or plural, sounds translated, breaks the word list, broken `{{placeholder}}`,
  too long for its place. The main agent decides each finding and writes down what it refused and why.
- A reader that did not answer is "not reviewed", never passed.

**C. Keep it right, and mend old text.**
- A guard test as a template for the project's own test tool: forbidden words stay away, every `{{placeholder}}` is kept, every plural form of the language is there.
- Advice: a word test checks the key and the placeholders, and takes the text from the language file. One new wording then does not break many rows.
- A batch way to fix old text: word list, failing guard test, draft, outside review, apply, move the old test rows by key.

## Traps seen

- A type word before a name doubles it: "team {{name}}" with "Team Lifts" gives "team Team Lifts".
- Two statuses end up with the same word ("Not taken" and "Refused"), so one of them is false.
- One word gets two meanings (the word for "floor" also used for "role"), or one thing gets two or three names.
- A natural sentence can be longer. Check the smallest phone with big text: one pushed a contact line off the screen.
- Do not guess the gender of a `{{name}}`.
- A word can mean something else in the field: "disable" read as "broken" in a maintenance app.
- A reviewer tool can stop working. Check that it answers before counting on it.

## Cost

Not measured. Only new lines are sent, so the cost grows with the new text, not with the product. Making a first word list, and mending old text, are extra one-time work.

## Open questions

- **One outside reader or two?** Proposal: one by default, the configured `review_provider`, because a phase already has many checks. Two when a word list is first made.
- **Does a missing review stop the phase, or only warn?** Proposal: stop before the UI-SPEC is agreed, only in projects that set a second language.
- **How does it fit a project whose owner leaves the screen words to the builder?** (The flow resolves routine UX choices itself, also visible ones.)
  Proposal: that stays. The review replaces no question and adds none, besides the one about sending text outside.

## Done when

- A project with one language sees no change.
- A project with two cannot get its UI-SPEC agreed without a word list and a language review, and `gsdt-flow-next` names the missing step.
- Tests cover both cases, failing first. Docs and version are updated.

A native person's reading is still needed before a real launch. AIs do not replace it.
