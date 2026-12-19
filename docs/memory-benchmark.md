# Compare memory configurations

Use `gsdt-memory compare MANIFEST.json` to compare recorded runs before deciding
whether to enable a memory configuration. The command reads explicit local
logs and measurements. It does not run an agent, change settings or select a
configuration for the project.

## Prepare the experiment

Choose the workloads and their scoring criteria before running any variant.
Use the same starting code, task, inputs, initial decisions, provider models,
tools, cost basis and cache conditions for both runs of each workload.
Keep each run isolated and capture its complete provider JSONL logs, including
usage by helpers. Repeat workloads when needed to capture variation.

| Variant | Configuration |
| --- | --- |
| A | `GSD_MEMORY_MODE=off`, current native memory (baseline) |
| B | `GSD_MEMORY_MODE=selective`, phase note pointer with current native memory |

Include at least one of each scenario below. A scenario describes the same
workload under both configurations. Document the exact settings and the
workload's scoring checklist alongside the private manifest. Leave native memory settings unchanged in both runs.

| Scenario kind | Workload |
| --- | --- |
| `single-agent` | Complete a task with one provider |
| `claude-to-codex` | Start with Claude and finish with Codex in the same phase worktree |
| `codex-to-claude` | Start with Codex and finish with Claude in the same phase worktree |
| `fresh-session` | Resume a task in a fresh session using the same provider |
| `parallel-worktrees` | Complete tasks in separate worktrees, carrying the relevant shared decisions forward |

Score each completed run against the same acceptance checklist. Record
whether the whole task was correct and how many of the predeclared important
decisions it preserved and applied correctly. Count additional model calls
that the memory configuration requires beyond the ordinary task workflow.
Record actual comparable costs in integer millionths of a single currency,
including any helper calls. Use zero cost only when it is a measured zero.

## Small live phase trial

Claude Haiku 5.5 planned a locker billing function. A fresh Codex session
using GPT-6 Luna implemented it and ran tests. Both started from the same
seed files and used the toolkit's step rules. The rule was in the plan in
each run. The trial used one planning and one implementation session per
mode, without the wider GSD orchestration or reviews.

| Mode | Plan tokens | Execution tokens | Total | Excluding cache reads | Independent checks |
| --- | ---: | ---: | ---: | ---: | ---: |
| Off | 31,516 | 83,502 | 115,018 | 16,836 | 13/13 |
| Selective | 31,514 | 55,330 | 86,844 | 23,450 | 13/13 |

Selective added a 57-byte reminder to each step. Neither agent chose to
record or retrieve notes. This tests the case where the plan already
contains the decision. It leaves open whether an agent would look up a
missing decision. The total fell 24.5% while the count excluding cache
reads rose 39.3%. Cache reuse and tool activity varied. One pair of runs
cannot establish savings or a typical cost. Two preliminary planning sessions
with blocked shell commands were excluded before the task instructions
were clarified for all measured modes.

The trial used the provider's final usage receipts. Check Claude streaming
usage against the final receipt before relying on a JSONL baseline.
Intermediate assistant events can understate output tokens. Count each
token once. Codex supplied no comparable dollar cost, so the trial
does not establish eligibility. When measured cost is missing, use
`gsdt-memory baseline` for token counts and leave the cost check open.

## Supply the manifest

Create a JSON object with `version` set to 1, a three-letter uppercase
`currency`, and a `scenarios` array. The example below shows one scenario.
Add the other four required kinds and any repetitions before running the
comparison.

```json
{
  "version": 1,
  "currency": "USD",
  "scenarios": [
    {
      "name": "Resume the build with Codex",
      "kind": "claude-to-codex",
      "expectedDecisions": 3,
      "runs": {
        "A": {
          "logs": ["a/claude.jsonl", "a/codex.jsonl"],
          "costMicros": 180000,
          "correct": true,
          "retainedDecisions": 2,
          "extraModelCalls": 0
        },
        "B": {
          "logs": ["b/claude.jsonl", "b/codex.jsonl"],
          "costMicros": 160000,
          "correct": true,
          "retainedDecisions": 3,
          "extraModelCalls": 0
        }
      }
    }
  ]
}
```

The numbers and paths above are illustrative. Replace them with measured
values for the chosen workload.

- Each scenario needs a unique name, a positive `expectedDecisions` count
  and one run for A and B. For historical experiments the comparator also
  accepts four labels A through D. Use the same set for every scenario.
  These labels only identify measured runs and never activate a feature.
- Every run needs full JSONL session logs, using absolute paths or paths
  relative to the manifest. List provider switch logs in chronological
  order, with all source provider logs followed by the destination provider
  logs. Fresh sessions and parallel worktrees need at least two distinct
  session logs. List the worktrees in the same order for each parallel
  scenario variant. The provider sequence and number of session logs must
  match between variants of a scenario.
- `costMicros`, `retainedDecisions` and `extraModelCalls` are nonnegative
  safe integers. `retainedDecisions` cannot exceed `expectedDecisions`.
  `correct` is a JSON boolean.

The manifest and logs can contain private paths and workload details. Store
them locally and use the aggregate report when sharing results.

```sh
gsdt-memory compare ./manifest.json
gsdt-memory compare ./manifest.json --json
```

The text report summarizes totals and eligibility. The JSON report orders
scenarios as in the manifest and identifies them by their kind. Both omit
the workload names, log paths, transcript text, session IDs and message IDs. A delta is the variant's measurement minus A's
measurement. Token totals follow [the baseline reader](memory.md#inspect-existing-settings-and-usage)
and sum recorded input and output, including cache reads and writes within
input and reasoning within output. JSON includes the cached, uncached and
cache-write input breakdown and reasoning output counts. Cost uses the
supplied measurements.

The comparison rejects missing measurements, logs with malformed or skipped
usage records, files without positive usage counts, duplicate file contents
and overlapping usage detected by the baseline reader. Use complete, distinct
logs for every run. The comparator relies on the operator to confirm that
all work and costs were captured, the scenarios were comparable and the
scores accurately represent the workload. Logs without usage identities can
limit detection of overlaps.

## Acceptance criteria

Each candidate receives an independent eligibility result. A candidate
qualifies only when all six checks pass.

- Aggregate tokens across the measured workloads are at most A's.
- Aggregate cost is at most A's.
- Every task passed its correctness checklist.
- Every important decision was retained in every run.
- At least one provider switch retained more decisions than A.
- No additional mandatory model calls were required.

Inspect individual scenario deltas even when the aggregate passes. The
result applies to the supplied workloads and measurements. If none of the
candidates qualify, keep the current setup and investigate the failed
criteria before repeating the experiment.

Exit code 0 means at least one candidate qualifies, 1 means none qualify and
2 means the manifest or log evidence was invalid or unreadable.
