---
name: gsdt-flow
description: "Drive one GSD phase through the provider-neutral resumable order. Run one step by default, continue through successive steps with --auto, or preview the phase with --dry-run. gsdt-flow-next is the authoritative state machine and command-level guard."
---

# gsdt-flow — one phase, in order, resumable

Start this installed skill through the active provider's supported mechanism.
Claude may use `/gsdt-flow [<N>] [--auto]`; Codex uses `$gsdt-flow [<N>] [--auto]`. The phase number is
optional: with none, `<N>` is the number in the current branch `phase-<N>-*`
(precondition 1) — take it from there and never ask the user for it. The shell
entrypoint is `gsdt-flow-next <N>` for every provider: always pass the number, also
when the user gave none (the fresh-session watch reads it from that call).

You are the driver. Use this agent's real skill invocation mechanism when the
named GSD skill is installed. If it has no direct skill-chaining interface,
follow the `run=` text as a natural-language phase instruction and clearly
print the next step when a capability is unavailable. In Codex, a `run=` line of the
form `/gsd-x args` or `/gsdt-x args` means: call the skill of the same name with `$` in
place of `/` (`$gsd-x args`, `$gsdt-x args`). Never invent a universal
provider-native invocation API. Run steps in order. The planned approval
gates are the tech stack (the Foundation phase of a new project), the
requirements (in a repo with a knowledge base), discussion, the
design system (the user picks one of three style options) and sketch plus
screen approval when the phase has screens, and
independent review;
the UI/no-UI choice may also need a user answer.
The order comes from `gsdt-flow-next`, which reads the phase folder — so the
same command resumes a half-finished phase after a crash or a `/clear`.

## Preconditions (check, do not assume)

1. You are inside the phase worktree: `git branch --show-current` is
   `phase-<N>-*` (no number given: this is where `<N>` comes from). If not, stop and relay
   `gsdt-start -p <N>` to the user (no number known: `gsdt-list` shows the phases) —
   never do phase work from the main checkout.
2. `command -v gsdt-flow-next` exists (toolkit installed). If not, relay the install line from the toolkit README to the user.

## Choose the scope of this invocation

- **Default:** Run one current workflow step. Finish its required work, including its helpers and evidence. Report the result and the next step, then end the turn. Running the skill again resumes from the phase artifacts.
- **`--auto`:** Run successive workflow steps until a required owner decision, a blocker, or `step=done`. Continue after a decision only when the owner supplies it. The flag applies to this invocation and its automatic session handoffs. A new invocation without the flag runs one step.
- **`--dry-run`:** Show the remaining steps and stop, even if `--auto` is present.

For example, `/gsdt-flow 7` runs the current step for phase 7. If it completes planning, report that review is next and stop. `/gsdt-flow 7 --auto` can start that review immediately and must still present its findings to the owner.

## Run the current step

On entry or after an interruption, run `gsdt-flow-next <N> --checkpoint` with
the same UI flag as the session. Tell the user how many plans have summaries,
the current gate, and what you are doing next. Use the phase artifacts for this
report even when the position or totals in STATE.md disagree.

```
Bash: gsdt-flow-next <N> [--ui|--no-ui] [--auto]
```

Pass `--auto` to an executable next-step query only when this skill was invoked with `--auto`. Omit it from checkpoint and preview queries. Never forward this flag to a GSD subskill.

Read `step=`, `run=`, `then=`, `stop=`, and `note=`.

A `fresh=<step>` line means this step starts in a fresh session: end your turn
now with one short line ("starting a fresh session for <step>"), do nothing
else, and do not run `run=`; the launcher opens a new session on this step.

Start the selected step immediately. Honor the approval gates below in both modes.
A `then=` instruction that finishes the current step, such as committing its evidence, belongs to that step. If it starts a different step, apply the invocation mode before running it. When an invoked GSD skill reaches its next-step suggestion or configured auto-advance, return control to this driver before launching another step. Keep the project's GSD settings intact. `gsdt-flow-next` decides what comes next.

Never end your turn while a helper of the step still runs (a planner, a
checker, a reviewer): wait for its result. In a headless run (`claude -p`,
`codex exec`) launch step helpers in the foreground. If the host returns a
task handle, wait on it until completion and read the result before ending
the turn or advancing the flow.

For a plan review, run a printed `--recover-review` command directly in the worktree.
Commit the restored phase review and present the verified findings at the usual
owner stop. For a fresh external GSD Core review, get a directory with
`gsdt-flow-next <N> --review-run-dir` before dispatching. Give the review helper
that exact path in its instructions. In the Core review workflow's
`gather_context` step, use this path as `RUN_DIR` in place of the `mktemp`
command. Pass it to every native lane command and keep it until the phase
review is saved. If the slash command cannot pass the path to the helper,
follow its installed workflow with the explicit directory in the review session.
If project source changes prevent a durable run, use the installed workflow's
normal run directory and continue the review.
On interruption, call `gsdt-flow-next` before launching any reviewer again.

Before working on a step that names a toolkit skill, check
`gsdt-rules skill <name> --version`. Reuse it when you previously read the
whole skill at that version and still have it in this session's context.
Otherwise read the whole file at the path printed by `gsdt-rules skill <name>`.
Reload after a version change, in a new session, or whenever the full skill or
its version was lost, including after compaction. Keep the loaded version in
your current context. After a state change, consult the phase artifacts and the next-step query before doing further work. A changed gate is a stopping point in single-step mode, including when a fix reopens an earlier gate.

Use `gsdt-domain` for `study`, `draft`, `gap-review`, `approve`, `keep` and
`acceptance`, `gsdt-ux` for `design-system`, `layout` and `ui-look`, and
`gsdt-stack` for `stack`.

### Planning scope and technical research

For each behavior change or bug fix, mark its implementation task for TDD
with `tdd="true"` or use a dedicated `type: tdd` plan. Give the executor
the observable failing case and the test command. Execute the test, confirm
the intended failure, implement, rerun to green, then refactor. Carry the
command and both observed outcomes into the summary and review.

Start from the approved brief or SPEC, locked decisions, relevant project code and existing test commands. For each task, name the agreed outcome it delivers or protects and how to verify it. Reuse existing requirement IDs or plain language from the brief. When a task uses a worked example, recompute its expected result and check its units against the brief. For numeric examples, carry the named expected field and unit into the plan and test. Run `gsdt-reqs examples <N>` to find conflicting values. Pass the approved outcome and these checks to the planner and reviewer. If this is enough to write an executable plan, write it now.

When an implementation choice is genuinely open, state the question, which decision its answer changes, and the observable check. Try the closest project example, the relevant public API documentation, or a minimal executable probe. Inspect dependency source only if those cannot resolve the question and the answer matters to the phase. Stop as soon as the decision is supported. Pass the same question and stopping condition to any researcher. If broader research is warranted before the plan is written, query the same plan gate with `gsdt-flow-next <N> --research`, preserving the invocation's UI and auto flags. If the project disables the upstream research hook, use a focused project check. A full research pass requires enabling the hook. Record the result once in the existing phase artifacts.

Apply the same scope check during review, replanning and gap closure. For each proposed addition identify the agreed behavior, necessary prerequisite, or concrete correctness, security or accessibility risk it protects, and what would fail without it. Keep substantiated findings and their severity. If the proposal only broadens a checker, adds a hypothetical feature, or anticipates a future phase, record the reason in the review disposition and keep it outside the current plan. A draft or a reviewer's suggestion alone cannot expand approved scope.

### Before a product decision reaches the owner

Use the product behavior check in the `gsdt-domain` skill at requirements approval, discussion, replan and UAT. First check the source requirement and previously approved decisions. Apply an existing answer when it settles the question. For a genuinely open product choice, use the product comparisons the project or owner requested. Give the decision-specific behavior and source link, your recommendation for this product, and the trade-off **in the first question**. If the preferred comparator is inconclusive, say what you checked and include any relevant evidence from another requested comparator. For evidence about an adjacent feature, name the feature and explain the limit of the comparison. Reuse relevant evidence already in the briefing or decision log and carry new evidence into that record. Ask directly for facts only the owner knows. This applies even when technical planning research is skipped.

During `discuss`, include the following checker guidance in the process notes
of `<P>-CONTEXT.md`, which GSD Core supplies to each plan checker. For
`plan`, `replan`, and `gaps`, also pass the rule in the handoff to
`gsd-plan-phase` and its plan checker. A wording suggestion that changes no
task, prerequisite, owner decision, observable outcome, or verification is
**INFO**. State the suggestion once. GSD Core accepts an INFO-only result
without another revision. For example, moving an implementation location out
of a truth whose outcome is already explicit is editorial. A missing observable
outcome, conflicting phone layout, or check that can pass when behavior is
broken still needs correction. Keep deterministic probe warnings, blockers and
unclassified findings at their original severity. Preserve the independent
review and the owner's decision on its findings.

| step | what you do |
|---|---|
| `study` | The `gsdt-domain` skill, part study: learn the field and write `<P>-BRIEFING.md` with `level:` on its first lines. It runs alone, without stopping for the user; then commit it and show a five-line "what I learned". The user changes the level with a word ("study this fully", "light", "skip"); `skip` only on the user's word, with a `reason:` line that says who said it. |
| `draft` | The `gsdt-domain` skill, part draft: write `<P>-REQS-DRAFT.md` yourself, in gsd-core's SPEC format, with marked guesses and at most 10 owner decisions. Never name it `<P>-SPEC.md`. Commit it. |
| `gap-review` | The `gsdt-domain` skill, parts draft and review. Run `run=` (`gsdt-reqs review <N>`) when there is one. Exit 3 = the reviewer could not run or its answer does not count: do not wait — a fresh helper (`gsdt-rules helper`) that has not seen you make the draft reviews it (`--print-brief`, then `--from <file> --reviewer "<agent> (fallback: <why>)"`). A `full` phase gets a second review by a fresh helper, also started as `gsdt-rules helper` says, handed in with `--from <file> --second` (or `--no-second "<who said it: their words>"`, only on the user's word), and the draft is not touched until both are in. Then check each finding against its source, fix the draft, write one line per finding under `## Answers`, commit. You never review your own draft: if no helper can run, tell the user and stop. |
| `approve` | Write `<P>-REQS-SHEET.md` (the skill, "The sheet and the yes"), commit it, and **stop**: show it to the user and wait for the yes. After the answers: write them under `## Your answers` in the sheet, in their words with the date, update the draft with what they change, commit; then `gsdt-reqs approve <N>` and commit. It refuses a draft that has not changed since the answers were recorded in the sheet (a fix made while answering the user's questions does not count); when the answers change nothing (every answer the recommended one), `gsdt-reqs approve <N> --as-written "<why>"`. With no `<P>-SPEC-APPROVAL.md`, a new session shows the sheet again and asks again: never take a yes from memory. A reopened `approve` (the SPEC changed after the yes): show what changed (`git diff` of the SPEC), ask, approve again. |
| `stack` | Only in the roadmap's "Foundation" phase of a repo with no code yet: the owner chooses the tech stack before discuss and the plan. The `gsdt-stack` skill says how. Run `run=` when there is one (`gsdt-stack init` makes the stub of `.planning/STACK-CHOICE.md`); ask the owner for their givens first (accounts they pay for, who maintains it, budget, deadline, where the data lives), then show 2–3 options per part in plain words with your pick, the hard-to-change parts one question at a time; fill the file, delete its stub line, commit. Then **stop**: show the owner the filled choices and wait for the yes; only after it `gsdt-stack approve --by "<who / their words>"`, then commit. `.planning/research/STACK.md` is a proposal, never the decision. A reopened `stack` (the parts changed after the yes): show old → new and what switching costs, ask, approve again. After the yes, discuss writes into `<P>-CONTEXT.md` the line `Stack: .planning/STACK-CHOICE.md @ <the first 12 characters of hash:>` and then each part as a locked decision, and the plan follows it: gsd-core's planner reads CONTEXT.md, never the choice file. |
| `discuss` | First read `<P>-BRIEF.md` (the agreed brief, saved by `gsdt-start --brief`) or, in a phase from before, `<P>-TICKET.md` in the phase folder when it is there (also when resuming): it is the agreed scope. With a knowledge base, also read `<P>-BRIEFING.md` and `<P>-SPEC.md` first: gsd-core takes the SPEC as the locked requirements and asks only what is left; do not ask again what they answer. Carry it into discuss and do not ask again what it already answers. In the Foundation phase with an approved stack, `note=` names `.planning/STACK-CHOICE.md` and the exact line to write: `Stack: .planning/STACK-CHOICE.md @ <the first 12 characters of hash:>`, then each part as a locked decision in `<P>-CONTEXT.md`. Then invoke or follow `gsd-discuss-phase <N>` live; the user answers. |
| `keep` | The `gsdt-domain` skill, part keep: run `gsdt-domain facts --base`, then write `<P>-DOMAIN.md` — the lasting facts this phase adds or changes (reuse the keys that are there; a fact that says something else than the one there: ask the user which holds, and add `replaces:`), new sources under `## Sources`, or `nothing: <why>`. Commit it. Never write `.planning/domain/` from a phase. |
| `stack-context` | Only in the Foundation phase, after the owner's yes to the stack, when `<P>-CONTEXT.md` has no line `Stack: .planning/STACK-CHOICE.md @ <hash>` for the current approval (never named, or an older approval: the owner approved again after discuss): write the line `note=` gives (the first 12 characters of `hash:`), then each part as a locked decision (where `.planning/research/STACK.md` differs, the choice file wins), and commit. After a new approval, replace the old stack line and parts, never add to them. Before the plan; never once a plan exists. |
| `ui-decision` | If `<P>-SPEC.md`, discuss or this session already says whether this phase has screens, use that answer — do not ask again. Otherwise ask once. Then record it: `gsdt-ui screens <N> yes\|no --by "<who: their words, or where it is written>"`, commit `<P>-SCREENS.md`, and run `gsdt-flow-next` again: it reads the answer from the file, so it holds after a `/clear` or in a new session. `--ui` / `--no-ui` still work and win over the file. |
| `design-system` | The look is picked by eye first, then written down. Run `run=` when there is one (`gsdt-ui design` makes the stub; `/gsd-sketch` builds the options) and do what `stop=` asks: build one sample screen of the product three times, in three clearly different styles (the `gsdt-ux` skill, part "style", says how), write the sketch folder in `style:` of `.planning/design/DESIGN.md`, and **stop**: the user opens them and picks one or names the parts to mix (a mix is a new option, shown again); mark `winner:` in the sketch's README. A look the project already has: `style: existing <where>`. Then fill DESIGN.md from the winner with the user — references, tokens, components, page templates, and `style_page:` (the page this phase builds to show it all) — delete its stub line, commit. |
| `layout` | The job comes before the screen. Run `run=` when there is one (`gsdt-ui layout <N>`, later `gsd-sketch`), then do what `stop=` asks, in this order: agree with the user who uses the screens and the 1–3 jobs they come to do, and write them in `user:` and under `## Tasks` of `<P>-LAYOUT.md` (the `gsdt-ux` skill, part "design", says how); sketch the main job as a click-through; a fresh helper (`gsdt-rules helper`) tries the hardest job with one mistake on the two best variants and the owner sees what happened (`gsdt-ux`, "Try the hardest job first"); the user tries the variants and picks the winner; write its folder in `sketch:`, the URL paths in `pages:` (plus `url:` for the app, e.g. `http://localhost:{port:3100}`, when the project has several apps), and make each task exact (`start:`, `budget:`, the steps as the winner has them); then commit. `sketch: skip <reason>` and `tasks: none <reason>` only when the user agrees; the reason says who said it; a skip drops only the sketch — `user:`, the tasks and `pages:` are still asked for, and `gsdt-ui check` walks the tasks. |
| `ui-phase` | Invoke/follow `gsd-ui-phase <N>`, following `note=` (DESIGN.md and the chosen sketch). Start it at once — never ask whether to run it. Before asking for agreement on a narrow-screen promise the sketch has not demonstrated, use the smallest browser prototype that tests it. Check the narrowest required viewport, the required enlarged text, and the longest realistic content. Record the measurements and any resulting spec change. The yes to the screens is the next step, `ui-agree`. |
| `ui-agree` | Resolve any plan deviation named in `note=` using the guidance below. Show the user the screens `<P>-UI-SPEC.md` describes, including what is on each page from top to bottom, the main button, and changes to the agreed design or chosen sketch. For a revised spec, show the changed behavior and evidence. If the owner already authorized that specific scope, cite their words. Otherwise **stop** and ask for agreement. Record the authorization with `gsdt-ui agree <N> --by "<who: their words>"`, then commit `<P>-UI-AGREED.md`. |
| `plan` | Complete the preparation in `note=`, including the validation strategy when requested. Then invoke or follow the `run=` command with its flags. `--research` / `--skip-research` answers the research question up front so planning does not stop to ask; never add `--auto` (it chains into execute and skips the review). When `note=` names worked examples (`EX-<n>` of `<P>-SPEC.md`), each plan names the ones it builds, with the outcome it expects and the test that will prove it; `gsdt-reqs examples <N>` shows what is missing (with `flow = strict`, execute is refused until every example is in a plan). |
| `review` | Run the configured independent review. Check each finding against the plans (real, partly real, wrong), then **stop**: show the user the findings, checked, before the replan; never fold a finding in on trust. Replanning with `--reviews` belongs to the separate `replan` step. If the review capability is unavailable, print the required next step and wait; do not treat the gate as complete. If the reviewer hit its usage limit (Codex: "hit your usage limit"), run `gsdt-codex-wait --wait-only` as a background job (a foreground call is cut off; it waits for the reset and keeps a Mac awake), delete a `<P>-REVIEWS.md` the failed review left, then run the step again. Exit 75 = it gave up: tell the user; the gate stays open. A review made by hand (a separate reviewer session) puts its findings under a `## <Reviewer> Review` heading, as gsd-core does: a file with no such section is no review — unless the phase is already past the review (a plan ran, or a plan was committed after it). |
| `replan` | Before the replan the user sees the findings of `<P>-REVIEWS.md`, each checked against the plans (real, partly real, wrong). If this session has not shown them (a new or cleared session), check them and show them now, and **stop** for the user. Then invoke/follow `gsd-plan-phase <N> --reviews`. Never fold a finding in on trust. |
| `verifier` / `execute` | Invoke/follow `gsd-execute-phase <N>`; completed plans make it verifier-only. As each SUMMARY is written, run `gsd_run query uat.classify-coverage --summary <file>` and repair schema errors while the verification details are at hand. |
| `summary-coverage` | Repair the named coverage blocks using the GSD Core SUMMARY template. Keep each deliverable’s test and latest result. Run the classifier again before continuing. A prose-only legacy SUMMARY can omit coverage. |
| `gaps` | Plan with `--gaps`, then execute with `--gaps-only`. |
| `ui-check` | Start the app in this worktree (its dev script), then run `gsdt-ui check <N>`. It opens every page at 3 widths, measures it, then walks every job under `## Tasks` of `<P>-LAYOUT.md` step by step (a picture after each step), and writes `<P>-UI-CHECK.md` plus the pictures. Exit 1 = problems: fix the page and run it again. A step that could not be done (C9) or a job over its `budget:` (C10) is fixed on the screen: never rename a step or raise a budget to get through without asking the user. Exit 2 = it could not run: fix what it names. Never add a `waive:` line or use `--skip "<reason>"` without asking the user; the reason says who said it. Commit `<P>-UI-CHECK.md`. |
| `ui-look` | Run `gsdt-ui look <N>`. Open **every** picture named in `<P>-UI-LOOK.md` (read the image file) and answer every line: `ok — <what you saw>`, `fixed — …`, `bad — <what is wrong>`, `n/a — <why>`. Write what is in the picture, not what the code should produce. A walked job (`## T1 at 375px`) has ease lines (`- E1:` …): judge them from its pictures in order; E1 is answered by a fresh helper that saw only the user, the job and the pictures (the `gsdt-ux` skill, part "review"; how to start one: `gsdt-rules helper`), never by you: if no helper can run, tell the user and stop. A `bad` line means: fix the page, run `gsdt-ui check <N>` again, then `gsdt-ui look <N>`. Commit the file. |
| `acceptance` | The owner test (the `gsdt-domain` skill, part accept): after the look, before verify-work, for a phase with screens. Start the app, run `run=` (`gsdt-accept run <N>`): the repo's reviewer, who never saw the code, writes test scenarios from the requirements, they are walked in a browser, and it judges the pictures. Commit `<P>-ACCEPTANCE.md` and `<P>-ACCEPTANCE-TESTS.md` (`then=`). Exit 1 = a `fail` line. Then there is no `run=`: fix the screen, then `gsdt-ui check <N>`, `gsdt-ui look <N>` and `gsdt-accept run <N>` again; or, when the line is the owner's call, **stop**, show it to the owner, and only after their yes `gsdt-accept overrule <N> <A-id> --by "<who>: <why>"`. Never argue with the reviewer in the file. Exit 3 = it could not run (`status: error`, the reason in the file): fix it (the app, the sign-in) and run `run=` again. A reviewer with no run here (`agy`, `custom`, not installed, a usage limit): a fresh helper that has not seen the code takes the room (how to start one: `gsdt-rules helper`; `--print-brief`, then `--from <file> --reviewer "<agent> (fallback: <why>)"`), once per stage; if no helper can run, tell the user and stop. A phase whose UI check was skipped, or with nothing to test against (no `<P>-SPEC.md` and no roadmap section), has no owner test; `acceptance = off` in `.gsd.conf` turns it off. |
| `verify-work` | Invoke/follow `gsd-verify-work <N>` and record agent-driven UAT. For a skipped or deferred local check that needs a pending code-review fix, write `deferred_until: review-fix` in its test entry. For a check that needs an external service or physical device, write `deferred_until: external` and record what is needed. Start the app, then use the project's headless browser command to try each item (for example, `gsdt-ui check <N>` for page checks). Record the command, the executed cases and their results, any launch error, and any cases deferred to a physical device. Ask the user only about cases you could not check. After a passed owner test, `note=` lists its `unclear` lines: of what was agreed, ask the user only those. When the owner test ran again after a complete UAT (`<P>-ACCEPTANCE.md` committed later) and has `unclear` lines, the step opens again for those lines only. |
| `uat-refresh` | Rerun the named checks against the reviewed fixes. Update each affected UAT test entry with the command or observation and its result. Recalculate the report totals, preserve unrelated checks and external deferrals, and commit the updated evidence. For a failed recheck, record `result: issue` and set the UAT report to `status: partial` so verify-work can follow up on the issue. |
| `code-review` | Invoke/follow `gsd-code-review <N> --fix` when issues exist. |
| `ui-review` | Invoke/follow `gsd-ui-review <N>`. Compare the pictures in `<P>-SHOTS/` and the look file with the chosen sketch, the layout rules and the walkthrough. If you fix the pages, run `gsdt-flow-next <N>` again to catch any required rechecks. Review the resulting pictures and add `capture: <capture from UI-CHECK frontmatter>` to the frontmatter of `<P>-UI-REVIEW.md`. Commit the review before asking the owner to approve. |
| `ui-approve` | Run `gsdt-ui sheet <N>` and give the user the path of the sheet: the jobs come first, step by step, each with a link to try it. **Stop** and ask for a yes. Only after it: `gsdt-ui approve <N>`, then commit. If the user does not want to look: `gsdt-ui approve <N> --waive "<their reason>"` (the reason says who said it). |
| `validate` | Invoke/follow `gsd-validate-phase <N>`: it finds requirements with no test and writes the missing tests (it never changes the implementation). Run it without asking first. A gap it cannot cover becomes manual-only only when the user agrees. A `## Validation Audit` heading counts only with the audit's result under it (a bare heading is an audit that stopped: run it again). When `note=` lists examples missing test references or manual results, write a test that names each id it proves. For a completed manual check, record `- EX-<n>: checked by hand by <name>` in `<P>-VALIDATION.md`. |
| `secure` | Invoke/follow `gsd-secure-phase <N>` as the last code gate. |
| `done` | Print the finish line. Do **not** run `gsdt-finish` unless the user says so: it deletes the directory this session stands in and must be the session's last action. |

For a phase with screens, compare each plan and its acceptance criteria with the agreed UI-SPEC when planning completes, when reviewing findings, and before execution. If a plan proposes a material change to the visible layout, a user interaction, or what passes a screen test, write `ui_deviation_from: <spec hash from UI-AGREED.md>` in that plan's frontmatter. Record the old behavior, proposed behavior, and evidence in the plan. This opens `ui-agree` even if the original spec is still unchanged. If the changed behavior is needed, revise the UI-SPEC and the affected plan and acceptance criteria together. Once they agree, record `ui_deviation_resolved: true` in the plan. If the plan returns to the agreed behavior, remove its deviation fields. Run `gsdt-flow-next` again before implementation.

At the end of a step:
- In single-step mode, run `gsdt-flow-next <N> --checkpoint` to identify what is next, report it and stop. If the step remains open, explain what it still needs. If the phase is done, print the finish line.
- In `--auto` mode, honor any owner stop, then query `gsdt-flow-next <N> --auto` and follow the next step. Loop until `step=done`. Finishing or merging still requires the user's instruction.
When this skill was started with `--ui` or `--no-ui` after the phase number,
pass that flag to every `gsdt-flow-next` call.

In automatic mode on Claude, the gsd-toolkit mod `gsdt-flow-fresh` may end the turn right after a
`gsdt-flow-next` call that names a new step, with a note `gsdt-flow-fresh: …
Do nothing more in this turn.` Then do nothing more: the session is cleared (or,
before `execute` on Fable, switched to Opus) and `/gsdt-flow <N> --auto` starts that step
again. Nothing is lost: every step reads its inputs from the phase folder.
Before executing a `then=` follow-up, validate that exact command too:
`gsdt-worktree-guard --command <gsd-command> --args "<phase and flags>" --repo "$PWD"`.
Stop on a nonzero exit. A preview (`--all`) is not permission to execute future
steps; use a normal `gsdt-flow-next` call at each step.

## Planned approval gates

1. approve (a repo with a knowledge base) — the user reads the requirements
   sheet and says yes; the gap reviewer's findings are already in it.
2. stack (the Foundation phase of a repo with no code) — the owner chooses the
   tech stack, part by part, and says yes to `.planning/STACK-CHOICE.md`.
3. discuss — the user answers the questions.
4. design-system and layout (phases with screens) — once per project the user
   picks the look out of three built style options and agrees the design
   system; for each phase, who uses the screens and the jobs they come to do,
   then the sketch of that job.
5. ui-agree — the user agrees the screens of the UI-SPEC before the plan;
   `gsdt-ui agree` records the yes.
6. review and replan — the user sees the configured reviewer's findings,
   each checked against the plans, before the replan.
7. ui-approve (phases with screens) — after the visual review, the user looks
   at the sheet of the reviewed capture and says yes. The sheet shows the owner test's lines on top. Waivers
   and skips in the UI steps are the user's too, and so is overruling a
   `fail` of the owner test.

`ui-decision` asks whether the phase has screens, and `gsdt-ui screens`
records the answer. Never guess that answer. A `stop=` line describes required user
input; pause when that input is unavailable.

## `--dry-run`

```
Bash: gsdt-flow-next <N> --all [--ui|--no-ui]
```

Print the remaining steps as a numbered list, one line each, and stop. Run
nothing. This is the safe way to answer "what is left on phase N".

## Rules

- If the guard blocks a step, read the named prerequisite and resolve it
  before retrying. A running or failed install needs a completed install;
  missing planning artifacts need the named earlier step. Do not repeat an
  unchanged blocked command or use `GSD_SKIP_GUARD=1` unless the user asks.
- Never auto-answer discuss questions. This is the one thing that makes this
  skill different from `/gsd-autonomous`.
- Every time you stop for the user — a discuss question, review findings, an
  approval, a `stop=` line — ask so it can be answered in one word. One
  question at a time, in plain words: what changes for the product or its
  users, not which file or function. At most three options, your
  recommendation first with a one-line reason, and what each choice changes.
  Example: "Should a failed upload retry once? I recommend yes: a short
  outage then does not make someone start over. No = they see an error and
  upload again." Say so plainly when a choice is costly or cannot be undone;
  never make it sound routine. Put everything needed to answer in the
  question itself, not in text printed before it. Review findings: a short
  list in plain words (what is wrong, what you would do), then the one
  question. If the user does not understand, ask again shorter. The one
  stated exception: the requirements sheet (`approve`) is one page with one
  answer line ("1a 2b …" or "all recommended"); a follow-up question goes one
  at a time again.
- Any browser work (UAT, screenshots, checking a page) runs in a browser of
  its own: headless Playwright, which opens no window. Never use the user's
  browser — Claude in Chrome, the in-app browser pane, or `open <url>` — it
  takes over the window they work in. Only if the user asks to watch: launch
  Playwright with `headless: false`, which opens a separate window.
- A step that names a fresh helper (the second gap review, a fallback
  reviewer, E1 of the look, the sketch try): start it as `gsdt-rules helper`
  says for your agent (Claude: a subagent; Codex: a new `codex exec`
  process, never a helper inside the session). Give it only what the step
  names. Before queuing a Codex helper batch, confirm that the user's explicit
  approval covers all of its inputs, the OpenAI recipient, and the step.
  Ask only for scope the user has yet to approve. If the host refuses a
  transfer, stop queuing helpers, report the reason, and leave the step open.
  Never do a reviewer's or E1's job yourself. Only the sketch try may go on
  if a helper is unavailable for another reason.
- A context warning is not a stop. gsd-core's context monitor injects
  `CONTEXT WARNING` / `CONTEXT CRITICAL` and says to tell the user so they
  can pause; in this loop, ignore it: the session compacts by itself
  (`compact_at`), and `gsdt-flow-next` rebuilds the state from the phase
  folder. Keep going — never stop to suggest `/clear`, `/gsd-pause-work` or
  re-running this skill. After a compact, check the current gate and resume within
  the original scope. If the single step is already complete, report the next
  step and stop.
- `gsdt-flow-next` may print `⚠ planning files over …` on stderr. It is not a
  stop either: tell the user once, in one line, and keep going.
- One phase per session. For the next phase the user opens a new worktree
  session via `gsdt-start`.
