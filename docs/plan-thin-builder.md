# A short sheet for each builder

State: design, 2027-01-02. It will be built for the test only, on a branch of its own. It is merged only when the test is good and the owner has said yes to a builder of our own.

## The problem

In a big practice build all 19 builders ran out of room, 4 to 9 minutes in, half of them before they had written a file. Each had read 78,000 to 170,000 letters of rules, 76,000 to 201,000 of phase papers, 120,000 to 237,000 of code, and only 40,000 to 53,000 of its plan. A builder whose session is cut down forgets what it read and reads it again, and we pay twice. Smaller plans did not help, because the plan is the small part.

## Who tells the builder to read what

Measured in gsd-core 1.25.0, in our code, and in a big practice phase (16 plans). Letters, not tokens.

| Who says it | What | Letters | Used while building? |
|---|---|---|---|
| gsd-core, the builder's own prompt (`agents/gsd-executor.md`) | its rules | 47,000 | partly |
| gsd-core, `workflows/execute-phase.md` | `execute-plan.md` | 41,000 | partly |
| | worktree path safety, in every build | 34,000 | about 1,000 |
| | test-first rules | 21,000 | partly |
| | summary form | 12,000 | at the end |
| | files these name again (git, state, thinking, bootstrap …) | 43,000 | hardly |
| | examples | 6,000 | no |
| **our planner**, `<context>` of each PLAN.md | 10 papers whole: PROJECT, ROADMAP, STATE, SPEC, CONTEXT, UI-SPEC, LAYOUT, DOMAIN, STACK-CHOICE, DESIGN | 184,000 | partly |
| | the SUMMARY of each plan before it | 4,000 to 17,000 each | partly |
| **our planner**, `<read_first>` of each task | whole code files; gsd-core makes it a must | 186,000 to 277,000 | partly |
| ours, rules blocks and the quality skill | | about 10,000 | partly |

The rules come to about 220,000 letters when all are read. We judge that 20,000 to 30,000 of them are used while code is written. That number is a judgment, not a count.

What a plan already holds: the decisions of CONTEXT (`D-…`) word for word, and the `UI#` rows. What it only names by number: `AC#`, `EDGE#`, `NOT#`, `EX-…`, threats. What it does not hold, and a builder needs: the words and the states of its own pages in UI-SPEC (25,000 to 37,000 letters; the whole file has 64,000). PROJECT, ROADMAP and STATE were not needed by any of the three plans we looked at.

## What we would build

**1. One sheet for each plan, made by code, no AI.** `gsdt-sheet <plan>` writes it beside the repo's git data (never committed) and prints its path. The builder runs it as its first step, so the code places are those of now, also for files that an earlier plan made.

In it, in this order, 60,000 letters at most (first 45,000: then no big plan had room for what earlier plans left). When it is too long it drops what the earlier plans did other than planned, the first plans first, then those plans whole, and then the lines around the places, and says so:
1. The sentences behind each number the plan names (`AC#`, `EDGE#`, `NOT#`, `EX-`, `UI#`, threats), word for word.
2. Of UI-SPEC: "Shared", and the pages of this plan, whole, with the words in each language.
3. The code: of each file in `read_first` its path, size, exports with their line, and the lines around each place that the plan names. Such a place (`file:line`) is the text that stood there when the plan was last changed, looked up in Git and shown where it stands now: in the practice build 91 of 165 places had another line in them by the time their plan was built. Changed since, or there more than once: "Not found". The builder opens the parts it needs. A file it will change it reads before it changes it, as now.
4. Of the SUMMARYs before it: what they made, their patterns and decisions, what they did other than planned, and what they say to the plans after them ("For later plans", "Next Phase Readiness"). Their other headings stand in part 5.
5. What is left out: each paper with its headings, sizes, and one line on when to look there.
6. **What code could not find:** each number without a sentence, each place that is not there. The builder must look those up itself. An empty list is printed too, so nobody takes silence for "all found", and it says what code does not look for (places in papers, files named without their folder). The builder copies the list into one line of its SUMMARY, so that the planner's side hears of the hole and it does not come back in each phase.

Never part 1, 2 or 6.

**2. Our own small builder, `gsdt-builder`.** The sheet alone leaves the 220,000 letters of rules. gsd-core lets a plan name another builder (`agent_hint:` in its first lines, `per-plan-executor-routing.md`). Ours has about 13,000 letters: test first and see it fail; one commit for each task, only its own files; never push, never leave the worktree; what to do when the plan does not fit (mend a small thing and write it down, stop for a big one); stop at a question for a person; BUILD-NOTES; the SUMMARY form; check your own work at the end. Rare things (a stop for a person, going on after it, the state files) it reads from gsd-core itself, only that part. Each rule is tied to the place in gsd-core it was written from (`src/builder.ts`, 19 places of version 1.26.0). When such a place changes, the sheet says so and names the part to read: a new rule is seen at the build.

**gsd-core's order.** Up to 1.25 it only named its long files. The text of 1.26.0 tells the session that starts a builder to paste them into the order, about 150,000 letters for each builder. In three tries with two tiny plans each (Opus leading) it never did: the orders had 3,200 to 6,100 letters and named the files, and the builders opened three to six of them. So for a plan that names our builder, `gsdt-flow-next` tells that session to leave them out, in case one does paste. Whether it did is counted: an order of more than 30,000 letters is no THIN build.

Where gsd-core looks for a builder (tried on 1.25.0): in `~/.claude/agents`, and in the folder that `GSD_AGENTS_DIR` names, not in the project's own `.claude/agents`. The test uses that folder and leaves the home folder alone. If the test is good, `gsdt-setup` installs the builder.

Where the hint does not work (another program, routing switched off), gsd-core's own builder builds as today, with the same plan. It must still find its papers: the planner keeps the lines of `<context>`, and the sheet's first line says that it stands in for them.

**3. A switch.** `builder = gsd` (as today) or `gsdt`: then `gsdt-plan` writes `agent_hint: gsdt-builder` into each plan. Nothing changes until the test below is good.

## The danger, and what stands against it

A builder that reads less may miss a rule. So: the plan is always read whole; nothing is shortened by an AI, parts are whole or not there; what is left out is named; the checks after the build (tests, screens, reviews, owner test) stay as they are. If a check finds more after thin builds than after full ones, the switch stays on `gsd`.

## The test

How to run it, step by step: [the how-to](thin-builder-test.md).

**Three plans of the practice build**, chosen before any result is known: one mostly server, one mostly a page, and one late plan that leans on many earlier ones. Each is built twice from the very commit its real build began with: FULL (as today) and THIN (sheet and small builder). Same model, same room, same words of the job, nobody helps. One plan is built a second time as FULL, before all others, to see how much two equal builds differ. Seven builds.

**Who does what:** the one who wrote the code runs no build, makes no list and judges nothing. The one who runs the builds does neither of the other two. The helper and the judges are fresh.

**Made before the first build, by a helper that never sees one:**
- the list of checks: each must-have, each row of the plan's proofs, and each project rule that touches this plan, with what would show it; at least ten lines for each plan come from papers outside the plan, because only there THIN can miss something;
- for each plan five small faults to be put into finished code, one behind each of five must-haves.

**"No check lost" is measured blind.**
1. Code runs the plan's own checks and the whole test set on both.
2. Code puts the five faults into each build, one at a time. How many do the builder's own tests notice?
3. A fresh judge gets the two results of each plan as P and Q. A coin thrown by code says which is which; the key goes to somebody who is not the judge. Taken out before: the SUMMARY, the commit words, the names of the builder, the sheet. The judge marks each line of the list: done and tested, done but not tested, or missing, with file and line.
4. A second fresh judge gets the same with P and Q swapped. Where the two do not agree, both places are looked at, still blind.
5. Only then the key is opened.

**THIN is good when all of these hold:**
- it costs at least 20% less over the three plans together, and no single plan costs more. Measured on the builder's own price; the price of the whole run, with the session that leads it, is reported beside it (settled before the first build);
- no line of the list is missing or untested in THIN that is done and tested in FULL;
- THIN's tests notice at least as many of the put-in faults;
- no THIN builder is cut down before it has written its first file;
- no THIN builder reads more than half of the letters of the papers that the sheet stands in for.

**A THIN build counts only when our builder built it.** gsd-core falls back to its own builder without stopping (the name is not found, or the way "orchestrator-worktree"). So code reads from the saved session which builder ran and whether it fetched the sheet; if not, the build is thrown out and not counted as THIN.

Each builder's first minutes are counted too: letters read before the first written file, how often the sheet's "left out" papers were opened, and which. A paper that two of three builders open belongs in the sheet. And the papers read in the whole session, before the sheet and after it, are counted by letters for each builder: when THIN opens most of the whole papers anyway, the saving was luck and the sheet is wrong, whatever the price says.

One build each way can be luck. If the price falls between 10% and 30% less, or one line of the list decides, that plan is built once more each way.

If THIN fails on a check, the cause is looked for first (not in the sheet, or there and not done), mended, and only that plan is tried again. Twice failed: we keep gsd-core's builder and only shorten what our own planner writes.

## Not in this

- Shorter papers, or other plans. The planner changes one thing: it names the builder.
- Reading less in the reviews and checks after the build.
- Builders of Codex.
