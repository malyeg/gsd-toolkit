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
record means the attempt has no observed end, for example after a forced kill.
Keep it in the comparison and mark its duration and final provider usage
unknown unless another timestamped source establishes them. A command exit
alone does not establish provider success or cost. Preserve the provider's
final usage record separately and difference cumulative totals by session.

For both versions, record when the first browser check actually submits a
$12 bill for three people and observes $4.00 each and $0.00 extra. Save the
passing check output and its end timestamp. Report elapsed time from the
first attempt's start alongside time to full acceptance. If the run stops
first, record that the milestone was never reached.
