# Replay the calculator browser checks

From the toolkit checkout, pass the path to the Codex checkout of the simulation.

```sh
bash tests/fixtures/fake-ab/replay-calculator.sh /path/to/fake-ab/codex
```

The command archives the recorded revision into a temporary directory, installs its locked dependencies from the npm cache, runs the calculator's `--all` mode and removes the directory on exit. It requires Node 24, a populated npm cache, Playwright with its matching Chromium installed, and permission to start local loopback servers. Playwright defaults to the global npm installation. Set `PLAYWRIGHT_MODULE` to an absolute package path to use a different installation. Set `TIP_SPLIT_PORT` to a free loopback port if the development server reports a port collision.

The local replay passed 19 checks in headless Chromium. Fifteen exercised interactions and layout against Vite, and four exercised lifecycle, offline editing and persistence against a production build. Node reported 21 passing tests because it also counted the two enclosing tests. An earlier sandboxed run failed both server launches with `listen EPERM` before any of the 19 checks executed.

Headless tab switching emitted no visibility or back-forward cache events. The lifecycle case confirmed that the current document kept its split after switching tabs and simulated a persisted `pageshow` event to verify recalculation. Mobile app switching and back-forward cache restoration, decimal and numeric soft keyboards, and screen-reader traversal and spoken announcements remain open for physical-device verification.
