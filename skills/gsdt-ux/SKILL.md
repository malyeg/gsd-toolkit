---
name: gsdt-ux
description: "Make screens easy for the people who use them. Three uses. design: before a screen is sketched, agree with the user who uses it and the 1–3 jobs they come to do, write them into <P>-LAYOUT.md and sketch the job as a click-through. review: after the build, judge each walked job against the ease rules, with a fresh helper as the first-time user. audit: on screens that already exist, walk their jobs with gsdt-ui walk and turn what is hard into a fix list. Use when gsdt-flow-next's layout or ui-look step names it, when the user says a screen or flow is hard to use, confusing, clunky or has bad UX, or asks to review, audit or improve the UX or usability of a screen."
---

# gsdt-ux — screens that are easy to use

A screen can look right and work, and still be hard: the user does not know
where to start, meets words they never use, is asked for things the app could
know, clicks and sees nothing happen. This skill is about that. Looks belong to
the design system and the layout rules; "does it work" belongs to the tests and
the verify walk.

Start it through the active provider's skill mechanism (Claude:
`/gsdt-ux design | review | audit …`; Codex: `$gsdt-ux …`), or read the part
the flow step names.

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

## design — before the sketch (the `layout` step)

The output is two things in `<P>-LAYOUT.md`: a `user:` line and `## Tasks`.
They are agreed with the user. Never write them alone.

1. **Read first**: the ticket, `<P>-CONTEXT.md`, the screens that exist. Ask
   only what they do not answer.
2. **Ask who** (one question at a time, plain words): who uses this, how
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
   its empty state. The variants differ in the steps (in the list, in a
   dialog, on its own page), not in colours: the look comes from the design
   system. Write the number of actions under each variant.
7. **The user tries each variant and picks.** Then make the tasks exact, as
   the winner has them: the names on its buttons and fields, `start:`, and
   `budget:` = the winner's number of actions. That number is what the user
   agreed to. The words in the tasks are the words on the built screen.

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

**The ease lines (`- E1:` … under `## T1 at 375px`)**. Open the job's pictures
in order and answer from them alone.

- **E1 is not yours to answer.** Give a helper that has not seen the code
  only this: the `user:` line, the job's name, and the pictures one at a time,
  WITHOUT the step labels (they give the answer away). For each picture it
  says what it would do next and how sure it is; then it sees the next picture.
  Compare with the step that was really taken. Where it guessed another thing,
  hesitated or gave up, the screen is not clear: that is the answer to write,
  `bad` when it could not go on. A small, cheap model is right for this; a
  first-time user is no expert. No helpers in this agent: do it yourself from
  the pictures only, and say so.
- **E2**: read every word in the pictures aloud as the user. A word they would
  not say is a finding.
- **E3**: between each picture and the next, what tells the user their action
  worked?
- **E4**: only in a walk that meets an error (else `n/a`): does the message
  name the field and the fix, and is what they typed still there?
- **E5**: for each field and each choice: what breaks if it is gone?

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
6. **Write the findings**, the most painful first. Each one: what the user
   meets (name the picture), why it is hard for this user, the change, and its
   size (words · layout · flow). Show the user the sheet and the list.
7. **After the user's yes**: small fixes (words, a default, a missing result)
   go to `gsdt-batch` as a list; a changed flow is a phase (`gsdt-idea`, then
   `gsdt-start`), because it needs a sketch the user can try.

## What it never does

- It never decides the user or the jobs alone, and never raises a `budget:`
  or writes `tasks: none` without the user's yes.
- It never lets the builder answer E1 when a fresh helper is available.
- It never opens the user's own browser, and in an audit never edits code.
