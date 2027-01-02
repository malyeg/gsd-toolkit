// src/foreman.ts — what gsdt-foreman decides, as functions without side effects. gsdt-flow-next is the only one
// that knows the order: the step comes from there, never from here. docs/plan-foreman-part1.md.
// Tests: tests/ts/p22-foreman.test.ts.

/** a try that left step, note and phase files as they were, and all tries of one step */
import { uatResults } from './uat.ts';
import { ownLabels } from './findings.ts';
import { beforeOf, leaveKey } from './foreman-leave.ts';
import type { Answer, Ask, Question } from './questions.ts';

export const LIMITS = { same: 3, tries: 8, unsaid: 2, nothing: 2, /** this often the same kind of job, and this many of such jobs together, since the owner said something */ again: 6, loop: 12 };
/** what comes after the build (docs/plan-foreman-part2.md); the order is gsdt-flow-next's, not this list's */
export const LATE = ['summary-coverage', 'verifier', 'gaps', 'ui-check', 'ui-look', 'ux-audit', 'acceptance', 'verify-work', 'code-review', 'uat-refresh', 'ui-review', 'design-validate', 'ui-agree', 'ui-approve', 'validate', 'secure'];

const short = (t: string, max = 180): string => (t.length <= max ? t : `${t.slice(0, max).replace(/\s+\S*$/, '')} …`);
/** one thing found and put off (putOffItems: `<page> <width> <rule>: <words>`, or a row of the audit): what it is, then where */
export function leftItem(x: string): string {
  const c = x.split('|').map((y) => y.trim());
  if (c.length >= 9) return `${short(c[5]!)} (${c[0]}, ${c[1]})`;
  const m = /^(\S+ [^:]*[A-Z]\d+): (.*)$/s.exec(x.replace(/; (?:outside|to-do): .*$/s, ''));
  return m === null ? short(x) : `${short(m[2]!)} (${m[1]})`;
}
/**
 * What the owner reads at the yes to the screens: one short line for each thing that is left as it is.
 * `off` = putOffItems (src/ui-loop.ts), `yours` = the lines with the owner's word (exceptionLines).
 */
export function leftWords(off: string[], yours: string[]): string {
  const todos = new Set<string>();
  // a serious one in a row of small ones is not seen
  const serious: string[] = [], later = off.flatMap((x) => {
    const todo = /\bto-do: ([^\s|]+)/.exec(x)?.[1];
    if (todo !== undefined) todos.add(todo);
    const c = x.split('|').map((y) => y.trim());
    if (c.length < 9 || !/^(?:high|critical)$/i.test(c[1] as string)) return [`  - ${leftItem(x)}`];
    serious.push(`  - ${c[0]} (${c[1]}), on ${c[2]}: ${short(c[5] as string, 240)}`);
    return [];
  });
  const kept = yours.map((x) => {
    const said = /\bowner:[^:]*:\s*(.*?)[\s|]*$/i.exec(x)?.[1] ?? '';
    const cells = x.split('|').map((c) => c.trim()).filter((c, i) => c !== '' || i > 0);
    const line = /^\W*([A-Z]+-?\d+): \w+ — (.*?); owner:/.exec(x);
    // ID | severity | screen | steps | evidence | impact | remedy | state | retest or owner
    const what = cells.length >= 9 ? `${cells[0]}: ${short(cells[5]!)}` : line !== null ? `${line[1]}: ${short(line[2]!)}` : short(x.trim());
    return `  - ${what}${/[.…]$/.test(what) ? '' : '.'} You said: ${short(said)}`;
  });
  return [
    ...(serious.length === 0 ? [] : ['Serious, and left for later:', ...serious]),
    ...(later.length === 0 ? [] : ['Found, and left for later:', ...later]),
    ...(todos.size === 0 ? [] : [`  Saved in ${[...todos].join(', ')}`]),
    ...(kept.length === 0 ? [] : ['Left as it is, on your word:', ...kept]),
  ].join('\n');
}

/**
 * What the sheet of the requirements says about screens, in the one form the job is told to write: a single line
 * `Screens: yes|no — <where it is written>` above the owner's answers. Anything else = not clear, and the step
 * ui-decision asks as ever. The owner's own words under "## Your answers" are never read for it.
 */
export function sheetScreens(sheet: string): { has: 'yes' | 'no'; from: string } | null {
  const lines = (sheet.replace(/\r\n/g, '\n').split(/^## Your answers[ \t]*$/m)[0] ?? '').split('\n').filter((l) => /^\s*screens\s*:/i.test(l));
  const m = lines.length === 1 ? /^Screens: (yes|no) — (\S.*)$/.exec(lines[0] as string) : null;
  return m === null ? null : { has: m[1] as 'yes' | 'no', from: (m[2] as string).trimEnd() };
}

/** what comes before the review (2b); in what order is gsdt-flow-next's */
export const EARLY = ['study', 'draft', 'gap-review', 'approve', 'discuss', 'keep', 'stack-context', 'ui-decision', 'design-system', 'layout', 'ui-phase', 'plan'];

/** these come before the plan or between two groups of the build, and again after it */
const TWICE = ['design-validate', 'ui-agree'];
export const isLate = (step: string, built = true): boolean => LATE.includes(step) && (built || !TWICE.includes(step));

/** before the build these draw a page, photograph or try one: they may ask for the browser beside the job, as the late steps do */
const DRAWS = ['design-system', 'layout', 'design-validate', 'ui-phase', 'ui-agree'];
export const browses = (kind: string, built: boolean): boolean => DRAWS.includes(kind) || kind === 'execute' || kind === 'mend' || isLate(kind, built);

/** What an answer of the owner writes down, by code and never by a job: the step that may ask for it, the command, the
    files it writes, the files the answer is about, and what the owner reads beside the choice. */
export type Rec = { steps: string[]; /** null = no command: src/foreman-leave.ts writes it */ cmd: 'ui' | 'accept' | 'reqs' | null; args: (n: string, by: string) => string[]; files: string[]; over: string[]; says: string };
const RECORDS: Record<string, Rec> = {
  // asked by code only; the owner reads the draft itself, so it counts as it is written
  reqs_approved: { steps: [], cmd: 'reqs', args: (n, by) => ['approve', n, '--as-written', 'the owner read the requirements themselves, with their answers in them', '--by', by], files: ['SPEC-APPROVAL.md', 'SPEC.md', 'REQS-DRAFT.md'], over: ['REQS-DRAFT.md', 'REQS-SHEET.md', 'SPEC.md'], says: 'your yes to the requirements' },
  // the same yes with the other level of the foreman (src/foreman-level.ts): a choice only its own question has
  ...Object.fromEntries((['brave', 'careful'] as const).map((level) => [`reqs_approved_${level}`, { steps: [], cmd: 'reqs', args: (n: string, by: string) => ['approve', n, '--as-written', 'the owner read the requirements themselves, with their answers in them', '--by', by, '--level', level], files: ['SPEC-APPROVAL.md', 'SPEC.md', 'REQS-DRAFT.md'], over: ['REQS-DRAFT.md', 'REQS-SHEET.md', 'SPEC.md'], says: 'your yes to the requirements' } satisfies Rec])),
  screens_yes: { steps: ['ui-decision'], cmd: 'ui', args: (n, by) => ['screens', n, 'yes', '--by', by], files: ['SCREENS.md'], over: ['SPEC.md', 'BRIEF.md', 'CONTEXT.md'], says: 'that this phase has screens' },
  screens_no: { steps: ['ui-decision'], cmd: 'ui', args: (n, by) => ['screens', n, 'no', '--by', by], files: ['SCREENS.md'], over: ['SPEC.md', 'BRIEF.md', 'CONTEXT.md'], says: 'that this phase has no screens' },
  // everything that is on the sheet; the sheet itself: QuestionSet.shown
  screens_approved: { steps: ['ui-approve'], cmd: 'ui', args: (n) => ['approve', n], files: ['UI-APPROVAL.md', 'UI-ROUNDS.md'], over: ['UI-CHECK.md', 'UI-LOOK.md', 'UI-REVIEW.md', 'UX-AUDIT.md', 'ACCEPTANCE.md'], says: 'your yes to the screens' },
  // the yes to the screens holds: only the files that nobody reviewed are asked about (src/late.ts)
  files_left: { steps: [], cmd: 'ui', args: (n, by) => ['approve', n, '--left', by], files: ['UI-APPROVAL.md'], over: ['UI-CHECK.md', 'UI-LOOK.md', 'UI-REVIEW.md', 'UX-AUDIT.md', 'ACCEPTANCE.md'], says: 'that files nobody reviewed stay as they are' },
  screens_agreed: { steps: ['ui-agree'], cmd: 'ui', args: (n, by) => ['agree', n, '--by', by], files: ['UI-AGREED.md'], over: ['UI-SPEC.md', 'DESIGN-REVIEW.md', 'plan-changes'], says: 'your yes to the changed words of the screens, as UI-SPEC.md says them now' },
  repair_round: { steps: ['ui-look', 'ux-audit'], cmd: 'ui', args: (n, by) => ['repair', n, '--by', by], files: ['UI-ROUNDS.md'], over: ['UI-LOOK.md', 'UX-AUDIT.md'], says: 'your word for one more round of repairs' },
};
export function recordOf(records: string | undefined): Rec | null {
  const id = /^accept_fail:(A\d+)$/.exec(records ?? '')?.[1];
  if (id !== undefined) return { steps: ['acceptance', 'verify-work'], cmd: 'accept', args: (n, by) => ['overrule', n, id, '--by', by], files: ['ACCEPTANCE.md'], over: ['ACCEPTANCE-TESTS.md', 'UI-CHECK.md', `ACCEPTANCE.md#${id}`], says: `that you accept the failed line ${id} of the owner test as it is` };
  // the files it is about: overAsks (src/foreman-run.ts), with the finding itself
  const key = leaveKey(records), code = /^(CR|BL|WR|IN)-/.test(key);
  if (key !== '') return { steps: code ? ['code-review', 'gaps', 'verifier', 'execute', 'verify-work'] : ['ui-look', 'ux-audit', 'design-validate', 'ui-approve', 'ui-agree' /* these two: the job that mends what the owner said there */], cmd: null, args: () => [], files: [], over: [], says: `that ${key} of the ${code ? 'code review' : 'look at the screens'} stays as it is` };
  // only code makes this choice (withGroup), and recordLeaves writes it
  const group = beforeOf(records);
  if (group > 0) return { steps: ['design-validate'], cmd: null, args: () => [], files: [], over: [], says: `that ${records?.split(':')[1]} of the design review is mended before group ${group} is built` };
  return records === undefined ? null : (RECORDS[records] ?? null);
}
/** what a job may ask for: never the yes to the screens, that question is the foreman's own */
export const JOB_RECORDS = '^(screens_yes|screens_no|screens_agreed|repair_round|accept_fail:A[0-9]+|leave:[A-Z]+-?[0-9]+( \\S+ [0-9]+(px)?)?)$';
/** The yeses of the owner that a skill may want in this step, as the job is told of them: only those `steps` above lets it ask for. */
export const yesesOf = (step: string): string[] => [['screens_agreed', 'screens_agreed (gsdt-ui agree)'], ['repair_round', 'repair_round (gsdt-ui repair --by)'], ['accept_fail:A1', 'accept_fail:<A-id> (gsdt-accept overrule; one question for each line)']]
  .flatMap(([k, says]) => (recordOf(k)?.steps.includes(step) === true ? [says as string] : []));
/** What is wrong with what a job wants written down; '' = nothing. */
export const recordsProblem = (ask: Ask[], step: string): string => (ask.filter((q) => q.options.some((o) => o.records === 'screens_agreed')).length > 1 ? 'the changed screens are one question, with every change in it: the yes covers them all' : '') || ask.flatMap((q) => q.options).flatMap((o) => (o.records === undefined || (new RegExp(JOB_RECORDS).test(o.records) && recordOf(o.records)?.steps.includes(step) === true) ? [] : [`"${o.label}" would record ${o.records}, and ${step} cannot`])).join('; ');

export type Facts = {
  /** from gsdt-flow-next */
  step: string;
  /** hash of the review the owner has to have seen; '' = there is none */
  review: string;
  /** the questions about exactly this review are saved */
  asked: boolean;
  /** and all of them are answered */
  answered: boolean;
  /** the review was folded in by hand before the foreman first ran on this phase */
  handBefore: boolean;
  /** tries in a row that changed nothing; tries of this step, without those that finished a plan */
  same: number; tries: number;
  /** jobs that send each other back and forth (triesOf); '' = none */
  loop?: string;
  /** … and each of this many rounds changed the code */
  rounds?: number;
  /** of these, at the end: review rounds that did not say that the reviewer saw all plans (unsaid in src/foreman-rounds.ts) */
  unsaid?: number;
  /** of these, at the end: checks of the findings that say there is nothing to ask the owner */
  nothing?: number;
  /** the last try says a tool was refused, and it changed nothing */
  blocked?: boolean;
  /** foreman_until in .gsd.conf: 'execute' = stop after the build */
  until?: string;
  /** the owner looked at these very screens and said what is wrong */
  saidNo?: boolean;
  /** step replan of a plan that is not ready to build (planOpen): its open faults are not asked yet, asked, or answered */
  faults?: 'new' | 'asked' | 'answered';
  /** step replan because of a no to what the plan changes in the agreed screens: the words are there, nobody is asked */
  refused?: boolean;
  /** … and Claude Code itself had refused something in it. That need not be why it gave up: its own words say that */
  denied?: boolean;
  /** the build is over: every plan has its SUMMARY, but for one that closes a gap. false between two groups of a phase */
  built?: boolean;
  /** the sheet of the requirements holds the owner's answers, committed: only the yes is open */
  sheetReady?: boolean;
};
export type Next = { do: 'ask' | 'review' | 'prepare' | 'wait' | 'job' | 'approve' | 'mend' | 'stuck' | 'stop' | 'finish'; why: string };

/** how many checks of the findings at the end of these jobs had nothing to ask the owner */
type Ran = { kind: string; step: string; moved: boolean; started: string; plans?: number; /** the plans that were still to build after it */ open?: number; round?: string; further?: boolean; /** it changed files outside .planning */ code?: boolean };
/**
 * How often a step was tried for nothing. `all` = the jobs of the phase that ran, in their order; `from` = when the owner said "try again" about this step; `word` = their last word about anything.
 * `recs`: its jobs since another step moved the phase on, for then it did its work and is asked for anew. `tries`: of these the ones since `word` that finished nothing (a plan, a review round,
 * a group of plans).
 * `loop`: kinds of jobs that run again and again since `word`. Each of them moves something, so only their number shows that they send each other back. The count begins anew whenever fewer plans are
 * left to build than ever since the build began: that comes to an end by itself, and it is the work going on. A plan that a job adds and another one builds brings it no further, so each circle
 * has an end, in the middle of a build too. Rounds of one review, or groups of plans, one after the other are one job here. `rounds`: how many rounds of it there were, when each of them changed the code; else 0.
 */
export function triesOf<T extends Ran>(all: T[], step: string, from: string, word: string): { recs: T[]; tries: number; loop: string; rounds: number } {
  const built = (r: T): boolean => (r.plans ?? 0) > 0, part = (r: T | undefined): boolean => r !== undefined && (r.round !== undefined || r.further === true);
  const recs = all.slice(all.findLastIndex((r) => r.step !== step && r.moved) + 1).filter((r) => r.step === step && r.started > from);
  let least = Infinity, on = '';
  for (const r of all) if ((least < Infinity || built(r)) && (r.open ?? Infinity) < least) [least, on] = [r.open as number, r.started];
  const since = all.filter((r) => r.started > word && r.started > on);
  const count = since.filter((r, i) => !(part(r) && part(since[i - 1]) && since[i - 1]?.kind === r.kind));
  const often = [...new Set(count.map((r) => r.kind))].map((kind) => ({ kind, n: count.filter((r) => r.kind === kind).length })).filter((x) => x.n >= LIMITS.again);
  const loop = often.length < 2 || often.reduce((t, x) => t + x.n, 0) < LIMITS.loop ? '' : often.map((x) => `${x.kind} (${x.n} times)`).join(', ');
  const starts = count.flatMap((r, i) => (r.kind === often[0]?.kind ? [i] : [])), coded = starts.map((at, i) => count.slice(at, starts[i + 1]).some((r) => r.code === true));
  return { recs, tries: recs.filter((r) => r.started > word && !built(r) && !part(r)).length, loop, rounds: loop !== '' && coded.slice(0, -1).every(Boolean) ? coded.filter(Boolean).length : 0 };
}
export const nothingAsked = (jobs: { kind: string; result: string; moved: boolean }[]): number => jobs.length - 1 - jobs.findLastIndex((r) => r.moved || r.kind !== 'prepare' || r.result !== 'moved_on');

export function decide(f: Facts): Next {
  if (f.step === 'done') return f.until === 'execute' ? { do: 'stop', why: 'ready to finish: gsdt-finish is yours' } : { do: 'finish', why: 'ready to finish' };
  // it never holds a phase, and its video belongs outside the worktree, where a job cannot write
  if (f.step === 'film' && f.until !== 'execute') return { do: 'finish', why: 'ready to finish. The video of the phase is not made (step film)' };
  const late = isLate(f.step, f.built);
  if (late && f.until === 'execute' && f.built !== false) return { do: 'stop', why: `the next step is ${f.step}, and foreman_until = execute stops after the build` };
  const early = EARLY.includes(f.step) || (!late && TWICE.includes(f.step));
  // a job may not touch STACK-CHOICE.md at all (ownerFiles), so none can fill it in
  if (f.step === 'stack') return { do: 'stop', why: 'the next step is stack: the tech stack is chosen with you, by hand (the gsdt-stack skill)' };
  if (!late && !early && !['review', 'replan', 'last-look', 'execute'].includes(f.step)) return { do: 'stop', why: `the next step is ${f.step || 'not known'}: not one the foreman does yet` };
  const needsYes = f.step === 'replan' || (f.step === 'execute' && !f.handBefore);
  if (needsYes && f.review === '') return { do: 'stop', why: 'there is no review the owner could have answered' };
  if (f.faults === 'new') return { do: 'ask', why: 'the plan is written, but not ready to build' };
  if (f.faults === 'asked') return { do: 'wait', why: 'the owner has not answered yet' };
  const said = f.answered || f.faults === 'answered' || (f.faults === undefined && f.refused === true);
  if (needsYes && !said && f.asked) return { do: 'wait', why: 'the owner has not answered yet' };
  if (f.blocked === true && f.faults === undefined && f.denied === true) return { do: 'stuck', why: 'the job gave up' };
  if (f.blocked === true && f.faults === undefined) return { do: 'stuck', why: 'the job was refused something it needs, and another try would be too' };
  if ((f.unsaid ?? 0) >= LIMITS.unsaid) return { do: 'stuck', why: 'the reviewer was asked twice, and does not say of each plan that it read it and what it found there' };
  if (needsYes && !said && (f.nothing ?? 0) >= LIMITS.nothing) return { do: 'stuck', why: 'the findings were checked twice, and both times there was nothing to ask you. But no answer to this review is known here, and without one nothing is built. You can say in your words what you want: for example "ask me about every finding", or what you decided before; the next check gets them and asks you' };
  if (f.same >= LIMITS.same) return { do: 'stuck', why: `${f.same} tries changed nothing` };
  if (f.tries >= LIMITS.tries) return { do: 'stuck', why: `${f.tries} tries of ${f.step}` };
  if (f.step === 'approve' && f.sheetReady === true && f.saidNo !== true) return { do: 'approve', why: 'the owner reads the requirements' };
  // ui-agree: only after a no to the joined question, which is about the built screens too
  if (f.step === 'ui-agree' && f.saidNo === true) return { do: 'mend', why: 'the owner said what is wrong with the screens or their words' };
  if (f.step === 'ui-approve') return f.saidNo === true ? { do: 'mend', why: 'the owner said what is wrong with the screens' } : { do: 'approve', why: 'the owner looks at the screens' };
  if ((f.loop ?? '') !== '') return { do: 'stuck', why: (f.rounds ?? 0) > 0 ? `${f.rounds} rounds of the same jobs since you last said something, and each of them changed the code: ${f.loop}. Either they find something new each time, or they undo each other's work` : `the work goes back and forth with nothing new for you: ${f.loop}` };
  if (needsYes && !said) return { do: 'prepare', why: 'the findings are checked and the questions written' };
  return f.step === 'review' ? { do: 'review', why: 'no review of these plans yet' } : { do: 'job', why: '' };
}

/** What the owner said when the replan was stuck. `takes`: of the findings left out before that these words name, those the
    owner takes in after all. Code cannot tell "keep F2 out" from "do F2 too", so the owner is asked (namedNo). */
export type Later = { words: string; takes?: string[] };
type Told = { q: Question; a: Answer | null }[];
/** `own` = what the owner said, nothing else: a decline is quoted as theirs. `full` = the same for gsdt-plan, with what is
    not the owner's word in [ ]: the question, the text of the choice (ownerWords in src/findings.ts takes them apart again) */
type Word = { own: string; full: string };
const word = (own: string, before = '', after = ''): Word => ({ own, full: `${before}${ownLabels(own)}${after}` });
type Said = Map<string, { no: boolean; words: Word[] }>;
const namedIn = (w: string): string[] => [...new Set((w.match(/\bF\d+\b/gi) ?? []).map((x) => x.toUpperCase()))];

function saidOf(told: Told, later: Later[], ids: string[], eye: (at: number, no: string[]) => void = () => {}): Said {
  const out: Said = new Map(), rest: Word[] = [];
  for (const { q, a } of told) {
    if (a === null) continue;
    const o = q.options[a.choice - 1], note = (x: string): string => x.replace(/\[/g, '(').replace(/\]/g, ')');
    const how = (before = ''): Word => (o === undefined ? word(a.words, before) : word(o.label, before, ` [the choice says: ${note(o.effect)}]`));
    const its = (q.findings ?? []).filter((id) => ID.test(id));
    if (its.length === 0) rest.push(how(`[asked: ${note(q.text)}] `));
    for (const id of its) {
      const no = o?.leaves_out?.includes(id) === true;
      out.set(id, { no, words: [no ? word(a.words) : how()] });
    }
  }
  later.forEach((l, at) => {
    const named = namedIn(l.words).filter((id) => out.has(id) || ids.includes(id));
    if (named.length === 0) rest.push(word(l.words));
    eye(at, named.filter((id) => out.get(id)?.no === true));
    for (const id of named) {
      const was = out.get(id) ?? { no: false, words: [] };
      const back = was.no && l.takes?.includes(id) === true;
      out.set(id, { no: was.no && !back, words: [...was.words.map((w, i) => (back && i === 0 ? { own: w.own, full: `[first left out] ${w.full}` } : w)), word(l.words)] });
    }
  });
  if (rest.length > 0) for (const id of ids) if (!out.has(id)) out.set(id, { no: false, words: [] });
  const all = [...out.values()], to = all.some((x) => !x.no) ? all.filter((x) => !x.no) : all;
  for (const x of to) x.words.push(...rest);
  return out;
}

/** The owner's answers for gsdt-plan, finding by finding: `--decline` leaves one out, `--owner` says how. Later words that
    name findings go to those, any other to all that go in. A no stays one until the owner takes the finding in.
    `ids`: all findings, also those no question named. */
export const planWords = (told: Told, later: Later[] = [], ids: string[] = []): string[] =>
  [...saidOf(told, later, ids)].flatMap(([id, x]) => [x.no ? '--decline' : '--owner', `${id}: ${x.words.map((w) => (x.no ? w.own : w.full)).join('. Also: ')}`.replace(/\s+/g, ' ')]);

/** The first later words that name a finding left out, with nothing said yet on whether it goes in now; null = none. */
export function namedNo(told: Told, later: Later[]): { at: number; ids: string[] } | null {
  let hit: { at: number; ids: string[] } | null = null;
  saidOf(told, later, [], (at, ids) => { if (hit === null && ids.length > 0 && later[at]?.takes === undefined) hit = { at, ids }; });
  return hit;
}
const ID = /^F\d+$/;

/** gsdt-plan takes the answers by finding: one in no question would lose its answer, one in two would get two. '' = all right. */
export function findingsProblem(ask: Ask[], ids: string[]): string {
  const all = ask.flatMap((q) => q.findings ?? []);
  return [
    ...ids.flatMap((id) => { const n = all.filter((x) => x === id).length; return n === 1 ? [] : [`${id} is in ${n === 0 ? 'no question' : `${n} questions`}, and it belongs to exactly one`]; }),
    ...[...new Set(all)].filter((x) => !ids.includes(x)).map((x) => `there is no finding ${x}`),
    ...ask.flatMap((q) => q.options.flatMap((o) => (o.leaves_out ?? []).filter((x) => q.findings?.includes(x) !== true).map((x) => `"${o.label}" leaves out ${x}, which its question is not about`))),
  ].join('; ');
}

/** How gsdt-plan ended, as a job says it. 3 = the plans are written, and the step is open still. */
export function planEnd(code: number | null, text: string, record: unknown, now = Date.now()): { result: string; said: string; until: number; cost: number | null; tokens: number | null } {
  const t = (record as { totals?: { cost_usd?: unknown; tokens?: Record<string, unknown> } | null } | null)?.totals;
  const tokens = Object.values(t?.tokens ?? {});
  return {
    result: code === 0 ? 'moved_on' : code === 3 ? 'blocked' : 'failed', said: text.trim().slice(-1500),
    until: code !== 0 && /hit your .*limit|usage limit/i.test(text) ? now + 15 * 60_000 : 0,
    cost: typeof t?.cost_usd === 'number' ? t.cost_usd : null, tokens: tokens.length > 0 && tokens.every((x) => typeof x === 'number') ? (tokens as number[]).reduce((s, x) => s + x, 0) : null,
  };
}

/** The checks of the phase's UAT files that nobody passed: skipped, pending, blocked, or with no result. */
export function untested(pd: string, p: string): string[] {
  return uatResults(pd, p).filter((x) => !['pass', 'passed', 'issue'].includes(x.result)).map((x) => `${x.title} (${x.result || 'no result'})`);
}

/** what a job's stream shows of its price: dollars for one weighted token of each model, when it ended with a price; else the weighted tokens */
export type Spent = { rates?: Record<string, number>; used?: Record<string, number> };
/**
 * Claude tells the price only at the end, so a job that was cut tells none. But each message tells what it read, and a model's price for reading
 * (new 1, from the cache a tenth, into it 1.25, or 2 when it is kept an hour) is nearly all of a long job. What it wrote is not told rightly in the stream: it is in
 * the rate, which comes from finished jobs of the same model. Tried on 118 finished jobs over $1: from 0.7 to 1.2 of the real price, more than half of them within 7 %.
 */
export function spentOf(ev: object[], last: object | undefined): Spent {
  const seen = new Map<string, { model: string; n: number }>(), used: Record<string, number> = {};
  for (const e of ev) {
    const m = (e as { type?: unknown; message?: { id?: unknown; model?: unknown; usage?: Record<string, unknown> } }).message;
    if ((e as { type?: unknown }).type !== 'assistant' || m?.usage === undefined || m.usage === null) continue;
    const u = m.usage, num = (x: unknown): number => (typeof x === 'number' ? x : 0), hour = num((u.cache_creation as Record<string, unknown> | undefined)?.ephemeral_1h_input_tokens);
    seen.set(String(m.id), { model: String(m.model), n: num(u.input_tokens) + 0.1 * num(u.cache_read_input_tokens) + 1.25 * (num(u.cache_creation_input_tokens) - hour) + 2 * hour });
  }
  for (const { model, n } of seen.values()) used[model] = (used[model] ?? 0) + n;
  const end = last as { total_cost_usd?: unknown; modelUsage?: Record<string, { costUSD?: unknown }> } | undefined;
  if (typeof end?.total_cost_usd !== 'number') return Object.keys(used).length === 0 ? {} : { used };
  const rates = Object.fromEntries(Object.entries(end.modelUsage ?? {}).flatMap(([name, x]) => { const model = name.replace(/\[.*$/, ''), n = used[model] ?? 0; return n > 20_000 && typeof x?.costUSD === 'number' ? [[model, x.costUSD / n]] : []; }));
  return Object.keys(rates).length === 0 ? {} : { rates };
}
/** The price of a cut job, from the rate in the middle of each model; null = a model in it has none. */
export function guessedCost(used: Record<string, number>, jobs: Spent[]): number | null {
  const parts = Object.entries(used).filter(([, n]) => n > 0).map(([model, n]) => { const all = jobs.flatMap((j) => j.rates?.[model] ?? []).sort((a, b) => a - b); return all.length === 0 ? null : n * (all[Math.floor((all.length - 1) / 2)] as number); });
  return parts.includes(null) ? null : (parts as number[]).reduce((t, x) => t + x, 0);
}
