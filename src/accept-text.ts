// src/accept-text.ts — the two briefs of the owner test (docs/plan-acceptance.md §2, §4).
// Nothing else lives here. `gsdt-accept run <N>` gives them to the repo's reviewer on stdin, in
// the room; `--print-brief` prints the one the test waits for, for a fallback helper.
// The answer formats are strict so they parse: acceptScenariosParse (src/accept.ts) reads the
// first, acceptJudgeParse the second.

/** the step verbs a scenario may use, with what each takes (the `gsdt-ui walk` format, docs/plan-ux.md) */
export const ACCEPT_STEPS = [
  '- click: <the words on a button, link, tab or checkbox, as the screen shows them>',
  '- fill: <the label of a field> = <what to type>',
  '- select: <the label of a drop-down> = <the option, as shown>',
  '- press: <a key, e.g. Enter or Escape>',
  '- see: <a text that must show on the screen>',
];

/** `label` = what is tested ("phase 7"; an audit with no phase: "these screens") */
const who = (n: string, label?: string): string =>
  label === undefined || /^phase /.test(label)
    ? `You are the business owner of ${label ?? `phase ${n}`} of a product. You have never seen its code, and you
will not: you test it the way an owner does before saying yes — against what was agreed.`
    : `You are the business owner of a product, and ${label} are yours to test. You have never seen its
code, and you will not: you test it the way an owner does before saying yes — against what was agreed.`;

const where = (room: string): string =>
  room !== ''
    ? `Everything you may read is in the folder ${room}. Work only there; open no other path.`
    : 'Everything you may read is in your working folder. Work only there; open no other path.';

export type TestsBriefInput = {
  /** the phase number as typed */
  n: string;
  /** what is tested: "phase 7" (the default), or "these screens" for an audit with no phase */
  label?: string;
  /** what the requirements were read from (acceptSpec().read) */
  read: string;
  /** the SPEC was missing: the requirements are the roadmap's goal and success criteria */
  thin: boolean;
  /** the knowledge base is in the room */
  domain: boolean;
  /** the personas file is in the room (PERSONAS.md; unset = no) */
  personas?: boolean;
  /** the room's path, for a fallback helper whose working folder is elsewhere ('' = the working folder) */
  room: string;
  max: number;
  /** the requirement ids REQUIREMENTS.md lists (unset / [] = none found: req: quotes the requirement, as before) */
  reqIds?: string[];
};

const PERSONAS_ITEM = '\n- PERSONAS.md — the people who use the app, and their world (places, records, real-looking values)';
const PERSONAS_RULE = '\nOnly the requirements decide pass or fail, never PERSONAS.md.';

/** Run 1: write the tests. Ends with a newline. */
export function testsBrief(b: TestsBriefInput): string {
  const ids = b.reqIds ?? [];
  const idRule = ids.length > 0
    ? `\n- Every requirement has an id (${ids.length > 4 ? `${ids.slice(0, 3).join(', ')} … ${ids[ids.length - 1]}` : ids.join(', ')}), listed at the end of REQUIREMENTS.md.\n  Each id is named by at least one scenario's req: line or one "Cannot test" line; an answer\n  that leaves an id out is sent back.`
    : '';
  const reqLine = ids.length > 0 ? `req: ${ids[0]} "<the requirement it tests, quoted from REQUIREMENTS.md>"` : 'req: "<the requirement it tests, quoted from REQUIREMENTS.md>"';
  const cannotLine = ids.length > 0 ? `- ${ids[ids.length - 1]} "<the requirement>" — <why no screen shows it>` : '- "<the requirement>" — <why no screen shows it>';
  const kb = b.domain ? '\n- domain/ — the project\'s knowledge base. A fact marked `disputed` or `replaced` is not a fact.' : '';
  const people = b.personas === true ? PERSONAS_ITEM : '';
  const peopleRule = b.personas === true
    ? `\n- The people in PERSONAS.md are the people of these scenarios: act as the person the scenario is
  about. When a form needs a value the requirement does not give, take a name, a place or a figure
  from their world instead of inventing one; a record the test makes still starts with UAT (e.g.
  UAT Omar Hassan). Only the requirements decide pass or fail, never PERSONAS.md.`
    : '';
  const thin = b.thin ? '\nThe requirements are thin (no agreed requirements file, only the goal and success criteria):\ntest what they say, and say under "Cannot test" what they leave open.\n' : '';
  return `${who(b.n, b.label)}

${where(b.room)} It holds:
- REQUIREMENTS.md — what was agreed (read from: ${b.read})
- JOBS.md — who uses these screens, and the jobs they come to do
- PAGES.md — the pages and their paths
- PICTURES.md and pictures/ — pictures of the screens as they are now: what is on each screen,
  and what the buttons and fields are called${kb}${people}
${thin}
Do not edit or create any file. Do not praise. Do not guess how the code works.

Write the test scenarios you would walk before saying yes:
- Every requirement gets at least one scenario, or a line under "## Cannot test on a screen".${idRule}
- Use the agreed requirements and their examples as the expected behavior. A comparator
  in the knowledge base can help you understand a workflow. If an expected outcome is
  still open, report the gap under "## Cannot test on a screen".
- A scenario is only for what a picture of these pages, at one screen size, can show. A
  requirement no picture can settle goes under "## Cannot test on a screen" once, with the
  reason, never as a scenario: how it looks on another device or screen size, color contrast
  or other accessibility measures, speed or load, a production build or deploy, an email, a
  text message or a notice sent, what happens later or overnight, data in another system,
  logs, security, or anything only the code or the database shows.
- For each rule, one scenario walks the way it most often goes wrong (a date in the past, an
  empty field, the same thing twice, a value over a limit, the wrong kind of user).
- At most ${b.max} scenarios. Fewer is fine when the requirements are few.
- Name everything by the words the screen shows (the pictures show them). Never a code name,
  a CSS selector or a guess at a hidden field.
- Made-up data starts with UAT (e.g. UAT Ada Lovelace): the test really changes the app's data.${peopleRule}
- Each scenario starts fresh on a page (a path from PAGES.md or one the pictures show), already
  signed in. Never write a password, a key, or {env:…}.
- Use one visible label or cell per "see:" line. Combining several table cells into one
  phrase can stop the walk. Check row position and relationships in the pictures.

The steps, one per line, these verbs only:
${ACCEPT_STEPS.join('\n')}

Answer in exactly this form, with nothing before it:

## Scenarios

### A1: <what must hold, in the owner's words>
${reqLine}
start: /<path>
- click: <…>
- see: <…>

### A2: <…>

## Cannot test on a screen

${cannotLine}

Write "None." under "## Cannot test on a screen" when every requirement has a scenario, and
"None." under "## Scenarios" when no requirement can be seen on a screen.
`;
}

export type JudgeBriefInput = {
  n: string;
  label?: string;
  /** the ids to judge, in order: the scenarios, then the "cannot test" lines */
  ids: string[];
  /** the ids that are "cannot test" lines */
  cannot: string[];
  /** a retry may be asked for (not in the retry round: a second miss is unclear) */
  retry: boolean;
  room: string;
  /** the scenarios already judged whose screens did not change since: not asked (unset = none) */
  already?: string[];
  /** the scenarios whose walk stopped before its end: they cannot pass (unset = none) */
  stopped?: string[];
  /** the personas file is in the room (PERSONAS.md; unset = no) */
  personas?: boolean;
};

/** Run 2: judge the pictures. Ends with a newline. */
export function judgeBrief(b: JudgeBriefInput): string {
  const retryRule = b.retry
    ? `- retry — your steps were wrong (a wrong name, a wrong page), and the thing may well be there.
  Write the new steps under "## Retry". Only for a scenario, once; a second miss is unclear.`
    : '- (no retry now: these scenarios were already walked a second time — a miss is unclear)';
  const retrySection = b.retry
    ? `

## Retry

### A2: <the same name>
req: "<the same requirement>"
start: /<path>
- <the new steps>

Write "None." under "## Retry" when no line says retry.`
    : '';
  const al = b.already ?? [];
  const already =
    al.length > 0
      ? `\n${al.join(', ')} ${al.length === 1 ? 'is' : 'are'} already judged: walked again, ${al.length === 1 ? 'its' : 'their'} pictures are the same as when judged,\nso ${al.length === 1 ? 'its verdict stands' : 'their verdicts stand'}. ${al.length === 1 ? 'It is' : 'They are'} not asked: write no line for ${al.length === 1 ? 'it' : 'them'}.`
      : '';
  const st = b.stopped ?? [];
  const stopped =
    st.length > 0
      ? `\n${st.join(', ')} stopped before ${st.length === 1 ? 'its' : 'their'} end (a step could not be done; WALK.md says where and why):\n${st.length === 1 ? 'it' : 'they'} cannot pass — fail when the thing is not there, unclear when the pictures do not settle it${b.retry ? ', retry when your steps were wrong' : ''}.`
      : '';
  const cannot = b.cannot.length > 0 ? `\n${b.cannot.join(', ')} ${b.cannot.length === 1 ? 'is a "cannot test" line' : 'are "cannot test" lines'}: judge ${b.cannot.length === 1 ? 'it' : 'them'} from what any picture shows; mostly unclear.` : '';
  return `${who(b.n, b.label)}

You wrote the test scenarios in SCENARIOS.md from the requirements. The toolkit walked each one
in a browser, signed in, and took a picture after each step.

${where(b.room)} It holds:
- REQUIREMENTS.md — what was agreed
- SCENARIOS.md — your scenarios, and the requirements you said no screen shows
- WALK.md — for each scenario: walked to the end, or where it stopped and why; then each picture
  with the step it follows
- walk/ — the pictures
- JOBS.md, PAGES.md — who uses the screens, and the pages${b.personas === true ? PERSONAS_ITEM : ''}

Open the pictures and look at them yourself. Judge only what they show. Never "it probably works".${b.personas === true ? PERSONAS_RULE : ''}
When the agreed requirement leaves the expected outcome open, say what remains unresolved
and mark the result unclear.
Do not edit or create any file.

Write exactly one line for each of: ${b.ids.join(', ')}.${cannot}${stopped}${already}

- pass — the pictures show the requirement holds
- fail — they show it does not, or a step could not be done because the thing is not there
${retryRule}
- unclear — it cannot be seen on a screen, or the pictures do not settle it

Each line says what you saw and names the picture that shows it: a file in walk/ from that
scenario's own walk (a1-….png for A1, a2-….png for A2; a "cannot test" line may name any). "-" only
for unclear or retry.

Answer in exactly this form, with nothing before it:

## Results

- A1 | pass | <what the picture shows> | a1-4.png
- A2 | fail | <what the picture shows> | a2-3.png
- A3 | unclear | <why the pictures do not settle it> | -${retrySection}
`;
}

/** the send-back: the answer could not be used; the reviewer answers once more */
export function sendBack(brief: string, answer: string, problems: string[]): string {
  return `${brief}
---

Your last answer could not be used:
${problems.slice(0, 20).map((p) => `- ${p}`).join('\n')}

Your last answer was:

${answer.trim()}

---

Answer again, in exactly the form asked above, with nothing before it.
`;
}
