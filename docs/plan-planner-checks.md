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

1. **The screen agreement's points get ids** (`UI#1`, `UI#2`, …), like the edges of the
   spec. Source: the table rows under `## UI Considerations`, and of any other table of
   the UI-SPEC whose first column is headed "State". A row that is dismissed is left
   out; backstop and unresolved work as they do for edges. The column names differ from
   project to project, so the text of an item is the whole row. The words of these rows
   go in the prompt.
2. **A fixed list of hard cases.** New in the plan data: `hard_cases`, one entry per
   screen or stored thing that the plan changes, with the task that owns it.
   - a screen: long text · many or no items · small screen with large text · each
     language and direction · keyboard, focus and spoken words · waiting · failed answer ·
     late or outdated answer
   - a write: two people at once · the same request twice · someone without the right ·
     data written before this change
   Each case names the test that proves it, or says why it does not apply. The program
   checks that every case is there once, that the task exists, and that a reason is
   not hollow. A phase with a UI-SPEC or a layout needs at least one screen entry.
   One test may prove several cases: the list asks for proof, not for more tests.
3. **A test says what it starts from.** `proves` gets `start`: the data, who is signed
   in and the steps before, by the name of the fixture or helper. Empty is refused.
4. **The critic looks at exactly these.** Three lines more in its prompt: work out from
   the code whether `start` really gives the state the test expects; open each existing
   test the plan speaks about and compare; look for anything the spec or the UI-SPEC
   calls unchanged that a task changes. The planner's prompt gets one line: say of an
   existing test only what its assertions show.

`PLAN.md` shows the hard cases as a short table and `start` beside each proof, so the
builder and the reviewer see them.

**Not changed:** the limits on plans, tasks and files, the number of tries, one critic,
the order of the steps. "The simplest plan that meets the spec" stays rule 1.

## Tests first

In `tests/ts/p21-planner.test.ts`: UI ids from the three shapes of table, dismissed
rows left out, no UI-SPEC gives none; a plan without a UI id is refused; each rule of
`hard_cases` and `start` with its condition flipped; a revision that changes one entry
keeps the others; the rendered plan still passes the readers of gsd-core and the flow.

## Trying it

- One dry run on the fourth, throwaway feature first, never on the race's three.
- **The race again, same three features.** Today's nine plans are kept as they are:
  same starting commit, nothing about that planner changed. Only ours run again, three
  rounds. The judge scores every pair afresh, blind, in a new random order.
- **One new feature as well**, for both planners, three rounds. The changes above come
  from what the judge said about the first three, so a win there alone could be a plan
  written for the judge.
- The rules to go on stay as they were: no critical mistake; for each feature the
  middle quality score is not lower; the middle cost at least 25% lower; time at most
  10% higher. The new feature has no answer key, so its score is the quality part only.
- Cost guess, at API prices: about $15 for our nine runs, $45 for the new feature.

If it passes, the owner decides about merging it as an experimental command. If it does
not, today's planner stays and this branch rests.
