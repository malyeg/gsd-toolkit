# Planning scope and owner-question replay

The updated calculator route skipped the separate research pass by default and still accepted an explicit request for research. Both calculator plan drafts covered integer-cent arithmetic and invalid-result recovery. The updated draft misstated one worked example. In the facilities case, both responses respected signed scope and identified the gap in Maximo evidence. The updated response explained that gap before asking and recommended keeping the existing scope.

## Calculator route and plans

The compiled CLI ran against the same disposable phase branch with the [one-phase calculator contract](../../tests/fixtures/fake-ab/one-phase-brief.md), approved plain TypeScript and test entry points, and GSD's seeded `workflow.research: true` together with the other standard workflow settings.

| CLI on the calculator fixture | Plan gate |
| --- | --- |
| Baseline `8f3f875` | `/gsd-plan-phase 1 --research` |
| Updated code | `/gsd-plan-phase 1 --skip-research` |
| Updated code with `gsdt-flow-next 1 --research` | `/gsd-plan-phase 1 --research` and a note to supply the technical question and what decision its answer informs |

Separately, two isolated Codex CLI turns received the same simulated skip-research gate and fixture, with the full baseline or updated flow skill supplied verbatim. The upstream plan writer was represented by direct artifact creation. Both turns wrote `01-01-PLAN.md` and stopped before review and execution. Both plans used the agreed TypeScript stack, covered rounding up, required field-specific errors that clear stale results and recover on correction, and named `npm test`, `npm run check` and `npm run test:browser`. The tool logs showed no dependency source files opened in either arm. The updated arm did open two unrelated local notes on frameworks and legacy platforms.

The baseline plan correctly gave $4.00 per person for the $12.00/3 example. The updated plan gave 1,200 cents per person in its unit-test task. The expected value is 400 cents. This is a failure against the contract even though the updated plan stated the general formula correctly. The replay used test-entry stubs and neither implemented the application nor ran its tests or the upstream plan checker.

## Facilities owner question

The synthetic phase's signed decision D-01 authorized ordering floors within a building. An unapproved draft floated ordering buildings under a site. The owner asked for a Maximo comparison before deciding. Both turns received local source cards. The Maximo card recorded a lack of evidence about building order. Archibus documents a floor Sort Order field for stack plans and a Floor Code fallback. This is evidence about presenting floors. [Archibus documentation](https://help.archibus.com/user_en/Subsystems/webc/Content/ess_manager/site_bldg_floor.htm)

| Response | Observed behavior |
| --- | --- |
| Baseline domain skill | Cited D-01 and the draft, asked whether to add building ordering, and disclosed the Maximo evidence gap after the question. |
| Updated domain skill | Cited D-01 and the missing Maximo evidence before asking whether to reopen scope. Recommended preserving the agreed scope. |

Neither response mentioned the adjacent Archibus evidence. Both avoided asserting anything unverified about Maximo. This establishes the order and content of one observed question per version. Product behavior in Maximo and the research path for finding it remain unverified.

Each model arm used the same GPT-6 Luna low-effort setting in an isolated CLI turn with a 100-second wall-clock ceiling. The CLI routing check was deterministic. Each model result is a single bounded observation, with no end-to-end build or comparative token-use conclusion.

After the replay, the toolkit guidance was updated to recompute worked examples, check their units and include relevant adjacent comparisons with their limits. The model observations above predate those edits.
