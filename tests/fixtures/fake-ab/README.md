# Replay the calculator browser checks

From the toolkit checkout, pass the path to the Codex checkout of the simulation.

```sh
bash tests/fixtures/fake-ab/replay-calculator.sh /path/to/fake-ab/codex
```

The command archives the recorded revision into a temporary directory, installs its locked dependencies from the npm cache, runs the calculator's `--all` mode and removes the directory on exit. It requires Node 24, a populated npm cache, Playwright with its matching Chromium installed, and permission to start local loopback servers. Playwright defaults to the global npm installation. Set `PLAYWRIGHT_MODULE` to an absolute package path to use a different installation. Set `TIP_SPLIT_PORT` to a free loopback port if the development server reports a port collision.

The local replay passed 19 checks in headless Chromium. Fifteen exercised interactions and layout against Vite, and four exercised lifecycle, offline editing and persistence against a production build. Node reported 21 passing tests because it also counted the two enclosing tests. An earlier sandboxed run failed both server launches with `listen EPERM` before any of the 19 checks executed.

Headless tab switching emitted no visibility or back-forward cache events. The lifecycle case confirmed that the current document kept its split after switching tabs and simulated a persisted `pageshow` event to verify recalculation. Mobile app switching and back-forward cache restoration, decimal and numeric soft keyboards, and screen-reader traversal and spoken announcements remain open for physical-device verification.

## Proposed final comparison

[The one-phase brief](one-phase-brief.md) is the shared input for the later
before-and-after runs. Its amount and group-size limits are fixture assumptions.
Give each run a fresh copy of the same empty starter, the same brief and owner
answers, and the same model, settings and permissions. Use the common ancestor of the fix branch and main,
`7833be8da610b4d3f0c99f11fbb98ed090edefd7` (v0.25.0), as the proposed
control. Record the exact final revision before running the comparison. For each acceptance example, record the observed result,
alongside elapsed time, model usage, cost when available and owner interventions.

### Record elapsed time and the first usable split

Wrap each provider invocation in the attempt recorder. Use a fresh filename for
each turn or retry, and direct the provider's ordinary output to its usual
destination. For example, the following offline command exercises the recorder:

```sh
node tests/fixtures/fake-ab/record-attempt.mjs /tmp/tip-split-smoke.jsonl -- node -e 'console.log("fixture")'
```

The first record is flushed before launch. A normal exit, launch failure, or
handled interruption adds the end time and elapsed milliseconds. A lone start
record leaves the attempt in flight as of the last recorded event. Keep it in
the comparison and mark the end time and duration unknown.

Use `gsdt-record-attempt` and `gsdt-report-usage` from an installed toolkit, or run
the corresponding scripts in `lib/usage` directly with Node. Label each provider
invocation with its workflow step and role and save the raw provider stream.
Use Claude's stream JSON mode for the parent and prefer foreground native helpers
when the workflow supports them. Run Codex with JSON output for a separately
launched review. For example, these commands capture a planning turn and its
subsequent independent review in their respective worktrees.

```sh
gsdt-record-attempt "$logs/plan.jsonl" --provider claude --step plan --role parent -- \
  claude -p --output-format stream-json --verbose --include-partial-messages < "$brief" > "$logs/plan.stream"
gsdt-record-attempt "$logs/review.jsonl" --provider codex --step review --role reviewer -- \
  codex exec --ephemeral --json -s read-only - < "$review_brief" > "$logs/review.stream"
gsdt-report-usage "$logs/plan.jsonl" "$logs/review.jsonl"
```

The recorder flushes accounting data as it receives it. For a Claude turn, it
deduplicates assistant messages by provider message ID and tracks native helper
scopes by tool call ID. A helper launched as a separate process needs its own
wrapper with `--role helper`. An independent reviewer needs its own wrapper with
`--role reviewer`. Keep all the attempt journals, including timed-out retries,
so the report can difference cumulative snapshots in session order. When an
earlier snapshot is missing or interrupted without usable totals, the report
leaves the affected difference unknown.

For a Claude invocation that advances through several workflow gates, use
`--step multi-step`. The report changes attribution after a matched Bash
`gsdt-flow-next` result identifies the current gate. It records native helpers
under the gate where they started. Activity before the first observed boundary
is listed as unattributed. The per-step rows contain observed message counters.
Keep invocation receipts alongside them because Claude's final output and cost
can span several gates without exposing a per-gate breakdown.

Codex CLI 0.177.4 emits cumulative usage. For a Codex CLI whose
`turn.completed` events carry per-turn usage, pass `--codex-usage per-turn` to
the recorder. See the [0.177.4 JSONL event processor](https://raw.githubusercontent.com/openai/codex/rust-v0.177.4/codex-rs/exec/src/event_processor_with_jsonl_output.rs) and the [Codex main branch implementation](https://raw.githubusercontent.com/openai/codex/main/codex-rs/exec/src/event_processor_with_jsonl_output.rs).

Check each scope's execution and usage status before quoting totals. A
terminated process can leave an unfinished helper or model call in the journal.
A helper's provider-reported total may be available even when its token
breakdown is missing. Claude output before a final result is reported only when
a completed stream message supplies it. Treat the Claude whole-tree counters
and estimated cost as an alternative view of the same Claude usage and avoid
adding them to the parent or helper counters. If Claude resets the conversation, the report lists the whole-tree snapshots
for the separate sessions. An empty receipt from a local command such as
`/clear` leaves token usage and cost unknown. For an older journal that lacks
session boundary records, replay the preserved provider stream to recover
those boundaries and use the original journal for timing and exit status. The
Codex JSON stream may omit
all usage when a turn stops before completion. A completed process alone
provides no evidence about provider usage or billed cost. See [Claude usage and cost tracking](https://code.claude.com/docs/en/agent-sdk/cost-tracking.md) and [Codex token accounting](https://github.com/openai/symphony/blob/main/elixir/docs/token_accounting.md).

For both versions, record when the first browser check actually submits a
$12 bill for three people and observes $4.00 each and $0.00 extra. Save the
passing check output and its end timestamp. Report elapsed time from the
first attempt's start alongside time to full acceptance. If the run stops
first, record that the milestone was never reached.
