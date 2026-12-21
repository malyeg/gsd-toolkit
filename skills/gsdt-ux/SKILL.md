---
name: gsdt-ux
description: "Make screens easy for the people who use them. Five uses. style: three different styles of one sample screen to pick from, then the style page. design: before the sketch, the user from the personas, agree the 1–3 jobs, choose the pattern (popup or own page, dropdown or search, confirm or undo). validate: independent review before planning. review: judge each walked job against the ease rules. audit: walk existing screens with gsdt-ui walk and list the fixes. Use when gsdt-flow-next's design-system, layout or ui-look step names it, when the user wants style options, says a screen is hard to use or confusing, or asks which UI pattern to use."
---

# gsdt-ux — screens that are easy to use

A screen can look right and work, and still be hard: the user does not know
where to start, meets words they never use, is asked for things the app could
know, clicks and sees nothing happen. This skill is about that. Looks belong to
the design system and the layout rules; "does it work" belongs to the tests and
the verify walk; "does it do what was agreed" to the owner test after the look
(`gsdt-accept`, the `gsdt-domain` skill, part accept).

<!-- part-menu -->
Start it through the active provider's skill mechanism (Claude:
`/gsdt-ux style | design | validate | review | audit …`; Codex: `$gsdt-ux …`).
For a direct invocation, pick the part from the table. A flow step names the
part it needs. Run that command to load the shared rules and the selected part.

| part | what | flow step | run |
|---|---|---|---|
| style | the look, picked by eye; the style page | `design-system` | `gsdt-rules skill gsdt-ux --part style` |
| design | the user (from the personas), the jobs, before the sketch | `layout` | `gsdt-rules skill gsdt-ux --part design` |
| validate | independent review before planning | — | `gsdt-rules skill gsdt-ux --part validate` |
| review | judge the walked jobs after the build | `ui-look` | `gsdt-rules skill gsdt-ux --part review` |
| audit | screens that already exist | — | `gsdt-rules skill gsdt-ux --part audit` |
<!-- /part-menu -->

After compaction or a `/clear`, rerun the command for the current part.

Four ideas carry all of it:

1. **A screen exists for a job.** Name the person and the job before drawing.
2. **Every action costs.** Count them; agree the number; keep to it.
3. **Judge what the user sees**, from pictures in order, not from the code.
4. **You built it, so nothing surprises you.** A first-time user is judged by
   fresh eyes, never by the builder.

## The pick is the easiest

When you pick or recommend an option, yours is the one that is easiest for
the person doing the job: the fewest steps for the real job, the next step
always clear, a mistake caught early and easy to undo, right in the user's
language and reading direction. How other products do it is evidence, not the
reason. How much work an option takes to build only breaks a tie. Say the pick
first, and why in one line. For sketch variants the evidence is what the helper
saw in "Try the hardest job first" (design, step 7), next to the action
counts: fewer clicks do not win over a variant where the helper got lost.

## What it never does

- It never decides the jobs alone (the user is from the personas), never
  raises a `budget:` or writes `tasks: none` without the user's yes.
- It never picks the look for the user, and never waives a C11 finding or
  adds a color or font to the design system without the user's yes.
- It never lets the builder answer E1: no fresh helper, no answer (tell the
  user).
- It never opens the user's own browser, and in an audit never edits code.
