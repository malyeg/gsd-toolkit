// Generated once from lib/provider.sh (the bash heredocs); the text is the
// contract — tests/ts/p1-parity.test.ts compares it byte for byte with the
// bash functions. Edit lib/provider.sh and this file together while both exist.

export const RULES_BASE = `# GSD worktree workflow

The shell commands are the source of truth. One feature equals one phase and
worktree. Several configured providers may hand the same phase between their
sessions; only one session may mutate that worktree at a time. Run \`gsdt-list\`
before claiming work; attach or hand off with
\`gsdt-start -p <N>\` or claim new work with \`gsdt-start -n "<desc>"\`.

Use \`gsdt-flow\` for one step, then show the next. Continue only with \`--auto\`.
Run \`gsdt-flow-next <N>\` before every phase action:
discuss → UI decision → with screens: design
system, layout (sketch), UI phase → plan → independent review → replan →
execute → verifier/gap loop → with screens: UI check, UI look, owner test → verify work →
code review/fix → with screens: UI review, UI approval → security → done. The human decisions are discuss,
the design system and sketch, UI approval, and review findings. Never bypass a guard unless the user explicitly requests
\`GSD_SKIP_GUARD=1\`.

\`gsdt-finish\` is never automatic. Run it only with explicit user intent and as
the final action because it removes the worktree. Provider hooks are early
feedback only; \`gsdt-flow-next\` invokes the mandatory neutral guard. Arbitrary
shell commands outside GSD are outside this enforcement boundary.

Use test-driven development for every new or changed software behavior, including
bug fixes and quick or delegated tasks. Set workflow.tdd_mode to true when
creating the GSD project config. In phase plans mark behavioral tasks for TDD.
Run a focused test first and see it fail for the intended reason, implement the
change, run the test to green, then refactor. Record the test command and both
outcomes in the task summary. For a documentation-only task, check the document.

For several quick tasks or a fix brief, tell the user to run
\`gsdt-batch '<task list or brief>'\` in a terminal (the script, not the skill):
it makes a \`batch-*\` worktree and a fresh, cheaper session there. Never
\`/gsd-quick-batch\`. \`/gsdt-batch\` only works inside a \`batch-*\` worktree.

An idea or a rough requirement is not ready for \`gsdt-start\`: run the
\`gsdt-idea\` skill on it first. It talks it through, claims nothing, and
ends with an agreed brief and the command to start.

Try it before you show it: never show the user a new or changed screen, or ask
them to test one, before you have opened it yourself in a headless browser
(Playwright), used its main path and looked at the result. This holds in a
phase, a quick task, a batch and plain chat. Then say what you checked, and ask
only about what you could not check.
`;

// In a repo with a knowledge base (gsdt-domain seed; `rulesText(ui, true)`):
// the order and the human decisions name the requirements steps, and
// RULES_DOMAIN is added. Each pair is swapped whole in RULES_BASE.
export const RULES_ORDER_PLAIN = `discuss → UI decision → with screens: design`;
export const RULES_ORDER_DOMAIN = `study → requirements draft → gap review →
requirements approval → discuss → keep → UI decision → with screens: design`;
export const RULES_HUMAN_PLAIN = `The human decisions are discuss,
the design system and sketch,`;
export const RULES_HUMAN_DOMAIN = `The human decisions are the
requirements (the sheet), discuss, the design system and sketch,`;

export const RULES_DOMAIN = `
Knowledge base: this repo keeps what it knows about its field in
\`.planning/domain/\` (\`INDEX.md\` first). Read \`INDEX.md\` and the topic it
points to before a product choice, a requirement or an answer about how the
business works. A fact marked \`disputed\` is not a fact: ask the user. A phase
never writes \`.planning/domain/\`; its \`keep\` step writes \`<P>-DOMAIN.md\`
and the finish folds it in. The \`gsdt-domain\` skill says how
(\`gsdt-domain skill\` prints its path).
`;

export const RULES_SCREENS = `
Screens: every screen uses the design system in \`.planning/design/DESIGN.md\`
(tokens, components, page templates) — don't invent new styles. In a new
project with screens, "Design system" is a phase of its own, before any phase
with screens. The job comes
before the screen: each phase with screens first agrees with the user who uses
them and the 1–3 jobs they come to do (\`user:\` and \`## Tasks\` in
\`<P>-LAYOUT.md\`; the \`gsdt-ux\` skill says how), then picks a layout with
\`/gsd-sketch\` — the job as a click-through — before its UI-SPEC. Before verify
work, look at the built pages, not only the code: \`gsdt-ui check <N>\` opens
them in a browser, measures them, walks every job step by step and takes the
pictures; \`gsdt-ui look <N>\` lists what to answer for every picture and job —
open each one and write what you saw. A color or font that is not on the
style page is a finding (C11). Then \`gsdt-accept run <N>\`: the reviewer, who
never saw the code, tests the screens against what was agreed (the owner
test); verify work asks the user only its unclear lines. After the code review, show the user the sheet
(\`gsdt-ui sheet <N>\`) and run \`gsdt-ui approve <N>\` only after their yes. Never waive a finding or
skip a step without asking. \`gsdt-flow-next\` asks for each step (\`ui_gates\` in
\`.gsd.conf\`).
`;

// Only while the repo has no ROADMAP.md (the session that makes it): read the project's source documents through a helper.
export const RULES_SOURCES = `
Source documents (a new project's notes, decks, specs, call write-ups; files
or links): don't read them in this session, where each one stays in the
context until the end. Start one helper (a subagent) that reads them all and
writes one brief, \`docs/BRIEF.md\`: the scope, the decisions, the numbers and
the open questions, each with the file or link it came from. Read only the
brief; for one more detail, search the source for it, never read it whole,
and never read the same source twice. An agent with no helpers reads each
source once, in parts, and writes the brief before it goes on.
`;

// Only while the repo has no ROADMAP.md (\`reservedPhases\`, src/reserved.ts): what the roadmap of a
// new project starts with. @@LIST@@ = \`reservedList\`; the two "=" lines are added per reserved phase.
export const RULES_RESERVED = `
New project: the roadmap starts with @@LIST@@, in that
order, before feature phases. Give each its own group in REQUIREMENTS.md,
tell the roadmapper their order and check it before asking for approval.
\`gsdt-init\` checks it again when the session closes.
For unsettled money rules (including rounding), ask with an example.
Record any open choice in PROJECT.md. A blanket yes leaves it open.
`;
export const RULES_RESERVED_FOUNDATION = `"Foundation" = what every phase needs: the stack and the folder layout, the
base data model, the test setup and CI, the pre-merge check
(\`scripts/gsdt-premerge-check.sh\`), and how the app runs in a worktree.
`;
export const RULES_RESERVED_DESIGN = `"Design system" (only when the project has screens; with none, set
\`ui_gates = off\` in \`.gsd.conf\` and leave it out) =
\`.planning/design/DESIGN.md\` filled from the look the user picked out of
three built style options, its tokens and base components in code, and a style
page that shows them all (\`style_page:\`). In a repo that already has screens:
written down from them.
`;

// Only with "Foundation" reserved (a repo with no code, no ROADMAP.md yet): the stack is the owner's.
export const RULES_STACK = `
Tech stack: the research's stack (\`research/STACK.md\`) is a proposal, never
the decision. Before REQUIREMENTS.md and the roadmap: \`gsdt-stack init\`, show
the owner the options per part in plain words with your pick (the
\`gsdt-stack\` skill), fill \`.planning/STACK-CHOICE.md\`, and run
\`gsdt-stack approve\` only after the owner's yes. Record the choice in
PROJECT.md's Key Decisions; where it differs from \`research/STACK.md\`, the
choice file wins.
`;

export const RULES_ASKING = `
Asking the user (a decision, an approval, a discuss question): one question
at a time, in plain words — say what changes for the product or its users,
not which file or function. At most three options, the one you recommend
first with a one-line reason, and for each what choosing it changes. Say so
plainly when a choice is costly or cannot be undone: never make it sound
routine. Put everything needed to answer in the question itself, not in text
printed before it. If the user does not understand, ask again shorter, with
an example.
When a step says stop, or wait for the user: ask in plain text and end your
turn. Never assume the answer, also when your own defaults tell you to go on.
Money, legal, privacy and product calls are the owner's: always ask.
A command that needs the network (a review, a push) may be refused by your
sandbox: ask the user to allow it; never skip the step or report it as done.
`;

// `gsdt-rules helper` (src/commands/rules.ts `helperText`): THE answer to "how do I start a fresh
// helper here", by the agent that asks (`sessionProvider`). Printed only on request, never by the
// hook. @@MODEL@@ = ` -m <model>` from `.gsd.conf` `codex_helper_model`, or nothing.
export const HELPER_CLAUDE = `A fresh helper (Claude): start a subagent.
- Give it only what the step names (the brief, the file, the pictures):
  never your reasoning, your notes or what you saw while building.
- Use the model the step names; none named: the session's.
- When the step hands an answer in (--from <file>), save its answer to a file.
- Ask for a short result with the answer or diagnostics path and a concrete
  next step. Open the full answer or diagnostics when the step requires it.
- If it cannot run, tell the user and stop the step: never do the helper's
  job yourself, and never report it as done.
`;

export const HELPER_CODEX = `A fresh helper (Codex): a new process, never a helper inside this session
(that one shares this session's sandbox, and its context may not be fresh).
Write the brief the step names to a file (only that: never your reasoning or
notes), then run:

  codex exec --ephemeral -s read-only -C <folder>@@MODEL@@ -o <answer file> - < <brief file> > <stdout log> 2> <stderr log>

- <folder>: use the room, sketch or worktree the step names. Add
  --skip-git-repo-check if the prepared folder is outside a Git repository.
- Pictures: add -i <picture> for each one, right after --ephemeral, never
  last (it would take the - as a picture).
- The brief and files the helper reads go to OpenAI. Before queuing any
  helper or batch, check that the user's explicit approval covers the
  recipient (a fresh Codex helper at OpenAI), every payload and the step.
  Name the brief and files or screenshot sets. Ask in plain text and wait
  for approval of any scope the user has yet to approve.
- If the host requires approval to run with network access outside its
  sandbox, use its approval flow and quote the user's authorization.
- Keep the answer and logs outside tracked files. Report the exit status and
  relevant paths. Open the full result as needed. On refusal, usage limit or
  an empty answer, stop queuing helpers for this step. Report the actual reason.
  Do not retry a refused transfer or route it through another tool.
  Leave the step open.
`;

export const HELPER_OTHER = `Another agent (neither of these): ask the user who should be the helper,
and wait for the answer. Never do the helper's job yourself.
`;

export const RULES_RECORDING = `
Write it down in the repo, never only in chat or in notes outside the repo.
A decision the user makes: a row in \`.planning/PROJECT.md\` "Key Decisions",
in the user's own words. Work left for later: \`/gsd-capture\` (a todo); work
the size of a phase: \`/gsd-capture --backlog\` (a ROADMAP 999.x phase;
\`/gsd-review-backlog\` promotes it). Copy the decided rule into it, not a
summary. A note that says "own phase" or "later" with neither is lost work.
`;

export const CANONICAL_PREFIX = `<!-- gsd-toolkit:canonical:start -->
# GSD worktree workflow

This repo uses gsd-toolkit. Its full rules come from the installed toolkit:
run \`gsdt-rules\` and follow its output (Claude Code loads it when a session
starts). If \`gsdt-rules\` is not found, install the toolkit:
https://github.com/malyeg/gsd-toolkit#install

These hold even without the toolkit (a teammate, CI, a cloud session):
- One phase = one \`phase-<N>-<slug>\` git worktree; the main checkout stays
  on the base branch.
- Run \`gsdt-flow-next <N>\` before every phase action and follow it.
- \`gsdt-finish\` is never automatic: run it only when the user asks, as the
  last action (it removes the worktree).
- Never bypass a guard unless the user explicitly asks for \`GSD_SKIP_GUARD=1\`.

`;

export const CANONICAL_SUFFIX = `<!-- gsd-toolkit:canonical:end -->
`;

export const ENTRY_TEMPLATE = `<!-- gsd-toolkit:provider:start -->
## GSD worktrees (@@M@@ adapter)

Read and follow \`.gsd/INSTRUCTIONS.md\` (this repo's settings and core rules).
@@HOW@@
Use the \`gsdt-flow\` skill for the current step and report what comes next.
If the skill is unavailable, run \`gsdt-flow-next <N>\` and follow its action.
Continue through later steps only when the user requests \`--auto\`.
For toolkit command syntax and workflow order, this marked adapter and the
canonical document supersede older unmarked GSD text in this file. Continue to
follow repository-specific policy from that older text.
<!-- gsd-toolkit:provider:end -->
`;

export const ENTRY_HOW_DEFAULT = `Before any GSD or phase work, run \`gsdt-rules\` and follow its output: it prints
the toolkit's rules for the installed version.`;
