# Plan: the foreman takes a phase in groups through its review

Status: **on main**, 2027-01-01, comes with the next release: points 1 to 5 are built, with single real rounds of Codex tried; the brave rule for open faults in point 4 is not. No whole phase has run with it. [Roadmap](ROADMAP.md) 1e. For a made-up project only, as the foreman itself.

**1. Why it stops today** (`groupsStop`, commit bfe62fe9; the reasons stand in [big phases](plan-big-phases.md), "Later: the foreman").

| Reason | Gone? |
|---|---|
| It makes one review over all plans; a phase in groups needs one for each group and one for the seams | no: the main work |
| A failed round still says `"ok": true` | yes: `groupReview` reads the words of each round |
| `reviewIn` looks for the folded review in the plans only; in groups they may all stay as they were | no: it asks `foldedIn` too |
| The owner's "leave it" is written into a plan, and that makes the round old | no: `groupReview` no longer counts a change that only turns the open list into the owner's "left" |
| A job has 150 minutes, and is ended after 30 silent ones; the first turn of a big group may take 30 by itself | no: a planner job in groups gets 40 silent minutes, and a group that it finished counts as progress, not as a failed try |

**2. Used again, not built twice.** `groupReview` says which rounds to make (`asks`) and is the only judge of them, `roundMark` names the plans. `codexJob`, its walls, the usage
limit wait, `prepare`, brave or careful, `<P>-FINDINGS.md`, `gsdt-plan --replan`, "mend it before group N" and the last look with its question stay as they are. New is one small file,
`src/foreman-rounds.ts`: the prompt of a round, its run folder, and putting the rounds together. The seams get `<P>-GROUPS.md` and all plans without their proofs (`plansTogether`); what is too long for that is named as files to open.

**3. Where it can break.** A finished round waits in its run folder (in the git directory, by the hash of all that it was given to read, the code too). `<P>-REVIEWS.md` is written once, in one commit, when all rounds are good. What somebody wrote there before the first round or after the last one stays word for word. Code ends each round with a line of its own (`<!-- gsdt: the round ends here … -->`): what stands below it, up to the next round, is the owner's and stays, also when that round is made anew. A line written inside a round goes with it: code cannot tell it from the reviewer's words, and git keeps it.

**Good and nothing are known forms; all else is a part to answer.** The question asks the reviewer for one exact line for each plan, `Read in full: 01-01-PLAN.md`, and for a finding or "No findings." under each plan. A round without one of them does not count: it is made once more, and then the owner is asked. Tried with the real Codex on a copy of the big practice phase: six rounds, 53 of 53 lines. It is the reviewer's own word, no proof. So code still looks for "have not opened", "skipped", "permission denied" and the like, as a second net, and as the only one for a review made by hand, which has no such lines and is never held to them. A round found nothing only when "No findings." is all it says, beside a low risk and headings or labels of a closed list (Summary, Strengths, Concerns, Findings, Issues, Suggestions, Risk, Verdict and the like, the title of the round, a plan's id alone). Every other heading or label is text, at every level. One exception: in a round with no finding, what stands under "Summary" or "Strengths" goes to no planner. It stands in the list before the merge, unless a severity, a word of security, or "could not open" is in it: then it is a part to answer too. The price: a fault in plain words there, with none of those words, is read by the owner only. When every round found nothing and no plan has an open fault, there is no check job and no question, in a careful phase too: `gsdt-plan --replan` writes down that the review is worked in, without a planner.

| What happens | The next start |
|---|---|
| Killed while Codex runs | the watcher goes on; its end is read, as today |
| Killed after a round, or before the file is written or committed | the good rounds are taken from their folders, only the others are made; the same text is written once |
| Usage limit | that round is no review; it waits for the time Codex named and makes this one again |
| A plan that the reviewer does not say it read, or with only a summary below it (no finding, no "No findings.", no other words) | not good: made once more; the second time the owner is asked |
| Empty, a plan without its own section, a login text, or the same long text as the other first round | not good: made again. Three in a row with no new good round: the owner is asked, as at any stuck step |
| A plan changes meanwhile | another hash: that round does not count |
| Killed in the check of the findings, the replan or the last look | as today; `gsdt-plan` goes on with the first group that is not done |

**The second first round cannot see the first**, by a wall and not by words: for these two Codex gets no git directory (run folders, old commits), no
`<P>-REVIEWS.md` and not the foreman's own folder, where its jobs' output lies. Before each round `codex sandbox` tries to read them, free of charge, with the settings of the round itself (`codexSandboxArgs`); when it can, the foreman stops.
Tried with the real Codex on a copy of the big practice phase, with the old review lying there: every way to it was shut, also old commits, other spellings and a copy. One real round of a group of 69
promises took 191 seconds and named 7 high, 15 medium and 3 low findings (the two rounds with git: 4, 11, 2 and 4, 12, 3). All four high ones of the old rounds were among them. One round, and nobody has checked its other findings.

**4. One after the other.** In the big practice phase seven rounds took 23 minutes of 324. Side by side would save about 15, and break the rule "one job at a time", on which all checks of
what a job changed rest. **Replans:** one for the review. `gsdt-plan` mends its own last faults up to three times inside it, while they get fewer. If one still stays open:
- careful: the owner is asked, as today;
- brave: the foreman sends it back itself, once. Is one still open after that, it asks, and shows what the planner answered last. It never leaves a fault open by itself, and sends back only what can be mended
  inside what was agreed: a decision of the owner or a change of an agreed screen goes the ways of today. Each time stands in the list before the merge.

A replan by `gsdt-plan` makes no round old. Only plans that a person changed by hand get a new round, and after a replan that is one, not two.

**5. The owner's, always:** product, money, privacy, law, stored data, rights, screens, leaving a security finding open, the merge. **One needless question goes:** a round that says more than
its numbered findings (a summary is enough) gives one extra "part that code cannot read", and brave asks about each: seven for three groups. New: when code did read findings in that part, the job that checks
them says whether the rest holds another concern, with words copied from each section of that part, which code looks up there. Yes, or not sure: asked. No: settled, but never where code itself reads in that rest (its headings too) a severity, a word of security, or that the reviewer did not see all. A settled rest is listed before the merge, and the planner gets it as words to read and answer like a finding (`--foreman-rest`), never as "wrong": so a wrong no costs a look and not a fault. What it finds there that only the owner decides (money, privacy, law, data, rights, or not sure) it says so, anywhere in its answer, and that stands open in the plan and is asked before the build. Two groups that say it in other words leave two questions: rather asked twice than lost. There is no list of such words: in the seven kept rounds of a big practice phase it would have asked about all 7 parts. Two exceptions, each with a guard. A severity that only rates a risk is none, when nothing else stands on its line ("Risk assessment — HIGH.", the line under that heading, a cell under "Risk" in a row whose cell under "Plan" names one) and a finding of that plan (for the whole round: of any plan) is as severe; else it says something that was not written as a finding. Whose plan it is says the last heading that names one; after a heading that code does not know, nobody's. The question asks for the risk alone on its line. "Injected" right beside clock, seed or fixture is no word of security, unless its sentence has another one. Those seven rounds were written before the question asked for that form, with the reason on the line of the rating: 5 of 7 parts are asked. Of three rounds with the new question, 2. A part with no finding that code can read is asked, as today. "No" counts only with the words that the job read; no answer is not sure. That the
reviewer could not look at something, or was cut short, is a concern, and code looks for such words itself. What touches the list above is asked, also when the job calls it small.

**6. Red first.** `tests/ts/p22-foreman.test.ts`: the prompt of a round, what is made next, a bad round never counts, the walls of the two first rounds. `tests/ts/p21-planner.test.ts`: "leave it" keeps a round good.
`tests/node/foreman-groups.test.ts`, with the stub Codex: five rounds for two big groups, each asked once; kill -9 at each place above, with the calls counted; a limit in the third round; bad answers; from four groups to the build with the real gsdt-plan.
Still to come with the second piece: the sent-back fault ends after one.
**Only a real run shows:** what the whole costs, how many questions come, and whether one job can lead the build of a big phase.

**7. The smallest piece worth landing:** 1 to 5 without the brave rule for open faults in point 4. Then that rule as a second, small piece.
**Left out:** rounds side by side, another reviewer than Codex, several readers for the seams, seeing that Codex's own memory was cut down, a real project.

## Next small piece: the check job by group (agreed 2027-01-02, not built; it waits behind the [thin builder](plan-thin-builder.md))

Today one job checks all findings of the review. Tried on the papers of a big practice phase: 118 ids, 8 of them put in by us to see whether they are judged right.

| | One job | The same again | Three jobs by group (40, 35, 43) |
|---|---|---|---|
| Price | $6.70 | $6.16 | $10.76 |
| Minutes | 12.9 | 10.5 | 19.1 in a row, 7.8 side by side |
| Left out, double or made up | none | none | none |
| Put-in ones right | 8 of 8 | 8 of 8 | 8 of 8 |
| Medium or high ones it calls nobody's to decide, and the groups do not | 6 of 43 | 8 of 43 | |
| Letters for each question | 101 | 111 | 190 |
| Questions to the owner | 12 | 6 | 20 |

No finding was lost either way. But the one job is less careful about whose decision a finding is, and it writes half as much about each. So:

1. **Above 40 findings, one job for each group, side by side**; the findings between the groups go with the smallest group. Each job is told that others check the rest. One that fails is made again alone. The owner gets one set of questions.
2. **The prompt holds the review once.** Now it has each finding, and then every part of the review whole again. Of a part it gets only the words beside its findings. That is up to 50,000 letters less.

A smaller number than 40 does not help: also jobs with 35 and 43 filled their memory once. The plans and the code fill it, not the count.

### A mend that only brings back what was agreed (the owner's yes of 2027-01-02, built together with the piece above)

The groups ask the owner more: 20 questions, not 12. Some of them ask about something that the owner has already agreed. So in a brave phase such a mend is made without asking, also when the check job says that it is about data, rights or the product. It stands in the list before the merge.

It is made without asking only when **all** of these hold:

- the phase is brave now;
- the check job says: changes nothing agreed, adds nothing, is sure, and recommends the mend;
- it is not about security;
- it names the agreed sentence that it brings back by its number (`AC#`, `EDGE#`, `D-…`, `UI#`), and code finds that number in the papers;
- it does not delete or change stored data, and needs no new database step.

Something missing, odd or unsure: ask. So these stay as today: security is asked, anything new is asked, and everything in a careful phase is asked.

The planner stays the second net: when it finds that the owner has to decide, it says "THE OWNER DECIDES:" and changes nothing. The line in the list says what was found, which agreed sentence it brings back, and what was changed.
