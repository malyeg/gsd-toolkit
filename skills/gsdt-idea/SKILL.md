---
name: gsdt-idea
description: "Turn an idea or a high-level requirement into work that is ready to start. Takes plain words. It talks the idea through with the user, sorts it (drop it, keep it for later, a small job, one phase, several phases) and, only after the user agrees, prints the gsdt-start command with the agreed brief. It claims no phase and writes nothing to the repo. Use when the user has an idea or a rough requirement, asks whether or how to build something, or wants to brainstorm a feature."
---

# gsdt-idea — from an idea to work that is ready to start

`gsdt-start` builds a feature whose scope is already clear. This skill is the
step before it: the user has an idea or a rough requirement that says too
little. Start it through the active provider's skill mechanism (Claude:
`/gsdt-idea <idea>`; Codex: `$gsdt-idea …`). It runs in any session and any
checkout: it only reads.

## What it never does

- **It claims nothing.** Never run `gsdt-start`, `gsd-phase` or anything else
  that adds a phase or a worktree. The last step prints the command; the user
  runs it. `gsdt-start` claims and pushes the phase at once, even when it
  cannot open a session.
- **It writes nothing to the repo.** No file, no commit. The draft lives in
  this conversation until the user picks an outcome; the agreed brief is
  saved outside the repo, for `gsdt-start --brief`. Do not run `gsd-explore`
  here: it saves files in the checkout and commits them.

## 1. Read the input

- **Plain words:** that is the idea.
- **Unclear what is meant:** ask.

## 2. Look before you talk

Keep this check short.

- Check `gsdt-list --brief` and `.planning/ROADMAP.md` including 999.x. Does a
  phase already cover it? Then say so and name `gsdt-start -p <N>`.
- The code and docs, just enough to say what the product does today.

## 3. Is it ready?

Work is ready when these four are answered, in product words:

1. **Who** is it for, and why do they need it?
2. **What** can they do afterwards that they cannot do now?
3. **What is left out** on purpose?
4. **Done when:** how will the user see that it works?

An idea that answers all four is ready: ask nothing, go to step 5. Anything
less is thin: go on to step 4.

## 4. Talk it through

- One question at a time, in plain words, at most three options, the one you
  recommend first with a one-line reason.
- Ask only for missing business or domain details from the four points.
  Keep routine engineering and UX choices out of the brief's open questions.
  Stop when the four are answered or the user says it is enough.
- What the code or the docs can answer (how it works today), find out
  yourself: do not ask the user.
- **Never invent product intent.** What the product should do is the user's
  call. A guess is asked as a question with your recommended answer; it is
  never written down as a fact. What stays unanswered goes under "Open
  questions".

## 5. Sort it

Propose one outcome and why; the user decides.

| Outcome | When | What happens |
|---|---|---|
| drop | the talk showed it is not worth doing | nothing is made |
| later | worth doing, not now | ask before running `gsd-capture` (a todo) or `gsd-capture --backlog` (phase-sized): it writes to the repo |
| small job | no product decision is open and a few files change | say so and name `gsdt-batch '<task>'` (a terminal) or `gsd-quick`; a hint only, the user may still want a phase |
| one phase | one feature that ships on its own | steps 6–7 |
| several phases | too big for one, or parts that ship on their own | show the split and the order first; each part gets its own brief |

## 6. The brief

Write it in the conversation, in product words (no file or function names):

```
Title:          short; it becomes the phase name
Why / for whom:
What changes:   what the user can do afterwards
Out of scope:
Done when:
Open questions: (what nobody answered yet; discuss picks these up)
```

When a source informs the brief, name its relevant heading, row, or item beside
the requirement or open question it supports. Put constraints shared by several
questions with the phase scope. Use the source's own title or wording.

Show it and ask for a yes to this exact text. Change it until the user
agrees, or stop when they say no.

## 7. Hand over

Print the command; do not run it. Running it is the user's decision to start
building: it claims a phase and makes its worktree.

- Save the agreed brief, word for word, to a file OUTSIDE the repo (for
  example `~/.config/gsd/briefs/<repo>-<slug>.md`; never in the checkout),
  then print `gsdt-start --flow -n "<Title>" --brief <that file>`. The start
  saves it as `<P>-BRIEF.md` in the new phase's folder, committed on the phase
  branch, so every step reads it (a pasted message is lost at the next
  `/clear`).
- If the file cannot be written: print `gsdt-start --flow -n "<Title>"` and
  the brief in a block to paste as the first message of the phase session.
- Several phases: one line each, each with its own brief, in the agreed
  order; say which can run at the same time.
- Add `--provider <name>` when the user named one.

End with one short list: the outcome, and the command(s) to run.
