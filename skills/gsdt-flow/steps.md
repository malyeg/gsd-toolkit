# gsdt-flow — the steps

One part per step. `gsdt-rules step <step>` prints the part for one step, plus the shared parts that list that step under `applies:`. Read only that, not this whole file.

## `study`

The `gsdt-domain` skill, part study: learn the field and write `<P>-BRIEFING.md` with `level:` on its first lines. It runs alone, without stopping for the user; then commit it and show a five-line "what I learned". The user changes the level with a word ("study this fully", "light", "skip"); `skip` only on the user's word, with a `reason:` line that says who said it.

## `draft`

The `gsdt-domain` skill, part draft: write `<P>-REQS-DRAFT.md` yourself, in gsd-core's SPEC format, with marked guesses and at most 10 owner decisions. Never name it `<P>-SPEC.md`. Commit it.

## `gap-review`

The `gsdt-domain` skill, parts draft and review. Run `run=` (`gsdt-reqs review <N>`) when there is one. Exit 3 = the reviewer could not run or its answer does not count: do not wait — a fresh helper (`gsdt-rules helper`) that has not seen you make the draft reviews it (`--print-brief`, then `--from <file> --reviewer "<agent> (fallback: <why>)"`). A `full` phase gets a second review by a fresh helper, also started as `gsdt-rules helper` says, handed in with `--from <file> --second` (or `--no-second "<who said it: their words>"`, only on the user's word), and the draft is not touched until both are in. Then check each finding against its source, fix the draft, write one line per finding under `## Answers`, commit. You never review your own draft: if no helper can run, tell the user and stop.

## `approve`

Write `<P>-REQS-SHEET.md` (the skill, "The sheet and the yes"), commit it, and **stop**: show it to the user and wait for the yes. After the answers: write them under `## Your answers` in the sheet, in their words with the date, update the draft with what they change, commit; then `gsdt-reqs approve <N>` and commit. It refuses a draft that has not changed since the answers were recorded in the sheet (a fix made while answering the user's questions does not count); when the answers change nothing (every answer the recommended one), `gsdt-reqs approve <N> --as-written "<why>"`. With no `<P>-SPEC-APPROVAL.md`, a new session shows the sheet again and asks again: never take a yes from memory. A reopened `approve` (the SPEC changed after the yes): show what changed (`git diff` of the SPEC), ask, approve again.

## `stack`

Only in the roadmap's "Foundation" phase of a repo with no code yet: the owner chooses the tech stack before discuss and the plan. The `gsdt-stack` skill says how. Run `run=` when there is one (`gsdt-stack init` makes the stub of `.planning/STACK-CHOICE.md`); ask the owner for their givens first (accounts they pay for, who maintains it, budget, deadline, where the data lives), then show 2–3 options per part in plain words with your pick, the hard-to-change parts one question at a time; fill the file, delete its stub line, commit. Then **stop**: show the owner the filled choices and wait for the yes; only after it `gsdt-stack approve --by "<who / their words>"`, then commit. `.planning/research/STACK.md` is a proposal, never the decision. A reopened `stack` (the parts changed after the yes): show old → new and what switching costs, ask, approve again. After the yes, discuss writes into `<P>-CONTEXT.md` the line `Stack: .planning/STACK-CHOICE.md @ <the first 12 characters of hash:>` and then each part as a locked decision, and the plan follows it: gsd-core's planner reads CONTEXT.md, never the choice file.

## `discuss`

First read `<P>-BRIEF.md` (the agreed brief, saved by `gsdt-start --brief`) or, in a phase from before, `<P>-TICKET.md` in the phase folder when it is there (also when resuming): it is the agreed scope. With a knowledge base, also read `<P>-BRIEFING.md` and `<P>-SPEC.md` first: gsd-core takes the SPEC as the locked requirements and asks only what is left; do not ask again what they answer. In the Foundation phase with an approved stack, `note=` names `.planning/STACK-CHOICE.md` and the exact line to write: `Stack: .planning/STACK-CHOICE.md @ <the first 12 characters of hash:>`, then each part as a locked decision in `<P>-CONTEXT.md`. Invoke or follow `gsd-discuss-phase <N>` live. Apply the owner decision check below before presenting topics or questions from that skill. Record relevant defaults as implementation notes in `<P>-CONTEXT.md`, separate from owner decisions. If no owner question remains, finish the discussion record without inventing a question. Keep required approvals.

Carry these reading instructions into the discussion:

- Use the scope, locked decisions, project-wide constraints and latest discussion checkpoint to identify the next unanswered question. If the brief is missing or gives only a document name, locate the relevant passage using its headings or a search for the requirement.
- For that question, read the cited heading, row, or item and any definitions, exceptions or dependencies that could change the options. Where sources disagree, check their authority and record the deciding source with the decision. Bring an unresolved conflict over scope or business rules to the owner. Gather the required evidence, including requested comparisons, measurements or visuals, before asking the owner.
- Leave sources for the remaining questions as pointers. At each answer or resume, use the recorded decisions and reopen evidence if it changed or is missing. Before closing discussion, reconcile every in-scope requirement and open question with the decisions, explicit deferrals and outstanding owner calls. Follow the workflow's required reads, independent reviews and approval gates throughout.

## `keep`

The `gsdt-domain` skill, part keep: run `gsdt-domain facts --base`, then write `<P>-DOMAIN.md` — the lasting facts this phase adds or changes (reuse the keys that are there; a fact that says something else than the one there: ask the user which holds, and add `replaces:`), new sources under `## Sources`, or `nothing: <why>`. Commit it. Never write `.planning/domain/` from a phase.

## `stack-context`

Only in the Foundation phase, after the owner's yes to the stack, when `<P>-CONTEXT.md` has no line `Stack: .planning/STACK-CHOICE.md @ <hash>` for the current approval (never named, or an older approval: the owner approved again after discuss): write the line `note=` gives (the first 12 characters of `hash:`), then each part as a locked decision (where `.planning/research/STACK.md` differs, the choice file wins), and commit. After a new approval, replace the old stack line and parts, never add to them. Before the plan; never once a plan exists.

## `ui-decision`

If `<P>-SPEC.md`, discuss or this session already says whether this phase has screens, use that answer — do not ask again. Otherwise ask once. Then record it: `gsdt-ui screens <N> yes|no --by "<who: their words, or where it is written>"`, commit `<P>-SCREENS.md`, and run `gsdt-flow-next` again: it reads the answer from the file, so it holds after a `/clear` or in a new session. `--ui` / `--no-ui` still work and win over the file.

## `design-system`

The look is picked by eye first, then written down. Run `run=` when there is one (`gsdt-ui design` makes the stub; `/gsd-sketch` builds the options) and do what `stop=` asks: build one sample screen of the product three times, in three clearly different styles (the `gsdt-ux` skill, part "style", says how), write the sketch folder in `style:` of `.planning/design/DESIGN.md`, and **stop**: the user opens them and picks one or names the parts to mix (a mix is a new option, shown again); mark `winner:` in the sketch's README. A look the project already has: `style: existing <where>`. Then fill DESIGN.md from the winner with the user — references, tokens, components, page templates, and `style_page:` (the page this phase builds to show it all) — delete its stub line, commit.

## `layout`

The job comes before the screen. Run `run=` when there is one (`gsdt-ui layout <N>`, later `gsd-sketch`), then do what `stop=` asks, in this order: take `user:` from `.planning/PERSONAS.md` (`gsdt-personas show`; never ask who), agree with the user the 1–3 jobs they come to do and write them under `## Tasks` of `<P>-LAYOUT.md` (the `gsdt-ux` skill, part "design", says how); sketch the main job as a click-through; a fresh helper (`gsdt-rules helper`) tries the hardest job with one mistake on the two best variants and the owner sees what happened (`gsdt-ux`, "Try the hardest job first"); the user tries the variants and picks the winner; write its folder in `sketch:`, the URL paths in `pages:` (plus `url:` for the app, e.g. `http://localhost:{port:3100}`, when the project has several apps), and make each task exact (`start:`, `budget:`, the steps as the winner has them); then commit. `sketch: skip <reason>` and `tasks: none <reason>` only when the user agrees; the reason says who said it; a skip drops only the sketch — `user:`, the tasks and `pages:` are still asked for, and `gsdt-ui check` walks the tasks.

## `design-validate`

Run `gsdt-screens validate <N>`. Exit 1 keeps the review open. Ask a fresh reviewer to try the sketch, then follow `gsdt-rules skill gsdt-design --part validate` to record evidence and findings, each with its mark (point 4: what this phase did not cause is not mended here). Resolve significant issues before the specification. Once drafted, compare the UI spec to the validated choices and resolve deviations before updating its fingerprint. Rerun after each mend, two rounds at most (point 5), then commit the record. Preserve earlier findings on refresh. When `note=` says the build changed `DESIGN.md`: no fresh reviewer and no sketch, compare only its changed lines and record the result.

## `ui-phase`

Invoke/follow `gsd-ui-phase <N>`, following `note=` (DESIGN.md and the chosen sketch). Start it at once — never ask whether to run it. Before asking for agreement on a narrow-screen promise the sketch has not demonstrated, use the smallest browser prototype that tests it. Check the narrowest required viewport, the required enlarged text, and the longest realistic content. Record the measurements and any resulting spec change. Reconcile the specification with any design review before `ui-agree`. The spec holds what was asked: small and `next door` findings, and what you find yourself, follow points 4 and 5 of `gsdt-rules skill gsdt-design --part validate`.

Have the spec written by page, and tell the helper that writes it so: one `## Page: /path` for each page of `pages:` in `<P>-LAYOUT.md`, with all that this page needs. Above them, under `## Shared`, all that holds for every page (style, sizes, colors, common words and parts); nothing of one page stands there. `## UI Considerations` keeps a heading of its own, for the planner looks for it by that name. Why: a long spec fills the memory of each helper, and a helper then reads only the shared parts and its page. Never rewrite a spec the user agreed only to give it these headings.

## `ui-agree`

Resolve any plan deviation named in `note=` using the guidance below. Show the user the screens `<P>-UI-SPEC.md` describes, including what is on each page from top to bottom, the main button, and changes to the agreed design or chosen sketch. The spec you show already leaves out what nobody asked for. Name it in the same question, as one short list: each `next door` finding of medium or worse (older faults in access, data or the wrong person first) and each idea of your own. Say also what is new only because nothing smaller works (`new:`), and why. Recommend: leave it out, the screens as shown; the owner names the ones they want. None: no list. Only a yes to the screens as shown is recorded at once. For a wanted addition, first put it into the spec, set its finding to `accepted` with the owner's words, compare with the design review again and show the result. For a revised spec, show the changed behavior and evidence. If the owner already authorized that specific scope, cite their words. Otherwise **stop** and ask for agreement. Record the authorization with `gsdt-ui agree <N> --by "<who: their words>"`, then commit `<P>-UI-AGREED.md`.

## `plan`

Complete the preparation in `note=`, including the validation strategy when requested. Then invoke or follow the `run=` command with its flags. `--research` / `--skip-research` answers the research question up front so planning does not stop to ask; never add `--auto` (it chains into execute and skips the review). When `note=` names worked examples (`EX-<n>` of `<P>-SPEC.md`), each plan names the ones it builds, with the outcome it expects and the test that will prove it; `gsdt-reqs examples <N>` shows what is missing (with `flow = strict`, execute is refused until every example is in a plan). When `run=` is `gsdt-plan`, the project chose that planner: run exactly that, as `note=` says, and pass it no planning rules of your own.

## `review`

Run the configured independent review. Check each finding against the plans (real, partly real, wrong), then **stop**: show the user the findings, checked, before the replan; never fold a finding in on trust. Replanning belongs to the separate `replan` step. If the review capability is unavailable, print the required next step and wait; do not treat the gate as complete. If the reviewer hit its usage limit (Codex: "hit your usage limit"), run `gsdt-codex-wait --wait-only` as a background job (a foreground call is cut off; it waits for the reset and keeps a Mac awake), delete a `<P>-REVIEWS.md` the failed review left, then run the step again. Exit 75 = it gave up: tell the user; the gate stays open. A review made by hand (a separate reviewer session) puts its findings under a `## <Reviewer> Review` heading, as gsd-core does: a file with no such section is no review — unless the phase is already past the review (a plan ran, or a plan was committed after it).

**A phase planned in groups** (`note=` says so and names each round, its plan files and its heading). All rounds together are the one review. A group over 40 promises has two first rounds (`round 1 of 2` and `round 2 of 2` in `note=`): one reader does not see all that is wrong in so many plans: in one run the first round missed about a quarter of the weighty findings. Both go into one replan. After that replan nobody asks for two rounds again. Do not run `/gsd-review` from start to end for it: that gives the reviewer all plans at once, and its last steps write a new `<P>-REVIEWS.md` over what is there. For each round:

1. Get a new folder with `gsdt-flow-next <N> --fresh-review-run-dir`. It is the `RUN_DIR` of this round.
2. For the two rounds of a big group do this point and the next one twice, each in a folder of its own, with the same words for both and a new reviewer each time. Neither may see what the other found, and reviewers do open `<P>-REVIEWS.md`. So start both at the same time (one after the other only where that cannot be), and add neither to the file before both are good.
   Follow gsd-review's steps `gather_context`, `build_prompt` and `invoke_reviewers` with that folder and the configured reviewer only. Under "Plans to Review" and in the Plan Coverage Manifest put only the plan files of this round, then the whole `<P>-GROUPS.md` and this sentence: "Only this group is reviewed here; what another group does is no gap." The round `seams` has no manifest. It gets `<P>-GROUPS.md` and, whole, each task that names a file or a `creates:` name of another group, and it asks only: does the use fit what the other group makes, is the order right, do two groups write the same thing? In both, ask for a severity (`- **HIGH**: …`) on each finding, say "Do not open or look for another review of this phase.", and ask for a line `No findings.` where there is none: a part that nobody can read is taken for a finding, whole.
3. Read `gsd-review-lane-result-<slug>.json` in the folder. It is a review only with both `"ok": true` and `"stubbed": false`: a failed one still says ok, and one that never started is not stubbed. Else put nothing into the file, mend the cause (a usage limit: wait as said above) and do this round again.
4. Add the whole text of `gsd-review-<slug>.md`, unchanged, at the end of `<P>-REVIEWS.md` under the heading of this round, exactly as `note=` gives it. The first line under the heading is the one that `note=` gives for this round (`Plans read: …`): it says which plans the round read. Copy it from the note you had before the round, never from a later one, and never work it out yourself. The first round starts the file with `# Cross-AI Plan Review — Phase <N>`. When a failed or an old part stands there under the same heading, take that one out first. After a replan the heading asked for is the plain one: when `round 1 of 2` and `round 2 of 2` of that group stand there and are old, take out both. The words of `gsdt-flow-next` name the parts that are old. Two rounds of one group that name the same finding both stay as they are: the replan answers it once and points to it from the other. Commit the file.

**One of the two rounds of a big group is good, the other one failed or is missing:**

- Neither is in the file yet: leave the good answer in its folder, not in the file, and make the other round again.
- The good one stands in the file (`note=` then asks for the other one alone): take its part out, commit, and only then make the other round. Then add both, the good one word for word as it was, with its heading and first line.
- Before you start a round of a big group, look whether its answer waits already, from a session that stopped: `ls "$RUN_DIR/.."` shows the folders made for the plans as they are now. One with a good result (point 3), with exactly the plans of this group in its `.plans-manifest.md`, whose text is not in the file and which `gsdt-flow-next` did not call failed, is a round that is made: use it, and make only what is still missing. When the folder is gone, the text stands in the history of `<P>-REVIEWS.md`.

Leave out gsd-review's steps `write_reviews` and `present_results`. Put no summary and no table of your own into the file: what you checked you tell the user. After the last round run `gsdt-flow-next <N>`: it names each part that is missing, failed or old. Old: somebody changed the plans of that round after it, by hand or with another planner than `gsdt-plan --replan`. Review that round again: with its new first line it counts, also when its words are the old ones. A part that has the words of a failure ("hit your usage limit", "failed or returned empty") as the reviewer's own end counts as failed, however long it is; a finding that only quotes them does not make it one. When a real review is still called failed, tell the user.

## `replan`

Before the replan the user sees the findings of `<P>-REVIEWS.md`, each checked against the plans (real, partly real, wrong). If this session has not shown them (a new or cleared session), check them and show them now, and **stop** for the user. Then invoke/follow the `run=` command. When it is `gsdt-plan`, that program does not see this chat: hand it the user's own answers with `--decline` and `--owner` as `note=` says, never one the user did not give. In a phase planned in groups `gsdt-plan` gives each group its own round, and the seams to every group. A plan with a part "Open: not ready to build" keeps this step open: show the user what stands there and treat it as findings. Never fold a finding in on trust. In a job of `gsdt-foreman` (its prompt says so) the findings are settled there, by the owner's answers or, in a brave phase, by the foreman: do not show them again, do not stop, and fold in only what the prompt says. What the foreman settled is never written as the user's word.

## `last-look`

Only a phase planned in groups, once, right before the build. Run the `run=` command and wait for it (20 to 40 minutes): two fresh readers hold all plans beside each other, and what they find is mended there. It is an extra check that misses things: never say that the plans fit because of it. Say what it printed as small or as not looked at.

With no `run=` it is over and asks about agreed screens: ask the user everything in `note=` in one question (what a person loses, the smallest change), recommend adding it, and **stop**. Then `gsdt-plan <N> --last-look` with `--add "L1: <their words>"` or `--as-is "L1: <their words>"` for each. After an `--add` the user still sees the new words of the screens (`ui-agree`). When it says "is not added", tell the user why and ask again: as it is, or stop.

## `verifier` / `execute`

Invoke `gsd-execute-phase <N>` in the phase worktree. With all plans complete, resume verification or the pending roadmap update. If a later fix invalidated the report, regenerate it against the current code. As each SUMMARY is written, run `gsd_run query uat.classify-coverage --summary <file>` and repair schema errors while the verification details are at hand.

When you fill the `<execution_context>` of a builder, `gsdt-rules builder <plan file>` gives the part for `checkpoints.md`: put in what it prints, word for word, and do not read or add that file yourself. For most plans it says that nothing has to be read, for the plan has no checkpoint; else it names the path to read. When you give the builder a list of paths, `checkpoints.md` is not on it. Every other file goes in as before. When the command fails, tell the user in one line, and `checkpoints.md` goes in as gsd-core says.

When the phase has a `<P>-SPEC.md`, put this into the verifier's prompt: "In the report give each requirement of the SPEC a table row of its own that begins with its id (`R1`, `R2` … in the SPEC's order), and each worked example one that begins with `EX-<n>`. Each of these tables has a `Status` column; write `SATISFIED` there only for what a proof showed in this run." Look at the report when it is there: an id with no row, or a row with no status, goes back to the verifier. The proof page and `gsdt-list <N>` read exactly these rows.

When `<P>-UI-SPEC.md` has `## Page:` headings, tell each builder to read it by heading: `## Shared`, every other part that is no page, and the pages its plan changes; before it changes something on another page, that heading first. A spec without them is read as before.

## `summary-coverage`

Repair the named coverage blocks using the GSD Core SUMMARY template. Keep each deliverable’s test and latest result. Run the classifier again before continuing. A prose-only legacy SUMMARY can omit coverage.

## `gaps`

Plan with `--gaps`, then execute with `--gaps-only`.

## `ui-check`

Start the app in this worktree (its dev script), then run `gsdt-ui check <N>`. It opens every page at 3 widths, measures it, then walks every job under `## Tasks` of `<P>-LAYOUT.md` step by step (a picture after each step), and writes `<P>-UI-CHECK.md` plus the pictures. Exit 1 = problems: fix the page and run it again. A step that could not be done (C9) or a job over its `budget:` (C10) is fixed on the screen: never rename a step or raise a budget to get through without asking the user. Exit 2 = it could not run: fix what it names. Never add a `waive:` line or use `--skip "<reason>"` without asking the user; the reason says who said it. Commit `<P>-UI-CHECK.md`.

A clock, a date made by the server or a record number changes at every check. Mark such a spot yourself, without asking: `moves: <page> | <css selector> | <what>` in `<P>-LAYOUT.md`, with `4 digits after "Order:" or "Bestellung:"`, `record number` (#4711), `record number after "Ref"` (AB-0042, a9x3k2), or `date and time after "Sent" also "just now" or "{n} minutes ago"` (also `date`, `time`). `*` as the page also covers the owner test. The words are the whole label before the value, in each language; for a number they must name a record (order, invoice, ticket, number …). A label in one text (`Order: 4711`), a `<dt>` or a table heading is found best; with a text, a picture or a sign of the style close beside it the value is compared. A date or a time counts only when it lies close before the check: a due date is always compared. Never mark a price, an amount, a count, a word, or a date that a person chose. `UI-CHECK.md` says what each mark did: look there after the check, and mend one that "fitted nowhere". The owner sees each mark on the sheet.

## `ui-look`

Run `gsdt-ui look <N>`. Open **every** picture named in `<P>-UI-LOOK.md` (read the image file) and answer every line: `ok — <what you saw>`, `fixed — …`, `bad — <what is wrong>`, `n/a — <why>`. Write what is in the picture, not what the code should produce. A walked job (`## T1 at 375px`) has ease lines (`- E1:` …): judge them from its pictures in order; E1 is answered by a fresh helper that saw only the user, the job and the pictures (the `gsdt-ux` skill, part "review"; how to start one: `gsdt-rules helper`), never by you: if no helper can run, tell the user and stop. A `bad` line means: `gsdt-ui repair <N>` before changing anything (it counts the round; exit 1 = **stop**, show the owner what is left), then fix the page, run `gsdt-ui check <N>` again, then `gsdt-ui look <N>`. A bad line this phase did not cause can end with `; outside: <why>; to-do: <where>`, one the owner accepts with `; owner: <name>: <reason>`; both stay written as bad. When a live audit is required and not yet current (the note says so), first record the bad line, finish both reports, then repair: a fresh reviewer audits this same build (`gsdt-screens audit <N>`) while you look, and neither sees the other's findings. When every line is answered, run `gsdt-ui look <N>` once more: a file over the size limit has its `ok` lines moved to `<P>-UI-LOOK-ok.md` (never edit that one). Commit the file, and that one too.

## `ux-audit`

Run `gsdt-screens audit <N>`. Exit 1 creates or identifies an incomplete review. Send a fresh reviewer only the user, goals, permitted test environment and scope. Have them explore without a scripted sequence. Follow `gsdt-rules skill gsdt-design --part audit`. Record evidence in `<P>-UX-AUDIT.md`, then run `gsdt-screens findings <N>`. It needs only a passed check, so it can run on the same build while the look is open: then record, finish both reports, then repair (`gsdt-rules skill gsdt-design --part audit`, "The look and the live audit on one build"). **Before changing anything for a finding: `gsdt-ui repair <N>`.** It lists what is open and counts the round; when it exits 1, change nothing, show the owner what it prints and wait for their word. A repair stays inside its finding: no new behavior, message or paragraph beyond it, shorter words before more words, and retest what it touched. A remedy that needs more is a to-do or the owner's call. A real finding this phase did not cause (not critical) is not repaired here: state `later`, last cell `outside: <why this phase did not cause it>; to-do: <where it is saved>`, and save the to-do. One the phase caused or made worse is never `later`. Fix and retest blockers using TDD before the owner test. The early audit (the look's build, pre-repair) is extra; it never replaces the audit after the repairs. After the combined repairs: the prescribed check, the look completed, every fixed finding retested, and a fresh reviewer's full independent audit of that build, where the audit sits today. Repairs after it keep the audit's rule: retest every fixed finding and what the fix touched on the new build, keep prior findings, record results before changing fingerprints; no further full audit is required (the reviewer may widen). A complete audit stands only while all its inputs are current. After a change, rerun the flow to refresh the capture and affected checks. Keep prior findings and record the results before changing any fingerprints. Each full audit adds a line `full: <capture>`; after two, a stale audit that says `retest` needs only that.

## `acceptance`

The owner test (the `gsdt-domain` skill, part accept): after the look, before verify-work, for a phase with screens. Start the app, run `run=` (`gsdt-accept run <N>`): the repo's reviewer, who never saw the code, writes test scenarios from the requirements, they are walked in a browser, and it judges the pictures. Commit `<P>-ACCEPTANCE.md` and `<P>-ACCEPTANCE-TESTS.md` (`then=`). Exit 1 = a `fail` line. Then there is no `run=`: fix the screen, then `gsdt-ui check <N>`, `gsdt-ui look <N>` and `gsdt-accept run <N>` again; or, when the line is the owner's call, **stop**, show it to the owner, and only after their yes `gsdt-accept overrule <N> <A-id> --by "<who>: <why>"`. Never argue with the reviewer in the file. Exit 3 = it could not run (`status: error`, the reason in the file): fix it (the app, the sign-in) and run `run=` again. A reviewer with no run here (`agy`, `custom`, not installed, a usage limit): a fresh helper that has not seen the code takes the room (how to start one: `gsdt-rules helper`; `--print-brief`, then `--from <file> --reviewer "<agent> (fallback: <why>)"`), once per stage; if no helper can run, tell the user and stop. A phase whose UI check was skipped, or with nothing to test against (no `<P>-SPEC.md` and no roadmap section), has no owner test; `acceptance = off` in `.gsd.conf` turns it off.

## `verify-work`

Invoke `gsd-verify-work <N>` and record agent-driven UAT. Follow `gsdt-rules skill gsdt-quality --part run` for the required runs. If GSD Core reports a blocking check in a complete UAT file, revisit that check and preserve the other results. Ask the owner before deferring it. For a skipped or deferred local check that needs a pending code-review fix, write `deferred_until: review-fix` in its test entry. For a check that needs an external service or physical device, write `deferred_until: external` and record what is needed. Start the app, then use the project's headless browser command to try each item (for example, `gsdt-ui check <N>` for page checks). Record the command, the executed cases and their results, any launch error, and any cases deferred to a physical device. Ask the user only about cases you could not check. After a passed owner test, `note=` lists its `unclear` lines: of what was agreed, ask the user only those. When the owner test ran again after a complete UAT (`<P>-ACCEPTANCE.md` committed later) and has `unclear` lines, the step opens again for those lines only.

## `uat-refresh`

Rerun the named checks against the reviewed fixes. Update each affected UAT test entry with the command or observation and its result. Recalculate the report totals, preserve unrelated checks and external deferrals, and commit the updated evidence. For a failed recheck, record `result: issue` and set the UAT report to `status: partial` so verify-work can follow up on the issue.

## `code-review`

Invoke/follow `gsd-code-review <N> --fix` when issues exist. A phase has one `<P>-REVIEW-FIX.md`: another round of repairs goes into it under a heading of its own, never into a new file.

## `ui-review`

Invoke/follow `gsd-ui-review <N>`. Compare the pictures in `<P>-SHOTS/` and the look file with the chosen sketch, the layout rules and the walkthrough. If you fix the pages, run `gsdt-flow-next <N>` again to catch any required rechecks. Review the resulting pictures and add `capture: <capture from UI-CHECK frontmatter>` to the frontmatter of `<P>-UI-REVIEW.md`. Commit the review.

## `validate`

Invoke/follow `gsd-validate-phase <N>`: it finds requirements with no test and writes the missing tests (it never changes the implementation). Follow `gsdt-rules skill gsdt-quality --part run` for the required runs. Run it without asking first. A gap it cannot cover becomes manual-only only when the user agrees. A `## Validation Audit` heading counts only with the audit's result under it (a bare heading is an audit that stopped: run it again). When `note=` lists examples missing test references or manual results, write a test that names each id it proves. For a completed manual check, record `- EX-<n>: checked by hand by <name>` in `<P>-VALIDATION.md`.

## `secure`

Invoke/follow `gsd-secure-phase <N>` as the last code gate.

After it the screens get **one** round for all late mends, when only code changed since they were judged: check, the look, the live audit's retest, the owner test. Finish every report of that round first, then mend all it found in one go. A small find (low, suggestion) is not mended then: it goes on the user's list for the yes. When the same kind of fault comes back, search the phase's files for all of it. When the flow names `code-review` or `secure` once more, files changed after them: look only at the files it names, and keep what the report found before. Commit each report by itself, never together with code: code in the same commit counts as not seen.

## `ui-approve`

After `validate` and `secure`, so the user is asked once. Run `gsdt-ui sheet <N>` and give the user the path of the sheet: the jobs come first, step by step, each with a link to try it. **Stop**, name what `stop=` lists as found and left out, and ask for a yes. Only after it: `gsdt-ui approve <N>`, then commit. If the user does not want to look: `gsdt-ui approve <N> --waive "<their reason>"` (the reason says who said it). On a no: `gsdt-ui repair <N> --by "<who: their words>"` first (it counts as a repair round), then mend all of it in one go; the flow names what has to look again.

When `stop=` says that the yes holds and only some files were reviewed by nobody: do not show the sheet. Ask about these files alone: leave them (`then=`, with the user's words, and commit), or the review that `stop=` names, committed.

## `film`

The phase's video for the client (the `gsdt-film` skill), for a phase with screens: the last step, after `validate` and `secure`, because a code change after the video puts it out of date. Load the skill as `note=` says. When `gsdt-personas status` is not ok, the people come first: `gsdt-personas init`, then fill `.planning/PERSONAS.md` from the knowledge base and the requirements (nobody approves it). Then `gsdt-film init <N>`, write the scenes in `<P>-FILM.md`, `gsdt-film check <N>` until it is clean, start the app, and run `run=` (`gsdt-film run <N>`). Commit `<P>-FILM.md` and `<P>-FILM-RESULT.md` (`then=`), with the personas file and the seed script when they are new; never a video (they go to the film dir, outside the repo). Exit 1 = a scene was left out, exit 3 = it could not film (the reason is in the result file): report which to the user and go on — the step does not open again and never holds the phase (`gsdt-film status`, the finish and doctor name it). The owner approves nothing here. `film = off` in `.gsd.conf` turns it off.

## `done`

Run the read-only `gsdt-compact --audit` handoff check once as described in the flow skill, then print the finish line. Do **not** run `gsdt-finish` unless the user says so: it deletes the directory this session stands in and must be the session's last action.

## Running the plan review

applies: review, replan

If Claude returns a login prompt, keep the review open even when the command
exits successfully. Check `claude auth status` in the session that launches
the reviewer. Report only whether it is signed in. If another session already
has access, run the approved review there in the same worktree, using the
same reviewer and inputs. Never copy credentials. Check for a recoverable
review before starting another run.

During review challenge both unnecessary waits and unsafe overlap with evidence
from the tasks. If the reviewer prompt is fixed, check both when assessing the
findings, and flag yourself a serial or one-worker test command with no named
reason. Prescribed commands survive the review unchanged. Use the existing review with no extra review round (the rounds of a phase
planned in groups are one review). At the existing owner stop show plan IDs by wave, wave counts before and after any proposed
regrouping, and remaining constraints. Leave plans untouched during review.
Apply only accepted changes during replan and report the resulting waves
before execution.

After interruption run `gsdt-flow-next` again. Before dispatch, get a directory
with `gsdt-flow-next <N> --review-run-dir`. If either reports `--recover-review`,
recover locally, verify and commit the report and present findings at the
owner stop. For an explicit rerun use `--fresh-review-run-dir`. A phase planned
in groups has nothing to recover: each round gets a fresh directory.
Give the helper that exact directory as `RUN_DIR` in Core's `gather_context`
and every native lane. Keep it until the review is saved. If the slash command
cannot pass it, follow the installed workflow with that directory in the review
session. For dirty source use the workflow's normal directory.

## Planning scope and technical research

applies: plan, replan, gaps, review

For each behavior change or bug fix, mark its implementation task for TDD
with `tdd="true"` or use a dedicated `type: tdd` plan. Give the executor
the observable failing case and a focused test command. Execute the test, confirm
the intended failure, implement, rerun to green, then refactor. Carry the
command and both observed outcomes into the summary and review.

Use the project's test filters where available. Assign broader checks and the
full suite to the gates in the validation schedule. Preserve any earlier checks
the project requires. If tests cannot be isolated, use the smallest reliable suite.
Load `gsdt-rules skill gsdt-quality --part plan` and pass it to the planner
and reviewer. The plan review flags a serial or one-worker test command that
gives no named reason.

Start from the approved brief or SPEC, locked decisions, relevant project code and existing test commands. For each task, name the agreed outcome it delivers or protects and how to verify it. Reuse existing requirement IDs or plain language from the brief. When a task uses a worked example, recompute its expected result and check its units against the brief. For numeric examples, carry the named expected field and unit into the plan and test. Run `gsdt-reqs examples <N>` to find conflicting values. Pass the approved outcome and these checks to the planner and reviewer. If this is enough to write an executable plan, write it now.

When an implementation choice is genuinely open, state the question, which decision its answer changes, and the observable check. Try the closest project example, the relevant public API documentation, or a minimal executable probe. Inspect dependency source only if those cannot resolve the question and the answer matters to the phase. Stop as soon as the decision is supported. Pass the same question and stopping condition to any researcher. If broader research is warranted before the plan is written, query the same plan gate with `gsdt-flow-next <N> --research`, preserving the invocation's UI and auto flags. If the project disables the upstream research hook, use a focused project check. A full research pass requires enabling the hook. Record the result once in the existing phase artifacts.

Apply the same scope check during review, replanning and gap closure. For each proposed addition identify the agreed behavior, necessary prerequisite, or concrete correctness, security or accessibility risk it protects, and what would fail without it. Keep substantiated findings and their severity. If the proposal only broadens a checker, adds a hypothetical feature, or anticipates a future phase, record the reason in the review disposition and keep it outside the current plan. A draft or a reviewer's suggestion alone cannot expand approved scope.

## Plan dependencies and waves

applies: plan, replan, gaps, review

Pass these checks to the planner, plan checker and existing independent reviewer.
For each `depends_on` entry use the full plan ID. In the plan body give one
line naming the reason (functional prerequisite, shared infrastructure, file
conflict, test conflict or project constraint) and the specific output, path,
resource or rule. Explain any other forced delay. Plan numbering alone never
justifies a dependency.

Group independent plans in the earliest safe `wave` after their prerequisites,
starting at 1. Resolve missing, forward or cyclic references. Compare
`files_modified` and `files_deleted` across each wave. Give overlapping writes
or deletes one owner or separate waves. Check shared mutable state and test
isolation even across disjoint files. If safety is uncertain, keep the plans
apart and say why. Where useful, give shared setup to one earlier plan so its
consumers can start together. Encode required ordering in `depends_on`, including
unresolved conflicts. Remove artificial dependencies. Recompute downstream waves
and recheck conflicts. Preserve completed plans, verification gates and execution settings.

After saving changed plans, run `gsd_run query phase-plan-index <N>`. Resolve
dependency warnings and compare the computed waves with the proposal. Changing
`wave` alone cannot change the dependency graph.

## Focused verification

applies: execute, gaps

Run `gsdt-rules skill gsdt-quality --part build` and follow it. Pass the same
command (or its output) to each executor, including for gap fixes, with this
reading rule: preserve required full reads; for other long documents start
with relevant sections and expand as needed to resolve missing or
conflicting evidence.

## Before a product decision reaches the owner

applies: approve, discuss, replan, verify-work

Check the source requirement and previously approved decisions first. Apply settled answers. Before asking, identify the business rule, scope or commitment that would change between options. If the options only affect how to deliver the same agreed outcome, follow project conventions and established engineering and UX practice without asking. Visibility alone does not make a choice the owner's.

For example, when a portal goes offline, keep language switching and the account menu working where they use local data. Show an error if sign-out fails. Follow existing session policy. Only ask about an unresolved business rule, such as which roles may access customer records offline or who may approve refunds.

For a genuinely open product choice, start with the requested comparators and fill consequential gaps using authoritative sources. Record relevant versions, uncertainty and assumptions. Keep project names out of web searches. Give the decision-specific behavior and source link, your recommendation for this product, and the trade-off **in the first question**. If the preferred comparator is inconclusive, say what you checked and include any relevant evidence from another requested comparator. For evidence about an adjacent feature, name the feature and explain the limit of the comparison. Reuse relevant evidence already in the briefing or decision log and carry new evidence into that record. Ask directly for facts only the owner knows. This applies even when technical planning research is skipped.

## Plan-checker guidance

applies: discuss, plan, replan, gaps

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

## Screens that change after the yes

applies: plan, review, replan, execute, verifier, design-validate, ui-agree

For a phase with screens, compare each plan and its acceptance criteria with the agreed UI-SPEC when planning completes, when reviewing findings, and before execution. If a plan proposes a material change to the visible layout, a user interaction, or what passes a screen test, write `ui_deviation_from: <spec hash from UI-AGREED.md>` in that plan's frontmatter. Record the old behavior, proposed behavior, and evidence in the plan, in a part `## Changes to the agreed screens`. The user is asked about it once: after the plan review and the replan, right before the build (`ui-agree`). Until then leave the UI-SPEC as it is. The plan already says the new behavior, in its tasks and acceptance criteria. Then one step writes that into the UI-SPEC and nothing else: `design-validate`, where a fresh helper that did not write it reviews it too, or `ui-agree` when the phase needs no design review now. Written there is not agreed: the user's yes settles it: `gsdt-ui agree` keeps which changes it was for, and another change asks again. Name each change (agreed, and this plan), say which ones nobody asked for, and recommend to leave those out. Only the planner changes a plan. When the user says no, to all or to a part: `gsdt-ui agree <N> --no "<who: their words>"`. It keeps the no in `<P>-UI-NO.md` as one finding for the replan, and the UI-SPEC says again what was agreed. After that replan the user is asked once more, only when a change is left. A serious finding of the design review about such a change goes the same way (`--review-no`), twice at most; then the user decides. (`ui_deviation_resolved: true` in a plan from before still counts.) Run `gsdt-flow-next` again before implementation.

## An answer for every finding

applies: replan, execute, verifier, gaps, code-review, done

Every finding of the plan review (`<P>-REVIEWS.md`) and of the code review (`<P>-REVIEW.md`) gets one line in `<P>-FINDINGS.md`. `gsdt-list <N>` names each one that has none, and the heading its block needs (the commit that saved the review, so commit the review first). `gsdt-plan` writes the plan lines itself; else write them right after the replan, and the code lines after the fixes are committed, also when the code review ran inside the build:

```
## Plan review — a986f5c
- plan F2: fixed — task 1.2 tests zero
- plan F3: wrong — the server refuses this already, server/bills.ts:41
## Code review — 818f76b
- code WR-01: fixed — 62cac2e
- code IN-02: declined — owner: "leave it for later"
```

The ids of the plan review: `gsdt-plan <N> --findings`. The code review's are its own. `fixed` of the code review names the commit. `wrong` says why, with the place in the code. `declined` only with the owner's own words, never yours. A new review needs a new block; leave the old one. Commit the file. Nothing stops on it: the finish warns and `<P>-PROOF.md` shows it.

## A late fix keeps what was agreed

applies: ui-check, ui-look, ux-audit, acceptance, verify-work, code-review, ui-review, secure

For every change to the product in these steps, also one a helper makes (pass it these rules):

1. Before the fix, read what `<P>-UI-SPEC.md`, `<P>-SPEC.md` and `<P>-CONTEXT.md` say about what you touch (with no SPEC: the phase's section of the roadmap and its brief), and find the tests that prove those lines.
2. Fix only what the finding names. After it, run those tests unchanged and try each of those lines again. Record with the finding that it is gone and that each line still holds.
3. A test that fails now is a warning: the fix probably broke something agreed. Never add a wait, loosen an expectation or drop a case to make a fix pass; make the fix narrower. A test may change in how it finds or awaits something shown (a new label, a result on the screen), never in what it proves: say why. A test that was already wrong before the fix is corrected on its own, with what shows it was wrong, and still covers the same case.
4. An agreed line that the fix breaks is a new finding of this phase. A low severity does not excuse it.
5. No fix is narrow enough, or the agreed line itself is wrong: undo the fix, leave the finding open and take both to the owner.
