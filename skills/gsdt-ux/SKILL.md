---
name: gsdt-ux
description: "Make screens easy for the people who use them, in a look the user picked. Four uses. style: build one sample screen in three clearly different styles for the user to pick from, then the style page. design: before a screen is sketched, agree with the user who uses it and the 1–3 jobs they come to do, write them into <P>-LAYOUT.md, sketch the job as a click-through, and choose the pattern for each part (popup or own page, dropdown or search, confirm or undo). review: after the build, judge each walked job against the ease rules, with a fresh helper as the first-time user. audit: walk the jobs of screens that already exist with gsdt-ui walk and turn what is hard into a fix list. Use when gsdt-flow-next's design-system, layout or ui-look step names it, when the user wants style options, says a screen or flow is hard to use, confusing or has bad UX, asks to review, audit or improve the UX of a screen, or asks which UI pattern to use (a popup or a full page, tabs or one page, a wizard or one form)."
---

# gsdt-ux — screens that are easy to use

A screen can look right and work, and still be hard: the user does not know
where to start, meets words they never use, is asked for things the app could
know, clicks and sees nothing happen. This skill is about that. Looks belong to
the design system and the layout rules; "does it work" belongs to the tests and
the verify walk; "does it do what was agreed" to the owner test after the look
(`gsdt-accept`, the `gsdt-domain` skill, part accept).

Start it through the active provider's skill mechanism (Claude:
`/gsdt-ux style | design | review | audit …`; Codex: `$gsdt-ux …`).
In a flow step, check `gsdt-rules skill gsdt-ux --version`.
Reuse the whole skill if that version is still in your current session
context. Otherwise read the full file at the path printed by
`gsdt-rules skill gsdt-ux`. Follow the part named by the current gate.

Four ideas carry all of it:

1. **A screen exists for a job.** Name the person and the job before drawing.
2. **Every action costs.** Count them; agree the number; keep to it.
3. **Judge what the user sees**, from pictures in order, not from the code.
4. **You built it, so nothing surprises you.** A first-time user is judged by
   fresh eyes, never by the builder.

## The ease rules

Defaults; a project may change them in `.planning/design/DESIGN.md`
(`- E<n>: …`).

| | Rule | Hard | Easy |
|---|---|---|---|
| E1 | A first-time user finds each next action without help | three equal buttons; the action under a "⋯" menu | one clear main action where the eye lands |
| E2 | Plain words the user would say | "Create encounter", "Submit", "Invalid input" | "Book a visit", "Save visit", "Enter the patient's name" |
| E3 | Every action shows a result the user can see | Save, and the form just sits there | "Visit booked" beside what changed; the new row is in the list |
| E4 | An error says what is wrong and how to fix it, and keeps what was typed | "Error 422"; the form is emptied | the message at the field, in plain words; the rest untouched |
| E5 | Asks only what the job needs | 9 fields, 6 never used; a confirm for a thing that can be undone | defaults, the last choice remembered, the rest under "More" |
| E6 | The user can go back, cancel or undo at every step; a wrong click loses nothing | no Cancel; Back empties the form; Delete is final at once | Cancel beside Save; "Visit deleted · Undo"; a draft is kept |
| E7 | Mistakes are stopped before they happen | a date typed as free text; a slot offered that is already taken | a date picker; taken slots are not shown, or say why |
| E8 | The same thing has the same name, look and place on every screen | "Visit" here, "Appointment" there; Save left on one form, right on the next | one word per thing; the main action always in the same place |
| E9 | A wait shows that something is happening | Save, and two seconds of nothing | the button says "Saving…" and cannot be pressed twice |

## The pick is the easiest

When you pick or recommend an option, yours is the one that is easiest for
the person doing the job: the fewest steps for the real job, the next step
always clear, a mistake caught early and easy to undo, right in the user's
language and reading direction. How other products do it is evidence, not the
reason. How much work an option takes to build only breaks a tie. Say the pick
first, and why in one line. For sketch variants the evidence is what the helper
saw in "Try the hardest job first" (design, step 7), next to the action
counts: fewer clicks do not win over a variant where the helper got lost.

## Pick the pattern

Most "popup or page?" questions have a known answer. Use these defaults; the
project's DESIGN.md and its design system win where they say otherwise. On a
phone a dialog or a side panel becomes a full screen. Your pick follows "The
pick is the easiest".

**Where a job happens**

| Use | When | Not when |
|---|---|---|
| In place (edit in the row, open in the list) | 1–3 fields; the user needs what is around it; done many times a day | it pushes the list around or needs room |
| Dialog (popup) | a short job with one outcome (up to about 5 fields); the page behind is the context and the user goes straight back to it; a last question before something that cannot be undone | long forms; the user must look something up elsewhere; it would open a second dialog; it needs its own address |
| Side panel | one item's details while the list stays in view; the user goes item after item | the item needs the full width, or has parts of its own |
| Own page | long or in parts (more than about 6 fields); the user may leave and come back; others need a link to it; it has its own tabs | a quick add: the user loses their place in the list |
| Steps (a wizard) | the order matters; later questions depend on earlier answers; done rarely | done daily: one form is faster |

**Picking a value**

| Choices | Use |
|---|---|
| yes / no | a checkbox; a switch only when it takes effect at once, with no Save |
| 2–5 | all visible: radio buttons or a row of buttons |
| 6–15 | a dropdown |
| more, or not known ahead | a search box that suggests as the user types |
| several of a few (up to about 7) | checkboxes; more: a multi-select with search |
| a date | a picker the user can also type into; a birth date is typed |

The most likely value is filled in already.

**Showing many things**

- A **table** when the user compares or sorts across columns; **cards** when
  each thing is a picture and a few facts. On a phone a table becomes a list:
  two or three key facts per row, the rest behind a tap.
- **Pages** when the user looks for one item or comes back to a place;
  **"Load more"** for browsing; endless scroll only for a feed. More than
  about 20 items: search or filters.
- **Tabs** for 2–6 views of the same thing, used one at a time. Never tabs
  for steps in an order, and not when the user compares across them: then
  sections on one page.

**Telling the user**

- **The result of an action** shows where it happened. A message that goes
  away by itself (a toast) only for "it worked", never for an error.
- **Undo or confirm.** If it can be undone, do it and offer Undo. A confirm
  only for what cannot be undone: it names the thing ("Delete Ada Lovelace's
  visit?") and its button is the verb ("Delete visit"), never "OK".
- **A field error** sits at the field, in words, shown when the user leaves
  the field or saves, not while they type. Typed values stay.
- **A button that cannot work yet**: keep it pressable and say what is
  missing, or put the reason beside it. A grey button with no reason is a
  dead end.
- **Save.** A form has a Save button. A setting that is one switch saves at
  once and says "Saved". Never both kinds on one screen.
- **Nothing to show yet**: say what will be here and offer the first action.
- **A wait**: under a second, nothing; longer, a sign of work at the place
  the result will appear; over ten seconds, progress, and the user can go on.
- **A label** stays above its field; grey text inside a field is a hint, not
  the label. One main action per screen, named verb + thing ("Save visit");
  an action that destroys is not beside it and not in its colour.

## style — the look, picked by eye (the `design-system` step)

Once per project, before `.planning/design/DESIGN.md` is filled. The user
picks the look from built pages, not from words. The step's states come from
`gsdt-flow-next`; this part says how to do them well.

1. **One sample screen, three times.** Take the product's main screen, the
   one its main job happens on, with real words and real-looking data, never
   lorem ipsum. Build it three times with `/gsd-sketch`, one variant per
   style. gsd-core's sketch may offer two: make three. Its README lists them
   under `## Variants` (`- **A: name** — …`); the step counts them there.
2. **Make them really differ.** Three shades of one look is not a choice.
   Move each option along these axes, and say in one line per option where
   it sits:
   - color mood: calm and muted, bright and bold, dark, warm or cool;
   - type personality: a neutral sans, a sans with character, a serif for
     headings, a mono touch;
   - density and spacing: airy, with large type, or compact, many rows on a
     screen;
   - shape and corners: square and sharp, softly rounded, pill buttons;
   - depth: flat with lines, or cards with shadows.
3. **Start each from a real system.** Take each one from a real design system
   (https://styles.refero.design has them written for AI: colors, type,
   spacing), not a blank page. Choose the fonts on purpose
   (https://www.fontshare.com, Google Fonts), never the default stack.
4. **Look at each at 375 and 1440 px** before you show them. An option that
   breaks on a phone is not an option yet.
5. **The user opens them and picks** one, or names the parts to mix ("the
   colors of A, the type of C"). A mix is built as a new option and shown
   again: never mix in words. Mark `winner:` in the sketch's README, and write
   the folder in `style:` of DESIGN.md. A look the project already has (a
   brand book, a UI kit, screens in the code): `style: existing <where it
   is>`, and no options; only on the user's word, and the reason says who
   said it. When you say which option you would pick, follow "The pick is the
   easiest".
6. **Fill DESIGN.md from the winner**, with the user: references, tokens,
   components, page templates; then delete its stub line.

**The style page.** The phase builds one page of the app that shows the whole
design system, and names it in `style_page:` of DESIGN.md (a path like
`/style`). It holds every color (with its token name), the type scale, the
spacing steps, the radius and the shadows; and each base component in its
states: buttons (main, second, the one that destroys, disabled), inputs with
a label, a hint and their error state, a select, a checkbox, a card, a list or
table row, an empty state, and a message (it worked, it failed). List the
page in `pages:` of the phase's LAYOUT so it is checked like any page.

**C11, held to the style page.** From then on `gsdt-ui check` reads the colors
and fonts every page paints and holds them against the style page: a color
or font that is not on it is a finding. It reads text colors, backgrounds
that are not see-through, borders with a width, and the first font of each
stack; any color syntax is turned into `#rrggbb`, and a see-through color
counts as its solid one. It does not read pictures, SVG, gradients, shadows,
`::before` / `::after`, or states the page is not in (hover, focus): look at
those yourself. In a walked job it reads every step, so a popup or an error
counts too. The fix is to use a color or font of the design system, or to add
the new one to DESIGN.md and the style page. A `waive:` (it names the color or
the font as the target) needs the user's yes, like every waiver; the reason
says who said it.

## design — before the sketch (the `layout` step)

The output is two things in `<P>-LAYOUT.md`: a `user:` line and `## Tasks`.
They are agreed with the user. Never write them alone.

1. **Read first**: what is already agreed — `<P>-SPEC.md` (the approved
   requirements; its story says who does what), `<P>-BRIEFING.md`, and the
   knowledge base (`.planning/domain/INDEX.md` and the topic it points to) —
   then the ask (`<P>-BRIEF.md`, or `<P>-TICKET.md` in a phase from before, when
   there is one), `<P>-CONTEXT.md`, the
   screens that exist. Ask only what they do not answer.
2. **Ask who** (one question at a time, plain words). First say, in one or two
   plain sentences, which screens this is about and what they are for; then
   ask. When the files already answer who uses them, say what they say and
   where (the file), and ask the user only to confirm or correct it. Never
   offer a guess as if it were known: what no file answers, ask, or look it up
   in a source the project trusts (the knowledge base's sources, the products
   it names) and give the link. Ask: who uses this, how
   often, on what (phone, desk), what they already know, and what they are in
   the middle of when they open it (in a hurry? someone waiting?).
3. **Ask what for**: the 1–3 jobs they come to do, the most common first. Then:
   what goes wrong most (a missing value, nothing to show yet, no permission)?
   Is there anything that cannot be undone?
4. **Write it.** A job is named in the user's words, verb first. It starts
   where the user really starts (the list or the home page, not the form's own
   address) and ends at the proof that it worked. One task is the way the main
   job most often goes wrong.

   ```markdown
   user: a clinic receptionist, on the phone with a patient, 30 times a day

   ## Tasks

   ### T1: Book a visit
   start: /visits
   - click: New visit
   - fill: Patient = Ada Lovelace
   - click: Save
   - see: Visit booked

   ### T2: Book a visit, name missing
   start: /visits
   - click: New visit
   - click: Save
   - see: Enter the patient's name
   ```

5. **Cut steps before anything is drawn.** For every step ask: can the app
   already know this (a default, the last choice, today's date)? Can two steps
   be one? Can it wait until after the job is done? Must the user decide, or
   can we? What is left is the job.
6. **Sketch the job, not a screen.** Run the sketch step on the main job. Each
   variant is the whole job, clickable from start to done, with its error and
   its empty state. First take each choice "Pick the pattern" settles (where
   the job happens, how a value is picked, undo or confirm) and say it in one
   line with its reason; do not make a variant of what the table decides. The
   variants are for what stays open (two rows fit, or the user doubts the
   default): they differ in the steps (in the list, in a dialog, on its own
   page), not in colours: the look comes from the design system. Write the
   number of actions under each variant.
7. **Try the hardest job first, then the user picks.** Before the user is
   asked, do the next section on the two best variants. Show the options with
   what the helper did, next to the action counts. The user tries each variant
   and picks. Say which one you would pick first, and why in one line ("The
   pick is the easiest"); it must fit what the helper saw, or say why it does
   not. Then make the tasks exact, as
   the winner has them: the names on its buttons and fields, `start:`, and
   `budget:` = the winner's number of actions. That number is what the user
   agreed to. The words in the tasks are the words on the built screen.

**Try the hardest job first.** Fewer clicks do not make a layout easy. Before
the owner picks, someone who has never seen the sketches tries it.

- Pick the hardest of the 1–3 jobs in `## Tasks` (the most steps, or the one
  where a mistake costs most), and one realistic mistake in it: a wrong field
  value, the wrong item picked, a step done too early.
- For the two most promising variants, start a fresh helper (`gsdt-rules
  helper` says how in your agent). It has seen only: who the user is
  (`user:`), the job in the user's words, and that one sketch. Never the layout file's notes, your reasoning or
  the other variant.
- The helper does the job in the sketch as that user, makes the named mistake
  on purpose at the named point, and tries to recover. It reports only what it
  did: finished without help (yes/no); each wrong turn (where it went, why it
  looked right); whether and how it recovered from the mistake; the one thing
  it looked for and could not find.
- Write those lines, short and unedited, in the sketch folder's `README.md`,
  under the variant's `- **A: name**` line, indented, as plain lines (not
  bullets that start with bold) starting `tried:`. The variant count and
  `winner:` read the file as before and skip them.
- Show the owner the options with these lines next to the action counts.
- It is one try by a helper, not a user test. If no helper can run, say so
  and show the options without it; never invent what a user would do. Skip it
  only for a small change to an existing screen, when the sketch is skipped.

Steps: `click: <name>` · `fill: <field> = <value>` ·
`select: <field> = <option>` · `press: <key>` · `see: <text>`. A name is the
text the user reads; `css=<selector>` only when there is none. `see:` is not an
action. `at: 375` (or `1440`) walks a job at one width; default both.
`tasks: none <reason>` when the screens have no job, with the user's yes.

Screens behind a login: a `## Sign in` section with `start:` and the steps
that sign a test user in. It runs once, first. Write a secret as `{env:NAME}`:
it is read from the environment and never written to a report.

## review — after the build (the `ui-look` step)

`gsdt-ui check <N>` has walked each job and taken a picture after every step.
`gsdt-ui look <N>` lists the lines to answer.

**When the check fails**

- **C9, a step could not be done.** Often the word in the task is not on the
  screen. Do not rename the step to get through: the task's word was agreed
  with the user. Change the screen, or ask which word is right.
- **C10, more actions than the budget.** Cut a step. A higher `budget:` needs
  the user's yes.
- **"Nothing changed on the page after …"** The user clicked and saw nothing.
  Give the action a visible result.
- **"2 things are called …"** The user cannot tell them apart. Rename one.
- **"The page took … s to answer"** The pictures show only the end. Do the
  step yourself (headless) and watch the wait: that is the answer to E9.

**The ease lines (`- E1:` … under `## T1 at 375px`)**. Open the job's pictures
in order and answer from them alone.

- **E1 is not yours to answer.** Give a helper that has not seen the code
  only this: the `user:` line, the job's name, and the pictures one at a time,
  WITHOUT the step labels (they give the answer away). For each picture it
  says what it would do next and how sure it is; then it sees the next picture.
  Compare with the step that was really taken. Where it guessed another thing,
  hesitated or gave up, the screen is not clear: that is the answer to write,
  `bad` when it could not go on. A small, cheap model is right for this; a
  first-time user is no expert. Start it as `gsdt-rules helper` says. If no helper can run, tell
  the user and stop: never answer E1 yourself. For Codex, settle approval for the full set of briefs and screenshots before
  queuing any helper calls. If the host refuses a transfer, stop and give
  the user its reason.
- **E2**: read every word in the pictures aloud as the user. A word they would
  not say is a finding.
- **E3**: between each picture and the next, what tells the user their action
  worked?
- **E4**: only in a walk that meets an error (else `n/a`): does the message
  name the field and the fix, and is what they typed still there?
- **E5**: for each field and each choice: what breaks if it is gone?
- **E6**: in each picture, where is the way out (Cancel, Back, close)? After
  the last step, how would the user take it back? A job that ends in something
  that cannot be undone: was there one clear question before it?
- **E7**: for each thing typed or chosen: could the user get it wrong? Could
  the screen have offered only what works?
- **E8**: one word per thing across the pictures, and the same as on the
  screens the app already has; the main action in the same place each time.
- **E9**: only where the check asked about a slow answer, or a picture shows
  a wait (else `n/a`): what showed the user it was working, and could they
  press twice?
- **The pattern**: a job that sits in the wrong one (a long form in a popup,
  a daily job in a wizard, a confirm where Undo would do) is `bad` under the
  rule it breaks, most often E5 or E6, and names the row of "Pick the
  pattern".

A walk shows one path. If the phase builds an empty list, a long wait or a
"not allowed" screen that no task meets, open it and say what you saw in the
answer.

`bad` keeps the step open: fix the page, `gsdt-ui check <N>`, `gsdt-ui look <N>`.

## audit — screens that already exist

For any repo, by hand, when the user says a screen is hard to use. It writes
nothing to the repo and changes no code.

1. **Agree the screen, the user and the jobs** with the user, as in design
   steps 2–3, shorter.
2. **Start the app** in a headless way (ask how if the repo does not say).
   Never the user's own browser.
3. **Write a walk file** in a temp folder: `url:`, `user:`, `## Sign in` when
   needed, `## Tasks` as above. Set each `budget:` to the fewest actions a
   good version of this job would need: the check then shows the gap.
4. **`gsdt-ui walk <file>`** walks the jobs and prints where the sheet and the
   report are. A step that fails is itself a finding (the user would be stuck
   there too): note it, change the file to get past it, run again.
5. **Judge each walk** with the ease rules, E1 by a fresh helper as above, and
   count: actions against the budget, fields asked, choices to make, dead ends.
   Hold each part against "Pick the pattern" too: a wrong pattern is a finding
   of size "flow".
6. **Write the findings**, the most painful first. Each one: what the user
   meets (name the picture), why it is hard for this user, the change, and its
   size (words · layout · flow). Show the user the sheet and the list.
7. **After the user's yes**: small fixes (words, a default, a missing result)
   go to `gsdt-batch` as a list; a changed flow is a phase (`gsdt-idea`, then
   `gsdt-start`), because it needs a sketch the user can try.

Whether the screens do what was agreed, not how easy they are, is the owner
test: `gsdt-accept audit` takes the same kind of walk file and a requirements
file (the `gsdt-domain` skill, part accept, "audit").

## What it never does

- It never decides the user or the jobs alone, and never raises a `budget:`
  or writes `tasks: none` without the user's yes.
- It never picks the look for the user, and never waives a C11 finding or
  adds a color or font to the design system without the user's yes.
- It never lets the builder answer E1: no fresh helper, no answer (tell the
  user).
- It never opens the user's own browser, and in an audit never edits code.
