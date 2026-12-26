# Plan: big phases, and fewer tokens for each build

Status: **a design, nothing built**. 2026-12-26. [Roadmap](ROADMAP.md) number 7.
Measured on saved builds of a made-up project and on made-up plans; no paid run.

## What it must solve

1. A costly model for every builder.
2. Plans too big for one builder's memory.
3. Phases of 100 tasks and more. `gsdt-plan` allows 9 plans of 4 tasks.
4. Rules and briefs that each builder reads.
5. A big `UI-SPEC.md` that is searched again and again.
6. An old compact point that stays in a worktree.
7. What a builder gets again after each squeeze of its memory.

## What we know

**The planner.** Tried with made-up plans on `checkPlan`:

| Plan | Answer |
|---|---|
| 25 plans that cover all of 100 promises | refused: at most 9, "or say in assumptions which part does not fit" |
| 9 plans, 64 promises left out and said in assumptions | refused, 64 times "no task proves it" |
| 9 plans, 360 promises, 10 on each test | passes |

So nothing is left out in silence, but the advice is a dead end, and the only
way through is to stuff the plans.

**The builder.** 14 saved builders, all on Sonnet, one small project. The words
of the plan tell best how full the memory gets (fit 0.95; tasks 0.82): about
140,000 tokens, plus 14,600 for each 1,000 words. The worst miss was 34,000.

| Plan words | 2,159 | 4,890 | 8,062 | 8,309 | 13,132 | 16,386 |
|---|---|---|---|---|---|---|
| Fullest memory | 138k | 201k | 248k | 287k | 340k | 366k, squeezed |

**What it reads.** gsd-core gives each builder about 50,000 tokens of its own
texts. Of one of our plans of 8,062 words, half is not tasks; 1,189 words are
the review ledger, which a builder does not need.

**Why plans are long.** Many promises, each with its own test (320 to 600 words
for each), not the wording. In a phase from a brief of 40 words the plans had
26,859 words, and 30 of 68 proofs had only a line of our own design steps
behind them. That is number 9 of the roadmap; the scope rule (number 2) comes
first.

**The design steps** grew the same way: they had no rule for what belongs to a
phase and no end for their rounds. In one job 81% of 46 minutes was the
reviewing helper.

## The pick

Small parts that work while gsd-core still starts the builders. Our own build
step could also drop most of gsd-core's 50,000 tokens, but then commits,
worktrees and recovery are ours too. Only if the trial still shows squeezes.

## Steps, in this order

### 1. A size check before the build

- Most words in a plan = (compact point - 140,000) / 20: 8,000 at 300,000 and
  3,000 at 200,000. No saved build within it went over its compact point.
- `gsdt-plan` refuses a bigger plan. For gsd-core's plans `gsdt-flow-next` warns.
- At most 3 promises for each test. A first guess, to be tried.
- The dead-end advice goes; the message names the groups of step 2.
- The review ledger moves out of the plan to a file of its own.

### 2. One phase, planned in groups

- A short first turn writes `<P>-GROUPS.md`: 2 to 8 groups, what each delivers,
  its promise ids. Code checks that each id is in exactly one group.
- `gsdt-plan` runs once for each group, in order. A later group gets what the
  earlier ones create, as if it exists.
- All groups are planned before the build, so plan, review, build and their gates
  stay as they are. The price: a later group cannot learn from built code.
- Promise ids stay the phase's; plan numbers run on.
- A hard case is answered in the group that changes that screen or stored thing.
  At the end one check over the whole phase: each id proven, each page named.
- One review for each group and a short look at the seams, in one
  `<P>-REVIEWS.md`. It counts only when all groups are in it.
- A replan touches the group with the finding, and a group that uses something
  whose shape changed.

### 3. One file for each page of the UI-SPEC

One read gives about 100 KB at most, so a bigger spec can only be searched.

| Way | Verdict |
|---|---|
| a. Really split files | breaks what reads the one file: gsd-core's ui-phase, plan, execute and ui-review steps, and our agreement hash, design review, guard, doctor and foreman |
| **b. The spec stays the source; code cuts the page files** | **the pick**: gets old only when the spec changes, and any plan can name a page file |
| c. Code cuts one sheet for each plan | also gets old when a plan changes, and code must guess the pages of a gsd-core plan |

- gsd-core writes the spec by topic (layout, color, words). So each page of the
  layout first needs its own heading, `## Page: /path`. All else is shared.
- Code writes `<P>-ui/shared.md` and one file for each page, word for word, with
  the line numbers of the spec. No page headings: no cut, as today.
- All parts together must equal the spec. A page of the layout with no heading,
  or a plan that names a missing page file, stops before the build.
- Line 1 holds the hash of the spec. Another hash: cut again, no AI.
- A builder reads `shared.md` and its pages, and only those after a squeeze.
- What it can miss: a rule for all pages that sits under one page. `shared.md`
  ends with the list of the other pages, and the design review reads the whole.

### 4. Two warnings of `gsdt-doctor`

- The project's setting gives every builder the costly model. The clear default:
  Sonnet builds, Opus reviews. One harder plan may ask for more with gsd-core's
  `agent_hint`, which names a builder type with its own model.
- A worktree's compact point is lower than the project's. Only `gsdt-start` writes
  it there today. `--fix` may write the new one.

## Proof

| Cause | Where in the code | How we prove it | Needs our own build step |
|---|---|---|---|
| 1 | `src/commands/doctor.ts`, `renderPlans` | three settings; a made-up plan with a hint | no |
| 2 | `checkPlan`, `src/commands/flow-next.ts` | the made-up plans above, and the 14 builds | no |
| 3 | `src/commands/plan.ts`, `src/planner.ts`, `reviewsProblem` | the trial | no |
| 4 | `renderPlans` | words of the same plan before and after | only for gsd-core's texts |
| 5 | a small new file, the ui-phase step text, the check before the build | parts equal the spec; a missing page stops | no |
| 6 | `src/commands/doctor.ts` | a worktree at 200,000 in a project at 300,000 | no |
| 7 | nothing: ours is about 3,000 tokens at most; fewer squeezes is the gain | the trial counts the squeezes | perhaps, not checked |

**The trial**, when the owner says go: one phase of the made-up project, about 100
promises, 6 pages, a UI-SPEC over 100 KB, compact point 300,000, Sonnet builds.
Five rules in the spec that are easy to miss. Good when every id is proven, no
builder is squeezed, none of the five rules is missed, and a wrong id and a
missing page file each stop it. Planning costs about $25 to $35 (3 to 4 groups,
from $8.32 for a small phase), plus reviews. The build is not priced yet.

## Not sure

- The size rule rests on one small project. In a big codebase a builder reads
  more: measure the 140,000 again there.
- Words stand for work. The same work in fewer words may not save as much.
- Cause 7 rests on one saved squeeze.
- What a real planner does with today's dead-end advice was not tried.
