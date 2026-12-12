# Plan: screens that are easy to use (`gsdt-ux`)

Status: agreed 2026-12-05, built on branch `gsdt-ux`.

## The problem

The screens the flow produces look fine and work, but they are hard for the
people who use them. The UI gates of 0.3.0–0.14.0 are about looks (layout rules
R1–R10, pictures of the first load) and about function (deep verify, the UAT
walk). Nothing in the flow is about ease:

1. **Nobody designs the job.** The layout step sketches "this phase's main
   screen" in 2–3 looks, and the user picks by looks. No step writes down who
   the user is, what they came to do, or how few steps it should take.
2. **Nobody judges ease after the build.** Every rule of the look is a layout
   rule. `gsdt-ui check` sees the first load only, so the screen after a click,
   the error and the success message are never pictured or looked at.
3. **The agent that built the screen judges it.** It knows where everything is.
   A first-time user does not.
4. **Pages behind a login are not checked at all.** `ui_auth` (planned for
   0.4.1) was never built; several phases recorded `--skip "the tool has no
   login"`.

What is already there and stays: gsd-core's UI-SPEC plans the words and the
states (Copywriting Contract, UI Considerations), `/gsd-ui-review` scores
Copywriting and Experience Design, deep verify (on by default since 0.14.0)
proves the behaviours work.

## What we build

A skill holds the know-how; the flow steps demand its output; the machine
walks the jobs.

### 1. The job comes first: `user:` and `## Tasks` in `<P>-LAYOUT.md`

```markdown
user: a clinic receptionist, on the phone with a patient, uses this 30 times a day

## Sign in

start: /login
- fill: Email = {env:UI_USER}
- fill: Password = {env:UI_PASSWORD}
- click: Sign in
- see: Today

## Tasks

### T1: Book a visit
start: /visits
budget: 3
- click: New visit
- fill: Patient = Ada Lovelace
- click: Save
- see: Visit booked

### T2: Book a visit, name missing
start: /visits
budget: 2
- click: New visit
- click: Save
- see: Enter the patient's name
```

- `user:` — one line: who, how often, on what, what they know.
- `## Tasks` — 1–3 jobs, the most common first; one should be the way the main
  job most often goes wrong. A task is `### T<n>: <name>`, `start:` (a URL
  path), `budget:` (the number of actions the user agreed to, from the chosen
  sketch), optional `at:` (widths, default `375 1440`), then the steps.
- Steps: `- click: <name>` · `- fill: <field> = <value>` ·
  `- select: <field> = <option>` · `- press: <key>` · `- see: <text>`.
  A name is the text the user reads (button, link, tab, menu item, checkbox,
  label, placeholder); `css=<selector>` when there is no text. `see:` is not an
  action; the others are, and count against `budget:`.
- `## Sign in` (optional) — `start:` and steps, run once before anything else;
  every page and task then opens signed in. `{env:NAME}` in a value is read
  from the environment at run time and is never written to a report.
- `tasks: none <reason>` — a phase whose screens have no job (with the user's
  yes). `sketch: skip <reason>` already covers both.

Layout states, in order: `missing` → `skip` → **`nouser`** → **`notasks`** →
`nosketch` → `badsketch` → `nowinner` → `nopages` → **`badtasks`** (a task
that cannot be walked: no `start:`, no `budget:`, an unknown verb, …) → `ok`.
So the user and the jobs are agreed BEFORE the sketch, and the sketch is of the
job: each variant is the whole job from start to done, the variants differ in
the steps, and the user picks by trying them.

### 2. Ease rules next to the layout rules

`UX_RULES` in `src/ui.ts`, overridable in DESIGN.md with `- E<n>: …` lines
(the stub gets a `## Ease rules` section):

- E1 — A first-time user finds each next action without help.
- E2 — Plain words the user would say; no inside or tech terms.
- E3 — Every action shows a result the user can see.
- E4 — An error says what is wrong and how to fix it, and keeps what was typed.
- E5 — Asks only what the job needs: no extra fields, steps or choices.
- E6 — The user can go back, cancel or undo at every step; a wrong click loses
  nothing.
- E7 — Mistakes are stopped before they happen: pick instead of type; what
  cannot work is not offered.
- E8 — The same thing has the same name, look and place on every screen.
- E9 — A wait shows that something is happening.

E1–E5 were the first set; E6–E9 fill the gaps against the usual ten usability
rules (a way back, stopping mistakes, sameness, a sign of work). Not covered:
use with the keyboard only (the walker clicks), and tests with real people.

### 3. `gsdt-ui check` walks each job

After the pages, the runner walks every task at its widths in a fresh browser
context: open `start:`, do each step, take a picture of the screen after it.

- **C9** (failure, not waivable) — a step could not be done: nothing on the
  screen has that name, it could not be clicked, the `see:` text never showed,
  the start page did not load. The walk stops there, with a picture.
- **C10** (failure, not waivable) — the job takes more actions than `budget:`.
  The fix is fewer steps, or a new budget with the user's yes.
- Questions for the look: "nothing changed on the page after `click: X`"
  (no DOM change and the same address), "2 things are called X", "the page
  took 2.4 s to answer" (the last change the user could see came more than a
  second after the action; for E9).
- Uncaught page errors during a walk are C6, as on a page.
- No tasks and no `tasks: none` → listed under "Not checked" (fails under
  `ui_gates = strict`, like an unset `main_button:`).
- Sign-in fails → the check could not run (`status: error`), never a pass.

`<P>-UI-CHECK.md` gets `## Walks` (`T1 | 375 | name | actions | budget`) and
`## Walk shots` (`T1 | 375 | step | label | file`). The walk pictures are part
of the capture id, so a changed walk re-opens the look and the approval.

The sheet shows the jobs first: one strip of pictures per job and width, each
step labelled, the action count against the budget, and a link to try it.

Known limit: a walk changes the app's data (it really books the visit). The
next check may then picture a longer list, so the capture changes and the look
is asked again (old answers are shown as `was:`).

### 4. The look judges ease, with fresh eyes

`<P>-UI-LOOK.md` gets one block per walk, `## T1 at 375px`, listing the
pictures in order and one line per ease rule (`- E1:` …). E1 is answered by a
fresh helper that sees only `user:`, the job's name and the pictures, and says
at each picture what it would do next and where it got stuck. An agent with no
helpers does it itself from the pictures only, and says so.

### 5. gsd-core's interaction capture on by default

`gsdt-start` turns on `workflow.ui_interaction_capture` when unset, like
`deep_verify`: `/gsd-ui-review` then also looks at the screens after clicks.
It needs Chrome; without one gsd-core says so and goes on as before.

### 6. The skill `gsdt-ux`

`skills/gsdt-ux/SKILL.md`, provider-neutral, three uses:

- **design** — in the layout step: agree the user and the jobs, write them,
  choose the pattern for each part, sketch the job as a click-through, count
  the actions into `budget:`.
- **Try the hardest job first** — in the layout step, before the owner picks a
  sketch variant, a fresh helper tries the hardest job on the two best
  variants, with one mistake it must recover from; what it did is written under
  each variant in the sketch's README and shown next to the action counts. It
  is a habit the skill asks for, not a gate: nothing checks that the try
  happened.
- **Pick the pattern** — defaults for the choices that decide how a screen
  feels: in place / dialog / side panel / own page / steps; checkbox / buttons
  / dropdown / search; table or cards; pages or "load more"; tabs or sections;
  undo or confirm; where a result, an error, a wait and an empty list show.
  The sketch step settles these first and sketches only what stays open. No
  gate checks the choice; a wrong one is a finding of the look and the audit.
- **review** — in the look step: how to answer E1–E9, the fresh-helper recipe.
- **audit** — by hand, on screens that already exist, in any repo: write the
  user and tasks to a file, `gsdt-ui walk <file>`, judge, and hand the findings
  to `gsdt-batch` as a fix list.

### 7. `gsdt-ui walk <file>`

The same runner without a phase: `<file>` is LAYOUT-shaped (`url:`, `user:`,
optional `pages:`, `## Sign in`, `## Tasks`). It writes the pictures, the sheet
and a report into `--out <dir>` (default: a new folder in the temp dir) and
never into the repo. No gate reads it.

## Where it lands

| File | Change |
|---|---|
| `src/ui.ts` | `UX_RULES`, `uxRules`, `uiTasks` (parser), layout states, LAYOUT template, DESIGN stub, look keys and answers for `E<n>` |
| `src/ui-check.ts` | sign-in, the walker (C9, C10), report sections, sheet strips |
| `src/commands/ui.ts` | tasks into the job file, walk blocks in the look, `walk` subcommand, help |
| `src/commands/flow-next.ts` | layout step texts for the new states, look and approve notes |
| `src/guard.ts` | the strict layout message names the user and the jobs |
| `src/rules-text.ts` | the screens paragraph |
| `src/commands/start.ts` | `ui_interaction_capture` default |
| `skills/gsdt-ux/SKILL.md` | new |
| `skills/gsdt-flow/SKILL.md` | the new layout states |
| tests | `tests/ts/p4-ui*`, `p3-flow-next`, `p3-guard`, `p6-start`, `p5-doctor` goldens; `tests/node/ui.test.ts`, `ui-browser.test.ts` (+ fixture pages) |
| docs | `bin/gsdt-ui` header, `CLAUDE.md`, `README.md`, `docs/features.md`, `CHANGELOG.md` |

## Not in this build

- Several sign-ins (one per role). A task for another role signs in with its
  own steps.
- Resetting the app's data before a check.
- Wiring a third-party audit skill (jezweb `ux-audit` and others were read:
  whole-app sweeps, Claude-only, too heavy per phase). Its useful ideas — the
  first-time-user lens, counting the cost of a task, proof of interaction —
  are in the walker and the skill.

## Risks

- **More to fill in before the sketch.** Two things, agreed with the user in
  one short talk; `tasks: none` and `sketch: skip` remain.
- **A scripted walk proves the path exists, not that it is easy.** That is why
  the budget is agreed up front, the look has ease rules, and E1 comes from a
  helper that never saw the code.
- **The ease lines can be filled without looking**, like the layout lines. The
  user's approval of the strips is the gate.
