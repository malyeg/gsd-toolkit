# Changelog

From 0.11.0 the toolkit is an npm package, shipped as a GitHub release
(`gsd-toolkit-X.Y.Z.tgz`, installed by `install.sh`; the npm registry is
optional). Up to 0.10.x each release is a GitHub release `vX.Y.Z` with `gsd-toolkit-X.Y.Z.tar.gz`
(`gsd-worktrees-X.Y.Z.tar.gz` before 0.8.0, in `arconme/gsd-worktrees`) and
`SHA256SUMS`. Install or update: see the README. The section for a version
becomes its release notes.

## Next

- `gsdt-foreman`: mending a gap has two rounds, also inside one job. Before, only new gap plans counted, and one job could mend and check again until its time was over.
  After the second round you get one question: what was mended, what is still open, what is not committed, and whether there is one more round or the gap is left out.
  A job that goes on all the same is ended after five minutes; nothing it left is thrown away or committed.
- `gsdt-foreman`: a choice that adds work says its size. Under it you read what is done and about how long (a guess, or "not known"), which checks that ran already may run again and
  how long they took last time, and whether you may be asked for your yes again. Several such choices in one question share the last two lines. A question that adds no work is as short as before.
- `gsdt-foreman`, the question about the screens: when only the words are right, answer `Yes to the words. Not yet to the screens: <what is wrong>`. Your yes to the words is kept, the rest is mended,
  and only the pictures are asked again. Any other answer in your own words is a no to both, as before.
- The same question names what the pictures do not show (from the owner test and the browser check), so that no yes goes to something unseen. And a question about changed words says so when the last
  check of the phase still has a gap open.

## 0.50.0

**Not proven yet.** The new late steps have not run in a real phase, and no whole phase in groups has run through the foreman. `gsdt-foreman` is still for a
made-up project only.

**In short**

- A spot that changes by itself, like a clock or a record number, no longer cancels your yes to the screens.
- You are asked for that yes once, at the end, and a change that no picture shows is said in words.
- Code that changed after its review is looked at again before the yes, and no file goes in unreviewed without a word.
- A change in only tests no longer runs the live audit and the owner test again.
- `gsdt-foreman` now takes a phase that is planned in groups through its review.
- `gsdt-foreman` stops less for nothing and asks less, and says more when it does stop.

After the update, in a project with screens (`ui_gates` not `off`), `gsdt-doctor` says that the instructions are older: run `gsdt-init --no-launch` there and commit.

- `gsdt-foreman` no longer stops at a phase that is planned in groups. It makes the review itself, one round after the other: each group, a big group twice, and then
  where the groups meet. A good round is kept when the foreman is stopped or Codex reaches its usage limit, and it is not paid again. `<P>-REVIEWS.md` is written once, when all rounds are good.
- The second reader of a big group cannot see what the first one found: git, the review file and the foreman's own records are shut for both, and that is tried before each round.
- In a brave phase the foreman asks less about a review: the words around the numbered findings (often only a summary) are asked about only when they may hold another concern.
  The planner still reads those words and answers them. When it says that something in them is yours to decide (money, privacy, law, data, rights), you are asked
  before the build. Both stand in the list before the merge.
  Four forms that reviewers write again and again no longer bring a question by themselves, for example a last line that only hands over to you, or a sentence
  that only counts the numbered findings, with the right numbers.
  A sentence that the tests do not verify something is one of them only when it speaks of the contract as a whole: any other thing that no test verifies may be a gap, and is asked about.
- The reviewer now has to write for each plan that it read it in full, and a finding or "No findings." under each. A round with no such line, or with only a summary
  for a plan, is made once more, then you are asked. It is the reviewer's own word, not a proof. A review that you make by hand is not held to this.
- What you write below a round of the review stays word for word, also when that round is made anew. A line in the file shows where each round ends.
- "No findings" under one plan no longer hides what a reviewer wrote about another plan, or that it could not open one.
- A phase in groups whose review found nothing goes straight on: no check job, no planner, no question. What the reviewer wrote under "Summary" or "Strengths" stands in
  the list before the merge, and so does a line that the review found nothing. Nobody else reads it, so look at it there.
- A review that is good is never written again, and what you wrote in the file yourself stays when a round is made anew. A round of an earlier run is used again only
  when the code is as it was, and the foreman says so.
- A fault that stands open in a plan ("not ready to build") goes only when a planner mended it or you left it. When another job takes it out, the stop names it, and
  after `--seen` it stands open in the plan again. When somebody changed or removed that plan in between,
  nothing is put back: you are asked once about each fault, "mend it" or "it is closed". Your answer is kept, and with "mend it" you are not asked a second time before the planner runs,
  unless the changed plan needs a new review first: then the fault is asked about once more, with what that review found.
- A review that you had worked in by hand stays worked in when the last look before the build mends a plan. Before, the foreman forgot it, paid up to three checks of old findings and asked about them.
  The same when the foreman is started for the first time in the middle of the build.
- The foreman no longer says "stuck after 8 tries" about a step that did its work each time. Only tries one after the other count; when another step moved the phase on, or you answered
  something, the count begins anew. Two kinds of jobs that only send each other back are still stopped: when each ran six times or more, twelve in all, since you last said something.
  The question then names them, with the last words of the last job. When each round changed the code, it says so, and "Try again" is the recommended choice, once in a phase.
  A check that adds a new plan each time, which the build then makes, is such a circle too. A build that goes on is none, however many groups it has.
- "Try again" after a refused command now tells the next job which command that was and why it was refused. The question to you shows the reason too.
- When a plan changes the agreed screens, one step writes the change into the screen words and has a fresh helper review it. Before, one job wrote it and ended, and a second one
  reviewed it. You are asked for your yes after that, as before.
- When your own words about the screens plainly leave a finding again that you left before ("leave UX-6 as it is"), the foreman no longer asks what holds now: your word stands. "Mend UX-6" is
  done without a question too. Only an answer made of such short sentences counts; with anything else beside them it asks, shows both of your answers, and recommends to leave
  the finding only when your new words plainly say so and nothing in them asks for a mend ("leave UX-6. No, mend it"). Before, it always recommended to mend it.
- The question about the screens names a serious fault that was left for later on a line of its own, above the small ones, with what goes wrong for the user.
- A job of the foreman that was cut off no longer stands there with the price "unknown": it is guessed from what the job read and what finished jobs of the same model cost, and says so
  ("about $29.00 (cut)"). Codex tells no price, so that one stays unknown.
- When a file makes a phase careful, the foreman says what the path shows: "a step that changes the database". Before, it said "deleting or moving stored data" also when a step only added a column.
- `gsdt-foreman check --help` prints the help. Before, it ran all the browser tests, and that counted as a full run.
- A build job of the foreman knows when its time is over and ends between two plans, not in the middle of one. What it ordered a builder beyond the plan stands in `<P>-BUILD-NOTES.md`,
  so the next job sees to it. Its first plan it always starts, also with a small `foreman_job_minutes`. And a refused clean-up (its own pictures, a throwaway file) no longer stops a builder half way.
- When a job of the foreman gives up and Claude Code had refused something in it, the question to you shows what was refused (at most three) and whether git sees anything new in the
  worktree. When nothing is there, "Try again" is recommended, once. Nothing more is allowed in a new try, and none starts without your answer.
- Under `gsdt-foreman` the two readers of the last look could never hold all plans of a big phase: they got the compact point of the other jobs (300,000), not their own (600,000).
  Now they get theirs, and so does the reader of all plans after a replan. Every other job keeps `compact_at`. When you run `gsdt-plan` by hand and exported a smaller point yourself, yours
  counts: then no second reader is paid that would run into the same limit, and it says at once that the plans were not looked at as a whole. The foreman does not use an exported point.
- When the check of the findings says twice that there is nothing to ask, the foreman stops with that reason. Before, it paid a third one.
- With "leave it as it is" for a fault of a plan, a phase in groups keeps its review. Before, that part had to be reviewed again.
  Its plans are also still looked at as a whole before the build. Before, that look was skipped, for the plan counted as changed by hand.
- When nobody could look at all plans of a phase together right before the build, a careful phase asks you first and says why. A brave phase goes on, and it stands in the list
  before the merge, as before. When only the log of a reader could not be read, a careful phase says so in one line and builds.
- What you left as it is in a plan always stands in that plan, so its builder reads it: also when a planner mended another fault in the same run, and after each later
  change by `gsdt-plan`. Before, it stood only in the list of answers, or was lost when the plan was written anew.
  You can take it back as long as nothing is built: `gsdt-plan <N> --replan --owner "F105: mend it"`, with the number that `--findings` shows: the one in the plan, or the next free one when a
  finding or another line has that number too. A fault that stays open in the same run gets another number. Its line then leaves the plan. Code cannot tell that a mended finding is the
  same fault in other words: then `gsdt-plan` names what is still left as it is, and how to take it back. Nothing is taken back while a job still runs in the worktree. When a later look finds the very same fault in the same words, nobody asks you again and no mend is paid.
- A planner job for a phase in groups may be silent for 40 minutes, and a group that it finished counts as progress when it is stopped.
- `gsdt-plan --help` now says it as it is: a plan that is too long is cut in two, and only one that cannot be cut is saved whole, with a warning.
- Still only for a made-up project, and no whole phase in groups has run this way yet.
- **A clock or a record number no longer cancels the yes to the screens.** `moves: <page> | <css selector> | <what>` in `<P>-LAYOUT.md` marks a spot that
  changes by itself: `4 digits after "Order:"`, `record number`, `date and time after "Sent" also "just now"`. The check takes a second picture with a fixed
  text there, and only that one is compared. The look, the owner test and you see the real one. Each mark stands on the sheet. Only what is known to be
  good counts: the whole label, a word that names a record, a date close before the check. All else is compared as it is.
- **Drawing noise does not count.** A picture that differs by at most 2 of 255 in each colour from the one you said yes to is the same picture.
- **A change that no picture shows is said in words.** After a yes, each changed file needs one line in `<P>-UI-CHANGES.md`, and a fresh reviewer checks
  it. What a user would see goes on the sheet and asks you; "nothing visible" stands on the proof page.
- **You are asked for the yes to the screens once, at the end.** The order is now: code review, visual review, validate, secure, then your yes. When only code changed since
  the screens were judged, they wait and get one round after secure for all late mends. Before, each late mend could start all screen checks again and ask you again.
  A failed check, an open finding or a changed layout still comes first, and with
  `ui_gates = strict` the finish still refuses an old check (else it warns, as before).
- **Code that changed after its review, or after secure, is looked at again before the yes**, only those files. A file counts as seen only when git shows it surely was:
  code in the same commit as a report, or not committed, was not. Only files named like tests, and README, CHANGELOG, LICENSE, CONTRIBUTING and `docs/**/*.md`, need no second look.
- **No file goes in unreviewed without a word.** After two late reviews you are asked about the files that are left, also when your yes to the screens still holds. Then only these
  files are asked about, each one by its name: let them go (`gsdt-ui approve <N> --left "<who: their words>"`), or have them reviewed once more. `gsdt-finish` names them before it merges, and
  the proof calls them "not reviewed, left by the owner".
- A file that git does not know yet is named first: commit it or take it out. No review and no question before that.
- What a late code review finds is no longer hidden by the fixes of an older review, and a line added later to the list of fixes covers no new code. Verify-work opens again only for an unclear line that the last walk did not have.
- Your no to the screens is written down in your words (`gsdt-ui repair <N> --by "<who: their words>"`) and counts as a repair round.
- After secure, one full live audit is enough for a retest of the mends. A changed layout still asks for a full one. Before secure too, when only code changed and the
  pictures are the same.
- **A change in only tests, or in README, CHANGELOG, LICENSE or CONTRIBUTING at the top, runs the machine check, and no more.** The live audit and the owner test of the same
  pictures hold. Any other text, `docs/` too, and a helper of the tests is product: the app may show it. So is a test or a text that the product names, or that it may load with
  all others of its kind (`*.{md,mdx}`, `**/*`, a site made of its texts). In doubt product: that costs one round.
- A mark for a spot that changes by itself now says what it did: "2 places: 4711, 1200", or that it fitted nowhere and is compared. A row with its label at one
  edge and its value at the other needs no colon, when nothing stands over the value. A currency alone on the line under a value means it is compared.
- New setting `ui_reset`: a command that sets the test data back before the pictures. When it fails, the check could not run; after 5 minutes, or when you stop the check, it ends with all that it started.
- "Critical paths: all fine" in a visual review is no serious finding, and a waived line with another measure is no new point.
- gsd-core 1.26.0 tells the session that leads a build to paste its own long files (about 150,000 letters) into the order of each builder. We never saw that happen in three tries. As a safeguard `gsdt-flow-next` and `gsdt-foreman` now say: name the files, do not paste them.

## 0.49.0

**Not proven yet.** Each of these fixes was tested by itself; they have not run together in a whole phase. Nothing has been built yet from a plan that was cut, or from a
big group. The last look before the build ran once on real plans, with an older state of this code. `gsdt-foreman` is still for a made-up project only, and it
stops at a phase in groups until you have had its plan reviewed by hand.

**In short**

- The planner keeps the screens you agreed to, and can no longer refuse a serious finding by itself.
- A big phase gets fewer, bigger groups, a second first review for each big group, and two new looks at all plans together: after a replan and right before the build.
- A plan that is too long for its builder is cut in two by code.
- A finding about a later screen can wait for its group; the groups before it are built meanwhile.
- Builders read less before they start, and full test runs are counted over all worktrees.
- `gsdt-foreman` has late mends reviewed, asks less, and no longer loses time to sleep or helpers that were cut off.

**What every project will notice**

- **A builder reads gsd-core's long text about checkpoints only when its plan has one.** Every builder was told
  to read `checkpoints.md` (about 36,000 characters). `gsdt-rules builder <plan file>` now gives that part of its
  prompt: why it is left out and where it is, when the plan is autonomous and has no checkpoint and no tracer
  task; else, or when the plan cannot be read, its path and the words to read it in full before the start.
- **Full test runs are counted over all worktrees.** A builder in its own worktree had its own count, gone with it.
  Now one session has one count, with all its helpers. The run of another session in another worktree asks for a reason at most.
- **A full test run is counted when a setting in front of it holds a quote or a `$( … )`.** `X="$(npm root -g)/y" npm test`
  went by unseen: no count, no question to you. The same with backticks, a `$NAME`, two settings, or `env` in front.
  A full run inside a `$( … )` or backticks counts too: `OUT="$(npm test | tail -5)"`. What cannot be read for sure
  still runs without a question.
- **The proof page no longer says "nothing names it" about promises that were checked.** It now reads
  `1. By month` as requirement 1 when the title fits, and `EX-1, 2, 3` as three examples. A row that names a test
  but no result is shown as that, and never as proved. The flow now asks the verifier for one row with a status for each promise.

**A phase planned with `gsdt-plan`**

- **A repair of the plan adds nothing new to a screen you said yes to.** When `gsdt-plan` answers its readers or a review, and the answer changes an
  agreed screen though nobody asked for it, the change goes back to the planner once. It takes the change out, or keeps it because something you
  saved would get lost or a screen would say something untrue. One that stays is marked "nobody asked for it" in your question about the screens.
  What you, or the foreman, said yes to is never sent back, and neither is a change that only got wider. A small hole that can only be closed by
  such a change may be left: it goes on a short list at the top of `<P>-PLAN-LEDGER.md` ("Left as the agreed screens say", L1, L2, …). A serious fault never may.
  "Leave L1" takes one off the list; a mere mention does not.
  You see the list with the review's findings, with the question about the screens, or, when neither comes, in the note of the build step.
  `gsdt-foreman` tells it before the build and in the question before the merge. It needs no answer. To have one added: `gsdt-ui agree <N> --no "<who: add L1>"`.
- **The planner alone can no longer refuse a serious finding.** When it said "not real" and the plan stayed as it was, nobody looked. Now the reader who found it, or a fresh
  one, judges that answer; what it does not accept is an open fault. Only you (or, for a finding of the review, the foreman) can decline one without that. It may cost one more look in a replan that changes nothing.
- **A replan may mend up to two times more at its end.** When the reader at the end of a replan still found something serious after the one mend, `gsdt-plan --replan` stopped
  and asked for a whole new replan. Now it goes on by itself while the serious faults get fewer, three mends at most, each with a look by the same reader.
  When they do not get fewer it stops as before: the plan is not ready to build. In a phase in groups this holds for each group. A first plan keeps its one mend, for a
  review comes after it, and so does the look at all plans together.
- **The three readers of a replan share what they read.** `gsdt-plan <N> --replan` gave each reader its own copy of the findings,
  the answers and all that changed. Now that stands once, in the start that they share, with each changed task whole, so that they
  need not open the old plan files for it. Nothing is left out and no look is dropped.
  The plans of earlier groups they read as this run left them, no longer the old files in the repo.
  They get the old words beside the new ones, and those plans whole as files in a folder of the run. A reader that
  could not open one of them did not look: it is asked once more, then the run stops.
- **The readers of a first plan share their start too.** The agreement, the code that the plan names (at most 220,000 characters)
  and the plan itself stand there once; before, each of the three opened them by itself. They may still open whatever they want.
- **A plan that is too long for its builder is cut in two, by code.** `gsdt-plan` only warned ("its build may be squeezed").
  Now it cuts such a plan between two of its tasks, word for word, before it saves: no Claude, no new review. The second
  half says "goes on from plan 04", and what waited for the plan waits for both. A plan of one task, or one whose halves a check does not like, stays whole with the
  warning. With `compact_at = 200000` there is still no limit for the words of a plan, so nothing is cut.
- **After such a cut an old task number can still be followed.** "task 4.3" got its new number, but "as built in 4.3" did not: it may be a task, a
  version or a price, and code cannot tell. Such a number still stays as it is. Now the head of each plan that has one says which task is meant
  ("Where 4.3 stands here alone and means a task, read task 07.2."), and `gsdt-plan` warns with the places. The run record keeps them (`left`).
  A later replan keeps such sentences true: a new task never takes the number of a task that moved (it gets the next one that its plan never had, and a line
  says so), and a sentence about a task or a plan that is gone goes too.
- **`gsdt-plan` run from a session no longer keeps the worktree for that session.** It asked for the
  next step, and the review session after it was refused until you used `--take-over`.

**A big phase, planned in groups**

- **After a replan in groups one reader holds all plans beside each other.** `gsdt-plan <N> --replan` changes one group
  after the other, and nobody read them together afterwards: in a practice run four plans said opposite
  things about one function. Now a fresh reader looks for places where two plans cannot both be right, or where a
  plan uses what no plan makes any more: those names code looks for itself, and the reader answers each place. The group that is wrong is asked once, the same reader looks at that mend,
  and what is still left keeps the plan "not ready to build". It costs one or two reads for each replan that changed
  something; long plans are given without their proofs and tests, and only what is still too long goes to several. It finds about half of such places.
  The question to a later group ("does it still fit?") was cut off after
  8,000 characters; now it says every change that this group uses, and names the others.
- **One more look at all plans, right before the build.** A phase planned in groups has a new step `last-look`: `gsdt-plan <N> --last-look`. It comes once,
  also in a phase that is planned already and not built yet. Two fresh readers hold all plans beside each other, and neither knows of the other. Each looks for plans
  that contradict each other, also for a test that forbids what another plan changes. Then, in a second, fresh session, it looks for what a plan forgot to say: a rule
  that one plan sets for each of a kind and another does not keep.
  - **It is an extra check and no promise.** In our trial with faults hidden on purpose it failed its own pass line twice. It found more than the look after a
    replan, it missed one hidden fault in both runs, and one of four runs had four false alarms. One run of the whole command on 16 real plans took 30 minutes and $19;
    it was an older state of this code.
  - What they find is mended once by its group and looked at once more. What is still open gets one last small mend and is a must-have of its plan: a test that is
    written first, or a check by hand. A finding whose mend was not taken, for whatever reason, stays open even when the next reader says nothing of it. Nothing
    leads back to the review or a replan.
  - When only a change of an agreed screen helps, you are asked before the build: `--add "L1: …"` or `--as-is "L1: …"`. `gsdt-foreman` asks it too. Each entry that
    you add is tried alone: when one cannot be added, none of that command is, and the questions stay open. While a question is open, no new look starts.
  - What the look did not see is written into `<P>-LAST-LOOK.md` (`whole: not looked at` or `not known`). The build goes on, and the proof of the phase never
    shows it as passed; nor when plans changed after it. Plans that are not kept as data on this computer are not looked at, and the proof says so; `--add`
    cannot add anything there: then every entry stays, and you are asked what to do.
- **A reader that forgot the plans no longer says that they fit.** When the memory of the reader of all plans is full, Claude cuts it down to a short summary (it
  "compacts"), and the reader would answer without the plans in front of it. `gsdt-plan` sees that in the session's log and asks a fresh reader with the whole text, once.
  What the first one found counts too. If it happens to the fresh one as well, it says "not looked at as a whole", keeps what was found, and goes on.
  When the log cannot be read it says "not known".
- **A big group is reviewed twice before its replan.** In a trial with a group of 80 promises two rounds of the plan review named 14 findings
  each, and only 7 were the same. In a later run with three groups of 58 to 69 the first round alone named about three quarters of the weighty ones. So a group over 40 promises now gets two first rounds, each by a fresh reviewer that does not see the other one. Both go into one replan, and a
  finding that both name is answered once. The flow names the two headings (`round 1 of 2`, `round 2 of 2`) and says "second round missing" until
  both are good. After the replan it is one round again. A phase planned before this version keeps the one round it has.
- **The second of these two reviewers does not find the first one's answer in the reviews file.** In the practice runs a reviewer opened that file in 3 of the 5 rounds
  where it could. So the flow says to start both rounds at the same time, and to add neither before both are good. When only one has to be made again,
  the good one is taken out of the file meanwhile. It stays in its run folder and in git, also when the session is stopped in between.
- **Bigger groups for a big phase.** `gsdt-plan` split a phase of 192 promises into 7 groups of about 27, and each group paid for its own
  readers. Now it asks for 50 to 70 promises in a group and as few groups as that allows. A group over 80 goes back once; after
  that the plan goes on with a warning. When nobody answers (out of time, a usage limit), it stops and the next run asks again. In one trial 80 promises as one group cost $18 to $23, where three groups had cost $40,
  and two blind judges found the plans no worse. The first turn of a group over 50 promises gets 30 minutes, not 20.
  A phase that is split already keeps its groups.
- **A reader that names all it may says so.** In a group over 40 promises each reader may name 10 findings, else 6 as before. When it
  uses them all, `gsdt-plan` says "there may be more", there and at the end, and the run record keeps it (`at_the_limit`).
  In the second look a reader may name 3, as before, and one that uses all 3 is named too. A run that goes on where another one
  stopped says it also for the groups that were done.
- **"Mend it before group N": a finding about later screens no longer holds up the whole phase.** In a phase
  planned in groups, a medium finding of the design review stopped every group, also those it did not touch.
  Now you can say that it is mended before group N: its row in `<P>-DESIGN-REVIEW.md` gets the state
  `before group <N>` and your words. The groups before it are built, one wave at a time, and the flow and the guard
  hold group N until the planner took the finding up and a retest closed it. A mend that is
  forgotten stops the build and `gsdt-finish`, also with `ui_gates = warn`, and so does a row that
  nobody can read. When the groups are cut anew and group N has another title, you are asked again.
- **A finding that waits for a group is not lost when the review goes back.** `gsdt-ui agree --no` and
  `--review-no` bring back the older design review; they take such a row along. When a job of the foreman makes the
  review anew and leaves the row out, code puts it back. A gap plan no longer calls the turn of a later group early.
- **`<P>-GROUPS.md` says what a group really makes.** When a planner makes something earlier than the split said, the
  entry of that earlier group gets it, with the group that had it. The next planner and the reviewers read that file.
- **`gsdt-plan <N> --groups` no longer fails at its end over its own groups file.** When
  a risk in a plan named `<P>-GROUPS.md`, which the same run had just written, the last
  check said there is no such file. A file that is really not there still fails.

**`gsdt-foreman` (for a made-up project only)**

- **`gsdt-foreman` has late mends reviewed.** When code changed after the code review, what
  changed is reviewed again before you are asked about the screens or the merge. Until now the
  merge question only said that the review was old.
- **`gsdt-foreman` asks less in a "brave" phase.** Small technical findings that stay as agreed,
  could not be tried, or only make a sentence true are settled and listed before the merge.
  Findings with one cause are one question. "One more round?" is not asked when you left everything as it is.
  Product, money, privacy, law, stored data, rights, screens, the merge, and leaving a
  security finding open are still yours.
- **`gsdt-foreman`: "mend it after all" can change a screen you agreed to.** Until now the run stopped there:
  the foreman told the mending job to ask for your yes, and then refused the question, and never told it to
  leave the mark of the design review alone. Now the job only mends. The design review looks at the change in
  its own step, and then you are asked for your yes to it, before the merge.
  - A job that writes the mark of the design review all the same no longer stops the run: the foreman puts the
    old mark back, says so, and the review really looks. It still stops when the job did anything else it
    may not do, or when the old mark cannot be put back for sure.
  - A job that asks for your yes to the screens too early no longer counts as failed: that question waits for its
    step, its words go along, and the job's other questions are asked at once.
- **`gsdt-foreman` offers "Mend it before group N is built" as a third choice** at a finding of the design
  review, and recommends it. The choice is there only when code sees in `<P>-GROUPS.md` that every page and
  plan the finding names is first built by group 2 or later. Your answer is written into the row by code.
  At the turn of that group the foreman goes on by itself: the mend goes to the planner, a retest closes the
  finding, then the group is built. With no mend it stops there and says why. Before, it took the
  build for finished as soon as one plan was done.
- **The jobs of `gsdt-foreman` keep to your compact point.** `compact_at` in
  `.gsd.conf` says at how many tokens a session is squeezed (300,000 when you say
  nothing). `gsdt-start` obeyed it, but the jobs of the foreman never heard of it and
  were squeezed later. Now each of its Claude jobs and Codex reviews gets it, and so
  does each Claude that `gsdt-plan` starts, also when you run it yourself. A value that
  is not allowed stops both commands before anything is paid, as it stops `gsdt-start`.
- **A foreman job waits for its helpers.** Claude ended a helper in the background after
  10 minutes, without a word that its work was missing. Now only the job's own time limit does.
- **Sleep no longer eats a job's time.** The time limits of `gsdt-foreman` and `gsdt-plan`
  went on while the Mac slept, so a job of a few minutes could be stopped as too slow.
  Now they count only the time awake.
- **`gsdt-foreman` no longer stops a healthy job when the computer sleeps while the job starts.** That sleep counted as "the job says nothing".
- **A big build is no longer called stuck while it goes well.** `gsdt-foreman` asked you after eight build jobs,
  also when each one had finished a plan. Now only jobs that finish no plan count.

## 0.48.0

**In short**

- An AI cannot run the whole test suite again and again on the same code: the second time it needs a reason, the third time your yes.
- You are asked less: the same pictures keep your yes to the screens, and a changed screen is asked about once, right before the build.
- The design steps no longer build what nobody asked for.
- Big phases: files, plans and UI specs that get too big are named, a new UI spec is written by page, and `gsdt-plan` can plan a phase in groups.
- `gsdt-foreman` (still for a fake project only) is brave or careful, asks less, and lists before the merge what it settled itself.

After the update, run nothing by hand: `gsdt-update` puts the new hooks in place. Start open Claude sessions again, to be sure that they have them.

**What every project will notice**

- **Full test runs are counted.** One gate had seven full browser runs in two hours, three of them on unchanged code only to see a failure again. Now,
  in a Claude session, a second full run on the same code is refused with "test only what failed first"; it goes on when the command says why
  (`FULL_RUN_WHY="the port was taken"`). A third needs you: the refusal gives the sentence, you type `full run ok`, and that is good for one run. Only
  what you typed yourself counts, never the same words from another session or a program. Never held: a run with a file or a filter, a run under 3
  minutes, new code, another worktree, `gsdt-finish`. When other work stands in the same command (`npm ci`, an upload), a reason is the most it asks for,
  until the suite alone is known to take 3 minutes. When the count breaks, the command runs.
- What counts: the finish's test command and the `test` / `e2e` scripts of `package.json`, or what you name in `full_run`, also inside a longer line, a
  loop or a script. `full_run_limit = off` turns it off. `gsdt-doctor` has a line that says it. The hooks come with `gsdt-setup` (`gsdt-update` runs
  it). In Codex it is a rule in words only.
- The hook looks at every Bash command of Claude: about 8 ms for an ordinary one, 0.1 to 0.2 seconds for one that may be a test.
- Known limit: the jobs of `gsdt-foreman` run with every hook off, so their full runs are not counted yet.
- **`gsdt-setup` leaves your own hooks alone, also when their name begins like one of ours** (`gsdt-notify-slack`). Before, it took them for its own and
  removed them.

- **The same pictures keep your yes to the screens.** After a change of code, a review or an audit that changed no picture, you are not asked again,
  while the owner test on the sheet says what it said at your yes. A
  point that is new on the sheet since your yes, also something serious in a new visual review, is never covered by it: it opens the yes again, and `gsdt-foreman` asks about that point alone, in a
  short question. A yes given before this release is judged as before.
- **`gsdt-ui look` after a change judges only the pictures that changed.** The answers of the others stay on their lines, a bad or open one as it was.
  `<P>-UI-CHECK.md` keeps a hash for each picture; with a check from before, every line is judged again. The machine check, the owner test, the walk
  and the audit run as before.
- **A big screen look gets smaller.** `<P>-UI-LOOK.md` has one line for each picture, width and rule. When it is over `planning_max_kib` (64 KB),
  `gsdt-ui look <N>`, run again after all lines have their answer, moves the `ok` lines word for word to `<P>-UI-LOOK-ok.md`. The open, bad and fixed
  lines stay, with the number and the hash of the moved ones. Every gate reads both files. If the second file is missing or was changed, the look is not
  done: bring it back from git, or answer again. A rule with the owner's word on one of its lines keeps all its lines. A look under the limit, and
  `planning_size = off`: nothing changes. Commit both files.
- **A file in a phase folder that no step reads is named.** One line, once: "`03-LAYOUT-DARK.md` is not a file the flow reads; its content belongs in
  `03-LAYOUT.md`". `gsdt-flow-next` says it, `gsdt-doctor` lists it for open phases, `gsdt-flow-next --json` has them in `extra`. More than three files:
  one line with the count. Only `.md` files directly in the phase folder count. Nothing is blocked, moved or deleted.
- A project's own kinds stay quiet with `phase_files = NOTES, RUNBOOK` in `.gsd.conf`. This line does not open a screen check or a video again.
- The design, layout and code-review texts now say where a second round goes: one `DESIGN-REVIEW`, one `LAYOUT`, one `REVIEW-FIX` for a phase.
- **A phase that takes in a newer base keeps its screen checks when only harmless lines of `.gsd.conf` changed.** Before, any change in that file opened
  the check again, and with new pictures the look too. Now the lines that no screen depends on are left out: `planner`, `study`, `start_mode`, `film`,
  the session, `foreman_*`, `tracker*`, `flow_since`, `flow_skip`, `planning_*` and `batch_finish` keys of today. The same holds for a phase's video.
- Everything else opens the checks as before: code, styles, texts, packages, tests, the layout, every other key of `.gsd.conf` (`ui_*`, `acceptance`,
  `flow`, `test`, `premerge`, `install`, …), a key the toolkit does not know, and a comment.
- A check made with 0.47.0 or older still counts. When the project's `.gsd.conf` already had one of these lines, the next change in that file opens
  the old check one last time, and with it the owner test and the audit of the screens.

- **The design steps no longer build what nobody asked for.** In a design review (`gsdt-screens validate`) each finding now says whether this phase
  caused it: `asked`, `side effect` or `next door`, with the reason. What was there before, or is only a wish, goes to a to-do, not into the sketch,
  the UI spec or the plan. For a side effect the cause is taken away first; new behavior comes only when that fails. A wrong person, access, or lost or
  doubled data that the phase causes is always mended.
- `gsdt-screens validate` checks the form: a mark with a reason, a to-do for `next door`, never `later` for what the phase caused or for a critical
  finding. A review from before, without the `marks:` line, stays valid.
- **The question about the screens (`ui-agree`) lists what nobody asked for**, "leave it out" recommended; you name what you want. One question, as before.
  An older serious fault that is found after your yes is shown to you too: `<P>-UI-AGREED.md` keeps a hash of what was put off.
- **A retest looks at the mend and what it touched, two rounds at most.** Then the mend is taken back for a smaller cure, or you are asked. The review
  keeps a `round:` line for each retest; after two, `gsdt-screens validate` says so. It is no gate: what is open blocks, as before.

- **`gsdt-batch-report` finds the Claude batches that ran in their own `batch-*` worktree**, also when the worktree is gone. Claude keeps the log of a
  session under the path it was started in, and the report read the main checkout's folder only. `--dir` still reads that one folder.
- The README and `gsdt-finish --help` now say that a pre-merge script has to go to `$GSDT_VALIDATION_DIR`. One that goes to its own folder tests the old
  code in the run before the merge. The run on the merged code, before the push, was and is right.

- **A yes to a screen that the plan changed no longer needs an edit of the plan.** The change goes into the UI-SPEC only, and `gsdt-ui agree` keeps in
  `<P>-UI-AGREED.md` which changes of the plans the yes was for (`changes:`). Another change asks again, when the plan says it in its part "Changes to the agreed screens".
  A plan without that part (gsd-core may write one) counts by the spec it departs from: a new change there is seen only when it names the spec agreed last. A plan from before with
  `ui_deviation_resolved: true` still counts.
- **What a plan changes in the agreed screens is asked about once: after the review and the replan, right before the build.** It came before the review, and
  that made the replan a whole new plan. The question names each change. A no (`gsdt-ui agree <N> --no "<who: their words>"`) goes to the planner as one
  finding, in `<P>-UI-NO.md`; the agreed words of the screens come back, and nothing is built until the plan is another one. A serious finding of the
  design review about such a change goes the same way (`--review-no`), twice at most; then the user decides.
- **`gsdt-flow-next` says when a file of the phase is too big**, one line for each file, once for each size: a file over `planning_max_kib` (64 KiB), and a
  plan with more words than one builder can hold (8,000 at the default compact point of 300,000). It says the biggest parts and what to do. It only warns: no
  gate and no file changes. `--json` has them in a new field, `sizes`. `gsdt-doctor` names the same files for each open phase. `planning_size = off` silences it.
- **A new `UI-SPEC.md` is written by page, so a builder reads only its own.** The `ui-phase` step asks for `## Shared` (all that holds for every page) and one
  `## Page: /path` for each page. `gsdt-plan` then says in each plan which of these headings to read, and the `execute` step tells gsd-core's builders the same.
  A spec over 8,000 words gets a size line that says how to read it. Nothing stops, the whole spec stays named in each plan, and a spec you agreed is never
  rewritten for this. In a spec with no page headings nothing changes but that line.
- **`gsdt-doctor` has two new warnings.** T063: every builder runs on Fable, twice Opus's price for each token (it asks gsd-core which one they get). For Opus
  `--verbose` only notes that a cheaper builder is not proven on a big phase: in the one counted, Sonnet cost about the same for each task. T037: a worktree compacts sooner than
  the project says, because it was made with an older `compact_at`; it names the command that puts it right.
- **`gsdt-start`, run inside a Claude session, no longer takes the compact point out of the worktree.** It took the session's own window for one you had
  exported. Now it writes the project's. Run in your own terminal, a window you exported there still wins, as before.
- **The proof page of a phase (`gsdt-list <N>`, `<P>-PROOF.md`) says three things right.** SQL in the code that makes, changes or drops a table, with no
  migration file, is named with its file. When nothing is found it says "not checked", no longer "no change seen". The line always says how it
  looked: for SQL and migration files, others are possible. The findings of earlier reviews are counted and shown with their answers, not only those of the newest one, and an earlier review that cannot be read is named. A line the owner test
  could not see leaves "not tested" only when every UAT check that names it passed, none is about a part, and the code is still the same; else it stays, with
  what the UAT says beside it.

**`gsdt-plan` (experimental)**

- **The answers to a plan review no longer stand in the plan** but in `<P>-PLAN-LEDGER.md`: each builder read them for nothing (up to 1,100 words in the
  saved plans). The plan names the file and the reviews that are folded in. The flow tells you to give the file to the next reviewer. An older plan with
  the answers inside is read as before; the next replan moves them, word for word.
- **A phase that is too big for one plan run is planned in groups.** From 150 promises on, or with `--groups`, Claude first
  splits it into `<P>-GROUPS.md`: 2 to 8 groups, each promise in exactly one. You may change that file. Then one group is planned after the other, and
  the plans are written when all are planned. A stop keeps the finished groups: the same command goes on. The plan review has a part for each group and
  one for where they meet, and counts only with all of them. A part that failed, or whose plans somebody changed by hand after it, does not count: the
  flow names it, and only that part is reviewed again. A replan by `gsdt-plan --replan` is no such change; the flow names it for such a phase in every
  project. In a replan each group gets its own part of the review word for word, and every group gets the part about where they meet. A group is not asked
  when both found nothing; one that finds nothing to change keeps its plan files as they are. Your no to a changed screen goes to each group that changes one.
  A group that is not planned yet can still be split in the file. A smaller phase is planned as before.
- **A plan with far more words than one builder can hold goes back to be split.** The limit is 8,000 at the default compact point of 300,000. Up to a
  quarter over it the plan is saved with a warning, and also when it is still too long after two tries: a paid plan is never thrown away for its size.
  No limit with a compact point under 260,000 (one task alone is often bigger there), with none known, or where Claude does not build. A plan that was
  already bigger does not stop its replan.
- More than 9 plans: the message no longer says to write in the assumptions what does not fit, which was refused as well. It says that the phase is too big
  for one plan run, and how to make two of it.

**The foreman (still for a fake project only)**

- **Only the planner changes a plan.** Any other job that does is stopped, and its question is held back. In a real run the job at the screens rewrote the
  plans, and the part "not ready to build" was gone.
- Only the design steps may renew the stamp of the design review. That such a job really looked, no program can know: its words stand under `comparison:`.
- **Your no to a changed screen goes to the planner by itself**, in your words; no job stands between. What nobody asked for is named, with "Leave it out"
  recommended.
- The list of what is not tested reads only the tests of the UAT file. It took the headings of its runs for tests.
- The yes to the screens is asked after the design review saw the same text, not before; and it is about the findings that were put off too.
- A phase so big that `gsdt-plan` plans it in groups: `gsdt-foreman` cannot review groups yet, so it stops before the plan is paid and says what you can do.
- A plan that is written but not ready to build: `gsdt-foreman` shows each open fault with its own words and asks, mend it or leave it. When all are
  left, the program writes your words into the plan and the build starts, with no planner run. With one to mend, `gsdt-plan --replan` gets each answer.
- **The stop after two gap rounds also counts the gap plans that gsd-core writes from its own template.** The template has a note behind the mark
  (`gap_closure: true     # Flag for tracking`), and such a plan was not counted: the stop came too late, or never. A phase that has two or more rounds
  behind it already gets the same stop when its verification still reports gaps: `gsdt-flow-next` then names no command but both ways on, one more round
  or leave it out of the phase, and the owner picks.
- **"Has this phase screens?" comes with your yes to the requirements**, when the requirements sheet says it plainly: the question names it and where
  it is written, and your one yes writes both down. When it is not plain, you are asked on its own, as before.
- **A check that only a person can make is no question any more.** The walk (`verify-work`) writes it down as open, to check by hand, and saves a
  to-do. It is never written as passed, and the question before the merge names each one and what to do for it. A check that was listed for
  a person and is gone, or suddenly says passed, is named there too. When GSD Core still holds the phase for it, you are asked.
- **The yes to changed screens comes with fresh pictures.** The job at `ui-agree` may use the browser checks, and shows each changed screen before
  and after, with the path of each picture; the words of the UI spec are what counts. When no picture can be made, the question says so.
- **Brave or careful.** The requirements sheet has five lines: payments, sign-in or rights, private data, deleting or moving stored data, messages to
  real people. All five "no": the foreman is brave in this phase. Anything else: careful. The question of the requirements says which and why, and you
  can take the other one with your yes (`gsdt-reqs approve --level`). A phase with no level is careful. A brave phase turns careful by itself when its
  plans or changes touch a migration, payment or sign-in file that your yes did not name, and stays so.
- **One stop at the end.** After the build, "are the changed words right?" and "are the screens right?" are one question. One answer takes both, or
  the words only; an answer in your own words takes neither and goes to a mend.
- **In a brave phase, routine findings of the plan review are mended without asking.** What changes what was agreed, costs money, deletes data, is about
  law or privacy, adds what nobody asked for, or is not sure is asked as before. A small finding whose mend would add something is put to the end.
  What the foreman settles is never written as your word.
- **The question before the merge lists what the foreman settled.** "Something here is wrong" merges nothing: you are asked about each point, what you
  want otherwise is mended, and the merge is asked again.
- **You left a finding of the screens as it is, and want it mended after all: that is a choice now** in the question about the screens, one for each such
  finding. It is no yes to the screens. The newest answer counts, whatever step asked for it: the old "leave it" goes off the list. A job's question that
  only names such a finding gets one line that says where to have it mended.
- **Your own words about the screens always reach a mending job**, also when a report changed or another sheet was made before the work started. They were
  lost then, and you were asked again as if you had said nothing.

## 0.47.0

**What every project will notice**

- **`gsdt-finish --pr`** no longer warns that the proof page is missing when `gh` took it.
- Nothing else changes in a normal finish, or for a project that uses neither `gsdt-plan` nor
  the foreman.
- Known, not new:
  - A phase that takes in a newer base gets its screen checks opened again, even when only
    `.gsd.conf` changed.
  - `gsdt-finish` runs a pre-merge script twice. The first run, before the merge, starts in the
    main checkout: a script that does not go to `GSDT_VALIDATION_DIR` tests the old code there.
    The second run, on the joined code before the push, is right.

**`gsdt-plan` / `planner = gsdt` (still experimental)**

- **The planner's last answer is checked too**, in a first plan and in a replan. 0.46.0 left that
  open. When the last answer changed the plan, one fresh reader looks at that change: is a
  condition gone, is there a new fault, is the finding really closed? A serious fault goes back
  once, and the mend is looked at once. Never more than that.
- **Still a serious fault after that: the plan is written, but not ready to build.** The first plan
  file then has a part "Open: not ready to build" that says what is wrong.
  - `gsdt-flow-next` keeps the `replan` step open, and `flow = strict` blocks the build.
  - `gsdt-plan <N> --replan` takes it up. It ends with exit 3 when something serious is still open.
    A first plan ends with exit 0, because its review comes next anyway.
  - What is open has a number above 100 (F104). `gsdt-plan <N> --findings` lists it, and
    `gsdt-plan <N> --replan --decline "F104: why"` is your no to it.
- A look that is cut off or cannot be read is asked for once more. Then the run fails and writes
  nothing.
- It costs one more look when the last answer changed something: $0.66 and 79 seconds in the one
  real try. The other questions of a first plan are the same as in 0.45.0.
- Not proven: that real try was one look alone, on the plan of 0.46.0 with the known fault, and it
  found the fault. The mend after it and the second look have only run in tests with a stand-in for
  Claude. Nobody outside has reviewed the last mends of this code. More: `docs/plan-small-plan.md`.

**The foreman, `gsdt-foreman <N>` (still experimental, still for a fake project only)**

- **It can finish the phase after your yes.** At "ready to finish" it shows what the phase proved
  and asks whether to merge. Your yes counts for that one commit and base, and for one try. The
  program then runs `gsdt-finish`, never an AI job. Killed in the middle, the next start looks first
  whether it landed: it never merges twice.
- Before it asks, it tries the merge in memory. When that clashes, it names the files and does not
  ask (needs git 2.38; with an older git the finish itself finds out).
- "Mend it after all" and other words said at the question about the screens now reach the file and
  the next jobs. That was a known fault of 0.46.0.
- `gsdt-finish <branch> --commit <sha> --into <base>` is what it runs: the finish of one agreed
  commit. Another commit or base is refused. Is the commit in the base already, it only tidies up.
  With `--tidy-only` it never merges: it refuses when the commit is not in the base.
- Known: it does not show you by itself what `gsdt-plan` left open in a plan.
- Not proven: one real finish was made, in a made-up project, and the yes came from the session that
  built it, not from the owner. Nobody outside has reviewed the last mends, of the words about the
  screens and of the finish. More: `docs/plan-foreman-part3.md`.

## 0.46.0

**What every project will notice**

- **`gsdt-ui look`: your word counts only for the question you read.** When a later
  look asks something else under the same number, or the line does not say what was
  asked, you are asked again. Only the last answer to a line counts: an older one
  above it no longer makes the whole look stale.
- **`gsdt-accept`: a line in a code example is no requirement any more.** Before, a
  line like `INV-42: Paid` in an example could take the place of the real
  requirements.
- **`gsdt-list <N>` and the finish's proof page** no longer show a success criterion
  as proved when the roadmap changed it after the check (a phase with no SPEC). An
  example heading in a code review is no finding and cuts none short; a box or
  heading inside code in the roadmap counts for nothing; a very big example number
  no longer hangs the page.
- Known, rare: three backticks inside an HTML `<pre>` still count as the start of
  code, so a finding can be cut there; a list item that begins with code can keep an
  old proof.

**`gsdt-plan` / `planner = gsdt` (still experimental)**

- **A replan is cheaper and faster**: $4.83 and $5.73 in two runs on one made-up
  phase, $8.87 before; the second took 9 minutes, 17 before. It changes the plan it
  kept in `.git/gsdt-plan/`, and the readers look at what changed, in place of making
  and reading the whole plan again.
- The whole plan is still made again, at the old price, when nothing is kept (a plan
  of 0.45.0 or before, another clone), when the plan's files or the kept data were
  changed by hand, or when the agreement (spec, screens, decisions,
  `REQUIREMENTS.md`) changed. The output says so.
- A first plan asks Claude the same as in 0.45.0 and costs the same.
- The plan file says each fact once: proofs have ids, and the hard cases point at
  them.
- Known: nobody checks the planner's last answer, in a first plan too. In one of the
  two runs it brought a rare but serious fault into the plan. A blind reader still put
  that plan a little ahead of the one made the old way. More: `docs/plan-small-plan.md`.

**The foreman, `gsdt-foreman <N>` (still experimental, still for a fake project only)**

- Your "leave it" is written by the program, never by an AI job, and belongs to one
  finding with its own text. Another finding under the same number is asked again;
  "Mend it after all" takes the line out.
- A job that changes the approved SPEC and writes the first plan at once is stopped.
- Known faults:
  - when you leave a finding and later say in your own words, at the question about
    the screens, to mend it after all, the app is mended but the file still says
    "leave it";
  - after an edit by hand: the list at the end of `docs/plan-foreman-leave-it.md`.

## 0.45.0

**What every project will notice**

- **One open session for each phase.** The first session in a phase's worktree
  holds it. While it is open, a second one is refused by `gsdt-start`, the flow,
  `gsdt-finish` and the `/gsd-*` phase commands, and told who holds it. A session
  that was left open: `gsdt-start -p <N> --take-over`, in your own terminal; it
  is refused while that session works.
- **`gsdt-finish` says what the phase proved, and what not.** Before the push it
  warns about proofs that are missing or older than the code, and about review
  findings without an answer. It saves the page as `<P>-PROOF.md`, in a commit of
  its own on top of the merge. It only warns: no finish stops on it.
- **`gsdt-finish --pr` puts that page into the pull request as a comment.** It
  holds the findings and your answers to them, so everyone who can read the pull
  request can read them.
- **New: `gsdt-list <N>`** shows the same for one phase at any time: what to look
  at first, then what was asked, changed and tested, and each review finding.
- The flow's steps write one line for each finding of the plan review and the
  code review into `<P>-FINDINGS.md`: fixed, wrong (and why), or declined in your
  words. The flow's last step names those with no answer.
- **One small job takes a short way.** `gsdt-batch "Fix the price label: it shows
  no currency."` starts no helper: a failing test, the fix, the affected tests, a
  commit. It stops with nothing committed when the job is bigger than it looked.
  Several jobs, a brief or any doubt: all the steps as before. `--one` forces it.
- **A failure you accepted in the owner test counts only for that failure.**
  `<P>-ACCEPTANCE.md` keeps its words (`## Accepted failures`). When a new run says
  something else about that line, or tries it with new steps, you are asked
  again; before, your yes held for any later failure with the same number. Old
  files count as before until the next run.
- Requirements that change after your yes, before there is a plan, need a new yes
  also when the phase's briefing is missing or broken.
- `gsdt-reqs approve --check` tells whether it could be approved and writes
  nothing; `--by` keeps whose yes it was.
- `gsdt-doctor` knows `experimental_memory` in `.gsd.conf`.

**`gsdt-plan` / `planner = gsdt`**

- A plan that changes screens you agreed to has to say so, and the flow asks for
  your yes before the build.
- It writes its answers to the review into `<P>-FINDINGS.md`; that file has to be
  committed before a replan.
- Findings that Codex writes as headings are read as findings, each with its id.
- It refuses to write through a symbolic link.

**The foreman, `gsdt-foreman <N>` (new, for a fake project only)**

- Runs one phase by itself, from its brief to "ready to finish", and stops for
  your decisions. It never merges. Each job runs in a sandbox: no secrets, no
  push, no network for its commands, a time limit. It goes on after a crash.
- **Do not use it on a real project yet.** The last review found faults that are
  still open. The main ones:
  - "leave this finding as it is" is kept by the finding's number. A later review
    with another finding under that number can count as answered by you, and a
    "leave it" that you took back can stay in `<P>-FINDINGS.md`.
  - a job that changes the approved requirements and writes the first plan at
    once is not stopped, and you are not asked again.
  - an honest job can be stopped for no reason after you left a finding as it is.
  The whole list: the end of `docs/plan-foreman-part2.md`. The "leave it" part is
  being rebuilt.
- It has no money limit of its own: a run cost about $35 to $41. The tech stack
  step stays by hand. Not on Windows; browser checks beside a job only on macOS.
- `questions`, `answer <id> <words>` and `status <N>`; `gsdt-board` shows the
  questions too. Settings: the `foreman_*` keys in `docs/providers.md`.

## 0.44.0

- **`gsdt-finish` no longer merges without tests in silence.** You must act if
  your project has no pre-merge script and no test command the toolkit finds:
  write `test = <command>` in `.gsd.conf`, or `test = none`. Until then the
  finish refuses, for phases and batches. With `test = none` it finishes and
  says each time that no tests ran. A branch that changed only `.planning/`, such
  as the first knowledge base of a new project, still lands and says that no
  tests ran. Commits of your local base that origin lacks count too.
- `premerge` set to a file that does not exist: the finish refuses and names it.
  Before, it was passed over.
- A phase branch with no folder in `.planning/phases/` is refused. Before, every
  phase check said yes when the folder was missing.
- **`gsdt-finish --pr` runs the tests before it pushes**: on a trial merge of the
  branch with the newest base, in a temporary copy that is removed after. It
  installs the dependencies there (`install` in `.gsd.conf`) and prints both
  commits. `test`, `premerge` and `install` come from the `.gsd.conf` on that
  base, so a branch cannot turn its own tests off. A conflict or a failed test:
  nothing is pushed, no PR. The phase folder must be committed.
- An env file is never copied into a worktree through a symbolic link.
- A `test` script in `package.json` is found whatever stands before it.
- A finish gate opened with `GSD_SKIP_GUARD=1` leaves a line in
  `.git/gsdt-finish.log`: when, which branch and commit, which gate and why it
  had refused. The variable does not skip the tests.

## 0.43.0

- **`planner = gsdt` in `.gsd.conf`: `gsdt-flow` plans with our own planner.**
  The plan and folding in its review then run `gsdt-plan`; everything else stays.
  Not set: nothing changes. When it makes no plan, the flow says why and uses
  gsd-core for that step.
- `gsdt-plan` takes the owner's answers to the review: `--findings` lists the
  findings, `--decline` leaves one out, `--owner` says how. New exit code 3: the
  plans are written, but the step is still open. `--ui` / `--no-ui` as in the flow.

## 0.42.0

- **Our own planner, `gsdt-plan <N>` (experimental).** An extra command that
  plans a phase instead of `/gsd-plan-phase`. The flow does not use it: it runs
  only when you call it. In one build test on a small app, the second try
  matched gsd-core's plan on the hidden check, in about a third of the time and
  under half the cost; the first try lost. See
  `docs/plan-planner-readers.md`.
- **A late fix keeps what was agreed.** Every step that fixes a built phase
  (screen check, look, live audit, owner test, verify, code review, visual
  review, security) now prints the same rule: read the agreed lines about the
  thing before the fix, try them again after it, and treat a test that has to
  change as a warning. `gsdt-ui repair <N>` names the phase's agreed files.

## 0.41.1

- **A `DESIGN.md` changed by the build no longer restarts the design review.**
  Once a plan is built, that change alone does not stop the build, a gap plan
  or the owner test. Its changed lines are compared once, just before the
  owner's yes; approval and a strict finish still wait for it. A change before
  the build, or any other changed input, asks for the review as before.

## 0.41.0

- **The screen checks stop going round.** Run `gsdt-ui repair <N>` before
  changing anything for a bad look line or an audit finding: it counts the
  round. After two rounds the owner chooses what happens with what is left.
  No gate closes by itself.
- A real finding that the phase did not cause can be put off (`later`, with a
  reason and a saved to-do; never a critical one). The owner sees the list at
  the yes, and a changed list asks for the yes again.
- After two full live audits, repairs get a retest, not a third full audit.
- Words of the screens that changed after the build are agreed once, with the
  final pictures. `gsdt-ui approve` now refuses while that yes is missing.
- After two rounds of verification gaps the owner chooses, too.
- The design review before the build ends when only low or suggestion findings
  are open: they go to the UI spec and the build, and the sketch stays as it is.

## 0.40.1

- Claude: `/gsdt-flow --auto` starts a big session fresh between steps again. The `gsdt-flow-fresh` mod only saw a `gsdt-flow-next <N> --auto` that ran alone, but the agent nearly always joins it with other commands (a commit before it, `| head` or `gsdt-rules` after it), so the session was almost never cleared. It now finds the lookup inside a joined command. Not counted, as before: a lookup in another folder, in quoted text or with `--repo`.

## 0.40.0

- `gsdt-flow-next` starts a brand-new phase at its first step. Before, a phase that was in the ROADMAP but had no folder yet stopped with `no .planning/phases/<P>-* directory`. The command now makes the folder itself; `--checkpoint`, `--all` and `gsdt-list` only read. A phase that is not in the ROADMAP still fails, and the message says what to check.
- `gsdt-start -p` never starts a new phase from old code without saying so. When uncommitted changes (or another branch) keep the main checkout behind origin, the phase starts from origin's copy and the main checkout stays as it is. With no network, or when the local base has commits of its own and also lacks origin's, nothing is made and the message says how to go on (`--no-push` starts from what this clone has). `gsdt-wt-new` also starts from origin's copy when the local base is only behind it.
- `gsdt-start -p` on a phase branch that is behind the base and has no commits of its own asks to fast-forward it. With no terminal it prints the command.
- `gsdt-doctor` reports a base branch 20 or more commits behind origin as a finding (T036) with the command that fixes it. Fewer commits stay a note.

## 0.39.0

- `gsdt-compact` finds repeated rules in bullets, numbered lists and table cells. Before, it only compared paragraphs, so a file full of repeated bullets could show no findings.
- The default `gsdt-compact` scan also reads `CLAUDE.local.md`, `GEMINI.md`, `.claude/rules/` and `.claude/agents/`. Files that Git ignores are still skipped.
- `gsdt-compact --audit --json --changes` gives a `reason` when it cannot return the short result, such as an uncommitted file outside the scope. `--apply` and `--auto` in the terminal now point to the agent skill.
- New `gsdt-film` command and skill: a video of a finished phase. `gsdt-film init <N>` writes the film file from the phase's jobs and examples, `check` is the lint, and `run` plays the scenes in a headless browser and makes a main video and an "other cases" video in a folder outside the repo (`film_dir`). A scene that shows test-looking data, a raw id, an error or a stuck spinner is left out. It films only when you call it, web screens only, and needs the project's Playwright and `ffmpeg`.
- New `gsdt-personas` command: the project's people and their world in `.planning/PERSONAS.md`, used by the videos.
- Codex, opt-in: `gsdt-setup --cache-timer` adds an estimated prompt-cache countdown to the footer. Pick it once in `/statusline`. `--no-cache-timer` removes it.

## 0.38.0

- New `gsdt-quality` skill: how a phase proves its work with the cheapest check that really proves it, never by dropping one. It has four parts, each loaded on its own with `gsdt-rules skill gsdt-quality --part <part>`: `plan` (the test level for each behavior, the test data, and a named reason for any serial or one-worker run), `build` (the test loop while building), `flaky` (a failure that comes and goes) and `run` (the required runs at a gate). It names no test tool; your project's commands stay in your project.
- `gsdt-flow` names the part each step needs: planning and the plan review load `plan`, and the review flags a serial or one-worker test command with no reason; executors and gap fixes get `build` in place of the old focused-verification notes; `validate` and `verify-work` follow `run`. Required checks and gates are unchanged.
- Check the reviewer before a long run: `gsdt-flow-next <N> --reviewer` says who reviews and whether it is signed in here, now (`ready`, `not-ready` or `unknown`, from `claude auth status` or `codex login status`). `gsdt-start --auto` prints it as one line before it opens the session and, when the reviewer cannot run, asks once `Start anyway? [y/N]`, without holding the checkout's lock (no, the default, keeps the worktree ready, does not launch, and says to sign the reviewer in and run the same `gsdt-start` again). The Codex automatic prompt, at the launch and at each fresh restart, names the reviewer check first, then the skill's own order. `gsdt-flow --auto` runs it first in each session, handoffs included, says a not-ready reviewer in one line and goes on without asking, so an unattended run is never stopped by it. A signed-out reviewer is found before the run, not hours into it. The sign-in check reads every line of the answer and runs the program the caller's PATH finds, with the caller's environment.
- A stale design review or screen audit now names what changed since the review (layout, requirements, design system, sketch, capture, code, probes) from an optional `source:` record kept beside `inputs:` in `<P>-DESIGN-REVIEW.md` and `<P>-UX-AUDIT.md`. `gsdt-screens validate`, `audit` and `findings` print the current record to copy after the retest. The names only say where to look first: the review stays full, no gate changes, and a review file without the record works as before.
- The look and the live screen audit can now judge the same build. When a phase needs a design review and its audit is not current, the `ui-look` note asks, after a passed check, for a fresh reviewer's full independent audit of that build (or, when the audit file exists, to bring it up to date) before anything is changed: both reports are written, then the findings are repaired once. A new section of the `audit` part of the `gsdt-ux` / `gsdt-design` skill says how: two separate reports, neither reviewer sees the other's findings, every finding kept as written. The early audit is extra: after the combined repairs a fresh reviewer still does a full independent audit of the repaired build, where the audit sits today, and repairs after that follow the audit's existing retest rule. No gate changes: the owner test and a strict finish still need both a complete look and a current audit.

## 0.37.1

- Custom pre-merge scripts now receive `GSDT_VALIDATION_STAGE` and `GSDT_VALIDATION_DIR` so they can check the branch before merging and the actual merge result before each push, even when Git detaches the worktree.

## 0.37.0

- `gsdt-flow` asks planners to explain why each plan must wait and to group independent plans in the earliest safe wave. They check shared files, deletions and test data, then compare their proposal with the schedule GSD Core computes from `depends_on`.
- The existing plan review highlights unnecessary waits and unsafe overlap. You can see the proposed wave changes before deciding which to accept. Worker counts and execution settings stay unchanged.
- Phase and batch executors use focused tests during development and keep all required checks on schedule. Phase summaries include measured verification times when available, test counts and short failure excerpts.

## 0.36.0

- `gsdt-doctor` groups findings by section, shows shared fixes once and summarizes passed checks, findings and warnings. Long messages wrap beneath their diagnostic codes.
- `gsdt-update --check` compares installed and available versions for the toolkit and each configured agent. Unreachable services now show an incomplete check. During updates you can follow download progress, checksum verification and version changes.
- Both commands use color automatically in terminals. Use `--color` or `--no-color` to capture the terminal layout. Set `NO_COLOR=1` to disable automatic color. Piped output defaults to plain lines.
- `gsdt-doctor --json` now returns a single JSON object even when a T020 planning conflict has extra repair details.

## 0.35.1

- Plan review stays open when Claude returns only a login prompt, even if the command exits successfully or a plan heading appears above the prompt. Recovery still accepts a real finding that quotes the message.
- `gsdt-flow-next` and the strict execution guard now explain how to check Claude sign-in in the session that runs the review. A complete review matching the current plans takes precedence over a previous sign-in failure.

## 0.35.0

- **The new `gsdt-design` skill guides screen design from layout through live review.** It covers routine choices such as when to edit a row inline, open a dialog or use a separate page, and how to preserve the user's place after saving or cancelling.
- New screen layouts require an independent design review before the UI specification, a comparison against that specification and a live UX audit before acceptance. Use `gsdt-screens validate`, `audit` and `findings` to track the reviews. Open medium, high and critical findings block progress. Fixes need retest evidence.
- Browser checks now flag potential problems with detached editors, hard-to-reach actions, lost form and filter state, conflicting summaries, keyboard focus and right-to-left layouts. Set an optional task height to test shorter screens.
- Existing layouts can opt in with `design-review: required`. The `gsdt-ui` command and `gsdt-ux` skill remain available. See the [design review guide](https://github.com/malyeg/gsd-toolkit/blob/v0.35.0/docs/design-review.md).

## 0.34.0

- **Phase completion checks now block a merge or PR when verification is stale, GSD Core cannot confirm completion, or acceptance checks remain open.** `gsdt-finish` keeps the worktree and checks the combined tree again before each push. Legacy reports without a verification fingerprint or recorded UAT results retain the previous warning behavior.
- Run `gsdt-flow-next <N>` in the phase worktree to resume. It directs stale reports to `/gsd-execute-phase <N>` and blocking UAT results to `/gsd-verify-work <N>`. Completed plans stay complete. For a previously merged phase with an open roadmap entry, `gsdt-doctor` shows recovery steps.
- Use `gsdt-memory record` and `gsdt-memory recall` to share decisions across sessions. Enable optional reminders with `experimental_memory = selective` in `.gsd.conf`. You can also compare token use and cost across runs.

## 0.33.2

- `gsdt-migrate --instructions` now shows a short summary or explains what blocks migration. Add `--verbose` to read the full proposed `AGENTS.md`.
- In a project with `.gsd/INSTRUCTIONS.md`, `gsdt-migrate --instructions --apply` now backs up untracked or ignored `CLAUDE.md` and `.claude/CLAUDE.md` files that contain only a recognized toolkit template. It prints the backup location and leaves the migration unstaged. Customized local files still require review.

## 0.33.1

- Fixed a misleading “nothing to migrate” message. A plain `gsdt-migrate` dry run now lists pending `CLAUDE.md` and `.claude/CLAUDE.md` files, including ignored and untracked files, and exits 1 when work remains. In a linked worktree it points to the affected checkout.
- Use `gsdt-migrate --instructions` to preview the combined `AGENTS.md` and check for blockers. Only `gsdt-migrate --instructions --apply` consolidates instructions. Ordinary `--apply` and `--check` still handle legacy command names.

## 0.33.0

- **Action required for projects with `.claude/CLAUDE.md`.** Setup and phase commands now stop for either `CLAUDE.md` or `.claude/CLAUDE.md`, regardless of capitalization. Run `gsdt-migrate --instructions` to preview the combined `AGENTS.md`. Personal `CLAUDE.local.md` and home-directory instructions stay separate.
- The preview explains which files are untracked, ignored or have uncommitted changes. Review any private content before committing shared rules. Once the inputs are clean and tracked, run `gsdt-migrate --instructions --apply`, review the unstaged changes and commit them together.
- Run `gsdt-migrate --instructions --all-worktrees` to check linked worktrees. The report and preview flag independent `AGENTS.md` edits on local branches, remote-tracking branches and other worktrees. Reconcile those edits before merging. See the [migration guide](https://github.com/malyeg/gsd-toolkit/blob/v0.33.0/docs/migration.md#shared-instructions-for-codex-and-claude-code).

## 0.32.0

- **Action required for repositories with a root `CLAUDE.md`.** Setup and phase commands now stop until you consolidate instructions into `AGENTS.md`. Use Claude Code 2.1.277 or newer for direct support. Run `gsdt-migrate --instructions --all-worktrees` to inventory checkouts. On a clean branch based on the current base, preview with `gsdt-migrate --instructions`, then run `gsdt-migrate --instructions --apply`. Review and commit the unstaged changes, land them and sync the other worktrees. Preserve any unique instruction edits.
- Optional [shared memory tools](https://github.com/malyeg/gsd-toolkit/blob/v0.32.0/docs/memory.md) can initialize and index project notes, check size and duplication, compare local snapshots and flag overlapping worktree edits. `gsdt-memory native` reads provider settings. `gsdt-memory baseline` aggregates usage from explicitly supplied JSONL logs. These commands make no model calls and leave native memory and session prompts alone.
- `gsdt-compact` summarizes Markdown findings and suggests fixes by default. Phase completion includes a scoped audit and milestone archival includes a deeper review.
- The workflow resolves routine engineering and UX choices using available project evidence before asking the owner.
- `gsdt-finish` merges and tests in the phase worktree, never in the main checkout. Uncommitted edits there no longer block a finish or get tested with it. If they are in the way at the end, the phase still lands on origin and the main checkout stays behind, with the command to catch up.
- A failed test, repair or push leaves the local base branch as it was. The phase worktree goes back to its branch.
- `gsdt-finish` refuses a phase folder that is not on its branch (an earlier finish was interrupted) and prints the command that puts it back.

## 0.31.0

- Find open questions and interrupted work with `gsdt-list --attention` or `gsdt-board --attention`. The browser board also supports searching across repos, phases and sessions.
- Use `gsdt-list --brief` for a compact inventory that keeps every phase, branch and session visible. Preview parallel work with `gsdt-list --schedule` and check for overlapping files before starting a wave.
- Run `gsdt-list --recover 7` from the main checkout to inspect phase 7. Recovery checks for active sessions, local edits and ambiguous branches before suggesting an attach command. It never starts an agent.
- Plan reviews can resume after interruption when the evidence still matches. Changes to briefs, validation files, tickets or stories require a fresh review. Progress counts now pair each plan with its own summary.
- Use `gsdt-compact --audit --json --changes` to get a short result for an unchanged, verified audit. Record the verified hash with `gsdt-compact --record <snapshot>` at the same scope and depth. Ordinary audits remain scoped to the selected Markdown.

## 0.30.0

- Audit Markdown with `$gsdt-compact` in Codex or `/gsdt-compact` in Claude. The default audit is read-only. Use `--deep` to review duplicate guidance and check whether later decisions or verified gap fixes supersede earlier text.
- Use the skill's `--apply` mode to review proposed edits before approving them. `--auto` handles high-confidence cuts. Changes to requirements, conflicting decisions, file deletions and archival still need explicit approval.
- Run `gsdt-compact --all --deep --json` for a terminal report. Use `--history` and `--rollback <run-id>` to inspect and restore local edits. Rollback stops if files have conflicting changes.
- `gsdt-doctor` and `gsdt-finish` can recommend an audit when planning files grow large. They leave the documents unchanged.

## 0.29.1

- Phase discussions load references for the current question and follow dependencies or conflicting evidence as needed. New briefs point to the relevant heading, row, or item. Discussion still checks every in-scope requirement before closing.
- Domain and UX skill parts omit the menu once a part has been selected. Product questions receive their evidence checklist directly, and requirements approval still loads the full sheet instructions.

## 0.29.0

- A smaller start for every `/gsdt-flow` session: the `gsdt-flow` skill went from 35 KB to 12 KB. What each step asks now lives in `skills/gsdt-flow/steps.md`, and the new `gsdt-rules step <step>` prints only the part for the current step (plus the shared parts that apply to it). The skill also says to read long documents by part (headings first, then the needed section), never a whole long doc with `cat`.
- The `gsdt-domain` (41 KB) and `gsdt-ux` (23 KB) skills are split the same way: a small SKILL.md (7 KB and 4 KB) with the shared know-how and a table of parts, and the parts in `parts.md`. The new `gsdt-rules skill <name> --part <part>` prints the shared text, the part and the shared parts that apply to it, and each domain and UI flow step names its own part (`study`, `draft`, `review`, `sheet`, `keep`, `accept`; `style`, `design`, `review`), so a step never loads the whole skill. Both skill descriptions are about half as long.
- `gsdt-doctor` notes a Claude memory index (`MEMORY.md` of the repo's Claude project) over 8 KiB: Claude loads it at every session start, so it should be one short line per memory.

Fixes from a test run of a new project (Claude and Codex).

- The Claude mod `gsdt-flow-fresh` loads again: Claude Code refused the whole module, with
  an error at every session start, because a helper given `$` was not declared at the top
  of the file.
- Doctor: `.planning` counters that no longer match the phase folders (a phase count, a
  percent) are now a finding, T029, fixed by `gsdt-planning-repair` (also with `--fix`),
  with what would change listed under it. Before they were notes.
- Doctor T092 (no knowledge base) gives a line to paste: `cd <main checkout> && gsdt-domain seed`.
- Node switching (nvm + zsh): `gsdt-setup` (also run by `gsdt-update`) asks once to add a
  block to `~/.zshrc`. It warns when your default Node has no gsd-toolkit, and keeps `gsdt-*`
  working after `nvm use <other>`. `--shell` / `--no-shell` choose without asking; under
  `curl | bash` setup only prints the `--shell` line.

- Flow steps can reuse a skill already available in the current context after checking
  its content version. Failed requirements reviews print a local diagnostics path.
- The UI approval sheet and acceptance walk stay available in the local clone after
  finish removes a phase worktree. Finish preserves the pictures for older approvals.
- Finish reports verification that became stale on the phase or merged branch,
  including changes pulled during a push retry.

- The Claude fresh-session hook recognizes the flow's local phase lookup, isolates session
  state and resets on clear. Redirect file descriptors stay out of phase arguments. Headless
  turns continue, and ordinary local Agent helpers in an active headless flow step run in
  the foreground.
- Nested Claude and Codex sessions use the nearest identifiable agent to choose a reviewer.
  If ancestry is unavailable, automatic review waits for an explicit builder identity.
  Requirements approval checks the reviewer disclosure against the recorded gap review.
- Phase attach, seed and init report local planning changes relative to the recorded upstream
  and show how to publish them. The commands leave publication to the operator.
- Codex-only worktrees skip Claude settings when copying local files. Doctor uses the same
  provider configuration as the worktree setup.
- Initial planning asks about unsettled money policy. Phase requirements label open money
  choices, and approval requires a recorded answer for each one.
- Setup and worktree creation ignore generated worker and state files. For an already tracked
  state file, `gsdt-migrate --untrack-generated-state` stages its removal from the index and
  preserves the working file.
- The Codex helper recipe checks that approval covers the recipient, files and step before
  launching a batch. It honors existing scoped approval and stops on refusal.
- Phase attach applies missing TDD, deep verification and interaction-capture defaults in the
  phase worktree. If Git rejects the commit, attach restores the original config so the
  next attach can retry. It preserves intervening edits and reports them for review.

## 0.28.0

- Toolkit projects enable test-driven development during setup. Starting or reattaching to a phase enables TDD when the setting was missing or disabled.
- Managed planning and execution require `workflow.tdd_mode: true` in the phase worktree. For behavior changes, including bug fixes and delegated tasks, run a focused test and confirm the intended failure before implementing the change. Rerun the test and record both outcomes.
- The launcher respects Git ignore rules and preserves unrelated settings. If uncommitted config changes prevent it from enabling TDD safely, it explains how to resolve them.

## 0.27.1

- `gsdt-reqs examples` reports when a plan or annotated test expects a different numeric value or unit from the approved example. Strict flow blocks the first execution of a contradictory plan.
- A split of $12 among three people accepts either $4.00 each or 400 cents per person and flags 1,200 cents per person.

## 0.27.0

- `/gsdt-flow` runs one step by default. Use `/gsdt-flow --auto` in a session or `gsdt-start -p <N> --flow --auto` from a terminal to continue through successive steps until owner input, a blocker or completion.
- Planning starts from approved requirements, project code and tests. It reuses completed research and skips a separate research pass by default. For a consequential technical question, use `gsdt-flow-next <N> --research` when project research is enabled.
- Before asking about an open product decision, the domain and flow skills check earlier decisions, present the requested comparison evidence or explain gaps, and recommend an outcome. Planners and reviewers check worked examples against the agreed scope.

## 0.26.0

- Record Claude and Codex token usage for a workflow step with `gsdt-record-attempt` and read the journals with `gsdt-report-usage`. The report identifies incomplete calls, tracks native Claude helpers and separates cache reads, cache writes and output. Separately launched reviewers can record their own journals.
- Phase planning can recover a completed review after interruption when its inputs still match. Requirements now include concrete limits and worked examples. Phase sessions can reuse a skill while its version and context match.
- UI approval covers the reviewed capture. Changed screens or acceptance evidence reopen the relevant checks. Approved galleries stay accessible after worktree cleanup, browser verification lists the checks that ran, and finish reports stale verification and deferred device checks.
- `/gsdt-flow` accepts the phase number from the current phase branch. Roadmap auditing recognizes padded decimal phase numbers in headings and Progress rows.

## 0.25.0

A Codex phase session now starts each flow step fresh, as a Claude one does, and one bug of 0.24.0 is fixed.

- **Codex: a fresh session for each flow step.** `gsdt-start -p <N> --flow --provider codex`, in a terminal, stays the parent of the Codex window it opens. When that session's `gsdt-flow-next` names a new step and the context holds 100k tokens or more, it prints `fresh=<step>` and tells the agent to end its turn; `gsdt-start` then closes the window and opens a new one on the same phase. Never before `ui-decision`, `ui-agree`, `replan` or `done`, never while the session works or waits on an approval, never when something was typed after the turn. `GSDT_FLOW_FRESH=0` = off, `GSDT_FLOW_FRESH_MIN=<tokens>` moves the line. It needs the toolkit's Codex hooks (approved with `/hooks`; without them `gsdt-start` says so and launches as before). Not on Windows. A window opened by hand is never restarted. Text typed but not sent is lost at a restart. Without such a launch, `gsdt-flow-next` prints exactly what it printed before.
- **Codex: a model for `execute`.** New `.gsd.conf` key `codex_exec_model = <model id>` (or `GSD_CODEX_EXEC_MODEL` in `gsdt-start`'s environment): the `execute` step starts in a fresh session with `-m <model>` when the session is on another model, whatever the context size. Empty or `default` = no switch; `GSDT_FLOW_EXEC_MODEL=0` turns it off as it does for Claude (a model name in it is Claude's and is never given to Codex). Doctor: T059 for a value that is not one model id.
- **Fixed: a closed Codex window stayed in `gsdt-list`.** Codex runs its hooks from a shared background process, not from the window, so the note kept a pid that never dies. A note now keeps the hook's parent only when it is the window; a Codex note with no pid is shown only while a Codex window runs on the machine.
- **Fixed: doctor called `codex_helper_model` an unknown key** (T017). It and `codex_exec_model` are known keys now.
- Checked on a real Codex (codex-cli 0.177.3): the restart of a window in one terminal, the session id a command sees, and the `fresh=` line in a real session log. Not yet seen over a whole phase: that Codex ends its turn when told to. If it does not, the session goes on as before.

## 0.24.0

Two things: the gates check more (found by a fresh look at the flow and by a Codex review of the toolkit), and a Codex session now gets most of what a Claude session has. No phase that is already past a step is pulled back by a new check.

**Codex**

- **Hooks for Codex.** `gsdt-setup --agent codex` writes `~/.codex/hooks.json`: the rules at session start (`gsdt-rules --hook`), the guard on a typed `$gsd-…` or `/gsd-…` prompt (`gsdt-worktree-guard --global`: `$gsd-new-project` before `gsdt-init` is refused, and in a set-up repo every rule applies), a desktop notification when Codex asks for your approval, and the session's note, so `gsdt-list`, `gsdt-board` and `gsdt-repos` show Codex sessions too. Your other hooks in the file are kept; `--no-user-hook` removes the toolkit's. **One step is yours:** open Codex and type `/hooks` to approve them once. Codex skips a hook whose command changed (npm's bin folder moved) until you approve again. Doctor notes missing hooks for a repo with `codex` in `providers`; it does not read the approval state. Tried on codex-cli 0.177.3 in small non-interactive runs; the approval screen and the notification are still to check by hand.
- **Codex starts with the skill call.** `gsdt-start`, `gsdt-batch`, `gsdt-init` and `gsdt-domain seed` give Codex `$gsdt-flow <N> — …` (the explicit skill call, then plain words) instead of a sentence that names the skill. The flow skill says: in Codex a `run=` line `/gsd-x` means `$gsd-x`.
- **Two rules for every agent** (`gsdt-rules`): when a step says stop, ask in plain text and end the turn, never assume the answer; a command the sandbox refused (a review, a push needs the network) is never skipped or reported as done: ask the user to allow it.
- **The reviewer is never the builder's own AI by default.** With `review_provider` not set, the reviewer is the other agent than the session's (`claude` for a Codex session). Set to the session's own agent, it is used, the step's note says so first, and the review file gets a `same-ai: yes` line. Doctor warns when `review_provider` is also in `providers` (T094).
- **A fresh helper, one answer: `gsdt-rules helper`.** It prints how to start one for the agent that asks: a subagent in Claude, a new process in Codex (`codex exec --ephemeral -s read-only …`, never a helper inside the session; `-m` only when the new key `codex_helper_model` is set; doctor T059 warns when it is not one model id). The second gap review, the fallback reviewer, E1 of the look and the sketch try name it. When no helper can run, the step stops: the builder no longer answers E1, reviews its own draft or judges its own screens in its place.
- **The owner test checks the room's wall before Codex enters it.** `gsdt-accept run` and `audit` try the wall with `codex sandbox` (a read inside must work, a read outside must fail) and stop with exit 3 `reason=no-wall` when it does not hold. Not on Windows.
- **`gsdt-batch-report` reads Codex batches** from Codex's session logs (`$CODEX_HOME/sessions`): tokens per thread, helpers by their parent thread. With no `--provider` both agents' logs are read. Tested on made-up logs: no real Codex batch has been run yet.
- **Doctor's Playwright tip for Codex**: it looks at the MCP servers of `~/.codex/config.toml` (names only) for a repo with `codex` in `providers`.
- `docs/codex-gaps.md` lists what a Codex session still lacks (a fresh context per step and a model switch wait for Codex itself).

**The owner test (`gsdt-accept`)**

- **Unchanged screens are not judged again.** After a code change the scenarios are walked again (no model). Only the scenarios whose pictures changed go to the reviewer; when none changed there is no reviewer call and the verdicts, with your `## Owner` lines, stand. A screen that shows the time, or a walk that adds a row each time, looks different and is judged again. `--fresh` starts over.
- **Stale after a code change.** The result records the check's `code:`; a result for older code is stale (it counted as current while the capture id was the same).
- **A walk that stopped early cannot pass**, and a pass or fail must name a picture of its own scenario.
- **Coverage per requirement.** Each requirement gets an id (its own, else R1, R2, … in file order). The result lists each as passed, failed, needs other evidence or no test, and `gsdt-accept run`, `status`, the sheet and verify-work show the count. An id the reviewer left out is asked for once, then recorded as `no test` (never a fail). The "no line failed" sentence is printed only when none failed.
- **Only "cannot test" lines** is now a valid answer (each recorded `unclear`), and verify-work opens again when a later owner test left `unclear` lines.

**Requirements (`gsdt-reqs`)**

- **Worked examples reach the plan and the tests.** A worked example of the SPEC gets an id (`- EX-1: … — not: …`). New: `gsdt-reqs examples [<N>]` shows, per example, the plans and the tests that name it (exit 1 when one has no plan, or no test once a plan ran). The plan, execute and validate notes name the missing ones; with `flow = strict`, execute is refused while an example has no plan. A SPEC with no ids: nothing changes.
- **The answers reach the draft.** `approve` refuses a draft that did not change since the review's and your answers were recorded (`--as-written` when that is right). `--no-second` is for your word only, and every text says so the same way.

**The flow**

- **Steps that need a toolkit skill say to load it first**, whole (`gsdt-rules skill <name>` prints it for an agent with no skill loader). Before, a domain step could run without the business-analyst skill.
- **Screens are agreed before the plan**: a phase whose SCREENS answer is yes agrees the user and the jobs before planning, also when there is no SPEC; skipping the sketch drops only the sketch.
- **The sketch: try the hardest job first.** Before you pick a variant, a fresh helper tries the hardest job, with one mistake to recover from, on the two best variants; what it did is shown next to the options. A habit the skill asks for, not a gate; it costs one helper run per variant.
- **The approved stack reaches discuss and the plan**: the Foundation phase's CONTEXT.md must name `STACK-CHOICE.md` with the approved hash.
- **Reviews.** A `REVIEWS.md` with no reviewer section is no review; a Claude reviewer's usage limit is no pass; a review written before the last replan does not count for the new plans. A `VALIDATION.md` heading counts only with text under it.
- `gsdt-start --brief <file>` saves the agreed brief as `<P>-BRIEF.md` on the phase branch.
- `gsdt-finish --pr` refuses a `-pr` helper branch that is behind its phase branch.

## 0.23.0

- **Breaking: phases no longer link to tickets.** The requirements and specs of a phase already live in the repo under `.planning/` (`REQUIREMENTS.md`, `ROADMAP.md`, each phase's `<P>-SPEC.md` and `<P>-CONTEXT.md`, the knowledge base `.planning/domain/`). The ticket was a second copy of them, and the link added steps and bugs. Gone: the `tk-<id>` tag on new phases, the ticket step of `gsdt-flow-next`, the status moves at start and finish, and the ClickUp question and token login in `gsdt-init` (run `gsdt-tracker login` by hand). Name a phase with `gsdt-start -n "<description>"`; a new claim never needs a ticket. `gsdt-start --ticket`, `--cu` and `--no-ticket`, and `--tracker` and `--tracker-command` on `gsdt-init` and `gsdt-bootstrap-repo`, are refused with a "was removed" line (exit 1). The `gsdt-idea` skill takes plain words only and ends with the agreed brief and the `gsdt-start --flow -n "<Title>"` line; paste the brief as the first message of the phase session. `gsdt-doctor` no longer checks trackers (T070–T073) or missing tickets (T040), and no longer runs `gsdt-tracker config`; the `tracker*` keys of `.gsd.conf` are valid keys, so it gives no warning for them (GSD just ignores them now: `tracker = clickup` no longer makes `gsdt-start` ask for a ticket or adds a flow step). **What to do:** nothing; existing projects need no change. An old `tk-<id>` tag in a phase title and an existing `<P>-TICKET.md` do no harm: the tag stays hidden on the board and in session names, and the file is still read as the ask by the requirements reviewer and still counts as "discuss started" in `gsdt-list`.

- **`gsdt-tracker` stays, as a standalone ClickUp tool.** It reads and writes tickets (`login`, `config`, `check`, `snapshot`, `comment`, `status`, `create`, `update`, `tasks`, and ClickUp's own commands) in any folder. GSD never runs it: not start, finish, the flow, init or doctor. It works as before, with the same settings (the environment, `git config gsdt-tracker.*`, and the `tracker*` keys of `.gsd.conf`, which only `gsdt-tracker` reads). Saved logins keep working (`~/.config/gsd/clickup.env`, `clickup-<name>.env`), and `gsdt-migrate` still moves an old `gsd-tracker.*` git section to `gsdt-tracker.*`. Existing projects need no change.

- **Fable plans, Opus builds (Claude).** A `/gsdt-flow` session on Fable now switches to Opus when the next step is `execute`: the `gsdt-flow-fresh` mod ends the turn, runs `/model opus` (after `/clear` when the context is big) and `/gsdt-flow <N>` again. It stays on Opus after that. `GSDT_FLOW_EXEC_MODEL=<model>` picks another model, `GSDT_FLOW_EXEC_MODEL=0` turns the switch off. Other models are left alone.

## 0.22.0

- **Each flow step starts in a fresh session (Claude).** `/gsdt-flow` ran every step of a phase in one session, so each step began with what the earlier ones left: 100–240k tokens, re-read on every call, plus 5–11 compactions a phase. A new Claude Code mod, `gsdt-flow-fresh`, ends the turn when `gsdt-flow-next` names a new step and the session holds 100k tokens or more, then runs `/clear` and `/gsdt-flow <N>` again by itself; the step reads its inputs from the phase folder as before. `gsdt-setup` adds the mod's folder to `CLAUDE_CODE_PLUGIN_DIRS` in `~/.claude/settings.json` (your other folders kept; `--no-user-hook` takes it out). `GSDT_FLOW_FRESH=0` turns it off, `GSDT_FLOW_FRESH_MIN=<tokens>` moves the limit. Codex is unchanged.
- **`gsdt-doctor` notes a big CLAUDE.md.** Claude loads `CLAUDE.md` and `.claude/CLAUDE.md` whole at the start of every session. Over 16 KiB is now a note in the context section (and in `--json` `big_files`). When most of it is the Technology Stack block that `/gsd-new-project` copies from `research/STACK.md`, the note says so and how to shrink it: one project had 31 KiB (~8k tokens) of it in every session.

## 0.21.0

- **An owner test by a reviewer who never saw the code.** The builder tested what it built, so its test followed the code: a screen that worked but did the wrong thing for the business passed, and you were the first outside tester. Now a phase with screens has a new flow step, `acceptance` ("the owner test"), after the UI look and before verify work. The repo's reviewer (`review_provider`) plays the business owner: in a throwaway folder outside the repo with only the requirements (`<P>-SPEC.md`; with none, the phase's goal and success criteria from the roadmap), the user and the jobs of `<P>-LAYOUT.md`, the knowledge base and the pictures of the last passed UI check, it writes its own test scenarios in plain words (at most 15, made-up data marked `UAT`). The toolkit walks them in a browser, a picture after each step, and the reviewer judges the pictures: `pass`, `fail` or `unclear` for each, with the picture that shows it. One retry round for a scenario whose steps named the wrong button.
- **New command `gsdt-accept`** (29 commands): `run [<N>] [--fresh]` runs the test in the phase worktree and writes `<P>-ACCEPTANCE.md` (the result lines) and `<P>-ACCEPTANCE-TESTS.md` (the scenarios). Exit 0 all pass or unclear, 1 a `fail`, 3 `reason=…` it could not run (the file then says `status: error`, and an older pass never stays), 64 usage. A new capture walks and judges the kept scenarios again; changed requirements or `--fresh` start over. `overrule <N> <A-id> --by "<who>: <why>"` records that you accept a `fail` line (the agent runs it only after your yes); for a phase that has landed, in the main checkout on the base: it prints the commit line and never commits. `status [<N>]` shows the state and the lines.
- **The wall.** The reviewer sees no code, no plan and no path to the repo. Codex runs with a permission profile that may read only that folder, with no network, and with the MCP servers of your `~/.codex/config.toml` turned off by name (`-s read-only` when your config sets `sandbox_mode`); Claude runs with `--restricted --strict-mcp-config`. The pictures of the dev app go to the review provider, as the plans and the code already do in the plan review.
- **What happens with the result.** A `fail` goes back to the builder (fix the screen, check and look again, run the test again), or to you. Verify work then asks you only the `unclear` lines, and the sheet of `gsdt-ui sheet` shows the result lines on top. By default the flow orders the step and `gsdt-finish` warns; with `flow = strict` the guard refuses `/gsd-verify-work` and the finish refuses the phase while the step is open. `gsdt-doctor` T040 (with `flow = strict`) lists a merged phase only when its owner test has a `fail` you never accepted.
- **When there is no test.** A phase without screens, a skipped UI check (no app, no pictures), a phase with nothing to test against (no `<P>-SPEC.md` and no roadmap section: `gsdt-accept run` exits 3 `reason=no-requirements` and writes nothing), or `acceptance = off` in `.gsd.conf` (a new key) has no step. With no `<P>-SPEC.md` the test is as thin as the roadmap's success criteria; the file's `read:` line says what it read.
- **`agy` and `custom` as reviewer** have no run of their own: a fresh helper of the working agent takes the reviewer's place, once per stage (`gsdt-accept run <N> --print-brief`, then `--from <file> --reviewer "<who> (fallback: <why>)"`).
- **`gsdt-accept audit`: the same test for old projects and closed phases.** No phase step and no gate: `audit --phase <N>` (a closed phase of this checkout), `audit <file> --reqs <reqs-file>` (any app, no phase; the page file is shaped like a `<P>-LAYOUT.md`, as for `gsdt-ui walk`), or `audit --phase <N> <file>`. It takes fresh pictures first, then runs the same test, and writes `ACCEPTANCE.md`, `ACCEPTANCE-TESTS.md`, the pictures and `FIXES.md` (one item per fail, a list for `gsdt-batch --file` or the `gsdt-idea` skill) into `--out` (default a new temp folder, never inside the repo). It writes to the app, so a `url:` that is not this machine needs `--remote`. Outside a set-up repo, `--reviewer` picks the reviewer (default `codex`). Exit 0 when it ran, also with fails; 3 `reason=…` when it could not. Nothing reads an audit.
- **The skills.** `gsdt-domain` has a sixth use, accept: what the builder does with each result (never argue with the reviewer in the file, never overrule without your yes), how a helper acting as the reviewer tests like a business owner (the rule, then the way it most often goes wrong; never "it probably works"), and the audit. `gsdt-flow` has the step; `gsdt-doctor`, `gsdt-worktrees` and `gsdt-ux` point to it.

## 0.20.0

- **The tech stack is the owner's choice.** In a new project, gsd-core's research writes `.planning/research/STACK.md` with "the decision" (framework, database, hosting, sync), and the requirements, the roadmap and the Foundation phase were built on it without asking you. Now the research's stack is only a proposal. Your choice is written down in one file, `.planning/STACK-CHOICE.md`: one line per part (`- <part>: <choice> — <why> (options: <a> | <b>)`), what is still to prove under `## Open` (a spike and its fallback), and your yes with a hash of the parts, so a later change shows.
- **New command `gsdt-stack`** (28 commands): `init` writes the stub (never over a filled file), `status [--json]` says where it stands, `approve [--by "<who>"]` records your yes (the agent runs it only after you said yes; it refuses the stub or a line that is not a part with a choice). Approving again after a change records the new hash.
- **New skill `gsdt-stack`**: the agent asks your givens first, in one question (accounts and clouds you already pay for, what you or your team can maintain, budget per month, deadline, where the data must live), then shows 2–3 real options for each part your product has, in plain words, with its pick first: cost, speed, risk, how hard it is to leave, who maintains it. Parts that are hard to change later are asked one at a time; the easy ones as one list. After your yes the choice goes into PROJECT.md's Key Decisions, or the Foundation phase's CONTEXT.md.
- **The planning session asks first.** While a repo with no code has no roadmap yet, `gsdt-rules` tells the session: fill and approve the stack with you before REQUIREMENTS.md and the roadmap are written. `gsdt-init` ends with one line when the stack is still not approved: the Foundation phase asks first.
- **The Foundation phase starts with it: the flow step `stack`.** Only in the roadmap's "Foundation" phase, while the repo has no code and the phase has run nothing; after the requirements steps, before discuss (before the plan when discuss already ran). One text per state: write the stub, fill it with you, your yes, or what changed after your yes. Every other phase, a repo with code and a project that already ran its Foundation phase see nothing new. With `flow = strict` the guard refuses discuss, plan and execute of that phase while the step is open, and `gsdt-finish` refuses it; without, the finish warns.
- **`gsdt-doctor` warns with T093** when a new project (a roadmap, no code yet) has a stack that is not your choice yet (fix: `gsdt-start -p <N>` of the Foundation phase, `gsdt-flow-next <N>` in its worktree, or `gsdt-stack init` … `approve`), and in any repo when the choice changed after your yes. A warning: `--json` under `warnings`, on the repo's row in `gsdt-repos`, exit status unchanged.

## 0.19.0

- **A phase's requirements have their own command: `gsdt-reqs`.** `gsdt-domain` did two jobs under one name. Now `gsdt-reqs review [<N>]` runs the gap review of the requirements draft and `gsdt-reqs approve [<N>]` records the owner's yes. They work exactly as `gsdt-domain review` / `approve` did: the same flags (`--print-brief`, `--from <file>`, `--second`, `--reviewer`, `--no-second`, `--repo`), the same output, the same exit codes (3 with `reason=…` when the review does not count), and only in the phase's own worktree. `gsdt-flow-next`, the skills and every message now name `gsdt-reqs`.
- **`gsdt-domain` keeps the knowledge base**: `seed`, `status`, `sources`, `facts`, `skill`, `fold`, `resolve`. Its help is grouped by when you use it: once per project, look at it, care in the main checkout.
- **No alias.** `gsdt-domain review …` and `gsdt-domain approve …` do nothing and print one line with the new command and the same arguments, for example `gsdt-domain review moved: run  gsdt-reqs review 7` (on stderr, exit 64). An agent with an older skill text reads it and goes on.
- **Nothing in a phase's files changed.** The file names (`<P>-REQS-DRAFT.md`, `<P>-GAP-REVIEW.md`, `<P>-REQS-SHEET.md`, `<P>-SPEC-APPROVAL.md`, `<P>-SPEC.md`, `<P>-DOMAIN.md`), the step names and the `.gsd.conf` keys are the same, so a phase in work keeps going. The skill is still `gsdt-domain`. 27 commands.
- **`gsdt-init` asks for the ClickUp token when this machine has none.** Before, it wrote `tracker = clickup` and went on, and you found out later that tickets did not move. Now, when the tracker is ClickUp (picked at the question, passed with `--tracker`, or already in `.gsd.conf`) and `gsdt-tracker config` finds no token, `gsdt-init` says so in a terminal and runs `gsdt-tracker login` before the planning session: paste the token (typing is hidden), ClickUp checks it, and it is saved (mode 600). A refused token is asked again, three tries in all; Enter skips. Without a terminal (a script, `gsdt-doctor --fix`) nothing is asked. It never stops `gsdt-init` or changes its exit code. The end notice says what is true: `• tracker = clickup — gsdt-start then needs --ticket <id>` with a token, `• tracker = clickup but no ClickUp token on this machine — run: gsdt-tracker login` without one. The menu line now reads `2) clickup  ClickUp (asks for your token when this machine has none)`.
- **The knowledge base is filled without a command to remember.** `gsdt-init` asks a third question, next to the tracker and the screens: should the agent study the business before each phase? Yes is the default. Once the plan is ready, `gsdt-init` then runs `gsdt-domain seed` itself (one line first: `▶ next: the knowledge base …`). No writes `study = off`. `--study` / `--no-study` answer it in a script. Asked only in a terminal, for a project with no plan yet, while `.gsd.conf` has no `study` and the base has no knowledge base. A seed that cannot start says why, and `gsdt-init` prints `later: gsdt-domain seed`; it never changes `gsdt-init`'s exit code.
- **A clean seed lands itself.** `gsdt-domain seed` now passes `--finish` by default, like `gsdt-batch --finish`: when the knowledge base is committed, every line parses, nothing is uncommitted and no question is open, the session runs `gsdt-finish` as its last action. Otherwise it prints the `gsdt-finish` line and why. `--no-finish` keeps the old way; `--resume` carries the same choice.
- **The seed ends with a report: what the roadmap misses, what is wrong, what would make it better.** The seed holds `ROADMAP.md` and `REQUIREMENTS.md` against what it learned and lists, in three groups (Missing, Wrong, Better), at most about five items each, each with its source and what to do (`gsdt-start -n "…"`, the `gsdt-idea` skill, or the requirement to fix). It never edits the roadmap or the requirements. The report is the session's last message and a committed file, `.planning/domain/SEED-REPORT.md`, which is never read as facts. `gsdt-domain status` names it, and `gsdt-init` prints its path after the seed.
- **A repo with a roadmap and no knowledge base says so.** `gsdt-doctor` warns with T092 ("no knowledge base: phases skip the business steps (study, draft, review, approve, keep)"; fix: `gsdt-domain seed`, or `study = off` to never). It was a quiet note. It shows in `--json` under `warnings` and on the repo's row in `gsdt-repos`; the exit status is unchanged. A seed in flight is a note naming `gsdt-domain seed --resume`. `gsdt-start` prints the same as one line on stderr and never blocks; `gsdt-init` prints it at its end when it did not seed (`--no-launch`, no terminal).
- **A new project's planning session reads its source documents through a helper.** While the repo has no `ROADMAP.md`, `gsdt-rules` now tells the session: don't read the notes, decks, specs and call write-ups yourself. Start one helper that reads them all and writes one brief, `docs/BRIEF.md` (the scope, the decisions, the numbers and the open questions, each with where it came from), then read only the brief. For one more detail, search the source; never read a whole source again. Why: in one real session the documents, some read twice, took the context from 64k to 220k tokens in two prompts, and each one stays in the context to the end.

## 0.18.0

- **The user picks the look from three built style options.** The design-system step no longer starts with words. The agent builds one sample screen of the product (its main job, with real words) three times, in three clearly different styles, with `/gsd-sketch`. The user opens them and picks one, or names the parts to mix; a mix is built as a new option and shown again. `DESIGN.md` is then filled from the winner. The new `style:` line in `DESIGN.md` names the sketch folder (`style: existing <where>` for a look the project already has), and `gsdt-flow-next` says what is open: no style yet, a folder that is not there, fewer than three options, no winner, then the stub. A `DESIGN.md` from before this release (no `style:` line) is judged as before: a filled one never fails.
- **A style page, and check C11.** The design-system phase builds one page of the app that shows the whole design system (every color, the type scale, spacing, radius, shadows, and the base components in their states) and names it in `style_page:` of `DESIGN.md`. From then on `gsdt-ui check` holds the colors and fonts of every page against it, and of every step of a walked job too (a popup or an error shows colors the page did not have). A color or font that is not on the style page is a finding (C11), once per value per walk. It reads what is painted, in any color syntax: text colors, backgrounds that are not see-through, borders with a width, the first font of each stack. It does not read pictures, SVG, gradients, shadows, `::before`/`::after`, or hover and focus states. C11 can be waived by its color or font, with the user's yes. An empty `style_page:` or a style page that does not open is "not checked" (a failure with `ui_gates = strict`); a `DESIGN.md` with no `style_page:` line lists C11 as not run.
- **`gsdt-doctor` warns when a project with screens has no design system (T080).** Before, it was a quiet note, and only once a phase had screens. Now a project counts as having screens when a phase has them, when `ui_gates` is set to `warn` or `strict` (what `gsdt-init` writes when you say it has screens), or when the code uses a UI framework (React, Vue, Svelte, Angular, Next, Nuxt, Solid, Preact, Astro, React Native, Expo, Flutter). With the default `ui_gates = warn` it is a warning (⚠, in `--json` under `warnings`, shown on the repo's row in `gsdt-repos`; the exit status is unchanged); with `strict` it is a finding. The message says what is open, and the fix names the command: `gsdt-start -n "Design system"` in the main checkout (with `--ticket <id>` when a tracker is set), `gsdt-start -p <N>` when the roadmap already has a "Design system" phase that is not ticked, `gsdt-flow-next <N>` in a phase worktree.
- `gsdt-ui design` says what is open in the design system, and asks for `style_page:` when a filled `DESIGN.md` has it empty. The `gsdt-ux` skill has a new part, "style": how to make three options that really differ, what the style page holds, and what C11 reads.

## 0.17.0

- **A new project's roadmap starts with reserved phases.** Phases run side by side, each in its own worktree. Without a shared base, each one makes its own skeleton and its own styles, and they clash at the merge. So the roadmap of a new project now starts with "Foundation" (a repo with no code yet: the stack, the folder layout, the base data model, the tests, CI, the pre-merge check) and then "Design system" (a project with screens), before any feature phase. gsd-core still writes the roadmap: `gsdt-rules` tells the planning session what it starts with (only while the repo has no `ROADMAP.md`), and `gsdt-init` checks the roadmap when the session closes. A roadmap that starts with something else gets a warning with the words to tell the agent, not "plan ready".
- **`gsdt-init` asks whether the project has screens.** In a terminal, for a project with no plan yet, while `.gsd.conf` has no `ui_gates`. Yes writes `ui_gates = warn`, no writes `ui_gates = off`. `--ui` and `--no-ui` answer it in a script. Before, a backend project had to know about `--no-ui`.
- The rule "make the first phase Design system" now says "Design system is a phase of its own, before any phase with screens".

## 0.16.0

Claude as the business analyst the project does not have ([docs/plan-gsdt-domain.md](docs/plan-gsdt-domain.md)). Off until a project is seeded; nothing changes for a repo that never runs `gsdt-domain seed`.

- **A knowledge base per project.** `.planning/domain/` holds what the project knows about its field: `INDEX.md` first, one file per topic, `SOURCES.md` (where the truth lives: the code, a folder of reference screens, a law). Each fact is one line with its kind (`decision`, `rule`, `product`, `code`), its state (`confirmed`, `not-confirmed`, `disputed`, `replaced`), its source and its date. `gsdt-domain seed` fills it once, in its own batch worktree and session; you look once and land it with `gsdt-finish`.
- **Requirements before discuss.** In a seeded repo each phase now starts with four steps before `/gsd-discuss-phase`: **study** (the agent learns the field and writes `<P>-BRIEFING.md` with a level: light, targeted, full or skip), **draft** (it writes the requirements itself, `<P>-REQS-DRAFT.md`, in gsd-core's SPEC format, with its guesses marked and at most ten decisions only you can make), **gap review** (a second agent that did not write them checks them against a ten-line checklist: `gsdt-domain review <N>` runs Codex or Claude once, read-only; a `full` phase gets two reviewers) and **approve** (you read one sheet and answer in one line; `gsdt-domain approve <N>` turns the draft into `<P>-SPEC.md`, which discuss and the planner take as the locked requirements). Discuss then asks only what is left.
- **Keep what was learned.** After discuss, the **keep** step writes `<P>-DOMAIN.md`: the lasting facts the phase found, or `nothing: <why>`. `gsdt-finish` folds it into `.planning/domain/` after the phase is merged and pushed, in its own commit, so it never holds a landing back. Two phases that say different things about one fact: both lines become `disputed`, the finish says so, and `gsdt-domain resolve <key>` settles it with your answer.
- **The rules know it.** In a seeded repo `gsdt-rules` prints the new order (`ticket → study → requirements draft → gap review → requirements approval → discuss → keep → …`), names the requirements among your decisions, and tells every session to read `INDEX.md` before a product choice.
- **Enforced like the other steps.** With `flow = strict` the guard refuses `/gsd-discuss-phase` and `/gsd-plan-phase` while a draft waits for its review or your yes, and `gsdt-finish` refuses such a phase; without it the finish warns. An open keep step only warns.
- **Doctor, list and repos.** `study` is a `.gsd.conf` key (`off` = no steps). Doctor: T091 for disputed facts (a warning), notes for a big `INDEX.md`, lines that do not parse and phase files not folded yet, T040 for a merged phase whose requirements or keep step is open, and a `"domain"` field in `--json`. `gsdt-repos` adds "no knowledge base" or "N disputed" to a repo's row; `gsdt-list` adds a line for disputed facts.
- **Not changed for phases in work.** A phase whose discuss started before this release (or before the seed), a worktree branched before the seed, and a batch get no new step. `gsdt-start --no-flow` in a seeded repo says once that the flow would study first.
- **New command `gsdt-domain`, new skill `gsdt-domain`** (26 commands).

## 0.15.1

- **`gsdt-doctor` no longer flags backlog phases.** gsd-core writes a `/gsd-capture --backlog` idea as a `999.x` phase under `## Backlog`, with no checklist or Progress row on purpose. Doctor reported each one as T022 and T023. It now skips `999.x` for those two checks. The note "cross-references … must read 'phase-13'" now shows only next to a wrong-tick finding (T021), the one it explains.

## 0.15.0

Screens that are easy to use, not only good to look at ([docs/plan-ux.md](docs/plan-ux.md)).

- **The job comes before the screen.** In a phase with screens the `layout` step now starts with two things, agreed with you: who uses the screens (`user:` in `<P>-LAYOUT.md`) and the 1–3 jobs they come to do (`## Tasks`), one of them the way the main job most often goes wrong. Only then comes the sketch, and it is a sketch of the job: each variant is the whole job as a click-through, the variants differ in the steps, and you pick by trying them. The number of actions of the winner is written down as the job's `budget:`.
- **`gsdt-ui check` walks each job.** After the pages it does every step of every task in a real browser (`click:`, `fill:`, `select:`, `press:`, `see:`), at 375 and 1440 px, and takes a picture after each step. New checks: **C9** a step could not be done (nothing on the screen has that name, the result never showed), **C10** the job takes more actions than its budget. Neither can be waived. It also asks, for the look: "nothing changed on the page after this click", "two things have this name" and "the page took 2.4 s to answer" (over a second).
- **Screens behind a login can be checked.** A `## Sign in` section in the LAYOUT (a start page and steps) runs once, before the pages and the jobs. Write a secret as `{env:NAME}`: it is read from the environment and never written to a report. Phases no longer need `--skip "the tool has no login"`.
- **The look judges ease.** `<P>-UI-LOOK.md` gets a block per walked job with nine ease lines: E1 a first-time user finds each next action, E2 plain words, E3 every action shows a result, E4 errors say how to fix them, E5 asks only what is needed, E6 a way back at every step (cancel, undo), E7 mistakes are stopped before they happen, E8 the same thing has the same name and place everywhere, E9 a wait shows that something is happening (change them in DESIGN.md with `- E<n>:` lines). E1 is answered by a fresh helper that saw only the user, the job and the pictures, not by the agent that built the screen.
- **The sheet you approve shows the jobs first**: one strip of pictures per job, each step labelled, the action count against the budget, and a link to try it yourself.
- **New skill `gsdt-ux`.** The know-how behind the steps above (design, review), and an **audit** for screens you already have: say "this screen is hard to use" in any repo; it agrees the user and the jobs with you, walks them, and gives you the sheet and a fix list (small fixes for `gsdt-batch`, a changed flow as a phase).
- **Pick the pattern.** The skill has a guide for the choices that decide how a screen feels: in place, a popup, a side panel, its own page or steps; a checkbox, buttons, a dropdown or a search; a table or cards; pages or "load more"; tabs or sections; undo or a confirm; where a result, an error and a wait are shown. The sketch step settles these first and sketches only what stays open; the look and the audit name a job that sits in the wrong pattern.
- **`gsdt-ui walk <file.md>`.** The same walker without a phase, for the audit: it writes the pictures, the sheet and `UX-WALK.md` into a temp folder (`--out <dir>`), never into the repo.
- **Interaction capture on by default.** `gsdt-start` turns on gsd-core's `workflow.ui_interaction_capture` when a project has not set it: `/gsd-ui-review` then also looks at the screens after clicks. It needs Chrome; without one gsd-core says so and reviews as before.
- **`gsdt-board` names every session.** The page shows each session by its name, also the ones that are working and the ones outside a phase (a planning session in the main checkout, side work). A hidden tab reads nothing. `gsdt-list` reports a ROADMAP as unreadable only when it is.
- **For a phase already in work:** one that is past its UI-SPEC is not asked for the user or the jobs. Its next `gsdt-ui check` lists "no job was walked" under Not checked (a failure only with `ui_gates = strict`; `tasks: none <reason>` in the LAYOUT settles it, with your yes). A LAYOUT with `sketch: skip` is not asked at all.

## 0.14.0

- **`gsdt-batch` now runs on Opus, not Sonnet.** On Sonnet the batch session handled a failing item badly: it is the one that fixes what goes wrong mid-batch. `gsdt-batch` now starts `claude --model opus`; `--model sonnet` still gives the old, cheaper run. The `gsdt-batch-sonnet` mod is gone.
- **New screens are tried before you are asked about them.** In a phase with screens, `gsdt-flow-next` now runs `ui-check` and `ui-look` (the machine opens the pages, the agent looks at every picture) before `verify-work`, not after the code review. The sheet for your yes (`ui-approve`) still comes after the code review. With `ui_gates = strict` the guard refuses `/gsd-verify-work` until the check and the look are done. The `verify-work` step says: start the app, try every item yourself, ask the user only what you could not check.
- **Deep verify on by default.** `gsdt-start` turns on gsd-core's `workflow.deep_verify` when a project has not set it (like `tdd_mode`): before `/gsd-verify-work` asks you anything, an agent clicks through the new screens in a browser and hands you only what it could not check. It needs a Playwright MCP server for Claude; `gsdt-doctor` says when deep verify is off, or on with no such server.
- **New rule: try it before you show it.** `gsdt-rules` tells every session (a phase, a quick task, a batch, plain chat) never to show the user a new or changed screen, or ask them to test one, before it has opened it in a headless browser and used its main path itself.
- **`gsdt-board`: every repo on one page.** Run `gsdt-board` and your browser opens a page with one card per GSD repo on this machine: how many phases are done, the phases in work with their next step, phases that ran but are not marked done, and on top the Claude sessions waiting on you. Every session is shown by its name, also the ones that are working and the ones outside a phase (a planning session in the main checkout, side work). It refreshes itself every 15 seconds while its tab is in view (a hidden tab reads nothing) and changes nothing. It shows the repos `gsdt-repos` knows, plus any folder you give it. Served on 127.0.0.1 only; Ctrl-C stops it. `--json` prints the same once.
- **`gsdt-list --json`.** The table's facts for a program: each phase with its plans, stage, branch, worktree, next step and sessions, the batches, the other sessions and the todos. The board is built on it.

## 0.13.6

- **`gsdt-list` shows what is in flight.** Under the table, one line per open phase worktree: its next step (the same answer `gsdt-flow-next` gives) and the Claude session working in it. `◆` = it is your turn there (the session stopped or asks you something), `▶` = it is working, `·` = no session seen. Below a session that waits: the question it stopped on, or its last line. Sessions in the main checkout or in another worktree of the repo are listed under "other sessions". `gsdt-repos` adds "N session(s) waiting on you" to a repo's line.
- **How it knows.** `gsdt-setup` registers three more Claude user hooks (`UserPromptSubmit`, `Stop`, `SessionEnd`) on `gsdt-notify --hook`. Each keeps one small note per session in `~/.config/gsd/sessions/`, on this machine only, never in a repo, and only for set-up repos. A session that ended or died is dropped. `GSD_NOTIFY=off` still mutes the desktop notification; the notes are kept. Run `gsdt-update` (or `gsdt-setup`) to get the hooks; a session shows from its next turn after that. Claude only: Codex sessions are not seen.

## 0.13.5

- **A clean batch can land by itself.** `gsdt-batch --finish "<list or brief>"`, or `batch_finish = auto` in `.gsd.conf` for every batch in that repo (`--no-finish` = not this time). The batch session then runs `gsdt-finish <batch-branch>` as its last action, but only when the batch is clean: every build item was built and committed, none failed or was left for review, the helper skipped no check the brief asked for, no question is still open, and the tree is clean. Anything else and it says why and prints the `gsdt-finish` line, as before. `gsdt-finish` still runs the tests first and never pushes when they fail; a finish that stops is shown and left to you. Without the flag nothing changes: the batch never lands itself. `gsdt-doctor` knows the key (another value is T018).

## 0.13.4

- **Gemini can review your plans.** Set `review_provider = agy` in `.gsd.conf`. The plan review step in `gsdt-flow-next` then runs `/gsd-review --phase <N> --agy`: gsd-core's Antigravity reviewer (the `agy` CLI, Gemini models), from a Claude or Codex session. The review gate reads its `## Antigravity Review` section. `agy` is a reviewer only; it is not a provider you can start a session with.
- **`gsdt-list --milestones` shows the current milestone too.** It is the last row, marked `current`, with its phase count (from STATE.md's `milestone:`). `gsdt-list --milestone <current version>` shows the usual table.

## 0.13.3

- **See old milestones in `gsdt-list`.** Once `/gsd-complete-milestone` archives a milestone, its phases leave the list. `gsdt-list --milestones` now lists the archived ones (version, name, phases, shipped date), and `gsdt-list --milestone v1.0` shows that milestone's phase table.

## 0.13.2

- **A warning when the planning files get too big.** GSD reads `.planning/ROADMAP.md`, `STATE.md`, `REQUIREMENTS.md` and `PROJECT.md` at nearly every step, so a big one costs tokens in every session. Over 64 KiB (about 16k tokens), `gsdt-start` and `gsdt-flow-next` now print a warning, and `gsdt-doctor` shows it as T028. The fix: archive what has shipped with `/gsd-complete-milestone`. A milestone can end at any phase: put a `## vX.Y <name>` heading above its first phase in ROADMAP.md. In `.gsd.conf`, `planning_max_kib = <KiB>` moves the limit, `planning_size = strict` makes `gsdt-start` refuse a new phase until the files are small again, and `planning_size = off` turns it off.
- **Merging a phase no longer undoes a milestone you closed.** When the base branch said `milestone: v1.1` and an older phase branch still said `v1.0`, the merge kept `v1.0`, and the next `gsdt-start` was refused. The planning merge driver now keeps the side that changed a STATE.md line, as git would.

## 0.13.1

- **`gsdt-finish` now always deletes the worktree and the branch once the merge is pushed.** When something was still running in the worktree (a dev server, a watcher), `git worktree remove` could fail with "Directory not empty", and the finish stopped there and left both behind. Now the finish deletes the folder itself (it tries several times), makes git forget the worktree, then deletes the branch. If the folder still will not go, it says so and prints the commands to finish the cleanup.

## 0.13.0

- **New skill `gsdt-idea`: the step before `gsdt-start`.** Give it an idea in plain words, a ticket id or a ticket URL: `/gsdt-idea <…>` (Codex: `$gsdt-idea`). It checks whether a phase or ticket already covers it, asks the few questions that are still open, and proposes one outcome: drop it, keep it for later, a small job, one phase, or several. Only after your yes it creates the ticket (or completes a thin one, never removing text someone else wrote) and prints the `gsdt-start` line for you to run. It claims no phase and writes nothing to the repo. Run `gsdt-update` (or `gsdt-setup`) to get the skill.
- **The phase flow now reads the saved ticket before discuss.** `<P>-TICKET.md` was saved but nothing told discuss to open it.
- **`gsdt-tracker`: a default place for new tickets.** `tracker_list` in `.gsd.conf`, `git config gsdt-tracker.list <id>` or `GSD_TRACKER_LIST`; `gsdt-tracker config` prints it as `list=`.

- **`gsdt-batch` no longer waits for your OK on the sorted list.** It shows the list and goes on. Stop the session if the list is wrong. Want the old pause? Add `--confirm`: `gsdt-batch --confirm "…"`.

## 0.12.3

- **`gsdt-batch --advisor <model>`** (Claude only, experimental). The batch session still runs on Sonnet, but it can ask a stronger model for advice at hard spots: `gsdt-batch --advisor opus "…"` starts `claude --model sonnet --advisor opus`. Off unless you pass it. The advisor must rank at or above the session's model; a bad name stops before anything is made. Codex and custom refuse it.

## 0.12.2

- **Decisions and deferred work no longer get lost.** A batch that leaves an item for later ("own phase", "not this round") or an owner call now files it before it lands: a phase-sized item becomes a ROADMAP backlog phase (`/gsd-capture --backlog`, 999.x), a small one a todo, the owner calls one todo, each with the decided rule copied word for word. The rules every session loads (`gsdt-rules`) now say: a decision goes in `PROJECT.md` "Key Decisions", deferred work in `/gsd-capture`, never only in chat or in notes outside the repo.
- `gsdt-list` and `gsdt-doctor` show how many todos wait in `.planning/todos/pending` (and how many open checkboxes they hold), so they stop hiding.

## 0.12.1

- **Worktrees get the env files migrations and tests need.** `gsdt-start` now copies gitignored `.env` and `.env.<x>` files from the main checkout, in any folder, when every part of the name is `local`, `dev`, `develop`, `development`, `e2e` or `test` (before, only `.env.local`). Production, staging and any other name are never copied; `gsdt-start` lists what it left out. `copy_files` in `.gsd.conf` adds files (`config/*.yml`) or turns env copying off (`none`). `gsdt-start -p <N> --no-launch` on an existing worktree fills in what it lacks and never overwrites, and `gsdt-doctor` warns (T035) when a worktree lacks one.

## 0.12.0

- **A launched Claude session now has a name and Remote Control.** `gsdt-start`, `gsdt-init` and `gsdt-batch` run `claude --name <prefix>-<N>-<slug> --remote-control <name>`, so there is no `/rename` and no `/rc` to type. The prefix is `session_prefix` in `.gsd.conf`, else the repo folder's name. `session_name = off` or `remote_control = off` turns each off.
- **New: `gsdt-notify`.** A desktop notification when a Claude session in a set-up repo waits for you (a question, a permission prompt, a minute idle). `gsdt-setup` adds it as a user hook; `GSD_NOTIFY=off` turns it off. macOS and Linux.
- **Start a phase from its ticket alone.** `gsdt-start --ticket <id or URL>` names the new phase after the ticket's title, so there is no `-n "description"` to write. The title is read before anything is claimed. `-n` beside it still names the phase yourself.
- **Shorter questions.** The rules every session loads (`gsdt-rules`) and the flow skill now say how to ask you: one question at a time in plain words, at most three options, the recommended one first, and what each choice changes.
- `gsdt-doctor` no longer reports `compact_at` as an unknown `.gsd.conf` key (T017).

## 0.11.6

- **`/gsd-verify-work <N>` now runs in the main checkout for a phase that is already merged.** That is what `gsdt-doctor` (T027) tells you to run, but the guard blocked it as feature work. It is allowed only when phase N has no branch left, every plan ran and its ROADMAP row is not ticked; every other phase command stays blocked on the base branch.

- **Unticked phases (T027) are now one warning line, not one finding per phase.** `gsdt-doctor` shows `⚠ Phases 16, 17, … are merged and every plan ran, but their ROADMAP checklist rows are not ticked`, and its exit status stays 0. `--json` lists it under a new `warnings` key. `gsdt-repos` marks such a repo ⚠ (`1 warning: T027`) and counts it apart from repos with findings.

## 0.11.4

- **`gsdt-doctor`: the size note for a big `STATE.md`, `REQUIREMENTS.md` or `PROJECT.md` no longer says it keeps ROADMAP.md short.** It now says /gsd-complete-milestone keeps this file short.

## 0.11.3

- **A `.gsd.conf` with only tracker settings no longer counts as a GSD repo.**
  `gsdt-tracker` reads the `tracker*` keys, so a repo can keep one for tickets
  alone. Such a repo is now left out of `gsdt-repos`, gets no toolkit rules in
  its Claude sessions (`gsdt-rules --hook`), and the user-level guard applies
  only rule 0 there. A repo counts as set up when it has
  `.gsd/INSTRUCTIONS.md`, the finish shim, or any other `.gsd.conf` key.

## 0.11.2

- **`gsdt-repos`** (= `gsdt-doctor --all [<folder>...]`): one line per GSD repo,
  `ok` or its finding codes, instead of a doctor run in each. It reads the repos
  from `~/.config/gsd/repos`, which `gsdt-init`, `gsdt-bootstrap-repo`,
  `gsdt-start` and `gsdt-finish` now add to, plus the repos found under each
  folder given (`gsdt-repos ~/projects` the first time). Read-only, like doctor:
  it never writes that list; no `--fix`; `--json`.
- **Unverified phases show up before they pile up.** `gsdt-list` shows STAGE
  `verify` (not `done`) while every plan ran but the ROADMAP checklist row is not
  ticked; `done` once `/gsd-verify-work` ticks it. `gsdt-finish` warns before it
  merges such a phase (naming the VERIFICATION and UAT status) and repeats one
  line at the end. A warning only: it never blocks.
- `gsdt-finish`: when `gsdt-planning-repair` is not on PATH (after a Node version
  switch, say), the `.planning` repair runs from the package itself instead of
  being skipped; if it cannot run, the finish stops before pushing.
- `gsdt-flow-next` works from a subfolder of a phase worktree, and finds a
  zero-padded phase folder (`02.1-…` for phase `2.1`) as the guard does.
- BLOCKED messages name `/gsdt-flow`, not `/gsd-flow` (which does not exist).
- `gsdt-doctor --fix`: when the fixes changed only git-ignored files (for example
  `worktree.baseRef` in `.claude/settings.local.json`), it says "Nothing to
  commit" instead of an empty "Changed files" list.

## 0.11.1

**Windows fixes** (found once every test ran on Windows):

- `gsdt-finish` removed the worktree from inside it, and Windows said
  "Permission denied". It now steps out first.
- Scripts run through Git's `sh` (shims, custom trackers) got their arguments
  mangled: a `'` ate the rest, a newline split one. Arguments are now quoted.
- `gsdt-update` ran Windows' own `curl.exe` instead of the one on PATH.
- doctor T002 misread npm's `.cmd` wrappers; T008 never saw a stale `C:/…`
  hook path; `gsdt-setup` split PATH on `:`; the UI app probe wrote to
  `/dev/null`; `wtdir`, paths under a root, and UI folder names came out wrong
  with `\` paths. A merged UI review was missed from the main checkout.
- `HOME` unset (cmd, PowerShell) now falls back to `USERPROFILE`.

**Tests:** every suite is `node:test` and runs on Linux, macOS and Windows
(the bash suites and the old bash/python/perl code are gone). CI runs them in
shards and stops a shard after 15 failures.

**gsdt-migrate fixes** (found migrating a real repo):

- One `--apply` is enough with a pre-merge script: the old paths inside the
  renamed `scripts/gsdt-premerge-check.sh` are now fixed in the same run (git
  grep skipped it: the old file is gone and the new one is not tracked yet).
  `--check` (and doctor T090) now see such a file too; before, they said
  "clean" while old paths were left in it.
- A step's heading (`repo hook:`, `instruction blocks:`, `this clone
  (.git/config):`, …) is printed only when something is under it.
- "then each teammate: …" is printed only when HEAD has a commit by someone
  else.

**gsdt-doctor:** its title says `gsdt-doctor` (it said `gsd-doctor`), and a
note says when the toolkit is installed in a Node version manager's folder
(nvm, fnm, Volta): switching Node versions leaves the commands and the Claude
hooks behind.

**y/N prompts wait for the answer again.** `gsdt-doctor --fix` printed "Run
these? [y/N] Nothing changed." at once in a real terminal: Node had made the
terminal's input non-blocking and the read's EAGAIN was taken as "no". One
reader (`readStdinLine`) now waits and retries, for doctor, migrate and init.

- **`gsdt-list` shows a ticked phase with no plan files as `done`.** A phase
  done outside GSD (a pre-GSD baseline, work done by hand) has no
  `.planning/phases/<N>-*` folder, so it showed `—` even when ROADMAP ticks it
  `- [x]`.
- **New doctor finding T027: merged but never marked complete.** A phase whose
  plans all have a SUMMARY, with no `phase-N-*` branch left, whose ROADMAP
  checklist row is still `- [ ]`. gsd-core ticks the row (and moves STATE.md
  on) only when `/gsd-verify-work` sees verification `passed`, so a phase
  landed with `human_needed` stayed "not done" in ROADMAP, STATE.md,
  `gsdt-list` and the T040 flow report. The fix it names: `/gsd-verify-work N`
  once the open checks are done, or tick the row by hand. `gsdt-finish` prints
  it after the merge with the other roadmap bookkeeping lines. Nothing is
  ticked for you.
- **The planning merge driver and `gsdt-planning-repair` catch a Progress row
  left below a `### Phase N` section.** gsd-core's `phase.add` appends the new
  phase's section after the Progress table; a merge could then leave a second
  row for an older phase under it, which the dedupe never saw (it stopped at
  the `###` heading), so `--check` said "consistent". Up to the next `#` /
  `##` heading, a phase row with the table's column count is now the table's
  row (best content kept, in the table's place). Rows are also ranked by the
  header's Plans and Status columns, so a table with a Milestone column keeps
  the right copy.
- **`gsdt-doctor` prints only what matters by default.** The passed checks are
  now one line (`✔ 30 checks passed (--verbose to list them)`); findings,
  newer-version lines and notes that point at something to do in this repo (an
  oversized `ROADMAP.md`, a branch whose upstream is gone, …) still show.
  Optional tips and plain information (the Playwright / Impeccable / shadcn
  tips, the toolkit-checkout and Claude `/doctor` pointers, …) moved to
  `--verbose`, which prints the full report as before. `--quiet` / `-q` is still
  accepted and does nothing (it is the default now). `--json` is unchanged
  (`notes` still lists everything), except that `safe` can now hold `prune`.
- **`gsdt-doctor --fix` also runs `git worktree prune`** for W027 ("N
  worktree(s) recorded but missing on disk"). It only removes git's records
  whose folder is already gone. It is shown first and asked (y/N) like the
  other safe fixes.

## 0.11.0

**Breaking: the toolkit is now TypeScript on Node.js 24 or newer, installed
from npm.** Commands, flags, output, exit codes, `.gsd.conf`, the shims and the
generated instruction blocks are the same, so repos need no change (see below).

- **Install:** `curl -fsSL …/install.sh | bash` (bash, curl, Node 24+, npm; also
  Git Bash): it downloads the release's `gsd-toolkit-X.Y.Z.tgz`, checks it against
  `SHA256SUMS`, runs `npm install -g` on it and then `gsdt-setup`. Without bash:
  `npm i -g <release .tgz URL>` then `gsdt-setup`. `gsdt-setup
  [--agent claude|codex]... [--all-agents] [--no-core] [--no-user-hook]` is new:
  it installs the skills and the two Claude user hooks, installs gsd-core where
  an agent has none, and removes a 0.10.x install from `~/.local/bin` and
  `~/.local/share/gsd-toolkit`. There is no `postinstall` script. 22 commands.
- **`gsdt-update`** downloads the latest release's `.tgz` from GitHub (checked
  against `SHA256SUMS`), runs `npm install -g` on it and the new version's
  `gsdt-setup`, then updates gsd-core. The update notice reads the GitHub
  release too; the npm registry is never asked.
- **The release carries both files:** `gsd-toolkit-X.Y.Z.tgz` (`npm pack`) and
  `gsd-toolkit-X.Y.Z.tar.gz`; `SHA256SUMS` lists both. `release.yml` refuses a
  `package.json` version that differs from `VERSION`; `tools/release.sh` writes
  both.
- **0.10.x moves with its own updater:** `gsdt-update` (or the old `install.sh`)
  downloads the `.tar.gz`; its `lib/install.sh` is a bridge that hands over to
  `install.sh` (npm install + `gsdt-setup`, which removes the 0.10.x install).
  Nothing is removed before the npm package is installed.
- **Windows without WSL.** Git for Windows is required: its `sh` runs the
  shims, hooks, merge driver and the pre-merge script. The pre-merge script
  needs no exec bit there (doctor T019 and `--fix` skip the exec-bit check).
  `git config --global core.longpaths true` is recommended. CI runs the new
  `tests/os/` suite (the real npm package) on Windows, macOS and Linux.
- **No Python, Perl or `jq` needed.** All of that is TypeScript now. `jq` is
  optional (merging the repo hook into `.claude/settings.json`); `curl` is used
  only by the ClickUp tracker.
- **`gsdt-migrate --apply` offers to commit** the repo files it changed: it
  lists them, then asks `Commit these N files? [y/N]` in a terminal.
  `--commit` answers yes. It commits only those files, not when one already had
  uncommitted edits or when the checkout is off the base branch, and never
  pushes.
- **Fixes found while porting** (old bash and Python bugs):
  - A signal (Ctrl-C, TERM) now stops a command that holds the lock;
    `gsdt-finish` used to carry on to merge and push.
  - `gsdt-start` losing a claim race resets with `--keep`; it used to
    discard uncommitted work in the main checkout.
  - `gsdt-codex-wait`: an old usage-limit line in a log that was written to
    since no longer makes any later failure look like a limit.
  - `gsdt-doctor --json` escapes control characters (it could print invalid
    JSON).
  - `gsdt-wt-finish`: an untracked file in `.planning/` no longer strands the
    merge.
  - `gsdt-start -p 08` works (bash read it as octal and died after making the
    worktree); `gsdt-derive-port` reads a base with leading zeros as decimal.
  - `gsdt-init` / `gsdt-bootstrap-repo`: a `.gsd.conf` without a final newline
    no longer gets the new key glued to its last line; the mode of
    `settings.json` is kept after the hook merge.
  - `gsdt-wt-new` and `gsdt-wt-finish` outside a repo print the error, not
    silence.
  - The guard parses the Claude hook JSON natively, with the old `jq`
    semantics (no `jq`, no Python).
- **Dropped:** the machine-level legacy forms of old installs: the
  `gsd-worktrees` install paths and tarball name, the `gsdw-*` skills, the
  pre-0.10 `gsd-*` command names on the machine. A repo must be T090-clean
  first (run `gsdt-migrate --apply`, best on 0.10.x). The config legacy
  (`provider`, `agent_command`, `--agent`, `GSD_AGENT`) is still read.
- **The 0.10.x line is frozen** (only data-loss fixes); its install is still
  `install.sh`.

**Moving from 0.10.x:** on each machine, run `gsdt-update`.
It installs the npm package and removes the old `~/.local/bin` links and `~/.local/share/gsd-toolkit`,
rewrites the user hooks to the npm path and re-installs the skills. In each
repo, nothing, when `gsdt-doctor` shows no T090; otherwise `gsdt-migrate
--apply` first. See [docs/migration.md](docs/migration.md#100-npm-package-nodejs-24-windows).

## 0.10.0

**Breaking: the commands are now `gsdt-*`.** Upgrade in this order:

1. Everyone: `gsd-update` (the old name, one last time).
2. In each repo's main checkout: `gsdt-migrate` (dry run), then
   `gsdt-migrate --apply`, then commit.
3. Each teammate, after pulling that commit: `gsdt-migrate --apply` in their
   clone (merge driver, tracker settings and post-merge hook live in `.git/`).

- **Every command is renamed `gsd-*` → `gsdt-*`** (`gsdt-start`,
  `gsdt-finish`, `gsdt-list`, `gsdt-doctor`, `gsdt-update`, … all 20).
  `gsd-*` is gsd-core's prefix: `gsd-update` was also its `/gsd-update` skill.
  No aliases. The shims are `scripts/gsdt-*.sh`, the pre-merge script
  `scripts/gsdt-premerge-check.sh`, the tracker's git section `gsdt-tracker`.
- **New `gsdt-migrate`** moves a repo set up before 0.10.0: shims, your
  pre-merge script, exact path references (`package.json`, CI, …), the repo
  hook, the marked instruction blocks, and this clone's merge driver, tracker
  section and post-merge hook. Dry run by default; never commits; never
  rewrites free text (it lists it). See docs/migration.md.
- `gsdt-start`, `gsdt-finish`, `gsdt-flow-next` and `gsdt-init` refuse an
  unmigrated repo and name the fix. New doctor finding **T090**
  (`gsdt-doctor --fix` runs the migration).
- The install removes the old `gsd-*` links and replaces the old Claude user
  hooks in place (one entry each, new path), then says to migrate.
- Not renamed: the merge driver key `gsd-planning` (open worktrees still
  merge), `.gsd.conf`, `.gsd/`, `GSD_*`, `~/.config/gsd/`.

## 0.9.0

- **The workflow rules come from the installed toolkit.** A new command,
  `gsd-rules`, prints them (with the repo's values; the screens paragraph
  unless `ui_gates = off`). `.gsd/INSTRUCTIONS.md` becomes small: the repo's
  providers, base and worktree dir, a core that holds without the toolkit,
  and "run `gsd-rules`". A rule change now reaches every repo through
  `gsd-update`, with no `gsd-init` there and no T016. Changing `ui_gates` in
  `.gsd.conf` no longer raises T016 either (`gsd-rules` reads it live).
- **Claude loads them by itself:** the installer adds a user-level
  `SessionStart` hook (`gsd-rules --hook`) next to the guard's. It runs on
  startup, resume, `/clear` and compaction, and prints nothing outside a repo
  with `.gsd.conf`. `--no-user-hook` leaves it out too. Codex and custom run
  `gsd-rules` from the `AGENTS.md` line.
- **Old repos keep working** (their copy of the rules is complete). Doctor
  reports T016 one last time; `gsd-init --no-launch` converts them.
- **`install.sh` retries a download** (`curl --retry 3`) when GitHub answers
  500/502/503 for a moment, instead of failing `gsd-update`.
- **New doctor finding T062:** Claude is configured but its sessions cannot
  load the rules (`gsd-rules` not on PATH, or no hook). A note after
  `--no-user-hook`.

## 0.8.3

- **`gsd-batch` runs the batch in its own worktree.** It makes a
  `batch-<date>-<slug>` branch + worktree off the base branch (slug from the
  list's first words, the `--file` name, or `--name`), then starts the
  session there. The batch's commits land on that branch, not on the base
  branch. Land it with `gsd-finish batch-…` (or `--pr`): tests → merge →
  push → cleanup, like a phase, minus the per-phase gates. `/gsdt-batch` in
  the main checkout stops and prints the `gsd-batch` command. It needs
  `.planning/` committed: without it gsd-core would run the batch in the
  main checkout. `gsd-list` lists batch branches; `gsd-doctor` checks
  `worktree.baseRef` in batch worktrees (T034) and reports a batch branch
  whose worktree is gone (W017).
- **New `gsdt-batch` skill and `gsd-batch` command: several quick tasks,
  fewer tokens.** Use them instead of `/gsd-quick-batch`: give them the same task
  list, or any brief in your own words ("Read FIX-BRIEF-7.md, validate each
  item, fix the real ones, recommend the owner calls"). For a brief, one Opus
  helper does the checks first and splits it into items to build, to only
  recommend, and to drop, outside the main session. For a list, one Sonnet helper first finds each item's likely files and test, so
  the Opus planners search less. Tiny items go to `gsd-fast` instead of a
  planner. `gsd-batch` starts it in a fresh session, on Sonnet with Claude
  (the planners keep their own model). It shows you the sorted list and waits
  for your OK, and ends with `gsd-batch-report`.
- **The generated `.gsd/INSTRUCTIONS.md` points at `/gsdt-batch`.** Doctor
  reports T016 in each repo until you run `gsd-init --no-launch` (or
  `gsd-doctor --fix`).
- **A Claude Code mod, `mods/gsdt-batch-sonnet`** (not installed yet): while
  `/gsdt-batch` runs in an open session, that session's requests go to
  Sonnet; subagents keep theirs. Try it with
  `claude --plugin-dir mods/gsdt-batch-sonnet`.
- **New `gsd-batch-report`: what a quick-task batch costs.** It reads Claude
  Code's transcripts (no tokens) and counts one `/gsd-quick-batch` or
  `/gsdt-batch` run from its start to its end, not the whole session: the
  main session's turns, every helper it spawned, and theirs. Per role (agent
  type × model): agents, turns, Bash calls per helper, input split into
  fresh / cache write / cache read, output. Per item too, next to last
  week's numbers or a report you saved with `--json` (`--baseline`).
  `--last N`, `--days N`, `--session <id>`. Codex: not supported yet.
- **`gsd-doctor` and `gsdt-doctor` no longer suggest hiding gsd-core skill
  groups.** It saves only a few hundred tokens. The groups stay in `--json`
  (`context.agents[].hideable`); `gsdt-doctor` hides them only if you ask.
- **`gsdt-doctor` runs Claude's own checks.** With Claude it runs
  `claude -p "/skill-doctor"` and `claude -p "/context"` (free) and sums them
  up. At the end it asks to run `claude -p "/doctor"`; on a yes, `/doctor`
  applies its fixes.

## 0.8.2

- **`gsd-doctor` shows what GSD adds to your context.** A new "context"
  section: what gsd-core's skill and agent descriptions cost in every
  session, the gsd-core skill groups the phase flow never runs (hide them
  with `/gsd-surface disable <group>`), and GSD files over 32 KiB
  (`ROADMAP.md`, `STATE.md`, …). Notes only — never a finding. `--json` has
  it under `context`, and the safe fixes under `safe`.
- **T009 checks skills, not the profile name.** A skill set trimmed with
  `/gsd-surface` is fine as long as the skills the phase flow runs are there.
- **New skill `gsdt-doctor`**: runs `gsd-doctor` and fixes what it finds,
  one item at a time, after you say yes.

## 0.8.1

- **`gsd-clickup` is removed.** Use `gsd-tracker` (it does everything
  `gsd-clickup` did; `--tracker clickup` forces ClickUp). `gsd-update` removes
  the old `gsd-clickup` from your PATH. ClickUp's options are now in
  `gsd-tracker --help`.

## 0.8.0

- **gsd-worktrees is now gsd-toolkit**, at
  [malyeg/gsd-toolkit](https://github.com/malyeg/gsd-toolkit). The old repo is
  archived; its releases stay downloadable.
- **The skills are renamed**: `gsdw-flow` → `gsdt-flow`, `gsdw-worktrees` →
  `gsdt-worktrees`, `gsdw-tracker` → `gsdt-tracker`. `gsd-start` opens
  `/gsdt-flow`. The guard still knows `/gsdw-flow`, for a session started
  before the update.
- **Nothing else you type changes**: the `gsd-*` commands, `.gsd.conf`,
  `.gsd/`, `GSD_*` variables and `git config gsd-tracker.*` stay.
- **How to move** (from 0.7.0 or older):
  1. `gsd-update` — gets 0.7.1, the bridge release of gsd-worktrees.
  2. `gsd-update` again — gets 0.8.0 from the new repo. It removes the
     `gsdw-*` skills and `~/.local/share/gsd-worktrees/` (the runtime is now
     `~/.local/share/gsd-toolkit/`).
  3. In each project: `gsd-init --no-launch`, then commit. It rewrites the
     marked blocks in `.gsd/INSTRUCTIONS.md`, `CLAUDE.md` and `AGENTS.md` in
     place; `gsd-doctor` reports them as out of date (T016) until then.
- `install.sh` reads both tarball names, so `--version` can still install a
  gsd-worktrees release (with `GSD_UPDATE_REPO=arconme/gsd-worktrees`).

## 0.7.0

- **`gsd-tracker` is standalone and works in any folder.** It no longer uses
  GSD's code; GSD runs it as a command. In a repo with no `.gsd.conf` it uses
  ClickUp instead of `none` (`GSD_TRACKER=none` turns it off); GSD itself still
  counts only a tracker that is set, so nothing changes for GSD repos.
- **Its settings can live in git config.** `gsd-tracker.tracker`, `.profile`,
  `.command`, `.statusStart`, `.statusFinish` in `.git/config` (per clone,
  never committed) sit between the environment and `.gsd.conf`, which still
  works. `gsd-tracker config` shows the settings in use and where each came from.
- **`gsd-tracker login` works anywhere** — plain repos, phase worktrees, or no
  repo at all (`login <name>` then only saves the token). It sets
  `git config gsd-tracker.profile` and no longer edits or commits `.gsd.conf`.
  When the profile already has a saved token, it asks: use it, or replace it.
- `gsd-tracker <unknown command>` with the tracker `none` now says so, and how
  to set one.

## 0.6.3

- **A real review is no longer rejected as empty.** A review counted as empty
  when the reviewer wrote its own `##` sections (such as the `## <plan-id>`
  ones the gsd-core template asks for) or a `---` line inside its output. Empty
  and failed reviews are still rejected.
- **Open a rejected review before deleting it.** A rerun costs a full review, so
  `gsd-flow-next` now says to open a rejected file of more than 40 lines first,
  and the guard says to open it.
- **For maintainers: a push to `main` that changes `VERSION` is a release.** It
  checks, tests, tags and publishes; no tag to push by hand. See
  `docs/releases.md`.

## 0.6.2

- **`gsd-update` updates gsd-core too.** After the toolkit, it brings GSD
  itself to npm's latest for each agent you installed (full skill profile);
  an agent without it gets it. `gsd-update --check` shows both versions;
  `--no-core` leaves gsd-core alone. The update notice and `gsd-doctor` now
  say `gsd-update` for a newer gsd-core too.
- **No more old-GSD special cases.** The toolkit no longer looks for the old
  `get-shit-done-cc` (`gsd-sdk`): install no longer skips gsd-core when it
  finds it, and doctor, `gsd-start` and the update notice no longer name it.
  Without gsd-core you get the plain "gsd-core not found" with the install
  command.

- **`gsd-tracker login` runs in the main checkout only.** In a phase
  worktree it refuses before asking for the token, and names the main
  checkout: it edits and commits that checkout's `.gsd.conf`, not the folder
  you are in. It now edits `.gsd.conf` under the checkout lock, so it waits
  for a running `gsd-start` or `gsd-finish` instead of changing the file under
  them. The commit question comes first, so they never wait on your answer.

- **`gsd-tracker login` hides the token from the first key.** The prompt
  showed before typing was hidden, so a token pasted at once could be
  echoed on screen. Now typing is hidden before the prompt shows.

- **`gsd-sync` is removed.** It had little left to do: pull the toolkit
  checkout (use `git pull`) and check a repo's shims (`gsd-doctor` T010 does
  that). What you do: nothing; the next `gsd-update` removes the command.
  `gsd-doctor` now notes when your commands run from a git checkout, with
  the line that moves them to a release.

- **`gsd-tracker login`: a ClickUp token for one repo in one step.** It asks
  for the token (hidden), tests it, saves it to
  `~/.config/gsd/clickup-<profile>.env` (mode 600, outside the repo) and sets
  `tracker_profile` in `.gsd.conf`. The profile defaults to the repo folder's
  name. A token ClickUp refuses is never saved. When the token was typed, it
  offers to commit `.gsd.conf` (that file only, never pushed). `gsd-doctor`
  T073 now names it.

- **One installer: `install.sh`.** `get.sh` is gone; the curl line is now
  `curl -fsSL https://raw.githubusercontent.com/arconme/gsd-worktrees/main/install.sh | bash`.
  `./install.sh` in a git checkout installs the release too, never the
  checkout's own files, so your repos run a release while you work on the
  toolkit. The old link install (commands linked into a checkout, live with
  every edit) is gone. What you do: if your commands link into a checkout
  (`gsd-doctor` notes it), run `./install.sh --reuse-install-config` there
  once. Installed releases update as before with `gsd-update`. The copying
  step moved to `lib/install.sh`, which only the downloaded release runs.
- **Install also installs gsd-core.** `install.sh` now adds GSD itself
  (`@opengsd/gsd-core`, full skill profile) for each agent that has none, so
  a new machine needs one command. An agent that already has gsd-core is
  left alone, `gsd-update` never runs it, and `--no-core` skips it. Needs
  Node.js (`npx`); without it the install finishes and prints the gsd-core
  command to run.

- **Phase sessions compact at 300k, not 200k.** `/gsd-plan-phase` reads a
  47k-token workflow and reached 140k before its planner returned, so a 200k
  window showed 84% and gsd-core warned "context critical" mid-plan. Set
  `compact_at = 200000` in `.gsd.conf` to keep the old point. Existing
  worktrees get the new value on their next `gsd-start -p <N>`.
- **`/gsdw-flow` no longer stops at gsd-core's context warning.** Its
  context monitor fires at 65% of the compact point and says to tell the
  user, so the flow stopped and asked for `/clear` and a rerun long before
  the session would compact. The skill now ignores the warning and keeps
  looping; after a compact it re-reads the step from `gsd-flow-next`. Run
  `gsd-update` to get the new skill.

## 0.5.2

- **The checkout lock works on Ubuntu 26.04.** Its `mkdir` (uutils) can tell
  two racing gsd commands both that they made the lock folder, so both ran at
  once. The lock now makes it with Perl's `mkdir`, the plain system call.
- **A wave's plans run in parallel again.** gsd-core runs them in parallel
  only with `worktree.baseRef = "head"`, read from the phase worktree's
  `.claude/settings.local.json`. Nothing ever set it, so `/gsd-execute-phase`
  saw the phase branch ahead of `origin/HEAD` and ran every plan one at a
  time. `gsd-start` (new and reused worktrees) and `gsd-init` now add it,
  keeping the file's other keys; `gsd-doctor` reports it missing (T034) and
  `--fix` adds it.
- **A phase reopened with a plain `claude` compacts at 200k too.** Only the
  session `gsd-start` launched got `compact_at`; one opened later in the
  worktree with `claude` waited until ~366k. `gsd-start` now also saves it in
  the worktree's `.claude/settings.local.json` (`env`), keeping the file's
  other keys. An exported `CLAUDE_CODE_AUTO_COMPACT_WINDOW` or
  `compact_at = default` removes it. Existing worktrees get it on their next
  `gsd-start -p <N>`.

## 0.5.1

- **Cheaper phase sessions.** A `/gsdw-flow` phase ran in one chat that grew
  to ~366k tokens before Claude compacted it, and every turn re-sent all of
  it (100–180M input tokens per phase). `gsd-start` and `gsd-init` now launch
  Claude and Codex so they compact at 200k tokens (`compact_at` in
  `.gsd.conf`; `compact_at = default` keeps the CLI's own setting). Applies
  to sessions opened after the update; a running session keeps its setting.
- **Fixes to the 0.5.0 Gemini clean-up** (from a Claude and a Codex review):
  - A `GEMINI.md` that is a link (to `AGENTS.md`, say) is left alone. Before,
    `gsd-init --no-launch` removed the Codex block through the link.
  - A legacy `provider = gemini` with `agent_command` no longer turns that
    command into `claude_command`.
  - An old Gemini hook is removed however its path was written; doctor's T061
    now looks only for a hook command, not any mention of the guard.
  - `gsd-bootstrap-repo --commit` no longer fails on a removed `GEMINI.md`
    that git never tracked.
- `install.sh`: an old install's `~/.codex/skills` moves to `~/.agents/skills`
  also when `CODEX_HOME` is set.

## 0.5.0

Breaking:

- **Needs gsd-core.** GSD is now `@opengsd/gsd-core` (CLI `gsd_run`); the old
  `get-shit-done-cc` / `gsd-sdk` is archived and no longer used. `gsd-start`
  claims phases with `gsd_run query phase.add` / `phase.insert`. With only
  the old GSD installed it refuses and points to `docs/migration.md`. What
  you do: follow "0.5.0: move to gsd-core" in `docs/migration.md`
  (`npx @opengsd/gsd-core@latest --claude --global`, then
  `npm rm -g get-shit-done-cc`).
- **Gemini is removed** (gsd-core dropped it). `gemini` is refused with a
  reason in `providers`, `--provider`, `--agent`, `GSD_AGENT`,
  `review_provider` and `install.sh --agent gemini`. What you do: run
  `gsd-init --no-launch` in each repo (drops gemini from `providers`,
  removes `gemini_command` / `gemini_model`, our block in `GEMINI.md`, our
  hook in `.gemini/settings.json`). `install.sh` removes our skills and user
  hook under `~/.gemini` when its install manifest lists gemini.
- **Skills are renamed:** `gsd-flow` -> `gsdw-flow`, `gsd-worktrees` ->
  `gsdw-worktrees`, `gsd-tracker` -> `gsdw-tracker`, because gsd-core's
  installer deletes every `skills/gsd-*` folder. What you do: update
  gsd-worktrees first (`gsd-update`), then install gsd-core. In Claude, type
  `/gsdw-flow <N>`.

Also:

- `gsd-start` now opens the full flow (`/gsdw-flow`) by default: the session
  resumes the phase at its first unfinished step. `--no-flow` opens
  discuss-phase only for one run; `start_mode = discuss` in `.gsd.conf` makes
  that the repo's default, and `--flow` overrides it.
- `gsd-doctor` T005 looks for gsd-core (`GSD_CLI`, `gsd_run` on PATH, then
  `gsd-core/bin/gsd_run` under the Claude or Codex folder) and notes an old
  `get-shit-done-cc` still installed.
- New doctor codes: T009 (gsd-core installed with a skill profile other than
  `full`; fix `npx @opengsd/gsd-core@latest --claude --global --profile=full`),
  T026 (`"phase_id_convention": "bracket"` in `.planning/config.json`; not
  supported), T061 (Gemini setup left from an older release; fix
  `gsd-init --no-launch`, also run by `gsd-doctor --fix`).
- T008 (a GSD hook runs a missing file) now says to re-run the gsd-core
  installer (`--force-statusline` when the status line is affected).
- The update notice and doctor check the latest `@opengsd/gsd-core` on npm.
  The cache file is now `latest-gsd-core-version`.
- A `<P>-REVIEWS.md` with gsd-core reviewer-instance headings
  (`## Codex Review (fast)`) now counts as a review.
- The guard reads the Claude plugin form `gsd-core:gsd-plan-phase` as
  `gsd-plan-phase`.
- Codex skills now go to `~/.agents/skills` (`GSD_CODEX_SKILL_DIR` overrides).
  Ours left in the old `~/.codex/skills` are removed by `install.sh`.
- A `--copy` install marks a skill with a last line
  `<!-- gsd-worktrees-skill X.Y.Z -->` in its `SKILL.md` (it was a
  `.gsd-worktrees-skill` file).
- The Codex hook file is `$CODEX_HOME/hooks.json`.
- `tests/test-gemini-hook.sh` and `docs/gemini-hooks.md` are gone. CI installs
  `@opengsd/gsd-core@1.18.0`, so `tests/test-e2e.sh` runs for real;
  `GSD_TEST_REQUIRE_GSD=1` turns its skip into a failure.

## 0.4.12

- `gsd-init` now opens the planning session by default: the agent starts
  with `/gsd-new-project` (or `/gsd-ingest-docs` when it finds PRDs/specs).
  When you close it, `gsd-init` checks the plan: "✔ plan ready: N phases —
  next: gsd-start -p 1", or, with no ROADMAP yet, exit 1 and "run gsd-init
  again". So a new repo is `gsd-init` → answer the questions → `gsd-start`.
- Like `gsd-start`: `--no-launch` prints the command instead, and so does a
  run with no terminal (a script, an agent's shell). A repo that already has
  a plan opens nothing. A missing agent CLI just prints, unless `--launch`
  was given (exit 127).

## 0.4.11

- `gsd-start` now opens the session in the new worktree by default. Pass
  `--no-launch` to only print the command. With no terminal (a script, or an
  agent running it in its shell) it still prints. `--launch` is kept, and an
  explicit `--launch` still exits 127 when the agent CLI is missing.

- With a tracker set (`tracker = clickup|custom`), `gsd-start -n` and
  `--insert` need a ticket: `--ticket <id>` or a `tk-<id>` tag in the
  description. Without one the claim is refused and nothing is claimed.
  `--no-ticket` claims anyway, for a chore. `gsd-start -p` on an older phase
  with no ticket only notes it.
- `gsd-init` asks where the tickets live (none, ClickUp, or your own script)
  when `.gsd.conf` sets no tracker. It asks only in a terminal; scripts pass
  `--tracker none|clickup|custom` (and `--tracker-command <script>`).
  `gsd-bootstrap-repo` takes the same flags.

## 0.4.10

Fixes from a bug scan. Run `gsd-update` (it re-runs the installer, which
fixes the hook below).

- The user-level hook now really sees typed slash commands. 0.4.8/0.4.9 used
  the matcher `gsd`, which Claude Code reads as an exact name, so a typed
  `/gsd-new-project` was never checked. It is `gsd.*` now.
- Install writes `~/.claude/settings.json` through a symlink and keeps its
  mode (a 0600 file stayed 0600). Bootstrap writes a linked `AGENTS.md` /
  `CLAUDE.md` through the link.
- Guard: the phase number is the first word that is only a number, so
  `--files src/v2/a.ts` is no longer read as phase 2. `/gsd-phase --remove`
  and `--insert` stay blocked with `--edit` added.
- Ctrl-C or a kill now stops a gsd command (exit 130/143). Before, it
  released the lock and carried on.
- `gsd-finish`: files the tests leave in the worktree (coverage, caches) no
  longer stop the cleanup after the push. A worktree changed while the
  finish ran is kept, and the finish still succeeds.
- A phase whose title ends in "PR" (slug `-pr`) can be started and finished.
  A `/gsd-pr-branch` helper `X-pr` is still skipped when `X` exists.
- `gsd-wt-new` re-creates a worktree whose folder was deleted by hand, instead
  of saying "ready" for a folder that is not there.
- The finish gates (UI steps, test audit) check the branch's own files when
  its worktree is gone, for `gsd-finish --pr` too. Before, they passed.
- An origin without the base branch gets "push it first", not a raw git
  error. `gsd-start -p` catches up with origin first.
- A test audit with `nyquist_compliant: "true"`, `True`, a comment, or CRLF
  line ends counts.
- A phase 2.1 row no longer stands in for phase 2 when `gsd-start` adds the
  ROADMAP rows.
- A UI check goes stale when `<P>-LAYOUT.md` changes (pages, expect, waive,
  …), not only when the code does.
- `gsd-planning-repair --commit` commits only ROADMAP.md / STATE.md; other
  staged files stay staged.
- `gsd-doctor --fix` never removes a lock with no pid (a command that is just
  starting); that is its own finding, T033.
- A `tracker = custom` script is stopped after 60 s (`GSD_TRACKER_TIMEOUT`).
- UI check C4: a text box whose width is off by 1px or less (rounding) is no
  longer reported as shrunk text.
- Bootstrap no longer glues its line onto a `.gitignore` with no final
  newline. `gsd-doctor` offers `--fix` only when a repair would change
  something.

## 0.4.9

- In a repo set up with `gsd-init`, the guard blocks GSD skills that clash
  with one phase per worktree, and names the toolkit command to use:
  `/gsd-autonomous` and `/gsd-manager` (many phases in one checkout →
  `gsd-start` per phase, then `/gsd-flow`), `/gsd-workspace` and
  `/gsd-workstreams` (GSD's own isolation → `gsd-start -n`), and `/gsd-phase`
  add / `--insert` (unpushed claim → `gsd-start -n` / `--insert`) /
  `--remove` (renumbers phases that may have worktrees). `/gsd-phase --edit`
  still works on the base branch. `GSD_SKIP_GUARD=1` escapes.
- Slash commands you type are now checked too: in a set-up repo the
  user-level hook applies the whole guard (the repo hook only saw skill
  calls). In other repos it still checks only `/gsd-new-project` and
  `/gsd-ingest-docs`.
- The `gsd-worktrees` skill lists these rules, plus care notes for
  `/gsd-ship`, `/gsd-complete-milestone`, `/gsd-cleanup`, `/gsd-quick` and
  `/gsd-progress` — for Codex, which has no hooks, the rules are the guard.

## 0.4.8

- TDD is on by default: the first `gsd-start` after `gsd-init` sets GSD's
  `workflow.tdd_mode` to true (in the claim commit) when the project hasn't
  set it. Plans then list each test case (input → expected result), so the
  cross-AI plan review can check them, and execute writes each test before
  its code. A project that chose `false` (`/gsd-settings`) keeps it.
- `/gsd-validate-phase` is now a required `gsd-flow` step, after the UI
  checks and before `secure`: it finds requirements with no test and writes
  the missing tests. Done = `<P>-VALIDATION.md` says `nyquist_compliant: true`
  or has a `## Validation Audit` (gaps left manual-only). Skipped when the
  project turned off `workflow.nyquist_validation`.
- With `flow = strict`: the guard blocks `/gsd-secure-phase`, and
  `gsd-finish` (merge and `--pr`) refuses, until the test audit is done.
  `gsd-doctor` lists a merged phase without it as debt (T040) — use
  `flow_skip` / `flow_since` for phases shipped before this.
- `/gsd-new-project` and `/gsd-ingest-docs` are refused in a repo `gsd-init`
  hasn't set up (no `.gsd.conf`): run `gsd-init` instead, which installs the
  toolkit's files first. Install adds one user-level hook for this to
  `~/.claude/settings.json` (typed slash commands and skill calls) and
  `~/.gemini/settings.json`; it checks nothing else, in any repo, and lets
  everything through if the toolkit is removed. `install.sh --no-user-hook`
  opts out. Codex has no hooks: the skill tells it the same rule.

## 0.4.7

- `gsd-flow` no longer asks whether to run a step the flow already agreed
  (e.g. "shall I run `/gsd-ui-phase`?"): it starts the step and pauses only
  where your answer is needed. The "does this phase have screens?" question
  reuses an answer you already gave in discuss, the ticket or the session.
- Browser testing (`verify-work` UAT and other page checks) runs in headless
  Playwright with no window — never in your own browser, so it doesn't take
  over the window you work in.

## 0.4.6

- `gsd-start` no longer hangs at "Preparing worktree" until a background
  dependency install (`yarn install`, …) finishes: the install now fully
  detaches, and the session opens while it runs.

## 0.4.5

- `gsd-tracker` is the one ticket layer: `create`, `update` and `tasks` are
  now shared verbs for every tracker (options go to the connector as written;
  `custom` scripts receive them; `tracker = none` fails them), and a
  connector's own commands come from its `TRACKER_EXTRA` (ClickUp: `lists`,
  `members`, `api`), so `gsd-tracker` names no ClickUp command. `gsd-clickup`
  is unchanged.
- The agent skill is now `gsd-tracker` (was `gsd-clickup`): it checks
  `gsd-tracker which` first and stops on `none`, instead of a write that does
  nothing and succeeds.
- Install removes a toolkit skill it no longer ships (the old `gsd-clickup`
  skill), so a retired skill can't keep loading with old advice.

## 0.4.4

- Per-project tracker login: `tracker_profile = <name>` in `.gsd.conf` makes
  the ClickUp tracker read `~/.config/gsd/clickup-<name>.env` instead of the
  shared `clickup.env` (no fallback, so a missing file is an error, not the
  wrong user). `GSD_TRACKER_PROFILE` overrides it for one command; custom
  tracker scripts get it too. `gsd-doctor` knows the key, flags a bad name
  (T018), and notes when an exported `CLICKUP_API_TOKEN` hides the profile.
- `gsd-clickup` gains ClickUp-only commands: `create`, `update` (name,
  markdown description, assignees, status, priority, parent), `tasks`
  (filters and `--match` name search), `lists`, `members`, and `api` for any
  other v2 call. A new `gsd-clickup` skill points agents at them, so one
  connector serves both the scripts and the chat, on the user's own token.

## 0.4.3

- `gsd-flow-next`: the plan step settles the research question up front
  (`--research`, or `--skip-research` when `workflow.research` is false in
  `.planning/config.json`), so `/gsd-flow` no longer stops at it.
- New `gsd-codex-wait`: waits out a Codex usage limit instead of failing.
  `gsd-codex-wait -- <command>` runs the command; if it fails on "You've hit
  your usage limit … try again at <time>", it waits until that time (+2m)
  and runs it again. Any other result passes through with its exit code.
  `--wait-only` just waits, for `/gsd-review`. The reset time comes from
  Codex's message or its session log; without one it re-checks every 30m.
  It gives up past `--max-wait` (24h) with exit 75 — never a pass. It never
  calls Codex. Run it as a background job; on macOS it keeps the Mac awake.
- A `REVIEWS.md` whose reviewer failed (an empty or error-only Codex section,
  e.g. after a usage limit) no longer counts: `gsd-flow-next` asks for the
  review again, and the guard (`flow = strict`) blocks `/gsd-execute-phase`.
- With `review_provider = codex`, the review step says what to do on a usage
  limit.

## 0.4.2

- `gsd-ui check` works without Playwright in the project: when the project
  has none of its own, it uses the machine's global install. Once per
  machine: `npm i -g playwright && npx playwright install chromium`. A
  project's own Playwright still wins, and the report says which one ran
  (`runner: … (global)`). The browser was always shared; now the package is
  too.
- `gsd-doctor` looks in the global npm folder too before it notes a missing
  Playwright, and its tip says to install it once per machine.

## 0.4.1

Better first drafts, from the "25 tricks for Claude design" tips that fit a
code project.

- The `DESIGN.md` stub (new projects) now says where to start: a real design
  system from styles.refero.design (the agent offers the 3 closest, you
  pick or mix), fonts chosen on purpose (Fontshare, FontJoy), and tested
  parts before drawn ones (shadcn, 21st.dev, React Bits). It also lists the
  layout rules R1–R10 that `gsd-ui look` uses. An existing `DESIGN.md` is
  never touched.
- The `design-system` flow step asks the agent to offer those real systems.
- `gsd-doctor` suggests optional add-ons for projects with screens, as notes
  (never findings), in the words of each configured provider: the Impeccable
  design skill (audit / polish commands, automatic checks), and the shadcn
  MCP when the app uses Tailwind or shadcn. It reads files only and stops
  suggesting what is already installed.

## 0.4.0

The UI steps now look at the built page, not only at the code
(`docs/plan-ui-check.md`).

- `gsd-ui check <N>`: opens every page of the phase at 375, 768 and 1440 px
  in the project's own Playwright, measures it, takes the pictures, and
  writes `<P>-UI-CHECK.md` and a sheet (`<P>-SHOTS/index.html`). Checks: the
  page scrolls sideways (C1), text may be cut off (C2), contrast (C3, a
  pinned axe-core ships with the toolkit), small text (C4, `ui_min_font`,
  default 12), broken images (C5), page errors (C6), the main button is
  missing, below the first screen or covered (C7), the page did not load or
  is another page such as a login (C8). Exit 0 passed, 1 failed, 2 could not
  run. Needs Node and Playwright in the project.
- New lines in `<P>-LAYOUT.md`: `main_button: /path = Text` (or
  `css=<selector>`, or `none`), `expect: /path = text on the page`,
  `app: <folder with Playwright>`, and
  `waive: <check> | <page> | <width> | <target> | <reason>` for a finding you
  accept.
- `gsd-ui look <N>` writes `<P>-UI-LOOK.md`: the agent answers one line per
  picture and layout rule (R1–R10; edit them in `DESIGN.md`) with what it
  saw. `gsd-ui sheet <N>` shows you the pictures; `gsd-ui approve <N>`
  records your yes (`--waive "<reason>"` when you choose not to look).
- Flow: `ui-check → ui-look → ui-approve → ui-review` replaces the
  `screenshots` step. The check remembers the code it ran on: change the code
  and the step opens again. Pages that still look the same keep their look
  and approval.
- `ui_gates = strict`: the guard blocks `/gsd-ui-review`, and `gsd-finish`
  (also `--pr`) refuses, until check, look and approval are current.
  `warn` (default) shows the steps and warns at finish. A phase whose UI
  review is already merged is left alone.
- `gsd-doctor`: UI debt of merged phases (T040 `ui-check`, `ui-approve`) no
  longer needs `flow = strict`; T081 = pictures committed by mistake;
  `ui_min_font` is checked (T018); notes are listed in `--json`; the
  Playwright note also looks in `apps/*` and `packages/*`.
- `gsd-ui shots` stays for pictures without checks. Picture names now carry a
  short hash, so `/a/b` and `/a-b` no longer share one file.
- **After updating:** the instruction text changed, so `gsd-doctor` reports
  T016 in each project. `gsd-doctor --fix` refreshes it.

## 0.3.4

- `gsd-doctor` T016: the project's GSD instructions (`.gsd/INSTRUCTIONS.md`
  and the marked blocks in `CLAUDE.md` / `AGENTS.md` / `GEMINI.md`) are older
  than the installed toolkit, so agents follow old rules. Doctor compares
  each block with what `gsd-init` would write today — a release that doesn't
  change the text raises nothing, and your own text outside the blocks is
  ignored. `gsd-doctor --fix` refreshes them (runs `gsd-init`).
- The instruction text now has one definition in `lib/provider.sh`, shared by
  `gsd-bootstrap-repo` and `gsd-doctor` (output unchanged).

## 0.3.3

- `flow_skip` in `.gsd.conf`: leave single merged phases out of doctor's
  flow-debt report (T040), e.g. `flow_skip = 13.1, 14   # shipped before the
  rules`. Unlike `flow_since` (a cutoff), phases around them are still
  checked, and doctor lists the skipped ones as a note. Bad entries are T018.
- Fix: the T040 report now finds zero-padded decimal phase folders
  (`04.1-…`, as gsd-sdk writes them) — such phases were silently skipped.

## 0.3.2

- `gsd-doctor --fix`: after the normal check, runs only the safe fixes it
  found — `gsd-init --no-launch --no-commit` (shims, merge rules, driver,
  hook, instructions), `gsd-planning-repair` (planning damage and stale
  STATE.md counters), `git branch --track <base>`, `chmod +x` on the pre-merge
  script, and removing a lock whose process is gone. It lists them, asks
  (y/N; `--yes` for scripts), runs them, checks again, and lists the changed
  files. It never commits, pushes, checks out, deletes branches or edits
  ROADMAP.md — those stay commands for you. Without `--fix`, doctor still
  writes nothing, and it now says when `--fix` could help.

## 0.3.1

- `gsd-ui shots`: a phase can name its app with `url:` in `<P>-LAYOUT.md`
  (e.g. `url: http://localhost:{port:3100}`). It wins over `ui_url` in
  `.gsd.conf`, so projects with several apps (two portals, an API) screenshot
  the right one per phase. The LAYOUT template has the new `url:` line, and
  the "several base ports" message says where to put it.

## 0.3.0

UI quality gates — so phases with screens stop shipping ugly pages. See
`docs/ui-quality-plan.md`.

- **Design system, once per project:** `.planning/design/DESIGN.md`
  (references, tokens, components, page templates). `gsd-ui design` makes the
  stub.
- **Layout, per phase with screens:** before the UI-SPEC, `/gsd-sketch` the main
  screen, the user picks the winner, and `<P>-LAYOUT.md` records it with the
  pages. `gsd-ui layout <N>` makes the template.
- **Screenshots before ui-review:** `gsd-ui shots <N>` shoots every page at
  phone, tablet and desktop size with the Playwright CLI; ui-review compares
  them with the sketch. `--skip "<reason>"` when it is impossible.
- `gsd-flow-next` has the new steps: design-system, layout, screenshots.
  Phases whose UI-SPEC already exists skip the two pre-spec steps.
- `ui_gates` in `.gsd.conf`: `warn` (default — steps and doctor notes),
  `strict` (the guard blocks `/gsd-ui-phase` and `/gsd-ui-review` until done;
  doctor T080), `off`. `gsd-init --no-ui` sets `off` for projects without
  screens.
- `ui_url` in `.gsd.conf` for the app address; `{port}` follows each
  worktree's port.
- `gsd-init` prints optional tools per provider (Claude: `frontend-design`
  plugin, Playwright MCP).
- The e2e suite no longer reads the laptop's installed skills.

## 0.2.3

`gsd-doctor` checks more (all read-only, as before):

- Toolkit: GSD's `gsd-sdk` missing (T005), `perl` missing (T006), installed
  skills that differ from this version (T007, for every configured provider).
- `.gsd.conf`: unknown keys and lines that are not `key = value` (T017), bad
  `flow` / `flow_since` / `start_mode` values (T018).
- Base branch missing, or only on origin (T015). No `origin` is a note.
- Pre-merge gate: script not executable, or a configured path that does not
  exist (T019).
- ROADMAP with two headings for one phase (T025). Without perl the roadmap row
  check says it was skipped instead of passing.
- A worktree whose dependency install failed (T032).
- `tracker = clickup` with no token on this machine (T073).
- Fix lines name the right reinstall command for a release install
  (`get.sh --version X --reuse-install-config`) or a git checkout.
- `install.sh --reuse-install-config --agent <p>` now adds `<p>` to the agents
  recorded by the last install instead of ignoring it.

## 0.2.2

Same as 0.2.1, which was tagged but never released (a test needed a command on
PATH that CI does not have):

- `gsd-doctor` shows newer versions (gsd-worktrees and GSD itself) even with
  `--quiet`, and lists them under `updates` in `--json`. Still never a finding.
- `gsd-start`, `gsd-list` and now `gsd-init` also tell you about a newer GSD on
  npm, not only a newer gsd-worktrees (terminal only, checked once a day).

## 0.2.0

- **Install from GitHub releases.** One `curl … get.sh | bash` line; no git
  checkout needed. `gsd-update` installs newer releases (or an older one with
  `--version`). `gsd-start`, `gsd-list` and `gsd-doctor` say when a newer
  release is out (at most one GitHub call a day; `GSD_NO_UPDATE_CHECK=1` turns
  it off).
- **Tickets from any tracker.** `gsd-tracker` with `tracker = none` (default),
  `clickup`, or `custom` (your script). `gsd-start --ticket <id|url>` tags the
  phase `tk-<id>`; the flow's `ticket` step saves `<P>-TICKET.md`.
  `--cu`, `cu_` tags, `STORY.md` and `gsd-clickup` still work.
- **Any AI agent.** Claude Code, Codex, Gemini and custom agents as adapters;
  hand one phase between them with `gsd-start -p N --provider X`.
- **Safer claims.** The claim race is decided on origin before merging; a claim
  writes its checklist and Progress rows and correct STATE counters; zero-padded
  decimal phases (`02.1`) work everywhere.
- MIT license.
- Fixes from two full reviews (docs/fix-plan.md), an end-to-end test suite, and
  `gsd-list` that honors `COLUMNS`.

## 0.1.0

- First tagged version: per-phase worktrees, `gsd-start` / `gsd-finish` /
  `gsd-list` / `gsd-doctor`, the `.planning` merge driver, and the guard.
