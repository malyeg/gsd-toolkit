# Designing and reviewing screens

Use **gsdt-design** for design decisions and independent reviews. Use
**gsdt-screens** to run the browser checks, prepare review records and see what
remains open.

## Starting a phase

The owner supplies goals, roles, business constraints, brand preferences and
significant trade-offs. Reuse answers from earlier phases. The designer chooses
routine interaction patterns and explains exceptions. For a list, test a short
edit from a filtered, scrolled page. A single value often works inline. A few
related changes can use a dialog. A side panel helps rapid comparison. A
multi-section task can justify a page. Verify that cancelling and saving return
to the expected item with the filters and keyboard focus intact.

Load only the relevant [standards](../skills/gsdt-design/standards.md) with
`gsdt-rules skill gsdt-design --part forms`. Other topics are `usability`,
`visual`, `accessibility`, `scenarios` and `patterns`. For a complete stage,
load `style`, `layout`, `validate`, `review` or `audit`.

## What happens in the flow

1. **Before specification**, finish the layout and sketch. Run
   `gsdt-screens validate 5` for Phase 5. A missing record creates
   `05-DESIGN-REVIEW.md` in the phase directory. The command returns 1 until
   the review passes. Fix and retest medium or worse. Once only low or
   suggestion findings are open, stop changing the sketch; they stay on
   the review's list, not in the UI specification. Give a fresh reviewer the job, constraints, realistic
   data and prototype. Withhold the rationale and known problems until the
   first attempt. Record the evidence, address findings and rerun validation.
   In a phase planned in groups, a finding about screens that a later group
   builds need not hold up the whole phase. When the owner says so, its state is
   `before group 4` and its last cell
   `owner: name: before group 4 "<title of group 4>": their words`. The flow then names
   `/gsd-execute-phase 5 --wave <n>`, one wave at a time, up to that group, and
   the guard refuses any other build (unless `ui_gates = off`). At the turn of group 4
   the finding is open again: `gsdt-ui agree 5 --review-no` gives it to the
   planner, a retest closes it, and the owner is asked for the yes to the changed
   screens. A mend that was forgotten never passes: neither the build of a later
   group nor `gsdt-finish`. The same holds for a row that nobody can read. When the
   groups are cut anew and the title is another one, the user is asked which group it
   is now. The limit: a group that keeps its title and gets other screens is not noticed.
   `gsdt-foreman` offers this as a third choice, recommended, and writes the row itself. It is offered
   only when each page in the finding's row is a page of a group in `05-GROUPS.md`, and the first group that
   builds one of them (or a plan the row names) is a later one. With words such as "all pages" there is no such choice.
   When the review goes back to an older one (`--no`, `--review-no`), the row goes along; when its number belongs to another
   finding there, it gets the next free one. In the foreman the row also comes back when a job leaves it out of a new review.
2. **After specification**, compare the UI specification with the validated
   interaction. For example, check that a proposed popup has not turned into
   a form below the table. Record the checked decisions and any corrections
   in `comparison:`. Replace `spec: pending` in the
   review with the digest printed by validation after that comparison. Rerun
   validation before agreement and planning.
3. **After implementation**, run the usual screen check and picture review.
   For walked jobs, C12 asks about short editors detached from their rows,
   C13 flags long choice groups with distant actions, and C14 asks whether a
   fixed overlay obscures the control just used. These observations prompt
   investigation. Record what actually happens at the reported size.
4. **Before acceptance**, run `gsdt-screens audit 5`. A fresh reviewer tries
   unscripted variations of the job in a running app with isolated data. Try
   a mistake, interruption, return and repeat. Compare summaries with detail
   views. Exercise keyboard navigation and relevant languages and sizes.
   Describe the unscripted route and result under `exploration:` in
   `05-UX-AUDIT.md` and rerun the command. If the reviewer or browser is
   unavailable, leave the audit open. Owner acceptance follows this review.
   The audit needs only a passed check, so when a review is required the flow
   asks for it early too: once the check has passed, a fresh reviewer audits
   the same build while the look is written, before anything is changed. Each
   reviewer has its own browser session and test data, and neither sees the
   other's findings. Record bad look lines and audit findings, finish both
   reports, then repair once from one list that cross-references both. The
   early audit (the look's build, pre-repair) is extra; it never replaces the
   audit after the repairs. After the combined repairs: the prescribed check,
   the look completed, every fixed finding retested, and a fresh reviewer's
   full independent audit of that build, where the audit sits today. Repairs
   after it keep the audit's rule: retest every fixed finding and what the fix
   touched on the new build, keep prior findings, record results before
   changing fingerprints; no further full audit is required (the reviewer may
   widen). A complete audit stands only while all its inputs are current. A
   build that changes while the reports are written makes both stale by the
   rules below. The order of the gates is unchanged: the owner test and a
   strict finish still need a complete look and a complete, current audit.
5. **Check progress** with `gsdt-screens findings 5`. It reads both records
   without creating them. A missing or incomplete stage remains visible.

The commands validate recorded evidence. The agent coordinates independent
review and browser exploration. A command alone cannot establish reviewer
independence, the truth of an observation or permission for an exception.

## Recording findings

Keep the generated keys. Write one concrete observation per prompt, explaining
any inapplicable check. Use `findings: none` with an empty Findings section
when no issues were found. Otherwise use `findings: listed` and put one row
per issue after the heading. Avoid extra pipes and table separators.

In a design review each impact cell begins with a mark and the reason, then `;`
and the impact: `asked: R3; …` (it breaks what was agreed), `side effect: …`
(this phase makes something worse) or `next door: …` (there before, or a wish
nobody asked for). `next door` is `later` with a to-do, or `accepted` with the
owner's words; the other two are never `later`. After each retest of a mend add
`round: <n> | what was mended | what the retest found` above `findings:`. Reviews without the `marks:`
line are from before this rule and stay valid.

```text
findings: listed

## Findings
D1 | high | /rooms | Edit row 2 on page 8 | form opened below 30 rows | side effect: the new form opens below the list; lost current record | use dialog | fixed | keyboard retest returned focus to row 2 on page 8
D2 | low | /rooms | Clear search | count remained dim | asked: R2; hard to scan | increase contrast | open | pending
```

Run `gsdt-ui repair 5` before changing anything for a finding or a bad look
line. It needs both reports of the build, lists what is open and counts the
round in `05-UI-ROUNDS.md`. After two rounds it exits 1 and the flow stops: the
owner picks another round (`--by "<who: their words>"`), a to-do or an
exception. The gate stays open either way, and the owner's yes ends the count.
A repair nobody recorded is recorded by the next check.

A real finding this phase did not cause can be `later`, with
`outside: <why this phase did not cause it>; to-do: <where it is saved>` in the
last column. Never a critical one, and never one the phase caused or made
worse. The owner sees the `later` findings of medium or worse at the yes; when
that list changes afterwards, the yes is asked again. A bad look line can end
with the same words, or with `owner: <name>: <reason>`.

Critical, high and medium issues block progress while open. Low issues and
suggestions remain visible. A fixed issue needs retest evidence. An accepted
exception needs an explicit owner decision in the last column in the form
`owner: name: decision and reason`. Waiving the final gallery does not resolve
findings. Keep existing rows when updating a review. Retest affected tasks
before copying a new input, specification or capture digest into the record.

## When a review is stale

`inputs:` is one digest over an ordered list: the layout, the requirements,
`DESIGN.md`, each sketch file and, for the live audit, the capture, the code
hash and the probes. Below it the record keeps one `source:` line per entry,
in the same order: a fixed label, then the entry as JSON (a path and its
digest, empty for a missing file, or the live value).

```text
inputs: 3f…
source: layout [".planning/phases/05-shop/05-LAYOUT.md","9a…"]
source: requirements [".planning/phases/05-shop/05-SPEC.md",""]
source: design-system [".planning/design/DESIGN.md","c4…"]
source: sketch [".planning/sketches/001 edit room/index.html","7d…"]
source: capture "cap1"
```

When the inputs change, the command uses the stored record only if it
reproduces the stored `inputs:`. It then names what changed, was added or was
removed, for example
`stale review (changed: layout, sketch; full review). Retest changes before updating inputs: …`.
A file without a record, or with an edited, partial, duplicated or reordered
one, says `no per-input record; full review` and names nothing. A review that
is current passes with or without a record. A changed UI specification keeps
its own message, also next to stale inputs.

Each full audit adds a line `full: <capture>`. When two captures have one and
only the capture, the code or the probes changed, the message says `retest`
instead of `full review`: every fixed finding and what the repair touched, on
the new build.

A UI specification that changed after the build, with nothing else open, is
compared and agreed once, just before the owner's yes. The owner test does not
wait for it. Approval and a strict finish do.

`DESIGN.md` that changed after the first plan was built, with everything else
in the record in order, does not stop the build: the plans add to it on
purpose. The message then says `the build changed it`. The build, its gap plans
and the owner test go on. After the verification, just before the owner's yes,
the flow asks once to compare only the changed lines. Approval and a strict
finish wait for that. A UI specification that changed after the verification is
compared at the same place. `DESIGN.md` changed before the first plan was
built, or together with the layout, the requirements or the sketch, asks for a
full review as before.

Apart from these cases, the names only show where to look first. They never mark
a change as editorial, never narrow the review and never refresh a digest. No file content
or diff is shown and no Git history is read. After the retest, copy the
`inputs:` line and the `source:` lines that `gsdt-screens validate` or
`audit` prints into the record by hand.

## Compatibility

New layout templates include `design-review: required`. Existing layouts
can opt in by adding that line or starting validation. An existing design
review also activates the checks. Keep using `gsdt-ui` and `gsdt-ux` where
already configured. The older skill calls the layout part `design`. Flow
instructions may use either command name. Projects with `ui_gates = off`
retain that setting. An owner-authorized skipped check with no prior audit
does not create a live audit. Record that absence of coverage.

For an existing application outside a phase use `gsdt-screens walk jobs.md`
and the audit guidance. This produces a local walk report without changing
phase records. Never submit live business data during exploration.

## Testing a return to work

Exercise both sides of a transition in a single job. The example assumes a
test directory with a search field and an entry that opens a detail view.
Adapt the actions to the application. Keep the user's task and normal route
intact. The walker never adds navigation or data changes on its own.

```text
### T2: Return to filtered rooms
start: /rooms
at: 375
height: 667
budget: 4
- fill: Find a room = West
- click: West wing
- press: Tab
- click: Back to rooms
```

Use a second task with `at: 768` for a tablet. Each task can set one optional
height from 320 to 1600 CSS pixels. The example changes only the walked task.
Page screenshots and acceptance scenarios retain their standard sizes.

| Question | Measured observation | Reviewer's follow-up |
| --- | --- | --- |
| C15 | A typed form field disappeared and returned empty or reverted | Confirm whether save, cancel or a change of scope explains the reset. Check for silent loss on Back. |
| C16 | A search field or filter reverted after returning | Verify selection, pagination, scroll position and keyboard focus as well. |
| C17 | Two visible, explicitly linked summaries disagree on a machine-readable number or date | Compare the same record, effective date and draft state. Read free-text summaries separately. |
| C18 | After a key press, the focused control's center is obscured or outside the viewport, or focus is outside a visible modal | Inspect the focus indicator and keyboard path, including Escape and return. |
| C19 | A page declaring a known RTL language starts with left-to-right main content | Check the actual language, mixed-direction labels, alignment and navigation order. |

State checks require a secure or loopback browser context, an observed edit
and a uniquely identifiable field. Per-walk comparisons use ephemeral salted
digests. Neither the values nor digests are included in these questions.
Underlying screenshots and written task steps can still contain entered data.
Use test data and keep captures private. These checks skip sign-in and the
owner test. If C12–C19 questions change, rerun `look` even if the pictures are
unchanged. Prior answers are shown for reference and require a fresh judgment.
