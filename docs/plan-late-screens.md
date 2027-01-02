# Plan: late fixes do not reopen the screens for nothing

**Status: approved 2027-01-01, being built.** A is on `main` since 2027-01-02, B is being built, then C. Checked against 0.49.0 (`5d0d20e2`).

Late in a real phase each small fix made the screen checks old: check, look, live retest, owner test and visual review ran again, and the owner was
asked again. 14 rounds after the first yes, 4 more yeses, about 50 to 75 minutes for a round. 7 rounds came from tests only, 4 from product code with
no visible change, 3 from a visible change. The pictures differed each time only in a number and times made by the server. The 3 visible changes
were in no picture at all: the owner was asked four times and never saw them.

**What the owner wants:** a new time or random number does not cancel the yes; a change only in tests does not start all checks again; small late
finds do not reopen the screens, serious ones do. A real change of a screen still asks, and "not checked" never counts as passed.

## What happens today

"Ran" = tried in throwaway projects, most in a real browser. "Read" = only read in the code.

| Point | Verdict | Where | What was seen |
|---|---|---|---|
| 1. Any clock or random value cancels the yes | true, ran | `src/gallery.ts:87` | pictures are compared byte for byte |
| 2. It stops even earlier, at the capture id | true, ran | `src/ui.ts:1131`, id from `src/ui-check.ts:946` | a mend of point 1 alone does nothing |
| 3. The owner test's pictures count too | true, ran | `src/gallery.ts:95` | a random id on a page only that test visits is enough |
| 4. A change in a test file makes the check old | true, ran | `src/ui.ts:787` | so does a README, a CI file or a doc |
| 5. The yes comes before the last steps that change code | partly, ran | `src/commands/flow-next.ts:1006-1073` | code review is before it; validate, secure, a stale verifier, gaps and the film are after it |
| 6. A yes without `listed:` is judged the old way | true, ran | `src/ui.ts:1127`, `1136` | each check writes a new time into the sheet, so that yes goes old; one new yes cures it |

What goes old, and by what: the check by code and layout; the look by the capture and its questions; the live audit by capture and code; the owner test
by capture, code and requirements; the visual review by the capture; the yes by the capture, all pictures, the owner test's text and the points
on the sheet. Validation and security never go old (read).

**Causes the report did not have**

- **Saved data** (ran). Jobs and the owner test really save. A page that lists what was saved looks different at the next check. Not the cause in
  that phase.
- **The film's seed script** is written after the yes and makes the check old (ran).
- **False new points** (ran). A review line "Critical paths: all fine", or a waived line with another measure, cancels the yes.
- **A full audit where a retest is enough** (ran). Until the audit file has two `full:` lines, a change of code alone asks for a full one
  (`src/design-review.ts:316`).
- **The opposite fault** (ran). A product file changed and no picture shows it: the yes stays, and nobody is told.

## Built already, and not

- Built in 0.41.0: repair limits, findings for later, a retest after two full audits ([plan](plan-loop-limits.md)).
- Built in 0.48.0: the same pictures keep the yes, the look judges only changed pictures, harmless lines of `.gsd.conf` do not count
  ([faults 14 and 18](plan-foreman-part3.md#faults-fewer-needless-questions-fresh-pictures)).
- Not built: values that change by themselves, test files, the order of the late steps, changes that no picture shows.
  0.48.0 alone would have saved none of the 4 extra yeses, because two pictures always differed.

## The pieces

**1. A second picture for comparing.**
- Rule: the layout marks a spot by page, selector and shape (time, date, number of a record). The runner takes the real picture, puts a fixed text into
  the spot, takes a second picture and puts the page back. Only the second one is compared. A difference of at most 2 of 255 in each colour is
  drawing noise.
- Tried: times from server and browser and a random id gave the same picture; a price of 10.01 for 10.00 and one changed letter did not.
- Where: `shoot` and `picture` in `src/ui-check.ts` and the id there; `galleryPicturesSame` and `saveGallery`; `acceptPictureHash` in `src/accept.ts`.
  The noise rule needs the accepted picture to compare with; a hash is not enough.
- First test: the server's time changes, the yes stays; the price changes, the yes is old.
- Against a wrong pass: a spot that is missing or has another shape is compared as it is. Never a price. Look and owner test judge the real picture.
  Each mark is a point on the sheet, so a new one is shown at the yes. What can slip: a wrong value of the right shape in a marked spot.
- Our own pick, told to the owner and not asked: the AI marks time, date and number spots itself.

**2. The late steps first, then one check round, then the yes.**
- Rule: when the screens were complete once and only code changed, the review fixes, validate and secure come first. Then one check round, then the yes,
  then the film.
- Where: `src/commands/flow-next.ts`, from the screen checks down to secure, and the completion check at line 1057.
- First test: an old check and an open validate name validate; `done` never comes with an old check.
- Against a wrong pass: the finish gate stays as it is. See "To settle at the design of B".

**3. A change that no picture shows is said in words.**
- Rule: each product change since the last judged build gets one line: the picture that shows it, a new page or step that reaches it, or "in no
  picture: what changed". "Nothing visible" needs a reason. A missing line keeps the step open.
- Code takes the files from git; a fresh reviewer holds the words against the change. Visible ones stand on the sheet, "nothing visible" on the proof page.
- Where: `sheetPoints` in `src/ui-loop.ts`, `src/proof.ts`.
- First test: a product file changed, equal pictures, no line: the yes does not hold.
- What can slip: a wrong "nothing visible". The nets are that reviewer and the live retest.

**4. Only tests changed: only the machine check runs.**
- Rule: with equal pictures the retest, the owner test and the reviews carry over to the new code.
- A file counts as a test when its name or folder says so **and** no product file, script, config or layout names it, directly or through another file.
  Seeds, fixtures, data and config always count as product.
- Where: `uiCodeState` and its readers. Not `TEST_FILE` of `src/proof.ts` alone: it also takes `app/tests/page.tsx` and `tests/fixtures/seed.json` (ran).
- First test: a test and its helper are carried over; the same helper named in a script of `package.json` is not.
- What can slip: a folder that is loaded as a whole. The net is the machine check, which still runs.
Plain docs (README, CHANGELOG, `*.md`, LICENSE) follow the same strict rule: they count as "not product" only when no product file, script, config or layout names
or imports the file, directly or through another one, or loads its folder as a whole. An app may show its `.md` files as pages: then they are product. Seen in
a real run: 10 lines in a README, written by verify-work after the audit, cost a check and a fresh audit of over 46 minutes, with the same pictures. First test: a
change in the README carries over; the same change in an `.md` that a page imports does not.

**5. A retest in place of a full audit** when only code changed and the pictures are equal. It covers what the fix touched.
First test: one `full:` line and a change of code ask for a retest. A changed picture still asks as today.

**6. Small ones.** "Critical paths" is no serious finding, and a new measure in a waived line is no new point; a command that resets the test data
before the pictures; the film's own seed script does not count as code of the screens. Each with its own test first; a reset that fails is "could not
run", never a pass.

From the reader of part A, in this order: (1) each mark says what it did: the sheet shows the places and the real values ("2 places: 4711, 1200"), or "fitted
nowhere, so compared"; today such a mark still stands under `## Not compared`, which is not true. (2) A row with exactly one label and one value at its two
ends counts also without a colon. (3) A currency alone on the line right under a value means compare.

## Rejected

- **Freeze the browser's clock, seed its random numbers.** A time made by the server still differs (ran), and the page may ask for the wrong day.
- **Count the changed pixels.** A clock changed 64, a price 73 (ran).
- **Compare only the page's text.** A button of another colour has the same text (ran).
- **Two captures of the same code, and what differs is ignored.** It hides a random order or a price that flips. Good only to suggest spots.
- **The mask of Playwright.** The picture still differed (ran).
- **Check only the screens a fix can touch.** Shared styles and the server make that a guess. Take all pictures, judge the changed ones.
- **A cure for old yeses without `listed:`.** One new yes does it.

## What it may save

Estimates from the counts of one real phase. They overlap, and the order of its steps is not known.

| Piece | Of 14 rounds | Of 4 extra yeses |
|---|---|---|
| 1 | none whole, less to judge in each | up to 4 |
| 2 | up to 11 become one or two | up to 4, unless the owner says no |
| 3 | none, a little more work | none; the 3 visible changes are shown |
| 4 | up to 7 become one machine check each | none alone |
| 5 | none whole, 4 get shorter | none |

## Order of building

- **A. Pieces 1 and 3 together.** Never 1 alone: it keeps more yeses, and so hides more changes that no picture shows.
- **B. Piece 2.**
- **C. Piece 4, then 5 and 6.** Built, see "How C is built".

## How A is built

**Spots** (`src/spots.ts`, `src/png.ts`, the runner `src/ui-check.ts`):

- `<P>-LAYOUT.md` has `moves: <page> | <css selector> | <what>` lines. What: `4 digits after "Order:" or "Bestellung:"`, `record number` (#4711),
  `record number after "Ref"` (AB-0042, a9x3k2), `date`, `time` or `date and time after "Sent"`, with `also "just now" or "{n} minutes ago"`. Page: `/orders`,
  `/orders/*` or `*`.
- **A spot counts only when it is known to be good; all else is compared as it is.** A word nobody thought of costs one needless question, never a hidden price.
  Good is: the words of the mark are the whole label before the value, not its end ("Price per order: 1200" is none); the label of a number is made of words that
  name one record (English, Arabic, German, French, Spanish), any other word stops the check with a message; nothing stands right after a number, no
  currency, unit or word; a date or a time can be read and lies close before the check, in the zone of this computer or in UTC: a day and a half back, a time
  alone one hour; "{n} days ago" the same day and a half, and only as one language says it whole. A due date, a date to come, "in 3 days": compared.
- **Where things stand on the screen says what the label is**, never their order in the code: what stands before the value on its line or in its block, else
  what stands directly over it; in a list its `<dt>`, in a table the heading of its column or its row. Any further text close above or beside the label belongs
  to it ("Price per" over "order"). In doubt there is no label: a text just as close under the value, two `<dt>`, a cell with headings on both sides. A text
  that the style draws (`::before`, `::after`), a picture, an svg or a field beside the value or its label: compared. So a heading close over a label costs
  a question; `Order: 4711` in one text, a `<dl>` or a table does not.
- Only the value goes; its words stay compared. A message that came or went between the two pictures: the second one is not used.
- The second picture is `<P>-SHOTS/compare/<same name>` (the owner test's: `accept/compare/`), only where it differs from the real one. The capture id,
  `Picture hashes`, `WALK.md` and the yes are about it; the sheet, the look and the reviewer's room have the real one.
- Noise, in every phase: a picture that differs by at most 2 of 255 in each colour from the one of the yes takes that one's bytes for comparing. Always
  held against the yes, so small steps never add up. No yes, or its picture cannot be read: byte for byte.
- `UI-CHECK.md` lists the marks under `## Not compared`; each is a point on the sheet, so a new one asks. A `moves:` line in the LAYOUT does not by itself
  make the design review or the audit old. A new mark does change the picture for comparing once, and then the audit is asked
  again: a full one until two `full:` lines exist, a retest after that.

- **Known limits:** "Invoice: 1200" or "No 120" may be an amount; the owner sees the mark on the sheet. A submodule that is moved a second time needs no
  new line in `<P>-UI-CHANGES.md`.

**Changes that no picture shows** (`src/ui-changes.ts`, a new file `<P>-UI-CHANGES.md`):

- The yes records the commit it saw (`built:`) and what was not committed then (`loose:`). A yes without it, a waiver and a skipped check: as before.
- `gsdt-ui look` lists each file that changed since, one line each: `- <file>@<blob> | <shown: picture / no picture: what is different / nothing visible: why>
  | checked by <a fresh reviewer>: <what the change does>`. The base's own commits, `.planning/` and files named as tests
  (`x.test.ts`, `x_test.go`) need none, and neither do lines of `.gsd.conf` that say nothing about the app.
- The commit of the yes is gone (a rebase, another clone): git cannot tell what changed, so the step is a new yes.
- **Known limit**, as with the other reviews: one job can write a line and also sign it as the fresh reviewer. Code sees that somebody signed, not who.
- `uiGate` names `ui-look|changes` while a line is missing, and no yes holds. `shown:` has to name a picture that did change.
- "no picture" is a point on the sheet; "nothing visible" stands on the proof page. When git cannot tell, the step stays open.

## Design of B: the late steps first, one check round, then the yes

**Design accepted 2027-01-01.** Built after part A has landed.

Order of a phase with screens: check, look, audit, owner test, verify-work, code review, visual review, validate, secure, **the late round**, the changed
words, the yes, film, done. The first pass stays as it is, so faults on the screens are found early. Only the yes moves behind secure.

**When the screens wait.** One function, `lateScreens`, answers it for `gsdt-flow-next`, the guard and the foreman: the last check passed, its look is
complete, the audit and the owner test were done on that capture, and since then only code changed (not `<P>-LAYOUT.md`, not the requirements). Then
review fixes, validate and secure come before the check. A check that failed, could not run or is missing, an open bad line, an open finding: first, as
today. The finish gate does not change: an old check, or no yes, never lands. `done` never comes with an old check.

**The late round** is: machine check once; the look only for changed pictures; the changes that no picture shows; the owner test walked again, judged only where
pictures changed; a retest in place of an audit (piece 5). One round for all late mends together, not one for each.

**When the round itself finds something:**

- Finish every report of the round first. Then mend all its finds in one go: one repair round of the [limits](plan-loop-limits.md).
- After the mend: the machine check, then only what the mend touches: the changed pictures, the fixed findings, the owner test's changed walks.
- No fresh full audit, except when a serious find (high or critical) changed a screen's flow: the steps of a job in `<P>-LAYOUT.md` or of a walk are other
  ones now. The steps of each job stand in the layout, so a changed layout or requirement asks for a full one, as ever; a changed color or text
  does not. After secure one `full:` line is enough for a retest (before it: two).
- Small finds (low, suggestion) go to the owner's list at the yes and are not mended in the round.
- Faults of one family (a third audit finds one more of the same kind): the mend names the family and searches the phase's files for all of it. The retest
  holds that list. It does not wait for the next audit to find the next one.
- After two rounds the owner chooses, as today.

**Validate or secure needs the running app or a current check.** Neither reads the check, and neither may start the round. They may start the app. The guard asks
for a `<P>-UI-REVIEW.md` before secure: the one of the first pass counts, also when its capture is older. A fix by either of them changes code: the late
round comes after both, so it is checked once.

**A step that writes a file itself.** Verify-work comes after the audit and may write one (a line in the README, its own result). That alone must not start the
round: the round is asked for once, after secure. Test for it.

**Every mend after secure**, in the late round or after a "no", changes code that nobody reviewed. One rule for all of them: code review and security record
the commit they saw and ask for the files changed since, once for all mends of the round, before the yes. A find there is mended in the same round and counts
to the same limit. So no code reaches the yes or the merge that nobody reviewed. A "no" counts as a repair round too. After two rounds the owner chooses for
each point: one more round, a to-do, or leave it. So there is no endless loop.

**The foreman** has its own "changed code is reviewed again", before the yes and before the merge. It uses the same commit as this rule, never a second review of the
same files.

**A phase under way.** A yes that still holds is never asked again only because the order changed. A phase with a yes but no validate or secure goes on without a new
round when nothing changed. A review or security file with no commit in it counts as today: no looser, and no endless "make it again". Tests for both.

**Tests only.** Until piece 4 is there, a mend in tests only still starts the machine check and the round. B alone does not change that.

**What can slip.** A fault on a screen is seen later when only code changed since the first pass, and a mend after secure is reviewed in its own files
only. The nets: the late round, the finish gate, the tests of the finish.

**First tests.** An old check and an open validate name validate. A failed check is named before validate. `done` and the finish refuse an old check. A find
mended after secure asks for a retest, with other steps in the layout for a full audit. A "no" and its mend ask code review and security for the changed files only.

**How B is built.** `src/late.ts`: `lateScreens` (may the screens wait?) and `lateReviews` (which files changed after `<P>-REVIEW.md` and `<P>-SECURITY.md`: git's
last commit of each is the commit it saw; files with a test's name and plain docs, `plainFile`, need no second look; only in phases with screens, the others keep the old, wider list). `gsdt-flow-next` has the order, the guard asks
`lateScreens` for verify-work and the visual review, the foreman drops the old review when the flow asks for a late one, so it is one review and never two. The
verifier's own check comes before the round and the yes too. After two late reviews the files nobody reviewed belong to the yes: the owner lets them go
(`left:` in `<P>-UI-APPROVAL.md`, each file with its content) or has them reviewed once more, also when the yes to the pictures holds. A file counts as seen only when git
shows it surely was: not in the report's own commit, not uncommitted (a file git does not know is named first: commit it or take it out), and the fixes of a review end at its first fix list. The finish names what is left before it merges, and refuses nothing for it. A "no" is recorded with
`gsdt-ui repair <N> --by "<who: their words>"`.

**How C is built.** Piece 4: `src/carry.ts`; the check names the earlier checks with the same product files (`carries:`), and the audit and the owner test of one of
those hold when the capture is the same. What is a test says `plainFile`, as in B.
Of the texts only README, CHANGELOG, LICENSE and CONTRIBUTING beside the manifest at the top hold, and only when nothing in the product could load them: by a name, by a
glob or a regex of a kind (`{md,mdx}`, `**/*`), or as a site made of its texts. `docs/` is product here, a helper of the tests too. A wrong yes costs more than a round. Piece 5: one `full:` line is enough when only `code` changed. Piece 6: `ui_reset`
is read from the main checkout only, so a job cannot name a command; the film's own seed script is no product. An edge row without a colon counts only when nothing
stands over its value (a heading "Price" of a column made of boxes looks the same): in a list of such rows only the first one counts.

## The owner's answer

2027-01-01: the yes to the screens moves to the end, after security. The price is known: a "no" then repeats a part of the late steps.
