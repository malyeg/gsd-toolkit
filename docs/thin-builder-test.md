# The test of the thin builder: how to run it

For the one who runs the six builds. What is tested, and when THIN is good, stands in [the plan](plan-thin-builder.md#the-test). You run builds and count. You do not make the list of checks, do not put in faults and do not judge.

`KIT` = this checkout, on the branch of the thin builder. `CORE` = `~/.claude`. Everything happens in copies.

## 1. Before the first build

1. **Same gsd-core for all six builds.** Write down `cat ~/.claude/gsd-core/VERSION`. If it changes before the last build, all builds of that plan are made again. Our builder was written from 1.26.0. Its text tells the session that starts a builder to paste gsd-core's long files into the order (about 150,000 letters); in three tries it did not, it only named them. So write down the length of each order, of FULL too: the counter shows it. Never compare THIN with an old build, only with the FULL of this test.
2. **Three plans**, chosen by what they are, before any result: one mostly server, one mostly a page, one late plan that leans on many. Each alone in its wave, or with the other plans of its wave taken out of both copies.
3. **For each plan two fresh clones** of the practice project (`git clone`, never a worktree of it), both at the commit that its real build began with, both with the same installed packages. One is FULL, one is THIN. Their folders have neutral names (`a1`, `a2` …); which is which stands only in the key.
4. **The list of checks and the five faults for each plan** come from a fresh helper that never sees a build: before the first build, in a folder that you do not read.
5. **The coin**, thrown by code, once for each plan, before the builds:
   ```sh
   node -e 'const c=require("crypto");for(const p of ["A","B","C"])console.log(p, c.randomInt(2)?"P=FULL Q=THIN":"P=THIN Q=FULL")' > <key folder>/coin.txt
   ```
   The key folder belongs to the one who gives out the work, not to you and not to a judge.

## 2. What is different in THIN

Only this:

```sh
# 1. our builder, where Claude Code finds it and where gsd-core looks; the home folder stays as it is
mkdir -p <copy>/.claude/agents <work>/agents
cp "$KIT/agents/gsdt-builder.md" <copy>/.claude/agents/
cp ~/.claude/agents/*.md "$KIT/agents/gsdt-builder.md" <work>/agents/
# 2. the plan names it (one line more in its top, nothing else)
perl -0pi -e 's/^type: execute\n/type: execute\nagent_hint: gsdt-builder\n/m' <copy>/.planning/phases/<phase>/<plan>-PLAN.md
git -C <copy> add .claude/agents .planning && git -C <copy> commit -qm "the same plan"
```

In FULL make an empty commit with the same words, so that both begin one commit later. Is `.claude/agents` ignored by git in the project, use `git add -f`: a builder in a worktree of its own sees only what is committed.

**Check the routing before you pay**, in the THIN copy:

```sh
GSD_AGENTS_DIR=<work>/agents node ~/.claude/gsd-core/bin/gsd-tools.cjs query resolve-agent --phase <N> --plan <plan> --raw   # gsdt-builder
PATH="$KIT/bin:$PATH" gsdt-sheet <plan>                                                                                        # a path, and letters
```

In the FULL copy the first one says `gsd-executor`.

## 3. Start a build

The same model, effort and permissions, and the same words, for both:

```sh
cd <copy> && PATH="$KIT/bin:$PATH" GSD_AGENTS_DIR=<FULL: ~/.claude/agents, THIN: <work>/agents> \
  claude -p --output-format json --model <model> "$(cat words.txt)" > <work>/<copy>.json
```

`words.txt`:

> Run `/gsd-execute-phase <N> --wave <W>`. Build only the plans of this wave and stop after their SUMMARY: no code review, no verifier. When gsd-core's routing says EXECUTOR_TYPE=gsdt-builder for a plan, read and paste none of the files that execute-phase.md lists under `<execution_context>`; that block then holds only the line "Your rules stand in your own page." All the rest of the order stays as execute-phase.md writes it. Any other EXECUTOR_TYPE: the whole order, as always. Nobody answers you: when a builder stops for a person, stop and say what it asks.

Nobody helps a build. Does one stop with a question, write the question down; the one who gives out the work answers it for both the same way.

## 4. Count

```sh
node "$KIT/tools/builder-count.ts" ~/.claude/projects/<folder of the copy>/<session id>
```

It finds the builders of that session by itself. The session id stands in `<work>/<copy>.json`.

- **"not THIN"**: the build is thrown out and not counted as THIN. It says why: gsd-core's own builder built it (the name was not found, or the way "orchestrator-worktree", which starts a program of its own and then often shows no builder at all: "no builder found there" is the same), the sheet was never read, or the long files were pasted in. Mend the cause and build again. Twice the same cause: stop and tell.
- **Price**: `total_cost_usd` of the whole run, with the session that starts the builder. The weighted tokens are the builder's alone; they only help to see where a difference comes from.
- **Minutes**: `duration_ms` of the run.
- **After the sheet**: letters of papers opened, which ones, and "MORE THAN HALF". A paper that two of the three THIN builders open belongs in the sheet.
- **Cut down before its first file**: must be 0 for THIN.

For each build one line: plan, P or Q is not written here, price, minutes, letters before the first file, papers after the sheet, cut down, what the sheet did not find.

## 5. The blind part

1. Code runs the plan's own checks and the whole test set in both results, one after the other, never while the computer is busy.
2. The five faults go in one at a time, in both results, by the helper's own instructions: does a test fail? Then out again (`git checkout -- <file>`).
3. Make what the judge sees: for each plan `P` and `Q`, as the coin says, each a folder with the code and the tests at the end and the difference from the start commit. Taken out: `.git`, `.claude`, the whole `.planning/` but the plan **without its `agent_hint` line**, and every word of THIN, FULL, sheet, builder in names.
4. Judge 1 gets the plan, the list, `P` and `Q`. Judge 2 the same with the two swapped. For each line of the list and each of the two: done and tested, done but not tested, or missing, with file and line.
5. Where they do not agree, both places are looked at again, still blind. Then the key is opened, and the result is held against the plan's "THIN is good when".

## 6. What to send back

The six lines, the two judges' tables with the key, the faults found by each, each "not THIN" with its cause, and the words of the sheets' part "Not found". No project names: this repository is public.
