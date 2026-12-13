# Offline replay of a targeted calculator recheck

The scoped browser recheck took 2.528 seconds and captured 10 pictures. The full owner-test walkthrough took 14.003 seconds and captured 71 pictures. Both copies used byte-identical edited code and passed all 11 independent calculator cases. This was one local replay with no model calls, so it gives no estimate of provider usage, cost or end-to-end delivery time.

| Intermediate browser work | Full workflow | Targeted recheck |
|---|---:|---:|
| UI page and job check | 9.316 s, 45 measurements and 22 pictures | Deferred to the normal final workflow |
| Owner-test walkthrough | 14.003 s | 2.528 s |
| Owner-test scenarios walked | 6 | 1 |
| Owner-test pictures captured | 71 | 10 |

Two disposable copies started from calculator revision `f1c692aa89a8ccd3973484bc968375740e489c03`, the product from the [earlier one-phase comparison](one-phase-comparison.md). Both started with the existing passed acceptance record and browser capture `6fb00099f829`. Both used the same toolkit source at `404bad8`, Playwright 1.65.1, the same loopback port and sequential browser runs on the same machine. The timing excludes cloning, installation and compilation.

The historical scenarios had no dedicated blank-bill walkthrough. The replay changed the message for bills above $1,000.00 to “The bill cannot exceed $1,000.00.” Scenario A4 exercises $1,000.01 after a valid $1,000.00 split and then corrects the bill. The scoped and full walks produced byte-identical A4 pictures. A separate unedited walk under the same setup differed from the edited full walk in two A4 pictures taken at the error and in the initial A6 screenshot. The latter predates any A6 action, and its cause was unverified. A browser assertion in each copy checked the new wording, removal of the stale split, restoration after correction and retention of the original zero-bill error. The independently built `dist/main.js` files had the same SHA-256, `75d57facbfa773461cfce67dc37f2fb76c0edfd9976ed0ddee91f92f0bd6706a`.

The full arm ran `gsdt-ui check 1` and `gsdt-accept run 1 --print-brief`. The latter walked all six saved scenarios and generated the reviewer brief locally. The targeted arm ran `GSDT_TARGETED_RECHECKS=1 gsdt-accept recheck 1 A4` and left the existing acceptance report unchanged. Both arms then used the paired pilot’s independent checker, covering all 11 numeric and validation cases, keyboard interaction, the 320-pixel layout and offline recalculation. Both had zero external requests and page errors.

The replay stops before the independent judgment of the changed screenshots, so the normal review and approval steps remain part of the full workflow. The separate [provider comparison](targeted-calculator-pilot.md) records why the paired provider runs did not measure this edit.

The [replay results](targeted-recheck-offline.json) include both timing records, source and build hashes, per-case checks and the observed validation messages.
