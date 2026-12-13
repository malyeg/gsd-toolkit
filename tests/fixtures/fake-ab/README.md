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
