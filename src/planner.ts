// src/planner.ts — gsdt-plan's engine (EXPERIMENTAL). Code runs the steps of planning a phase; the AI does
// small bounded jobs with short prompts and returns data, never files:
//   what the phase must prove (phaseItems) → the planner's prompt (plannerPrompt) → the plan as data
//   (PLAN_SCHEMA) → the checks in code (arrange, checkPlan) → only the problems go back (fixPrompt,
//   mergePlan) → three fresh readers with one job each (READERS) → a second look of theirs at what the
//   answers changed (changedText, lookPrompt) → the PLAN.md files (renderPlans, roadmapWithPlans).
// Nothing here knows a language, a framework or a project. src/commands/plan.ts holds the order of the
// steps, git, gsd-core and what is written where. Tests: tests/ts/p21-planner.test.ts.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { startProgram } from './ai-run.ts';
import { chomp, eolOf, git, LEFT_SAID, LEFT_SCREENS, lf, PLAN_OPEN, PLAN_OPEN_SAYS, SCREEN_CHANGES, toEol, wordCount } from './common.ts';
import { planWordsMost } from './context.ts';
import { specExamples } from './domain.ts';
import { throughLink } from './local-files.ts';
import { GROUP_IDS, GROUPS_SUFFIX, groupsFrom, homesOf, plannedGroups } from './plan-groups.ts';
import type { GoneHit, InGroups, Problem } from './plan-groups.ts';
import { normalizePath } from './spawn.ts';

// ── the plan as data ────────────────────────────────────────────────────────

/** one test or check: what it proves, what it starts from, what it must see */
export type Proof = { ids: string[]; by: string; start: string; expect: string };
/** the hard cases of the screens (or stored things) a task changes: each points at a proof, or says why not */
export type Hard = { kind: string; names: string[]; cases: { case: string; by: string; why: string }[] };
export type PlanFile = { path: string; change: string; what: string };
export type PlanTask = {
  id: string; name: string; files: PlanFile[]; read_first: string[]; test_first: string; action: string; creates: string[];
  proves: Proof[]; hard: Hard[]; checks: { command: string; fails_when: string }[]; done: string[]; by_hand: string[];
};
export type OnePlan = {
  id: string; title: string; objective: string; depends_on: string[]; truths: string[];
  links: { from: string; to: string; via: string }[]; tasks: PlanTask[]; wave: number;
  /** the pages of the UI-SPEC it changes: a reading list for its builder, not there = none given */
  pages?: string[];
};
export type Risk = { id: string; kind: string; finding: string; where: string; task: string; dismissed: string };
export type Threat = { boundary: string; category: string; component: string; severity: string; mitigation: string; task: string; accepted: string };
export type NewPackage = { name: string; manager: string; why: string; task: string };
export type Answer = { finding: string; real: boolean; how: string; task: string };
/** what the plan changes in the screens the owner agreed (UI-SPEC): they are asked before anything is built */
export type ScreenChange = { task: string; was: string; now: string; /** nobody asked for it, and the planner kept it when it was asked to take it back */ unasked?: true };
/** a small change of one task: words of its long texts, entries of its lists (by their name), what goes away */
export type TaskChange = Omit<PlanTask, 'id' | 'name' | 'test_first' | 'action'> & { task: string; edits: { field: string; old: string; new: string }[]; drop: { field: string; name: string }[] };
/** a change of the frame of a plan; '' or [] = as it was */
export type FrameChange = Pick<OnePlan, 'id' | 'title' | 'objective' | 'truths' | 'links' | 'pages'>;
export type PlanData = {
  plans: OnePlan[]; risks: Risk[]; threats: Threat[]; new_packages: NewPackage[]; assumptions: string[]; out_of_scope: string[];
  answers: Answer[]; screen_changes?: ScreenChange[];
  /** only in a revision: changed tasks alone, and what goes away */
  tasks?: PlanTask[]; drop_plans?: string[]; drop_tasks?: string[]; changes?: TaskChange[]; plan_changes?: FrameChange[];
  /** what was not of the right type (set by arrange) */
  shape?: string[];
};
export type Finding = { id: string; severity: string; text: string };
/** what the owner said to a finding of the review: leave it out, or how to do it */
/** how the planner says, in an answer to such words, that they hold something which it may not decide: it stands open in the plan then, and is asked before the build */
export const OWNERS = /^\W*the owner decides\b[:,.]?\s*/i;
/** That question, wherever it stands in the answer: in the middle of it only in capitals or with its colon, for a sentence may speak of what the owner decides. What stands before it is the planner's answer. '' = there is none */
export const ownersAsk = (how: string): string => {
  const at = OWNERS.test(how) ? [0] : [/\bTHE OWNER DECIDES\b/, /\bthe owner decides[\s*_]*:/i].map((x) => how.search(x)).filter((x) => x >= 0);
  return at.length === 0 ? '' : how.slice(Math.min(...at)).replace(/\*\*/g, '').trim();
};
/** two questions with the same words, whatever marks stand between them */
export const sameAsk = (a: string, b: string): boolean => { const plain = (t: string): string => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(); return plain(a) === plain(b); };
/** `by`: gsdt-foreman settled it itself (brave). Never written as the owner's word; `declined` then means left out, `later` put to the end and not judged wrong. */
export type OwnerWord = { finding: string; declined: boolean; words: string; by?: 'foreman'; later?: boolean; /** the words of a review beside its numbered findings: a job saw no concern there, the planner reads and answers them all the same */ rest?: boolean };

const S = { type: 'string' } as const;
const list = (items: unknown): object => ({ type: 'array', items });
const obj = (properties: Record<string, unknown>): object => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const say = (description: string): object => ({ type: 'string', description });

/** what goes wrong most often, by what is changed; checkPlan wants every one answered */
export const HARD: Record<'screen' | 'write', string[]> = {
  screen: ['long text', 'many items', 'no items', 'small screen', 'large text', 'other language', 'keyboard and focus', 'spoken words', 'waiting', 'failed answer', 'late answer'],
  write: ['two at once', 'same request twice', 'no right', 'old data'],
};

const TASK_LISTS = {
  files: list(obj({ path: say('from the repo root'), change: { type: 'string', enum: ['create', 'modify', 'delete'] }, what: say('what this file gets') })),
  read_first: { ...list(S), description: 'other files the builder must read before the change' },
  creates: { ...list(S), description: 'new functions, types, flags, tables, routes' },
  proves: list(obj({
    ids: { ...list(S), description: '[] for a test that only proves a hard case' },
    by: say('the test or check that proves these ids, by name'),
    start: say('what it starts from: the fixture or helper by name or the plain values, who is signed in, the steps before'),
    expect: say('the exact thing its assertion looks at: a value, a text, a status, a row that is not there'),
  })),
  hard: {
    ...list(obj({
      kind: { type: 'string', enum: ['screen', 'write'] },
      names: { ...list(S), description: 'the screens by their path (several when they look and behave the same), or the stored thing' },
      cases: list(obj({ case: { type: 'string', enum: [...HARD.screen, ...HARD.write] }, by: say('the `by` of a proof in this plan, or ""'), why: say('why the case cannot happen here, or ""') })),
    })),
    description: 'one entry per screen or stored thing this task changes; [] when it changes none',
  },
  checks: list(obj({ command: say('runs from the repo root, ends by itself, exits non-zero on failure'), fails_when: say('the signal in its output or exit code') })),
  done: { ...list(S), description: '1 to 5 facts that can be checked' },
  by_hand: { ...list(S), description: 'only what no command can check' },
};
const { files, read_first, ...REST } = TASK_LISTS;
const TASK = obj({
  id: say('"1.1", "1.2", …'),
  name: S,
  // the order is the order the model writes in: the files first, then the tests and the change
  files, read_first,
  test_first: say('the failing tests to write first: names, inputs, expected values, and why they fail today; "none: <why>" when no behaviour changes'),
  action: say('the change: exact names, signatures, values, messages, edge cases, what to leave alone and why; no code block'),
  ...REST,
});
const PLAN_PROPS = {
  plans: list(obj({
    id: say('"1", "2", …'),
    title: say('one line for the roadmap: what this plan delivers'),
    objective: say('what a user or caller can do after it, and why'),
    depends_on: list(S),
    truths: { ...list(S), description: '2 to 6 things anyone can observe when the plan is done, with real values' },
    links: { ...list(obj({ from: say('file'), to: say('file'), via: S })), description: 'the connections that break first: 0 to 5' },
    tasks: list(TASK),
  })),
  risks: list(obj({
    id: say('"R1", "R2", …'),
    kind: { type: 'string', enum: ['caller', 'duplicated-rule', 'stored-data', 'permission', 'test-must-change', 'fact-must-change', 'other'] },
    finding: say('what in the code as it is now would break, disagree or be missed'),
    where: say('path:line, path:line'),
    task: say('the id of the task that handles it, or ""'),
    dismissed: say('why no task is needed, or ""'),
  })),
  threats: list(obj({
    boundary: S,
    category: { type: 'string', enum: ['Spoofing', 'Tampering', 'Repudiation', 'Information disclosure', 'Denial of service', 'Elevation of privilege'] },
    component: S,
    severity: { type: 'string', enum: ['critical', 'high', 'medium', 'low'] },
    mitigation: S,
    task: say('the task that does it, or ""'),
    accepted: say('why it is accepted without a task, or ""'),
  })),
  new_packages: list(obj({ name: S, manager: S, why: S, task: S })),
  assumptions: { ...list(S), description: 'where the spec leaves a choice open: the smallest reading, which this plan takes' },
  out_of_scope: list(S),
  screen_changes: { ...list(obj({ task: say('the task that builds it'), was: say('what the agreed screens (UI-SPEC) say now, in their words'), now: say('what they must say instead; "" in a revision takes the entry back') })), description: 'every place where this plan departs from the agreed screens: layout, words, what a press or a key does, what passes a screen test; [] when none' },
  answers: { ...list(obj({ finding: say('its id'), real: { type: 'boolean' }, how: say('what changed in the plan, or why the finding is not real'), task: say('the task that handles it, or ""') })), description: 'one per finding you were given; [] when you were given none' },
};
/**
 * One schema for the plan and for its revisions: a resumed session with another schema loses its whole
 * prompt cache (measured: 112k tokens written again for a one-line fix).
 */
export const PLAN_SCHEMA = obj({
  ...PLAN_PROPS,
  tasks: { ...list(TASK), description: 'only when you revise a plan: the changed or new tasks, whole; else []' },
  drop_plans: { ...list(S), description: 'only when you revise: ids of plans that go away; else []' },
  drop_tasks: { ...list(S), description: 'only when you revise: ids of tasks that go away; else []' },
});
/** The form of a replan of a kept plan: a task that stays sends only its small changes. One form for the whole session: another one loses its cache. */
export const CHANGE_SCHEMA = obj({
  ...PLAN_PROPS,
  screen_changes: { ...list(obj({ task: say('the task that builds it'), was: say('what the agreed screens (UI-SPEC) say now, in their words'), now: say('what they must say instead; "" takes the entry back'), for: say('who asked for it: the id of a finding that the owner or the foreman said yes to or refused (F3), "owner" for their words about no finding; "" = nobody, only you or a reader') })), description: PLAN_PROPS.screen_changes.description },
  changes: { ...list(obj({
    task: say('the id of the task'),
    edits: list(obj({ field: { type: 'string', enum: ['name', 'test_first', 'action'] }, old: say('the words as they are now, enough of them to be there only once; "" adds the new ones at the end'), new: say('the words in their place; "" takes them away') })),
    ...TASK_LISTS,
    drop: { ...list(obj({ field: { type: 'string', enum: Object.keys(TASK_LISTS) }, name: say('the path, the `by`, the command, the names joined with ", ", or the words of the entry') })), description: 'entries that go away' },
  })), description: 'only when you revise a plan: the small changes of a task that stays. In its lists only the new or changed entries (one with the same path, `by`, command or names takes the place of the old one; of `hard` only the cases that change); else []' },
  plan_changes: { ...list(obj({ id: S, title: S, objective: S, truths: list(S), links: list(obj({ from: S, to: S, via: S })) })), description: 'only when you revise: the frame of a plan, "" or [] = as it was; a list that is not empty replaces the whole list; else []' },
  tasks: { ...list(TASK), description: 'only when you revise a plan: new tasks, whole; else []' },
  drop_plans: { ...list(S), description: 'only when you revise: ids of plans that go away; else []' },
  drop_tasks: { ...list(S), description: 'only when you revise: ids of tasks that go away; else []' },
});

/** The same form for a phase whose UI-SPEC has a heading for each page (specPages): each plan says which it changes. */
export function withPages(schema: object): object {
  const s = structuredClone(schema) as { properties: Record<string, { items: { properties: Record<string, unknown>; required: string[] } }> };
  for (const x of [s.properties.plans, s.properties.plan_changes]) if (x !== undefined) {
    x.items.properties.pages = { ...list(S), description: 'the pages of the UI-SPEC this plan changes, each path as its "## Page:" heading says it; [] = no page (in plan_changes: as it was). Only a reading list for the builder: a finding about nothing else is not real' };
    x.items.required.push('pages');
  }
  return s;
}

/**
 * The readers of a finished plan, one job each, in their own fresh sessions. The form makes each write its
 * list before its findings: a reader that may go straight to a verdict repeats the plan's own words.
 * `model`: comparing words is as good on the smaller model; the other two are not (measured on old plans,
 * docs/plan-planner-readers.md). '' = the planner's.
 */
export type Reader = 'rules' | 'promises' | 'tests';
export const READER_ORDER: Reader[] = ['rules', 'promises', 'tests'];
const FINDINGS = list(obj({ what: say('what breaks, is missed or is wrong, with the case that shows it, step by step with real values'), where: say('path:line in the code, or the id or sentence in the spec, and the task of the plan'), severity: { type: 'string', enum: ['high', 'medium', 'low'] }, fix: say('the smallest change to the plan') }));
/** The look at the planner's last answer. Its list comes first: the old words beside the new ones, before any verdict. */
export const LAST_KINDS = ['dropped', 'fault', 'open', 'small'] as const;
export const LAST_SCHEMA = obj({
  compared: { ...list(obj({
    old: say('a condition, limit, order, exception, check or expected value in the old words'),
    now: say('the exact words of the plan as it is now that still carry it, here or elsewhere; "" when there are none'),
    then: say('what a person then sees, keeps, sends or loses, step by step with real values; "" when it is still carried'),
  })), description: 'one entry for each thing the old words of a changed place said, and one for each new instruction (old: "")' },
  findings: list(obj({
    what: say('what goes wrong, with the case that shows it, step by step with real values'), where: say('path:line in the code, or the id or sentence in the spec, and the task of the plan'),
    kind: { type: 'string', enum: [...LAST_KINDS], description: 'dropped: the change took away a condition the plan had, and something goes wrong without it; fault: the change makes something go wrong that did not before; open: the change says it closes a finding, and does not; small: anything else' },
    fix: say('the smallest change to the plan'),
  })),
});
/** The look at all plans of a phase in groups together, after a replan: each group was changed alone, by a planner that knew the later ones only as they were. */
export const TOGETHER_KINDS = ['contradiction', 'missing', 'small'] as const;
/** one task and one rule: the words that keep it are looked for in the task by code */
const KEPT = obj({
  task: say('the number of the task'),
  words: say('the words of this task that keep it, copied letter by letter, at most 15 words; "" = it says nothing of it'),
  fault: { type: 'boolean', description: 'true: built as it stands, this task breaks the rule or leaves it out' },
  why: say('a fault: what goes wrong then, step by step with real values. No fault and no words: why it is right that this task says nothing'),
  weight: { type: 'string', enum: ['serious', 'small'], description: 'of a fault: serious = data lost, wrong or written for the wrong person; a person is told something untrue or cannot go on; or a red test whose reason stands in another plan. small = anything else' },
});
/** the answer about the rules, in the last look before the build only */
export const RULES_SCHEMA = obj({
  rules: list(obj({ rule: say('the rule in the words of the plan that sets it'), said_in: say('the task that says it'), tasks: list(KEPT) })),
});
const togetherSchema = (more: Record<string, object>): ReturnType<typeof obj> => obj({
  pairs: { ...list(obj({
    name: say('a function, option, field, route, file, state or rule that more than one plan speaks of'),
    made: say('what the plan that makes it says it does: its number and its exact words, also when, for whom and what it never does'),
    used: say('what each other plan counts on, says of it or changes in it: its number and its exact words'),
  })), description: 'one entry for each such name, the changed plans first' },
  findings: list(obj({
    kind: { type: 'string', enum: [...TOGETHER_KINDS], description: 'contradiction: two plans cannot both be right; missing: a plan uses what no plan makes, or no longer; small: anything else' },
    one: say('the number of the plan and its exact words'), other: say('the number of the other plan and its exact words'),
    what: say('what goes wrong when both are built as they stand, step by step with real values'),
    change: say('the number of the one plan to change: the one that is wrong by the agreement; else the later one'), fix: say('the smallest change to that plan'), ...more,
  })),
  gone: { ...list(obj({ id: say('its number: G1'), fault: { type: 'boolean', description: 'true: a builder who follows that plan would look for it, call it or count on it' }, why: say('in the words of the plan: what uses it, or why nothing does') })), description: 'one answer for each place G1, G2 … that you were given; none given: []' },
});
export const TOGETHER_SCHEMA = togetherSchema({});
/** the look at the mends of the last look: nobody plans after it, so it says how the build can hold what is still open */
export const LAST_TOGETHER_SCHEMA = togetherSchema({
  test: say('a test that is red as long as this is so, as "a save that fails keeps the text"; "" = no test can show it'),
  hand: say('no test: what a person does in the built app and what they must see; else ""'),
  screen_change: say('only when nothing but a change of an agreed screen mends it: the smallest such change; else ""'),
  screen_lost: say('then: what a person at that screen loses without it, in plain words; else ""'),
});
/** Past this many characters of plan a reader gets no proofs, tests, hard cases, checks and done lines: what they repeat stands in the action. That short text may be an eighth longer (at a compact point of 200,000 two real looks held 260,000 characters). At about 2.6 characters a token this leaves room for the reading of code below a compact point of 300,000 (a try with 303,000 characters took 256,000 tokens in all). */
export const TOGETHER_WHOLE = 350_000;
/** The one plan that words like "4", "plan 04 (task 4.2)" or "02-04-PLAN.md" name; 0 = none, or not surely one. */
export function planNamed(said: string): number {
  const ids = new Set<number>();
  const take = (re: RegExp): void => { said = said.replace(re, (_all, id: string) => { ids.add(Number(id)); return ' '; }); };
  take(/[^\s]*?\d+-(\d+)-PLAN(?:\.md)?/g);
  said = said.replace(/\b(?:group|phase|wave|step|line)s?\s*\d+|[A-Za-z]+-?\d+/gi, (x) => (/^plan/i.test(x) ? x : ' '));
  take(/(\d+)\.\d+/g);
  take(/(\d+)/g);
  return ids.size === 1 ? [...ids][0] as number : 0;
}
/**
 * All plans as text for that look, each under its number and group: one text when a reader can hold it, else several, so that
 * each two plans stand in one of them. A string = the plan that is too long for that.
 */
export function plansTogether(d: PlanData, groupOf: (plan: string) => number, whole = TOGETHER_WHOLE, /** the last look: what each test expects, when there is room */ tests = false): { text: string; plans: string[] }[] | string {
  const j = (x: unknown): string => (typeof x === 'string' ? x : JSON.stringify(x));
  const lines = (o: object, skip: string[]): string[] => Object.entries(o).filter(([k, v]) => !skip.includes(k) && j(v) !== '' && j(v) !== '[]').map(([k, v]) => `${k}: ${j(v)}`);
  const each = (skip: string[]): { id: string; text: string }[] => d.plans.map((p) => ({ id: p.id, text: [`===== plan ${p.id} (group ${groupOf(p.id)}): ${p.title} =====`, ...lines(p, ['id', 'title', 'tasks', 'wave', ...skip]),
    ...p.tasks.flatMap((t) => [`-- task ${t.id}: ${t.name}`, ...lines(t, ['id', 'name', ...skip])]),
    ...d.risks.filter((r) => p.tasks.some((t) => t.id === r.task)).map((r) => `risk ${r.id}, task ${r.task}: ${r.finding} [${r.where}]`)].join('\n') }));
  const one = (ps: { id: string; text: string }[], note: string): { text: string; plans: string[] } => ({ text: `${note}${ps.map((p) => p.text).join('\n\n')}`, plans: ps.map((p) => p.id) });
  const all = one(each([]), '');
  if (all.text.length <= whole) return [all];
  const room = Math.floor((whole * 8) / 7);
  const left = '(The proofs, the tests, the hard cases, the check commands and the done lines are left out here.)\n\n', short = each(['proves', 'hard', 'checks', 'test_first', 'done', 'by_hand', 'pages']), less = one(short, left);
  if (less.text.length <= room) {
    if (!tests) return [less];
    // a test of one plan can forbid what another one changes: what each test expects goes in when there is room
    const those = d.plans.map((p, i) => ({ id: p.id, text: [(short[i] as { text: string }).text, ...p.tasks.flatMap((t) => (t.proves.length === 0 ? [] : [`-- tests of task ${t.id}`, ...t.proves.map((x) => `tests: ${x.by}: ${x.expect}`)]))].join('\n') }));
    const more = one(those, '(The hard cases, the check commands and the done lines are left out here, and of each test only what it expects is there.)\n\n');
    return [more.text.length <= room ? more : less];
  }
  const part = `(These are not all plans of the phase: other readers hold the others beside these. Say nothing of a plan that is not here.)\n${left}`, most = Math.floor((room - part.length) / 2) - 2;
  const heaps: { id: string; text: string }[][] = [];
  for (const p of short) {
    if (p.text.length > most) return p.id;
    const heap = heaps.at(-1);
    if (heap !== undefined && heap.reduce((n, x) => n + x.text.length + 2, p.text.length) <= most) heap.push(p); else heaps.push([p]);
  }
  return heaps.flatMap((a, i) => heaps.slice(i + 1).map((b) => one([...a, ...b], part)));
}

/** One form for the two readers of the planner's model at a replan: with another form they could not share their start in the cache (measured). */
const DEEP = obj({
      promises: { ...list(obj({
        promise: say('what must never happen, or always hold'),
        rests_on: say('what in the code or the plan this depends on being true: a variable, a copy, an order, one check'),
        wrong_when: say('when that is not true, or no longer: the ways you found'),
        effects: { ...list(obj({ effect: say('one thing that goes wrong then: something shown, kept, sent, saved, counted, lost'), closed_by: say('the exact instruction of the plan that stops THIS effect, or ""') })), description: 'every place that uses it, each on its own' },
      })), description: 'one entry per promise, risk and threat; [] when your job is the proofs' },
      proofs: { ...list(obj({ proof: say('its name'), wrong_build: say('the most likely wrong build it should catch: the new rule left out, half done, or the old behaviour kept'), result: say('what the test sees with that wrong build, worked out with the real values of its start'), caught: { type: 'boolean' } })), description: 'one entry per row of "Every proof"; [] when your job is the promises' },
  findings: FINDINGS,
});
export const READERS: Record<Reader, { model: string; list: string; schema: object; job: string }> = {
  rules: {
    model: 'sonnet',
    list: 'rules',
    schema: obj({
      rules: { ...list(obj({ rule: say('the rule in its own words, short, with its place'), plan: say('where the plan does it, and under which condition, in the words of the plan'), gap: say('the case the rule covers and the plan does not, or ""') })), description: 'the rules you compared, one line each' },
      findings: FINDINGS,
    }),
    job: `Your job: does the plan carry out every rule as it was agreed, whole?
Go through the spec and the screen agreement sentence by sentence, the running text and the lists as much as the tables. A rule is every sentence that says what happens, when, for whom, in which words, or what stays as it is. Put each beside the instruction of the plan that carries it out and compare the conditions word by word. Report:
- a rule the plan made smaller: "a or b" became "a and b", "always" became "when …", "every" became the ones it thought of. Build the case that falls in between from the code and the data that exist, and say what the person would see
- something the agreement calls unchanged or existing, that a task changes
- a part of a rule that no instruction carries out, or that no test would miss if it were left out
- what the plan itself says it leaves out, although it was agreed; and work that nobody asked for`,
  },
  promises: {
    model: '',
    list: 'promises',
    schema: obj({
      promises: { ...list(obj({
        promise: say('what must never happen, or always hold'),
        rests_on: say('what in the code or the plan this depends on being true: a variable, a copy, an order, one check'),
        wrong_when: say('when that is not true, or no longer: the ways you found'),
        effects: { ...list(obj({ effect: say('one thing that goes wrong then: something shown, kept, sent, saved, counted, lost'), closed_by: say('the exact instruction of the plan that stops THIS effect, or ""') })), description: 'every place that uses it, each on its own' },
      })), description: 'one entry per promise, risk and threat' },
      findings: FINDINGS,
    }),
    job: `Your job: break the promises. A plan closes the way it thought of and leaves the others open.
Take each promise that something never happens, is never lost, shown, doubled or changed, or is only for some people (in the spec, the screen agreement and the facts), and each risk and threat the plan lists, also the dismissed ones. For each:
1. What does it rest on? Name the thing the code or the plan trusts: a value held in memory, a copy, an order of events, a check in one place.
2. When is that thing wrong or out of date? Think of someone else, another window or device, a restart, a redraw, leaving and coming back, an answer that comes late, twice or never, two at once, data from before.
3. Search the code for everything that uses it, and follow each use to its end: what is shown, kept, sent, saved. Each is an effect of its own. What stops one does not stop another: refusing a write says nothing about what is on the screen.
4. For each effect, find the exact instruction that stops it. The plan's own word that a risk is handled, or that a test exists, is no proof. An instruction that catches some of the events leaves the rest; ask what happens when the check itself fails or comes late. None: a finding.
Then the plan's "Hard cases": a screen or a write that a task changes and the table does not name; a reason there that the code proves wrong.`,
  },
  tests: {
    model: '',
    list: 'proofs',
    schema: obj({
      proofs: { ...list(obj({ proof: say('its name'), wrong_build: say('the most likely wrong build it should catch: the new rule left out, half done, or the old behaviour kept'), result: say('what the test sees with that wrong build, worked out with the real values of its start'), caught: { type: 'boolean' } })), description: 'one entry per row of "Every proof"' },
      findings: FINDINGS,
    }),
    job: `Your job: find the tests that cannot fail, and the statements that are not true.
For each row of "Every proof", and for each case of "Hard cases" that points at it:
1. Open the fixture or helper and write down the real values it starts from. Work out the expected values again from the rules of the spec.
2. Think of the most likely wrong build: the new rule left out, only half of it done, the old behaviour kept.
3. Work out what the test would see with that wrong build. The same as with the right one: the test proves nothing. This happens when a saved value equals the one worked out again, a list is already in the asked order, amounts divide evenly, two causes are there at once, only one of two sides is tried, or the state was already so before. Say which start value would tell them apart.
4. A hard case that points at a test which never gets into that case is a missing check.
Then hold the plan against the code as it is: do the files, functions, signatures, messages and commands it names exist and work as it says; each number, "only", "every", "both", "already", "never" it states (open the file and count); the order of the steps; other tests, scripts and callers that still expect the old behaviour and that no task changes. Report only what would mislead the builder or break the build.`,
  },
};

// ── what the phase must prove ───────────────────────────────────────────────

export type Item = { id: string; kind: 'requirement' | 'example' | 'decision' | 'criterion' | 'edge' | 'must-not' | 'walk' | 'screen'; text: string; backstop?: boolean; verification?: string; open?: boolean };

const same = (a: string, b: string): boolean => a.replace(/^0+(?=\d)/, '') === b.replace(/^0+(?=\d)/, '');

/** The lines of `### Phase N: …` up to the next heading of its level or above: [first, end) line numbers. */
function phaseSection(lines: string[], n: string): [number, number] | null {
  const from = lines.findIndex((l) => {
    const m = /^#{2,4} Phase (\d+(?:\.\d+)?)\s*[:—–-]/.exec(l);
    return m !== null && same(m[1] as string, n);
  });
  if (from < 0) return null;
  const level = (/^#+/.exec(lines[from] as string) as RegExpExecArray)[0].length;
  let to = from + 1;
  while (to < lines.length && !new RegExp(`^#{1,${level}} `).test(lines[to] as string)) to++;
  return [from, to];
}
export function roadmapSection(text: string, n: string): string {
  const ls = lf(text).split('\n');
  const s = phaseSection(ls, n);
  return s === null ? '' : ls.slice(s[0], s[1]).join('\n').trim();
}

/** The body of a `## <title>` section ('' when there is none). */
function section(text: string, title: RegExp): string {
  const ls = lf(text).split('\n');
  const from = ls.findIndex((l) => /^##\s/.test(l) && title.test(l));
  if (from < 0) return '';
  let to = from + 1;
  while (to < ls.length && !/^##?\s/.test(ls[to] as string)) to++;
  return ls.slice(from + 1, to).join('\n');
}
const cells = (l: string): string[] => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim());
/** The tables of a text, as header + rows. */
export function tables(text: string): { head: string[]; rows: string[][] }[] {
  const out: { head: string[]; rows: string[][] }[] = [];
  const ls = lf(text).split('\n');
  for (let i = 0; i + 1 < ls.length; i++) {
    if (!/^\s*\|/.test(ls[i] as string) || !/^\s*\|[\s:|-]+\|?\s*$/.test(ls[i + 1] as string)) continue;
    const t = { head: cells(ls[i] as string), rows: [] as string[][] };
    for (i += 2; i < ls.length && /^\s*\|/.test(ls[i] as string); i++) t.rows.push(cells(ls[i] as string));
    out.push(t);
  }
  return out;
}
export const flat = (s: string): string => s.replace(/\s+/g, ' ').trim();

/** The decisions of CONTEXT.md the plan is held to: `- **D-01:** …`, not the informational or discretion ones. */
function decisions(context: string): Item[] {
  const block = /<decisions>([\s\S]*?)<\/decisions>/.exec(lf(context))?.[1] ?? '';
  const out: Item[] = [];
  let free = false;
  let cur: Item | null = null;
  for (const l of block.split('\n')) {
    if (/^#+\s/.test(l)) free = /discretion/i.test(l);
    const m = /^\s*[-*]\s+\*\*(D-?[A-Za-z0-9]*-?\d+)\b([^*]*)\*\*(.*)$/.exec(l);
    if (m) {
      cur = null;
      if (free || /\[(informational|discretion)\]/i.test(m[2] as string)) continue;
      cur = { id: m[1] as string, kind: 'decision', text: flat(`${(m[2] as string).replace(/^[\s:—–-]+|:\s*$/g, '')} ${(m[3] as string).replace(/^[\s:—–-]+/, '')}`) };
      out.push(cur);
    } else if (cur !== null && /^\s+\S/.test(l)) cur.text = flat(`${cur.text} ${l}`);
    else if (l.trim() !== '') cur = null;
  }
  return out;
}

/**
 * Every id a plan of this phase has to prove. Requirements (the ROADMAP's line, with the text of
 * REQUIREMENTS.md), worked examples, decisions and the owner's walks carry their own ids; a SPEC's
 * acceptance criteria, edges and must-nots get one here (`AC#1`, `EDGE#1`, `NOT#1`: the `#` never meets a
 * project's own ids). A SPEC with no criteria: the ROADMAP's success criteria (`SC#1`). The agreed points
 * of the UI-SPEC (`UI#1`): the rows of its UI Considerations and of any table headed "State"; the columns
 * differ from project to project, so the whole row is the text. One left unresolved is no promise: it
 * becomes an assumption of the plan, as in gsd-core.
 */
export function phaseItems(o: { n: string; roadmap: string; requirements: string; spec: string; context: string; layout: string; ui?: string }): Item[] {
  const out: Item[] = [];
  const add = (i: Item): void => {
    if (!out.some((x) => x.id === i.id)) out.push(i);
  };
  const sec = roadmapSection(o.roadmap, o.n);
  const reqLine = /^\s*\*\*Requirements\*{0,2}\s*:\*{0,2}(.*)$/im.exec(sec)?.[1] ?? '';
  for (const id of reqLine.match(/\b[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*-\d+[a-z]?\b/g) ?? []) {
    const re = new RegExp(`^\\s*[-*]\\s+(?:\\[[ xX]\\]\\s+)?\\*\\*${id}\\*{0,2}\\s*[:—–-]*\\*{0,2}\\s*(.*)$`, 'm');
    add({ id, kind: 'requirement', text: flat(re.exec(lf(o.requirements))?.[1] ?? '') });
  }
  for (const e of specExamples(o.spec)) add({ id: e.id, kind: 'example', text: e.text });
  for (const d of decisions(o.context)) add(d);
  const bullets = (text: string, re: RegExp): string[] => {
    const got: string[] = [];
    let on = false;
    for (const l of text.split('\n')) {
      const m = re.exec(l);
      if (m) got.push(m[1] as string);
      else if (on && /^\s{2,}\S/.test(l)) got[got.length - 1] += ` ${l.trim()}`;
      on = m !== null || (on && /^\s{2,}\S/.test(l));
    }
    return got.map(flat).filter((x) => x !== '');
  };
  const ac = bullets(section(o.spec, /^##\s+Acceptance Criteria/i), /^\s{0,3}(?:[-*]|\d+\.)\s+(?:\[[ xX]\]\s+)?(.+)$/);
  ac.forEach((text, i) => add({ id: `AC#${i + 1}`, kind: 'criterion', text }));
  if (ac.length === 0) {
    const sc = sec.split(/^\s*\*\*Success Criteria\*\*.*$/im)[1]?.split(/^\s*\*\*/m)[0] ?? '';
    bullets(sc, /^\s{0,3}(?:[-*]|\d+\.)\s+(.+)$/).forEach((text, i) => add({ id: `SC#${i + 1}`, kind: 'criterion', text }));
  }
  const col = (h: string[], re: RegExp): number => h.findIndex((x) => re.test(x));
  let k = 0;
  for (const t of tables(section(o.spec, /^##\s+Edge Coverage/i))) {
    const st = col(t.head, /^status/i), why = col(t.head, /resolution|reason/i);
    for (const r of t.rows) {
      const s = r[st] ?? '';
      if (/dismiss/i.test(s)) continue;
      add({ id: `EDGE#${++k}`, kind: 'edge', text: flat(`${r[0] ?? ''}: ${r[why] ?? ''}`), ...(/backstop/i.test(s) ? { backstop: true } : {}), ...(/unresolved/i.test(s) ? { open: true } : {}) });
    }
  }
  k = 0;
  for (const t of tables(section(o.spec, /^##\s+Prohibitions/i))) {
    const st = col(t.head, /^status/i), why = col(t.head, /verification|reason/i);
    for (const r of t.rows) {
      const s = r[st] ?? '';
      if (/dismiss/i.test(s)) continue;
      add({ id: `NOT#${++k}`, kind: 'must-not', text: flat(r[0] ?? ''), verification: /judg/i.test(r[why] ?? '') ? 'judgment' : 'test', ...(/unresolved/i.test(s) ? { open: true } : {}) });
    }
  }
  k = 0;
  const agreedUi = tables(section(o.ui ?? '', /^##\s+UI Considerations/i)).map((t) => JSON.stringify(t));
  for (const t of tables(o.ui ?? '')) {
    if (!/^states?$/i.test(t.head[0] ?? '') && !agreedUi.includes(JSON.stringify(t))) continue;
    const st = col(t.head, /^status/i);
    for (const r of t.rows) {
      const s = st < 0 ? '' : (r[st] ?? '');
      const text = flat(r.filter((x, i) => i !== st && x !== '').join(' — '));
      if (/dismiss/i.test(s) || text === '' || text.startsWith('{')) continue;
      add({ id: `UI#${++k}`, kind: 'screen', text, ...(/backstop/i.test(s) ? { backstop: true } : {}), ...(/unresolved/i.test(s) ? { open: true } : {}) });
    }
  }
  for (const m of lf(o.layout).matchAll(/^###\s+(T\d+)\s*:\s*(.*)$/gm)) add({ id: m[1] as string, kind: 'walk', text: flat(m[2] as string) });
  return out;
}

// ── facts about the repo ────────────────────────────────────────────────────

export type RepoFacts = {
  files: string[];
  exists: (p: string) => boolean;
  /** the number of lines, null when it is no text file */
  lines: (p: string) => number | null;
  ignored: (p: string) => boolean;
  /** the scripts of the root package.json; null = there is none */
  scripts: Set<string> | null;
};
export function repoFacts(top: string): RepoFacts {
  const files = git(top, ['ls-files', '-z', '--cached', '--others', '--exclude-standard']).stdout.split('\0').filter((f) => f !== '');
  const set = new Set(files);
  for (const f of files) for (let d = path.posix.dirname(f); d !== '.' && !set.has(d); d = path.posix.dirname(d)) set.add(d);
  let scripts: Set<string> | null = null;
  try {
    scripts = new Set(Object.keys((JSON.parse(readFileSync(`${top}/package.json`, 'utf8')) as { scripts?: object }).scripts ?? {}));
  } catch {
    // no package.json: nothing to check a script name against
  }
  return {
    files,
    scripts,
    exists: (p) => set.has(p.replace(/\/$/, '')),
    lines: (p) => {
      try {
        const t = readFileSync(`${top}/${p}`);
        return t.includes(0) ? null : t.toString('utf8').replace(/\n$/, '').split('\n').length;
      } catch {
        return null;
      }
    },
    ignored: (p) => git(top, ['check-ignore', '-q', '--no-index', '--', p]).status === 0,
  };
}

// ── normal form, order, merge ───────────────────────────────────────────────

const pid = (s: string): string => {
  const m = /^(?:.*-)?0*(\d+)$/.exec(s.trim());
  return m ? (m[1] as string).padStart(2, '0') : s.trim();
};
const tid = (s: string): string => {
  const m = /^(?:task\s+)?(\S+)\.0*(\d+)$/i.exec(s.trim());
  return m ? `${pid(m[1] as string)}.${m[2]}` : s.trim();
};

/** The data in its exact types: what is missing or of another type becomes empty and is named in `shape`. */
function normal(d0: unknown): PlanData {
  const shape: string[] = [];
  const rec = (v: unknown, at: string): Record<string, unknown> => {
    if (v !== null && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
    shape.push(`${at} is not an object`);
    return {};
  };
  const str = (o: Record<string, unknown>, k: string): string => (typeof o[k] === 'string' ? (o[k] as string) : typeof o[k] === 'number' ? String(o[k]) : '');
  const arr = <T>(o: Record<string, unknown>, k: string, at: string, f: (v: unknown, i: string) => T): T[] => {
    const v = o[k];
    if (Array.isArray(v)) return v.map((x, i) => f(x, `${at}${k}[${i}]`));
    if (v !== undefined) shape.push(`${at}${k} is not a list`);
    return [];
  };
  const text = (v: unknown, at: string): string => {
    if (typeof v !== 'string') shape.push(`${at} is not text`);
    return typeof v === 'string' ? v : '';
  };
  const task = (x: unknown, a: string): PlanTask => {
    const t = rec(x, a);
    return {
      id: tid(str(t, 'id')), name: flat(str(t, 'name')),
      files: arr(t, 'files', `${a}.`, (y, b) => { const f = rec(y, b); return { path: str(f, 'path').trim().replace(/^\.\//, ''), change: str(f, 'change'), what: flat(str(f, 'what')) }; }),
      read_first: arr(t, 'read_first', `${a}.`, text).map((s) => s.trim().replace(/^\.\//, '')), test_first: str(t, 'test_first').trim(), action: str(t, 'action').trim(),
      creates: arr(t, 'creates', `${a}.`, text).map(flat),
      proves: arr(t, 'proves', `${a}.`, (y, b) => { const q = rec(y, b); return { ids: arr(q, 'ids', `${b}.`, text).map((s) => s.trim()), by: flat(str(q, 'by')), start: flat(str(q, 'start')), expect: flat(str(q, 'expect')) }; }),
      hard: arr(t, 'hard', `${a}.`, (y, b) => {
        const h = rec(y, b);
        return { kind: str(h, 'kind'), names: arr(h, 'names', `${b}.`, text).map(flat).filter((s) => s !== ''), cases: arr(h, 'cases', `${b}.`, (z, e) => { const q = rec(z, e); return { case: str(q, 'case').trim(), by: flat(str(q, 'by')), why: flat(str(q, 'why')) }; }) };
      }),
      checks: arr(t, 'checks', `${a}.`, (y, b) => { const q = rec(y, b); return { command: str(q, 'command').trim(), fails_when: flat(str(q, 'fails_when')) }; }),
      done: arr(t, 'done', `${a}.`, text).map(flat), by_hand: arr(t, 'by_hand', `${a}.`, text).map(flat),
    };
  };
  // only a reading list: what is no list of texts counts as not given, and nothing goes back for it
  const pages = (o: Record<string, unknown>): { pages?: string[] } => {
    const p = [...new Set((Array.isArray(o.pages) ? o.pages : []).filter((x): x is string => typeof x === 'string').map(flat).filter((x) => x !== ''))].sort();
    return p.length > 0 ? { pages: p } : {};
  };
  const d = rec(d0, 'the answer');
  const out: PlanData = {
    plans: arr(d, 'plans', '', (v, at) => {
      const p = rec(v, at);
      return {
        id: pid(str(p, 'id')), title: flat(str(p, 'title')), objective: str(p, 'objective').trim(),
        depends_on: [...new Set(arr(p, 'depends_on', `${at}.`, text).map(pid))], truths: arr(p, 'truths', `${at}.`, text).map(flat),
        links: arr(p, 'links', `${at}.`, (x, a) => { const l = rec(x, a); return { from: str(l, 'from').trim(), to: str(l, 'to').trim(), via: flat(str(l, 'via')) }; }),
        wave: 0,
        tasks: arr(p, 'tasks', `${at}.`, task), ...pages(p),
      };
    }),
    risks: arr(d, 'risks', '', (v, at) => { const r = rec(v, at); return { id: str(r, 'id').trim(), kind: str(r, 'kind'), finding: flat(str(r, 'finding')), where: flat(str(r, 'where')), task: tid(str(r, 'task')), dismissed: flat(str(r, 'dismissed')) }; }),
    threats: arr(d, 'threats', '', (v, at) => { const r = rec(v, at); return { boundary: flat(str(r, 'boundary')), category: str(r, 'category'), component: flat(str(r, 'component')), severity: str(r, 'severity'), mitigation: flat(str(r, 'mitigation')), task: tid(str(r, 'task')), accepted: flat(str(r, 'accepted')) }; }),
    new_packages: arr(d, 'new_packages', '', (v, at) => { const r = rec(v, at); return { name: str(r, 'name').trim(), manager: str(r, 'manager').trim(), why: flat(str(r, 'why')), task: tid(str(r, 'task')) }; }),
    assumptions: arr(d, 'assumptions', '', text).map(flat),
    out_of_scope: arr(d, 'out_of_scope', '', text).map(flat),
    screen_changes: arr(d, 'screen_changes', '', (v, at) => { const r = rec(v, at); return { task: tid(str(r, 'task')), was: flat(str(r, 'was')), now: flat(str(r, 'now')), ...(r.unasked === true ? { unasked: true as const } : {}) }; }),
    answers: arr(d, 'answers', '', (v, at) => { const r = rec(v, at); return { finding: str(r, 'finding').trim(), real: r.real === true, how: flat(str(r, 'how')), task: tid(str(r, 'task')) }; }),
  };
  if (d.tasks !== undefined) out.tasks = arr(d, 'tasks', '', task);
  if (d.changes !== undefined) out.changes = arr(d, 'changes', '', (v, at) => {
    const c = rec(v, at);
    const { id: _i, name: _n, test_first: _t, action: _a, ...lists } = task(c, at);
    return { ...lists, task: tid(str(c, 'task')), edits: arr(c, 'edits', `${at}.`, (y, b) => { const e = rec(y, b); return { field: str(e, 'field'), old: str(e, 'old'), new: str(e, 'new') }; }), drop: arr(c, 'drop', `${at}.`, (y, b) => { const e = rec(y, b); return { field: str(e, 'field'), name: flat(str(e, 'name')) }; }) };
  });
  if (d.plan_changes !== undefined) out.plan_changes = arr(d, 'plan_changes', '', (v, at) => {
    const c = rec(v, at);
    return { ...pages(c), id: pid(str(c, 'id')), title: flat(str(c, 'title')), objective: str(c, 'objective').trim(), truths: arr(c, 'truths', `${at}.`, text).map(flat), links: arr(c, 'links', `${at}.`, (x, a) => { const l = rec(x, a); return { from: str(l, 'from').trim(), to: str(l, 'to').trim(), via: flat(str(l, 'via')) }; }) };
  });
  if (d.drop_plans !== undefined) out.drop_plans = arr(d, 'drop_plans', '', text).map(pid);
  if (d.drop_tasks !== undefined) out.drop_tasks = arr(d, 'drop_tasks', '', text).map(tid);
  if (Array.isArray(d.shape)) shape.push(...d.shape.filter((x) => typeof x === 'string')); // of a merged revision
  if (shape.length > 0) out.shape = shape;
  return out;
}

const changed = (p: OnePlan): string[] => [...new Set(p.tasks.flatMap((t) => t.files.map((f) => f.path)))];

/** Waves by the longest way through depends_on; a plan in a circle keeps wave 0 (checkPlan names it). */
function waves(plans: OnePlan[]): void {
  for (const p of plans) p.wave = 0;
  for (let turn = 0; turn <= plans.length; turn++) {
    for (const p of plans) {
      const deps = p.depends_on.map((id) => plans.find((x) => x.id === id)).filter((x) => x !== undefined);
      if (p.wave === 0 && deps.every((x) => x.wave > 0)) p.wave = 1 + Math.max(0, ...deps.map((x) => x.wave));
    }
  }
}

/**
 * The plan in its normal form, with waves. Two plans of one wave that change the same file cannot run side
 * by side: the later one is made to wait for the earlier one here (no AI turn for what code can settle);
 * `ordered` says which.
 */
export function arrange(d: PlanData): { data: PlanData; ordered: string[] } {
  const data = normal(d);
  const ordered: string[] = [];
  for (;;) {
    waves(data.plans);
    let hit = false;
    for (let j = 1; j < data.plans.length && !hit; j++) {
      for (let i = 0; i < j && !hit; i++) {
        const a = data.plans[i] as OnePlan, b = data.plans[j] as OnePlan;
        if (a.wave === 0 || a.wave !== b.wave || a.id === b.id || b.depends_on.includes(a.id)) continue; // named already: two plans have one id, checkPlan says so
        const f = changed(a).find((x) => changed(b).includes(x));
        if (f === undefined) continue;
        b.depends_on.push(a.id);
        ordered.push(`${b.id} after ${a.id} (both change ${f})`);
        hit = true;
      }
    }
    if (!hit) return { data, ordered };
  }
}

/** the name of an entry of a task's lists */
const entryName = (x: unknown): string => {
  const e = x as Record<string, unknown>;
  return flat(typeof x === 'string' ? x : String(e.path ?? e.by ?? e.command ?? (Array.isArray(e.names) ? e.names.join(', ') : '')));
};
/** A small change put into its task. What fits nowhere, or in two places, is said in `shape`: never a guess. */
function changeTask(t: PlanTask, c: TaskChange, shape: string[]): PlanTask {
  const n = { ...t } as PlanTask & Record<string, unknown>;
  const lists = ['files', 'read_first', 'creates', 'proves', 'hard', 'checks', 'done', 'by_hand'] as const;
  for (const e of c.edits) {
    if (e.field !== 'name' && e.field !== 'test_first' && e.field !== 'action') { shape.push(`task ${t.id}: edits change name, test_first or action, not ${e.field}`); continue; }
    const was = n[e.field];
    if (e.old.trim() === '') { n[e.field] = `${was}\n${e.new}`.trim(); continue; }
    // the same words with other spaces or line ends are the same words
    const re = new RegExp(e.old.trim().split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+'), 'g');
    const hits: RegExpExecArray[] = [];
    // from one letter further on: two places may lie over each other
    for (let m = re.exec(was); m !== null; m = re.exec(was)) { hits.push(m); re.lastIndex = m.index + 1; }
    const short = flat(e.old).slice(0, 80);
    if (hits.length !== 1) shape.push(`task ${t.id}: the change of ${e.field}: "${short}" is ${hits.length === 0 ? 'not there' : 'there more than once: take more of the words around it'}`);
    else n[e.field] = (was.slice(0, hits[0]?.index) + e.new.trim() + was.slice((hits[0]?.index ?? 0) + (hits[0]?.[0].length ?? 0))).trim();
  }
  // several entries with one name (two proofs of one test): one cannot stand for all of them
  const several = (k: string, name: string, sent: number): boolean => {
    const now = lists.some((l) => l === k) ? (n[k] as unknown[]) : [];
    const n0 = now.filter((y) => entryName(y) === name).length;
    if (n0 < 2 || sent >= n0) return false;
    shape.push(`task ${t.id}: ${n0} entries of ${k} are named "${name.slice(0, 80)}": send all ${n0} of them as they must be, or drop the name ${n0} times`);
    return true;
  };
  for (const x of c.drop) {
    if (several(x.field, x.name, c.drop.filter((y) => y.field === x.field && y.name === x.name).length)) continue;
    if (c.drop.findIndex((y) => y.field === x.field && y.name === x.name) !== c.drop.indexOf(x)) continue;
    const k = lists.find((l) => l === x.field);
    const kept = k === undefined ? [] : (n[k] as unknown[]).filter((y) => entryName(y) !== x.name);
    if (k === undefined || kept.length === (n[k] as unknown[]).length) shape.push(`task ${t.id}: drop: ${x.field} has no "${x.name.slice(0, 80)}"`);
    else (n as Record<string, unknown>)[k] = kept;
  }
  for (const k of lists) {
    let add = c[k] as unknown[];
    if (add.length === 0) continue;
    const old = n[k] as unknown[];
    if (k === 'hard') add = c.hard.map((h) => {
      const was = t.hard.find((x) => x.kind === h.kind && entryName(x) === entryName(h));
      return was === undefined ? h : { ...h, cases: [...was.cases.map((q) => h.cases.find((y) => y.case === q.case) ?? q), ...h.cases.filter((q) => !was.cases.some((y) => y.case === q.case))] };
    });
    const key = (x: unknown): string => (k === 'hard' ? `${(x as Hard).kind} ` : '') + entryName(x);
    if (k !== 'hard' && add.some((x) => several(k, entryName(x), add.filter((y) => entryName(y) === entryName(x)).length))) continue;
    const fresh = new Set(add.map(key)), done = new Set<string>();
    (n as Record<string, unknown>)[k] = [...old.flatMap((x) => {
      if (!fresh.has(key(x))) return [x];
      if (done.has(key(x))) return [];
      done.add(key(x));
      return add.filter((y) => key(y) === key(x));
    }), ...add.filter((y) => !old.some((x) => key(x) === key(y)))];
  }
  return n;
}

/**
 * A revision over the plan it revises: plans, single tasks and risks by id; an empty list = unchanged.
 * `small`: a replan of a kept plan, where nothing may go away that is not named.
 */
const sameTask = (a: OnePlan[], b: OnePlan[], id: string): boolean => { const [x, y] = [a, b].map((ps) => ps.flatMap((p) => p.tasks).find((t) => t.id === id)); return x !== undefined && JSON.stringify(x) === JSON.stringify(y); };
export function mergePlan(prev: PlanData, rev0: PlanData, small = false): PlanData {
  const rev = normal(rev0);
  const over = <T>(a: T[], b: T[], key: (x: T) => string): T[] => [...a.map((x) => b.find((y) => key(y) === key(x)) ?? x), ...b.filter((y) => !a.some((x) => key(x) === key(y)))];
  const drop = new Set(rev.drop_plans ?? []);
  const plans = over(prev.plans, rev.plans, (p) => p.id).filter((p) => !drop.has(p.id) || rev.plans.some((x) => x.id === p.id)).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const shape = [...(rev.shape ?? [])];
  if (small) for (const [i, p] of rev.plans.entries()) if (rev.plans.findIndex((x) => x.id === p.id) !== i) shape.push(`plan ${p.id} is sent twice`);
  if (small) for (const p of rev.plans) for (const t of prev.plans.find((x) => x.id === p.id)?.tasks ?? []) {
    if (!rev.plans.some((x) => x.tasks.some((y) => y.id === t.id)) && !(rev.drop_tasks ?? []).includes(t.id)) shape.push(`plan ${p.id} is sent again without task ${t.id}: send all its tasks, or name it in drop_tasks`);
  }
  const num = (t: PlanTask): number => Number(t.id.split('.')[1] ?? 0);
  for (const id of rev.drop_tasks ?? []) if (!(rev.tasks ?? []).some((t) => t.id === id)) for (const [i, p] of plans.entries()) plans[i] = { ...p, tasks: p.tasks.filter((t) => t.id !== id) };
  for (const t of rev.tasks ?? []) {
    const i = plans.findIndex((p) => p.id === t.id.split('.')[0]);
    const p = plans[i];
    if (p === undefined) shape.push(`task ${t.id}: there is no plan ${t.id.split('.')[0]} to put it in`);
    else plans[i] = { ...p, tasks: over(p.tasks, [t], (x) => x.id).sort((x, y) => num(x) - num(y)) };
  }
  const whole = <T>(a: T[], b: T[]): T[] => (b.length > 0 ? b : a);
  for (const c of rev.changes ?? []) {
    const i = plans.findIndex((p) => p.tasks.some((t) => t.id === c.task));
    if (i < 0) shape.push(`changes: ${c.task === '' ? '""' : c.task}: there is no such task`);
    else plans[i] = { ...(plans[i] as OnePlan), tasks: (plans[i] as OnePlan).tasks.map((t) => (t.id === c.task ? changeTask(t, c, shape) : t)) };
  }
  for (const c of rev.plan_changes ?? []) {
    const i = plans.findIndex((p) => p.id === c.id), p = plans[i];
    if (p === undefined) shape.push(`plan_changes: there is no plan ${c.id}`);
    else plans[i] = { ...p, title: c.title || p.title, objective: c.objective || p.objective, truths: whole(p.truths, c.truths), links: whole(p.links, c.links), ...(c.pages === undefined ? {} : { pages: c.pages }) };
  }
  const out: PlanData = {
    plans,
    risks: over(prev.risks, rev.risks, (r) => r.id),
    threats: whole(prev.threats, rev.threats),
    new_packages: whole(prev.new_packages, rev.new_packages),
    assumptions: whole(prev.assumptions, rev.assumptions),
    out_of_scope: whole(prev.out_of_scope, rev.out_of_scope),
    // a row that the new list leaves out is lost only when the task that builds it is another one now: else the owner would not be asked about what is built
    screen_changes: [...((rev.screen_changes ?? []).length === 0 ? [] : (prev.screen_changes ?? []).filter((x) => !(rev.screen_changes ?? []).some((y) => y.was === x.was) && sameTask(prev.plans, plans, x.task))), ...whole(prev.screen_changes ?? [], rev.screen_changes ?? [])].filter((x) => x.now !== ''),
    // every new answer counts: one takes the place of two, and two are seen by the check
    answers: [...prev.answers.flatMap((a, i, all) => {
      const next = rev.answers.filter((r) => r.finding === a.finding);
      return next.length === 0 ? [a] : all.findIndex((x) => x.finding === a.finding) === i ? next : [];
    }), ...rev.answers.filter((r) => !prev.answers.some((a) => a.finding === r.finding))],
  };
  if (shape.length > 0) out.shape = shape;
  return out;
}

/**
 * What a revision changed, as data for a reader who knows the plan before it: a changed text whole, of a
 * list only the new entries, what went away by name. '' = nothing (the answers alone do not count).
 * `small` (a replan of a kept plan): also what went away beside another entry of the same name, and a new plan's whole frame.
 */
export function changedText(before: PlanData, after: PlanData, small = false): string {
  const out: string[] = [];
  const j = (x: unknown): string => JSON.stringify(x);
  const name = (x: unknown): string => {
    const r = x as Record<string, unknown>;
    return typeof x === 'string' ? x : small && r.category !== undefined ? `${String(r.component)} (${String(r.category)})` : String(r.id ?? r.by ?? r.path ?? r.command ?? r.component ?? (Array.isArray(r.names) ? r.names.join(', ') : '') ?? '');
  };
  const diff = (at: string, a: Record<string, unknown>, b: Record<string, unknown>, skip: string[] = []): void => {
    for (const [k, v] of Object.entries(b)) {
      const was = a[k];
      if (skip.includes(k) || j(was) === j(v)) continue;
      if (!Array.isArray(v) || !Array.isArray(was)) {
        out.push(`${at}, ${k} is now: ${typeof v === 'string' ? v : j(v)}`);
        continue;
      }
      const old = new Set(was.map(j)), now = new Set(v.map(j)), names = new Set(v.map(name));
      const add = v.filter((x) => !old.has(j(x))), count = (xs: unknown[], n: string): number => xs.filter((x) => name(x) === n).length;
      const gone = was.filter((x) => !now.has(j(x)) && (!names.has(name(x)) || (small && count(v, name(x)) < count(was, name(x)))));
      if (add.length > 0) out.push(`${at}, ${k}, new or changed:\n${add.map((x) => `  - ${typeof x === 'string' ? x : j(x)}`).join('\n')}`);
      if (gone.length > 0) out.push(`${at}, ${k}, went away: ${gone.map(name).join('; ')}`);
    }
  };
  const tasks = (d: PlanData): PlanTask[] => d.plans.flatMap((p) => p.tasks);
  for (const p of after.plans) {
    const was = before.plans.find((x) => x.id === p.id);
    if (was === undefined) out.push(small ? `Plan ${p.id} is new: ${j({ ...p, tasks: undefined })}` : `Plan ${p.id} is new: ${p.title}. ${p.objective}`);
    else diff(`Plan ${p.id}`, was, p, ['tasks', 'wave']);
  }
  for (const t of tasks(after)) {
    const was = tasks(before).find((x) => x.id === t.id);
    if (was === undefined) out.push(`Task ${t.id} is new: ${j(t)}`);
    else diff(`Task ${t.id}`, was, t);
  }
  for (const t of tasks(before)) if (!tasks(after).some((x) => x.id === t.id)) out.push(`Task ${t.id} (${t.name}) went away${small && t.creates.length > 0 ? `, with what it made: ${t.creates.join('; ')}` : ''}`);
  const { plans: _p, answers: _a, ...a } = before, { plans: _q, answers: _b, ...b } = after;
  diff('The plan', a, b);
  return out.join('\n');
}

/** What went away (-) and what came (+), in its order, with the entry before and after each change: a move is told by its place. */
function steps(a: string[], b: string[]): string {
  // the longest common run: what is not in it changed or moved
  const n = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  const at = (i: number, k: number): number => n[i]?.[k] ?? 0;
  for (let i = a.length - 1; i >= 0; i--) for (let k = b.length - 1; k >= 0; k--) (n[i] as number[])[k] = a[i] === b[k] ? at(i + 1, k + 1) + 1 : Math.max(at(i + 1, k), at(i, k + 1));
  const all: [string, string][] = [];
  for (let i = 0, k = 0; i < a.length || k < b.length;) {
    if (i < a.length && k < b.length && a[i] === b[k]) { all.push([' ', a[i++] as string]); k++; }
    else if (i < a.length && (k >= b.length || at(i + 1, k) >= at(i, k + 1))) all.push(['-', a[i++] as string]);
    else all.push(['+', b[k++] as string]);
  }
  // where a change stands, by its number in the new text or list: the words around it may be there twice
  const no = (i: number): number => all.slice(0, i).filter(([m]) => m !== '-').length + 1;
  const near = (i: number): boolean => [i - 1, i, i + 1].some((x) => all[x] !== undefined && all[x][0] !== ' ');
  return all.flatMap(([m, t], i) => (!near(i) ? (i + 1 < all.length && near(i + 1) ? [`    … from no. ${no(i + 1)}:`] : near(i - 1) || i === 0 ? ['    …'] : []) : [`  ${m} ${m === ' ' && t.length > 160 ? `${t.slice(0, 160)}…` : t}`])).join('\n');
}
/** the same for a text: sentence by sentence */
function sentences(was: string, now: string): string {
  const cut = (s: string): string[] => s.split(/(?<=[.;:!?])\s+|\n+/).filter((x) => x !== '');
  const a = cut(was), b = cut(now);
  return a.join('\n') === b.join('\n') ? `  - ${JSON.stringify(was)}\n  + ${JSON.stringify(now)}` : steps(a, b); // else only the space between them
}
const allTasks = (d: PlanData): PlanTask[] => d.plans.flatMap((p) => p.tasks);
/**
 * All that is different between two plans, the old words (-) beside the new ones (+): for the reader of the last
 * answer, who must see what a change took away. '' only when `samePlan` says the same.
 */
export function bothWays(before: PlanData, after: PlanData): string {
  const out: string[] = [];
  const j = (x: unknown): string => (typeof x === 'string' ? x : JSON.stringify(x));
  const diff = (at: string, a: Record<string, unknown>, b: Record<string, unknown>, skip: string[]): void => {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const x = a[k] ?? [], y = b[k] ?? [];
      if (skip.includes(k) || j(x) === j(y)) continue;
      out.push(`${at}, ${k}:\n${typeof x === 'string' && typeof y === 'string' ? sentences(x, y) : Array.isArray(x) && Array.isArray(y) ? steps(x.map(j), y.map(j)) : `  - ${j(x)}\n  + ${j(y)}`}`);
    }
  };
  const rec = (x: unknown): Record<string, unknown> => x as Record<string, unknown>;
  const pairs = <T extends { id: string }>(what: string, a: T[], b: T[], skip: string[], whole: (x: T) => unknown): void => {
    for (const x of b) { const was = a.find((y) => y.id === x.id); if (was === undefined) out.push(`${what} ${x.id} is new:\n  + ${j(whole(x))}`); else diff(`${what} ${x.id}`, rec(was), rec(x), skip); }
    for (const x of a) if (!b.some((y) => y.id === x.id)) out.push(`${what} ${x.id} went away:\n  - ${j(whole(x))}`);
    if (moved(a.map((x) => x.id), b.map((x) => x.id))) out.push(`The order of the ${what.toLowerCase()}s: was ${a.map((x) => x.id).join(', ')}; now ${b.map((x) => x.id).join(', ')}`);
  };
  pairs('Plan', before.plans, after.plans, ['tasks'], (p) => ({ ...p, tasks: undefined }));
  pairs('Task', allTasks(before), allTasks(after), [], (t) => t);
  diff('The plan', rec(before), rec(after), ['plans', 'answers', 'shape', 'tasks', 'changes', 'plan_changes', 'drop_plans', 'drop_tasks']);
  return out.join('\n') || (samePlan(before, after) ? '' : `The plan as it was:\n${rests(before)}`);
}
/** what both lists have stands in another order, or another number of times */
const moved = (a: string[], b: string[]): boolean => {
  const both = (x: string[], y: string[]): string => JSON.stringify(x.filter((e) => y.includes(e)));
  return both(a, b) !== both(b, a);
};
/**
 * Did `changedText` leave something out? It tells what is new and what went away by name: not an order, not one of two
 * equal entries; without `small` (the words of 0.45.0) also not a new plan's frame. Then the last reader gets it.
 */
export function changeHidden(before: PlanData, after: PlanData, small: boolean): boolean {
  if (!small && changedText(before, after, true) !== changedText(before, after)) return true;
  // the checks run in their order: a new one is told, but not its place among others that moved
  const place = (x: string[], y: string[]): boolean => x.some((e, i) => y.includes(e) && y[i] !== e) && y.some((e) => !x.includes(e));
  const lists = (a: object, b: object): boolean => Object.entries(b).some(([k, v]) => {
    const was = (a as Record<string, unknown>)[k];
    if (k === 'checks' && Array.isArray(v) && Array.isArray(was) && place(was.map((x) => JSON.stringify(x)), v.map((x) => JSON.stringify(x)))) return true;
    return Array.isArray(v) && Array.isArray(was) && k !== 'plans' && k !== 'tasks' && k !== 'answers' && moved(was.map((x) => JSON.stringify(x)), v.map((x) => JSON.stringify(x)));
  });
  const pairs = <T extends { id: string }>(a: T[], b: T[]): boolean => moved(a.map((x) => x.id), b.map((x) => x.id)) || b.some((x) => { const w = a.find((y) => y.id === x.id); return w !== undefined && lists(w, x); }) || a.some((x) => !b.some((y) => y.id === x.id));
  return lists(before, after) || pairs(before.plans, after.plans) || moved(allTasks(before).map((t) => t.id), allTasks(after).map((t) => t.id)) || allTasks(after).some((x) => { const w = allTasks(before).find((y) => y.id === x.id); return w !== undefined && lists(w, x); });
}

const rests = (d: PlanData): string => JSON.stringify([d.plans, d.risks, d.threats, d.new_packages, d.assumptions, d.out_of_scope, (d.screen_changes ?? []).map(({ unasked: _u, ...x }) => x)]);
/** the same plan? The answers alone do not count. */
export const samePlan = (a: PlanData, b: PlanData): boolean => rests(a) === rests(b);

const KEYWORD = /^(async|class|const|data|def|enum|export|fn|func|function|interface|let|new|public|static|struct|table|the|type|var)$/i;
/**
 * Which tasks a revision changed, which others use something a changed one makes or alters, and which are the same.
 * `shape`: only what a task builds counts (its files, what it creates, its action), not its tests; and to run after a
 * changed plan is no use of it.
 */
export function usesChanged(before: PlanData, after: PlanData, shape = false): { changed: string[]; uses: string[]; same: string[] } {
  const tasks = (d: PlanData): PlanTask[] => d.plans.flatMap((p) => p.tasks);
  const print = (t: PlanTask): string => JSON.stringify(shape ? [t.files, t.creates, t.action] : t);
  const was = new Map(tasks(before).map((t) => [t.id, print(t)]));
  const diff = tasks(after).filter((t) => was.get(t.id) !== print(t));
  const gone = tasks(before).filter((t) => !tasks(after).some((x) => x.id === t.id));
  // what they were counts too: a file or a name that went away was perhaps in use
  const touched = [...diff, ...gone, ...tasks(before).filter((t) => diff.some((x) => x.id === t.id))];
  const files = new Set(touched.flatMap((t) => t.files.map((f) => f.path)));
  const named = [...new Set(touched.flatMap((t) => [...t.creates.map((c) => { const w = c.match(/[\w$.-]*[A-Za-z_$][\w$-]*/g) ?? []; return w.find((x) => !KEYWORD.test(x)) ?? w[0] ?? ''; }), ...t.proves.map((q) => q.by)]))], names = named.filter((x) => x.length > 2);
  const word = (x: string): string => `(?<![\\w$])${x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w$])`, says = (text: string, ...res: string[]): boolean => res.some((x) => new RegExp(x).test(text));
  const waits = new Set(shape ? [] : after.plans.filter((p) => p.depends_on.some((x) => after.plans.find((q) => q.id === x)?.tasks.some((t) => diff.includes(t)))).flatMap((p) => p.tasks.map((t) => t.id)));
  // of another group a short name counts too, where it stands as code: g2(…) or in code marks. A plan that waits for a
  // changed one is looked at whole, with its links and its truths
  const short = shape ? named.filter((x) => x !== '' && x.length <= 2) : [], moved = new Set([before, after].flatMap((d) => d.plans.filter((p) => p.tasks.some((t) => touched.some((x) => x.id === t.id))).map((p) => p.id)));
  const near = new Set(shape ? after.plans.filter((p) => p.depends_on.some((x) => moved.has(x)) && (p.links.some((l) => files.has(l.from) || files.has(l.to)) || says(JSON.stringify([p.objective, p.truths, p.links, p.tasks]), ...names.map(word), ...short.filter((x) => x.length === 2).map(word)))).flatMap((p) => p.tasks.map((t) => t.id)) : []);
  const uses = tasks(after).filter((t) => !diff.includes(t) && (waits.has(t.id) || near.has(t.id) || t.files.some((f) => files.has(f.path)) || t.read_first.some((f) => files.has(f)) || says(JSON.stringify(t), ...names.map(word), ...short.flatMap((x) => [`${word(x)}\\(`, `\`${word(x)}\``]))));
  return { changed: diff.map((t) => t.id), uses: uses.map((t) => t.id), same: tasks(after).filter((t) => !diff.includes(t) && !uses.includes(t)).map((t) => t.id) };
}

/**
 * What earlier groups changed, for a later group that uses some of it: of each changed task that `mine` uses what it builds (its files, what
 * it creates, its action) and its risks, the old words beside the new ones, not its proofs and checks; the others in a line each. One reader compares all plans in whole afterwards.
 */
export function changedFor(before: PlanData, after: PlanData, mine: PlanData): string {
  const tasks = (d: PlanData): PlanTask[] => d.plans.flatMap((p) => p.tasks), own = new Set(tasks(mine).map((t) => t.id));
  const both = (d: PlanData): PlanData => ({ ...d, plans: [...d.plans, ...mine.plans] });
  const { changed } = usesChanged(before, after, true), ids = [...changed, ...tasks(before).filter((t) => !tasks(after).some((x) => x.id === t.id)).map((t) => t.id)];
  // only this one task changed: does a task of this group use it then?
  const used = ids.filter((id) => {
    const was = tasks(before).find((t) => t.id === id), now = tasks(after).find((t) => t.id === id);
    const only = { ...after, plans: after.plans.map((p) => ({ ...p, tasks: p.tasks.flatMap((t) => (t.id !== id ? [t] : was === undefined ? [] : [was])) })) };
    if (now === undefined && was !== undefined) { // it went away, perhaps with its whole plan: back it goes
      const home = before.plans.find((p) => p.tasks.includes(was)) as OnePlan;
      only.plans = after.plans.some((p) => p.id === home.id) ? only.plans.map((p) => (p.id === home.id ? { ...p, tasks: [...p.tasks, was] } : p)) : [...only.plans, { ...home, tasks: [was] }];
    }
    return usesChanged(both(only), both(after), true).uses.some((x) => own.has(x));
  });
  const part = (d: PlanData): PlanData => ({
    ...d, threats: [], assumptions: [], out_of_scope: [], new_packages: [], screen_changes: [], answers: [], risks: d.risks.filter((r) => used.includes(r.task)),
    plans: d.plans.flatMap((p) => {
      const its = p.tasks.filter((t) => used.includes(t.id)).map((t) => ({ ...t, test_first: '', read_first: [], hard: [], proves: [], checks: [], done: [] }));
      return its.length > 0 ? [{ ...p, truths: [], links: [], tasks: its }] : [];
    }),
  });
  const rest = ids.filter((id) => !used.includes(id));
  /** what a task makes and what its files are joined to, in one line */
  const lines = (d: PlanData, id: string): [string, string] | null => {
    const p = d.plans.find((x) => x.tasks.some((t) => t.id === id)), t = p?.tasks.find((x) => x.id === id);
    if (p === undefined || t === undefined) return null;
    const links = p.links.filter((l) => t.files.some((f) => f.path === l.from)).map((l) => flat(`${l.to} (${l.via})`));
    return [flat(t.creates.join('; ')) || 'nothing named', links.join('; ') || 'nothing named'];
  };
  const line = (id: string): string => {
    const was = lines(before, id), now = lines(after, id);
    if (now === null) return `- ${id}: made ${was?.[0]}, now gone`;
    if (was === null) return `- ${id}: new, makes ${now[0]}; uses ${now[1]}`;
    return `- ${id}: ${was[0] === now[0] ? `makes ${now[0]} as before` : `made ${was[0]}, now ${now[0]}`}; ${was[1] === now[1] ? `uses ${now[1]} as before` : `used ${was[1]}, now ${now[1]}`}`;
  };
  return `${bothWays(part(before), part(after))}${rest.length > 0 ? `\nAlso changed, but no task of this group names what they make. Before and now:\n${rest.map(line).join('\n')}` : ''}`;
}

// ── who looks again at a replan: code counts, no opinion ───────────────────────────────

/** Words of what is dear to get wrong: money, who may see what, stored data, two at once. They only ever add a reader. */
const RISK = /\b(pay(s|ing|ments?|out)?|paid|money|prices?|amounts?|balances?|ow(e|es|ed|ing)|bill(s|ed|ing)?|invoices?|refund(s|ed)?|currenc(y|ies)|tax(es)?|charge[sd]?|discounts?|totals?|sign(s|ed|ing)?[- ](in|out|up)|log(s|ged|ging)?[- ]?(in|out)|password|passcode|accounts?|sessions?|tokens?|cookies?|secrets?|permissions?|roles?|owners?|admins?|members?|users?|access|allowed|forbidden|private|privacy|personal|delet(e|es|ed|ing|ion)|remov(e|es|ed|ing)|eras(e|es|ed|ing)|migrat(e|es|ed|ing|ions?)|databases?|tables?|schemas?|sav(e|es|ed|ing)|stor(e|es|ed|ing|age)|upload(s|ed|ing)?|imports?|exports?|e?-?mails?|sync(s|ed)?|concurren(t|cy)|race|lock(s|ed|ing)?|same time|encrypt(s|ed|ion)?|health|medical|legal)\b/i;
/** what is risky in one task ('' = no sign of it) */
export function taskRisk(d: PlanData, id: string): string {
  const t = d.plans.flatMap((p) => p.tasks).find((x) => x.id === id);
  const kind = d.risks.find((r) => r.task === id && (r.kind === 'permission' || r.kind === 'stored-data'))?.kind;
  if (kind !== undefined) return `a ${kind} risk`;
  const th = d.threats.find((x) => x.task === id || x.severity === 'critical' || x.severity === 'high');
  if (th !== undefined) return `a threat (${th.component})`;
  if (t === undefined) return '';
  if (t.hard.some((h) => h.kind === 'write')) return 'it changes stored data';
  const word = RISK.exec(JSON.stringify(t))?.[0];
  return word === undefined ? '' : `the word "${word}"`;
}
/**
 * Who looks at what the answers of a replan changed: the readers with a real finding, whatever they called it; the
 * reader of rules (the cheap one: answers have made a rule smaller before); and, whoever raised the finding,
 * the reader of promises when a changed task has risk in it (an answer has opened a privacy hole again).
 */
export function secondLook(found: (Finding & { reader: Reader })[], answers: Answer[], before: PlanData, after: PlanData): Reader[] {
  if (samePlan(before, after)) return [];
  const ids = usesChanged(before, after).changed;
  const loud = (k: Reader): boolean => found.some((f) => f.reader === k && answers.some((a) => a.finding === f.id && a.real));
  const other = JSON.stringify([before.risks, before.threats]) !== JSON.stringify([after.risks, after.threats]) || before.plans.flatMap((p) => p.tasks).some((t) => !after.plans.flatMap((p) => p.tasks).some((x) => x.id === t.id));
  const risky = other || ids.some((id) => taskRisk(before, id) !== '' || taskRisk(after, id) !== '');
  return READER_ORDER.filter((k) => k === 'rules' || loud(k) || (k === 'promises' && risky));
}

// ── the checks in code ──────────────────────────────────────────────────────

export type PlanCtx = Omit<RepoFacts, 'files'> & {
  items: Item[]; tdd: boolean; security: boolean;
  /** the pages of the LAYOUT: each needs its hard cases */
  pages: string[];
  /** the ids of the findings this answer must answer */
  ask: string[];
  /** what the review called each of them */
  severity?: Record<string, string>;
  /** the plan the findings were about: a finding that is real must change it */
  before?: PlanData;
  /** the findings the owner said no to */
  declined?: string[];
  /** those of them that the foreman left out, not the owner */
  foreman?: string[];
  /** the findings that may be left for the owner (LEFT): never a serious one */
  mayLeave?: string[];
  /** a no to what the plan changes in the agreed screens: no answer can wave it away */
  must?: string[];
  /** changes of an agreed screen that the owner wants after the last look: real too */
  wanted?: string[];
  /** of those: the plan held the change before, and the planner named it for this finding: no task has to change */
  held?: string[];
  /** the hash of the agreed UI-SPEC; '' or not given = no agreed screens */
  agreed?: string;
  replan?: boolean;
  /** the findings that `before` belongs to; not given = all of `ask` (older ones changed the plan earlier) */
  fresh?: string[];
  /** the most words of a plan file (planWordsMost); `over`: the files that had more before this replan */
  size?: { most: number; over: string[]; meta: RenderMeta };
  /** a phase planned in groups (src/plan-groups.ts): the plan checked here is all of its `parts` put together */
  group?: InGroups;
};
/** findings, again: of one reader, in the first and the second look; wide: in the first look at a big group */
export const MAX = { plans: 9, tasks: 4, files: 12, action: 6000, findings: 6, wide: 10, again: 3 };
/** How many findings a reader may name in its first look; `ids` of the group, null = the phase is planned in one run. */
export const findingsMost = (ids: number | null): number => (ids !== null && ids > GROUP_IDS.deep ? MAX.wide : MAX.findings);
/** The minutes that one AI run may take, and the planner's first turn for a big group. */
export const MINUTES = { run: 20, slow: 30 };
/** The minutes of that first turn; `said` = what --timeout says, 0 = nothing. */
export const firstMinutes = (ids: number | null, said: number): number => said || (ids !== null && ids > GROUP_IDS.slow ? MINUTES.slow : MINUTES.run);
const textOf = (f: string): string => (existsSync(f) ? lf(readFileSync(f, 'utf8')) : '');
/** every id of the phase, from its files as they are now */
export function phaseItemsOn(top: string, pd: string, P: string, n: string): Item[] {
  const own = (s: string): string => textOf(`${pd}/${P}-${s}`);
  return phaseItems({ n, roadmap: textOf(`${top}/.planning/ROADMAP.md`), requirements: textOf(`${top}/.planning/REQUIREMENTS.md`), spec: own('SPEC.md'), context: own('CONTEXT.md'), layout: own('LAYOUT.md'), ui: own('UI-SPEC.md') });
}
/** from this many ids on this repo plans a phase in groups */
export const groupsStart = (top: string): number => groupsFrom(planWordsMost(top), MAX.plans, MAX.tasks);
/** the plan files of the phase, `02-01-PLAN.md` */
export const PLAN_RE = (P: string): RegExp => new RegExp(`^${P.replace(/\./g, '\\.')}-[0-9].*-PLAN\\.md$`);
/** Will gsdt-plan plan this phase in groups, or are its plans made so? From what is on disk, for who has to know it before a run is paid (the foreman). */
export function groupsAhead(top: string, pd: string, P: string, n: string): { groups: boolean; ids: number; from: number } {
  const text = textOf(`${pd}/${P}${GROUPS_SUFFIX}`);
  const planned = existsSync(pd) && readdirSync(pd).some((f) => PLAN_RE(P).test(f));
  const ids = phaseItemsOn(top, pd, P, n).length, from = groupsStart(top);
  return { groups: planned ? plannedGroups(text).length > 0 : text !== '' || ids >= from, ids, from };
}
/** What to do when the phase does not fit one run. */
export const PHASE_TOO_BIG = 'this phase is too big for one plan run: it has to be planned in groups (gsdt-plan <N> --groups)';
/** At a replan, which cannot change to groups any more. */
const PHASE_GREW = 'this phase is too big for one plan run: the owner moves a part of its requirements to a phase of its own (gsdt-start --insert <N> "<that part>") and plans each by itself';
const HOLLOW = /^(tbd|todo|n\/?a|none|unknown|manual(ly)?|missing\b.*|\?|-)?\.?$/i;

/** an `expect` that says nothing an assertion could look at */
const NO_EXPECT = /^((it|the (test|check|result|page|screen|output)|everything|all)\s+)?(works?|pass(es)?|succeeds?|ok(ay)?|correct|fine|right|as expected|is (ok|correct|fine|right|shown|as expected))(\s+(correctly|fine|as expected|result|output|behaviou?r))?\.?$/i;

/** Does an entry's name hold this page: `/prices`, `/prices/`, "the page /prices" (never `/prices-old`)? */
function namesPage(name: string, page: string): boolean {
  const p = page.replace(/\/+$/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[\\s"'\`(])${p === '' ? '/' : `${p}/?`}($|[\\s"'\`),;:]|\\.(\\s|$))`).test(name);
}
/** All that a finding about this task could change. */
const print = (d: PlanData, id: string): string => JSON.stringify([d.plans.flatMap((p) => p.tasks).find((t) => t.id === id) ?? null, d.risks.filter((r) => r.task === id), d.threats.filter((t) => t.task === id)]);

/** how an answer starts that leaves a hole as the agreed screens have it, for the owner to decide */
export const LEFT = /^left for the owner\b[:,.]?\s*/i;
/** what a reader has to know of such an answer: it closes nothing, so it must not hide something serious */
export const leftNote = (a: { real: boolean; how: string } | undefined): string => (a === undefined || a.real || !LEFT.test(a.how) ? '' : '\n  (That hole stays as the agreed screens have it, and stands on a list for the owner. It is wrong when something a person saved can be lost by it, when a screen then says something untrue, or when it can be mended inside the agreed screens: then report it as serious, and begin its words with the id of the finding.)');
/** one hole that is left: the finding, what a person loses, and the changes of the screens that would have closed it */
export type Left = { finding: string; how: string; rows: ScreenChange[] };
const quoted = (s: string): string => `"${line(s).replace(/"/g, "'")}"`;
const ledgerTitle = (P: string): string => `# Phase ${P}: how the findings of the plan reviews were answered\n\ngsdt-plan adds a round for each review it folds in. The next review and replan read it; a builder does not need it.`;
/**
 * The top of the ledger file with the list of the holes that are left (LEFT_SCREENS): the ones it had, and the new ones. One goes away when the
 * owner's words (`said`) name it and the plan now changes that screen; one that they say to leave is not shown again. A first plan (`again` false) begins anew.
 */
const LEFT_USED = /Numbers used so far: (\d+)\./;
export function leftList(head: string, P: string, fresh: Left[], rows: ScreenChange[], said: string[], again: boolean): string {
  const [top = '', part = ''] = `${head}\n`.split(`\n${LEFT_SCREENS}\n`), old = again ? part.split('\n').filter((l) => /^- L\d+ /.test(l)) : [];
  const named = (l: string, how = ''): string[] => said.filter((x) => new RegExp(`${how}\\b${/^- (L\d+)/.exec(l)?.[1] ?? ''}\\b`, 'i').test(x));
  // a mention hides nothing: only their plain "leave L1"
  const words = (l: string): string => { const w = named(l, 'leave ').filter((x) => !/\b(not|never)\b|n['’]t\b/i.test(x)); return l.includes(LEFT_SAID) || w.length === 0 ? l : `${l}${LEFT_SAID}${quoted(w.join('. '))}`; };
  // no number twice in a phase: an old "add L1" would mean another hole
  let nr = Math.max(Number(LEFT_USED.exec(part)?.[1] ?? 0), ...part.split('\n').map((l) => Number(/^- L(\d+) /.exec(l)?.[1] ?? 0)));
  const now = [...old.filter((l) => named(l).length === 0 || !rows.some((r) => l.includes(quoted(r.was)))).map(words), ...fresh.map((x) => `- L${++nr} (plan ${x.rows[0]?.task.split('.')[0] ?? ''}): ${line(x.how).replace(/\.$/, '')} — agreed: ${x.rows.map((r) => quoted(r.was)).join('; ')}`)];
  const base = top.trim();
  if (nr === 0) return base;
  return `${base === '' ? ledgerTitle(P) : base}\n\n${LEFT_SCREENS}\n\nFound while planning. To mend one, a screen the owner agreed has to change, and nobody asked for that: so it is known and left on purpose, and no new finding, unless something a person saved is lost or a screen says something untrue. The owner sees this list before the build and may have one added. Numbers used so far: ${nr}.\n\n${now.length === 0 ? 'None now.' : now.join('\n')}`;
}
/** the changes of the agreed screens that the plan before had not; one that only says more keeps its `was` and is not new */
export const newScreens = (before: PlanData, after: PlanData): ScreenChange[] => (after.screen_changes ?? []).filter((x) => !(before.screen_changes ?? []).some((y) => y.was === x.was));
/** every difference in what the plan changes of the agreed screens, also other words or one taken back: the owner's yes is to just these */
export function otherScreens(before: PlanData, after: PlanData): string[] {
  const rows = (d: PlanData): string[] => (d.screen_changes ?? []).map((x) => `"${x.was}" to "${x.now}" (task ${x.task})`), [a, b] = [rows(before), rows(after)];
  return [...b.filter((x) => !a.includes(x)), ...a.filter((x) => !b.includes(x)).map((x) => `no longer ${x}`)];
}
/** asked once for each new change of an agreed screen that nobody asked for */
export function keepScreensPrompt(rows: ScreenChange[], may: string[], small: boolean): string {
  return `The owner agreed the screens, and nobody asked for ${rows.length === 1 ? 'this change' : 'these changes'} of them:

${bullets(rows.map((x) => `agreed: ${x.was}\n  your plan: ${x.now}`))}

Take each one out of the plan, with its tests, and send its entry in screen_changes again with an empty now (an empty list changes nothing); then build what the agreed screens say; when two agreed sentences do not fit, the narrower one. Mend what can be mended without it. Keep one only when without it something a person saved is lost, or a screen says something untrue: then leave its entry as it is.
${may.length === 0 ? 'None of the findings may be left open for it.' : `When nothing can be mended without the change, answer the finding again with real false and "left for the owner: <what a person then loses or does not see>". That is allowed for ${may.join(', ')} only.`} ${small ? REVISE : WHOLE_ANSWER}
`;
}

/** What is wrong with the answers to one finding, whoever gave them ('' = nothing): one answer, and a reason for a "not real". */
export function answerProblem(answers: { real: boolean; how: string }[]): string {
  if (answers.length === 0) return 'has no answer';
  if (answers.length > 1) return 'has two answers';
  return !answers[0]?.real && (answers[0]?.how ?? '').length < 10 ? 'say why it is not real' : '';
}

/** Paths a command names that must be there for it to run: bare words with a folder and an extension. */
function commandPaths(command: string): string[] {
  if (/(^|\s)(cd|pushd)\s|--prefix\b|--workspace\b|--filter\b|(^|\s)-C\s/.test(command)) return []; // another base folder
  const bare = command.replace(/'[^']*'|"[^"]*"/g, ' ').replace(/(?:\d?>>?|\s(?:-o|--out(?:put)?(?:-file)?|--outfile)[ =])\s*\S+/g, ' ');
  return bare.split(/[\s;&|()=,]+/).map((w) => w.replace(/^\.\//, '').replace(/(::|:\d).*$/, '').replace(/#.*$/, '')).filter((w) => /^[\w@.-]+(\/[\w@.[\]-]+)+\.\w+$/.test(w) && !w.startsWith('..'));
}

/** a file of tests by its name or folder, in the ways the languages do it (wider than gsd-core's own list) */
const TESTS = /(^|\/)(__tests__|tests?|specs?)\/|(^|\/)test_[^/]*$|[._-](test|spec)s?\.[^/]+$|[a-z0-9]Tests?\.\w+$/i;
const NO_SOURCE = /\.(md|txt|json|ya?ml|toml|ini)$|(^|\/)\.env[^/]*$/i;

/**
 * How far over its limit a plan may be and is saved all the same, with a warning. Of the 37 saved plans 12 are over the
 * limit of 8,000 words and 2 are over 10,000; a mend round costs about what one squeeze of the builder does, and a plan
 * more brings a builder more with its own start.
 */
const SPARE = 1.25;
/** The plan files with more words than the limit times `by`, counted in the file as the builder gets it: the program adds the texts of the ids, the tables and the frame. */
export function overWords(d: PlanData, c: Pick<PlanCtx, 'items' | 'size'>, by = SPARE): { file: string; words: number }[] {
  const s = c.size;
  if (s === undefined) return [];
  // without the line of the pages to read: it stops nothing
  return longFiles(renderPlans(d, c.items, { ...s.meta, uiPages: [] }), s.most * by);
}
export const longFiles = (files: Map<string, string>, most: number): { file: string; words: number }[] => [...files].map(([file, text]) => ({ file, words: wordCount(text) })).filter((x) => x.words > most);
/** the plans that are too long, as the checks say it: the limit, never the spare part */
export function sizeProblems(d: PlanData, c: PlanCtx): string[] {
  return overWords(d, c).filter((x) => !c.size?.over.includes(x.file)).map((x) => `plan ${x.file.slice((c.size?.meta.P.length ?? 0) + 1, -'-PLAN.md'.length)}: ${x.words} words in the file its builder reads, the most is ${c.size?.most}: more does not fit in its memory beside the code. Move tasks to another plan or split a task; leave no id, proof or hard case out`);
}

/** Everything wrong with a plan, in words that say what to change. [] = it passed. Takes arrange()'s data. */
export const checkPlan = (d: PlanData, c: PlanCtx): string[] => [...new Set(planProblems(d, c).map((x) => x.text))];
/** The same, each with the group that has to mend it: said here, where it is known, and never read out of the words. */
export function planProblems(d: PlanData, c: PlanCtx): Problem[] {
  const out: Problem[] = [];
  const g = c.group, home = homesOf(g ?? { nr: 0, groups: [], parts: [] }), nr = g?.nr ?? 0;
  const bad = (text: string, group = 0): void => {
    if (!out.some((x) => x.text === text && x.group === group)) out.push({ text, group });
  };
  for (const s of d.shape ?? []) bad(s, nr);
  const own = d.plans.filter((p) => g === undefined || nr === 0 || home.plan(p.id) === nr);
  if (own.length === 0 && g?.nr !== 0) bad('there is no plan', nr);
  if (own.length > MAX.plans && g?.nr !== 0) bad(`${own.length} plans: the most is ${MAX.plans}. Join small plans where the joined one keeps the other limits, and leave no id out. If that is not enough, ${g === undefined ? (c.replan ? PHASE_GREW : PHASE_TOO_BIG) : `group ${g.nr} is too big for one run: it has to be split in GROUPS.md`}`, nr);
  const all = d.plans.flatMap((p) => p.tasks.map((t) => ({ p, t })));
  const taskIds = new Set<string>();
  const known = (id: string): boolean => all.some((x) => x.t.id === id);

  // the order: what runs surely before what
  const byId = new Map(d.plans.map((p) => [p.id, p]));
  const needs = (p: OnePlan, seen = new Set<string>()): Set<string> => {
    for (const id of p.depends_on) if (!seen.has(id) && byId.has(id)) { seen.add(id); needs(byId.get(id) as OnePlan, seen); }
    return seen;
  };
  const makers = new Map<string, { p: OnePlan; i: number; id: string }[]>();
  const gone = new Map<string, { p: OnePlan; i: number; id: string }[]>();
  for (const p of d.plans) p.tasks.forEach((t, i) => t.files.forEach((f) => {
    const m = f.change === 'create' ? makers : f.change === 'delete' ? gone : null;
    if (m !== null) m.set(f.path, [...(m.get(f.path) ?? []), { p, i, id: t.id }]);
  }));
  /** made by this task (own), or by one that surely ran before it */
  const madeBy = (file: string, p: OnePlan, i: number, own: boolean): boolean =>
    (makers.get(file) ?? []).some((m) => (m.p === p ? m.i < i || (own && m.i === i) : needs(p).has(m.p.id)));

  const seenPlans = new Set<string>(), all0 = bad;
  for (const p of d.plans) {
    const at = `plan ${p.id}`, whose = home.plan(p.id), bad = (s: string): void => all0(s, whose);
    if (!/^\d\d+$/.test(p.id)) bad(`${at}: the id must be a number ("1", "2", …)`);
    if (seenPlans.has(p.id)) bad(`${at}: the id is used twice`);
    seenPlans.add(p.id);
    if (p.title === '') bad(`${at}: no title`);
    if (p.objective === '') bad(`${at}: no objective`);
    if (p.truths.filter((t) => t !== '').length === 0) bad(`${at}: no truth: say what anyone can observe when it is done`);
    if (p.tasks.length === 0) bad(`${at}: no task`);
    if (p.tasks.length > MAX.tasks) bad(`${at}: ${p.tasks.length} tasks: the most is ${MAX.tasks}; split the plan or join tasks`);
    for (const id of p.depends_on) if (!byId.has(id) || id === p.id) bad(`${at}: depends_on names ${id}, which is ${id === p.id ? 'itself' : 'no plan here'}`);
    if (needs(p).has(p.id)) bad(`${at}: depends_on goes round in a circle`);
    if (g === undefined && c.items.some((i) => i.kind === 'requirement') && !p.tasks.some((t) => t.proves.some((q) => q.ids.some((id) => c.items.some((i) => i.kind === 'requirement' && i.id === id))))) {
      bad(`${at}: no task proves a requirement id: name the one it serves, or fold the plan into another`);
    }
    for (const l of p.links) for (const f of [l.from, l.to]) if (!c.exists(f) && !makers.has(f)) bad(`${at}: links names ${f}, which does not exist and no task creates (files only; symbols go in via)`);
    p.tasks.forEach((t, i) => {
      const w = `task ${t.id === '' ? `${p.id}.${i + 1}` : t.id}`;
      if (!new RegExp(`^${p.id}\\.\\d+$`).test(t.id)) bad(`${w}: the id must be ${Number(p.id) || p.id}.<number>`);
      if (taskIds.has(t.id)) bad(`${w}: the id is used twice`);
      taskIds.add(t.id);
      if (t.name === '') bad(`${w}: no name`);
      if (t.files.length === 0) bad(`${w}: no file`);
      if (t.files.length > MAX.files) bad(`${w}: ${t.files.length} files: the most is ${MAX.files}; split the task`);
      for (const f of t.files) {
        if (f.path === '' || f.path.startsWith('/') || /^[A-Za-z]:|\\|[*?]|\/$/.test(f.path) || f.path.split('/').some((x) => x === '..' || x === '.git')) {
          bad(`${w}: "${f.path}" is not a path of one file from the repo root`);
          continue;
        }
        if (/^\.planning\/(phases\/|(ROADMAP|STATE|REQUIREMENTS)\.md|state\.json)/.test(f.path)) bad(`${w}: ${f.path} is kept by the workflow, not by a task`);
        const before = madeBy(f.path, p, i, false);
        if (f.change === 'create') {
          if (c.exists(f.path) && !(gone.get(f.path) ?? []).some((m) => m.p === p && m.i < i)) bad(`${w}: ${f.path} already exists: use "modify"`);
          else if ((makers.get(f.path) ?? []).length > 1 && before) bad(`${w}: ${f.path} is created twice: use "modify" here`);
          else if (c.ignored(f.path)) bad(`${w}: ${f.path} is ignored by git, so the change would be lost`);
        } else if (f.change === 'modify' || f.change === 'delete') {
          if (!c.exists(f.path) && !before) bad(`${w}: ${f.path} does not exist${makers.has(f.path) ? ' yet: the plan that creates it does not surely run before (depends_on)' : ': check the path, or use "create"'}`);
        } else bad(`${w}: ${f.path}: change must be create, modify or delete`);
      }
      for (const f of t.read_first) if (!c.exists(f) && !madeBy(f, p, i, false)) bad(`${w}: read_first names ${f}, which does not exist${g !== undefined && makers.has(f) ? ' yet: the plan that creates it does not surely run before (depends_on)' : ''}`);
      if (t.action.length < 60) bad(`${w}: the action is too short to build from: name the exact change`);
      if (t.action.length > MAX.action) bad(`${w}: the action is too long (${t.action.length} characters, the most is ${MAX.action}): split the task or say less`);
      if (/```|~~~/.test(`${t.action}\n${t.test_first}`)) bad(`${w}: a code block: say the change in words with exact names`);
      const hole = /\b(TODO|TBD|FIXME)\b|\?\?\?/.exec(t.action);
      if (hole) bad(`${w}: the action still says ${hole[0]}: decide it, and write the choice in assumptions`);
      if (c.tdd && t.test_first === '') bad(`${w}: test_first is empty: say which failing test comes first, or "none: <why>"`);
      // gsd-core's build stops at a test-first task with no failing test in a test runner's report (tdd.md, RED step 4)
      if (c.tdd && t.test_first !== '' && !/^none\b/i.test(t.test_first) && t.files.some((f) => !TESTS.test(f.path) && !NO_SOURCE.test(f.path)) && !t.files.some((f) => TESTS.test(f.path))) {
        bad(`${w}: test_first, but no test file in files: the build stops there without a failing test from the test runner. Add the test file, or say "none: <why>" and move the script or browser check into the action`);
      }
      if (t.done.filter((x) => x !== '').length === 0) bad(`${w}: done is empty`);
      for (const q of t.proves) {
        if (q.by.length < 5 || HOLLOW.test(q.by)) bad(`${w}: proves ${q.ids.join(', ') || 'something'} by nothing: name the test or check`);
        if (HOLLOW.test(q.start)) bad(`${w}: ${q.by}: start is empty: name the data (fixture, helper or values), who is signed in and the steps before`);
        if (HOLLOW.test(q.expect) || NO_EXPECT.test(q.expect)) bad(`${w}: ${q.by}: expect must be the exact thing the assertion looks at (a value, a text, a status)`);
        for (const id of q.ids) {
          const of = home.id(id);
          if (of !== 0 && of !== nr && nr > 0 && whose === nr) bad(`${w}: proves ${id}, which belongs to group ${of}: leave it there`);
          else if (of === 0 && !c.items.some((x) => x.id === id)) bad(`${w}: proves ${id}, which is not one of the ids of this phase`);
        }
      }
      for (const h of t.hard) {
        const at = `${w}: hard cases of ${h.names.join(', ') || '?'}`;
        if (h.kind !== 'screen' && h.kind !== 'write') { bad(`${at}: kind must be screen or write`); continue; }
        if (h.names.length === 0) bad(`${w}: an entry of hard names no ${h.kind === 'screen' ? 'screen' : 'stored thing'}`);
        const missing = HARD[h.kind].filter((k) => !h.cases.some((x) => x.case === k));
        if (missing.length > 0) bad(`${at}: not answered: ${missing.join(', ')}`);
        const seen = new Set<string>();
        for (const k of h.cases) {
          if (!HARD[h.kind].includes(k.case)) bad(`${at}: "${k.case}" is no case of a ${h.kind}`);
          else if (seen.has(k.case)) bad(`${at}: ${k.case} is there twice`);
          seen.add(k.case);
          if (k.by !== '' && !all.some((x) => x.t.proves.some((q) => q.by === k.by))) bad(`${at}: ${k.case}: no proof is called "${k.by}": use the exact \`by\` of one in proves`);
          if (k.by === '' && (k.why.length < 15 || HOLLOW.test(k.why))) bad(`${at}: ${k.case}: name the proof, or give the real reason why it cannot happen`);
        }
      }
      if (t.checks.length === 0) bad(`${w}: no check: give a command that proves it`);
      for (const k of t.checks) {
        const cmd = k.command;
        if (HOLLOW.test(cmd) || /^missing\b/i.test(cmd) || /^[A-Z][a-z]+(\s+[a-z]+){2,}[.]?$/.test(cmd)) {
          bad(`${w}: "${cmd}" is not a runnable command`);
          continue;
        }
        if (/\s--watch(All)?\b(?!=false)/.test(cmd)) bad(`${w}: "${cmd}" never ends (watch mode)`);
        for (const f of commandPaths(cmd)) if (!c.exists(f) && !madeBy(f, p, i, true) && !c.ignored(f)) bad(`${w}: the check "${cmd}" names ${f}, which does not exist and no task creates before it`);
        if (c.scripts !== null && !all.some((x) => x.t.files.some((f) => f.path === 'package.json')) && !/--prefix|--workspace|--filter|\s-[wC]\s|(^|\s)cd\s/.test(cmd)) {
          for (const m of cmd.matchAll(/(?:^|[\s;&|(])(?:npm|pnpm|yarn|bun)\s+(?:run(?:-script)?\s+([\w:.-]+)|(test)\b)/g)) {
            const s = (m[1] ?? m[2]) as string;
            if (!c.scripts.has(s)) bad(`${w}: the check "${cmd}" runs the script "${s}", which package.json does not have`);
          }
        }
        if (HOLLOW.test(k.fails_when) || /^(the |a )?(command|test|tests|check|it|error|an error)\s*(fails?|occurs?|does(n't| not) work)?\.?$/i.test(k.fails_when)) bad(`${w}: fails_when of "${cmd}" must name the signal (an exit code, a line of output)`);
      }
    });
  }

  for (const x of sizeProblems(d, c)) bad(x, nr);
  // two groups are planned apart: what both create without knowing of each other is seen here only
  if (g !== undefined) for (const [f, ms] of makers) for (const [i, a] of ms.entries()) for (const b of ms.slice(i + 1)) {
    if (a.p !== b.p && !needs(b.p).has(a.p.id) && !needs(a.p).has(b.p.id)) bad(`${f} is created by task ${a.id} and by task ${b.id}: only the first one creates it, the later one says "modify" and depends_on plan ${a.p.id}`, Math.max(home.plan(a.p.id), home.plan(b.p.id)));
  }

  const screens = all.flatMap(({ t }) => t.hard.filter((h) => h.kind === 'screen').flatMap((h) => h.names));
  for (const x of c.pages) if (!screens.some((s) => namesPage(s, x))) bad(`page ${x} of the layout is in no screen entry of hard: add it to the task that changes it (its path in names)`, home.page(x));
  const mine = own.flatMap((p) => p.tasks).flatMap((t) => t.hard.filter((h) => h.kind === 'screen').flatMap((h) => h.names));
  for (const x of g?.groups.find((y) => y.nr === nr)?.pages ?? []) if (screens.some((s) => namesPage(s, x)) && !mine.some((s) => namesPage(s, x))) bad(`page ${x} of the layout is in no screen entry of hard in this group: another group has one, but this group changes the page too`, nr);
  const shown = c.items.find((i) => i.kind === 'screen');
  if (screens.length === 0 && c.pages.length === 0 && shown !== undefined) bad('this phase has agreed screens, but no task has a screen entry in hard', home.id(shown.id));
  for (const i of c.items) {
    if (i.kind === 'screen' && i.open) continue; // nobody agreed what is right: an assumption, not a promise
    if (!all.some(({ t }) => t.proves.some((q) => q.ids.includes(i.id)))) bad(`${i.id} (${i.text.length > 90 ? `${i.text.slice(0, 90)}…` : i.text}): no task proves it`, home.id(i.id));
  }

  const risks = new Set<string>();
  for (const [i, r] of d.risks.entries()) {
    const w = `risk ${r.id}`, bad = (s: string): void => all0(s, home.entry('risks', i));
    if (r.id === '' || risks.has(r.id)) bad(`${w}: every risk needs its own id`);
    risks.add(r.id);
    if (r.finding === '') bad(`${w}: no finding`);
    if (r.task !== '' && !known(r.task)) bad(`${w}: task ${r.task} does not exist`);
    if (r.task === '' && r.dismissed.length < 15) bad(`${w}: name the task that handles it, or a real reason why none is needed`);
    if (r.where === '') bad(`${w}: where is empty: give path:line`);
    for (const x of r.where.split(/[,;]\s*|\s+and\s+/).map((y) => y.trim()).filter((y) => y !== '')) {
      const m = /^[`(]*([^\s`:()]+)(?::(\d+)(?:[-–](\d+))?)?/.exec(x);
      if (/^\d+([-–]\d+)?$/.test(x)) continue; // "a.ts:3, 9": another line of the same file
      const f = m?.[1] ?? '';
      if (g !== undefined && makers.has(f)) continue; // an earlier group makes it: nobody can count its lines yet
      if (!c.exists(f)) {
        bad(`${w}: where names ${x}: there is no file ${f}`);
        continue;
      }
      const n = c.lines(f), last = Number(m?.[3] ?? m?.[2] ?? 0);
      if (n !== null && last > n) bad(`${w}: where names ${f}:${last}, but the file has ${n} lines`);
    }
  }
  if (c.security && d.threats.length === 0) bad('threats is empty: name the trust boundary this phase touches and what guards it (one line is enough)');
  d.threats.forEach((t, i) => {
    const bad = (s: string): void => all0(s, home.entry('threats', i));
    if (t.task !== '' && !known(t.task)) bad(`threat ${i + 1} (${t.component}): task ${t.task} does not exist`);
    if (t.task === '' && t.accepted.length < 10) bad(`threat ${i + 1} (${t.component}): name the task that does it, or say in accepted why none is needed`);
  });
  const changes = d.screen_changes ?? [];
  if (changes.length > 0 && (c.agreed ?? '') === '') bad('screen_changes: this phase has no agreed screens (UI-AGREED.md): leave the list empty and say it in assumptions', home.entry('screen_changes', 0));
  for (const [i, x] of changes.entries()) {
    const bad = (s: string): void => all0(s, home.entry('screen_changes', i));
    if (!known(x.task)) bad(`screen_changes ${i + 1}: task ${x.task === '' ? '""' : x.task} does not exist`);
    if (x.was.length < 3 || x.now.length < 3) bad(`screen_changes ${i + 1}: say what the agreed screens say (was) and what they must say instead (now)`);
  }
  // in the text nobody reads it: the build would start without the owner's yes
  if (changes.length === 0 && /ui_deviation/.test(JSON.stringify(d))) bad('ui_deviation_from does not belong in the text: put each change of the agreed screens in screen_changes (the program writes the mark at the top of the plan), or keep to the agreed screens and leave the word out');
  for (const [i, n] of d.new_packages.entries()) if (!known(n.task)) bad(`new package ${n.name}: name the task that installs it`, home.entry('new_packages', i));
  /** "the same as F2": two readers found one thing, and it is answered once */
  const SAME = /^the same as F\d+\W*/i, weight = (f: string, unknown: number): number => { const i = ['low', 'medium', 'high', 'critical', 'blocker'].indexOf((c.severity?.[f] ?? '').toLowerCase()); return i < 0 ? unknown : Math.min(i, 3); };
  const same = (a: Answer | undefined): string => /^the same as (F\d+)\b/i.exec(a?.how ?? '')?.[1]?.toUpperCase() ?? '';
  for (const f of c.ask) {
    const bad = (s: string): void => all0(s, nr);
    const mine = d.answers.filter((x) => x.finding === f);
    const a = mine[0];
    const before = c.before !== undefined && (c.fresh ?? c.ask).includes(f) ? c.before : null;
    const wrong = answerProblem(mine);
    if (a === undefined || mine.length > 1) bad(`finding ${f} ${wrong}`);
    else if (a.real && c.declined?.includes(f)) bad(`finding ${f}: ${c.foreman?.includes(f) === true ? 'it is left out of this plan' : 'the owner declined it'}: real is false, and the plan changes nothing for it`);
    else if (!a.real && LEFT.test(a.how) && !c.mayLeave?.includes(f)) bad(`finding ${f} cannot be left for the owner: mend it (inside the agreed screens when that can be), or say why it is not real`);
    else if (!a.real && c.wanted?.includes(f)) bad(`finding ${f}: the owner wants this change, so real is true: write it into the plan`);
    else if (!a.real && c.must?.includes(f)) bad(`finding ${f}: what the plan changes in the agreed screens was refused, so real is true: take that change back, or do it the way they said`);
    else if (a.real && !known(a.task)) {
      if (before === null ? c.before === undefined : !before.plans.some((p) => p.tasks.some((t) => t.id === a.task))) bad(`finding ${f} is real: name the task that handles it`);
    } else if (wrong !== '') bad(`finding ${f}: ${wrong}`);
    else if (a.real && before !== null && c.held?.includes(f) !== true && print(before, a.task) === print(d, a.task)) bad(`finding ${f} is real, but task ${a.task} is as it was: change the task (or its risk or threat), or say why the finding is not real`);
    const at = same(a), other = d.answers.find((x) => x.finding === at);
    if (at === '') continue;
    if (other === undefined || at === f) bad(`finding ${f} points to ${at}, which is no finding you answered`);
    else if (other.real !== a?.real) bad(`finding ${f} points to ${at}, but one is real and the other is not`);
    else if (a?.real === false && c.severity !== undefined && weight(f, 9) > weight(at, -1) && a.how.replace(SAME, '').length < 10) bad(`finding ${f} points to ${at}, which weighs less: say here too why it is not real`);
    else if (!other.real && LEFT.test(other.how) && !c.mayLeave?.includes(f)) bad(`finding ${f} points to ${at}, which is left for the owner, and ${f} cannot be: mend it, or say why it is not real`);
    else if (same(other) !== '') bad(`finding ${f} points to ${at}, which points on: say there what was done`);
  }
  return out;
}

// ── the PLAN.md files ───────────────────────────────────────────────────────

export type RenderMeta = {
  P: string; dir: string; phaseTitle: string;
  /** `gsdt`: each plan names our own builder (src/builder.ts) */
  builder?: 'gsd' | 'gsdt';
  /** the agent's gsd-core folder, as the plans name it */
  core: string;
  tdd: boolean; security: boolean;
  /** the files every plan points at */
  context: string[];
  /** the text of what the owner agreed (the stack, the spec): a package named there needs no new yes */
  agreedPackages: string;
  /** the hash of the agreed UI-SPEC, or '' */
  agreedScreens?: string;
  /** the pages the UI-SPEC has a heading for; not given = none */
  uiPages?: string[];
  /** what the last look left open: the plans are written, but not ready to build */
  open?: { id: string; text: string }[];
  /** a replan: the commit of REVIEWS.md and its findings */
  ledger: { sha: string; findings: Finding[]; owner?: OwnerWord[] } | null;
  /** the rounds each plan file has so far, and what stands above them in the ledger file (oldLedger) */
  oldLedgers: Record<string, string>;
  ledgerHead?: string;
  /** a later group of a phase planned in groups: its number; its threats are counted by themselves, and the first thin slice is behind it */
  group?: number;
};
/** prose inside a tag: nothing in it may read as a tag */
const prose = (s: string): string => s.replace(/<(?=[/!A-Za-z])/g, '&lt;');
const line = (s: string): string => prose(flat(s));
/** a fault's words in a plan: an example's id there is read as its outcome (exampleCoverage) */
export const inPlan = (s: string): string => line(s).replace(/\bEX-(?=\d)/g, 'EX ');
const cell = (s: string): string => line(s).replace(/(?<!\\)\|/g, '\\|');
const yq = (s: string): string => `"${flat(s).replace(/\\/g, '\\\\').replace(/"/g, "'")}"`;
const yword = (s: string): string => (/^[\w./@+-]+$/.test(s) ? s : yq(s));
/** the word in the table of the screen changes, for the owner's question */
const UNASKED = 'nobody asked for it';
const table = (head: string[], rows: string[][]): string => `| ${head.join(' | ')} |\n|${head.map(() => '---|').join('')}\n${rows.map((r) => `| ${r.map(cell).join(' | ')} |`).join('\n')}`;

const taskWords = (id: string): string => (id === '' ? '' : `Plan ${id.split('.')[0]}, Task ${id.split('.')[1]}`);
const planOf = (d: PlanData, task: string): string => d.plans.find((p) => p.tasks.some((t) => t.id === task))?.id ?? (d.plans[0]?.id ?? '01');
/** the threats with their ids (`T-<P>-01` …, numbered through the phase) and the plan each belongs to */
export const threatIds = (d: PlanData, P: string, group = 1): (Threat & { id: string; plan: string })[] => d.threats.map((t, i) => ({ ...t, id: `T-${P}-${String((group > 1 ? group * 100 : 0) + i + 1).padStart(2, '0')}`, plan: planOf(d, t.task) }));
/** the requirement ids a set of tasks proves, in the phase's order */
export const requirementsOf = (tasks: PlanTask[], items: Item[]): string[] => items.filter((i) => i.kind === 'requirement' && tasks.some((t) => t.proves.some((q) => q.ids.includes(i.id)))).map((i) => i.id);

const agreed = (name: string, text: string): boolean => name !== '' && new RegExp(`(?<![\\w@/-])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w/-])`, 'i').test(text);

/** The ledger section of an older plan file ('' = none). */
export function ledgerOf(planText: string): string {
  const s = section(planText, /^##\s+Review Dispositions Ledger/);
  if (s.trim() === '') return '';
  // down to the next part of the plan; the same tag in a code block is an example in an answer
  const ls = s.split('\n');
  let fence = false;
  const end = ls.findIndex((l) => {
    if (/^\s*(```|~~~)/.test(l)) fence = !fence;
    return !fence && /^\s*<(?:threat_model|verification|success_criteria|output)>/.test(l);
  });
  return `## Review Dispositions Ledger\n${(end < 0 ? ls : ls.slice(0, end)).join('\n').replace(/\n+$/, '')}`;
}

// The answers to the reviews stand in a file of their own: a builder does not need them, and they grow with each round.
// One for the phase, by plan: it outlives a plan that is dropped, and its name is no plan file for gsd-core or the flow.
// The plan keeps the line of each round: "is this review folded in" is read there (reviewReplanned, gsdt-plan, the foreman).
export const LEDGER_SUFFIX = '-PLAN-LEDGER.md';
const LEDGER = '## Review Dispositions Ledger';
const ledgerNote = (P: string, dir: string): string => `How each finding of the plan reviews was answered: .planning/phases/${dir}/${P}${LEDGER_SUFFIX}. For the next review and replan; the build does not need it.`;
const NOTE = /^How each finding of the plan reviews was answered: \S+-PLAN-LEDGER\.md\. .*$/m;

/** The rounds so far, by plan file: those of the ledger file (`text`), and what a plan holds itself: one from before, or one that gsd-core folded a review into. */
export function oldLedger(plans: Record<string, string>, text: string): { oldLedgers: Record<string, string>; ledgerHead: string } {
  const [head = '', ...parts] = `\n${lf(text)}`.split(/^(?=## \S+-PLAN\.md$)/m); // the line break: a file with nothing above its first plan is split there too
  const out: Record<string, string> = {};
  for (const p of parts) {
    const file = (p.split('\n')[0] as string).slice(3), rounds = p.slice(p.indexOf('\n') + 1).trim();
    out[file] = [out[file] ?? '', rounds].filter((x) => x !== '').join('\n\n');
  }
  for (const [file, plan] of Object.entries(plans)) {
    const inside = ledgerOf(plan).slice(LEDGER.length).replace(NOTE, '');
    for (const r of inside.split(/^(?=### Round \d+ — )/m).map((x) => x.trim()).filter((x) => x !== '')) {
      const kept = out[file] ?? '', title = /^### Round \d+ — .*/.exec(r)?.[0] ?? '', body = r.slice(title.length).trim();
      if (kept.split(/^(?=### Round \d+ — )/m).some((x) => x.split('\n').includes(title) && x.includes(body))) continue;
      out[file] = kept === '' ? r : `${kept}\n\n${r}`;
    }
  }
  return { oldLedgers: out, ledgerHead: head.trim() };
}

/** The rounds of one plan with the one of this replan. */
function roundsOf(d: PlanData, p: OnePlan, meta: RenderMeta, file: string): string {
  const old = meta.oldLedgers[file] ?? '';
  if (meta.ledger === null) return old;
  const mine = meta.ledger.findings.map((f) => ({ f, a: d.answers.find((x) => x.finding === f.id) })).filter((x) => x.a !== undefined && planOf(d, x.a.task) === p.id) as { f: Finding; a: Answer }[];
  // a review that found nothing is said once: else the plans stay older than the review, and the flow asks for a replan for ever
  const none = meta.ledger.findings.length === 0 && p.id === d.plans[0]?.id;
  if (mine.length === 0 && !none) return old;
  const round = 1 + Math.max(0, ...[...old.matchAll(/^### Round (\d+)/gm)].map((m) => Number(m[1])));
  const short = (f: Finding): string => `${f.id}: ${f.text.length > 220 ? `${f.text.slice(0, 220)}…` : f.text}`;
  const no = (f: Finding): string => { const o = meta.ledger?.owner?.find((x) => x.declined && x.finding === f.id); return o === undefined ? '' : `${o.by === 'foreman' ? 'Foreman, brave' : 'Owner'}: ${o.words}`; };
  const yes = mine.filter((x) => x.a.real), noes = mine.filter((x) => !x.a.real);
  return [
    ...(old === '' ? [] : [old, '']), `### Round ${round} — ${meta.ledger.sha}`,
    ...(none ? ['', 'The review found nothing to change.'] : []),
    ...(yes.length > 0 ? ['', '### Review Feedback Addressed', table(['Concern', 'Severity', 'How Addressed'], yes.map((x) => [short(x.f), x.f.severity || 'not rated', `${taskWords(x.a.task)}: ${x.a.how}`]))] : []),
    ...(noes.length > 0 ? ['', '### Review Feedback Deferred', table(['Concern', 'Reason'], noes.map((x) => [short(x.f), no(x.f) !== '' ? no(x.f) : x.a.how]))] : []),
  ].join('\n');
}

/** The rounds of every plan, also of one that is gone, after this replan. */
export function ledgerRounds(d: PlanData, meta: RenderMeta): Record<string, string> {
  const out = { ...meta.oldLedgers };
  for (const p of d.plans) {
    const file = `${meta.P}-${p.id}-PLAN.md`, rounds = roundsOf(d, p, meta, file);
    if (rounds !== '') out[file] = rounds;
  }
  return out;
}

/** The text of <P>-PLAN-LEDGER.md ('' = no review was folded in yet). */
export function renderLedgerFile(d: PlanData, meta: RenderMeta, all = ledgerRounds(d, meta)): string {
  const rounds = Object.entries(all);
  if (rounds.length === 0 && (meta.ledgerHead ?? '') === '') return '';
  const head = (meta.ledgerHead ?? '') !== '' ? meta.ledgerHead : ledgerTitle(meta.P);
  return `${[head, ...rounds.map(([f, r]) => `## ${f}\n\n${r}`)].join('\n\n')}\n`;
}

/** Where the text of each kind of id stands: the plan names the id only. */
function whereIds(items: Item[], meta: RenderMeta): string[] {
  const has = (...k: Item['kind'][]): boolean => items.some((i) => k.includes(i.kind));
  const nth = [['AC', 'criterion', 'Acceptance Criteria'], ['EDGE', 'edge', 'Edge Coverage'], ['NOT', 'must-not', 'Prohibitions']].filter(([a, k]) => items.some((i) => i.kind === k && i.id.startsWith(`${a}#`)));
  const out = [
    ...(nth.length > 0 ? [`${nth.map(([a, , t]) => `${a}#n is line n of ${t}`).join(', ')} in ${meta.P}-SPEC.md (dismissed lines do not count)`] : []),
    ...(items.some((i) => i.id.startsWith('SC#')) ? ['SC#n is success criterion n of the phase in ROADMAP.md'] : []),
    ...(has('screen') ? [`UI#n is a line at the top of this file, from ${meta.P}-UI-SPEC.md`] : []),
    ...(has('requirement') ? ['a requirement by its name is in .planning/REQUIREMENTS.md'] : []),
    ...(has('example') ? [`EX-n is in ${meta.P}-SPEC.md, its values are asserted exactly`] : []),
    ...(has('walk') ? [`T1, T2, … are walks in ${meta.P}-LAYOUT.md`] : []),
  ];
  return out.length > 0 ? [`${out.join('. ')}.`, ''] : [];
}

/** The PLAN.md files, name → text, in the shape gsd-core's executor and this toolkit's flow read. */
/** the line of a plan that names our own builder, as gsd-core's routing reads it */
export const BUILDER_HINT = 'agent_hint: gsdt-builder';
export function renderPlans(d: PlanData, items: Item[], meta: RenderMeta): Map<string, string> {
  const out = new Map<string, string>();
  const threats = threatIds(d, meta.P, meta.group);
  d.plans.forEach((p, pi) => {
    const file = `${meta.P}-${p.id}-PLAN.md`;
    const proofs = new Set(p.tasks.flatMap((t) => t.proves.flatMap((q) => q.ids)));
    const mine = items.filter((i) => proofs.has(i.id));
    const files = new Map<string, PlanFile>();
    for (const t of p.tasks) for (const f of t.files) files.set(f.path, { ...f, change: files.get(f.path)?.change === 'create' && f.change === 'modify' ? 'create' : f.change, what: [files.get(f.path)?.what ?? '', f.what].filter((x, i, a) => x !== '' && a.indexOf(x) === i).join('; ') });
    const kept = [...files.values()].filter((f) => f.change !== 'delete'), deleted = [...files.values()].filter((f) => f.change === 'delete');
    const ask = d.new_packages.filter((n) => planOf(d, n.task) === p.id && !agreed(n.name, meta.agreedPackages));
    const packages = d.new_packages.filter((n) => planOf(d, n.task) === p.id);
    const changes = (d.screen_changes ?? []).filter((x) => planOf(d, x.task) === p.id);
    const L: string[] = [];
    L.push('---', `phase: ${meta.dir}`, `plan: "${p.id}"`, 'type: execute', ...(meta.builder === 'gsdt' ? [BUILDER_HINT] : []), `wave: ${p.wave}`, `depends_on: [${p.depends_on.map((x) => `"${meta.P}-${x}"`).join(', ')}]`,
      `files_modified: [${kept.map((f) => yword(f.path)).join(', ')}]`, ...(deleted.length > 0 ? [`files_deleted: [${deleted.map((f) => yword(f.path)).join(', ')}]`] : []),
      `autonomous: ${ask.length === 0}`, ...(changes.length > 0 ? [`ui_deviation_from: ${meta.agreedScreens ?? ''}`] : []), `requirements: [${requirementsOf(p.tasks, items).join(', ')}]`, 'must_haves:', '  truths:');
    for (const t of p.truths) L.push(`    - ${yq(t)}`);
    for (const i of mine) if (i.kind === 'decision') L.push(`    - ${yq(`${i.id}: ${i.text}`)}`);
    for (const i of mine) if ((i.kind === 'screen' || i.kind === 'edge') && !i.backstop && !i.open) L.push(`    - ${yq(`${i.id}: ${i.text}`)}`);
    for (const i of mine) if (i.backstop) L.push(`    - statement: ${yq(i.kind === 'screen' ? `${i.id}: ${i.text}` : i.text)}`, '      verification: backstop');
    if (kept.length > 0) L.push('  artifacts:');
    for (const f of kept) L.push(`    - path: ${yword(f.path)}`, `      provides: ${yq(f.what === '' ? p.title : f.what)}`);
    if (p.links.length > 0) L.push('  key_links:');
    for (const l of p.links) L.push(`    - from: ${yword(l.from)}`, `      to: ${yword(l.to)}`, `      via: ${yq(l.via)}`);
    const nots = mine.filter((i) => i.kind === 'must-not');
    if (nots.length > 0) L.push('  prohibitions:');
    for (const i of nots) L.push(`    - statement: ${yq(i.text)}`, `      status: ${i.open ? 'unresolved' : 'resolved'}`, `      verification: ${i.verification ?? 'test'}`);
    L.push('---', '', '<objective>', prose(p.objective), '</objective>', '');
    L.push('<execution_context>', `@${meta.core}/workflows/execute-plan.md`, `@${meta.core}/templates/summary.md`, ...(ask.length > 0 ? [`@${meta.core}/references/checkpoints.md`] : []), '</execution_context>', '');
    // a page without a heading is left out, for nobody can read it by one
    const reads = (p.pages ?? []).filter((x) => meta.uiPages?.includes(x)).map((x) => `"## Page: ${line(x)}"`);
    L.push('<context>', ...meta.context.map((f) => `@${f}`), ...(reads.length > 0 ? [`Of ${meta.P}-UI-SPEC.md read by heading: "## Shared" and every other part that is no page, and ${reads.join(', ')}. Before you change something on another page, read its heading too.`] : []), ...p.depends_on.map((x) => `@.planning/phases/${meta.dir}/${meta.P}-${x}-SUMMARY.md`), '</context>', '', '<tasks>', '');

    const isTracer = (i: number): boolean => pi === 0 && i === 0 && (meta.group ?? 1) === 1;
    const hand = p.tasks.flatMap((t) => t.by_hand);
    const handAt = p.tasks.reduce((at, _t, i) => (isTracer(i) ? at : i), -1);
    p.tasks.forEach((t, i) => {
      const installs = ask.filter((n) => n.task === t.id);
      if (installs.length > 0) {
        L.push('<task type="checkpoint:human-verify" gate="blocking-human">', `  <what-built>Nothing yet: the next task installs ${line(installs.map((n) => `${n.name} (${n.manager}): ${n.why}`).join('; '))}</what-built>`,
          `  <how-to-verify>The owner has not agreed ${installs.length === 1 ? 'this package' : 'these packages'} yet. Look at ${installs.length === 1 ? 'its page' : 'their pages'} in the ${line([...new Set(installs.map((n) => n.manager))].join(', '))} registry: the name, the publisher, the age, the downloads.</how-to-verify>`,
          '  <resume-signal>Type "approved", or name what to use instead</resume-signal>', '</task>', '');
      }
      const tdd = meta.tdd && t.test_first !== '' && !/^none\b/i.test(t.test_first);
      const own = t.files.filter((f) => f.change !== 'create').map((f) => f.path);
      L.push(`<task type="${isTracer(i) ? 'tracer' : 'auto'}"${tdd ? ' tdd="true"' : ''}>`, `  <name>Task ${t.id.split('.')[1] ?? i + 1}: ${line(t.name)}</name>`, `  <files>${t.files.map((f) => f.path).join(', ')}</files>`,
        `  <read_first>${[...new Set([...own, ...t.read_first])].join(', ') || meta.context[0]}</read_first>`);
      if (tdd) L.push(`  <behavior>Write these tests first and see them fail for this reason: ${prose(t.test_first)}</behavior>`);
      L.push(`  <action>${prose(t.action)}</action>`, '  <verify>');
      for (const k of t.checks) L.push(`    <automated>${k.command.replace(/<\/automated>/g, '')}</automated>`, `    <fails_when>${line(k.fails_when)}</fails_when>`);
      if (i === handAt) for (const h of hand) L.push(`    <human-check>${line(h)}</human-check>`);
      L.push('  </verify>', '  <acceptance_criteria>', ...t.done.map((x) => `    - ${line(x)}`), '  </acceptance_criteria>', '  <done>Every criterion above holds and the checks pass.</done>', '</task>', '');
    });
    L.push('</tasks>', '');
    // "EX 1", not its id: what follows an example's id in a plan is read as its outcome (exampleCoverage)
    if (pi === 0 && (meta.open ?? []).length > 0) L.push(PLAN_OPEN, '', PLAN_OPEN_SAYS, '', ...(meta.open ?? []).map((x) => `- ${x.id}: ${inPlan(x.text)}`), '');
    if (changes.length > 0) L.push(SCREEN_CHANGES, '', 'Nothing is built before the owner agrees to these and UI-SPEC.md says them.', '', changes.some((x) => x.unasked) ? table(['Task', 'Agreed', 'This plan', 'Asked for'], changes.map((x) => [x.task.split('.')[1] ?? '', x.was, x.now, x.unasked ? UNASKED : ''])) : table(['Task', 'Agreed', 'This plan'], changes.map((x) => [x.task.split('.')[1] ?? '', x.was, x.now])), '');
    const no = (id: string): string => id.split('.')[1] ?? '';
    // each proof gets an id: the hard cases point at it, and nothing about it is said twice
    const every = p.tasks.flatMap((t) => t.proves.map((q) => ({ q, task: no(t.id) }))).map((x, i) => ({ ...x, id: `P${i + 1}` }));
    // the ids last: what follows an example's id on a line is read as its outcome (exampleCoverage)
    if (every.length > 0) L.push('## Every proof', '', ...whereIds(mine, meta), table(['Proof', 'Task', 'Test or check', 'Starts from', 'Must see', 'IDs'], every.map((x) => [x.id, x.task, x.q.by, x.q.start, x.q.expect, x.q.ids.join(', ') || '—'])), '');
    const hard = p.tasks.flatMap((t) => t.hard);
    if (hard.length > 0) L.push('## Hard cases', '', ...hard.map((h) => {
      const said = new Map<string, string[]>();
      for (const k of h.cases) {
        // another plan has a proof of that name too: the name, not only the one here
        const other = d.plans.some((x) => x.id !== p.id && x.tasks.some((t) => t.proves.some((q) => q.by === k.by)));
        const at = other ? '' : every.filter((x) => x.q.by === k.by).map((x) => x.id).join(', ');
        // a proof of another plan has no id here: its name
        const key = k.by !== '' ? `${at || k.by} for ` : `\0${k.why}`;
        said.set(key, [...(said.get(key) ?? []), k.case]);
      }
      return `- ${line(h.names.join(', '))}: ${[...said].map(([key, cs]) => (key.startsWith('\0') ? `not for ${cs.join(', ')}: ${line(key.slice(1))}` : `${line(key)} ${cs.join(', ')}`)).join('; ')}`;
    }), '');
    const risks = d.risks.filter((r) => planOf(d, r.task) === p.id);
    if (risks.length > 0) L.push('## Risks found in the code', '', table(['ID', 'Finding', 'Where', 'Handled by'], risks.map((r) => [r.id, r.finding, r.where, r.task !== '' ? `Task ${r.task.split('.')[1]}` : `no task: ${r.dismissed}`])), '');
    const assumed = [...items.filter((i) => i.kind === 'screen' && i.open).map((i) => `${i.id} (not settled in the screen agreement): ${i.text}`), ...d.assumptions];
    if (assumed.length > 0) L.push('## Assumptions', '', ...assumed.map((x) => `- ${line(x)}`), '');
    if (d.out_of_scope.length > 0) L.push('## Out of scope', '', ...d.out_of_scope.map((x) => `- ${line(x)}`), '');
    const made = [...kept.filter((f) => f.change === 'create').map((f) => f.path), ...p.tasks.flatMap((t) => t.creates)];
    L.push('## Artifacts this phase produces', '', ...(made.length > 0 ? [...new Set(made)].map((x) => `- ${line(x)}`) : ['- no new file or symbol']), '');
    const rounds = roundsOf(d, p, meta, file);
    if (rounds !== '') L.push(LEDGER, '', ledgerNote(meta.P, meta.dir), '', ...(rounds.match(/^### Round \d+ — .*$/gm) ?? []), '');
    if (meta.security) {
      const own = threats.filter((t) => t.plan === p.id);
      L.push('<threat_model>', '## Trust Boundaries', '', table(['Boundary', 'Description'], own.length > 0 ? own.filter((t, i) => own.findIndex((x) => x.boundary === t.boundary) === i).map((t) => [t.boundary, `crossed at ${t.component}`]) : [['none new', 'this plan adds no new boundary']]), '',
        '## STRIDE Threat Register', '', table(['Threat ID', 'Category', 'Component', 'Severity', 'Disposition', 'Mitigation Plan'], [
          ...own.map((t) => [t.id, t.category, t.component, t.severity, t.task !== '' ? 'mitigate' : 'accept', t.task !== '' ? `${t.mitigation} (Task ${t.task.split('.')[1]})` : t.accepted]),
          packages.length > 0 ? [`T-${meta.P}-SC`, 'Tampering', packages.map((n) => n.name).join(', '), 'high', 'mitigate', ask.length > 0 ? 'the owner checks the package before the install (checkpoint)' : 'the owner agreed the package; install the pinned version through the lockfile'] : [`T-${meta.P}-SC`, 'Tampering', 'package installs', 'low', 'accept', 'this plan adds no package'],
        ]), '</threat_model>', '');
    }
    L.push('<verification>', ...[...new Set(p.tasks.flatMap((t) => t.checks.map((k) => k.command)))].map((x) => `- \`${x}\``), ...(handAt < 0 ? hand.map((h) => `- By hand, at the end of the phase: ${line(h)}`) : []), '</verification>', '');
    L.push('<success_criteria>', '- Every truth and prohibition at the top of this file holds, and every check passes.', ...p.truths.filter((t) => t.includes('"')).map((t) => `- Exactly: ${line(t)}`), // the header turns " into '
      '</success_criteria>', '', '<output>', `Create \`.planning/phases/${meta.dir}/${meta.P}-${p.id}-SUMMARY.md\` when done.`, '</output>', '');
    out.set(file, L.join('\n'));
  });
  return out;
}

/**
 * ROADMAP.md with this phase's plan list (its count, one line per plan); every other byte stays. A list from
 * before, with the wave headers gsd-core adds, is replaced. null = the phase has no section.
 */
export function roadmapWithPlans(text: string, n: string, plans: { file: string; title: string }[]): string | null {
  const eol = eolOf(text);
  const ls = lf(text).split('\n');
  const s = phaseSection(ls, n);
  if (s === null) return null;
  const count = `${plans.length} plan${plans.length === 1 ? '' : 's'}`;
  const rows = plans.map((p) => `- [ ] ${p.file} — ${p.title}`);
  const at = ls.findIndex((l, i) => i > s[0] && i < s[1] && /^\s*\*\*Plans(\*\*\s*:|:\s*\*\*)/.test(l));
  if (at < 0) {
    let end = s[1];
    while (end > s[0] + 1 && (ls[end - 1] as string).trim() === '') end--;
    ls.splice(end, s[1] - end, '', `**Plans**: ${count}`, '', ...rows, '');
  } else {
    let end = at + 1;
    const old = (l: string): boolean => l.trim() === '' || /^\s*-\s*\[[ xX]\]\s.*-PLAN\.md/.test(l) || /^\s*-\s*\[[ xX]\]\s*(TBD\b|\d\S*:\s*TBD)/i.test(l) || /^\s*\*\*Wave \d+\*\*/.test(l) || /^\s*Plans:\s*$/.test(l);
    while (end < s[1] && old(ls[end] as string)) end++;
    if (/^\s*\*\*Cross-cutting constraints:\*\*.*<!--/.test(ls[end] ?? '')) {
      end++;
      while (end < s[1] && /^\s*-\s/.test(ls[end] as string)) end++;
      while (end < s[1] && (ls[end] as string).trim() === '') end++;
    }
    const head = (ls[at] as string).replace(/^(\s*\*\*Plans(?:\*\*\s*:|:\s*\*\*)).*$/, `$1 ${count}`);
    ls.splice(at, end - at, head, '', ...rows, '');
  }
  return toEol(ls.join('\n'), eol);
}

/** The findings that can be read in a review's text (`readable`), and whether the rest says anything. */
export type ReviewRead = {
  /** `nothing` = it says so itself; `unread` = no finding can be read and it does not say there is none; `skipped` = nothing was reviewed */
  state: 'findings' | 'nothing' | 'unread' | 'skipped';
  findings: Finding[];
  /** the reviewers whose part cannot be read, or what else is missing */
  unread: string[];
  /** in groups: the numbers of whole parts. The owner may have answered one; nobody has to */
  parts?: string[];
};

const NOTHING = /^(?:there (?:are|were) )?no (?:(?:new|open|further|remaining|other) )?(?:findings?|concerns?|issues?|problems?)(?: (?:(?:was|were) )?(?:found|identified|raised|remain|remaining))?$/i;
/** Does a review say, in a line of its own, that it found nothing? A bare "None" counts under a heading of findings. */
export function saysNothing(body: string): boolean {
  let under = false;
  for (const l of body.split('\n')) {
    if (/^#+\s/.test(l)) under = /\b(findings?|concerns?|issues?|problems?)\b/i.test(l);
    const words = l.replace(/[*_`]/g, '').replace(/^\s*[-+]\s+/, '').trim().replace(/[.!]$/, '');
    if (NOTHING.test(words) || (under && /^none(?: found)?$/i.test(words))) return true;
  }
  return false;
}

/** A REVIEWS.md, read: its findings, numbered here (`F1` …), and each reviewer whose part cannot be read. */
export function reviewRead(text: string): ReviewRead {
  const body = lf(text).replace(/^---\n[\s\S]*?\n---\n/, '');
  const sections = body.split(/^(?=## )/m).map((s) => ({ who: /^## ((?!plan\b)\S.*? Review)\b/i.exec(s)?.[1] ?? '', s }));
  const every = sections.reduce<{ who: string; s: string }[]>((out, p) => {
    // a reviewer's own `## ` headings belong to it
    if (p.who !== '' || out.length === 0) out.push({ ...p });
    else (out[out.length - 1] as { s: string }).s += p.s;
    return out;
  }, []);
  const parts = every.filter((p) => p.who !== '');
  // a table of checked findings under a heading of its own speaks for all reviewers; one inside a review only for that one
  const all = sections.some((p) => p.who === '' && checkedTables(p.s).length > 0); // one with no rows is no table
  const findings = (all ? readable(body) : every.flatMap((p) => readable(p.s))).map((f, i) => ({ ...f, id: `F${i + 1}` }));
  // it may join what two reviewers said, but it cannot be shorter than what one of them said
  const most = Math.max(0, ...parts.map((p) => severities(p.s).length));
  const unread = all
    ? (findings.length < most ? [`the table of checked findings has ${findings.length} rows, one reviewer names ${most} findings`] : [])
    : parts.filter((p) => readable(p.s).length === 0 && !saysNothing(p.s)).map((p) => p.who);
  if (findings.length > 0) return { state: 'findings', findings, unread };
  if (parts.length === 0) return saysNothing(body) ? { state: 'nothing', findings, unread } : { state: 'unread', findings, unread: ['the review'] };
  return { state: unread.length > 0 ? 'unread' : 'nothing', findings, unread };
}

/** The findings the planner answers: one that cannot be read is one finding, the whole text. */
export function reviewFindings(text: string): Finding[] {
  const r = reviewRead(text);
  return r.state === 'unread' ? [{ id: 'F1', severity: '', text: flat(lf(text).replace(/^---\n[\s\S]*?\n---\n/, '')).slice(0, 3000) }] : r.findings;
}

export const checkedTables = (body: string): ReturnType<typeof tables> =>
  tables(body).filter((t) => t.rows.length > 0 && t.head.some((h) => /^(finding|concern)s?$/i.test(h)) && t.head.some((h) => /assess|verdict|checked|response|severity/i.test(h)));

/**
 * The findings of a review, numbered here (`F1` …) so that code can see each one answered: the rows of
 * the table where they were checked against the plans; else the bullets or headings that start with a severity.
 */
function readable(body: string): Finding[] {
  const sev = (s: string): string => /\b(BLOCKER|CRITICAL|HIGH|MEDIUM|LOW)\b/i.exec(s)?.[1]?.toUpperCase() ?? '';
  const checked = checkedTables(body);
  if (checked.length > 0) {
    return checked.flatMap((t) => t.rows.map((r) => ({ text: r.filter((x) => x !== '').join(' — '), severity: sev(r[t.head.findIndex((h) => /severity/i.test(h))] ?? '') }))).map((f, i) => ({ id: `F${i + 1}`, ...f }));
  }
  return severities(body);
}

/** The bullets and the headings that start with a severity, in the order of the text. A heading holds its own text; the
 *  bullets inside it count instead when there are two or more. */
export const severities = (body: string): Finding[] => severityLines(body.split('\n')).map((f, i) => ({ id: `F${i + 1}`, severity: f.severity, text: f.text }));
/** The same, with the lines each of them takes: from `at` up to `end`. */
export function severityLines(ls: string[]): { at: number; end: number; severity: string; text: string }[] {
  const bullets: ReturnType<typeof severityLines> = [];
  let on = false;
  for (const [at, l] of ls.entries()) {
    const m = /^\s*(?:[-*]|\d+\.)\s+[*_[(]*(BLOCKER|CRITICAL|HIGH|MEDIUM|LOW)\b[\])*_]*\s*[:—–-]*\s*(.*)$/i.exec(l);
    const last = bullets[bullets.length - 1];
    if (m) bullets.push({ at, end: at + 1, severity: (m[1] as string).toUpperCase(), text: flat((m[2] as string).replace(/\*\*/g, '')) });
    else if (on && last && /^\s+\S/.test(l)) Object.assign(last, { end: at + 1, text: flat(`${last.text} ${l}`) });
    on = m !== null || (on && /^\s+\S/.test(l));
  }
  const heads = headFindings(ls);
  const inside = (h: { at: number; end: number }) => bullets.filter((b) => b.at > h.at && b.at < h.end);
  const kept = heads.filter((h) => inside(h).length < 2);
  return [...kept, ...bullets.filter((b) => !kept.some((h) => b.at > h.at && b.at < h.end))]
    .sort((x, y) => x.at - y.at);
}

function headFindings(ls: string[]): ReturnType<typeof severityLines> {
  const out: { at: number; end: number; severity: string; depth: number; lines: string[] }[] = [];
  let on: (typeof out)[number] | null = null;
  for (const [at, l] of ls.entries()) {
    const h = /^(#{2,6})\s+(.*)$/.exec(l), depth = h?.[1]?.length ?? 0;
    if (h === null || (on !== null && depth > on.depth)) on?.lines.push(h?.[2] ?? l);
    else {
      if (on !== null) on.end = at;
      const m = /^(?:\d+[.)]\s*)?(?:[*_]*[[(](BLOCKER|CRITICAL|HIGH|MEDIUM|LOW)[\])][*_]*\s*[:—–-]*|[*_]*(BLOCKER|CRITICAL|HIGH|MEDIUM|LOW)[*_]*\s*[:—–-])\s*(\S.*)$/i.exec(h[2] ?? '');
      on = m === null ? null : { at, end: ls.length, severity: (m[1] ?? m[2] ?? '').toUpperCase(), depth, lines: [m[3] ?? ''] };
      if (on !== null) out.push(on);
    }
  }
  return out.map((f) => ({ at: f.at, end: f.end, severity: f.severity, text: flat(f.lines.join('\n').replace(/\*\*/g, '')).slice(0, 3000) }));
}

// ── the prompts ─────────────────────────────────────────────────────────────

export type PromptInput = {
  /** one group of a phase planned in groups: what the planner has to know of the others */
  group?: string;
  n: string; title: string; roadmap: string; read: string[]; reference: string[]; items: Item[]; facts: string[];
  /** the pages of the layout */
  pages?: string[]; /** the owner agreed the screens */ agreed?: boolean; files: string[]; testCmd: string; typecheck: string; proven: string[]; tdd: boolean;
  replan: { plans: string[]; reviews: string; /** the answers to earlier reviews, '' = none */ ledger?: string; findings: Finding[]; owner?: OwnerWord[]; /** the owner's words about no finding in particular */ said?: string[]; /** the plan as data: only its changes are asked for; none: the whole plan is made again */ data?: PlanData | null } | null;
};
/**
 * How hard the planner thinks about the findings at a replan: less only when they are few and none is high. In the first
 * paid run 13 findings, one of them high, were answered at low effort; a blind reader found the answers less careful.
 */
export const answerEffort = (found: { severity: string }[]): string => (found.length > 5 || found.some((f) => f.severity === 'high') ? '' : 'low');

/** how a plan that was made whole is revised: a changed task is sent whole */
const WHOLE = `Return only what changes: a changed or new task alone in \`tasks\` (whole, same id), a plan in \`plans\` only when more than its tasks changes, changed or new risks, what goes away in \`drop_tasks\` or \`drop_plans\`, and empty lists for the rest. A list of threats, assumptions, packages, out_of_scope or screen_changes that is not empty replaces the whole list; a screen change is taken back by its entry with an empty now.`;
const WHOLE_ANSWER = `Return only what changes: a changed or new task alone in \`tasks\` (whole, same id), a plan in \`plans\` only when more than its tasks changes, changed or new risks, what goes away in \`drop_tasks\` or \`drop_plans\`, and empty lists for the rest. A list of threats, assumptions, packages, out_of_scope or screen_changes that is not empty replaces the whole list: return it with what stays.`;
/** how a replan of a kept plan is revised: only the changes */
const REVISE = `Return only what changes. Small changes of a task go in \`changes\`: in \`edits\` the old words and the new ones, and in its lists only the entries that are new or different. Never send a task again whole because of a few words; \`tasks\` is for new tasks. The title, objective, truths or links of a plan: \`plan_changes\`. \`plans\` is for a new plan, or for one whose depends_on changes or whose last link goes away: then whole, with all its tasks. Changed or new risks alone; what goes away in \`drop\`, \`drop_tasks\` or \`drop_plans\`; empty lists for the rest. A list of threats, assumptions, packages, out_of_scope or screen_changes that is not empty replaces the whole list: return it with what stays; a screen change is taken back by its entry with an empty now.`;

/** The plan files as the readers read them: without the parts that only tell the builder which files to load. */
export const forCritic = (files: Map<string, string>, rounds: Record<string, string> = {}): string => [...files].map(([f, t]) => `===== ${f} =====\n${withRounds(t, rounds[f] ?? '').replace(/<(execution_context|context)>\n[\s\S]*?<\/\1>\n+/g, '')}`).join('\n');
/** a reader sees the answers in the plan itself: one that was turned down must not come back as new */
const withRounds = (t: string, rounds: string): string => (rounds === '' ? t : t.replace(ledgerOf(t), () => `${LEDGER}\n\n${rounds}`));

const SECRET = /(^|\/)\.env|\.env(\.|$)|(^|\/)\.(pypirc|yarnrc|mcp\.json|git-credentials|htpasswd|dockercfg)|settings\.local|secret|credential|passw|\.(pem|key|p12|pfx)$|(^|\/)(id_[a-z0-9]+|\.npmrc|\.netrc)$/i;
/**
 * The agreement and the code that the plan names, whole and with line numbers, for the start that the readers
 * share. Only tracked text files of the repo, never a link or a file named like a secret; past the limit
 * the names alone.
 */
export function packFiles(top: string, d: PlanData, docs: string[], max = 220_000): string {
  const ts = d.plans.flatMap((p) => p.tasks);
  const named = [...docs, ...ts.flatMap((t) => t.files.filter((f) => f.change !== 'create').map((f) => f.path)), ...ts.flatMap((t) => t.read_first), ...d.risks.flatMap((x) => [...x.where.matchAll(/([^\s`(),;:]+\.\w+):\d/g)].map((m) => m[1] as string))];
  const tracked = new Set(git(top, ['ls-files', '-z']).stdout.split('\0'));
  const out: string[] = [], rest: string[] = [];
  let size = 0;
  for (const f of new Set(named)) {
    if (!tracked.has(f) || SECRET.test(f) || throughLink(top, f)) continue;
    let b: Buffer;
    try { b = readFileSync(`${top}/${f}`); } catch { continue; }
    if (b.includes(0)) continue;
    const text = `===== ${f} =====\n${lf(b.toString('utf8')).trimEnd().split('\n').map((l, i) => `${i + 1}\t${l}`).join('\n')}`;
    if (size + text.length > max) { rest.push(f); continue; }
    size += text.length;
    out.push(text);
  }
  return `${out.join('\n\n')}${rest.length > 0 ? `\n\nNot here, open them when needed: ${rest.join(', ')}` : ''}`;
}

/** The tracked files as a short list: all of them, or (a large repo) the folders with their counts. */
export function fileList(files: string[], max = 250): string {
  const own = files.filter((f) => !/^\.(planning|git|gsd|claude|codex|agents)\//.test(f));
  if (own.length <= max) return own.join('\n');
  const dirs = new Map<string, number>();
  for (let depth = 6; depth > 0; depth--) {
    dirs.clear();
    for (const f of own) {
      const d = f.split('/').slice(0, -1).slice(0, depth).join('/') || '.';
      dirs.set(d, (dirs.get(d) ?? 0) + 1);
    }
    if (dirs.size <= max) break;
  }
  return `${own.length} files, by folder (use Glob for the names):\n${[...dirs].slice(0, max).map(([d, c]) => `${d}/ ${c}`).join('\n')}`;
}

const bullets = (xs: string[]): string => xs.map((x) => `- ${x}`).join('\n');
const ownerPart = (all: OwnerWord[], said: string[] = []): string => {
  const loose = said.length === 0 ? '' : `\nThe owner said this about no finding in particular. It holds for how you plan, and takes back nothing above or below:\n${said.map((x) => `"${x}"`).join('\n')}\n`;
  const ws = all.filter((w) => w.by === undefined), its = all.filter((w) => w.by !== undefined);
  return loose + (ws.length === 0 ? '' : `\nThe owner decided these. That wins over the review, over the rule above and over your own view:\n${ws.map((w) => (w.declined ? `${w.finding}: no, leave it out. "${w.words}" Answer it with real false and change nothing for it.` : `${w.finding}: "${w.words}"`)).join('\n')}\n`)
    + (its.length === 0 ? '' : `\nThe foreman, a program, settled these without asking the owner; none of it is the owner's word, never write it as theirs:\n${its.map((w) => (w.rest ? `${w.finding}: these are the reviewer's words beside its numbered findings, and it is not sure that nothing is in them. So read all of it and answer it like a finding: mend what is real in it, inside what was agreed. What is about money, privacy, law, data or rights, or what you are not sure of, is the owner's to decide: change nothing for that, and begin "how" with "THE OWNER DECIDES:" and one plain sentence that says what they have to decide. ${w.words}` : w.declined ? `${w.finding}: leave it out of this plan, answer it with real false and change nothing for it. ${w.words}` : `${w.finding}: ${w.words}`)).join('\n')}\n`);
};
export const findingList = (fs: Finding[]): string => fs.map((f) => `${f.id}${f.severity !== '' ? ` (${f.severity})` : ''}: ${f.text}`).join('\n');

export function plannerPrompt(o: PromptInput): string {
  const own = new Set(['example', 'decision', 'walk']);
  const itemLines = o.items.map((i) => `${i.id}${own.has(i.kind) || i.text === '' ? '' : `: ${i.text}`}${!i.open ? '' : i.kind === 'screen' ? ' (still open in the screen agreement: no proof needed; say in assumptions what you take)' : ' (still open in the spec: take the smallest reading)'}`);
  return `Plan phase ${o.n} (${o.title}) of this software project. Another agent builds it later from your plan and the files you name; it cannot ask you anything. You only read: study the code with Read, Grep and Glob, then return the plan as data.

Read first, they are binding:
${bullets(o.read)}
${o.reference.length > 0 ? `\nLook up when needed:\n${bullets(o.reference)}\n` : ''}
The phase in the roadmap:
${o.roadmap}
${o.facts.length > 0 ? `\nFacts of this business (must stay true unless the spec changes them):\n${bullets(o.facts)}\n` : ''}${o.group === undefined ? '' : `\n${o.group}\n`}
Every one of these ids must be in \`proves\` of a task, with the test or check that proves it (examples EX-n, decisions D-n and walks T-n are in the files above; an example's expected values must be asserted exactly):
${itemLines.length > 0 ? itemLines.join('\n') : 'none: the phase has no ids; prove its goal'}
${o.replan === null ? '' : `
This is a second round. The current plans: ${o.replan.plans.join(', ')}. An independent review is in ${o.replan.reviews}.${(o.replan.ledger ?? '') === '' ? '' : ` How the findings of earlier reviews were answered: ${o.replan.ledger}.`} Check each finding in the code and against the spec, never take it on trust. Real or partly real: change the plan. Wrong: say why. Answer every one in \`answers\`${o.replan.data ? `. The plan as it is now stands at the end, as data; it was checked against the code before, so open only the code that the findings touch. A task that no finding touches stays as it is. ${REVISE}` : '; keep what was good, and return the whole new plan.'} The findings:
${o.replan.findings.length > 0 ? findingList(o.replan.findings) : 'none: the review found nothing to change'}
${ownerPart(o.replan.owner ?? [], o.replan.said)}`}
How to plan:
1. The simplest plan that fully meets the spec. Reuse what the code has. No layer, option, file or package the spec does not need. One plan with 1 to 3 tasks is right for most phases; a second plan only for more work than that, or for parts that can be built side by side. At most ${MAX.tasks} tasks a plan and ${MAX.files} files a task. Join steps that touch the same files. The workflow itself keeps .planning/phases/, ROADMAP.md, STATE.md and REQUIREMENTS.md: never in \`files\`.
2. Facts, not guesses: open every file you name; check each function, signature, field, script, message and path in the code. The first task goes end to end through a thin slice when the change crosses layers.
3. Look for what the change breaks before you decide: who calls or imports what changes; the same rule written in a second place (server and client, code and query, docs, seeds, exports); stored data written in an older shape (rows, files, settings, caches) and what happens to it; every way in that must check permission; tests, fixtures and facts that say the old behaviour and must change. Follow each to every place that uses the thing: what is shown, kept, sent, saved. Each effect needs its own answer in the plan; closing one leaves the others open. Close a danger at its source: let the one who knows say it with the answer that uses it, in one place, not by catching the events that could make it wrong. What cannot be known (the check fails or comes late) counts as the bad case: hide, refuse or keep, whichever loses nothing. Put each in \`risks\` with path:line, tied to a task or dismissed with a reason. Only what you saw in the code.
4. \`action\` leaves no choice open and is as short as that allows: names, signatures, values, exact words of messages, order, edge cases, what must stay as it is. Do not repeat the spec; point at its ids. At most ${MAX.action} characters: a longer one is refused, so split the task or say less.
5. ${o.tdd ? 'Tests come first: `test_first` names the failing tests of the same task, in a test file that the task lists. The build goes on only when a named test of the project\'s test runner fails on an assertion; a load, import or compile error does not count (reach a missing name inside the test, or start with a stub), and neither does a script or browser check outside the runner. A task that only such a check, words or settings can prove: "none: <why>", with the check in `action` and `checks`. ' : ''}Prove behaviour at the cheapest level that really proves it; a screen or a request path needs one test through the real thing. Every proof says its \`start\` (open the fixture: does it really give that state?) and what it must see (\`expect\`), so that it fails when the thing is broken: choose start values that a wrong build (the rule left out, half done, or as before) would turn into something else. Say of an existing test only what its assertions show.
6. \`checks\` are commands for this repo that you know to exist. Narrow ones per task; the last task also runs everything.${o.testCmd !== '' ? ` All tests: \`${o.testCmd}\`.` : ' No test command was found: name one, or make it part of the first task.'}${o.typecheck !== '' ? ` Types: \`${o.typecheck}\`.` : ''}${o.proven.length > 0 ? `\n   Commands that ran in earlier phases:\n${o.proven.map((x) => `   ${x}`).join('\n')}` : ''}
7. \`hard\`: for each screen and each stored thing a task changes, answer every case. Screens: ${HARD.screen.join(', ')}. Writes: ${HARD.write.join(', ')}. Point at a proof by its \`by\`, or say why the case cannot happen here. One test may prove several cases; put cases together in it, and use the proofs you already have for the ids first.${(o.pages ?? []).length > 0 ? ` These pages each need a screen entry with this exact path in \`names\`: ${(o.pages ?? []).join(', ')}.` : ''}${o.agreed === true ? '\n8. The owner agreed the screens as UI-SPEC.md says them. Keep to them. Where the plan must depart from them, also because a finding or the owner says so, put it in screen_changes, one entry for each change, never only in the text: the owner is asked before anything is built.' : ''}

The files of the repo:
${fileList(o.files)}
${o.replan?.data ? `\nThe plan as it is now:\n${JSON.stringify({ ...o.replan.data, answers: undefined })}\n` : ''}`;
}

/** `small`: a replan of a kept plan, which sends only small changes */
export function fixPrompt(problems: string[], small = false, untaken = false): string {
  return `A program checked the plan. Fix these problems, looking at the code again where needed. ${small ? REVISE : WHOLE}

${bullets(problems)}
${untaken ? '\nNothing of your last answer was taken: send all of it again, put right.\n' : ''}`;
}

/** the first look: the whole plan */
export function readerPrompt(kind: Reader, o: { n: string; title: string; read: string[]; facts: string[]; plans: string; /** findingsMost */ most?: number }): string {
  return `Below is a plan for phase ${o.n} (${o.title}) of this project. Nobody has built it yet. You only read: use Read, Grep and Glob.

Read first, they are binding: ${o.read.join(', ')}.
${kind === 'promises' && o.facts.length > 0 ? `\nFacts of this business (must stay true unless the spec changes them):\n${bullets(o.facts)}\n` : ''}
${READERS[kind].job}

Others look at the rest of the plan; stay with your job. In \`findings\` put only what you confirmed in the code or the agreement and what matters to a user or to the build, the worst first, at most ${o.most ?? MAX.findings}. No style, no wishes, nothing twice. None confirmed: an empty list.

${o.plans}
`;
}

/** the form of a reader at a replan */
export const changeForm = (k: Reader): object => {
  const { type, properties, ...rest } = (k === 'rules' ? READERS.rules.schema : DEEP) as { type: string; properties: Record<string, object>; required: string[] };
  return { type, properties: { ...properties, unread: { type: 'array', items: { type: 'string' }, description: 'each file named for you in the text you began with that you tried to open and could not; none: []' } }, ...rest, required: [...rest.required, 'unread'] };
};

/** the first look at a replan: what the review changed, with the rest at hand */
export function changeReaderPrompt(kind: Reader, o: { n: string; title: string; read: string[]; facts: string[]; plans: string[]; most?: number }): string {
  return readerPrompt(kind, { ...o, plans: `This plan was read and checked before. Then a review found something and the planner changed the plan. Look at what changed, and at what the change does to the rest: a task that uses something a changed one makes or alters, a rule, a promise or a test that was right before. Open the code and the parts of the agreement that this touches, not everything. In your list, only what you looked at.

The findings of the review with the answers, what changed, each changed task whole as it is now, and the tasks that use them stand at the end of the text you began with.
The plan files on disk are the plan before the change: ${o.plans.join(', ')}. Open the old file only for words that went away, or for a task that is not in that text.
` });
}
/** The part of that look which is long and the same for every reader: it goes into the start that they share, so it is paid once and then read from the cache. */
export function changeStart(o: { earlier: string[]; findings: string; changed: string; now: string; uses: string }): string {
  return `The findings of the review and the answers:
${o.findings}
${o.earlier.length === 0 ? '' : `\nThe plans of the groups before this one, whole, as they are now. Read them here; the files of the same names in the repo are from before the change, good only for the old words:\n${o.earlier.map((f) => `- ${f}`).join('\n')}\n`}
What changed:
${o.changed}

Each changed task as it is now, whole:
${o.now}
${o.uses === '' ? '' : `\nNot changed, but they use what a changed task makes or alters:\n${o.uses}\n`}`;
}

/** the second look, in the reader's own session: what the answers changed, and what became of its findings */
export function lookPrompt(mine: { finding: Finding; answer: Answer | undefined }[], changed: string): string {
  return `The planner answered the findings and changed the plan. All that changed is below; the rest is as you read it.

Do your job again, only on what changed. ${mine.length > 0 ? 'First your own findings: is each really closed by these words, whole, or was the wrong one of two things changed? Is a "not real" right? ' : ''}Then: did a change make something wrong that was right before, such as a rule made smaller, a new way open, a test that cannot fail, a statement that is not true? In your list, only what you looked at now. In \`findings\` at most ${MAX.again}, only what you confirmed and what matters to a user or to the build; what is closed does not come back. None: an empty list.
${mine.length > 0 ? `\nYour findings and the answers:\n${mine.map(({ finding: f, answer: a }) => `- ${f.id}: ${f.text}\n  ${a === undefined ? 'no answer' : `${a.real ? `real, task ${a.task}` : 'not real'}: ${a.how}${leftNote(a)}`}`).join('\n')}\n` : ''}
What changed:
${changed}
`;
}

/** The findings with the planner's answers, as a reader reads them. */
const answered = (mine: { finding: Finding; answer: Answer | undefined }[]): string => mine.map(({ finding: f, answer: a }) => `- ${f.id}: ${f.text}\n  ${a === undefined ? 'no answer' : `${a.real ? `real, task ${a.task}` : 'not real'}: ${a.how}${leftNote(a)}`}`).join('\n');
const LAST_FINDINGS = `Then \`findings\`, at most ${MAX.again}, the worst first, only what you confirmed. How rare a case is does not make it small: what counts is what happens to a person or their data in it. None: an empty list.`;
/** The look at the planner's last answer, by a reader who has seen nothing of the plan yet: only at what that answer changed. */
export function lastPrompt(o: { n: string; title: string; read: string[]; facts: string[]; mine: { finding: Finding; answer: Answer | undefined }[]; changed: string; plans: string }): string {
  return `Below is a plan for phase ${o.n} (${o.title}) of this project. Nobody has built it yet. You only read: use Read, Grep and Glob.

Others read the plan and checked it. Then the planner answered the last findings and changed the plan once more. Nobody has looked at that change yet. You do, and only at that: after you it is built as it stands.

Binding; open the parts that the change touches: ${o.read.join(', ')}.
${o.facts.length > 0 ? `\nFacts of this business (must stay true unless the spec changes them):\n${bullets(o.facts)}\n` : ''}
Your job:
1. Put the old words (-) of each changed place beside the new ones (+). What did the old words hold: each condition, limit, order, exception, check, expected value? Find the words of the plan that still carry it, in this place or in another. When none do, work out what happens without it.
2. Take each new instruction as the builder will and follow it to its end with real values. Who runs it, and in which state? What runs into it now that did not before? What if two are under way, an answer comes late, in another order, twice or never, or the check itself fails? What is then shown, kept, sent, saved?
3. Hold both to the agreement, the decisions, and the hard cases, proofs and risks of the plan that this touches.
4. Is each finding below that called for the change really closed by it? Is a "not real" right?
The rest of the plan was looked at: leave it. Write \`compared\` first. ${LAST_FINDINGS}

The findings that called for the change, and the answers:
${answered(o.mine)}

What changed:
${o.changed === '' ? 'nothing: the answers alone' : o.changed}

The plan as it is now:
${o.plans}
`;
}
/** how often the planner may mend what the last look finds in a replan; a first plan: once, for a review comes after it */
export const LAST_MENDS = 3;
/** The same look at a mend of what that reader found, in its own session. `final` = nothing can be mended after it. */
export function mendPrompt(mine: { finding: Finding; answer: Answer | undefined }[], changed: string, final = true): string {
  return `The planner answered your findings. ${final ? 'This is the last look: nothing is changed after it.' : 'When you find nothing serious, the plan is built as it stands. What is serious may be mended once more, or stays open.'} Do your job again, only on what is below: is each finding really closed by these words, whole? Is a "not real" right? Did the mend take away something the old words (-) held, or does it make something else go wrong? Write \`compared\` first. A finding that is not closed comes back as "open". ${LAST_FINDINGS}

Your findings and the answers:
${answered(mine)}

What changed:
${changed === '' ? 'nothing: the answers alone' : changed}
`;
}

const goneList = (hits: GoneHit[]): string => hits.map((h) => `- ${h.id}: ${h.name} is made by no plan any more; plan ${h.plan} names it at ${h.at}: "${h.words}"${h.more > 0 ? ` (and at ${h.more} other place${h.more > 1 ? 's' : ''} in it)` : ''}`).join('\n');
const goneAsk = (hits: GoneHit[]): string => `These names a plan made before this replan, and none does now. A program found each place; answer every one in \`gone\`: is that a fault? One that you call a fault needs no finding of its own.\n${goneList(hits)}\n`;
/** the same reader once more: it left some of these places out */
export const togetherGonePrompt = (hits: GoneHit[]): string => `You left out ${hits.map((h) => h.id).join(', ')}. Look at each and answer it in \`gone\`; your \`pairs\` and \`findings\` are kept, so leave both empty.\n${goneList(hits)}\n`;
const TOGETHER_FINDINGS = 'Then `findings`, the worst first, only what you confirmed with the words of both plans. None: an empty list.';
/** The look at all plans together: only where two of them meet. `changed` = the plans of this replan; `gone` = where a plan names what was made before it and is made by none now. */
export function togetherPrompt(o: { n: string; title: string; read: string[]; changed: string[]; gone: GoneHit[]; plans: string; /** the last look before the build */ last?: boolean }): string {
  return `Below are all plans for phase ${o.n} (${o.title}) of this project. Nobody has built them yet. You only read: use Read, Grep and Glob.

The phase is planned in groups. After a review the groups were changed one after the other, each by a planner that saw only its own part and knew the later plans as they were before. Each plan was checked by itself. Nobody has read them together since. You do, and look for one thing: where two plans say different things about the same thing. After you it is built as it stands, plan after plan, each by a builder who reads only that plan.

${o.last ? 'This is the last look before they are built.' : `Changed in this replan: ${o.changed.join(', ')}.`}${o.gone.length > 0 ? `\n\n${goneAsk(o.gone)}` : ''}
Binding when two plans differ; open what you need: ${o.read.join(', ')}.

Your job:
1. Write \`pairs\` first. Go through what one plan makes and another uses, calls, changes or explains. Copy the words of both: when it acts, when it does nothing, what it asks first, what it gives back, its options and their defaults, who may, what is kept. A sentence in a risk or in a reason counts as much as one in the action: the builder believes it.
2. Hold the two beside each other. Can one builder follow this plan and another that one, and does it then work? Look above all at "never", "always", "only", "nothing", "as before" and at a plan that explains how another one's code behaves.
3. A name, option or field that a plan uses: does a plan still make it, before it is used, with this shape?${o.last ? '\n4. What a test of one plan expects (a value, a word, a list of columns, a thing that is not there): does another plan change just that, and say nothing of the test?' : ''}
A clash counts when a builder who follows only its own plan would build something wrong or could not go on. A loose word that the same plan, its proof or a walk puts right is "small": nothing is changed for it. What one plan does wrong by itself was looked at: leave it. ${TOGETHER_FINDINGS}

The plans as they are now:

${o.plans}
`;
}
const SILENCE = 'You look for one thing only, for what contradicts nobody: a plan that forgot to say something. Its builder reads only that plan, so what it does not say is not built, however clear the pattern is in the others. A test of its own that would go red without it does not make it said: the builder sees red, and the reason stands in a plan it never reads. That is a fault, and one sentence mends it. Before you call anything a fault, look at what this builder does have: its plan, the agreement, and the files that the task changes or must read, as the plans before leave them. When those files show the same thing done for its neighbours and a slip would harm little, it is small, or no fault. All plans stand above; open a file only for what does not.';
/** A fresh reader with all plans: the rules, with the words of each task that keep them. */
export const rulesPrompt = (o: { n: string; title: string; read: string[]; plans: string; found: string[] }): string => `Below are all plans for phase ${o.n} (${o.title}) of this project. Nobody has built them yet. You only read: use Read, Grep and Glob.
Only this text, the agreement and the code of today count: open no older plans and no records of other sessions.
Binding; open what you need: ${o.read.join(', ')}.${o.found.length === 0 ? '' : `\n\nFound already, do not name it again:\n${o.found.map((x) => `- ${x}`).join('\n')}`}

The plans as they are now:

${o.plans}

${SILENCE}

Name in \`rules\` every rule, switch, mark, option, call or order that a plan sets for each one of a kind: each address, page, form, job, stored thing, text, test, button. A sentence with "each", "every", "all", "only", "never" or "always" often is one; so is a thing that a plan adds to what was there and that all others of its kind now need. Those that a later plan has to know come first. At most 15 rules; one that holds by itself, whoever builds, is none.
For each rule go through ALL plans and name in \`tasks\` every task that adds or changes one of that kind, also those that keep it. Copy the words of that task that keep it: a program looks for them there. Words that only speak of what follows from the rule do not keep it. No words: is it a fault, or why is it right? Do not answer from the pattern: open the task and read it.
`;
/** Answers that name no words of the task, or none at all: asked once more. */
export const togetherRulesAgainPrompt = (open: { rule: string; tasks: string[] }[]): string => `For these tasks your answer shows nothing: the words do not stand in the task, or there is no reason. Read each task again and answer it in \`rules\`, with the rule in the same words as here.
${open.map((x) => `- "${x.rule}": ${x.tasks.join(', ')}`).join('\n')}
`;
/** The same reader looks at the one mend of what it found; `own` false = its session is gone, and a new one gets this after the plans. */
export function togetherMendPrompt(mine: { finding: Finding; answer: Answer | undefined }[], changed: string, own = true, gone: GoneHit[] = [], /** the last look: the build comes next */ last = false): string {
  return `${own ? 'The planners answered your findings.' : 'Another reader did this look before you, and the planners answered. You do only what comes now.'} ${last ? 'After this look the plans are built, so say of each finding also how the build can hold it: a test, a check by hand, or, when nothing but a change of an agreed screen mends it, that change.' : 'This is the last look: nothing is changed after it.'} Is each one closed, so that both plans now say the same? Is a "not real" right? Does the new text fit what the other plans say? Write \`pairs\` first, for what is below. What is not closed comes back as a finding. ${TOGETHER_FINDINGS}

${own ? 'Your' : 'Its'} findings and the answers:
${mine.length === 0 ? 'none here' : answered(mine)}

What changed:
${changed === '' ? 'nothing: the answers alone' : changed}
${gone.length > 0 ? `\n${goneAsk(gone)}` : ''}`;
}

/** what every reader of a phase with agreed screens is told, and what is left as they say (LEFT_SCREENS) */
export const screensNote = (head: string): string => {
  const left = (`${head}\n`.split(`\n${LEFT_SCREENS}\n`)[1] ?? '').split('\n').filter((l) => /^- L\d+ /.test(l));
  return `\n\nThe owner agreed the screens as UI-SPEC.md says them. Propose a remedy that stays inside them. When only a change of an agreed screen would close a finding, say so and rate it by what a person loses. A change of the screens that nobody asked for, and that keeps nothing saved from being lost and nothing untrue from being shown, is to be taken out of the plan, not written down as one more change.${left.length === 0 ? '' : `\nKnown and left on purpose, so no new finding unless something saved is lost or a screen says something untrue:\n${left.join('\n')}`}`;
};
export function answerPrompt(findings: Finding[], small = false, agreed = false): string {
  return `Other readers went through the plan and the code. Check each finding in the code yourself. Real: change the plan, in the smallest way that closes all of it, at its source and not event by event, with the safe side when something cannot be known; and keep every rule as wide as the spec and the screen agreement say it. Not real: say why. Two findings with one cause get one change that closes both. Answer every id in \`answers\`; for a real one name the task you changed for it${small ? ', and say in at most 30 words how' : ''}. ${small && agreed ? 'The owner agreed the screens: mend inside them. A new entry in screen_changes only when without it something a person saved is lost or a screen says something untrue. ' : ''}${small ? REVISE : WHOLE_ANSWER} The limits hold: an action of at most ${MAX.action} characters, at most ${MAX.tasks} tasks a plan and ${MAX.files} files a task; say it shorter or split a task that grows past them.

${findingList(findings)}
`;
}

// ── one AI run ──────────────────────────────────────────────────────────────

export type Tokens = { input: number; output: number; cache_read: number; cache_write: number };
export type Seen = { tokens: Tokens | null; cost: number | null };
export type Usage = { tokens: Tokens | 'unknown'; cost_usd: number | 'unknown'; models: string[] | 'unknown'; seen: Seen };
const KEYS: [keyof Tokens, string, string][] = [['input', 'inputTokens', 'input_tokens'], ['output', 'outputTokens', 'output_tokens'], ['cache_read', 'cacheReadInputTokens', 'cache_read_input_tokens'], ['cache_write', 'cacheCreationInputTokens', 'cache_creation_input_tokens']];

/**
 * What one run used. Claude reports `modelUsage` and `total_cost_usd` for the whole session, so a resumed
 * run's numbers hold the earlier runs too (`seen`): only the difference is this run's. Missing = 'unknown'.
 */
export function usageOf(r: Record<string, unknown>, seen: Seen | null): Usage {
  const num = (o: unknown, k: string): number => (typeof (o as Record<string, unknown>)?.[k] === 'number' ? ((o as Record<string, number>)[k] as number) : 0);
  const mu = r.modelUsage !== null && typeof r.modelUsage === 'object' ? Object.entries(r.modelUsage as Record<string, unknown>) : [];
  let tokens: Tokens | null = null;
  let total: Tokens | null = null;
  if (mu.length > 0) {
    const t = Object.fromEntries(KEYS.map(([k, a]) => [k, mu.reduce((s, [, m]) => s + num(m, a), 0)])) as Tokens;
    total = t;
    const before = seen?.tokens ?? null;
    tokens = before !== null && KEYS.every(([k]) => t[k] >= before[k]) ? (Object.fromEntries(KEYS.map(([k]) => [k, t[k] - before[k]])) as Tokens) : t;
  } else if (r.usage !== null && typeof r.usage === 'object') {
    tokens = Object.fromEntries(KEYS.map(([k, , b]) => [k, num(r.usage, b)])) as Tokens;
  }
  const cost = typeof r.total_cost_usd === 'number' ? r.total_cost_usd : null;
  const was = seen?.cost ?? null;
  const own = cost === null ? null : was !== null && cost >= was ? cost - was : cost;
  return {
    tokens: tokens ?? 'unknown', cost_usd: own === null ? 'unknown' : Math.round(own * 1e6) / 1e6, models: mu.length > 0 ? mu.map(([m]) => m) : 'unknown',
    seen: { tokens: total ?? seen?.tokens ?? null, cost: cost ?? was },
  };
}

export type AiRun = {
  role: 'groups' | 'planner' | 'fix' | 'critic' | 'answer'; started: string; seconds: number; session: string | 'unknown'; model_asked: string; models: string[] | 'unknown';
  tokens: Tokens | 'unknown'; cost_usd: number | 'unknown'; turns: number | 'unknown'; result: 'ok' | 'error' | 'timeout' | 'stopped'; reason: string; problems: string[];
  /** a reader's run: which one, its first or second look, its first or second try */
  reader?: Reader | 'last'; look?: number; attempt?: 1 | 2;
  /** a phase planned in groups: which one */
  group?: number;
  /** the most minutes it could take */
  minutes_most?: number;
};
export type AiAsk = { role: AiRun['role']; cwd: string; prompt: string; schema: object; model: string; resume: string; seen: Seen | null; timeoutMs: number; /** files it must not open, as rules of Claude's own */ refuse?: string[]; /** the compact point (compactEnv) */ env: Record<string, string | undefined>; /** a file with the system text */ system?: string; effort?: string; /** called once when the answer begins */ onBegin?: () => void; /** folders outside `cwd` that it is given to read */ dirs?: string[] };

/**
 * One headless Claude run: the prompt on stdin, only the reading tools, the answer as data that fits the
 * schema. No hook, MCP server, skill, CLAUDE.md or memory is loaded: the prompt is all it gets. Past the
 * limit the program and what it started are killed. `data` is null when there is no usable answer.
 */
export function askClaude(o: AiAsk, onChild: (kill: (() => void) | null) => void = () => {}): Promise<{ run: AiRun; data: unknown; seen: Seen | null }> {
  const args = ['-p', '--tools', 'Read,Grep,Glob', '--strict-mcp-config', '--disable-slash-commands', '--permission-prompts', 'none', '--settings', process.env.GSDT_CLAUDE_SETTINGS || '{"disableAllHooks":true}', // the foreman's: hooks off, and the secret files refused
   
    ...(o.onBegin ? ['--output-format', 'stream-json', '--verbose', '--include-partial-messages'] : ['--output-format', 'json']), ...(o.system ? ['--system-prompt-file', o.system] : []), ...(o.effort ? ['--effort', o.effort] : []), ...(o.dirs ?? []).flatMap((x) => ['--add-dir', x]), ...(o.refuse?.length ? ['--disallowedTools', ...o.refuse] : []), '--json-schema', JSON.stringify(o.schema), ...(o.model !== '' ? ['--model', o.model] : []), ...(o.resume !== '' ? ['--resume', o.resume] : [])];
  const t0 = Date.now();
  const run: AiRun = { role: o.role, started: new Date(t0).toISOString(), seconds: 0, session: 'unknown', model_asked: o.model === '' ? 'default' : o.model, models: 'unknown', tokens: 'unknown', cost_usd: 'unknown', turns: 'unknown', result: 'error', reason: '', problems: [] };
  let out = '', errText = '', begun = false;
  // claude reads a file named "@path" into the prompt; what a run sees is what it was given and what it opens
  const program = startProgram({
    cmd: 'claude', args, cwd: o.cwd, env: { ...process.env, ...o.env, CLAUDE_CODE_DISABLE_CLAUDE_MDS: '1', CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1' }, timeoutMs: o.timeoutMs,
    input: o.prompt.replace(/(^|\s)@(?=[~./])/g, '$1'), onOut: (s) => { out += s; if (o.onBegin && !begun && out.includes('"message_start"')) { begun = true; o.onBegin(); } }, onErr: (s) => { errText += s; },
  });
  onChild(program.stop);
  return program.done.then((end) => {
    onChild(null);
    run.seconds = Math.round(end.ms / 100) / 10;
    if (end.timedOut || end.stopped) {
      run.result = end.timedOut ? 'timeout' : 'stopped';
      run.reason = end.timedOut ? `it ran past the limit of ${Math.round((o.timeoutMs / 60_000) * 100) / 100} minutes and was killed` : 'stopped';
      return { run, data: null, seen: o.seen };
    }
    let r: Record<string, unknown> | null = null;
    try {
      const j: unknown = o.onBegin ? JSON.parse(out.trim().split('\n').at(-1) ?? '') : JSON.parse(out);
      const last: unknown = Array.isArray(j) ? j.at(-1) : j;
      if (last !== null && typeof last === 'object') r = last as Record<string, unknown>;
    } catch {
      // not JSON: its words are the reason
    }
    if (r === null) {
      const why = end.startError === '' ? '' : end.startError.startsWith('ENOENT') ? 'the claude program is not on PATH' : `claude could not start: ${end.startError}`;
      run.reason = why || `claude ended with ${end.code ?? 'a signal'} and no JSON: ${flat(errText || out).slice(0, 600) || 'it said nothing'}`;
      return { run, data: null, seen: o.seen };
    }
    const u = usageOf(r, o.seen);
    Object.assign(run, { tokens: u.tokens, cost_usd: u.cost_usd, models: u.models });
    if (typeof r.session_id === 'string') run.session = r.session_id;
    if (typeof r.num_turns === 'number') run.turns = r.num_turns;
    const data = r.structured_output ?? null;
    if (r.is_error === true || end.code !== 0 || data === null) {
      run.reason = flat(`claude: ${typeof r.subtype === 'string' ? r.subtype : `exit ${end.code}`}${typeof r.result === 'string' && r.result !== '' ? `: ${r.result}` : data === null ? ': no answer in the asked form' : ''}`).slice(0, 600);
      return { run, data: null, seen: u.seen };
    }
    // what it was given and could not open, it did not look at: said by Claude itself, or by the answer (unread)
    const given = (x: unknown): boolean => (o.dirs ?? []).some((f) => JSON.stringify(x ?? null).includes(path.basename(f)));
    const shut = [...(Array.isArray(r.permission_denials) ? r.permission_denials : []).map((x) => (x as Record<string, unknown>).tool_input), ...(Array.isArray((data as Record<string, unknown>).unread) ? (data as { unread: unknown[] }).unread : [])].filter(given);
    if (shut.length > 0) {
      run.reason = flat(`it could not open what it was given to read: ${shut.map((x) => JSON.stringify(x)).join(', ')}`).slice(0, 600);
      return { run, data: null, seen: u.seen };
    }
    run.result = 'ok';
    return { run, data, seen: u.seen };
  });
}

// ── small helpers of the command ────────────────────────────────────────────

/** The commit that last touched a file, short ('' = not committed). */
export const lastCommit = (top: string, file: string): string => chomp(git(top, ['log', '-1', '--abbrev=7', '--format=%h', '--', file]).stdout);

/** Is `file` a path this repo tracks or would show as new? (inside the checkout, not ignored, not in .git) */
export function insideRepo(top: string, file: string): boolean {
  const rel = normalizePath(path.relative(top, path.resolve(file)));
  if (rel.startsWith('..') || path.isAbsolute(rel) || /^\.git(\/|$)/.test(rel)) return false;
  return git(top, ['check-ignore', '-q', '--', rel]).status !== 0;
}

/** The project's own type check, when one can be told from its files ('' = none found). */
export function typecheckCmd(top: string, facts: RepoFacts): string {
  for (const s of ['typecheck', 'type-check', 'check-types', 'tsc']) if (facts.scripts?.has(s)) return `npm run ${s}`;
  const is = (f: string): boolean => {
    try {
      return statSync(`${top}/${f}`).isFile();
    } catch {
      return false;
    }
  };
  if (is('tsconfig.json')) return 'npx tsc --noEmit';
  if (is('Cargo.toml')) return 'cargo check';
  if (is('go.mod')) return 'go vet ./...';
  if (is('mypy.ini') || is('.mypy.ini')) return 'mypy .';
  if (is('pyrightconfig.json')) return 'pyright';
  return '';
}
