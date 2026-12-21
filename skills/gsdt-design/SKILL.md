---
name: gsdt-design
description: "Design, validate, review and audit screens for ease of use. Use for style choices, user jobs and layout patterns before sketching, independent review of proposed screens, judging built screens, or auditing screens already in use."
---

# gsdt-design — screens that are easy to use

Start through your provider's skill mechanism (Claude: `/gsdt-design style | layout | validate | review | audit …`, Codex: `$gsdt-design …`). For direct use, pick the part from the table. Run its command to load the shared design rules and the selected part.

| part | what | run |
|---|---|---|
| style | the look, picked by eye | `gsdt-rules skill gsdt-design --part style` |
| layout | the user (from the personas) and jobs before the sketch | `gsdt-rules skill gsdt-design --part layout` |
| validate | independent review of the proposed screens | `gsdt-rules skill gsdt-design --part validate` |
| review | judge the walked jobs after the build | `gsdt-rules skill gsdt-design --part review` |
| audit | screens that already exist | `gsdt-rules skill gsdt-design --part audit` |

Run the current part again after compaction or `/clear`.

Load individual standards with `gsdt-rules skill gsdt-design --part <topic>`.
Available topics are `usability`, `forms`, `visual`, `accessibility`, `scenarios`
and `patterns`. Apply the guidance to the task and record justified exceptions.
