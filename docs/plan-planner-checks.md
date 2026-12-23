# Plan: our planner asks for more checks

2026-12-23. For `gsdt-plan` (experimental, branch `task/planner-trial`, not merged).

## Why

In the race of 2026-12-22 our planner was much cheaper and quicker, but the judge
would rather build from today's plan in eight pairs of nine. The nine judgements name
the same holes again and again:

| Hole | Seen in |
|---|---|
| A point of the screen agreement has no check: long names, many people, large text on a small screen, a failed or late answer, focus and spoken words | 8 of 9 pairs |
| A test does not say what it starts from ("starts at version 2", but the test data gives version 1) | 3 |
| A false word about an existing test ("passes today", "covers every path") | 7 |
| Something the agreement calls "unchanged" is changed | 2 |

**The cause of the first one is in the code.** `phaseItems` gives an id to every
requirement, example, decision, edge and must-not, and `checkPlan` refuses a plan that
leaves one unproven. `<P>-UI-SPEC.md` is only on the reading list. None of its points
gets an id, so nothing notices when a check is missing. gsd-core's planner does lift
them (its template says so under `## UI Considerations`).

## What changes

Codex reviewed the first version on 2026-12-23: go with changes. They are in below.

1. **The screen agreement's points get ids** (`UI#1`, `UI#2`, …). Source: the table rows
   under `## UI Considerations`, and of any other table of the UI-SPEC whose first column
   is headed "State" (a table is counted once). Columns differ from project to project,
   so the text of an item is the whole row. The three outcomes are gsd-core's own:
   - covered: a task proves it, and it becomes a truth of that plan (`must_haves.truths`);
   - backstop: a task proves it, and it becomes a truth with `verification: backstop`;
   - unresolved: nobody agreed what is right, so no proof is asked; it is written under
     Assumptions of the plan. Dismissed rows are left out.
   Covered edges of the spec become truths in the same way (gsd-core does so too).
2. **Hard cases, on the task that owns them** (`task.hard`). One entry per screen or
   stored thing the task changes; one entry may name several screens that look and
   behave the same.
   - a screen: long text · many items · no items · small screen · large text · other
     language · keyboard and focus · spoken words · waiting · failed answer · late answer
   - a write: two at once · same request twice · no right · old data
   Each case points at a proof of the plan by its name, or says why it does not apply.
   The program checks that every case is there once, that the proof exists, and that a
   reason is not hollow. A proof made for a `UI#` point counts, so nothing is said twice.
   They sit on the task, so a revision replaces them with the task and no new merge rule
   is needed.
3. **No screen is left out.** Every page of the layout's `pages:` line must be named by a
   screen entry. The critic, not the program, looks for writes and for screens that no
   entry names: code cannot know them.
4. **A proof says what it starts from and what it must see.** `proves` gets `start` (the
   data by the name of its fixture or helper, or the plain values; who is signed in; the
   steps before) and `expect` (the exact thing the assertion looks at). Empty or hollow
   is refused. `PLAN.md` shows each proof on its own row: task, test, start, expect, ids.
5. **A real finding must change the plan.** Today an answer "real, task 1.1" passes with
   task 1.1 as it was. From now on the task it names, or a risk or threat of that task,
   must differ from before, or a task must be gone. Else the program sends it back.
6. **The critic looks at exactly these**: would the assertion fail if the thing were
   broken; does `start` really give the state the test expects; what do the existing
   tests the plan speaks about really assert; what does the spec or the UI-SPEC call
   unchanged that a task changes; which screens and writes are missing from the hard
   cases. The planner's prompt gets: say of an existing test only what its assertions
   show; one test may prove several cases.

**Not taken from the review:** a link from each proof to one of the task's commands. The
commands of a task all run anyway, and a wrong link would be one more false claim.

**Not changed:** the limits on plans, tasks and files, the number of tries, one critic,
the order of the steps. "The simplest plan that meets the spec" stays rule 1.

## Tests first

In `tests/ts/p21-planner.test.ts`: UI ids from the shapes of table seen so far, a State
table inside `UI Considerations` counted once, the outcomes apart, no UI-SPEC gives none;
each rule above with its condition flipped; two proofs of one id with different starts
stay apart in what the critic reads; the command from start to end in a project with
screens, with a revision. One plan of that project is read by the real gsd-core.

## Trying it

- One dry run on a throwaway feature first, never on the race's features.
- **The race again, same three features.** Today's nine plans are kept: same starting
  commit, same models by the records (`claude-opus-5-6` with its helpers), same way of
  counting cost. Only ours run again, three rounds.
- **One new feature as well**, both planners, three rounds, run in turns. The changes
  above come from what the judge said about the first three, so a win there alone could
  be a plan written for the judge.

### The rules of this race, fixed before the first run

- **Judge:** Codex, blind, names and paths removed. Each pair is judged twice, the second
  time with X and Y swapped, and the two scores are averaged: one reading moved by about
  a point last time, which is as much as the gap we measure.
- **Quality, first three features (0–100), as before:** 50 for the hidden key (points
  noticed out of 7), 20 every agreed point has a task and a check, 15 the tasks can be
  carried out as written, 15 no false claims. The new feature has no key: its last three
  parts, times two.
- **Critical (one is enough to fail):** an agreed point with no task, a shipped migration
  edited, saved old bills changed, a permission hole, or a plan today's flow cannot read.
- **Cost:** what Claude reports for the whole planning step at API prices. **Time:** the
  clock from start to end of the run (`minutes`). Both as the middle of three rounds, per
  feature. The old runs' cost and time were taken a day earlier, so the new feature,
  where both run in turns, decides about cost and time if the two disagree.
- **A run that fails or runs over two hours** counts as a failed plan of that planner. A
  usage limit or an outage is run again. A run whose cost is unknown is run again.
- **It passes when**, for each of the four features: no critical mistake in ours, the
  middle quality is not lower, the middle cost at least 25% lower and the middle time not
  more than 10% higher. And the judge would rather build from ours, or finds them the
  same, in at least half of the readings.
- Cost guess, at API prices: about $15 for our nine runs, $60 for the new feature with
  the steps before planning.

Written down before the new feature's first run (2026-12-23): the new feature was drawn by
lot from three (comments on a bill). Both planners run it at the same time, not in turns:
the conditions are the same and it is quicker. The planner was frozen at 0b379e0 before
its maintainer saw the answer key again; nothing was changed after the dry run.

If it passes, the owner decides about merging it as an experimental command. If it does
not, today's planner stays and this branch rests.

## Result (2026-12-23): it does not pass

Every run ended with a plan today's flow can read. The middle of three rounds:

| Feature | Quality, today | Quality, ours | Cost, today | Cost, ours | Minutes, today | Minutes, ours |
|---|---|---|---|---|---|---|
| Unequal shares | 93.5 | 95.5 | $12.46 | $4.27 | 43.6 | 11.5 |
| Who owes whom | 90.9 | 91.9 | $12.00 | $3.80 | 45.8 | 11.0 |
| Settled bills | 93.4 | 92.4 | $8.55 | $3.42 | 29.8 | 9.0 |
| Comments on a bill (new) | 90 | 87 | $11.95 | $4.65 | 38.9 | 14.5 |

- **A critical mistake in ours, in two of three rounds of the new feature**, found in both
  readings each time: after another person signs in from a second tab, a redraw can show
  them the first person's unsent comment. The spec forbids it (EX-10). Today's plans had
  no critical mistake.
- Quality is lower on two of four features. Cost and time pass on all four.
- The judge would rather build from ours in 9 of 24 readings (7 of 18 on the old
  features, 2 of 6 on the new one). In the first race it was 1 of 9.
- The new feature did its job: the gain on the old features did not carry over to it.

What still goes wrong, by the judge's notes:

- **Tests that cannot fail**: the saved amounts are the same as the recalculated ones, the
  list is already in the right order, two causes are there at once. The critic was asked
  to look for this and missed it.
- **Rules in the running text of the UI-SPEC**, outside its tables, still have no id.
- **An id counts as proved when a test names it**, also when the design cannot keep the
  promise. That is how the draft leak got through.

By the rules set before the race, today's planner stays and this branch rests. Our runs
cost $51 with the dry run, today's planner on the new feature $38 (at API prices, without
the helper that prepared the feature and the judge).
