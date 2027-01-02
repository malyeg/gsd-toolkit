// The files of a phase folder (docs/plan-big-phases.md, "A list of files for a phase"): every kind a step of ours or
// of gsd-core writes there, and the words for a file that is none of them. One fact has one home; a second file with
// the same content goes old and is then read as if it were true. Words only: no gate looks here, and no file is
// moved or removed.

export type PhaseFile = {
  /** `<P>-<kind>.md`; plans and summaries have their own number too, and a few are written with no number at all */
  kind: string;
  /** more text of this sort belongs in it: a file whose name starts with the kind is told so */
  home: boolean;
  /** the facts whose home it is */
  holds: string;
  /** the flow steps that read it ([] = none does) */
  readBy: string[];
};

const file = (kind: string, holds: string, readBy: string, home = true): PhaseFile => ({ kind, home, holds, readBy: readBy.split(' ').filter(Boolean) });

export const PHASE_FILES: PhaseFile[] = [
  // the way to the requirements
  file('BRIEF', 'the ask as agreed at the start', 'study draft discuss layout', false),
  file('TICKET', 'the ticket of a phase from an older release', 'discuss', false),
  file('STORY', 'the story of a phase from an older release', 'discuss', false),
  file('BRIEFING', 'what was learned about the field', 'draft gap-review discuss'),
  file('REQS-DRAFT', 'the requirements as drafted', 'gap-review approve'),
  file('GAP-REVIEW', 'what the review of the draft found', 'approve'),
  file('REQS-SHEET', 'what the owner is asked', 'approve'),
  file('SPEC-APPROVAL', "the owner's yes to the requirements", 'approve'),
  file('SPEC', 'what the phase must do', 'discuss plan review execute verify-work acceptance'),
  file('DOMAIN', 'new facts of the field', 'keep'),
  file('CONTEXT', 'decisions that are not in SPEC', 'plan review execute'),
  file('DISCUSSION-LOG', 'the talk itself', ''),
  // before the plan
  file('GROUPS', 'the groups a big phase is planned in', 'plan review'), // docs/plan-big-phases.md, step 2
  file('RESEARCH', 'how to build it', 'plan'),
  file('PATTERNS', 'what is like it in the code', 'plan'),
  file('AI-SPEC', 'the design of an AI part', 'plan execute'),
  file('DISCOVERY', 'what was found before the plan', 'plan'),
  file('SKELETON', 'the thinnest working whole', 'plan execute'),
  file('COVERAGE', 'which parts of an outside API are used', 'plan verify-work'),
  file('BUILD-NOTES', 'what the one who leads the build ordered beyond the plans', 'execute verifier'),
  file('LAST-LOOK', 'what the last look at all plans found and nobody mended', 'execute verifier'),
  // screens
  file('SCREENS', 'whether the phase has screens', 'ui-decision'),
  file('LAYOUT', 'pages and jobs', 'layout design-validate ui-phase ui-check acceptance'),
  file('DESIGN-REVIEW', 'findings on the proposed screens, and their retests', 'design-validate ui-agree'),
  file('UI-SPEC', 'how each page looks and what it says', 'ui-agree plan execute ui-review'),
  file('UI-AGREED', "the owner's yes to the screens", 'ui-agree plan'),
  file('UI-NO', "the owner's no to a changed screen", 'replan ui-agree'),
  file('SHOTS', 'the pictures of an older screen check', 'ui-check'),
  file('UI-CHECK', 'what the screen check measured', 'ui-look ux-audit ui-approve'),
  file('UI-LOOK', 'what is seen in each picture', 'ux-audit ui-review ui-approve'),
  file('UX-AUDIT', 'findings of the live audit, and their retests', 'ux-audit ui-approve'),
  file('UI-ROUNDS', 'rounds of repairs', 'ui-look ux-audit'),
  file('UI-LOOK-ok', 'the look\'s ok lines, moved out of a big UI-LOOK', 'ux-audit ui-approve', false), // the plan's size guards
  file('UI-CHANGES', 'what changed after the yes to the screens, and which picture shows it', 'ui-look ui-approve'),
  file('UI-REVIEW', 'the review of the built screens', 'ui-approve'),
  file('UI-APPROVAL', "the owner's yes to the built screens", 'ui-approve'),
  // the build and its checks
  file('PLAN', 'tasks, order, proofs', 'review execute verifier', false),
  file('TDD-DEVIATIONS', 'why a test did not come first', 'review verifier', false),
  file('MEMORY-RECALL', 'what an earlier phase knew (MemPalace)', 'plan', false),
  file('PLAN-OUTLINE', 'the list of plans while they are written', 'plan'),
  file('REVIEWS', 'what the other AI found in the plans', 'replan execute'),
  file('PLAN-LEDGER', 'how the findings of the plan reviews were answered', 'review replan'),
  file('SUMMARY', 'what was built, and what went another way', 'verifier code-review verify-work', false),
  file('USER-SETUP', 'what a person has to set up', 'verify-work'),
  file('REVIEW', 'what was found in the code', 'code-review'),
  file('REVIEW-FIX', 'the fix of each finding', 'code-review'),
  file('REVIEW-DISPOSITION', 'what became of each finding', 'code-review'),
  file('FINDINGS', 'the answers to findings', 'code-review ui-approve'),
  file('REFACTOR', 'a proposal to make code simpler', 'code-review'),
  file('VERIFICATION', 'whether the goal is reached', 'gaps done'),
  file('CORRECTION-VERIFICATION', 'the check of a later correction', 'verifier'),
  file('DOM-VERIFY', 'checks in the running page', 'verifier'),
  file('DEEP-VERIFY', 'behavior tried in the running app', 'verify-work'),
  file('DEEP-VERIFY-CHECKPOINTS', 'what that run tried', 'verify-work'),
  file('UAT', 'what a person or a walk saw', 'uat-refresh done'),
  file('HUMAN-UAT', 'what is left for a person to try', 'verify-work'),
  file('ACCEPTANCE', 'the owner test', 'verify-work ui-approve'),
  file('ACCEPTANCE-TESTS', 'the scenarios of the owner test', 'acceptance'),
  file('VALIDATION', 'the map of tests', 'validate'),
  file('SECURITY', 'the threats', 'secure'),
  file('EVAL-REVIEW', 'how an AI part is measured', ''),
  // the end
  file('FILM', "the scenes of the client's video", 'film'),
  file('FILM-RESULT', 'what the film run did', 'film'),
  file('PROOF', 'the proofs of the phase', ''),
  file('LEARNINGS', 'lessons for later phases', ''),
  file('MEMORY', 'facts worth keeping, for gsdt-memory (docs/memory.md)', ''),
  file('deferred-items', 'what was left out', 'verify-work'),
];

/** `03-`, `02.1-`, `12A-`, with a project code before it on some projects */
const NUMBER = /^(?:[A-Z][A-Z0-9]*-)?(\d+[A-Z]?(?:\.\d+)*)-/;
/** a file of one plan: its number, and a short name of it between or not; gsd-core keeps a copy of a plan while it tries it out */
const NUMBERED = /^\d[^/]*-(PLAN(\.pre-bounce)?|SUMMARY|USER-SETUP)$/i;
/** the number of one plan before a kind: `01-` of `03-01-REVIEW.md` */
const PLAN_NUMBER = /^\d+[a-z]?-/;
/** tails that code itself gives: the film's versions, and the copies gsd-core keeps of each round of its code fix */
const OWN_TAIL = /^(FILM(-RESULT)?\.[^.]+|REVIEW(-FIX)?\.iter\d+)$/i;

/** `name` is `kind`, or starts with it and then a `-`, `.` or `_` */
const startsAs = (name: string, kind: string): boolean => name === kind || (name.startsWith(kind) && '-._'.includes(name[kind.length]!));

export type Stray = { name: string; /** the file its content belongs in, '' = no step reads it */ home: string };

/** `phase_files` of .gsd.conf: the project's own kinds */
export const ownKinds = (conf: string): string[] => conf.split(/[\s,]+/).map((k) => k.replace(/\.md$/i, '')).filter(Boolean);

/** Those of the names of a phase folder's files that are not on the list; only `.md` counts, hidden files never. */
export function strayFiles(names: readonly string[], own = ''): Stray[] {
  const mine = ownKinds(own).map((k) => k.toUpperCase());
  const known = new Set(PHASE_FILES.map((f) => f.kind.toUpperCase()));
  // the longest first: REVIEW-FIX-R3 belongs in REVIEW-FIX, not in REVIEW
  const kinds = [...PHASE_FILES].sort((a, b) => b.kind.length - a.kind.length);
  const out: Stray[] = [];
  for (const name of [...names].sort()) {
    if (name.startsWith('.') || !/\.md$/i.test(name)) continue;
    const stem = name.slice(0, -3);
    const num = NUMBER.exec(stem);
    const rest = num ? stem.slice(num[0].length) : stem;
    const up = rest.toUpperCase();
    // gsdt-flow-next reads every <P>-*UAT.md
    if (known.has(up) || OWN_TAIL.test(rest) || (num && (NUMBERED.test(rest) || rest.endsWith('UAT'))) || mine.some((k) => startsAs(up, k) || startsAs(stem.toUpperCase(), k))) continue;
    const of = num ? up.replace(PLAN_NUMBER, '') : up;
    const like = kinds.find((f) => startsAs(of, f.kind.toUpperCase()));
    out.push({ name, home: like?.home ? `${num ? `${num[1]}-` : ''}${like.kind}.md` : '' });
  }
  return out;
}

/** one line for each file up to this many; over it, one line for all */
const EACH = 3;

/** a name from the disk, fit for one line of a terminal */
const shown = (n: string): string => n.replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ');

export function strayLines(strays: readonly Stray[]): string[] {
  if (strays.length <= EACH) {
    return strays.map((s) => (s.home === '' ? `${shown(s.name)}: no step reads it` : `${shown(s.name)} is not a file the flow reads; its content belongs in ${shown(s.home)}`));
  }
  const first = strays.slice(0, EACH).map((s) => (s.home === '' ? shown(s.name) : `${shown(s.name)} (belongs in ${shown(s.home)})`));
  return [`${strays.length} files of this phase are not files the flow reads: ${first.join(', ')} and ${strays.length - EACH} more (gsdt-flow-next --json lists them all). A project's own kinds: phase_files in .gsd.conf`];
}
