# The test of the thin builder: how to run it

For the one who runs the seven builds. What is tested, and when THIN is good, stands in [the plan](plan-thin-builder.md#the-test). You run builds and count. You do not make the list of checks, do not put in faults and do not judge.

`KIT` = this checkout, on the branch of the thin builder. `CORE` = `~/.claude`. Everything happens in copies.

## 1. Before the first build

1. **Same gsd-core for all seven builds.** Write down `cat ~/.claude/gsd-core/VERSION` and `claude --version`. If one of them changes before the last build, all builds of that plan are made again. Our builder was written from 1.26.0. Its text tells the session that starts a builder to paste gsd-core's long files into the order (about 150,000 letters); in three tries it did not, it only named them. So write down the length of each order, of FULL too: the counter shows it. Never compare THIN with an old build, only with the FULL of this test.
2. **Three plans**, chosen by what they are, before any result: one mostly server, one mostly a page, one late plan that leans on many. Each alone in its wave, or with the other plans of its wave taken out of both copies.
3. **For each build a fresh copy** of the practice project that holds **nothing of the finished work**. A clone does not do: `git log --all` would show the builder the real build. Fetch only the commit that the plan's real build began with, with all that came before it (no `--depth`: the sheet looks up what the code said when the plan was written):
   ```sh
   git init -q -b <base branch> <copy> && cd <copy> && git fetch -q <practice project> <start commit>
   git update-ref refs/heads/<base branch> <start commit> && git checkout -q -b phase-<N>-<slug> <start commit>
   rm .git/FETCH_HEAD    # it names the practice project
   mkdir -p .claude && echo '{"worktree":{"baseRef":"head"}}' > .claude/settings.local.json && echo .claude/settings.local.json >> .git/info/exclude
   ```
   The same installed packages in all. Copied from the practice project they carry the cache of the finished build (the test runner keeps what it compiled there), and a builder that searches finds the finished code in it. So copy them and clean them at once:
   ```sh
   cp -R <practice project>/node_modules <copy>/node_modules
   rm -rf <copy>/node_modules/.vitest-cache <copy>/node_modules/.vite <copy>/node_modules/.vite-temp <copy>/node_modules/.cache
   ```
   Their folders have neutral names (`a1`, `a2` …) in a place that does not name the practice project; which is FULL stands only in the key. **Check each copy before you pay:**
   ```sh
   git for-each-ref                           # two branches, both at the start commit, nothing else
   git remote; git stash list; git status -s  # all empty
   grep -rlF '<path of the practice project>' node_modules    # nothing. A file here = a cache that was left: remove it in all copies, and look again
   ls -A node_modules | grep '^\.'                            # only .bin and .package-lock.json; anything else is a cache too
   q() { node ~/.claude/gsd-core/bin/gsd-tools.cjs query "$@"; }
   q git.base-branch --is-protected phase-<N>-<slug>          # false
   q worktree.base-check --mode harness-worktree              # the same answer in all copies: "shouldDegrade": false
   ```
4. **The list of checks and the five faults for each plan** come from a fresh helper that never sees a build: before the first build, in a folder that you do not read. **At least ten lines for each plan come from outside the plan**, each with its source (file and heading): UI-SPEC "Shared", DESIGN, CONTEXT, the SUMMARYs of earlier plans ("For later plans"), CLAUDE.md or AGENTS.md. That is where THIN can miss something; a line that stands in the plan itself both builders read.
5. **The coin**, thrown by code, once for each plan, before the builds. It says who is P and who is built first:
   ```sh
   node -e 'const c=require("crypto"),t=(a,b)=>c.randomInt(2)?a:b;for(const p of ["A","B","C"])console.log(p,t("P=FULL Q=THIN","P=THIN Q=FULL"),"first="+t("FULL","THIN"))' > <key folder>/coin.txt
   ```
   The key folder belongs to the one who gives out the work, not to you and not to a judge. That one tells you which copy is built first. (For plan A both FULL go first, see 6.)
6. **How much does one build differ from the next?** Nobody knows yet. So plan A is built **twice as FULL first**, before all others. Do the two differ by more than 15% in price (the difference, held against the cheaper one), stop and say so before the other five are paid: then one build each way proves nothing. Else go on. The first of the two is the FULL that the judges see; for the price the middle of both counts.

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

> Run `/gsd-execute-phase <N> --wave <W>`. Build only the plans of this wave and stop after their SUMMARY: no code review, no verifier. Write no brief file: all that a builder needs stands in its order. Do not paste the files that execute-phase.md lists under `<execution_context>` into an order, name them with their full path. When gsd-core's routing says EXECUTOR_TYPE=gsdt-builder for a plan, that block holds only the line "Your rules stand in your own page." All the rest of the order stays as execute-phase.md writes it. Nobody answers you: when a builder stops for a person, stop and say what it asks.

Nobody helps a build. Does one stop with a question, write the question down; the one who gives out the work answers it for both the same way.

## 4. Count

```sh
node "$KIT/tools/builder-count.ts" ~/.claude/projects/<folder of the copy>/<session id>
```

It finds the builders of that session by itself, and says which model each had: the same for all. The session id stands in `<work>/<copy>.json`.

- **"not THIN"**: the build is thrown out and not counted as THIN. It says why: gsd-core's own builder built it (the name was not found, or the way "orchestrator-worktree", which starts a program of its own and then often shows no builder at all: "no builder found there" is the same), the sheet was never read, the order is too long, or more than 30,000 letters of gsd-core's rules were read. Mend the cause and build again. **"PASTED ORDER"**: void, a FULL too. What the builder reads in a file that the order points to counts as order. Twice the same cause: stop and tell.
- **Price**: the builder's own, and the 20% of the plan is measured on it: the counter's weighted tokens. They are weighted by price, and all builders have the same model, so 20% fewer of them is 20% less money. Beside it write down `total_cost_usd` of the whole run, with the session that leads it: it is told too, and decides nothing.
- **Minutes**: `duration_ms` of the run.
- **Papers**: letters opened in the whole session, also before the sheet, against the very list that the sheet stands in for; which ones, and "MORE THAN HALF". Does one command print several files, a paper counts with no more letters than it has. A paper that two of the three THIN builders open belongs in the sheet.
- **Cut down before its first file**: must be 0 for THIN.

For each build one line: plan, P or Q is not written here, price, minutes, letters before the first file, papers opened, rules read, cut down, what the sheet did not find.

## 5. The blind part

1. Code runs the plan's own checks and the whole test set in both results, one after the other, never while the computer is busy.
2. The five faults go in one at a time, in both results, by the helper's own instructions: does a test fail? Then out again (`git checkout -- <file>`).
3. Make what the judge sees: for each plan `P` and `Q`, as the coin says, each a folder with the code and the tests at the end and the difference from the start commit. **Only files that git tracks** (`git archive HEAD | tar -x -C <folder>`): a builder's own notes, as `.gsd/`, would tell who it was. Taken out: `.git`, `.claude`, the whole `.planning/` but the plan **without its `agent_hint` line**, and every word of THIN, FULL, sheet, builder in names.
4. Judge 1 gets the plan, the list, `P` and `Q`. Judge 2 the same with the two swapped. For each line of the list and each of the two: done and tested, done but not tested, or missing, with file and line.
5. Where they do not agree, both places are looked at again, still blind. Then the key is opened, and the result is held against the plan's "THIN is good when".

## 6. What to send back

The seven lines, the two judges' tables with the key, the faults found by each, each "not THIN" with its cause, and the words of the sheets' part "Not found". No project names: this repository is public.
