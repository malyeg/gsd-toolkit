# The foreman sends an open fault back by itself (brave only)

The second piece of [the foreman takes a phase in groups](plan-foreman-groups.md), point 4. Design only: nothing of it is built, and other work comes first.

**Today.** A replan of `gsdt-plan` mends its own last faults up to three times while they get fewer. What stays open stands in the plan ("Open: not ready to build"), and the foreman asks
about each: "Mend it" (recommended) or "Leave it as it is". So a brave phase waits for a yes, also when nothing about the product is to decide.

**The rule.** In a brave phase the foreman gives the recommended answer itself, when the fault can be mended inside what was agreed. Once for one review. What is open
after that is asked as today. It never leaves a fault open by itself: "leave it" stays the owner's word alone.

## When it is sent back: all of these hold, else the owner is asked as today

1. The phase is brave now. One that turned careful since: what was settled and has not gone to a planner yet is dropped, and everything is asked (as today for findings).
2. The review is worked in and committed, and the plan files are as `gsdt-plan` wrote them.
3. No open fault begins with "THE OWNER DECIDES:", and no change of an agreed screen stands refused (`<P>-UI-NO.md`).
4. The owner has not spoken about one of these faults. "Mend it", "leave it" or words of their own: from then on the fault is theirs.
5. A check job read each fault against the plans and the code, and its verdict goes the way "mend" in `findingRoute`, the same function as for the findings of a review: the owner's in nothing
   (product, money, privacy, law, data, rights), it adds nothing and changes nothing that was agreed. Missing, odd or not sure: asked. A verdict "wrong" is asked too: then the last look and
   the check job do not agree, and to call a serious fault wrong is the owner's.
   A fault about security may go back (to mend it needs no yes), as today for findings.
6. It is the first time for this review. A new fault that this replan brings is asked too.

**All or none.** When one open fault is the owner's, all of them are asked, in the one stop that comes anyway. Two ways at once (one waits for the owner, one is at the planner) would pay two
replans and change the plan under the open question.

**The planner is the second net.** With a sent-back fault it gets the same words as with a settled rest: when the mend needs a decision of the owner, begin with "THE OWNER DECIDES:" and change
nothing for it. That fault then stands open with these words, and the owner is asked. A new change of an agreed screen goes the ways of today (`keepScreens`, `uiAgree`).

## What counts as one time

A time counts when its replan is committed, also when the foreman was killed right after: the note is `applied/<job>.json`, written from what stands in git, as for findings. A planner that was
cut off or failed changed nothing and is no time; the limits on tries that changed nothing hold there, as today. So the most that is paid by itself: one check job and one replan for each review.
A new review starts to count anew. The owner's "mend it" does not.

## What the owner sees

- In the list before the merge, for each fault: its words, "sent back to the planner by the foreman", what the planner answered, and whether it was closed.
  "Something here is wrong" works on it like on every settled point.
- When it asks after all, the question says why: "sent back once, and it is still open", and under it what the planner answered, so that nobody has to open the plan to decide.

## Tests, each red first, each condition flipped; every one counts the calls of the stubs

`tests/ts/p22-foreman.test.ts` (one pure function `mayGoBack`): each of 1 to 6 alone turns it to "ask".

`tests/node/foreman-groups.test.ts`, with the real `gsdt-plan`:
- brave, one fault, closed by the first replan: nobody is asked, 1 check job, 1 replan, then the build, and it is in the list before the merge;
- two open, then one: 1 replan, then that one is asked with the planner's answer. Never a second replan by itself; a new review may send back once again;
- "THE OWNER DECIDES:" from the start: asked at once, no check job, no planner; after the sent-back replan: asked;
- one fault of the owner's beside one that is not: both asked, no planner;
- the check job says money, a changed screen, wrong, not sure, or nothing: asked;
- careful: as today, no check job. Brave that turns careful between the check job and the replan: asked, the planner is not called;
- killed after the check job, in the planner, after its commit: goes on, nothing is paid twice, the one time is counted right;
- the planner is cut off: no time is counted;
- "mend it" by the owner, and it stays open: asked again, not sent back.

`tests/node/foreman-2.test.ts`: a phase not in groups, the first case and the third. The rule is the same there.

## Two choices, and why

- **A check job, not only the planner's own word.** It costs about a dollar for each time. Without it the one that could not close the fault would also be the one that says whether it was its to close.
- **Not for the last look before the build** (`<P>-LAST-LOOK.md`): what that leaves has its own ways (a must-have of the plan, or a question about a screen).

## The count (four practice runs, read from git and the logs)

- 9 times a plan stood with open faults, 14 faults in all. 11 went back to a planner, and the next replan closed all 11; none needed a second one. So: once. One new open fault came, from a replan that
  carried 92 findings of a review too. Two faults were left by the owner's stand-in, one was never asked about.
- Only two of those replans were for an open fault alone: $4.33 in 3.5 minutes, and $9.20 in 9.8 minutes.
- 3 faults would have passed the conditions, all in brave phases (judged by reading, no log says it). One stop would have been saved. One fault the foreman settled itself already, for it came together
  with findings of a review. And one the stand-in left as it was, against the recommendation: the rule would have paid a replan that the owner did not want.

So a fresh replan does close such a fault, and the case is rare. **Only a real run shows** how long a phase really waits for that yes: a stand-in answers in seconds.
