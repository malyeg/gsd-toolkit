// src/domain-text.ts — the gap reviewer's brief (docs/plan-gsdt-domain.md §6).
// Nothing else lives here. `gsdt-reqs review <N>` gives it to the repo's
// reviewer on stdin; `--print-brief` prints it for a fallback or second helper.

/** The ten lines every review answers, numbered 1–10 (gapChecklistProblem checks the numbers). */
export const GAP_CHECKLIST = [
  'every kind of user',
  'every state (new, changed, partly used, used up, expired, cancelled, reversed, ended, renewed)',
  'wrong, late, twice (two people at once, retries, stale screens)',
  'money (prices, limits, shares, holds, releases, rounding, year ends)',
  'permissions and privacy (who may open what, by which key; can a key be guessed; what an outsider sees)',
  'messages, letters, notifications',
  'reports and audit',
  'clashes with existing rules — every rule that depends on something the feature removes or changes; and whether a recommendation in the draft contradicts a decision the owner already made',
  'automatic decisions (thresholds, ceilings, auto-approve and auto-refuse paths)',
  'laws and field rules',
];

export type BriefInput = {
  /** the phase number as typed */
  n: string;
  /** the phase folder, relative to the worktree */
  relPd: string;
  /** the phase's file prefix */
  p: string;
  /** the ticket file is there (a phase from before 0.23.0) */
  ticket: boolean;
  /** <P>-BRIEF.md is there (the agreed brief, saved by gsdt-start --brief) */
  brief?: boolean;
  /** the knowledge base is there (INDEX.md) */
  index: boolean;
  /** the sources, one line each: `<target> — <what> → <where to read it>` */
  sources: string[];
};

/** The brief. Ends with a newline. */
export function reviewBrief(b: BriefInput): string {
  const draft = `${b.relPd}/${b.p}-REQS-DRAFT.md`;
  const askFiles = [...(b.brief === true ? [`${b.relPd}/${b.p}-BRIEF.md`] : []), ...(b.ticket ? [`${b.relPd}/${b.p}-TICKET.md`] : [])];
  const ask = askFiles.length > 0
    ? `- the ask: ${askFiles.join(', ')}, and the phase ${b.n} row of .planning/ROADMAP.md`
    : `- the ask: the phase ${b.n} row of .planning/ROADMAP.md (and "## The ask" if the draft quotes it)`;
  const kb = b.index
    ? '- the knowledge base: .planning/domain/INDEX.md and the topic files and project notes it points at. A fact marked `disputed` or `replaced` is not a fact.'
    : '- the knowledge base: none yet in this checkout';
  const src = b.sources.length > 0 ? `- the sources the user trusts (read them from the path given):\n${b.sources.map((s) => `  - ${s}`).join('\n')}` : '- the sources the user trusts: none listed';
  const list = GAP_CHECKLIST.map((t, i) => `${i + 1}. ${t};`).join('\n');
  return `You are the gap reviewer of the requirements draft of phase ${b.n}: ${draft}.
You did not write it, and you must not inherit its writer's conclusions.

Your only job is to find what is missing or wrong for the business. Do not edit
any file. Do not praise.

Work from the draft and the evidence:
- the draft: ${draft}
${ask}
${kb}
${src}
- the code the feature touches, and the earlier decisions (.planning/phases/*/*-CONTEXT.md) it touches.

Do NOT open ${b.relPd}/${b.p}-BRIEFING.md: it holds the writer's conclusions.
Do not read any other review of this draft (${b.p}-GAP-REVIEW.md).

In a heavy field (medical, money, legal), first do your own short study and
write your own list of what complete requirements must cover; then read the
draft and compare.

For amount limits, check the product reason against an example at the maximum
and one input increment above it. For allocations, work an exact split and an
uneven one. Check the resulting total against the stated rounding and remainder
rule. Flag a material choice left open without a question for the owner.

Do not turn routine engineering or UX choices into owner decisions.
Report failures to meet agreed requirements as gaps. Ask only about the
underlying business rule or scope if it remains unresolved.

For each material owner question about product behavior, check the agreed
scope and previous decisions first. Check the supporting evidence from the
relevant comparators the owner named or the project recorded, using
authoritative sources where available. Flag a skipped relevant comparator,
overstated evidence, missing uncertainty, or a question presented before the
evidence and recommended default. An owner-only fact needs no external
lookup.

Answer in exactly this form, with nothing before it:

## A. Checklist

Ten lines, numbered 1. to 10., each written as "N. checked — found: <the
finding ids>" or "N. checked — nothing missing". "Nothing missing" never means
"did not look": look at each one.

${list}

## B. Findings

Each finding under its own heading, most serious first:

### G1 — <high|medium|low> — <the gap in one line>

Then what is missing or wrong, and its source: a file and line, a decision id,
a quote, a source file, or a worked example with names and numbers that breaks
the draft. A finding with no source is labelled OPINION.

Say "I don't know" where you cannot know, and who could answer. Say which part
needs a real expert (a lawyer, a doctor, an actuary).
`;
}
