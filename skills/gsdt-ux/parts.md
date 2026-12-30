# gsdt-ux — the parts

One part per use. `gsdt-rules skill gsdt-ux --part <part>` prints the shared
text of SKILL.md, the part, and the shared parts that list it under
`applies:`. Read only that, not this whole file.

## `style` — the look, picked by eye (the `design-system` step)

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

## `design` — before the sketch (the `layout` step)

The output is two things in `<P>-LAYOUT.md`: a `user:` line and `## Tasks`.
The user comes from the personas file; the tasks are agreed with the user.
Never write the tasks alone.
A phase has one `<P>-LAYOUT.md`: a theme, a language or the phone gets a line in
it, never a copy of the file.

1. **Read first**: what is already agreed — `<P>-SPEC.md` (the approved
   requirements; its story says who does what), `<P>-BRIEFING.md`, the
   knowledge base (`.planning/domain/INDEX.md` and the topic it points to) —
   then the ask (`<P>-BRIEF.md`, or `<P>-TICKET.md` in an older phase),
   `<P>-CONTEXT.md`, the screens that exist. Ask only what they do not answer.
2. **Who: from the personas.** Run `gsdt-personas status`. Filled: run
   `gsdt-personas show` and take the person whose jobs fit these screens (two
   only when two kinds of user really use them). Write `user:` from them: name,
   role, and their situation (device, how often, what they are in the middle
   of). Do not ask the user who it is; say in one line whom you took, from
   `.planning/PERSONAS.md`. When no one fits, add the missing person to that
   file from the knowledge base and the requirements (as the `gsdt-film` skill
   teaches), say so in one line and go on. Missing or a stub: `gsdt-personas
   init`, fill it (people first, then their world), then the same. Ask the
   user, once, only when nothing the project knows says who uses these screens.
3. **Ask what for**: the 1–3 jobs they come to do, the most common first. Then:
   what goes wrong most (a missing value, nothing to show yet, no permission)?
   Is there anything that cannot be undone?
4. **Write it.** A job is named in the user's words, verb first. It starts
   where the user really starts (the list or the home page, not the form's own
   address) and ends at the proof that it worked. One task is the way the main
   job most often goes wrong.

   ```markdown
   user: Mona, front-desk lead, on the phone with a patient, 30 times a day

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

## `validate` — independent review before planning

Use `gsdt-screens validate <N>` to prepare the review. Give a fresh reviewer
the user, job, business constraints and a runnable sketch with realistic test
data. Withhold the proposed solution, step sequence and previous findings until
the reviewer tries it. Never let the designer sign their own review. When no
independent reviewer can run, state the gap and leave the review open.

1. Try the common task and a mistaken choice, then edit, cancel, return and
   repeat it. Record where attention, focus, selection or data was lost.
   Check empty and crowded states, long labels, relevant permissions, keyboard,
   phone and supported reading directions. For an agreed sketch skip, use the
   existing screen and proposed change. State what could not be tested.
2. Read the rationale only now. Challenge the pattern, hierarchy, density,
   labels, navigation, defaults, errors and recovery. Check the actual cost
   of repeated work. Apply “Pick the pattern” to every interaction, including
   parts missing from the handoff. Challenge inherited conventions too.
3. Separate explicit owner decisions from illustrative details. Recommend a
   simpler alternative with evidence. Resolve routine choices autonomously.
   Ask only about unresolved business rules, brand direction or material
   trade-offs. Record observations and findings in the generated review.
4. The reviewer marks each finding, with the reason. First question: **did this
   phase cause it or make it worse?**
   - `asked`: it breaks an agreed requirement, job or limit. Mend it.
   - `side effect`: something that worked is worse now. Take the cause away first:
     move or leave out the new thing where it does harm. New behavior only when
     that fails; the remedy then says `new:` and why nothing smaller works. An
     agreed line in the way is no such reason: ask the owner which one gives.
   - `next door`: it was there before and is no worse now, or it is a wish
     nobody asked for. Not into the sketch, the spec or the plan: state
     `later`, with a to-do.
   A wrong person, access, or lost or doubled data is never below medium:
   caused or made worse by this phase, it is always mended; older, the owner
   sees it at `ui-agree`. Other low findings and suggestions stay on this list.
   They are not mended and not written into the spec.
5. Mend medium or worse. A retest tries the mend and what it touched, nothing
   else; a stale note after your own mend asks for this, not for a new review.
   Write one line for each: `round: <n> | what was mended | what the retest
   found`. Rounds and retests of every stage go into the one
   `<P>-DESIGN-REVIEW.md` (the live audit: `<P>-UX-AUDIT.md`), never into a
   second file. Two rounds at most. A mend that still makes trouble then is taken
   back for a smaller cure, or the owner is asked; until then its row stays
   `open`, never passed. With only small findings open, stop: every change makes the
   review stale. In a phase planned in groups (`<P>-GROUPS.md`) the owner can also say
   "mend it before group N": state `before group <N>`, last cell
   `owner: name: before group <N> "<its title>": their words`. The
   groups before it are built, group N waits, and code opens the row again at its turn. Offer
   it when only screens of a later group are concerned. After the UI spec is written, check that it preserves the
   validated decisions. Do not approve a new interaction solely because it
   matches a reference.

A stale review may name what changed (layout, requirements, design system,
sketch, capture, code, probes). The names show where to look first. They never
prove a change is editorial and never narrow a new review: the full scope and all
recorded evidence stay. "No per-input record" means look at everything. After
the retest, copy `inputs:` and the `source:` lines the command prints by hand.

## `review` — after the build (the `ui-look` step)

`gsdt-ui check <N>` has walked each job and taken a picture after every step.
`gsdt-ui look <N>` lists the lines to answer.

**When the check fails**

- **C9, a step could not be done.** Often the word in the task is not on the
  screen. Do not rename the step to get through: the task's word was agreed
  with the user. Change the screen, or ask which word is right.
- **C10, more actions than the budget.** Cut a step. A higher `budget:` needs
  the user's yes.
- **C12–C14.** Reproduce the row edit, long option group or covered control
  at the reported size. Judge whether the user can see the result and finish
  without hunting. Record the impact and retest any fix on the same task.
- **C15–C19.** Reopen a draft and a filtered view. Distinguish deliberate
  resets from lost work. Compare summaries in the same scope and check that
  keyboard focus is visible and reading order matches the language.
  Use `at: 768` for tablet or `at: 375` with `height: 667` for a short phone.
  A quiet report still needs live exploration.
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
  Compare the prediction with the action taken. Mark a wrong turn or a
  dead end `bad` even if the helper succeeds on a second try. Record the
  tempting control and what it appeared to do. If the helper predicted a
  different valid route, verify that route before marking it `ok`. Record
  hesitation and investigate its cause. Start it as `gsdt-rules helper` says. If no helper can run, tell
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

`bad` keeps the step open: `gsdt-ui repair <N>` before changing anything (exit 1 = stop and show the owner), fix the page, `gsdt-ui check <N>`, `gsdt-ui look <N>`. A repair stays inside its finding: no new behavior, message or paragraph beyond it, shorter words before more words, and retest what it touched. A remedy that needs more is a to-do or the owner's call.
With a required live audit not yet current, first record the bad line, finish both reports, then repair (`gsdt-rules skill gsdt-design --part audit`, "The look and the live audit on one build").

## `audit` — screens that already exist

For a phase audit, use a fresh reviewer in a separate browser with test data.
Give them the person and goal without the steps, expected results or existing
findings. Try an unscripted route before reading any walk. Probe changes of
scope, lost drafts, dates, keyboard and phone controls. Record
mistaken choices.
Use separate visual and accessibility reviewers for risky work. No reviewer
can run: report the gap and leave the review open.

Use `gsdt-screens audit <N>` for the phase record. Record critical risks to
data, high-impact mistakes and medium repeated friction as open until retested
or accepted by the owner. Keep minor findings visible. Record the row, steps,
evidence, impact and remedy. Keep raw screenshots local. The reviewer never
changes code or submits live business data.
A stale audit names inputs as part validate does; only `retest` narrows it.

For an on-demand audit outside the phase, use the following read-only walk.

1. **Agree the screen and the jobs** with the user (design steps 2–3).
2. **Start the app** in a headless way (ask how if the repo does not say).
   Never the user's own browser.
3. **Write a walk file** in a temp folder: `url:`, `user:`, `## Sign in` when
   needed, `## Tasks` as in part design (the steps: below). Set each `budget:` to the fewest actions a
   good version would need.
4. **`gsdt-ui walk <file>`** walks the jobs and prints where the sheet and the
   report are. A step that fails is itself a finding (the user would be stuck
   there too): note it, change the file to get past it, run again.
5. **Judge each walk** with the ease rules, E1 by a fresh helper as in part review, and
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
file (the `gsdt-domain` skill, part audit).

## The look and the live audit on one build

applies: audit

- Open findings: ready for repair planning, still failing the gate.
- Coordinator: freeze build and capture, give each reviewer its own browser session and test data, take two separate reports, commit changes one at a time.
- The blind E1 helper and the audit: neither reviewer sees the other's findings.
- Two records stay two; the repair list cross-references look lines and audit ids; every verdict, severity, state, evidence and owner decision stays as written.
- Build changed mid-report: both judged on original inputs (stale rules).

- Before any change: `gsdt-ui repair <N>`; exit 1 = stop, show the owner. A repair adds no behavior, message or paragraph beyond its finding.
- Not this phase's doing, not critical: `later | outside: <why>; to-do: <where>`. Full audit: add `full: <capture>`.

The early audit (the look's build, pre-repair) is extra; it never replaces the audit after the repairs. After the combined repairs: the prescribed check, the look completed, every fixed finding retested, and a fresh reviewer's full independent audit of that build, where the audit sits today. Repairs after it keep the audit's rule: retest every fixed finding and what the fix touched on the new build, keep prior findings, record results before changing fingerprints; no further full audit is required (the reviewer may widen). A complete audit stands only while all its inputs are current.

## The steps of a task

applies: design, audit

Steps: `click: <name>` · `fill: <field> = <value>` ·
`select: <field> = <option>` · `press: <key>` · `see: <text>`. A name is the
text the user reads; `css=<selector>` only when there is none. `see:` is not an
action. `at: 375` (or `1440`) walks a job at one width; default both.
`tasks: none <reason>` when the screens have no job, with the user's yes.

Screens behind a login: a `## Sign in` section with `start:` and the steps
that sign a test user in. It runs once, first. Write a secret as `{env:NAME}`:
it is read from the environment and never written to a report.

## The ease rules

applies: review, audit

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

## Pick the pattern

applies: design, validate, review, audit

Most "popup or page?" questions have a known answer. Test these defaults and the project's
DESIGN.md against the job. Flag a harmful convention even in an approved
reference. On a phone use a full screen when a small panel would crowd controls. Your pick follows "The
pick is the easiest".

**Where a job happens**

| Use | When | Not when |
|---|---|---|
| In place (edit in the row, open in the list) | one simple value, or a frequent change that needs nearby context | it pushes the list around or needs room |
| Dialog (popup) | a short job with one outcome (up to about 5 fields); the page behind is the context and the user goes straight back to it; a last question before something that cannot be undone | long forms; the user must look something up elsewhere; it would open a second dialog; it needs its own address |
| Side panel | one item's details while the list stays in view; the user goes item after item | the item needs the full width, or has parts of its own |
| Own page | long or in parts (more than about 6 fields); the user may leave and come back; others need a link to it; it has its own tabs | a quick add: the user loses their place in the list |
| Steps (a wizard) | the order matters; later questions depend on earlier answers; done rarely | done daily: one form is faster |

Consult `gsdt-rules skill gsdt-design --part <topic>` for the reasoning and
tests behind a decision. Load only the relevant topic from `usability`, `forms`,
`visual`, `accessibility`, `scenarios` and `patterns`. Resolve routine choices.

**Short edits in a list.** If a row's Edit action opens a form at the bottom of
the list, judge the pattern as a finding: the user has to leave the item they
chose and hunt for the form. For a short edit, open a focused dialog on desktop
and return to the row; use a full-screen dialog on a phone when the available
space is tight. Keep a single-field edit inline. Give complex changes their own
page. After save or cancel, preserve the list's filters and pagination, return
focus to the edited row or its Edit action, and keep the user's scroll position.

During design and audit, explore with realistic data as well as the empty
state: open a short row edit near the bottom of a filtered list, cancel it, save
it, switch to another task and return, and inspect any draft. Check that calendar
views use consistent dates, labels and navigation, and that phone dialogs or
panels cover the screen cleanly without hiding their close, save or cancel
actions behind browser or device overlays.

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
